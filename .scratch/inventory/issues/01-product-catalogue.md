# 01: Product catalogue

Spec: `.scratch/inventory/spec.md`

**What to build:** a logged-in employee can create a product with a name, a SKU and a unit, see all products in one list, open one product, and correct its name, SKU or unit. Products have no `stock` or `archived` field yet: tickets 02 and 04 add them.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Creating an employee and logging in is a shared test helper, used by the authentication tests and the new ones. The behavior the authentication tests check does not change.
- [ ] `POST /products` creates a product and responds 201 with `{ id, name, sku, unit }`.
- [ ] `GET /products` responds with `{ items }`, sorted by name with Ukrainian alphabetical rules, ignoring case. Equal names are sorted by id.
- [ ] `GET /products/:id` responds with the product.
- [ ] `PATCH /products/:id` changes any of name, SKU and unit. It applies completely or not at all, and an update without any of them responds 400.
- [ ] The name is trimmed and has 1 to 200 characters. Two products can share a name.
- [ ] The SKU is trimmed, has 1 to 64 characters (Latin letters, digits, `.`, `_`, `-`, `/`) and is stored in upper case. Cyrillic letters are refused.
- [ ] A SKU that another product has, in any letter case, responds 409 `SKU_TAKEN` on create and on update. Sending a product its own SKU succeeds.
- [ ] The unit is `pcs`, `kg`, `l` or `m`, and a database constraint enforces it too.
- [ ] Invalid input responds 400 `INVALID_REQUEST`. An unknown product or an invalid id responds 404 `NOT_FOUND`.
- [ ] All these endpoints respond 401 without a session.
- [ ] The README describes these endpoints, rules and error codes, and no longer says that there are no inventory endpoints.
- [ ] `npm run check` passes.
