// After a change, run `npm run db:generate`.
import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  sqliteTable,
  text,
} from "drizzle-orm/sqlite-core";

export const employees = sqliteTable("employees", {
  id: integer("id").primaryKey(),
  /** Always in lower case. */
  username: text("username").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  /** Empty while the employee is active. */
  deactivatedAt: integer("deactivated_at", { mode: "timestamp_ms" }),
});

export const sessions = sqliteTable("sessions", {
  tokenHash: text("token_hash").primaryKey(),
  employeeId: integer("employee_id")
    .notNull()
    .references(() => employees.id),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
});

export const UNITS = ["pcs", "kg", "l", "m"] as const;

export const products = sqliteTable(
  "products",
  {
    id: integer("id").primaryKey(),
    name: text("name").notNull(),
    /** Always in upper case. */
    sku: text("sku").notNull().unique(),
    unit: text("unit", { enum: UNITS }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    /** Empty while the product is active. */
    archivedAt: integer("archived_at", { mode: "timestamp_ms" }),
  },
  (table) => [
    check(
      "products_unit_check",
      sql`${table.unit} in (${sql.raw(UNITS.map((unit) => `'${unit}'`).join(", "))})`,
    ),
  ],
);

export const MOVEMENT_TYPES = ["receipt", "issue"] as const;

/** Rows are never changed or deleted. See ADR-0002. */
export const movements = sqliteTable(
  "movements",
  {
    id: integer("id").primaryKey(),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id),
    employeeId: integer("employee_id")
      .notNull()
      .references(() => employees.id),
    type: text("type", { enum: MOVEMENT_TYPES }).notNull(),
    /** In thousandths of the product's unit. The type gives the direction. */
    quantity: integer("quantity").notNull(),
    comment: text("comment"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("movements_product_id_id_index").on(table.productId, table.id),
    check(
      "movements_type_check",
      sql`${table.type} in (${sql.raw(MOVEMENT_TYPES.map((type) => `'${type}'`).join(", "))})`,
    ),
    check("movements_quantity_check", sql`${table.quantity} > 0`),
  ],
);
