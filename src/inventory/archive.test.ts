import request from "supertest";
import { expect, test } from "vitest";
import { setUpInventory } from "./inventory.test-helper.js";

test("an archived product moves to the archived list, and an unarchived one returns", async () => {
  const { agent, createProduct } = await setUpInventory();
  const nail = await createProduct();
  const screw = await createProduct();
  const archivedNail = { ...nail, archived: true };

  const archived = await agent.post(`/products/${nail.id}/archive`);

  expect(archived.status).toBe(200);
  expect(archived.body).toEqual(archivedNail);
  const active = await agent.get("/products").expect(200);
  expect(active.body).toEqual({ items: [screw] });
  const explicitlyActive = await agent.get("/products?archived=false");
  expect(explicitlyActive.body).toEqual({ items: [screw] });
  const onlyArchived = await agent.get("/products?archived=true").expect(200);
  expect(onlyArchived.body).toEqual({ items: [archivedNail] });

  const unarchived = await agent.post(`/products/${nail.id}/unarchive`);

  expect(unarchived.status).toBe(200);
  expect(unarchived.body).toEqual(nail);
  const all = await agent.get("/products").expect(200);
  expect(all.body).toEqual({ items: [nail, screw] });
  const none = await agent.get("/products?archived=true").expect(200);
  expect(none.body).toEqual({ items: [] });
});

test("a product in stock cannot be archived until its stock is zero", async () => {
  const { agent, createProduct } = await setUpInventory();
  const nail = await createProduct();
  await agent
    .post(`/products/${nail.id}/receipts`)
    .send({ quantity: 0.001 })
    .expect(201);

  const refused = await agent.post(`/products/${nail.id}/archive`);

  expect(refused.status).toBe(409);
  expect(refused.body).toEqual({
    error: { code: "PRODUCT_IN_STOCK", message: expect.any(String) },
  });
  const { body } = await agent.get("/products").expect(200);
  expect(body.items).toEqual([{ ...nail, stock: 0.001 }]);

  await agent
    .post(`/products/${nail.id}/issues`)
    .send({ quantity: 0.001 })
    .expect(201);
  const archived = await agent.post(`/products/${nail.id}/archive`);
  expect(archived.status).toBe(200);
  expect(archived.body).toEqual({ ...nail, archived: true });
});

test("an archived product accepts no movements until it is unarchived", async () => {
  const { agent, createProduct } = await setUpInventory();
  const nail = await createProduct();
  await agent.post(`/products/${nail.id}/archive`).expect(200);

  // The stock is zero, so the issue is also too large.
  for (const path of ["receipts", "issues"]) {
    const refused = await agent
      .post(`/products/${nail.id}/${path}`)
      .send({ quantity: 1 });
    expect(refused.status, path).toBe(409);
    expect(refused.body, path).toEqual({
      error: { code: "PRODUCT_ARCHIVED", message: expect.any(String) },
    });
  }
  const history = await agent.get(`/products/${nail.id}/movements`);
  expect(history.body).toEqual({ items: [], nextBefore: null });

  await agent.post(`/products/${nail.id}/unarchive`).expect(200);
  await agent
    .post(`/products/${nail.id}/receipts`)
    .send({ quantity: 1 })
    .expect(201);
  const { body } = await agent.get(`/products/${nail.id}`).expect(200);
  expect(body).toEqual({ ...nail, stock: 1 });
});

test("the archived filter accepts only true and false", async () => {
  const { agent } = await setUpInventory();

  for (const query of [
    "archived=",
    "archived=1",
    "archived=TRUE",
    "archived=yes",
    "archived=true&archived=false",
  ]) {
    const response = await agent.get(`/products?${query}`);
    expect(response.status, query).toBe(400);
    expect(response.body, query).toEqual({
      error: { code: "INVALID_REQUEST", message: expect.any(String) },
    });
  }
});

test("a repeated archive or unarchive succeeds without a change", async () => {
  const { agent, createProduct } = await setUpInventory();
  const nail = await createProduct();

  for (const { action, archived } of [
    { action: "unarchive", archived: false },
    { action: "archive", archived: true },
    { action: "archive", archived: true },
    { action: "unarchive", archived: false },
    { action: "unarchive", archived: false },
  ]) {
    const response = await agent.post(`/products/${nail.id}/${action}`);
    expect(response.status, action).toBe(200);
    expect(response.body, action).toEqual({ ...nail, archived });
  }
});

test("an archived product and its history can be read, and its name and SKU changed", async () => {
  const { agent, createProduct } = await setUpInventory();
  const nail = await createProduct();
  const receipt = await agent
    .post(`/products/${nail.id}/receipts`)
    .send({ quantity: 2 })
    .expect(201);
  const issue = await agent
    .post(`/products/${nail.id}/issues`)
    .send({ quantity: 2 })
    .expect(201);
  await agent.post(`/products/${nail.id}/archive`).expect(200);

  const updated = await agent
    .patch(`/products/${nail.id}`)
    .send({ name: "Шуруп", sku: "screw" });

  const expected = { ...nail, name: "Шуруп", sku: "SCREW", archived: true };
  expect(updated.status).toBe(200);
  expect(updated.body).toEqual(expected);
  const { body } = await agent.get(`/products/${nail.id}`).expect(200);
  expect(body).toEqual(expected);
  const history = await agent.get(`/products/${nail.id}/movements`).expect(200);
  expect(history.body.items).toEqual([issue.body, receipt.body]);
});

test("the SKU of an archived product stays taken", async () => {
  const { agent, createProduct } = await setUpInventory();
  const nail = await createProduct();
  const screw = await createProduct();
  await agent.post(`/products/${nail.id}/archive`).expect(200);

  for (const response of [
    await agent
      .post("/products")
      .send({ name: "Фарба", sku: nail.sku, unit: "l" }),
    await agent.patch(`/products/${screw.id}`).send({ sku: nail.sku }),
  ]) {
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("SKU_TAKEN");
  }
});

test("archiving or unarchiving an unknown product or an invalid id responds 404", async () => {
  const { agent } = await setUpInventory();

  for (const path of [
    "99/archive",
    "99/unarchive",
    "0/archive",
    "a/unarchive",
  ]) {
    const response = await agent.post(`/products/${path}`);
    expect(response.status, path).toBe(404);
    expect(response.body, path).toEqual({
      error: { code: "NOT_FOUND", message: expect.any(String) },
    });
  }
});

test("archiving and unarchiving without a session respond 401 and change nothing", async () => {
  const { app, agent, createProduct } = await setUpInventory();
  const nail = await createProduct();
  const screw = await createProduct();
  await agent.post(`/products/${screw.id}/archive`).expect(200);

  for (const path of [`${nail.id}/archive`, `${screw.id}/unarchive`]) {
    const response = await request(app).post(`/products/${path}`);
    expect(response.status, path).toBe(401);
    expect(response.body.error.code, path).toBe("UNAUTHENTICATED");
  }

  const { body } = await agent.get("/products").expect(200);
  expect(body.items).toEqual([nail]);
});
