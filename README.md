# Bot Launchpad

Language: **English** | [Русский](README.ru.md)

Lightweight cross-platform control panel for running, monitoring, and managing background processes (Telegram/Discord bots, scripts, tunnels) on **Windows** and **Linux / Android (Termux)** from a single web UI.

![Bot Launchpad](public/preview.jpg)

## Features

- **Process control:** start, stop, and restart configured commands from the web interface.
- **Live logs:** WebSocket streaming of `stdout` / `stderr` with multi-tab switching, copy, clear, and `.log` export.
- **Resource & uptime tracking:** live uptime ticker and memory usage (batched `tasklist` on Windows, direct `/proc/<pid>/status` reads on Linux/Termux).
- **Auto-restart with backoff:** restarts crashed processes automatically with a 60-second cooldown after 5 consecutive crashes.
- **Daily scheduling:** optional `HH:MM` auto-start per service.
- **`.env` editor:** view and edit each service's `.env` file directly from the dashboard (with working-directory validation).
- **Crash webhooks:** optional `http(s)` notifications (5s timeout, blocks loopback/link-local targets).
- **Auth & CORS:** optional `DASHBOARD_TOKEN` protecting REST API and WebSocket (timing-safe comparison), plus local/LAN CORS filtering.
- **Offline & responsive UI:** flat dark interface, `EN / RU` toggle, locally bundled `lucide.min.js` icons (no CDN dependency), search filter, resizable split view, mobile bottom navigation, and compact landscape layout for Android TV boxes.
- **Windows launchers:** standalone Edge App Mode window, silent VBS launcher, and PowerShell shortcut generator.

## Quick Start

### Requirements

- [Node.js](https://nodejs.org/) v16 or higher
- Windows (desktop window & shortcuts) or Linux / Android Termux (24/7 headless hosting)

### Install

```bash
git clone https://github.com/ALEVOLDON/bot-manager-dashboard.git
cd bot-manager-dashboard
npm install
```

### Run

**Server only:**
```bash
npm start
```
Open http://localhost:4000.

**Windows standalone window:**
```bash
npm run app
```
Or double-click `start_dashboard.bat`.

**Generate Windows shortcuts:**
```powershell
powershell -ExecutionPolicy Bypass -File make_shortcut.ps1
```
Creates `Bot Launchpad.lnk` (direct launcher) and `Bot Launchpad (Silent Mode).lnk` (background launcher via `start_hidden.vbs`).

**Linux / Android Termux (PM2):**
```bash
PORT=8080 DASHBOARD_TOKEN="your-strong-secret-token" pm2 start server.js --name Bot-Manager-Dashboard
pm2 save
```

## Environment Variables

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` | `4000` | HTTP and WebSocket server port. |
| `HOST` | `127.0.0.1` (Windows) / `0.0.0.0` (Linux) | Bind interface. Logs a security warning if bound to a non-loopback address without `DASHBOARD_TOKEN`. |
| `DASHBOARD_TOKEN` | *(empty)* | Enables token auth for `/api/*` and WebSocket connections. |
| `TVBOX_IP` | `192.168.0.103` | Target Android TV box IP used by `sync_manager.js`. |

When `DASHBOARD_TOKEN` is set:
- Open `http://<host>:<port>/?token=<your-token>` once (saved to `localStorage` and stripped from the URL), or enter it in the prompt.
- API requests accept `X-API-Token: <token>` or `Authorization: Bearer <token>`.

## Configuration

Services live in `config/services.json` (git-ignored). On first start it is copied from `config/services.json.example`.

```json
[
  {
    "id": "telegram-bot-demo",
    "name": "Sample Telegram Bot",
    "category": "Telegram Bot",
    "cwd": "./sample-bot",
    "command": "npm start",
    "icon": "",
    "webhookUrl": "",
    "scheduleTime": "",
    "autoStart": false,
    "autoRestart": true,
    "enabled": true,
    "env": {}
  }
]
```

| Field | Type | Description |
| :--- | :--- | :--- |
| `id` | `string` | Unique service identifier. |
| `name` | `string` | Display name in the UI. |
| `category` | `string` | Category label (e.g. `Telegram Bot`, `Network`). |
| `cwd` | `string` | Working directory for the process and its `.env` file. |
| `command` | `string` | Command executed via shell (e.g. `npm start`, `python bot.py`). |
| `icon` | `string` | Optional legacy icon hint mapped to a Lucide vector icon on cards. |
| `webhookUrl` | `string` | Optional external `http(s)` webhook URL for crash alerts. |
| `scheduleTime` | `string` | Optional daily auto-start time (`HH:MM`). |
| `autoStart` | `boolean` | Start automatically when the dashboard server launches. |
| `autoRestart` | `boolean` | Restart automatically on unexpected exit. |
| `enabled` | `boolean` | Whether the service can be started. |
| `env` | `object` | Extra environment variables passed to the process. |

## Project Structure

```text
bot-manager-dashboard/
├── config/
│   └── services.json.example
├── public/
│   ├── index.html
│   ├── style.css
│   ├── app.js
│   ├── lucide.min.js
│   ├── manifest.json
│   ├── icon.png
│   └── preview.jpg
├── main.js               # Windows Edge App Mode launcher
├── server.js             # Express API, WebSocket & process manager
├── sync_manager.js       # Optional PC <-> TV box sync & status (cached ADB checks)
├── start_dashboard.bat
├── start_hidden.vbs
├── make_shortcut.ps1
├── package.json
├── README.md
└── README.ru.md
```

## License

[MIT](LICENSE)
