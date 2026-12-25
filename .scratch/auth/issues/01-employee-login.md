# 01: Employee login and access by default

**What to build:** The person who runs the server creates an employee with a command and types the password interactively. The employee logs in with the username and password, gets a session cookie for 12 hours, and can ask the API who is logged in. Every route except the health check and login requires a session, including routes that are added later. See the [spec](../spec.md) and ADR-0001.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] The create command adds an employee, and works both in development and from the compiled build
- [ ] The command asks for the password without displaying it, and does not accept it as an argument
- [ ] A duplicate username, or a username or password that breaks the spec's rules, prints the reason and exits with a non-zero code
- [ ] `POST /auth/login` responds 200 with `{ id, username }` and sets the session cookie; the case of the username does not matter
- [ ] The cookie is `HttpOnly`, `Secure` and `SameSite=Lax`, and its lifetime matches the session
- [ ] The database holds only a hash of the session token and a salted `scrypt` hash of the password, with the parameters from the spec
- [ ] `GET /auth/me` responds 200 with `{ id, username }` of the current employee
- [ ] A session stops working 12 hours after login, and requests do not extend it
- [ ] An employee can have several sessions at once
- [ ] Without a valid session, every route except `GET /health` and `POST /auth/login` responds 401 `UNAUTHENTICATED`, including unknown routes
- [ ] With a valid session, an unknown route responds 404; the existing test for unknown routes is updated to cover both cases
- [ ] Request handlers behind the check can read the current employee
- [ ] An unknown username and a wrong password get an identical 401 `INVALID_CREDENTIALS`, and a password hash is computed in both cases
- [ ] Malformed JSON, or missing or empty login fields, respond 400 `INVALID_REQUEST`; unexpected errors still respond 500
- [ ] `COOKIE_SECURE` defaults to `true`, `false` removes the `Secure` attribute, and any other value stops the server at startup
- [ ] The README and the example environment file cover creating the first employee, login, `/auth/me`, access by default, the error codes and `COOKIE_SECURE`
- [ ] No new npm packages
