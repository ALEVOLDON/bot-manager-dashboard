const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn, exec, execSync } = require('child_process');
const cors = require('cors');

const PORT = process.env.PORT || 4000;
const HOST = process.env.HOST || (process.platform === 'win32' ? '127.0.0.1' : '0.0.0.0');
const DASHBOARD_TOKEN = process.env.DASHBOARD_TOKEN || '';
const TVBOX_IP = process.env.TVBOX_IP || '192.168.0.103';
const CONFIG_PATH = path.join(__dirname, 'config', 'services.json');

function isValidToken(candidate) {
  if (!DASHBOARD_TOKEN) return true;
  if (typeof candidate !== 'string' || !candidate) return false;
  const a = Buffer.from(candidate);
  const b = Buffer.from(DASHBOARD_TOKEN);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

const LOCAL_ORIGIN_RE = /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$/i;

const app = express();
app.use(cors({
  origin(origin, cb) {
    if (!origin || LOCAL_ORIGIN_RE.test(origin)) return cb(null, true);
    return cb(new Error('CORS origin not allowed'));
  }
}));
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Optional token auth (active only when DASHBOARD_TOKEN env var is set)
app.use('/api', (req, res, next) => {
  if (!DASHBOARD_TOKEN) return next();
  const auth = req.headers.authorization || '';
  const bearer = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  const headerToken = req.headers['x-api-token'] || '';
  if (isValidToken(bearer) || isValidToken(headerToken)) {
    return next();
  }
  return res.status(401).json({ error: 'Unauthorized' });
});

const server = http.createServer(app);
const wss = new WebSocket.Server({
  server,
  verifyClient: (info, done) => {
    if (!DASHBOARD_TOKEN) return done(true);
    try {
      const url = new URL(info.req.url, 'http://localhost');
      const token = url.searchParams.get('token') || info.req.headers['x-api-token'] || '';
      return done(isValidToken(token), 401, 'Unauthorized');
    } catch {
      return done(false, 401, 'Unauthorized');
    }
  }
});

// Memory state
let servicesConfig = [];
const activeProcesses = new Map(); // serviceId -> childProcess
const serviceLogs = new Map();     // serviceId -> array of log strings
const serviceState = new Map();    // serviceId -> { status, pid, startTime, uptime, exitCode }
const manualStops = new Set();     // serviceId -> boolean (prevent auto-restart when manually stopped)
const crashCounts = new Map();     // serviceId -> { count, lastCrashTime }
const restartTimers = new Map();   // serviceId -> Timeout

function clearRestartTimer(serviceId) {
  const timer = restartTimers.get(serviceId);
  if (timer) {
    clearTimeout(timer);
    restartTimers.delete(serviceId);
  }
}

function isBlockedWebhookHost(hostname) {
  const h = (hostname || '').toLowerCase();
  if (!h || h === 'localhost' || h === '::1' || h === '0.0.0.0') return true;
  if (h.startsWith('127.') || h.startsWith('169.254.')) return true;
  return false;
}

function sendCrashNotification(serviceName, exitCode, webhookUrl) {
  if (!webhookUrl) return;
  try {
    const url = new URL(webhookUrl);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return;
    if (isBlockedWebhookHost(url.hostname)) return;
    const postData = JSON.stringify({
      content: `**Bot Launchpad Alert**: Service **${serviceName}** crashed with exit code \`${exitCode}\`.`,
      text: `Bot Launchpad Alert: Service ${serviceName} crashed with exit code ${exitCode}.`
    });

    const options = {
      hostname: url.hostname,
      port: url.port || (url.protocol === 'https:' ? 443 : 80),
      path: url.pathname + url.search,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(postData)
      }
    };

    const httpModule = url.protocol === 'https:' ? require('https') : require('http');
    const req = httpModule.request(options);
    req.setTimeout(5000, () => req.destroy());
    req.on('error', () => {});
    req.write(postData);
    req.end();
  } catch (e) {}
}

// Load configuration
function loadServices() {
  try {
    if (!fs.existsSync(CONFIG_PATH)) {
      const examplePath = path.join(__dirname, 'config', 'services.json.example');
      if (fs.existsSync(examplePath)) {
        fs.copyFileSync(examplePath, CONFIG_PATH);
      }
    }

    if (fs.existsSync(CONFIG_PATH)) {
      const raw = fs.readFileSync(CONFIG_PATH, 'utf-8');
      servicesConfig = JSON.parse(raw);
    } else {
      servicesConfig = [];
    }
  } catch (err) {
    console.error('Error reading services.json:', err);
    servicesConfig = [];
  }

  // Initialize state map for all services
  servicesConfig.forEach(s => {
    if (!serviceLogs.has(s.id)) serviceLogs.set(s.id, []);
    if (!serviceState.has(s.id)) {
      serviceState.set(s.id, {
        status: s.enabled ? 'stopped' : 'disabled',
        pid: null,
        startTime: null,
        exitCode: null
      });
    }
  });
}

function saveServices() {
  try {
    const dir = path.dirname(CONFIG_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(servicesConfig, null, 2), 'utf-8');
  } catch (err) {
    console.error('Error saving services.json:', err);
  }
}

// WebSocket broadcasting
function broadcast(data) {
  const message = JSON.stringify(data);
  wss.clients.forEach(client => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(message);
    }
  });
}

function appendLog(serviceId, text, type = 'stdout') {
  const logs = serviceLogs.get(serviceId) || [];
  const lines = text.toString().split(/\r?\n/);
  const now = new Date().toLocaleTimeString();

  lines.forEach(line => {
    if (line.trim().length === 0) return;
    const formatted = `[${now}] [${type.toUpperCase()}] ${line}`;
    logs.push({ timestamp: now, type, text: line, raw: formatted });
    if (logs.length > 500) logs.shift();

    broadcast({
      event: 'log',
      serviceId,
      log: { timestamp: now, type, text: line, raw: formatted }
    });
  });

  serviceLogs.set(serviceId, logs);
}

function updateState(serviceId, updates) {
  const currentState = serviceState.get(serviceId) || { status: 'stopped', pid: null };
  const newState = { ...currentState, ...updates };
  serviceState.set(serviceId, newState);

  broadcast({
    event: 'status_change',
    serviceId,
    state: newState
  });
}

// Live RAM Resource Monitor for Active Bot Processes
function pollResourceMetrics() {
  if (activeProcesses.size === 0) return;

  if (process.platform === 'win32') {
    exec('tasklist /FO CSV /NH', { timeout: 4000, maxBuffer: 2 * 1024 * 1024 }, (err, stdout) => {
      if (err || !stdout) return;
      const memByPid = new Map();
      for (const line of stdout.split(/\r?\n/)) {
        const match = line.match(/"([^"]+)"\s*,\s*"(\d+)"\s*,\s*"([^"]+)"\s*,\s*"(\d+)"\s*,\s*"([^"]+)"/);
        if (match && match[2] && match[5]) {
          const memKb = parseInt(match[5].replace(/[^\d]/g, ''), 10);
          if (!isNaN(memKb)) memByPid.set(parseInt(match[2], 10), memKb);
        }
      }
      activeProcesses.forEach((child, serviceId) => {
        if (!child || !child.pid) return;
        const memKb = memByPid.get(child.pid);
        if (memKb === undefined) return;
        const ramMb = `${(memKb / 1024).toFixed(1)} MB`;
        const cur = serviceState.get(serviceId);
        if (!cur || cur.ramMb !== ramMb) {
          updateState(serviceId, { ramMb });
        }
      });
    });
  } else {
    // Zero-subprocess RSS read on Linux / Termux
    activeProcesses.forEach((child, serviceId) => {
      if (!child || !child.pid) return;
      fs.readFile(`/proc/${child.pid}/status`, 'utf8', (err, data) => {
        if (err || !data) return;
        const match = data.match(/^VmRSS:\s+(\d+)\s+kB/m);
        if (match) {
          const memKb = parseInt(match[1], 10);
          if (!isNaN(memKb)) {
            const ramMb = `${(memKb / 1024).toFixed(1)} MB`;
            const cur = serviceState.get(serviceId);
            if (!cur || cur.ramMb !== ramMb) {
              updateState(serviceId, { ramMb });
            }
          }
        }
      });
    });
  }
}

// Scheduler timer checking every 30 seconds (deduplicated per minute)
const lastScheduledRun = new Map(); // serviceId -> 'YYYY-MM-DD HH:MM'

function checkScheduledTasks() {
  const now = new Date();
  const currentHour = now.getHours();
  const currentMinute = now.getMinutes();
  const minuteKey = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()} ${currentHour}:${currentMinute}`;

  servicesConfig.forEach(s => {
    if (!s.enabled || !s.scheduleTime) return;
    const parts = s.scheduleTime.split(':');
    if (parts.length === 2) {
      const targetHour = parseInt(parts[0], 10);
      const targetMin = parseInt(parts[1], 10);
      if (currentHour === targetHour && currentMinute === targetMin) {
        if (lastScheduledRun.get(s.id) === minuteKey) return;
        lastScheduledRun.set(s.id, minuteKey);
        if (!activeProcesses.has(s.id)) {
          appendLog(s.id, `Scheduled auto-start triggered (${s.scheduleTime})`, 'system');
          try { startService(s.id); } catch (e) {}
        }
      }
    }
  });
}

setInterval(checkScheduledTasks, 30000);

setInterval(pollResourceMetrics, 5000);

// Process Management
function startService(serviceId) {
  const config = servicesConfig.find(s => s.id === serviceId);
  if (!config) throw new Error('Service not found');
  if (!config.enabled) throw new Error('Service is disabled');

  if (activeProcesses.has(serviceId)) {
    return { message: 'Already running' };
  }

  manualStops.delete(serviceId);
  clearRestartTimer(serviceId);
  appendLog(serviceId, `Starting ${config.name}...`, 'system');
  updateState(serviceId, { status: 'starting', pid: null, startTime: Date.now() });

  try {
    const cwd = config.cwd || process.cwd();
    const isWin = process.platform === 'win32';
    // Spawn shell command (detached process group on Unix so stopService kills entire tree)
    const child = spawn(config.command, [], {
      cwd,
      shell: true,
      detached: !isWin,
      windowsHide: false,
      env: { ...process.env, ...(config.env || {}) }
    });

    activeProcesses.set(serviceId, child);
    updateState(serviceId, { status: 'running', pid: child.pid, startTime: Date.now() });

    child.stdout.on('data', data => {
      appendLog(serviceId, data.toString(), 'stdout');
    });

    child.stderr.on('data', data => {
      appendLog(serviceId, data.toString(), 'stderr');
    });

    child.on('error', err => {
      appendLog(serviceId, `Spawn error: ${err.message}`, 'error');
      updateState(serviceId, { status: 'error', pid: null, exitCode: -1 });
      activeProcesses.delete(serviceId);
    });

    child.on('exit', (code, signal) => {
      appendLog(serviceId, `Process exited with code ${code} (signal: ${signal})`, 'system');
      activeProcesses.delete(serviceId);

      const isManual = manualStops.has(serviceId);
      manualStops.delete(serviceId);

      const isCrash = !isManual && code !== 0 && code !== null;
      updateState(serviceId, {
        status: isCrash ? 'crashed' : 'stopped',
        pid: null,
        exitCode: code
      });

      if (isCrash) {
        sendCrashNotification(config.name, code, config.webhookUrl);
      }

      // Auto-restart handling ONLY if process crashed unexpectedly (not manually stopped)
      if (isCrash && config.autoRestart) {
        const now = Date.now();
        const crashInfo = crashCounts.get(serviceId) || { count: 0, lastCrashTime: 0 };
        if (now - crashInfo.lastCrashTime > 30000) crashInfo.count = 0;
        crashInfo.count++;
        crashInfo.lastCrashTime = now;
        crashCounts.set(serviceId, crashInfo);

        if (crashInfo.count >= 5) {
          appendLog(serviceId, `Process crashed ${crashInfo.count} times in a row. Network or service temporarily unavailable. Backing off for 60 seconds before retrying...`, 'system');
          clearRestartTimer(serviceId);
          const backoffTimer = setTimeout(() => {
            restartTimers.delete(serviceId);
            const latestConfig = servicesConfig.find(s => s.id === serviceId);
            if (!activeProcesses.has(serviceId) && !manualStops.has(serviceId) && latestConfig && latestConfig.enabled) {
              crashInfo.count = 0;
              appendLog(serviceId, `Auto-restart retrying after backoff cooldown...`, 'system');
              try { startService(serviceId); } catch (e) {}
            }
          }, 60000);
          restartTimers.set(serviceId, backoffTimer);
          return;
        }

        appendLog(serviceId, `Auto-restart triggered (Attempt ${crashInfo.count}/5). Restarting in 3 seconds...`, 'system');
        clearRestartTimer(serviceId);
        const retryTimer = setTimeout(() => {
          restartTimers.delete(serviceId);
          const latestConfig = servicesConfig.find(s => s.id === serviceId);
          if (!activeProcesses.has(serviceId) && !manualStops.has(serviceId) && latestConfig && latestConfig.enabled) {
            try { startService(serviceId); } catch (e) {}
          }
        }, 3000);
        restartTimers.set(serviceId, retryTimer);
      } else {
        crashCounts.delete(serviceId);
      }
    });

    return { status: 'running', pid: child.pid };
  } catch (err) {
    appendLog(serviceId, `Failed to launch: ${err.message}`, 'error');
    updateState(serviceId, { status: 'error', pid: null });
    throw err;
  }
}

function stopService(serviceId) {
  const child = activeProcesses.get(serviceId);
  const config = servicesConfig.find(s => s.id === serviceId);

  manualStops.add(serviceId);
  clearRestartTimer(serviceId);

  if (!child) {
    const fallbackStatus = config && !config.enabled ? 'disabled' : 'stopped';
    updateState(serviceId, { status: fallbackStatus, pid: null });
    return { message: 'Not running' };
  }

  appendLog(serviceId, `Stopping ${config ? config.name : serviceId}...`, 'system');

  if (process.platform === 'win32' && child.pid) {
    try {
      execSync(`taskkill /pid ${child.pid} /T /F`, { stdio: 'ignore' });
    } catch (err) {
      try { child.kill('SIGKILL'); } catch (e) {}
    }
    activeProcesses.delete(serviceId);
    updateState(serviceId, { status: 'stopped', pid: null });
  } else if (child.pid) {
    const pid = child.pid;
    try {
      process.kill(-pid, 'SIGTERM');
    } catch (err) {
      try { child.kill('SIGTERM'); } catch (e) {}
    }
    const forceKillTimer = setTimeout(() => {
      if (activeProcesses.get(serviceId) === child) {
        try {
          process.kill(-pid, 'SIGKILL');
        } catch {
          try { child.kill('SIGKILL'); } catch (e) {}
        }
        activeProcesses.delete(serviceId);
        updateState(serviceId, { status: 'stopped', pid: null });
      }
    }, 3000);
    if (typeof forceKillTimer.unref === 'function') forceKillTimer.unref();
    child.once('exit', () => clearTimeout(forceKillTimer));
  } else {
    try { child.kill('SIGTERM'); } catch (e) {}
    activeProcesses.delete(serviceId);
    updateState(serviceId, { status: 'stopped', pid: null });
  }

  return { status: 'stopped' };
}

// REST API Endpoints

// Get all services + status
app.get('/api/services', (req, res) => {
  const result = servicesConfig.map(s => {
    const state = serviceState.get(s.id) || { status: 'stopped' };
    const logs = serviceLogs.get(s.id) || [];
    return {
      ...s,
      state,
      logCount: logs.length
    };
  });
  res.json(result);
});

// Create new service
app.post('/api/services', (req, res) => {
  const { name, category, cwd, command, icon, autoStart, autoRestart, enabled, webhookUrl, scheduleTime, env } = req.body;
  if (!name || !command) {
    return res.status(400).json({ error: 'Name and Command are required' });
  }

  const baseId = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || `service-${Date.now()}`;
  let id = baseId;
  let suffix = 2;
  while (servicesConfig.some(s => s.id === id)) {
    id = `${baseId}-${suffix++}`;
  }
  const isEnabled = enabled !== undefined ? !!enabled : true;
  const newService = {
    id,
    name: String(name).trim(),
    category: category || 'Custom Task',
    cwd: cwd || process.cwd(),
    command: String(command).trim(),
    icon: icon || '',
    webhookUrl: webhookUrl || '',
    scheduleTime: scheduleTime || '',
    autoStart: !!autoStart,
    autoRestart: !!autoRestart,
    enabled: isEnabled,
    env: (env && typeof env === 'object' && !Array.isArray(env)) ? env : {}
  };

  servicesConfig.push(newService);
  saveServices();

  serviceLogs.set(id, []);
  serviceState.set(id, { status: isEnabled ? 'stopped' : 'disabled', pid: null, startTime: null, exitCode: null });

  broadcast({ event: 'service_added', service: newService });
  res.json(newService);
});

// Update service
app.put('/api/services/:id', (req, res) => {
  const { id } = req.params;
  const index = servicesConfig.findIndex(s => s.id === id);
  if (index === -1) return res.status(404).json({ error: 'Service not found' });

  const existing = servicesConfig[index];
  const allowedFields = ['name', 'category', 'cwd', 'command', 'icon', 'autoStart', 'autoRestart', 'enabled', 'webhookUrl', 'scheduleTime', 'env'];
  const patch = {};
  for (const field of allowedFields) {
    if (Object.prototype.hasOwnProperty.call(req.body, field)) {
      patch[field] = req.body[field];
    }
  }
  if (patch.name !== undefined) patch.name = String(patch.name).trim();
  if (patch.command !== undefined) patch.command = String(patch.command).trim();
  if (patch.autoStart !== undefined) patch.autoStart = !!patch.autoStart;
  if (patch.autoRestart !== undefined) patch.autoRestart = !!patch.autoRestart;
  if (patch.enabled !== undefined) patch.enabled = !!patch.enabled;

  const updated = { ...existing, ...patch, id };
  servicesConfig[index] = updated;
  saveServices();

  if (existing.enabled !== updated.enabled) {
    if (!updated.enabled) {
      if (activeProcesses.has(id)) {
        stopService(id);
      }
      clearRestartTimer(id);
      updateState(id, { status: 'disabled', pid: null });
    } else {
      const curState = serviceState.get(id);
      if (!curState || curState.status === 'disabled') {
        updateState(id, { status: 'stopped', pid: null });
      }
    }
  }

  broadcast({ event: 'service_updated', service: updated });
  res.json(updated);
});

// Delete service
app.delete('/api/services/:id', (req, res) => {
  const { id } = req.params;
  stopService(id);
  clearRestartTimer(id);

  servicesConfig = servicesConfig.filter(s => s.id !== id);
  saveServices();
  serviceLogs.delete(id);
  serviceState.delete(id);
  crashCounts.delete(id);

  broadcast({ event: 'service_deleted', id });
  res.json({ success: true });
});

function resolveEnvPathForService(config) {
  const cwd = path.resolve(config.cwd || process.cwd());
  const stat = fs.statSync(cwd);
  if (!stat.isDirectory()) {
    throw new Error('Configured working directory is not a directory');
  }
  return path.join(cwd, '.env');
}

// Get .env file content for service
app.get('/api/services/:id/env', (req, res) => {
  const { id } = req.params;
  const config = servicesConfig.find(s => s.id === id);
  if (!config) return res.status(404).json({ error: 'Service not found' });

  try {
    const envPath = resolveEnvPathForService(config);
    if (fs.existsSync(envPath)) {
      const content = fs.readFileSync(envPath, 'utf-8');
      res.json({ exists: true, content, envPath });
    } else {
      res.json({ exists: false, content: '', envPath });
    }
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Save .env file content for service
app.post('/api/services/:id/env', (req, res) => {
  const { id } = req.params;
  const { content } = req.body;
  const config = servicesConfig.find(s => s.id === id);
  if (!config) return res.status(404).json({ error: 'Service not found' });

  try {
    const envPath = resolveEnvPathForService(config);
    fs.writeFileSync(envPath, content || '', 'utf-8');
    appendLog(id, '.env file updated via dashboard', 'system');
    res.json({ success: true, envPath });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Start service
app.post('/api/services/:id/start', (req, res) => {
  try {
    const result = startService(req.params.id);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Stop service
app.post('/api/services/:id/stop', (req, res) => {
  try {
    const result = stopService(req.params.id);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

const pendingRestartResponses = new Map(); // serviceId -> res

// Restart service
app.post('/api/services/:id/restart', (req, res) => {
  const id = req.params.id;
  const config = servicesConfig.find(s => s.id === id);
  if (!config) return res.status(404).json({ error: 'Service not found' });

  const prevRes = pendingRestartResponses.get(id);
  if (prevRes && !prevRes.headersSent) {
    prevRes.json({ status: 'superseded' });
  }
  pendingRestartResponses.set(id, res);

  clearRestartTimer(id);
  stopService(id);
  const timer = setTimeout(() => {
    restartTimers.delete(id);
    if (pendingRestartResponses.get(id) === res) {
      pendingRestartResponses.delete(id);
    }
    if (res.headersSent) return;
    try {
      const result = startService(id);
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }, 1000);
  restartTimers.set(id, timer);
});

// Get logs for service
app.get('/api/services/:id/logs', (req, res) => {
  if (!servicesConfig.some(s => s.id === req.params.id)) {
    return res.status(404).json({ error: 'Service not found' });
  }
  const logs = serviceLogs.get(req.params.id) || [];
  res.json(logs);
});

// Clear logs for service
app.post('/api/services/:id/clear-logs', (req, res) => {
  if (!servicesConfig.some(s => s.id === req.params.id)) {
    return res.status(404).json({ error: 'Service not found' });
  }
  serviceLogs.set(req.params.id, []);
  broadcast({ event: 'logs_cleared', serviceId: req.params.id });
  res.json({ success: true });
});

// Full shutdown endpoint (stop all bots and exit server)
app.post('/api/shutdown', (req, res) => {
  res.json({ message: 'Shutting down all processes and server...' });
  cleanupAllProcesses();
  setTimeout(() => process.exit(0), 500);
});

// Unified Sync & System Endpoints
const syncManager = require('./sync_manager.js');

app.get('/api/system/status', async (req, res) => {
  const isWin = process.platform === 'win32';
  const [tvboxOnline, localPosts] = await Promise.all([
    isWin ? syncManager.checkTvBoxOnline() : Promise.resolve(false),
    syncManager.countLocalPostsAsync()
  ]);
  res.json({
    host: isWin ? 'pc' : 'tvbox',
    isWindows: isWin,
    tvbox: {
      ip: TVBOX_IP,
      online: tvboxOnline,
      ...syncManager.getLastSyncResult(),
      totalPosts: localPosts
    },
    localPosts
  });
});

app.post('/api/sync/vault', async (req, res) => {
  broadcast({ event: 'sync_start', target: 'vault' });
  const result = await syncManager.syncVaultFromBox();
  broadcast({ event: 'vault_sync', ...result });
  res.json(result);
});

app.post('/api/sync/code', async (req, res) => {
  broadcast({ event: 'sync_start', target: 'code' });
  const result = await syncManager.syncCodeToBox();
  broadcast({ event: 'code_sync', ...result });
  res.json(result);
});

app.post('/api/remote/screen', (req, res) => {
  const result = syncManager.launchRemoteScreen();
  res.json(result);
});

// Automated background sync loop for Windows PC
if (process.platform === 'win32') {
  setTimeout(async () => {
    try {
      const online = await syncManager.checkTvBoxOnline();
      if (online) {
        console.log('Initial background vault sync with TV Box...');
        const r = await syncManager.syncVaultFromBox();
        broadcast({ event: 'vault_sync', ...r });
      }
    } catch(e) {}
  }, 5000);

  setInterval(async () => {
    try {
      const online = await syncManager.checkTvBoxOnline();
      if (online) {
        const r = await syncManager.syncVaultFromBox();
        if (r && (r.newPosts > 0 || r.updatedPosts > 0)) {
          console.log(`Auto-synced vault: ${r.newPosts} new, ${r.updatedPosts} updated`);
          broadcast({ event: 'vault_sync', ...r });
        }
      }
    } catch(e) {}
  }, 90000);
}

// Clean shutdown handler for all spawned bot processes
function cleanupAllProcesses() {
  restartTimers.forEach(timer => clearTimeout(timer));
  restartTimers.clear();
  if (activeProcesses.size === 0) return;
  console.log(`\nStopping ${activeProcesses.size} active bot process(es)...`);
  activeProcesses.forEach((child, serviceId) => {
    try {
      if (process.platform === 'win32' && child.pid) {
        execSync(`taskkill /pid ${child.pid} /T /F`, { stdio: 'ignore' });
      } else if (child.pid) {
        try {
          process.kill(-child.pid, 'SIGKILL');
        } catch {
          child.kill('SIGKILL');
        }
      } else {
        child.kill('SIGKILL');
      }
    } catch (e) {
      console.error(`Error stopping service ${serviceId}:`, e.message);
    }
  });
  activeProcesses.clear();
}

process.on('SIGINT', () => {
  cleanupAllProcesses();
  setTimeout(() => process.exit(0), 500);
});

process.on('SIGTERM', () => {
  cleanupAllProcesses();
  setTimeout(() => process.exit(0), 500);
});

process.on('exit', () => {
  cleanupAllProcesses();
});

// Initialize and start server
loadServices();

server.listen(PORT, HOST, () => {
  console.log(`Bot Launchpad listening on http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT} (bound to ${HOST})`);
  if (HOST !== '127.0.0.1' && HOST !== 'localhost' && !DASHBOARD_TOKEN) {
    console.warn('[SECURITY WARNING] Bound to non-loopback address without DASHBOARD_TOKEN set. Anyone on your network can control processes and read/write .env files.');
  }

  // Auto-start marked services
  servicesConfig.forEach(s => {
    if (s.enabled && s.autoStart) {
      console.log(`Auto-starting service: ${s.name}`);
      try { startService(s.id); } catch (e) {}
    }
  });
});
