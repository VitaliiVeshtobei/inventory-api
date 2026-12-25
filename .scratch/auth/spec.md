# Employee authentication

Status: ready-for-agent

## Problem Statement

The API has no authentication: anyone who can reach it can call every endpoint. Before inventory endpoints are added, the shop needs to be sure that only its employees can use the API, and that access ends as soon as someone leaves. A developer who adds an endpoint must not be able to leave it open by mistake.

## Solution

An employee logs in with a username and password and stays logged in for one shift. Every route requires authentication, except the health check and login. There is no registration: whoever runs the server creates and manages employees with commands on the server. Logout, a password reset and deactivation take effect immediately.

## User Stories

1. As an employee, I want to log in with my username and password, so that I can use the API.
2. As an employee, I want to log in without a work email, so that I can have access even if the shop never gave me one.
3. As an employee, I want the case of my username to be ignored, so that `Olena` and `olena` both let me in.
4. As an employee, I want one login to last 12 hours, so that I log in once per shift.
5. As an employee, I want to log out, so that nobody can continue my session on a shared computer.
6. As an employee, I want to be logged in on several devices at once, so that a login on one does not interrupt my work on another.
7. As an employee, I want logout to end only the current session, so that my other devices stay logged in.
8. As an employee, I want a clear response when login fails, so that I know to check my username and password.
9. As an employee, I want to be told when to retry after too many failed attempts, so that I know how long to wait.
10. As an employee who is already logged in, I want my session to survive a login lockout on my username, so that someone guessing my password does not stop my work.
11. As an employee, I want my password stored only as a slow, salted hash, so that a database leak does not reveal it.
12. As an employee, I want to use a long passphrase without forced digits or symbols, so that it is easy to remember.
13. As a frontend developer, I want to ask who is logged in, so that I can restore the page after a reload.
14. As a frontend developer, I want the browser to handle the session token, so that page JavaScript never sees it.
15. As a frontend developer, I want separate error codes for a missing session and for a failed login, so that I can show the right screen.
16. As a frontend developer, I want authentication errors in the existing error format, so that I handle all errors the same way.
17. As a frontend developer, I want a malformed login request to respond 400, so that I can tell my mistake from a server failure.
18. As the person who runs the server, I want to create an employee with a command, so that a new colleague gets access.
19. As the person who runs the server, I want to reset a password, so that an employee who forgot it can log in again.
20. As the person who runs the server, I want a password reset to end all of that employee's sessions, so that a stolen session stops working.
21. As the person who runs the server, I want to deactivate an employee, so that someone who left loses access immediately.
22. As the person who runs the server, I want a deactivated employee to stay on record, so that past work can still be traced to them.
23. As the person who runs the server, I want to activate an employee again, so that a returning colleague keeps the same record.
24. As the person who runs the server, I want to type passwords interactively, so that they do not stay in the shell history.
25. As the person who runs the server, I want a clear error for a duplicate username, an unknown username or invalid input, so that I can correct the command.
26. As the shop owner, I want no public registration, so that a stranger cannot create access for themselves.
27. As the shop owner, I want password guessing to be limited, so that weak passwords are harder to break.
28. As the shop owner, I want login failures to look the same whatever the reason, so that a stranger cannot find out which usernames exist.
29. As the shop owner, I want unknown routes to look the same as protected ones to a stranger, so that the API does not reveal its routes.
30. As a developer, I want new endpoints to require authentication by default, so that I cannot expose one by forgetting a check.
31. As a developer, I want a handler to know which employee made the request, so that later features can record who did what.
32. As a developer, I want to log in over plain HTTP on localhost, so that I can work without a local certificate.
33. As the person who deploys the API, I want the secure setting to be the default, so that forgetting to configure it does not weaken production.
34. As a monitoring system, I want the health check to stay open, so that I can call it without credentials.

## Implementation Decisions

### Access by default

- One authentication check runs before all protected routes. The health check and login are registered before it; everything else, including the not-found handler, comes after it.
- An unauthenticated request to an unknown route therefore responds 401, and an authenticated one 404.
- After the check, the current employee is available to request handlers.

### Sessions

- Sessions follow ADR-0001: a random token in an `HttpOnly; Secure; SameSite=Lax` cookie, and only a hash of the token in SQLite.
- The token has at least 256 bits of randomness from a cryptographic source. A fast hash such as SHA-256 is enough for it, because it cannot be guessed.
- A session lasts exactly 12 hours from login and is never extended. The server enforces this; the cookie lifetime matches it.
- Each login creates a new session and leaves the employee's other sessions alone.
- Logout deletes the current session and clears the cookie. It requires authentication, so a repeated logout responds 401.
- Every successful login also deletes all expired sessions. There is no scheduler.

### Schema

- **Employees**: id, username (unique, stored in lower case), password hash, creation time, deactivation time (empty while active).
- **Sessions**: token hash (unique), reference to the employee, expiry time.
- The change ships as a generated migration.

### API contract

| Endpoint            | Request                  | Success                                 |
| ------------------- | ------------------------ | --------------------------------------- |
| `POST /auth/login`  | `{ username, password }` | 200 `{ id, username }`, sets the cookie |
| `POST /auth/logout` | none                     | 204, clears the cookie                  |
| `GET /auth/me`      | none                     | 200 `{ id, username }`                  |

| Status | Code                  | When                                                     |
| ------ | --------------------- | -------------------------------------------------------- |
| 400    | `INVALID_REQUEST`     | The body is not valid JSON or fields are missing         |
| 401    | `UNAUTHENTICATED`     | There is no session, or it has expired or ended          |
| 401    | `INVALID_CREDENTIALS` | Login failed                                             |
| 429    | `TOO_MANY_ATTEMPTS`   | Login for this username is blocked; `Retry-After` is set |

- `INVALID_CREDENTIALS` is identical for an unknown username, a wrong password and a deactivated employee. A password hash is computed in all three cases, so that response time does not reveal the reason.
- Login checks only that both fields are non-empty strings. The username and password rules apply when an employee is created or a password is reset.
- The shared error handler currently turns every error into a 500. It must respond 400 to malformed JSON.

### Passwords and usernames

- Passwords are hashed with Node's built-in asynchronous `scrypt` with N=2^17, r=8, p=1 and a random salt per password. Node's default memory limit is too low for these values and must be raised. The parameters are stored with the hash, so that they can change later.
- Argon2id is not used: Node has it built in only from 24.7, and the project supports every version from 24.
- A password has 12 to 128 characters, with no composition rules.
- A username has 3 to 32 characters: Latin letters, digits, `.`, `_` and `-`. Input is converted to lower case.

### Limit on password guessing

- After 10 consecutive failed logins for a username, login for it is blocked for 15 minutes. This also applies to usernames that do not exist.
- While the block lasts, even the correct password responds 429, no hash is computed, and attempts do not extend the block.
- A successful login resets the counter. A counter is also dropped 15 minutes after the last failure, so that memory use does not grow without limit.
- Counters live in the memory of the server process. A restart clears them.

### Employee management commands

- Four commands: create an employee, reset a password, deactivate and activate. They run on the server against the configured database, and must also work from the compiled build.
- Create and reset ask for the password interactively and do not display it. It is never accepted as an argument.
- Reset and deactivate delete all of the employee's sessions in the same transaction. Activation does not restore them.
- A failed command prints the reason and exits with a non-zero code.
- The command logic is one function that receives the database, the arguments and a way to ask for a password. A thin entry point connects it to the terminal.

### Configuration and documentation

- `COOKIE_SECURE` accepts `true` or `false` and defaults to `true`. Any other value stops the server at startup, like the existing variables. The string `false` must not be read as true.
- The app builder receives this setting along with the database.
- The README and the example environment file describe the variable, the endpoints, the commands and how to create the first employee.
- No new npm packages. Express sets cookies itself, and reading the one known cookie takes a few lines.

## Testing Decisions

- A good test checks external behavior: HTTP status, body and headers, or the result of a command. Tests do not read tables or call internal helpers.
- There are two seams:
  1. **HTTP (existing)**: supertest against the app, built on a new in-memory database.
  2. **Employee management function (new)**: called with an in-memory database and a substitute for the password prompt. Its effects are checked through HTTP on the same database, for example by logging in.
- Tests create employees through the management function, not by inserting rows.
- Tests of session expiry and the login block control the clock instead of waiting.
- Areas to cover:
  - access by default, including unknown routes and the open health check;
  - login, logout, `/auth/me`, parallel sessions and expiry;
  - cookie attributes for both values of `COOKIE_SECURE`;
  - identical responses for all login failures;
  - malformed requests;
  - the login block, its end and the counter reset;
  - all four commands and their errors, including the end of sessions.
- `COOKIE_SECURE` parsing is tested with the existing configuration tests.
- The existing test that expects 404 for an unauthenticated unknown route must change: 401 without a session, 404 with one.
- Prior art: the health check and error tests (supertest with an in-memory database) and the configuration tests.
- Not covered automatically: the real terminal password prompt, equal response times and browser cookie behavior. Check the prompt and the browser by hand.

## Out of Scope

- Registration, invitations and password recovery by email.
- Roles and permissions: all employees have the same rights.
- Changing one's own password through the API.
- Managing employees through the API, or deleting them.
- Ending all of one's own sessions, or listing them.
- An idle timeout.
- CORS. It is added when the frontend's address is known.
- Multi-factor authentication.
- Employee names or other personal data.

## Further Notes

- Production needs HTTPS, and the frontend must be on the same site as the API (ADR-0001).
- `GET` endpoints must never change data, because `SameSite=Lax` sends the cookie on top-level `GET` navigation from other sites.
- Whoever sets a password knows it, because employees cannot change it themselves yet.
- Someone can deliberately block login for a colleague's username. Existing sessions keep working.
- The commands run in a separate process, so a password reset does not lift an active login block. The employee waits up to 15 minutes, or the server is restarted.
- Each `scrypt` computation with these parameters uses about 128 MiB of memory. Several logins at once can matter on a small server.
- The password minimum of 12 is a deliberate compromise. NIST recommends 15 when a password is the only factor.
