import request from "supertest";
import { expect, test, vi } from "vitest";
import { createApp } from "../app.js";
import { openDatabase } from "../db/database.js";

test("GET /health responds 200 when the database is available", async () => {
  const { db } = openDatabase(":memory:");

  const response = await request(createApp(db, { cookieSecure: true })).get(
    "/health",
  );

  expect(response.status).toBe(200);
  expect(response.body).toEqual({ status: "ok" });
});

test("GET /health responds 503 when the database is unavailable", async () => {
  const { db, close } = openDatabase(":memory:");
  close();
  vi.spyOn(console, "error").mockImplementation(() => {});

  const response = await request(createApp(db, { cookieSecure: true })).get(
    "/health",
  );

  expect(response.status).toBe(503);
  expect(response.body).toEqual({ status: "error" });
});
