# 04: Archive products

Spec: `.scratch/inventory/spec.md`

**What to build:** a logged-in employee can archive a product the shop no longer works with, so that it leaves the product list but stays on record with its history, and can unarchive it later.

**Blocked by:** 02 (Receipts, issues and stock), 03 (Movement history)

**Status:** ready-for-agent

- [ ] `POST /products/:id/archive` and `POST /products/:id/unarchive` respond 200 with the product. Repeating either one succeeds without a change, and a repeated archive keeps the original archiving time.
- [ ] Every response with a product has `archived`, a boolean.
- [ ] Archiving a product whose stock is not zero responds 409 `PRODUCT_IN_STOCK`.
- [ ] `GET /products` returns only active products, and `GET /products?archived=true` only archived ones. Any value other than `true` or `false` responds 400.
- [ ] An archived product and its history can still be read, and its name and SKU can still be changed.
- [ ] A receipt or an issue for an archived product responds 409 `PRODUCT_ARCHIVED`, even if the stock is also too small.
- [ ] The SKU of an archived product stays taken.
- [ ] An unarchived product returns to the list and accepts movements again.
- [ ] Archiving and recording a movement each check their condition and write in one transaction that takes the write lock first.
- [ ] An unknown product responds 404, and a request without a session 401.
- [ ] The migration keeps existing products, and they stay active.
- [ ] The README describes archiving and the new error codes.
- [ ] `npm run check` passes.
