import request from "supertest";
import { expect, test } from "vitest";
import { createEmployee } from "../auth/auth.test-helper.js";
import { setUpInventory } from "./inventory.test-helper.js";

test("an employee records a receipt", async () => {
  const { agent, employee, createProduct } = await setUpInventory();
  const product = await createProduct();
  const before = Date.now();

  const response = await agent
    .post(`/products/${product.id}/receipts`)
    .send({ quantity: 1.5, comment: " Поставка №7\n" });

  expect(response.status).toBe(201);
  expect(response.body).toEqual({
    id: expect.any(Number),
    type: "receipt",
    quantity: 1.5,
    comment: "Поставка №7",
    createdAt: expect.stringMatching(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
    ),
    employee: { id: employee.id, username: "olena" },
  });
  const createdAt = Date.parse(response.body.createdAt);
  expect(createdAt).toBeGreaterThanOrEqual(before);
  expect(createdAt).toBeLessThanOrEqual(Date.now());
});

const paths = ["receipts", "issues"];

/** Sends a movement and expects it to be refused as invalid. */
async function expectInvalid(
  agent: Awaited<ReturnType<typeof setUpInventory>>["agent"],
  path: string,
  body: object,
) {
  const response = await agent.post(path).send(body);
  const label = `${path} ${JSON.stringify(body)}`;
  expect(response.status, label).toBe(400);
  expect(response.body, label).toEqual({
    error: { code: "INVALID_REQUEST", message: expect.any(String) },
  });
}

test("a quantity can have 3 decimal places for kg, l and m, but none for pcs", async () => {
  const { agent, createProduct, stockOf } = await setUpInventory();

  for (const { unit, valid, invalid } of [
    { unit: "kg", valid: [1.005, 0.001, 4.035], invalid: [1.0005, 0.0001] },
    { unit: "l", valid: [1.005, 999_999.999], invalid: [1.0005] },
    { unit: "m", valid: [1.005, 1_000_000], invalid: [1.0005] },
    { unit: "pcs", valid: [1, 1_000_000], invalid: [1.5, 0.001, 1.0005] },
  ]) {
    const product = await createProduct(unit);
    for (const type of paths) {
      const path = `/products/${product.id}/${type}`;
      for (const quantity of valid) {
        const response = await agent.post(path).send({ quantity });
        expect(response.status, `${unit} ${type} ${quantity}`).toBe(201);
        expect(response.body.quantity).toBe(quantity);
      }
      for (const quantity of invalid) {
        await expectInvalid(agent, path, { quantity });
      }
    }
    expect(await stockOf(product), unit).toBe(0);
  }
});

test("a movement with invalid fields is refused and changes nothing", async () => {
  const { agent, createProduct, stockOf } = await setUpInventory();
  const product = await createProduct();
  await agent.post(`/products/${product.id}/receipts`).send({ quantity: 5 });

  for (const type of paths) {
    for (const invalid of [
      {},
      { quantity: 0 },
      { quantity: -1 },
      { quantity: 1_000_000.001 },
      { quantity: "1" },
      { quantity: null },
      { quantity: 1, comment: 5 },
      { quantity: 1, comment: "a".repeat(501) },
    ]) {
      await expectInvalid(agent, `/products/${product.id}/${type}`, invalid);
    }
  }

  expect(await stockOf(product)).toBe(5);
});

test("the comment has at most 500 characters, and an empty one is null", async () => {
  const { agent, createProduct } = await setUpInventory();
  const product = await createProduct();
  // Each emoji is one character, but two UTF-16 units.
  const longest = "🔩".repeat(500);

  for (const { comment, stored } of [
    { comment: ` ${longest} `, stored: longest },
    { comment: undefined, stored: null },
    { comment: "", stored: null },
    { comment: " \n", stored: null },
  ]) {
    const response = await agent
      .post(`/products/${product.id}/receipts`)
      .send({ quantity: 1, comment });
    expect(response.status).toBe(201);
    expect(response.body.comment).toBe(stored);
  }
});

test("an employee in the body does not change the author", async () => {
  const { db, agent, employee, createProduct } = await setUpInventory();
  await createEmployee(db, "taras");
  const product = await createProduct();

  for (const type of paths) {
    const response = await agent.post(`/products/${product.id}/${type}`).send({
      quantity: 1,
      employee: { id: employee.id + 1, username: "taras" },
      employeeId: employee.id + 1,
      createdAt: "2020-01-01T00:00:00.000Z",
    });
    expect(response.status).toBe(201);
    expect(response.body.employee).toEqual(employee);
    expect(response.body.createdAt).not.toMatch(/^2020/);
  }
});

test("a movement of an unknown product or an invalid id responds 404", async () => {
  const { agent, createProduct } = await setUpInventory();
  await createProduct();

  for (const id of ["99", "0", "abc"]) {
    for (const type of paths) {
      const response = await agent
        .post(`/products/${id}/${type}`)
        .send({ quantity: 1 });
      expect(response.status, `${id} ${type}`).toBe(404);
      expect(response.body.error.code).toBe("NOT_FOUND");
    }
  }
});

test("a movement without a session responds 401 and is not recorded", async () => {
  const { app, createProduct, stockOf } = await setUpInventory();
  const product = await createProduct();

  for (const type of paths) {
    const response = await request(app)
      .post(`/products/${product.id}/${type}`)
      .send({ quantity: 1 });
    expect(response.status, type).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHENTICATED");
  }

  expect(await stockOf(product)).toBe(0);
});
