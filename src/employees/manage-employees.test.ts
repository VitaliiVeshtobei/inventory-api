import request from "supertest";
import { expect, test, vi } from "vitest";
import { createApp } from "../app.js";
import { openDatabase } from "../db/database.js";
import { manageEmployees } from "./manage-employees.js";

const PASSWORD = "correct horse battery";

function setUp() {
  const { db } = openDatabase(":memory:");
  const app = createApp(db, { cookieSecure: true });
  return {
    create: (username: string, password = PASSWORD) =>
      manageEmployees(db, ["create", username], async () => password),
    run: (args: string[], askPassword: () => Promise<string>) =>
      manageEmployees(db, args, askPassword),
    logIn: (username: string, password = PASSWORD) =>
      request(app).post("/auth/login").send({ username, password }),
  };
}

test("a created employee can log in, and the username is in lower case", async () => {
  const { create, logIn } = setUp();

  const message = await create("Olena.K_2-b");

  expect(message).toContain("olena.k_2-b");
  const response = await logIn("olena.k_2-b");
  expect(response.status).toBe(200);
  expect(response.body.username).toBe("olena.k_2-b");
});

test("a duplicate username is rejected and the first employee is kept", async () => {
  const { create, logIn } = setUp();
  await create("olena");

  await expect(create("OLENA", "another long password")).rejects.toThrow(
    /already exists/,
  );

  expect((await logIn("olena")).status).toBe(200);
  expect((await logIn("olena", "another long password")).status).toBe(401);
});

test("a username taken while the password is typed is a duplicate", async () => {
  const { create, run } = setUp();

  const result = run(["create", "olena"], async () => {
    await create("olena");
    return PASSWORD;
  });

  await expect(result).rejects.toThrow(/already exists/);
});

test.each(["abc", "a".repeat(32)])("accepts the username %j", async (name) => {
  await expect(setUp().create(name)).resolves.toContain(name);
});

test.each(["", "ab", "a".repeat(33), "олена", "olena k", "olena@shop"])(
  "rejects the username %j",
  async (name) => {
    await expect(setUp().create(name)).rejects.toThrow(/username must/i);
  },
);

test.each(["a".repeat(12), "a".repeat(128), "🔑".repeat(128)])(
  "accepts the password %j",
  async (password) => {
    const { create, logIn } = setUp();

    await create("olena", password);

    expect((await logIn("olena", password)).status).toBe(200);
  },
);

test.each(["", "a".repeat(11), "🔑".repeat(11), "a".repeat(129)])(
  "rejects the password %j",
  async (password) => {
    const { create, logIn } = setUp();

    await expect(create("olena", password)).rejects.toThrow(/password must/i);

    if (password) {
      expect((await logIn("olena", password)).status).toBe(401);
    }
  },
);

test.each([
  [[]],
  [["remove", "olena"]],
  [["create"]],
  [["create", "olena", "a secret password"]],
])("rejects the arguments %j without asking for a password", async (args) => {
  const askPassword = vi.fn(async () => PASSWORD);

  const result = setUp().run(args, askPassword);

  await expect(result).rejects.toThrow(/usage/i);
  await expect(result).rejects.not.toThrow(/a secret password/);
  expect(askPassword).not.toHaveBeenCalled();
});
