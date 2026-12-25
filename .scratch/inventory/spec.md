# Inventory

Status: ready-for-agent

## Problem Statement

The API knows who works for the shop, but not what the shop has. Employees cannot look up how much of a product is in the warehouse, and when a quantity looks wrong, nobody can tell which receipts and issues led to it or who recorded them.

## Solution

Employees keep a list of products and record every receipt and issue against them. The API shows the current stock of all products and the movement history of each one, with the employee who recorded each movement. It refuses an issue that is larger than the stock, so stock is never negative. Movements are permanent: a mistake is corrected by an opposite movement, and the history always explains the stock.

## User Stories

### Products

1. As an employee, I want to create a product with a name, a SKU and a unit, so that I can record its movements.
2. As an employee, I want a new product to start with zero stock, so that all stock comes from recorded movements.
3. As an employee, I want to be told when a SKU is already taken, so that two products never share one.
4. As an employee, I want `ab-1` and `AB-1` to be the same SKU, so that letter case does not create a duplicate product.
5. As an employee, I want a SKU with Cyrillic letters to be rejected, so that two SKUs that look the same are the same.
6. As an employee, I want two products to be able to share a name, so that I can tell them apart by SKU alone.
7. As an employee, I want to choose the unit from a fixed list, so that the same unit is not written in different ways.
8. As an employee, I want to correct the name or SKU of a product at any time, so that a typo does not stay forever.
9. As an employee, I want to correct the unit of a product that has no movements, so that I can fix a mistake made at creation.
10. As an employee, I want the unit to be locked after the first movement, so that recorded quantities keep their meaning.
11. As an employee, I want to open one product, so that I can see its details and stock.
12. As an employee, I want to be told when a product does not exist, so that I can notice a wrong link.

### Archiving

13. As an employee, I want to archive a product the shop no longer works with, so that it does not clutter the list.
14. As an employee, I want archiving to be refused while the product is in stock, so that goods in the warehouse never disappear from the list.
15. As an employee, I want to see the archived products separately, so that I can find an old one.
16. As an employee, I want to open an archived product and its history, so that past work can still be traced.
17. As an employee, I want movements for an archived product to be refused, so that it does not gain stock unnoticed.
18. As an employee, I want to unarchive a product, so that the shop can work with it again.
19. As an employee, I want the SKU of an archived product to stay taken, so that it always points to one product.
20. As an employee, I want a repeated archive or unarchive to succeed without a change, so that a retry is harmless.

### Movements

21. As an employee, I want to record a receipt, so that the stock grows by what came in.
22. As an employee, I want to record an issue, so that the stock shrinks by what went out, whatever the reason.
23. As an employee, I want an issue larger than the stock to be refused and to see the available quantity, so that I can check the warehouse.
24. As an employee, I want to issue the whole stock, so that it reaches exactly zero.
25. As an employee, I want to record fractional quantities of products measured in kilograms, litres or metres, so that the records match reality.
26. As an employee, I want fractional pieces to be refused, so that a typo is caught.
27. As an employee, I want zero and negative quantities to be refused, so that a receipt never acts as an issue.
28. As an employee, I want to add a comment to a movement, so that I can explain its reason, source or real date.
29. As an employee, I want to correct a mistake with an opposite movement, so that both the mistake and its correction stay visible.
30. As an employee, I want to enter the opening stock as ordinary receipts, so that I can start with what the shop already has.
31. As an employee, I want the API to record me as the author of my movement, so that nobody can record one in another name.

### Stock and history

32. As an employee, I want to see the stock of all active products in one list, so that I know what the shop has.
33. As an employee, I want products with zero stock in that list, so that I notice what ran out.
34. As an employee, I want the list sorted by name in alphabetical order, so that I can find a product by eye.
35. As an employee, I want exact stock after many fractional movements, so that rounding errors do not add up.
36. As an employee, I want to see the movements of one product, newest first, so that I can understand its stock.
37. As an employee, I want each movement to show its type, quantity, comment, time and author, so that I know what happened and whom to ask.
38. As an employee, I want to load a long history in pages, so that it opens quickly.
39. As the shop owner, I want movements of a deactivated employee to keep their author, so that past work can still be traced.
40. As the shop owner, I want movements to be impossible to change or delete, so that I can trust the history.
41. As the shop owner, I want all inventory endpoints to require a session, so that outsiders cannot see or change the stock.

## Implementation Decisions

### General

- `GLOSSARY.md` defines the terms, and ADR-0002 defines how stock and movements work.
- Inventory gets its own feature module with a router mounted after the session check. The author of a movement comes from the session, never from the request.
- Every active employee can use every inventory endpoint. There are no roles.
- No new dependencies.

### Schema

- **Products**: id, name, SKU (unique, stored in upper case), unit, creation time, and archiving time, which is empty while the product is active.
- **Movements**: id, product, employee, type (`receipt` or `issue`), quantity, optional comment, creation time. An index on product and id supports both the stock sum and the history.
- A quantity is stored as a positive integer number of thousandths: 1.5 kg is `1500`. The type gives its direction.
- Database constraints limit the unit and the type to their allowed values and keep the quantity positive.
- Stock is not stored. It is the sum of receipts minus the sum of issues.
- The migration is generated with the project's existing command.

### Transactions

- These operations read a condition and write in one transaction that takes the write lock first, as login already does: recording an issue (enough stock, not archived), recording a receipt (not archived), archiving (zero stock) and changing the unit (no movements).

### Validation

- Name: trimmed, 1 to 200 characters. Names can repeat.
- SKU: trimmed, 1 to 64 characters: Latin letters, digits, `.`, `_`, `-` and `/`.
- Unit: `pcs`, `kg`, `l` or `m`.
- Quantity: a JSON number greater than 0 and at most 1,000,000. Whole numbers only for `pcs`, up to 3 decimal places for the other units. The check must accept values such as `1.005`, which binary floating point does not represent exactly.
- Comment: optional, trimmed, at most 500 characters. An empty comment is the same as none.
- An update must contain at least one of name, SKU and unit. It applies completely or not at all. Sending the current unit is not a change, so it is allowed after a movement.

### API contract

| Endpoint                         | Request                         | Success                    |
| -------------------------------- | ------------------------------- | -------------------------- |
| `POST /products`                 | `{ name, sku, unit }`           | 201, product               |
| `GET /products`                  | `?archived=true` is optional    | 200, `{ items }`           |
| `GET /products/:id`              | none                            | 200, product               |
| `PATCH /products/:id`            | any of `{ name, sku, unit }`    | 200, product               |
| `POST /products/:id/archive`     | none                            | 200, product               |
| `POST /products/:id/unarchive`   | none                            | 200, product               |
| `POST /products/:id/receipts`    | `{ quantity, comment? }`        | 201, movement              |
| `POST /products/:id/issues`      | `{ quantity, comment? }`        | 201, movement              |
| `GET /products/:id/movements`    | `?limit` and `?before` optional | 200, `{ items, nextBefore }` |

- A product is `{ id, name, sku, unit, stock, archived }`, where `archived` is a boolean.
- A movement is `{ id, type, quantity, comment, createdAt, employee: { id, username } }`. A missing comment is `null`. Times are ISO 8601 in UTC and set by the server.
- Lists are wrapped in an object, so that fields can be added later without breaking clients. `items` holds the products or movements. A single product or movement is not wrapped.
- Quantities and stock are ordinary numbers in the unit of the product, such as `1.5`.
- The product list contains only active products by default, and only archived ones with `?archived=true`. It has no pages. It is sorted by name with Ukrainian alphabetical rules, ignoring case, because SQLite's own order misplaces letters such as "і" and "є". Equal names are sorted by id.
- History is sorted by id, newest first. `limit` is 1 to 200, 50 by default. `before` is a movement id and returns only older movements. `nextBefore` is the value of `before` for the next page, or `null` if there are no older movements, even when the last page is full.
- An archived product can still be read, and its name and SKU can still be changed.

### Errors

Errors use the existing format.

| Status | Code                 | When                                                             |
| ------ | -------------------- | ---------------------------------------------------------------- |
| 400    | `INVALID_REQUEST`    | The body or a query parameter is invalid                         |
| 404    | `NOT_FOUND`          | The product does not exist, or its id is not a valid id          |
| 409    | `SKU_TAKEN`          | Another product, active or archived, has this SKU                |
| 409    | `INSUFFICIENT_STOCK` | The issue is larger than the stock; the message states the stock |
| 409    | `PRODUCT_ARCHIVED`   | A movement for an archived product                               |
| 409    | `PRODUCT_IN_STOCK`   | Archiving a product whose stock is not zero                      |
| 409    | `UNIT_LOCKED`        | Changing the unit of a product that has movements                |

A movement for an archived product responds `PRODUCT_ARCHIVED` even if the stock is also too small.

### Documentation

- The README describes the inventory endpoints, the validation rules and the new error codes, and no longer says that there are no inventory endpoints.

## Testing Decisions

- A good test checks what a client of the API can see: status, body and the effect on later requests. It does not query tables or call internal functions.
- There is one seam, and it already exists: HTTP requests to the app created over a new in-memory database. All inventory behavior is tested there, including validation and stock calculation. The authentication tests are the prior art.
- Tests create employees with the existing employee command and log in through the API. Deactivating the author of a movement also uses that command.
- Cases that need particular attention:
  - an issue of exactly the stock succeeds, and an issue of 0.001 more is refused and leaves the stock and history unchanged;
  - 0.1 and 0.2 add up to exactly 0.3, and `1.005` is accepted;
  - a fractional quantity is refused for `pcs`, and a fourth decimal place is refused for `kg`;
  - an update that fails on one field changes nothing;
  - pages of the history neither repeat nor skip a movement, and `nextBefore` is `null` on a last page that is exactly full;
  - an `employee` sent in the body of a movement does not change its author;
  - the endpoints respond 401 without a session.
- The tests run in one process with a synchronous database driver, so they cannot prove that two server processes do not issue the same stock. That relies on the write lock and is checked in code review.

## Out of Scope

- Several warehouses and transfers between them.
- Documents with several lines, such as a supplier invoice. Each movement concerns one product.
- Movements dated in the past.
- A fixed list of reasons for movements, and reports on them.
- Changing or deleting movements, and deleting products.
- Prices, suppliers, customers and low-stock alerts.
- Roles and permissions.
- Protection from a repeated request that records the same movement twice. It is visible in the history and corrected by an opposite movement. An optional request key can be added later without breaking clients.
- Search and pages in the product list.
- Import of existing data.

## Further Notes

- To correct a movement of an archived product, unarchive the product first.
- If summing movements becomes slow, ADR-0002 describes the way to a stored stock.
