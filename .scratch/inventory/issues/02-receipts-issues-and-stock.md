# 02: Receipts, issues and stock

Spec: `.scratch/inventory/spec.md`. See also ADR-0002.

**What to build:** a logged-in employee can record a receipt or an issue of a product, and every product shows its current stock. An issue larger than the stock is refused, so stock is never negative. The unit of a product is locked after its first movement.

**Blocked by:** 01 (Product catalogue)

**Status:** ready-for-agent

- [ ] `POST /products/:id/receipts` and `POST /products/:id/issues` accept `{ quantity, comment? }` and respond 201 with `{ id, type, quantity, comment, createdAt, employee: { id, username } }`.
- [ ] The author comes from the session. An `employee` in the body does not change it. The server sets the time, in ISO 8601 and UTC.
- [ ] Every response with a product, including the list, has `stock`. A new product has zero stock and stays in the list.
- [ ] Stock is computed from the movements and is not stored. An index supports the sum.
- [ ] Quantities are stored as positive integer thousandths, and a database constraint keeps them positive. Another one limits the movement type.
- [ ] An issue of exactly the stock succeeds. An issue of 0.001 more responds 409 `INSUFFICIENT_STOCK`, states the stock in the message and changes nothing.
- [ ] A quantity is a JSON number greater than 0 and at most 1,000,000: whole for `pcs`, up to 3 decimal places for `kg`, `l` and `m`. `1.005` is accepted and `1.0005` is refused.
- [ ] Receipts of 0.1 and 0.2 give a stock of exactly 0.3.
- [ ] The comment is optional, trimmed and at most 500 characters. An empty or missing comment is `null` in the response.
- [ ] Changing the unit of a product that has movements responds 409 `UNIT_LOCKED`, and the other fields of that update do not change either. Sending the current unit succeeds.
- [ ] Recording an issue and changing the unit each check their condition and write in one transaction that takes the write lock first.
- [ ] No endpoint changes or deletes a movement.
- [ ] Invalid input responds 400, an unknown product 404, and a request without a session 401.
- [ ] The README describes receipts, issues, stock, corrections by an opposite movement, opening stock and the new error codes.
- [ ] `npm run check` passes.
