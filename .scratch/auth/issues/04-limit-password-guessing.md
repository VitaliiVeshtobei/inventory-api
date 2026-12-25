# 04: Limit password guessing

**What to build:** After 10 consecutive failed logins for a username, login for it is blocked for 15 minutes, and the response says when to retry. Employees who are already logged in continue to work. See the [spec](../spec.md).

**Blocked by:** 01 (Employee login and access by default)

**Status:** ready-for-agent

- [ ] The first 10 consecutive failures respond 401 `INVALID_CREDENTIALS`; the next attempt responds 429 `TOO_MANY_ATTEMPTS` with a `Retry-After` header
- [ ] While the block lasts, the correct password also responds 429, and no password hash is computed
- [ ] The block ends 15 minutes after it started, and attempts during the block do not extend it
- [ ] A successful login resets the counter
- [ ] The counter is dropped 15 minutes after the last failure, and dropped counters do not stay in memory
- [ ] Usernames that do not exist are blocked in the same way, and the case of the username does not matter
- [ ] A block on one username does not affect other usernames
- [ ] Existing sessions of the blocked employee keep working
- [ ] The README describes the limit, that a server restart clears it, and that a password reset does not
