import { eq } from "drizzle-orm";
import { hashPassword } from "../auth/password.js";
import type { Database } from "../db/database.js";
import { employees } from "../db/schema.js";

const USAGE = "Usage: create <username>";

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
  // The message leaves the arguments out: one of them may be a password.
  if (command !== "create" || username === undefined || rest.length > 0) {
    throw new Error(`${USAGE}\nThe password is asked for separately.`);
  }
  return createEmployee(db, username, askPassword);
}

async function createEmployee(
  db: Database,
  input: string,
  askPassword: () => Promise<string>,
): Promise<string> {
  const username = parseUsername(input);
  const existing = db
    .select({ id: employees.id })
    .from(employees)
    .where(eq(employees.username, username))
    .get();
  if (existing) {
    throw duplicateError(username);
  }

  const password = await askPassword();
  checkPassword(password);
  const passwordHash = await hashPassword(password);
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
