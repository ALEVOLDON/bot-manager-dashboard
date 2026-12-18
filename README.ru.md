# Bot Launchpad

Язык: **Русский** | [English](README.md)

Лёгкая кроссплатформенная панель управления фоновыми процессами (Telegram/Discord боты, скрипты, туннели) для **Windows** и **Linux / Android (Termux)** с единым веб-интерфейсом.

![Bot Launchpad](public/preview.jpg)

## Возможности

- **Управление процессами:** запуск, остановка и перезапуск команд из веб-интерфейса.
- **Живые логи:** потоковый вывод `stdout` / `stderr` через WebSocket, вкладки, копирование, очистка и экспорт в `.log`.
- **Мониторинг памяти и uptime:** счётчик времени работы и потребления RAM (один пакетный вызов `tasklist` на Windows и прямое чтение `/proc/<pid>/status` на Linux/Termux).
- **Автоперезапуск с backoff:** перезапуск упавших процессов с паузой 60 секунд после 5 крашей подряд.
- **Расписание:** ежедневный автозапуск в заданное время (`ЧЧ:ММ`).
- **Редактор `.env`:** просмотр и редактирование файла `.env` сервиса прямо из панели (с проверкой рабочей директории).
- **Webhook-уведомления:** опциональные `http(s)` оповещения о крашах (таймаут 5 с, блокировка loopback/link-local адресов).
- **Авторизация и CORS:** опциональный `DASHBOARD_TOKEN` для REST API и WebSocket (`timingSafeEqual`), а также фильтрация CORS по локальным адресам.
- **Оффлайн и адаптивный UI:** плоская тёмная тема, переключение `RU / EN`, локальные иконки `lucide.min.js` (без CDN), поиск, изменяемая ширина панелей, мобильная навигация и компактный режим для Android TV-приставок.
- **Лаунчеры для Windows:** отдельное окно Edge App Mode, скрытый VBS-запуск и генератор ярлыков PowerShell.

## Быстрый старт

### Требования

- [Node.js](https://nodejs.org/) v16 или выше
- Windows (для десктопного окна и ярлыков) или Linux / Android Termux (для работы 24/7)

### Установка

```bash
git clone https://github.com/ALEVOLDON/bot-manager-dashboard.git
cd bot-manager-dashboard
npm install
```

### Запуск

**Только сервер:**
```bash
npm start
```
Откройте http://localhost:4000.

**Отдельное окно (Windows):**
```bash
npm run app
```
Или дважды кликните `start_dashboard.bat`.

**Создание ярлыков (Windows):**
```powershell
powershell -ExecutionPolicy Bypass -File make_shortcut.ps1
```
Создаёт `Bot Launchpad.lnk` (прямой запуск) и `Bot Launchpad (Silent Mode).lnk` (фон через `start_hidden.vbs`).

**Linux / Android Termux (PM2):**
```bash
PORT=8080 DASHBOARD_TOKEN="your-strong-secret-token" pm2 start server.js --name Bot-Manager-Dashboard
pm2 save
```

## Переменные окружения

| Переменная | По умолчанию | Описание |
| :--- | :--- | :--- |
| `PORT` | `4000` | Порт HTTP- и WebSocket-сервера. |
| `HOST` | `127.0.0.1` (Windows) / `0.0.0.0` (Linux) | Интерфейс прослушивания. При привязке не на loopback без `DASHBOARD_TOKEN` пишет предупреждение в консоль. |
| `DASHBOARD_TOKEN` | *(пусто)* | Включает авторизацию по токену для `/api/*` и WebSocket. |
| `TVBOX_IP` | `192.168.0.103` | IP-адрес Android TV-приставки для `sync_manager.js`. |

Если `DASHBOARD_TOKEN` задан:
- Откройте один раз `http://<host>:<port>/?token=<ваш-токен>` (сохранится в `localStorage` и исчезнет из URL) либо введите токен в диалоге.
- Для API-запросов используйте `X-API-Token: <токен>` или `Authorization: Bearer <токен>`.

## Конфигурация

Сервисы хранятся в `config/services.json` (в `.gitignore`). При первом запуске копируется из `config/services.json.example`.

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

| Поле | Тип | Описание |
| :--- | :--- | :--- |
| `id` | `string` | Уникальный идентификатор сервиса. |
| `name` | `string` | Название в интерфейсе. |
| `category` | `string` | Категория (например, `Telegram Bot`, `Network`). |
| `cwd` | `string` | Рабочая директория процесса и его файла `.env`. |
| `command` | `string` | Команда запуска (например, `npm start`, `python bot.py`). |
| `icon` | `string` | Опциональная подсказка иконки (мапится на векторную иконку Lucide). |
| `webhookUrl` | `string` | Опциональный внешний `http(s)` URL для уведомлений о крашах. |
| `scheduleTime` | `string` | Опциональное время ежедневного автозапуска (`ЧЧ:ММ`). |
| `autoStart` | `boolean` | Автозапуск при старте сервера панели. |
| `autoRestart` | `boolean` | Автоперезапуск при аварийном завершении. |
| `enabled` | `boolean` | Разрешён ли запуск сервиса. |
| `env` | `object` | Дополнительные переменные окружения процесса. |

## Структура проекта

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
├── main.js               # Окно Edge App Mode (Windows)
├── server.js             # Express API, WebSocket и менеджер процессов
├── sync_manager.js       # Опциональная синхронизация ПК <-> ТВ-приставка (кэш ADB)
├── start_dashboard.bat
├── start_hidden.vbs
├── make_shortcut.ps1
├── package.json
├── README.md
└── README.ru.md
```

## Лицензия

[MIT](LICENSE)
