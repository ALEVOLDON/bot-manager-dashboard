const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

function resolveExistingPath(paths) {
  for (const p of paths) {
    if (fs.existsSync(p)) return p;
  }
  return paths[0];
}

const ADB_PATH = resolveExistingPath([
  path.join('D:', '_CODE_2026_', 'H96_Remote_Control', 'adb.exe'),
  path.join('C:', 'Users', 'alevo', 'Desktop', 'H96_Remote_Control', 'adb.exe')
]);
const SYNC_CODE_PY = resolveExistingPath([
  path.join('D:', '_CODE_2026_', 'H96_TV_Box_Project', 'sync_all_to_box.py'),
  path.join('C:', 'Users', 'alevo', 'Desktop', 'H96_TV_Box_Project', 'sync_all_to_box.py')
]);
const SYNC_POSTS_PY = resolveExistingPath([
  path.join('D:', '_CODE_2026_', 'H96_TV_Box_Project', 'sync_posts_from_box.py'),
  path.join('C:', 'Users', 'alevo', 'Desktop', 'H96_TV_Box_Project', 'sync_posts_from_box.py')
]);
const LOCAL_POSTS_DIR = resolveExistingPath([
  path.join('D:', '_CODE_2026_', 'obsidian_posts_smart_tags', 'posts'),
  path.join('C:', 'Users', 'alevo', 'Desktop', 'obsidian_posts_smart_tags', 'posts')
]);

const TVBOX_IP = process.env.TVBOX_IP || '192.168.0.103';
let isSyncing = false;
let lastSyncResult = { time: null, newPosts: 0, updatedPosts: 0, totalPosts: 0, status: 'idle' };
let cachedPostsCount = { value: 0, updatedAt: 0 };
const POSTS_CACHE_TTL_MS = 15000;
let cachedTvBoxStatus = { online: false, updatedAt: 0 };
const TVBOX_CACHE_TTL_MS = 15000;

async function walkCountMd(dir) {
  let count = 0;
  let entries;
  try {
    entries = await fs.promises.readdir(dir, { withFileTypes: true });
  } catch {
    return 0;
  }
  for (const entry of entries) {
    if (entry.isDirectory()) {
      count += await walkCountMd(path.join(dir, entry.name));
    } else if (entry.name.endsWith('.md')) {
      count++;
    }
  }
  return count;
}

async function countLocalPostsAsync(force = false) {
  const now = Date.now();
  if (!force && cachedPostsCount.updatedAt > 0 && now - cachedPostsCount.updatedAt < POSTS_CACHE_TTL_MS) {
    return cachedPostsCount.value;
  }
  const count = await walkCountMd(LOCAL_POSTS_DIR);
  cachedPostsCount = { value: count, updatedAt: Date.now() };
  return count;
}

function countLocalPosts() {
  return cachedPostsCount.value;
}

async function checkTvBoxOnline(boxIp = TVBOX_IP, force = false) {
  if (process.platform !== 'win32') return false;
  const now = Date.now();
  if (!force && cachedTvBoxStatus.updatedAt > 0 && now - cachedTvBoxStatus.updatedAt < TVBOX_CACHE_TTL_MS) {
    return cachedTvBoxStatus.online;
  }
  const online = await new Promise((resolve) => {
    const child = spawn(ADB_PATH, ['connect', `${boxIp}:5555`], { timeout: 3000 });
    let out = '';
    child.stdout.on('data', d => out += d);
    child.on('close', () => {
      resolve(out.includes('connected') || out.includes('already'));
    });
    child.on('error', () => resolve(false));
  });
  cachedTvBoxStatus = { online, updatedAt: Date.now() };
  return online;
}

async function syncVaultFromBox() {
  if (process.platform !== 'win32') return { success: false, reason: 'Not running on Windows' };
  if (isSyncing) return { success: false, reason: 'Sync already in progress' };

  isSyncing = true;
  lastSyncResult.status = 'syncing';

  return new Promise((resolve) => {
    const child = spawn('python', [SYNC_POSTS_PY], {
      windowsHide: true,
      env: { ...process.env, PYTHONIOENCODING: 'utf-8' }
    });

    let stdout = '';
    let stderr = '';

    child.stdout.on('data', d => stdout += d.toString());
    child.stderr.on('data', d => stderr += d.toString());

    child.on('close', async (code) => {
      isSyncing = false;
      const totalPosts = await countLocalPostsAsync(true);
      
      let newPosts = 0;
      let updatedPosts = 0;

      const newMatch = stdout.match(/New posts:\s*(\d+)/i);
      const updMatch = stdout.match(/Updated posts:\s*(\d+)/i);
      if (newMatch) newPosts = parseInt(newMatch[1], 10);
      if (updMatch) updatedPosts = parseInt(updMatch[1], 10);

      lastSyncResult = {
        time: Date.now(),
        newPosts,
        updatedPosts,
        totalPosts,
        status: code === 0 ? 'success' : 'error',
        log: stdout || stderr
      };

      resolve({
        success: code === 0,
        newPosts,
        updatedPosts,
        totalPosts,
        log: stdout,
        error: stderr
      });
    });

    child.on('error', (err) => {
      isSyncing = false;
      lastSyncResult = { time: Date.now(), status: 'error', error: err.message };
      resolve({ success: false, error: err.message });
    });
  });
}

async function syncCodeToBox() {
  if (process.platform !== 'win32') return { success: false, reason: 'Not running on Windows' };
  return new Promise((resolve) => {
    const child = spawn('python', [SYNC_CODE_PY], {
      windowsHide: true,
      env: { ...process.env, PYTHONIOENCODING: 'utf-8' }
    });

    let stdout = '';
    let stderr = '';

    child.stdout.on('data', d => stdout += d.toString());
    child.stderr.on('data', d => stderr += d.toString());

    child.on('close', (code) => {
      resolve({
        success: code === 0,
        output: stdout,
        error: stderr
      });
    });

    child.on('error', (err) => {
      resolve({
        success: false,
        output: stdout,
        error: err.message
      });
    });
  });
}

function launchRemoteScreen() {
  if (process.platform !== 'win32') return { success: false };
  try {
    const startScript = resolveExistingPath([
      path.join('D:', '_CODE_2026_', 'H96_Remote_Control', 'start_remote.bat'),
      path.join('C:', 'Users', 'alevo', 'Desktop', 'H96_Remote_Control', 'start_remote.bat')
    ]);
    spawn('cmd.exe', ['/c', startScript], {
      detached: true,
      stdio: 'ignore',
      cwd: path.dirname(startScript)
    }).unref();
    return { success: true };
  } catch (e) {
    return { success: false, error: e.message };
  }
}

module.exports = {
  countLocalPosts,
  countLocalPostsAsync,
  checkTvBoxOnline,
  syncVaultFromBox,
  syncCodeToBox,
  launchRemoteScreen,
  getLastSyncResult: () => ({ ...lastSyncResult })
};
