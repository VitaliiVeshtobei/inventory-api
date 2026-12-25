import { eq } from "drizzle-orm";
import express, { Router } from "express";
import { z } from "zod";
import type { Database } from "../db/database.js";
import { employees } from "../db/schema.js";
import { sendError } from "../errors/error-handlers.js";
import { unmatchableHash, verifyPassword } from "./password.js";
import { currentEmployee } from "./require-employee.js";
import { setSessionCookie } from "./session-cookie.js";
import { createSession } from "./sessions.js";

const loginSchema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
});

/** Login is open: mount it before `requireEmployee`. */
export function createLoginRouter(db: Database, cookieSecure: boolean): Router {
  const router = Router();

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

    const { username, password } = body.data;
    const employee = db
      .select()
      .from(employees)
      .where(eq(employees.username, username.toLowerCase()))
      .get();
    // Computes a hash for an unknown username too, so that the response time
    // does not reveal which usernames exist.
    const matches = await verifyPassword(
      password,
      employee?.passwordHash ?? unmatchableHash,
    );
    if (!employee || !matches) {
      sendError(res, 401, "INVALID_CREDENTIALS", "Wrong username or password");
      return;
    }

    setSessionCookie(res, createSession(db, employee.id), cookieSecure);
    res.json({ id: employee.id, username: employee.username });
  });

  return router;
}

/** Routes for the logged-in employee: mount them after `requireEmployee`. */
export function createAuthRouter(): Router {
  const router = Router();

  router.get("/auth/me", (_req, res) => {
    const { id, username } = currentEmployee(res);
    res.json({ id, username });
  });

  return router;
}
