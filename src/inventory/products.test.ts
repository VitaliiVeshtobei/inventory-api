import request from "supertest";
import { expect, test } from "vitest";
import { createApp } from "../app.js";
import { createEmployee, logIn, sessionOf } from "../auth/auth.test-helper.js";
import { openDatabase } from "../db/database.js";

/** Returns an agent that sends requests as a logged-in employee. */
async function setUp() {
  const { db } = openDatabase(":memory:");
  await createEmployee(db);
  const app = createApp(db, { cookieSecure: true });
  const session = sessionOf(await logIn(app));
  return request.agent(app).set("Cookie", session);
}

test("an employee creates a product", async () => {
  const agent = await setUp();

  const response = await agent
    .post("/products")
    .send({ name: "Цвях 50 мм", sku: "NAIL-50", unit: "kg" });

  expect(response.status).toBe(201);
  expect(response.body).toEqual({
    id: expect.any(Number),
    name: "Цвях 50 мм",
    sku: "NAIL-50",
    unit: "kg",
    stock: 0,
    archived: false,
  });
});

test("the name is trimmed, and the SKU is trimmed and stored in upper case", async () => {
  const agent = await setUp();

  const response = await agent
    .post("/products")
    .send({ name: "  Цвях 50 мм\n", sku: " ab-1._/z ", unit: "pcs" });

  expect(response.status).toBe(201);
  expect(response.body).toMatchObject({ name: "Цвях 50 мм", sku: "AB-1._/Z" });
});

test("names and SKUs of the maximum length and every unit are accepted", async () => {
  const agent = await setUp();

  for (const [index, unit] of ["pcs", "kg", "l", "m"].entries()) {
    const response = await agent.post("/products").send({
      // Each emoji is one character, but two UTF-16 units.
      name: "🔩".repeat(200),
      sku: `${index}`.repeat(64),
      unit,
    });
    expect(response.status, unit).toBe(201);
    expect(response.body.unit).toBe(unit);
  }
});

test("a product with invalid fields is refused", async () => {
  const agent = await setUp();
  const valid = { name: "Цвях", sku: "NAIL", unit: "kg" };

  for (const invalid of [
    { name: undefined },
    { name: "" },
    { name: "   " },
    { name: "a".repeat(201) },
    { name: 5 },
    { sku: undefined },
    { sku: "" },
    { sku: "   " },
    { sku: "A".repeat(65) },
    // Cyrillic letters that look like Latin ones.
    { sku: "АВ-1" },
    { sku: "AB 1" },
    { sku: "AB#1" },
    { sku: "ß" },
    { unit: undefined },
    { unit: "KG" },
    { unit: "box" },
  ]) {
    const response = await agent
      .post("/products")
      .send({ ...valid, ...invalid });
    const label = JSON.stringify(invalid);
    expect(response.status, label).toBe(400);
    expect(response.body, label).toEqual({
      error: { code: "INVALID_REQUEST", message: expect.any(String) },
    });
  }
});

test("a body that is not a JSON object is refused", async () => {
  const agent = await setUp();

  for (const body of ["", "{", "[]"]) {
    const response = await agent
      .post("/products")
      .set("Content-Type", "application/json")
      .send(body);
    expect(response.status, body).toBe(400);
    expect(response.body.error.code).toBe("INVALID_REQUEST");
  }
});

test("a SKU that another product has is refused in any letter case", async () => {
  const agent = await setUp();
  await agent
    .post("/products")
    .send({ name: "Цвях", sku: "ab-1", unit: "kg" })
    .expect(201);

  const taken = await agent
    .post("/products")
    .send({ name: "Шуруп", sku: "Ab-1", unit: "kg" });
  const sameName = await agent
    .post("/products")
    .send({ name: "Цвях", sku: "ab-2", unit: "kg" });

  expect(taken.status).toBe(409);
  expect(taken.body).toEqual({
    error: { code: "SKU_TAKEN", message: expect.any(String) },
  });
  expect(sameName.status).toBe(201);
});

test("an employee opens one product", async () => {
  const agent = await setUp();
  await agent.post("/products").send({ name: "Шуруп", sku: "S", unit: "pcs" });
  const { body: product } = await agent
    .post("/products")
    .send({ name: "Цвях", sku: "NAIL", unit: "kg" });

  const response = await agent.get(`/products/${product.id}`);

  expect(response.status).toBe(200);
  expect(response.body).toEqual({
    id: product.id,
    name: "Цвях",
    sku: "NAIL",
    unit: "kg",
    stock: 0,
    archived: false,
  });
});

test("an unknown product and an invalid id respond 404", async () => {
  const agent = await setUp();
  await agent.post("/products").send({ name: "Цвях", sku: "N", unit: "kg" });

  for (const id of [
    "2",
    "0",
    "-1",
    "1.0",
    "1e0",
    "0x1",
    "abc",
    "%201",
    "%ZZ",
    "99999999999999999999",
  ]) {
    for (const response of [
      await agent.get(`/products/${id}`),
      await agent.patch(`/products/${id}`).send({ name: "Шуруп" }),
    ]) {
      expect(response.status, id).toBe(404);
      expect(response.body, id).toEqual({
        error: { code: "NOT_FOUND", message: expect.any(String) },
      });
    }
  }
});

test("the list is empty without products", async () => {
  const agent = await setUp();

  const response = await agent.get("/products");

  expect(response.status).toBe(200);
  expect(response.body).toEqual({ items: [] });
});

test("the list is in Ukrainian alphabetical order, ignoring case, then by id", async () => {
  const agent = await setUp();
  const names = [
    "яма",
    "їжак",
    "Ірис",
    "єнот",
    "ґанок",
    "Гак",
    "йод",
    "дуб",
    "ЦВЯХ",
    "цвях",
    "Цвях",
    "ель",
    "жук",
    "иній",
  ];
  for (const [index, name] of names.entries()) {
    await agent
      .post("/products")
      .send({ name, sku: `SKU-${index}`, unit: "pcs" })
      .expect(201);
  }

  const response = await agent.get("/products");

  expect(response.status).toBe(200);
  expect(response.body.items[0]).toEqual({
    id: expect.any(Number),
    name: "Гак",
    sku: "SKU-5",
    unit: "pcs",
    stock: 0,
    archived: false,
  });
  expect(response.body.items.map(({ name }: { name: string }) => name)).toEqual(
    [
      "Гак",
      "ґанок",
      "дуб",
      "ель",
      "єнот",
      "жук",
      "иній",
      "Ірис",
      "їжак",
      "йод",
      // Equal names, in the order they were created.
      "ЦВЯХ",
      "цвях",
      "Цвях",
      "яма",
    ],
  );
});

test("the product endpoints respond 401 without a session", async () => {
  const { db } = openDatabase(":memory:");
  const app = createApp(db, { cookieSecure: true });

  for (const response of [
    await request(app).post("/products").send({}),
    await request(app).get("/products"),
    await request(app).get("/products/1"),
    await request(app).patch("/products/1").send({}),
  ]) {
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHENTICATED");
  }
});
