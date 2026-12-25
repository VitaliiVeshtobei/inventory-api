# Inventory API

Inventory management API for a small shop. The project is a skeleton for now: it has a database connection, tests and a health check, but no business logic.

Stack: TypeScript, Express, Drizzle ORM, SQLite.

## Getting started

Requires Node.js 24 or later.

```sh
npm install
npm run dev
curl -i http://localhost:3000/health
```

The API responds with status 200 and `{"status":"ok"}`.

## Configuration

All variables are optional. To change them, copy `.env.example` to `.env`.

| Variable        | Default               | Meaning              |
| --------------- | --------------------- | -------------------- |
| `PORT`          | `3000`                | HTTP port            |
| `DATABASE_PATH` | `./data/inventory.db` | Path to the database |

The server does not start if a value is invalid.

## Commands

| Command               | What it does                               |
| --------------------- | ------------------------------------------ |
| `npm run dev`         | Run the server and restart it on changes   |
| `npm run build`       | Compile to `dist/`                         |
| `npm start`           | Run the compiled server                    |
| `npm test`            | Run the tests                              |
| `npm run check`       | Run Biome, the type check and the tests    |
| `npm run format`      | Format the code and apply safe lint fixes  |
| `npm run db:generate` | Create a migration from the schema changes |

## Structure

Code is grouped by feature. `src/app.ts` builds the Express app from a database, and `src/server.ts` reads the configuration and starts it.

## Database

Tables are defined in `src/db/schema.ts`. Migrations live in `drizzle/` and are committed to git. The server applies pending migrations on startup, before it opens the port. Back up the database file before you deploy a risky migration.

Tests use a new in-memory database each time and never touch the database file.

## Errors

Errors have one format:

```json
{ "error": { "code": "NOT_FOUND", "message": "Route not found" } }
```

`GET /health` is the exception: it responds with status 503 and `{"status":"error"}` when the database is unavailable.
