# AuctionHub

> Full project description (English). Russian version — [README.ru.md](./README.ru.md).

**AuctionHub** is a full-stack online auction platform with live bidding,
multiple auction types, balance reservation, and a Telegram notification bot.

---

## Contents

- [Overview](#overview)
- [Features](#features)
- [Architecture](#architecture)
- [Tech stack](#tech-stack)
- [Project structure](#project-structure)
- [Requirements](#requirements)
- [Quick start](#quick-start)
- [Environment variables](#environment-variables)
- [Telegram bot setup](#telegram-bot-setup)
- [API](#api)
- [API documentation (Swagger)](#api-documentation-swagger)
- [Database and migrations](#database-and-migrations)
- [Testing](#testing)
- [Development (hot reload)](#development-hot-reload)
- [Internationalization](#internationalization)

---

## Overview

AuctionHub lets users list items for sale, participate in real-time auctions, and
manage their balance. It supports three auction types, safe balance reservation
on bids and purchases, and Telegram notifications (outbid alerts, wins, auction
endings, sale of your own lot, and more).

The backend is a Go monolith, with a separate React SPA frontend and a separate
bot service (TypeScript/grammY). All parts share a single PostgreSQL database.

## Features

- **Three auction types**
  - *Fixed* — one-click purchase at a fixed price.
  - *Dutch* — price automatically declines linearly from base to floor; the
    first buyer wins the lot.
  - *English* — classic bidding; the highest bid wins; the seller is paid when
    the auction ends.
- **Live bidding** over WebSocket (`/api/ws/lot/:id`): instant updates of the
  current price and lot status for all viewers.
- **Balance reservation:** placing a bid reserves the amount; on purchase the
  reservation is released and the balance is debited. Reserved funds are **not**
  spendable again (available = balance − reserved).
- **Account area:** profile, balance top-up, transaction history, "My Bids",
  "My Lots", "My Purchases", settings.
- **Telegram integration:** account linking via a deep link and notifications
  (outbids, wins, auction ending soon, sale/completion of your own lot, balance,
  your lots).
- **Bilingual UI (RU/EN)** on the website and in the bot, with language switch.
- **Security:** access/refresh JWT, password hashing (bcrypt), idempotent
  purchase protection, per-IP rate limiting.

## Architecture

```
┌────────────┐     HTTPS /api     ┌──────────────────┐
│   Browser  │ ─────────────────▶ │  web (nginx SPA) │
│  (React)   │                    └────────┬─────────┘
└────────────┘                            │  proxy /api, /api/ws, /static
                                         ▼
                                 ┌──────────────────┐
                                 │   app (Go/gin)    │
                                 │  REST + WebSocket│
                                 └────────┬─────────┘
                                          │  SQL (pgx)
                                  ┌───────▼────────┐
                                  │  PostgreSQL 15  │
                                  └────────────────┘

┌────────────┐  polling (interval) ┌──────────────────┐
│ Telegram   │◀──── notifications───│  bot (grammY TS)  │
│  users     │                     └────────┬─────────┘
└────────────┘                              │  SQL (pg)
                                       (same PostgreSQL)
```

The bot's notification loop runs as a separate process and polls the database
directly.

## Tech stack

| Layer     | Technologies                                              |
|-----------|-----------------------------------------------------------|
| Backend   | Go 1.22+, gin, pgx v5, golang-migrate, gorilla/websocket  |
| Frontend  | React 18, TypeScript, Vite, Tailwind CSS v4, React Router|
| Bot       | TypeScript, grammY, node-postgres (`pg`)                   |
| Database  | PostgreSQL 15                                             |
| Infra     | Docker Compose (app, web, postgres, pgadmin, bot)         |
| Auth      | JWT (access 15 min + refresh 7 days), bcrypt             |

## Project structure

```
.
├── main.go                 # backend entrypoint, routes, graceful shutdown
├── internal/
│   ├── config/             # env-based configuration
│   ├── db/                 # connection pool, migrations
│   │   └── migrations/     # SQL migrations (golang-migrate)
│   ├── models/             # domain models
│   ├── repository/         # data access (SQL)
│   ├── service/            # business logic (auctions, price ticker)
│   ├── handler/            # HTTP handlers (auth, lots)
│   ├── middleware/         # JWT, rate limit, timeout
│   ├── utils/              # JWT, passwords, tokens
│   └── ws/                 # WebSocket manager
├── web/                    # SPA frontend (React + Vite)
│   └── src/
│       ├── api.ts          # API client
│       ├── auth.tsx        # auth context
│       ├── i18n.tsx        # internationalization
│       ├── pages/          # pages (LotsList, LotDetail, MyLots, ...)
│       └── components/     # Navbar, Toast, ...
├── bot/                    # Telegram bot (grammY)
│   └── src/
│       ├── index.ts        # commands, menu, handlers
│       ├── db.ts           # DB queries
│       ├── notify.ts       # notification loop
│       └── i18n.ts         # bot localization
├── docker-compose.yml      # production stack
├── compose.dev.yml         # backend hot reload (air)
├── Dockerfile              # backend
└── web/Dockerfile, bot/Dockerfile
```

## Requirements

- Docker and Docker Compose (to run the whole stack).
- For local development without Docker: Go 1.22+, Node.js 24+, PostgreSQL 15.
- For the Telegram bot: a bot token from @BotFather.

## Quick start

```bash
# 1. Copy the example environment and optionally set the bot token
cp .env.example .env

# 2. Start the whole stack
docker compose up --build
```

After startup:

| Service  | URL                                                  |
|----------|------------------------------------------------------|
| Website  | http://localhost:8081                                |
| API      | http://localhost:8080 (proxied by nginx)             |
| pgAdmin  | http://localhost:5050 (admin@local.dev / admin)      |
| Postgres | localhost:5432 (postgres / postgres)                 |

Stop: `docker compose down`. Reset the DB: `docker compose down -v`.

## Environment variables

Provided via `.env` (or directly in the environment). Key variables:

### Backend (`app`)

| Variable                | Default                                   | Purpose                          |
|-------------------------|-------------------------------------------|----------------------------------|
| `DATABASE_URL`          | `postgres://postgres:postgres@postgres:5432/auctionhub?sslmode=disable` | DB connection string |
| `HTTP_ADDR`             | `:8080`                                   | HTTP server address              |
| `JWT_SECRET`            | `dev-secret-change-me`                    | JWT signing secret               |
| `ACCESS_TOKEN_EXPIRY_MIN` | `15`                                    | Access token lifetime (min)      |
| `REFRESH_TOKEN_EXPIRY_DAYS` | `7`                                  | Refresh token lifetime (days)    |
| `TICK_INTERVAL_SEC`     | `10`                                      | Auction price recompute interval |
| `SHUTDOWN_TIMEOUT_SEC`   | `5`                                       | Graceful shutdown timeout        |
| `REQUEST_TIMEOUT_SEC`    | `10`                                      | Incoming request timeout         |
| `RATE_LIMIT_PER_MIN`     | `120`                                     | Per-IP request limit per minute  |
| `STATIC_DIR`            | `./static`                                | Uploaded images directory        |
| `TG_BOT_USERNAME`       | _(empty)_                                 | Bot username (for deep link)     |

### Bot (`bot`)

| Variable                | Default | Purpose                                        |
|-------------------------|---------|------------------------------------------------|
| `DATABASE_URL`          | see above | Same DB as the backend                         |
| `TG_BOT_TOKEN`          | _(empty)_ | Bot token. If empty, the bot does not start    |
| `TG_BOT_USERNAME`       | _(empty)_ | Bot username                                   |
| `TG_NOTIFY_INTERVAL_SEC`| `10`     | Notification loop interval                     |
| `TG_ENDING_WARN_MIN`    | `15`     | Warn about auctions ending within N minutes    |

## Telegram bot setup

1. Create a bot via [@BotFather](https://t.me/BotFather) and get `TG_BOT_TOKEN`.
2. Put the token in `.env` (`TG_BOT_TOKEN=...`, `TG_BOT_USERNAME=...`).
3. Rebuild and start the stack: `docker compose up --build`.
4. In your profile on the site (`/settings`), click "Connect Telegram" — a deep
   link like `https://t.me/<bot>?start=<token>` is generated.
5. Open the link and press "Start". The account is linked and the bot sends a menu.

Bot commands: `/start`, `/help`, `/status`, `/balance`, `/mybids`, `/mylots`,
`/lang`. A persistent menu with buttons (balance, bids, status, lots, language)
is available. Bot language is switched via inline buttons (RU/EN).

> If `TG_BOT_TOKEN` is not set, the `bot` service starts but logs
> "Telegram bot disabled" and does not connect to Telegram — the other services
> keep working.

## API

Base path: `/api`. Unauthorized/error responses return JSON
`{ "error": "<message>" }`.

### Authentication

| Method | Path                 | Description                              |
|--------|----------------------|------------------------------------------|
| POST   | `/api/auth/register` | Register                                 |
| POST   | `/api/auth/login`    | Login, returns access + refresh tokens   |
| POST   | `/api/auth/refresh`  | Refresh access token using refresh token |
| POST   | `/api/auth/logout`   | Revoke refresh token                     |

### Profile and balance (JWT required)

| Method | Path                   | Description                  |
|--------|------------------------|------------------------------|
| GET    | `/api/me`              | User profile                 |
| POST   | `/api/me/deposit`      | Top up balance               |
| GET    | `/api/me/bids`         | My active bids               |
| GET    | `/api/me/transactions` | Balance history              |
| GET    | `/api/me/settings`     | Settings (Telegram handle)   |
| POST   | `/api/me/telegram`     | Save Telegram handle         |
| POST   | `/api/me/telegram/link`| Create linking token/link    |

### Lots

| Method | Path                 | Description                                          |
|--------|----------------------|-----------------------------------------------------|
| GET    | `/api/lots`          | List (filters: `search`, `status`, `auction_type`, `owner`, `buyer`, `page`, `limit`). Public. |
| GET    | `/api/lots/:id`      | Lot details                                         |
| GET    | `/api/lots/:id/bids` | Bid history for a lot                               |
| POST   | `/api/lots`          | Create lot (JWT)                                    |
| PUT    | `/api/lots/:id`      | Edit (owner / moderator)                            |
| DELETE | `/api/lots/:id`      | Delete (owner / moderator)                          |
| POST   | `/api/lots/:id/buy`  | Fixed-price purchase (idempotency key)              |
| POST   | `/api/lots/:id/bid`  | Place a bid (English/Dutch)                         |

### Misc

| Method | Path            | Description                             |
|--------|-----------------|-----------------------------------------|
| GET    | `/api/healthz`  | Healthcheck (`{"status":"ok"}`)         |
| GET    | `/api/ws/lot/:id` | WebSocket for live lot updates         |

"My Lots" and "My Purchases" on the frontend are `/api/lots?owner=<id>` and
`/api/lots?buyer=<id>` respectively.

## API documentation (Swagger)

The REST API is documented with **Swagger UI** (OpenAPI 2.0), generated from
source annotations via [swaggo](https://github.com/swaggo/swag).

- UI (via nginx): http://localhost:8081/swagger/index.html
- UI (direct to backend): http://localhost:8080/swagger/index.html
- Raw spec: http://localhost:8080/swagger/doc.json (`swagger: "2.0"`)

Protected endpoints use the `BearerAuth` security scheme. Click **Authorize** in
the UI and enter `Bearer <access_token>`.

To regenerate the docs after changing handler annotations:

```bash
swag init -g main.go --output docs
```

The generated `docs/` package is committed, so the app builds without `swag`
installed. Request bodies are described by DTOs in
`internal/handler/swagger_dto.go`; response models reuse `internal/models`.

## Database and migrations

Migrations live in `internal/db/migrations/*.sql` and are applied automatically
on backend startup (golang-migrate, table `schema_migrations`). The schema
includes users (`users`, with `balance`, `reserved`, `telegram`, `tg_chat_id`,
`tg_lang`), lots (`lots`), bids (`bids`), price events (`price_events`), balance
history (`balance_history`), refresh tokens (`refresh_tokens`), purchase
idempotency (`idempotency_keys`), and the bot notification log
(`tg_notify_log`).

`balance_history.reserved_after` stores a snapshot of reserved funds so the
history can show the available balance at the time of each operation.

## Testing

```bash
# Go (backend) — pure logic: price math, JWT, passwords, validation
go test ./...

# Frontend (web) — vitest
cd web && npm test

# Bot — vitest
cd bot && npm test
```

Covered: pure, DB-free functions — Dutch auction price calculation, JWT
generation/parsing, password hashing, email/password/Telegram-handle validation,
API error mapping, and bot i18n / notification logic.

## Development (hot reload)

For live backend rebuilds, `air` is used via an extra compose file:

```bash
docker compose -f docker-compose.yml -f compose.dev.yml up --build
```

The frontend is best run locally with Vite (`cd web && npm run dev`) for HMR.
The bot runs via `tsx` (`cd bot && npm start`).

## Internationalization

- **Website:** `web/src/i18n.tsx` — `ru`/`en` dictionaries, `useI18n()` hook.
- **Bot:** `bot/src/i18n.ts` — `ru`/`en` dictionaries, `t(lang, key, vars)`.
  Bot language is stored in `users.tg_lang` and switched via inline buttons.

---

License: see the separate file (if present).
