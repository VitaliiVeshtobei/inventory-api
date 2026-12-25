import request from "supertest";
import { expect, test } from "vitest";
import { createEmployee, logIn, sessionOf } from "../auth/auth.test-helper.js";
import { manageEmployees } from "../employees/manage-employees.js";
import { setUpInventory } from "./inventory.test-helper.js";

type Agent = Awaited<ReturnType<typeof setUpInventory>>["agent"];

/** Records receipts and returns their ids, oldest first. */
async function recordReceipts(
  agent: Agent,
  product: { id: number },
  count: number,
): Promise<number[]> {
  const ids: number[] = [];
  for (let i = 0; i < count; i += 1) {
    const { body } = await agent
      .post(`/products/${product.id}/receipts`)
      .send({ quantity: 1 })
      .expect(201);
    ids.push(body.id);
  }
  return ids;
}

async function readPage(
  agent: Agent,
  product: { id: number },
  query: Record<string, unknown> = {},
): Promise<{ ids: number[]; nextBefore: number | null }> {
  const { body } = await agent
    .get(`/products/${product.id}/movements`)
    .query(query)
    .expect(200);
  const ids = body.items.map((movement: { id: number }) => movement.id);
  return { ids, nextBefore: body.nextBefore };
}

test("the history shows the product's movements as they were recorded, newest first", async () => {
  const { agent, createProduct } = await setUpInventory();
  const nail = await createProduct();
  const screw = await createProduct();

  const receipt = await agent
    .post(`/products/${nail.id}/receipts`)
    .send({ quantity: 1.005, comment: "Поставка №7" })
    .expect(201);
  await agent
    .post(`/products/${screw.id}/receipts`)
    .send({ quantity: 3 })
    .expect(201);
  const issue = await agent
    .post(`/products/${nail.id}/issues`)
    .send({ quantity: 0.5 })
    .expect(201);

  const response = await agent.get(`/products/${nail.id}/movements`);
  expect(response.status).toBe(200);
  expect(response.body).toEqual({
    items: [issue.body, receipt.body],
    nextBefore: null,
  });
});

test("pages neither repeat nor skip a movement, even if one is recorded in between", async () => {
  const { agent, createProduct } = await setUpInventory();
  const nail = await createProduct();
  const screw = await createProduct();
  const [a, b] = await recordReceipts(agent, nail, 2);
  await recordReceipts(agent, screw, 1);
  const [c, d] = await recordReceipts(agent, nail, 2);

  const first = await readPage(agent, nail, { limit: 2 });
  expect(first).toEqual({ ids: [d, c], nextBefore: c });

  const [added] = await recordReceipts(agent, nail, 1);
  // The last page is exactly full.
  const last = await readPage(agent, nail, {
    limit: 2,
    before: first.nextBefore,
  });
  expect(last).toEqual({ ids: [b, a], nextBefore: null });

  const all = await readPage(agent, nail);
  expect(all).toEqual({ ids: [added, d, c, b, a], nextBefore: null });
});

test("a product without movements has an empty history, and an unknown one responds 404", async () => {
  const { agent, createProduct } = await setUpInventory();
  const product = await createProduct();

  const response = await agent.get(`/products/${product.id}/movements`);
  expect(response.status).toBe(200);
  expect(response.body).toEqual({ items: [], nextBefore: null });

  for (const id of ["99", "0", "abc"]) {
    const unknown = await agent.get(`/products/${id}/movements`);
    expect(unknown.status, id).toBe(404);
    expect(unknown.body.error.code).toBe("NOT_FOUND");
  }
});

test("a page has 50 movements by default and at most 200", async () => {
  const { agent, createProduct } = await setUpInventory();
  const product = await createProduct();
  const newestFirst = (await recordReceipts(agent, product, 201)).reverse();

  for (const { query, size } of [
    { query: {}, size: 50 },
    { query: { limit: 1 }, size: 1 },
    { query: { limit: 200 }, size: 200 },
  ]) {
    expect(await readPage(agent, product, query)).toEqual({
      ids: newestFirst.slice(0, size),
      nextBefore: newestFirst[size - 1],
    });
  }
});

test("an invalid limit or before responds 400", async () => {
  const { agent, createProduct } = await setUpInventory();
  const product = await createProduct();

  for (const query of [
    "limit=0",
    "limit=201",
    "limit=-1",
    "limit=1.5",
    "limit=abc",
    "limit=",
    "limit=1&limit=2",
    "before=0",
    "before=-1",
    "before=1.5",
    "before=abc",
    "before=",
    "before=1&before=2",
  ]) {
    const response = await agent.get(
      `/products/${product.id}/movements?${query}`,
    );
    expect(response.status, query).toBe(400);
    expect(response.body, query).toEqual({
      error: { code: "INVALID_REQUEST", message: expect.any(String) },
    });
  }
});

test("a movement of a deactivated employee keeps its author", async () => {
  const { app, db, agent, createProduct } = await setUpInventory();
  const product = await createProduct();
  await createEmployee(db, "taras");
  const login = await logIn(app, "taras");
  const receipt = await request(app)
    .post(`/products/${product.id}/receipts`)
    .set("Cookie", sessionOf(login))
    .send({ quantity: 1 })
    .expect(201);
  await manageEmployees(db, ["deactivate", "taras"], async () => "");

  const response = await agent.get(`/products/${product.id}/movements`);
  expect(response.body.items).toEqual([receipt.body]);
  expect(response.body.items[0].employee).toEqual(login.body);
});

test("the history without a session responds 401", async () => {
  const { app, createProduct } = await setUpInventory();
  const product = await createProduct();

  const response = await request(app).get(`/products/${product.id}/movements`);
  expect(response.status).toBe(401);
  expect(response.body.error.code).toBe("UNAUTHENTICATED");
});
