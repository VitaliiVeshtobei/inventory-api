import request from "supertest";
import { createApp } from "../app.js";
import { createEmployee, logIn, sessionOf } from "../auth/auth.test-helper.js";
import { openDatabase } from "../db/database.js";

/** Opens an app over a new database, with an agent that acts as an employee. */
export async function setUpInventory() {
  const { db } = openDatabase(":memory:");
  await createEmployee(db);
  const app = createApp(db, { cookieSecure: true });
  const login = await logIn(app);
  const agent = request.agent(app).set("Cookie", sessionOf(login));

  let productCount = 0;
  async function createProduct(unit = "kg") {
    productCount += 1;
    const { body } = await agent
      .post("/products")
      .send({ name: "Цвях", sku: `SKU-${productCount}`, unit })
      .expect(201);
    return body;
  }

  async function stockOf(product: { id: number }): Promise<number> {
    const { body } = await agent.get(`/products/${product.id}`).expect(200);
    return body.stock;
  }

  return { app, db, agent, employee: login.body, createProduct, stockOf };
}
