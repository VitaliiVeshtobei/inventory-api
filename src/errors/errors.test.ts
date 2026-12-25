import express from "express";
import request from "supertest";
import { expect, test, vi } from "vitest";
import { createApp } from "../app.js";
import { openDatabase } from "../db/database.js";
import { errorHandler } from "./error-handlers.js";

test("an unknown route responds 404 in the standard error format", async () => {
  const { db } = openDatabase(":memory:");

  const response = await request(createApp(db)).get("/unknown");

  expect(response.status).toBe(404);
  expect(response.body).toEqual({
    error: { code: "NOT_FOUND", message: "Route not found" },
  });
});

test("an unexpected error responds 500 without internal details", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const failure = new Error("secret detail");
  // The skeleton has no route that can throw, so mount the handler directly.
  const app = express();
  app.get("/fail", () => {
    throw failure;
  });
  app.use(errorHandler);

  const response = await request(app).get("/fail");

  expect(response.status).toBe(500);
  expect(response.body).toEqual({
    error: { code: "INTERNAL_ERROR", message: "Internal server error" },
  });
  expect(log).toHaveBeenCalledWith(expect.any(String), failure);
});
