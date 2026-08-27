# AuctionHub

**AuctionHub** — a full-stack online auction platform with live bidding, multiple
auction types, balance reservation, and a Telegram notification bot.

| | |
|---|---|
| 🇷🇺 | [Полное описание на русском](./README.ru.md) |
| 🇬🇧 | [Full description in English](./README.en.md) |

---

## Коротко / At a glance

- **Backend:** Go (gin, pgx v5, golang-migrate, gorilla/websocket)
- **Frontend:** React 18 + TypeScript + Vite + Tailwind CSS v4
- **Bot:** TypeScript (grammY) Telegram bot
- **DB:** PostgreSQL 15
- **Infra:** Docker Compose (app, web, postgres, pgadmin, bot)

### Основные возможности / Key features

- Аукционы трёх типов: фиксированная цена, голландский, английский.
- Покупка в один клик (fixed), ставки в реальном времени (WebSocket) для English/Dutch.
- Резервирование баланса: зарезервированные средства **нельзя** тратить.
- История баланса, «Мои ставки», «Мои лоты», «Мои покупки», настройки.
- Привязка Telegram и уведомления (перебитые ставки, победы, завершение, продажа лота, баланс, свои лоты).
- Двуязычный интерфейс (RU/EN) на сайте и в боте.

### Быстрый старт / Quick start

```bash
cp .env.example .env      # заполните TG_BOT_TOKEN / TG_BOT_USERNAME при желании
docker compose up --build
# Сайт:      http://localhost:8081
# API:       http://localhost:8080
# Swagger:   http://localhost:8081/swagger/index.html
# pgAdmin:   http://localhost:5050  (admin@local.dev / admin)
```

Полные инструкции, переменные окружения, описание API и запуск тестов — в
[русской](./README.ru.md) и [английской](./README.en.md) версиях.
