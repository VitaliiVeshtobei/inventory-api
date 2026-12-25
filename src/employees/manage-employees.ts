import { and, eq, isNull } from "drizzle-orm";
import { hashPassword } from "../auth/password.js";
import { deleteEmployeeSessions } from "../auth/sessions.js";
import type { Database } from "../db/database.js";
import { employees } from "../db/schema.js";

const USAGE = `Usage:
  create <username>
  reset-password <username>
  deactivate <username>
  activate <username>`;

/**
 * Runs one employee management command and returns a message about the result.
 * If the command fails, throws an error whose message is the reason.
 */
export async function manageEmployees(
  db: Database,
  args: string[],
  askPassword: () => Promise<string>,
): Promise<string> {
  const [command, username, ...rest] = args;
  if (username !== undefined && rest.length === 0) {
    switch (command) {
      case "create":
        return createEmployee(db, username, askPassword);
      case "reset-password":
        return resetPassword(db, username, askPassword);
      case "deactivate":
        return deactivateEmployee(db, username);
      case "activate":
        return activateEmployee(db, username);
    }
  }
  // The message leaves the arguments out: one of them may be a password.
  throw new Error(`${USAGE}\nThe password is asked for separately.`);
}

async function createEmployee(
  db: Database,
  input: string,
  askPassword: () => Promise<string>,
): Promise<string> {
  const username = parseUsername(input);
  if (findEmployeeId(db, username) !== undefined) {
    throw duplicateError(username);
  }

  const passwordHash = await askPasswordHash(askPassword);
  const { changes } = db
    .insert(employees)
    .values({ username, passwordHash, createdAt: new Date() })
    .onConflictDoNothing({ target: employees.username })
    .run();
  // Another command took the username while the password was typed.
  if (changes === 0) {
    throw duplicateError(username);
  }
  return `Created employee "${username}"`;
}

async function resetPassword(
  db: Database,
  input: string,
  askPassword: () => Promise<string>,
): Promise<string> {
  const username = parseUsername(input);
  const id = requireEmployeeId(db, username);

  const passwordHash = await askPasswordHash(askPassword);
  db.transaction((tx) => {
    tx.update(employees)
      .set({ passwordHash })
      .where(eq(employees.id, id))
      .run();
    deleteEmployeeSessions(tx, id);
  });
  return `Reset the password of employee "${username}"`;
}

function deactivateEmployee(db: Database, input: string): string {
  const username = parseUsername(input);
  const id = requireEmployeeId(db, username);

  db.transaction((tx) => {
    tx.update(employees)
      .set({ deactivatedAt: new Date() })
      // A repeated command keeps the time when the employee left.
      .where(and(eq(employees.id, id), isNull(employees.deactivatedAt)))
      .run();
    deleteEmployeeSessions(tx, id);
  });
  return `Deactivated employee "${username}"`;
}

function activateEmployee(db: Database, input: string): string {
  const username = parseUsername(input);
  const id = requireEmployeeId(db, username);

  db.update(employees)
    .set({ deactivatedAt: null })
    .where(eq(employees.id, id))
    .run();
  return `Activated employee "${username}"`;
}

function findEmployeeId(db: Database, username: string): number | undefined {
  return db
    .select({ id: employees.id })
    .from(employees)
    .where(eq(employees.username, username))
    .get()?.id;
}

function requireEmployeeId(db: Database, username: string): number {
  const id = findEmployeeId(db, username);
  if (id === undefined) {
    throw new Error(`Employee "${username}" does not exist`);
  }
  return id;
}

async function askPasswordHash(
  askPassword: () => Promise<string>,
): Promise<string> {
  const password = await askPassword();
  checkPassword(password);
  return hashPassword(password);
}

function duplicateError(username: string): Error {
  return new Error(`Employee "${username}" already exists`);
}

function parseUsername(input: string): string {
  if (!/^[A-Za-z0-9._-]{3,32}$/.test(input)) {
    throw new Error(
      'The username must have 3 to 32 characters: Latin letters, digits, ".", "_" and "-"',
    );
  }
  return input.toLowerCase();
}

function checkPassword(password: string): void {
  // Counts characters, not UTF-16 units.
  const { length } = [...password];
  if (length < 12 || length > 128) {
    throw new Error("The password must have 12 to 128 characters");
  }
}
