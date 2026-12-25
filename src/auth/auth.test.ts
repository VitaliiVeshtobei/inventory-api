import { scrypt } from "node:crypto";
import request from "supertest";
import { expect, onTestFinished, test, vi } from "vitest";
import { createApp } from "../app.js";
import { openDatabase } from "../db/database.js";
import { manageEmployees } from "../employees/manage-employees.js";

// Real implementations, but calls to `scrypt` can be counted.
vi.mock("node:crypto", { spy: true });

const PASSWORD = "correct horse battery";

async function setUp({ cookieSecure = true } = {}) {
  const { db } = openDatabase(":memory:");
  await manageEmployees(db, ["create", "olena"], async () => PASSWORD);
  return createApp(db, { cookieSecure });
}

type App = Awaited<ReturnType<typeof setUp>>;

function logIn(app: App, username = "olena", password = PASSWORD) {
  return request(app).post("/auth/login").send({ username, password });
}

function setCookieOf(response: request.Response): string {
  const [cookie, ...others] = response.get("Set-Cookie") ?? [];
  expect(others).toEqual([]);
  return cookie ?? "";
}

/** The `name=value` part, which a browser sends back. */
function sessionOf(response: request.Response): string {
  return setCookieOf(response).split(";")[0] ?? "";
}

function getMe(app: App, session: string) {
  return request(app).get("/auth/me").set("Cookie", session);
}

function logOut(app: App, session: string) {
  return request(app).post("/auth/logout").set("Cookie", session);
}

test("an employee logs in and can ask who is logged in", async () => {
  const app = await setUp();

  const login = await logIn(app);
  const me = await getMe(app, `theme=dark; ${sessionOf(login)}`);

  expect(login.status).toBe(200);
  expect(login.body).toEqual({ id: expect.any(Number), username: "olena" });
  expect(me.status).toBe(200);
  expect(me.body).toEqual(login.body);
});

test("the case of the username does not matter at login", async () => {
  const app = await setUp();

  const response = await logIn(app, "OLENA");

  expect(response.status).toBe(200);
  expect(response.body.username).toBe("olena");
});

test("the session cookie is protected and lasts 12 hours", async () => {
  const app = await setUp();

  const attributes = setCookieOf(await logIn(app)).split("; ");

  expect(attributes).toEqual(
    expect.arrayContaining([
      "HttpOnly",
      "Secure",
      "SameSite=Lax",
      "Path=/",
      "Max-Age=43200",
    ]),
  );
});

test("the session cookie is not Secure when cookieSecure is false", async () => {
  const app = await setUp({ cookieSecure: false });

  const attributes = setCookieOf(await logIn(app)).split("; ");

  expect(attributes).not.toContain("Secure");
  expect(attributes).toContain("HttpOnly");
});

test("a session ends 12 hours after login, even if it is used", async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-01-01T08:00:00Z") });
  onTestFinished(() => {
    vi.useRealTimers();
  });
  const app = await setUp();
  const session = sessionOf(await logIn(app));

  vi.setSystemTime(new Date("2026-01-01T19:59:59.999Z"));
  const before = await getMe(app, session);
  vi.setSystemTime(new Date("2026-01-01T20:00:00Z"));
  const after = await getMe(app, session);

  expect(before.status).toBe(200);
  expect(before.get("Set-Cookie")).toBeUndefined();
  expect(after.status).toBe(401);
  expect(after.body.error.code).toBe("UNAUTHENTICATED");
});

test("an employee can have several sessions at once", async () => {
  const app = await setUp();

  const first = sessionOf(await logIn(app));
  const second = sessionOf(await logIn(app));

  expect(first).not.toBe(second);
  expect((await getMe(app, first)).status).toBe(200);
  expect((await getMe(app, second)).status).toBe(200);
});

test("logout ends the session and clears the cookie", async () => {
  const app = await setUp();
  const session = sessionOf(await logIn(app));

  const logout = await logOut(app, session);
  const me = await getMe(app, session);

  expect(logout.status).toBe(204);
  expect(logout.text).toBe("");
  expect(setCookieOf(logout).split("; ")).toEqual(
    expect.arrayContaining([
      "session=",
      "HttpOnly",
      "Secure",
      "SameSite=Lax",
      "Path=/",
      "Expires=Thu, 01 Jan 1970 00:00:00 GMT",
    ]),
  );
  expect(me.status).toBe(401);
  expect(me.body.error.code).toBe("UNAUTHENTICATED");
});

test("logout clears the cookie without Secure when cookieSecure is false", async () => {
  const app = await setUp({ cookieSecure: false });
  const session = sessionOf(await logIn(app));

  const attributes = setCookieOf(await logOut(app, session)).split("; ");

  expect(attributes).toContain("session=");
  expect(attributes).not.toContain("Secure");
});

test("logout leaves the employee's other sessions alone", async () => {
  const app = await setUp();
  const first = sessionOf(await logIn(app));
  const second = sessionOf(await logIn(app));

  await logOut(app, first);

  expect((await getMe(app, first)).status).toBe(401);
  expect((await getMe(app, second)).status).toBe(200);
});

test("logout without a valid session responds 401", async () => {
  const app = await setUp();
  const session = sessionOf(await logIn(app));
  await logOut(app, session);

  const repeated = await logOut(app, session);
  const withoutCookie = await request(app).post("/auth/logout");

  for (const response of [repeated, withoutCookie]) {
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHENTICATED");
  }
});

test("a successful login deletes only expired sessions", async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-01-01T08:00:00Z") });
  onTestFinished(() => {
    vi.useRealTimers();
  });
  const { db } = openDatabase(":memory:");
  await manageEmployees(db, ["create", "olena"], async () => PASSWORD);
  await manageEmployees(db, ["create", "taras"], async () => PASSWORD);
  const app = createApp(db, { cookieSecure: true });
  const expired = sessionOf(await logIn(app, "olena"));
  vi.setSystemTime(new Date("2026-01-01T08:00:00.001Z"));
  const active = sessionOf(await logIn(app, "olena"));

  // `expired` ends at this moment, and `active` a millisecond later.
  vi.setSystemTime(new Date("2026-01-01T20:00:00Z"));
  await logIn(app, "taras", "wrong horse battery");
  vi.setSystemTime(new Date("2026-01-01T19:00:00Z"));
  const afterFailedLogin = await getMe(app, expired);
  vi.setSystemTime(new Date("2026-01-01T20:00:00Z"));
  await logIn(app, "taras");

  // With the clock turned back, an expired session works again unless it is
  // deleted.
  vi.setSystemTime(new Date("2026-01-01T19:00:00Z"));
  expect(afterFailedLogin.status).toBe(200);
  expect((await getMe(app, expired)).status).toBe(401);
  expect((await getMe(app, active)).status).toBe(200);
});

test.each(["session=", "session=unknown-token", "other=value"])(
  "a request with the cookie %j responds 401",
  async (cookie) => {
    const app = await setUp();

    const response = await getMe(app, cookie);

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHENTICATED");
  },
);

test("an unknown route responds 404 with a session", async () => {
  const app = await setUp();
  const session = sessionOf(await logIn(app));

  const response = await request(app).get("/unknown").set("Cookie", session);

  expect(response.status).toBe(404);
  expect(response.body).toEqual({
    error: { code: "NOT_FOUND", message: "Route not found" },
  });
});

test("an unknown username and a wrong password get the same response", async () => {
  const app = await setUp();

  const unknownUsername = await logIn(app, "taras");
  const wrongPassword = await logIn(app, "olena", "wrong horse battery");

  expect(wrongPassword.status).toBe(401);
  expect(wrongPassword.body).toEqual({
    error: {
      code: "INVALID_CREDENTIALS",
      message: "Wrong username or password",
    },
  });
  expect(wrongPassword.get("Set-Cookie")).toBeUndefined();
  expect(unknownUsername.status).toBe(wrongPassword.status);
  expect(unknownUsername.body).toEqual(wrongPassword.body);
  expect(unknownUsername.get("Set-Cookie")).toBeUndefined();
});

test.each([
  "",
  "{",
  "[]",
  "{}",
  '{"username":"olena"}',
  '{"password":"correct horse battery"}',
  '{"username":"","password":"correct horse battery"}',
  '{"username":"olena","password":""}',
  '{"username":"olena","password":123}',
])("login with the body %j responds 400", async (body) => {
  const app = await setUp();

  const response = await request(app)
    .post("/auth/login")
    .set("Content-Type", "application/json")
    .send(body);

  expect(response.status).toBe(400);
  expect(response.body).toEqual({
    error: { code: "INVALID_REQUEST", message: expect.any(String) },
  });
});

/** Fails to log in this many times in a row and returns the last response. */
async function failLogins(app: App, count: number, username = "olena") {
  let response = await logIn(app, username, "wrong horse battery");
  for (let i = 1; i < count; i++) {
    expect(response.status).toBe(401);
    response = await logIn(app, username, "wrong horse battery");
  }
  expect(response.status).toBe(401);
  return response;
}

test("login is blocked after 10 consecutive failures", async () => {
  const app = await setUp();

  const tenth = await failLogins(app, 10);
  const eleventh = await logIn(app, "olena", "wrong horse battery");

  expect(tenth.body.error.code).toBe("INVALID_CREDENTIALS");
  expect(eleventh.status).toBe(429);
  expect(eleventh.body).toEqual({
    error: { code: "TOO_MANY_ATTEMPTS", message: expect.any(String) },
  });
  expect(eleventh.get("Retry-After")).toMatch(/^(900|89\d)$/);
});

test("a successful login resets the count of failures", async () => {
  const app = await setUp();

  await failLogins(app, 9);
  const success = await logIn(app);
  await failLogins(app, 9);
  const afterReset = await logIn(app);

  expect(success.status).toBe(200);
  expect(afterReset.status).toBe(200);
}, 20_000);

test("the block ends after 15 minutes, and attempts do not extend it", async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-01-01T08:00:00Z") });
  onTestFinished(() => {
    vi.useRealTimers();
  });
  const app = await setUp();
  await failLogins(app, 9);
  vi.setSystemTime(new Date("2026-01-01T08:10:00Z"));
  await failLogins(app, 1);

  const atStart = await logIn(app);
  vi.setSystemTime(new Date("2026-01-01T08:24:59.500Z"));
  const atEnd = await logIn(app);
  vi.setSystemTime(new Date("2026-01-01T08:25:00Z"));
  const after = await logIn(app);

  expect(atStart.status).toBe(429);
  expect(atStart.get("Retry-After")).toBe("900");
  expect(atEnd.status).toBe(429);
  expect(atEnd.get("Retry-After")).toBe("1");
  expect(after.status).toBe(200);
}, 20_000);

test("failures are forgotten 15 minutes after the last one", async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-01-01T08:00:00Z") });
  onTestFinished(() => {
    vi.useRealTimers();
  });
  const app = await setUp();
  await failLogins(app, 8);
  vi.setSystemTime(new Date("2026-01-01T08:14:59Z"));
  await failLogins(app, 1);

  // The ninth failure is the last one, so the count is forgotten at 08:29:59.
  vi.setSystemTime(new Date("2026-01-01T08:29:59Z"));
  await failLogins(app, 9);
  const response = await logIn(app);

  expect(response.status).toBe(200);
}, 20_000);

test("a login attempt drops the expired failures of other usernames", async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-01-01T08:00:00Z") });
  onTestFinished(() => {
    vi.useRealTimers();
  });
  const app = await setUp();
  await failLogins(app, 10);

  vi.setSystemTime(new Date("2026-01-01T08:15:00Z"));
  await failLogins(app, 1, "taras");

  // With the clock turned back, the block works again unless it is dropped.
  vi.setSystemTime(new Date("2026-01-01T08:14:00Z"));
  expect((await logIn(app)).status).toBe(200);
}, 20_000);

test("the correct password is blocked too, and no hash is computed", async () => {
  const app = await setUp();
  await failLogins(app, 10);
  const hashesBefore = vi.mocked(scrypt).mock.calls.length;

  const response = await logIn(app);

  expect(response.status).toBe(429);
  expect(response.get("Set-Cookie")).toBeUndefined();
  expect(hashesBefore).toBeGreaterThanOrEqual(10);
  expect(vi.mocked(scrypt).mock.calls.length).toBe(hashesBefore);
}, 20_000);

test("parallel attempts cannot get past the block", async () => {
  const app = await setUp();

  const responses = await Promise.all(
    Array.from({ length: 15 }, () =>
      logIn(app, "olena", "wrong horse battery"),
    ),
  );

  const statuses = responses.map(({ status }) => status);
  expect(statuses.filter((status) => status === 401)).toHaveLength(10);
  expect(statuses.filter((status) => status === 429)).toHaveLength(5);
}, 20_000);

test("an unknown username is blocked whatever its case, and others are not", async () => {
  const app = await setUp();
  await failLogins(app, 5, "taras");
  await failLogins(app, 5, "TARAS");

  const blocked = await logIn(app, "Taras");
  const other = await logIn(app, "olena");

  expect(blocked.status).toBe(429);
  expect(blocked.body.error.code).toBe("TOO_MANY_ATTEMPTS");
  expect(blocked.get("Retry-After")).toMatch(/^(900|89\d)$/);
  expect(other.status).toBe(200);
}, 20_000);

test("existing sessions keep working while login is blocked", async () => {
  const app = await setUp();
  const session = sessionOf(await logIn(app));
  await failLogins(app, 10);

  expect((await logIn(app)).status).toBe(429);
  expect((await getMe(app, session)).status).toBe(200);
}, 20_000);
