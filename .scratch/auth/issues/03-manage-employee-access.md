# 03: Manage employee access

**What to build:** The person who runs the server resets an employee's password, deactivates an employee who left, and activates one who returned. A reset or deactivation ends all of that employee's sessions immediately. A deactivated employee stays on record but cannot log in. See the [spec](../spec.md) and the glossary term "Deactivated employee".

**Blocked by:** 01 (Employee login and access by default)

**Status:** ready-for-agent

- [ ] The reset command asks for a new password in the same way as the create command and applies the same password rules
- [ ] After a reset, the new password works, the old one does not, and all earlier sessions respond 401
- [ ] After deactivation, all of the employee's sessions respond 401
- [ ] A deactivated employee who tries to log in gets the same 401 `INVALID_CREDENTIALS` as for a wrong password, and a password hash is still computed
- [ ] After activation, the employee can log in with the same password and has the same id; earlier sessions stay ended
- [ ] The sessions of other employees are not affected by any of these commands
- [ ] The password or status change and the end of sessions happen in one transaction
- [ ] An unknown username or invalid input prints the reason and exits with a non-zero code
- [ ] The commands work both in development and from the compiled build
- [ ] The README describes the three commands
