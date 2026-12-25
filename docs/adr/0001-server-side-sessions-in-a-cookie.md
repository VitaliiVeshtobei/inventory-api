# Server-side sessions in a cookie

Employees authenticate with a session stored in SQLite. The browser holds only a random token in an `HttpOnly; Secure; SameSite=Lax` cookie, and the database stores a hash of that token. We chose this over JWT because logout, password reset and deactivation must take effect immediately, and a lookup in the local SQLite database on each request is cheap.

## Considered Options

- **JWT**: needs no lookup, but revoking a token before it expires requires a server-side list, which removes that advantage.
- **`Authorization: Bearer` header**: works for a frontend on any domain, but the token must be kept where page JavaScript, and so an XSS attack, can read it.

## Consequences

- Production needs HTTPS, and the frontend must be on the same site as the API.
- `SameSite=Lax` still sends the cookie on cross-site top-level `GET` navigation, so `GET` endpoints must never change data.
