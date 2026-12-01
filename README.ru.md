# 🚀 Bot Launchpad — Панель управления

<p align="center">
  <b>🌐 Язык / Language:</b>
  <b>Русский</b> •
  <a href="README.md">English</a>
</p>

---

Лёгкая кроссплатформенная **Панель управления ботами и фоновыми процессами** для **Windows** и **Linux / Android (Termux)**. Предназначена для запуска, мониторинга и управления Telegram/Discord ботами, скриптами, AI-агентами и ngrok-туннелями через единый веб-интерфейс.

![Интерфейс панели Bot Launchpad](public/preview.jpg)

## ✨ Возможности

- **⚡ Управление процессами в реальном времени**: запуск, остановка и перезапуск сервисов из веб-интерфейса.
- **📜 Живые логи (WebSocket) и вкладки**: потоковый вывод `stdout` / `stderr` в реальном времени, переключение между вкладками, копирование и экспорт в `.log`.
- **🧠 Мониторинг RAM и Uptime**: отслеживание времени работы и потребления памяти (`tasklist` на Windows и прямое чтение `/proc/<pid>/status` на Linux/Termux).
- **🔄 Авто-перезапуск и защита от циклов падения**: автоматический перезапуск упавших процессов с паузой (backoff) при серии крашей.
- **⏰ Запуск по расписанию**: ежедневный автозапуск сервисов в заданное время (`ЧЧ:ММ`).
- **🔑 Встроенный редактор `.env`**: просмотр и редактирование файла `.env` каждого сервиса прямо в панели.
- **🔔 Webhook-уведомления**: оповещения в Discord или Telegram при аварийном завершении процесса.
- **🔐 Авторизация по токену**: опциональная защита REST API и WebSocket через `DASHBOARD_TOKEN` (с `timingSafeEqual`) и ограничение CORS локальной сетью.
- **🌐 Двуязычный оффлайн-интерфейс**: переключение `RU / EN`, локальные иконки `lucide.min.js` (без зависимости от CDN), поиск по сервисам, изменяемая ширина панелей и адаптивная вёрстка для мобильных и ТВ-приставок.
- **🖥️ Десктопный и скрытый режимы Windows**: автономное окно Microsoft Edge App Mode, фоновый VBS-запуск без консоли и генератор ярлыков PowerShell.

---

## 🛠️ Быстрый старт

### 1. Требования

- [Node.js](https://nodejs.org/) (версия 16 или выше)
- Windows (для десктопного режима и ярлыков) или Linux / Android Termux (для работы 24/7)

### 2. Установка

Клонируйте репозиторий и установите зависимости:

```bash
git clone https://github.com/ALEVOLDON/bot-manager-dashboard.git
cd bot-manager-dashboard
npm install
```

### 3. Запуск панели

#### Вариант А: Прямой запуск Node-сервера
```bash
npm start
```
Откройте в браузере [http://localhost:4000](http://localhost:4000).

#### Вариант Б: Оконный десктопный режим (Windows)
```bash
npm run app
```
Или дважды кликните по файлу `start_dashboard.bat`.

#### Вариант В: Создание ярлыков на Рабочем столе (Windows)
```powershell
powershell -ExecutionPolicy Bypass -File make_shortcut.ps1
```
Скрипт создаст:
- **Bot Launchpad.lnk**: прямой запуск.
- **Bot Launchpad (Silent Mode).lnk**: скрытый запуск в фоне через `start_hidden.vbs`.

#### Вариант Г: Linux / Android Termux (24/7 через PM2)
```bash
PORT=8080 DASHBOARD_TOKEN="your-strong-secret-token" pm2 start server.js --name Bot-Manager-Dashboard
pm2 save
```

---

## 🔐 Переменные окружения и безопасность

| Переменная | По умолчанию | Описание |
| :--- | :--- | :--- |
| `PORT` | `4000` | Порт HTTP- и WebSocket-сервера. |
| `HOST` | `127.0.0.1` (Windows) / `0.0.0.0` (Linux) | Сетевой интерфейс прослушивания. |
| `DASHBOARD_TOKEN` | *(пусто — отключено)* | При задании все запросы `/api/*` и WebSocket требуют этот токен. |

Если `DASHBOARD_TOKEN` включён:
- Откройте один раз `http://<host>:<port>/?token=<ваш-токен>` (интерфейс сохранит токен в `localStorage` и уберёт его из адресной строки) либо введите токен в появившемся диалоге.
- В API-запросах передавайте заголовок `X-API-Token: <токен>` или `Authorization: Bearer <токен>`.

---

## ⚙️ Конфигурация

Список сервисов хранится в `config/services.json` (исключён из Git). При первом запуске файл автоматически создаётся из шаблона `config/services.json.example`.

### Пример `services.json`:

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

### Описание параметров:

| Поле | Тип | Описание |
| :--- | :--- | :--- |
| `id` | `string` | Уникальный идентификатор сервиса. |
| `name` | `string` | Отображаемое название в панели управления. |
| `category` | `string` | Категория (например, `Telegram Bot`, `Network`). |
| `cwd` | `string` | Рабочая директория для выполнения команды. |
| `command` | `string` | Команда запуска (например, `npm start`, `python bot.py`). |
| `icon` | `string` | Emoji-иконка для карточки сервиса и вкладки логов. |
| `webhookUrl` | `string` | Необязательный `http(s)` Webhook URL для уведомлений о крашах. |
| `scheduleTime` | `string` | Необязательное время ежедневного автозапуска (`ЧЧ:ММ`). |
| `autoStart` | `boolean` | Автоматический запуск при старте сервера панели. |
| `autoRestart` | `boolean` | Автоматический перезапуск при падении процесса. |
| `enabled` | `boolean` | Включён ли сервис в панели управления. |
| `env` | `object` | Дополнительные переменные окружения процесса. |

---

## 📂 Структура проекта

```
bot-manager-dashboard/
├── config/
│   └── services.json.example   # Шаблон конфигурации сервисов
├── public/
│   ├── index.html              # Веб-интерфейс
│   ├── style.css               # Стили и адаптивная вёрстка (ПК / мобильные / ТВ)
│   ├── app.js                  # Клиентская логика, WebSocket и локализация
│   ├── lucide.min.js           # Локальная библиотека иконок Lucide (оффлайн)
│   ├── manifest.json           # PWA-манифест
│   ├── icon.png                # Иконка приложения
│   └── preview.jpg             # Скриншот интерфейса панели
├── main.js                     # Запуск десктопного окна (Windows)
├── server.js                   # Бэкенд Express, WebSocket и менеджер процессов
├── sync_manager.js             # Опциональный модуль синхронизации ПК ↔ ТВ-приставка
├── start_dashboard.bat         # Bat-скрипт запуска
├── start_hidden.vbs            # VBS-скрипт скрытого запуска
├── make_shortcut.ps1           # PowerShell-скрипт создания ярлыков
├── package.json
├── README.md                   # Английская документация
└── README.ru.md                # Русская документация
```

---

## 📄 Лицензия

Проект распространяется под открытой лицензией [MIT License](LICENSE).
