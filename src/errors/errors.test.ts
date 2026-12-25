import express from "express";
import request from "supertest";
import { expect, test, vi } from "vitest";
import { createApp } from "../app.js";
import { openDatabase } from "../db/database.js";
import { errorHandler } from "./error-handlers.js";

test.each(["/unknown", "/auth/me", "/auth/login"])(
  "GET %s without a session responds 401 in the standard error format",
  async (path) => {
    const { db } = openDatabase(":memory:");

    const response = await request(createApp(db, { cookieSecure: true })).get(
      path,
    );

    expect(response.status).toBe(401);
    expect(response.body).toEqual({
      error: { code: "UNAUTHENTICATED", message: "Authentication required" },
    });
  },
);

test.each([
  new Error("secret detail"),
  Object.assign(new Error("secret detail"), { status: 409 }),
])(
  "an unexpected error responds 500 without internal details",
  async (failure) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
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
  },
);
