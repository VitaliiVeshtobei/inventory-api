import { and, eq, isNull } from "drizzle-orm";
import express, { Router } from "express";
import { z } from "zod";
import type { Database } from "../db/database.js";
import { employees } from "../db/schema.js";
import { sendError } from "../errors/error-handlers.js";
import { LoginLimit } from "./login-limit.js";
import { unmatchableHash, verifyPassword } from "./password.js";
import { currentEmployee, currentSessionToken } from "./require-employee.js";
import { clearSessionCookie, setSessionCookie } from "./session-cookie.js";
import {
  createSession,
  deleteExpiredSessions,
  deleteSession,
} from "./sessions.js";

const loginSchema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
});

/**
 * Starts a session and returns its token, or returns undefined if the employee
 * is deactivated or the verified password is no longer current.
 */
function startSessionIfCurrent(
  db: Database,
  { id, passwordHash }: { id: number; passwordHash: string },
): string | undefined {
  // An employee command can run in another process while login computes the
  // hash. The write lock keeps it from running between the check and the insert.
  return db.transaction(
    (tx) => {
      const current = tx
        .select({ id: employees.id })
        .from(employees)
        .where(
          and(
            eq(employees.id, id),
            eq(employees.passwordHash, passwordHash),
            isNull(employees.deactivatedAt),
          ),
        )
        .get();
      if (!current) {
        return undefined;
      }
      // There is no scheduler, so each login cleans up.
      deleteExpiredSessions(tx);
      return createSession(tx, id);
    },
    { behavior: "immediate" },
  );
}

/** Login is open: mount it before `requireEmployee`. */
export function createLoginRouter(db: Database, cookieSecure: boolean): Router {
  const router = Router();
  const loginLimit = new LoginLimit();

  router.post("/auth/login", express.json(), async (req, res) => {
    const body = loginSchema.safeParse(req.body);
    if (!body.success) {
      sendError(
        res,
        400,
        "INVALID_REQUEST",
        "username and password must be non-empty strings",
      );
      return;
    }

    const { password } = body.data;
    const username = body.data.username.toLowerCase();
    const retryAfterSeconds = loginLimit.startAttempt(username);
    if (retryAfterSeconds !== undefined) {
      res.set("Retry-After", String(retryAfterSeconds));
      sendError(
        res,
        429,
        "TOO_MANY_ATTEMPTS",
        "Too many failed logins, try again later",
      );
      return;
    }

    const employee = db
      .select()
      .from(employees)
      .where(eq(employees.username, username))
      .get();
    // Computes a hash for an unknown username and a deactivated employee too, so
    // that the response time does not reveal why login failed.
    const matches = await verifyPassword(
      password,
      employee?.passwordHash ?? unmatchableHash,
    );
    const token =
      employee && matches ? startSessionIfCurrent(db, employee) : undefined;
    if (!employee || !token) {
      sendError(res, 401, "INVALID_CREDENTIALS", "Wrong username or password");
      return;
    }

    loginLimit.reset(username);
    setSessionCookie(res, token, cookieSecure);
    res.json({ id: employee.id, username: employee.username });
  });

  return router;
}

/** Routes for the logged-in employee: mount them after `requireEmployee`. */
export function createAuthRouter(db: Database, cookieSecure: boolean): Router {
  const router = Router();

  router.get("/auth/me", (_req, res) => {
    const { id, username } = currentEmployee(res);
    res.json({ id, username });
  });

  router.post("/auth/logout", (_req, res) => {
    deleteSession(db, currentSessionToken(res));
    clearSessionCookie(res, cookieSecure);
    res.status(204).end();
  });

  return router;
}
