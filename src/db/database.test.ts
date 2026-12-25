import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sql } from "drizzle-orm";
import { expect, onTestFinished, test } from "vitest";
import { openDatabase } from "./database.js";

function createMigrations(migrations: string[]): string {
  const folder = mkdtempSync(join(tmpdir(), "migrations-"));
  onTestFinished(() => rmSync(folder, { recursive: true }));
  mkdirSync(join(folder, "meta"));
  const entries = migrations.map((content, idx) => {
    const tag = `000${idx}_test`;
    writeFileSync(join(folder, `${tag}.sql`), content);
    return { idx, version: "6", when: idx + 1, tag, breakpoints: true };
  });
  writeFileSync(
    join(folder, "meta", "_journal.json"),
    JSON.stringify({ version: "7", dialect: "sqlite", entries }),
  );
  return folder;
}

const breakpoint = "\n--> statement-breakpoint\n";

test("a migration that rebuilds a table keeps the rows that reference it", () => {
  const migrationsFolder = createMigrations([
    [
      "CREATE TABLE parent (id integer PRIMARY KEY);",
      "CREATE TABLE child (parent_id integer REFERENCES parent(id) ON DELETE CASCADE);",
      "INSERT INTO parent VALUES (1);",
      "INSERT INTO child VALUES (1);",
    ].join(breakpoint),
    // The statements drizzle-kit generates to rebuild a table.
    [
      "PRAGMA foreign_keys=OFF;",
      "CREATE TABLE __new_parent (id integer PRIMARY KEY, name text);",
      "INSERT INTO __new_parent (id) SELECT id FROM parent;",
      "DROP TABLE parent;",
      "ALTER TABLE __new_parent RENAME TO parent;",
      "PRAGMA foreign_keys=ON;",
    ].join(breakpoint),
  ]);

  const { db } = openDatabase(":memory:", migrationsFolder);

  expect(db.all(sql`SELECT parent_id FROM child`)).toEqual([{ parent_id: 1 }]);
});

test("foreign keys are enforced after the migrations", () => {
  const migrationsFolder = createMigrations([
    [
      "CREATE TABLE parent (id integer PRIMARY KEY);",
      "CREATE TABLE child (parent_id integer REFERENCES parent(id));",
    ].join(breakpoint),
  ]);
  const { db } = openDatabase(":memory:", migrationsFolder);

  expect(() => db.run(sql`INSERT INTO child VALUES (99)`)).toThrow();
});
