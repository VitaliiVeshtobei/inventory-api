import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, lte } from "drizzle-orm";
import type { Database, Transaction } from "../db/database.js";
import { employees, sessions } from "../db/schema.js";

export const SESSION_LIFETIME_MS = 12 * 60 * 60 * 1000;

export interface Employee {
  id: number;
  username: string;
}

// The token has 256 random bits and cannot be guessed, so a fast hash is enough.
function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("base64url");
}

/** Starts a session for the employee and returns its token. */
export function createSession(
  db: Database | Transaction,
  employeeId: number,
): string {
  const token = randomBytes(32).toString("base64url");
  db.insert(sessions)
    .values({
      tokenHash: hashToken(token),
      employeeId,
      expiresAt: new Date(Date.now() + SESSION_LIFETIME_MS),
    })
    .run();
  return token;
}

/** Returns the employee whose unexpired session has this token. */
export function findSessionEmployee(
  db: Database,
  token: string,
): Employee | undefined {
  return db
    .select({ id: employees.id, username: employees.username })
    .from(sessions)
    .innerJoin(employees, eq(sessions.employeeId, employees.id))
    .where(
      and(
        eq(sessions.tokenHash, hashToken(token)),
        gt(sessions.expiresAt, new Date()),
      ),
    )
    .get();
}

/** Ends the session with this token. */
export function deleteSession(db: Database, token: string): void {
  db.delete(sessions)
    .where(eq(sessions.tokenHash, hashToken(token)))
    .run();
}

/** Ends all sessions of the employee. */
export function deleteEmployeeSessions(
  db: Database | Transaction,
  employeeId: number,
): void {
  db.delete(sessions).where(eq(sessions.employeeId, employeeId)).run();
}

/** Deletes the expired sessions of all employees. */
export function deleteExpiredSessions(db: Database | Transaction): void {
  db.delete(sessions).where(lte(sessions.expiresAt, new Date())).run();
}
