import { expect, test } from "vitest";
import { loadConfig } from "./config.js";

test("uses defaults when no variables are set", () => {
  expect(loadConfig({})).toEqual({
    port: 3000,
    databasePath: "./data/inventory.db",
    cookieSecure: true,
  });
});

test("reads the variables from the environment", () => {
  expect(
    loadConfig({
      PORT: "8080",
      DATABASE_PATH: "/tmp/shop.db",
      COOKIE_SECURE: "false",
    }),
  ).toEqual({
    port: 8080,
    databasePath: "/tmp/shop.db",
    cookieSecure: false,
  });
});

test.each(["abc", "", "0", "65536", "80.5"])("rejects PORT=%j", (port) => {
  expect(() => loadConfig({ PORT: port })).toThrow(/PORT/);
});

test("rejects an empty DATABASE_PATH", () => {
  expect(() => loadConfig({ DATABASE_PATH: "" })).toThrow(/DATABASE_PATH/);
});

test("accepts COOKIE_SECURE=true", () => {
  expect(loadConfig({ COOKIE_SECURE: "true" }).cookieSecure).toBe(true);
});

test.each(["", "0", "no", "FALSE"])("rejects COOKIE_SECURE=%j", (value) => {
  expect(() => loadConfig({ COOKIE_SECURE: value })).toThrow(/COOKIE_SECURE/);
});
