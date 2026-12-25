# Stock is the sum of immutable movements

Movements are never changed or deleted, and a mistake is corrected by an opposite movement. A product's stock is not stored: it is computed from its movements on each read. We chose this so that the history always explains the stock and the two cannot disagree. For a small shop, summing over an index in the local SQLite database is cheap enough.

## Considered Options

- **Stock stored on the product**: reads stay fast however long the history grows, and a database constraint can forbid negative stock, but it is a second source of truth that can drift from the movements.
- **Editable movements**: fixing a typo is simpler, but it rewrites the past, hides who changed what, and can make stock negative at an earlier moment.

## Consequences

- The database cannot enforce non-negative stock by itself. Every issue must check the stock and insert the movement in one transaction that takes the write lock first (`BEGIN IMMEDIATE`).
- Archiving a product must check that its stock is zero in the same kind of transaction.
- Reads slow down as the history grows. If that becomes a problem, a stored stock can be added and filled from the movements.
