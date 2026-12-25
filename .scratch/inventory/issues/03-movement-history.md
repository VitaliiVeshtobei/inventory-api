# 03: Movement history

Spec: `.scratch/inventory/spec.md`

**What to build:** a logged-in employee can read the movements of one product, newest first and page by page, and see what happened, when, and who recorded it.

**Blocked by:** 02 (Receipts, issues and stock)

**Status:** ready-for-agent

- [ ] `GET /products/:id/movements` responds with `{ items, nextBefore }`. The movements have the same format as in the response to a receipt or an issue.
- [ ] Movements are sorted by id, newest first, and only those of this product are included.
- [ ] `limit` is 1 to 200 and is 50 by default. `before` is a movement id and returns only older movements. An invalid value of either responds 400.
- [ ] `nextBefore` is the value of `before` for the next page. It is `null` if there are no older movements, even when the last page is exactly full.
- [ ] Reading all pages neither repeats nor skips a movement, even if a new one is recorded between two requests.
- [ ] A product without movements responds with empty `items` and `nextBefore: null`.
- [ ] Movements of a deactivated employee still show their author.
- [ ] An unknown product responds 404, and a request without a session 401.
- [ ] The README describes the history and its pages.
- [ ] `npm run check` passes.
