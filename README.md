# 🚀 Bot Launchpad — Control Panel

<p align="center">
  <b>🌐 Language / Язык:</b>
  <b>English</b> •
  <a href="README.ru.md">Русский</a>
</p>

---

A lightweight, cross-platform **Bot & Process Control Panel** for **Windows** and **Linux / Android (Termux)** designed for running, monitoring, and managing Telegram/Discord bots, background scripts, AI agents, and ngrok tunnels from a single Web UI.

![Bot Launchpad Dashboard Interface](public/preview.jpg)

## ✨ Features

- **⚡ Real-Time Process Management**: Start, stop, and restart multiple background processes from a clean Web UI.
- **📜 Live WebSocket Logs & Tabs**: Stream live `stdout` / `stderr` in real time, switch between multiple log tabs, copy or export logs to `.log` files.
- **🧠 Live RAM & Uptime Monitoring**: Tracks process uptime and live memory usage (via `tasklist` on Windows and zero-subprocess `/proc/<pid>/status` on Linux/Termux).
- **🔄 Auto-Restart & Crash-Loop Backoff**: Automatically restarts crashed processes with crash-loop protection (5-crash backoff cooldown).
- **⏰ Scheduled Auto-Start**: Start services automatically at a configured `HH:MM` time every day.
- **🔑 Built-in `.env` Editor**: View and edit each service's `.env` file directly from the dashboard.
- **🔔 Webhook Crash Alerts**: Send instant notifications to Discord or Telegram when a process exits unexpectedly.
- **🔐 Optional Token Authentication**: Protect REST API and WebSocket connections with `DASHBOARD_TOKEN` (timing-safe validation) and local/LAN CORS filtering.
- **🌐 Bilingual & Offline-Ready UI**: Built-in `EN / RU` language toggle, local bundled `lucide.min.js` icons (no CDN dependency), search filter, resizable panels, and adaptive mobile/TV-box layout.
- **🖥️ Windows Desktop & Silent Modes**: Standalone Microsoft Edge App Mode window, VBS silent background launcher, and PowerShell shortcut generator.

---

## 🛠️ Quick Start

### 1. Prerequisites

- [Node.js](https://nodejs.org/) (v16 or higher)
- Windows (for Desktop App mode and shortcut generation) or Linux / Android Termux (for 24/7 headless hosting)

### 2. Installation

Clone the repository and install dependencies:

```bash
git clone https://github.com/ALEVOLDON/bot-manager-dashboard.git
cd bot-manager-dashboard
npm install
```

### 3. Running the Dashboard

#### Option A: Direct Node Server
```bash
npm start
```
Open [http://localhost:4000](http://localhost:4000) in your browser.

#### Option B: Windows Standalone Desktop Window
```bash
npm run app
```
Or double-click `start_dashboard.bat`.

#### Option C: Generate Windows Desktop & Taskbar Shortcuts
```powershell
powershell -ExecutionPolicy Bypass -File make_shortcut.ps1
```
This creates:
- **Bot Launchpad.lnk**: Direct launcher.
- **Bot Launchpad (Silent Mode).lnk**: Runs silently in the background via `start_hidden.vbs`.

#### Option D: Linux / Android Termux (24/7 with PM2)
```bash
PORT=8080 DASHBOARD_TOKEN="your-strong-secret-token" pm2 start server.js --name Bot-Manager-Dashboard
pm2 save
```

---

## 🔐 Environment Variables & Security

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` | `4000` | HTTP & WebSocket server port. |
| `HOST` | `127.0.0.1` (Windows) / `0.0.0.0` (Linux) | Network interface to bind to. |
| `DASHBOARD_TOKEN` | *(empty — disabled)* | When set, all `/api/*` endpoints and WebSocket connections require this token. |

When `DASHBOARD_TOKEN` is enabled:
- Open `http://<host>:<port>/?token=<your-token>` once (the UI saves the token to `localStorage` and strips it from the URL), or enter it in the browser prompt.
- API clients can authenticate via `X-API-Token: <token>` or `Authorization: Bearer <token>`.

---

## ⚙️ Configuration

Services are stored in `config/services.json` (git-ignored). On first launch, it is automatically copied from `config/services.json.example`.

### Example `services.json`:

```json
[
  {
    "id": "telegram-bot-demo",
    "name": "Sample Telegram Bot",
    "category": "Telegram Bot",
    "cwd": "./sample-bot",
    "command": "npm start",
    "icon": "🤖",
    "webhookUrl": "",
    "scheduleTime": "",
    "autoStart": false,
    "autoRestart": true,
    "enabled": true,
    "env": {}
  }
]
```

### Configuration Fields:

| Field | Type | Description |
| :--- | :--- | :--- |
| `id` | `string` | Unique identifier for the service. |
| `name` | `string` | Display name in the control panel. |
| `category` | `string` | Grouping category (e.g. `Telegram Bot`, `Network`). |
| `cwd` | `string` | Working directory where the command executes. |
| `command` | `string` | Command line to execute (e.g., `npm start`, `python bot.py`). |
| `icon` | `string` | Emoji icon displayed on the card and terminal tab. |
| `webhookUrl` | `string` | Optional `http(s)` webhook URL for crash notifications. |
| `scheduleTime` | `string` | Optional daily auto-start time in `HH:MM` format. |
| `autoStart` | `boolean` | Automatically start when the dashboard server boots. |
| `autoRestart` | `boolean` | Automatically restart if the process crashes. |
| `enabled` | `boolean` | Enable or disable the service in the dashboard. |
| `env` | `object` | Additional environment variables passed to the process. |

---

## 📂 Project Structure

```
bot-manager-dashboard/
├── config/
│   └── services.json.example   # Example service configuration template
├── public/
│   ├── index.html              # Dashboard Web UI layout
│   ├── style.css               # Styling & adaptive desktop/mobile/TV layout
│   ├── app.js                  # Frontend WebSocket client, i18n & state
│   ├── lucide.min.js           # Bundled offline Lucide icon library
│   ├── manifest.json           # PWA manifest
│   ├── icon.png                # Application icon
│   └── preview.jpg             # Dashboard preview screenshot
├── main.js                     # Windows standalone App Mode launcher
├── server.js                   # Express API, WebSocket & process manager
├── sync_manager.js             # Optional PC ↔ TV Box sync & status module
├── start_dashboard.bat         # Windows batch launcher
├── start_hidden.vbs            # Silent background VBS launcher
├── make_shortcut.ps1           # PowerShell desktop shortcut generator
├── package.json
├── README.md                   # English documentation
└── README.ru.md                # Russian documentation
```

---

## 📄 License

This project is licensed under the [MIT License](LICENSE).
