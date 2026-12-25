import type { Express } from "express";
import request from "supertest";
import { expect } from "vitest";
import type { Database } from "../db/database.js";
import { manageEmployees } from "../employees/manage-employees.js";

export const PASSWORD = "correct horse battery";

export function createEmployee(db: Database, username = "olena") {
  return manageEmployees(db, ["create", username], async () => PASSWORD);
}

export function logIn(app: Express, username = "olena", password = PASSWORD) {
  return request(app).post("/auth/login").send({ username, password });
}

export function setCookieOf(response: request.Response): string {
  const [cookie, ...others] = response.get("Set-Cookie") ?? [];
  expect(others).toEqual([]);
  return cookie ?? "";
}

/** The `name=value` part, which a browser sends back. */
export function sessionOf(response: request.Response): string {
  return setCookieOf(response).split(";")[0] ?? "";
}
