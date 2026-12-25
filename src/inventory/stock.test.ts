import { expect, test } from "vitest";
import { setUpInventory } from "./inventory.test-helper.js";

test("every response with a product has its own stock", async () => {
  const { agent, createProduct } = await setUpInventory();
  const nail = await createProduct();
  const screw = await createProduct();
  expect(nail.stock).toBe(0);

  for (const quantity of [2, 0.5]) {
    await agent
      .post(`/products/${nail.id}/receipts`)
      .send({ quantity })
      .expect(201);
  }

  const one = await agent.get(`/products/${nail.id}`);
  expect(one.body).toEqual({ ...nail, stock: 2.5 });
  const updated = await agent.patch(`/products/${nail.id}`).send({ sku: "N" });
  expect(updated.body).toEqual({ ...nail, sku: "N", stock: 2.5 });
  const list = await agent.get("/products");
  expect(list.body.items).toEqual([updated.body, screw]);
});

test("receipts of 0.1 and 0.2 give a stock of exactly 0.3", async () => {
  const { agent, createProduct, stockOf } = await setUpInventory();
  const product = await createProduct();

  for (const quantity of [0.1, 0.2]) {
    await agent
      .post(`/products/${product.id}/receipts`)
      .send({ quantity })
      .expect(201);
  }

  expect(await stockOf(product)).toBe(0.3);
});

test("an issue of exactly the stock succeeds, and a larger one changes nothing", async () => {
  const { agent, employee, createProduct, stockOf } = await setUpInventory();
  const product = await createProduct();
  // Stock of another product does not count.
  const other = await createProduct();
  for (const { id } of [product, other]) {
    await agent
      .post(`/products/${id}/receipts`)
      .send({ quantity: 1.5 })
      .expect(201);
  }

  const tooLarge = await agent
    .post(`/products/${product.id}/issues`)
    .send({ quantity: 1.501 });
  expect(tooLarge.status).toBe(409);
  expect(tooLarge.body).toEqual({
    error: {
      code: "INSUFFICIENT_STOCK",
      message: expect.stringContaining("1.5 kg"),
    },
  });
  expect(await stockOf(product)).toBe(1.5);
  const history = await agent
    .get(`/products/${product.id}/movements`)
    .expect(200);
  expect(history.body.items).toEqual([
    expect.objectContaining({ type: "receipt", quantity: 1.5 }),
  ]);

  const whole = await agent
    .post(`/products/${product.id}/issues`)
    .send({ quantity: 1.5, comment: "Продаж" });
  expect(whole.status).toBe(201);
  expect(whole.body).toEqual({
    id: expect.any(Number),
    type: "issue",
    quantity: 1.5,
    comment: "Продаж",
    createdAt: expect.any(String),
    employee,
  });
  expect(await stockOf(product)).toBe(0);
  expect(await stockOf(other)).toBe(1.5);
  const { body } = await agent.get("/products").expect(200);
  expect(body.items).toEqual([product, { ...other, stock: 1.5 }]);
});

test("the unit is locked after the first movement", async () => {
  const { agent, createProduct } = await setUpInventory();
  const product = await createProduct("kg");
  // Movements of another product do not lock the unit.
  const other = await createProduct("kg");
  await agent
    .post(`/products/${product.id}/receipts`)
    .send({ quantity: 1 })
    .expect(201);
  await agent
    .post(`/products/${product.id}/issues`)
    .send({ quantity: 1 })
    .expect(201);

  const locked = await agent
    .patch(`/products/${product.id}`)
    .send({ name: "Фарба", sku: "PAINT", unit: "l" });
  expect(locked.status).toBe(409);
  expect(locked.body).toEqual({
    error: { code: "UNIT_LOCKED", message: expect.any(String) },
  });
  const { body } = await agent.get(`/products/${product.id}`);
  expect(body).toEqual(product);

  const sameUnit = await agent
    .patch(`/products/${product.id}`)
    .send({ name: "Фарба", unit: "kg" });
  expect(sameUnit.status).toBe(200);
  expect(sameUnit.body).toEqual({ ...product, name: "Фарба" });

  const unlocked = await agent
    .patch(`/products/${other.id}`)
    .send({ unit: "l" });
  expect(unlocked.status).toBe(200);
  expect(unlocked.body).toEqual({ ...other, unit: "l" });
});
