import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import Sqlite from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";

// Resolves to the repo-level drizzle/ folder from both src/db and dist/db.
const defaultMigrationsFolder = fileURLToPath(
  new URL("../../drizzle", import.meta.url),
);

/** Opens the SQLite database at `path` and applies pending migrations. */
export function openDatabase(
  path: string,
  migrationsFolder = defaultMigrationsFolder,
) {
  if (path !== ":memory:") {
    mkdirSync(dirname(path), { recursive: true });
  }

  const client = new Sqlite(path);
  try {
    const db = drizzle(client);
    // Drizzle migrates inside a transaction, where SQLite ignores changes to
    // this pragma. If it stayed on, a table rebuild would cascade its deletes.
    client.pragma("foreign_keys = OFF");
    migrate(db, { migrationsFolder });
    client.pragma("foreign_keys = ON");
    return { db, close: () => client.close() };
  } catch (error) {
    client.close();
    throw error;
  }
}

export type Database = ReturnType<typeof openDatabase>["db"];

/** What `db.transaction` passes to its callback. */
export type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
