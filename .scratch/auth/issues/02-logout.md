# 02: Logout and session cleanup

**What to build:** An employee logs out, and the session they used stops working immediately, while their sessions on other devices continue. Expired sessions do not pile up in the database. See the [spec](../spec.md) and ADR-0001.

**Blocked by:** 01 (Employee login and access by default)

**Status:** ready-for-agent

- [ ] `POST /auth/logout` responds 204 and clears the session cookie
- [ ] After logout, a request with the old token responds 401 `UNAUTHENTICATED`
- [ ] The employee's other sessions keep working
- [ ] Logout without a valid session, including a repeated logout, responds 401 `UNAUTHENTICATED`
- [ ] Every successful login deletes all expired sessions and leaves active ones alone
- [ ] The README describes logout
