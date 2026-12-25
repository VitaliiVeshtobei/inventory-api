import { sql } from "drizzle-orm";
import request from "supertest";
import { expect, onTestFinished, test, vi } from "vitest";
import { createApp } from "../app.js";
import * as passwordModule from "../auth/password.js";
import { openDatabase } from "../db/database.js";
import { manageEmployees } from "./manage-employees.js";

const PASSWORD = "correct horse battery";
const NEW_PASSWORD = "another long password";

async function neverAsk(): Promise<string> {
  throw new Error("The command must not ask for a password");
}

function setUp() {
  const { db } = openDatabase(":memory:");
  // The test agent works over HTTP, so it does not send back Secure cookies.
  const app = createApp(db, { cookieSecure: false });
  return {
    db,
    app,
    create: (username: string, password = PASSWORD) =>
      manageEmployees(db, ["create", username], async () => password),
    run: (args: string[], askPassword: () => Promise<string>) =>
      manageEmployees(db, args, askPassword),
    logIn: (username: string, password = PASSWORD) =>
      request(app).post("/auth/login").send({ username, password }),
    /** Logs in and returns a request for who is logged in. */
    startSession: async (username: string, password = PASSWORD) => {
      const agent = request.agent(app);
      await agent.post("/auth/login").send({ username, password }).expect(200);
      return () => agent.get("/auth/me");
    },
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
  [["reset-password"]],
  [["reset-password", "olena", "a secret password"]],
  [["deactivate"]],
  [["activate"]],
])("rejects the arguments %j without asking for a password", async (args) => {
  const askPassword = vi.fn(async () => PASSWORD);

  const result = setUp().run(args, askPassword);

  await expect(result).rejects.toThrow(/usage/i);
  await expect(result).rejects.not.toThrow(/a secret password/);
  expect(askPassword).not.toHaveBeenCalled();
});

test("a password reset replaces the password and ends the employee's sessions", async () => {
  const { create, run, logIn, startSession } = setUp();
  await create("olena");
  await create("taras");
  const sessions = [await startSession("olena"), await startSession("olena")];
  const otherEmployee = await startSession("taras");

  const message = await run(
    ["reset-password", "OLENA"],
    async () => NEW_PASSWORD,
  );

  expect(message).toContain("olena");
  for (const getMe of sessions) {
    expect((await getMe()).status).toBe(401);
  }
  expect((await otherEmployee()).status).toBe(200);
  expect((await logIn("olena")).status).toBe(401);
  expect((await logIn("olena", NEW_PASSWORD)).status).toBe(200);
  expect((await logIn("taras")).status).toBe(200);
});

test("deactivation ends the employee's sessions and prevents login", async () => {
  const { create, run, logIn, startSession } = setUp();
  await create("olena");
  await create("taras");
  const sessions = [await startSession("olena"), await startSession("olena")];
  const otherEmployee = await startSession("taras");

  const message = await run(["deactivate", "OLENA"], neverAsk);

  expect(message).toContain("olena");
  for (const getMe of sessions) {
    expect((await getMe()).status).toBe(401);
  }
  expect((await otherEmployee()).status).toBe(200);
  expect((await logIn("taras")).status).toBe(200);
  const deactivated = await logIn("olena");
  const wrongPassword = await logIn("taras", "wrong horse battery");
  expect(deactivated.status).toBe(401);
  expect(deactivated.body.error.code).toBe("INVALID_CREDENTIALS");
  expect(deactivated.body).toEqual(wrongPassword.body);
  expect(deactivated.get("Set-Cookie")).toBeUndefined();
});

test("an activated employee is the same employee, without the earlier sessions", async () => {
  const { create, run, logIn, startSession } = setUp();
  await create("olena");
  const { id } = (await logIn("olena")).body;
  const earlierSession = await startSession("olena");
  await run(["deactivate", "olena"], neverAsk);

  const message = await run(["activate", "OLENA"], neverAsk);

  expect(message).toContain("olena");
  expect((await earlierSession()).status).toBe(401);
  const login = await logIn("olena");
  expect(login.status).toBe(200);
  expect(login.body).toEqual({ id, username: "olena" });
});

test.each([
  ["reset-password", async () => NEW_PASSWORD],
  ["deactivate", neverAsk],
])(
  "a login in progress during %s does not leave a session",
  async (command, askPassword) => {
    const { db, app, create } = setUp();
    await create("olena");
    const agent = request.agent(app);
    // Runs the command while login computes the hash of the old password.
    let result: Promise<string> | undefined;
    const verify = vi
      .spyOn(passwordModule, "verifyPassword")
      .mockImplementationOnce(async () => {
        result = manageEmployees(db, [command, "olena"], askPassword);
        await result;
        return true;
      });
    onTestFinished(() => verify.mockRestore());

    const login = await agent
      .post("/auth/login")
      .send({ username: "olena", password: PASSWORD });

    await expect(result).resolves.toContain("olena");
    expect(login.status).toBe(401);
    expect(login.body.error.code).toBe("INVALID_CREDENTIALS");
    expect((await agent.get("/auth/me")).status).toBe(401);
  },
);

test.each([
  ["reset-password", async () => NEW_PASSWORD],
  ["deactivate", neverAsk],
])(
  "%s changes nothing if the sessions cannot be ended",
  async (command, askPassword) => {
    const { db, create, run, logIn, startSession } = setUp();
    await create("olena");
    const session = await startSession("olena");
    db.run(sql`CREATE TRIGGER fail BEFORE DELETE ON sessions
    BEGIN SELECT RAISE(ABORT, 'cannot delete'); END`);

    await expect(run([command, "olena"], askPassword)).rejects.toThrow();

    db.run(sql`DROP TRIGGER fail`);
    expect((await session()).status).toBe(200);
    expect((await logIn("olena")).status).toBe(200);
  },
);

test.each(["reset-password", "deactivate", "activate"])(
  "%s rejects an unknown or invalid username without asking for a password",
  async (command) => {
    const { run } = setUp();

    await expect(run([command, "olena"], neverAsk)).rejects.toThrow(
      'Employee "olena" does not exist',
    );
    await expect(run([command, "o"], neverAsk)).rejects.toThrow(
      /username must/i,
    );
  },
);

test("a password reset rejects an invalid password and changes nothing", async () => {
  const { create, run, logIn, startSession } = setUp();
  await create("olena");
  const session = await startSession("olena");

  await expect(
    run(["reset-password", "olena"], async () => "a".repeat(11)),
  ).rejects.toThrow(/password must/i);

  expect((await session()).status).toBe(200);
  expect((await logIn("olena")).status).toBe(200);
});
