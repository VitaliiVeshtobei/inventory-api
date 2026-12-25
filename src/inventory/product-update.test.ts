import request from "supertest";
import { expect, test } from "vitest";
import { createApp } from "../app.js";
import { createEmployee, logIn, sessionOf } from "../auth/auth.test-helper.js";
import { openDatabase } from "../db/database.js";

/** Creates two products and returns an agent that acts as an employee. */
async function setUp() {
  const { db } = openDatabase(":memory:");
  await createEmployee(db);
  const app = createApp(db, { cookieSecure: true });
  const session = sessionOf(await logIn(app));
  const agent = request.agent(app).set("Cookie", session);
  const nail = await agent
    .post("/products")
    .send({ name: "Цвях", sku: "NAIL", unit: "kg" })
    .expect(201);
  const screw = await agent
    .post("/products")
    .send({ name: "Шуруп", sku: "SCREW", unit: "pcs" })
    .expect(201);
  return { agent, nail: nail.body, screw: screw.body };
}

test("each field can be changed alone, and all of them together", async () => {
  const { agent, nail, screw } = await setUp();
  let expected = nail;

  for (const { change, stored = change } of [
    { change: { name: " Цвях 50 мм " }, stored: { name: "Цвях 50 мм" } },
    { change: { sku: " nail-50 " }, stored: { sku: "NAIL-50" } },
    { change: { unit: "pcs" } },
    { change: { name: "Фарба", sku: "PAINT", unit: "l" } },
  ]) {
    const response = await agent.patch(`/products/${nail.id}`).send(change);
    expected = { ...expected, ...stored };

    expect(response.status).toBe(200);
    expect(response.body).toEqual(expected);
    const { body } = await agent.get(`/products/${nail.id}`);
    expect(body).toEqual(expected);
  }

  const { body } = await agent.get(`/products/${screw.id}`);
  expect(body).toEqual(screw);
});

test("an update with a taken SKU is refused and changes nothing", async () => {
  const { agent, nail } = await setUp();

  const response = await agent
    .patch(`/products/${nail.id}`)
    .send({ name: "Фарба", sku: "screw", unit: "l" });

  expect(response.status).toBe(409);
  expect(response.body).toEqual({
    error: { code: "SKU_TAKEN", message: expect.any(String) },
  });
  const { body } = await agent.get(`/products/${nail.id}`);
  expect(body).toEqual(nail);
});

test("a product can be sent its own SKU in any letter case", async () => {
  const { agent, nail } = await setUp();

  const response = await agent
    .patch(`/products/${nail.id}`)
    .send({ name: "Фарба", sku: "nail" });

  expect(response.status).toBe(200);
  expect(response.body).toEqual({ ...nail, name: "Фарба" });
});

test("an invalid update is refused and changes nothing", async () => {
  const { agent, nail } = await setUp();

  for (const invalid of [
    {},
    { price: 5 },
    { name: "Фарба", sku: "АВ" },
    { name: "Фарба", unit: "box" },
    { name: " ", sku: "PAINT" },
    { name: null, sku: "PAINT" },
  ]) {
    const response = await agent.patch(`/products/${nail.id}`).send(invalid);
    const label = JSON.stringify(invalid);
    expect(response.status, label).toBe(400);
    expect(response.body, label).toEqual({
      error: { code: "INVALID_REQUEST", message: expect.any(String) },
    });
  }

  const { body } = await agent.get(`/products/${nail.id}`);
  expect(body).toEqual(nail);
});

test("an unknown product responds 404 even if the SKU is taken", async () => {
  const { agent } = await setUp();

  const response = await agent.patch("/products/99").send({ sku: "SCREW" });

  expect(response.status).toBe(404);
  expect(response.body.error.code).toBe("NOT_FOUND");
});
