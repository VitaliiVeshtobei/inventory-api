# Inventory API

Inventory management API for a small shop. It has employee login, a product catalogue, receipts and issues that make up the stock, and the movement history of each product.

Stack: TypeScript, Express, Drizzle ORM, SQLite.

## Getting started

Requires Node.js 24 or later.

```sh
npm install
npm run dev
curl -i http://localhost:3000/health
```

The API responds with status 200 and `{"status":"ok"}`.

The rest of the API is only for employees, so [create the first employee](#create-an-employee).

## Configuration

All variables are optional. To change them, copy `.env.example` to `.env`.

| Variable        | Default               | Meaning                                                  |
| --------------- | --------------------- | -------------------------------------------------------- |
| `PORT`          | `3000`                | HTTP port                                                |
| `DATABASE_PATH` | `./data/inventory.db` | Path to the database                                     |
| `COOKIE_SECURE` | `true`                | `true`: browsers send the session cookie only over HTTPS |

Set `COOKIE_SECURE=false` only for local development over plain HTTP. Production needs HTTPS and the default value.

The server does not start if a value is invalid.

## Commands

| Command                 | What it does                               |
| ----------------------- | ------------------------------------------ |
| `npm run dev`           | Run the server and restart it on changes   |
| `npm run build`         | Compile to `dist/`                         |
| `npm start`             | Run the compiled server                    |
| `npm run employees`     | Manage employees with the compiled build   |
| `npm run employees:dev` | Manage employees during development        |
| `npm test`              | Run the tests                              |
| `npm run check`         | Run Biome, the type check and the tests    |
| `npm run format`        | Format the code and apply safe lint fixes  |
| `npm run db:generate`   | Create a migration from the schema changes |

## Authentication

### Create an employee

There is no registration. Whoever runs the server creates employees with a command:

```sh
npm run employees:dev -- create olena
```

After `npm run build`, the same command for the compiled build is `npm run employees -- create olena`.

The command asks for the password and does not display it. The password is not accepted as an argument, so that it does not stay in the shell history. If the command fails, it prints the reason and exits with a non-zero code.

- A username has 3 to 32 characters: Latin letters, digits, `.`, `_` and `-`. It is stored in lower case.
- A password has 12 to 128 characters.

### Manage an employee's access

| Command                     | What it does                                                        |
| --------------------------- | ------------------------------------------------------------------- |
| `reset-password <username>` | Ask for a new password, replace the old one and end all sessions    |
| `deactivate <username>`     | Prevent login and end all sessions, but keep the employee on record |
| `activate <username>`       | Let a deactivated employee log in again with the same password      |

Run them in the same way as `create`:

```sh
npm run employees:dev -- reset-password olena
npm run employees:dev -- deactivate olena
npm run employees:dev -- activate olena
```

For the compiled build, use `npm run employees --` instead. The server can keep running: a reset or deactivation takes effect immediately and does not affect other employees.

- The rules for a new password are the same as for `create`.
- A password reset does not activate a deactivated employee.
- Activation does not restore the sessions that ended.

### Log in and out

| Endpoint            | Request                  | Success                                 |
| ------------------- | ------------------------ | --------------------------------------- |
| `POST /auth/login`  | `{ username, password }` | 200 `{ id, username }`, sets the cookie |
| `POST /auth/logout` | none                     | 204, clears the cookie                  |
| `GET /auth/me`      | none                     | 200 `{ id, username }`                  |

Login sets a session cookie that page JavaScript cannot read. A session lasts 12 hours from login, and requests do not extend it. An employee can have several sessions at once. The case of the username does not matter.

Logout ends only the current session, and it takes effect immediately. The employee's other sessions keep working. Logout requires a session, so a repeated logout responds 401.

Every successful login deletes all expired sessions from the database.

### Limit on password guessing

After 10 consecutive failed logins for a username, login for it is blocked for 15 minutes. It then responds 429 `TOO_MANY_ATTEMPTS`, even to the correct password. The `Retry-After` header says in how many seconds to retry. Attempts during the block do not extend it.

- A successful login resets the count. The count is also forgotten 15 minutes after the last failure.
- Usernames that do not exist are blocked in the same way. A block does not affect other usernames.
- Employees who are already logged in continue to work.
- The counts live in the memory of the server process, so a restart clears them and ends all blocks.
- A password reset does not end a block. Wait until it ends, or restart the server.

### Access by default

Every route requires a session, except `GET /health` and `POST /auth/login`. Without one, any other route responds 401, even if it does not exist.

In `src/app.ts`, mount new routers after `requireEmployee`. Their handlers get the employee who made the request from `currentEmployee(res)`.

## Products

Every employee can use all product endpoints.

| Endpoint                       | Request                      | Success          |
| ------------------------------ | ---------------------------- | ---------------- |
| `POST /products`               | `{ name, sku, unit }`        | 201, product     |
| `GET /products`                | `?archived` optional         | 200, `{ items }` |
| `GET /products/:id`            | none                         | 200, product     |
| `PATCH /products/:id`          | any of `{ name, sku, unit }` | 200, product     |
| `POST /products/:id/archive`   | none                         | 200, product     |
| `POST /products/:id/unarchive` | none                         | 200, product     |

A product is `{ id, name, sku, unit, stock, archived }`, where `archived` is a boolean. A new product is active and has zero stock.

- The name has 1 to 200 characters. Two products can share a name.
- The SKU has 1 to 64 characters: Latin letters, digits, `.`, `_`, `-` and `/`. It is stored in upper case, and no two products, active or archived, can have the same one.
- The unit is `pcs`, `kg`, `l` or `m`. It is locked after the first movement: a change then responds 409 `UNIT_LOCKED`. Sending the current unit is not a change.
- Spaces around the name and the SKU are removed.
- An update contains at least one of the three fields. It applies completely or not at all.

The list contains all active products, also those with zero stock, without pages. With `?archived=true` it contains only the archived ones. `archived` accepts only `true` or `false`: any other value responds 400 `INVALID_REQUEST`. The list is sorted by name in Ukrainian alphabetical order, ignoring case. Equal names are sorted by id.

### Archive a product

Archive a product that the shop no longer works with. It leaves the list but stays on record: it and its history can still be read, its name and SKU can still be changed, and its SKU stays taken.

- Only a product with zero stock can be archived. Otherwise, archiving responds 409 `PRODUCT_IN_STOCK`.
- An archived product accepts no receipts or issues. They respond 409 `PRODUCT_ARCHIVED`, even if an issue is also larger than the stock.
- An unarchived product returns to the list and accepts movements again. To correct a movement of an archived product, unarchive it first.
- Repeating either request succeeds without a change.

## Receipts, issues and stock

A receipt brings a product into the warehouse. An issue takes it out, whatever the reason. Both are movements, and every employee can record them.

| Endpoint                      | Request                  | Success       |
| ----------------------------- | ------------------------ | ------------- |
| `POST /products/:id/receipts` | `{ quantity, comment? }` | 201, movement |
| `POST /products/:id/issues`   | `{ quantity, comment? }` | 201, movement |

A movement is `{ id, type, quantity, comment, createdAt, employee: { id, username } }`, where `type` is `receipt` or `issue`.

- The quantity is a JSON number in the unit of the product, greater than 0 and at most 1,000,000. It is whole for `pcs` and has up to 3 decimal places for `kg`, `l` and `m`.
- The comment is optional and has at most 500 characters. Spaces around it are removed. An empty or missing comment is `null` in the response.
- The server sets the time, in ISO 8601 and UTC. The author is the logged-in employee, whatever the request contains.

The stock of a product is the sum of its receipts minus the sum of its issues. It is never negative: an issue larger than the stock responds 409 `INSUFFICIENT_STOCK`, and the message states the stock.

Movements cannot be changed or deleted. To correct a mistake, record an opposite movement: an issue for a receipt that was too large, or a receipt for an issue that was too large. A comment can explain the correction.

To enter the opening stock, record an ordinary receipt for each product.

## Movement history

Every employee can read the movements of a product.

| Endpoint                      | Request                         | Success                      |
| ----------------------------- | ------------------------------- | ---------------------------- |
| `GET /products/:id/movements` | `?limit` and `?before` optional | 200, `{ items, nextBefore }` |

`items` holds the movements in the same format as above, sorted by id, newest first. Movements of a deactivated employee still show their author.

The history comes in pages:

- `limit` is the size of a page: 1 to 200, 50 by default.
- `before` is a movement id. The page then contains only older movements.
- `nextBefore` is the value of `before` for the next page. It is `null` if there are no older movements.

To read the whole history, repeat the request with `before` set to the last `nextBefore` until it is `null`. Movements recorded in the meantime do not shift the pages.

## Structure

Code is grouped by feature. `src/app.ts` builds the Express app from a database and the cookie setting, and `src/server.ts` reads the configuration and starts it.

## Database

Tables are defined in `src/db/schema.ts`. Migrations live in `drizzle/` and are committed to git. The server applies pending migrations on startup, before it opens the port. The employee commands apply them too. Back up the database file before you deploy a risky migration.

Tests use a new in-memory database each time and never touch the database file.

## Errors

Errors have one format:

```json
{ "error": { "code": "NOT_FOUND", "message": "Route not found" } }
```

| Status | Code                  | When                                                          |
| ------ | --------------------- | ------------------------------------------------------------- |
| 400    | `INVALID_REQUEST`     | The body cannot be read, or a field or parameter is invalid   |
| 401    | `UNAUTHENTICATED`     | There is no session, or it expired or ended                   |
| 401    | `INVALID_CREDENTIALS` | Login failed, whatever the reason                             |
| 404    | `NOT_FOUND`           | The route or the product does not exist, or the id is invalid |
| 409    | `SKU_TAKEN`           | Another product, active or archived, has this SKU             |
| 409    | `INSUFFICIENT_STOCK`  | The issue is larger than the stock                            |
| 409    | `PRODUCT_ARCHIVED`    | A receipt or an issue for an archived product                 |
| 409    | `PRODUCT_IN_STOCK`    | Archiving a product whose stock is not zero                   |
| 409    | `UNIT_LOCKED`         | Changing the unit of a product that has movements             |
| 429    | `TOO_MANY_ATTEMPTS`   | Login for this username is blocked for now                    |
| 500    | `INTERNAL_ERROR`      | Unexpected error                                              |

`GET /health` is the exception: it responds with status 503 and `{"status":"error"}` when the database is unavailable.
