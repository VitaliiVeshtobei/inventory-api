import { eq, type SQL, sql } from "drizzle-orm";
import type { Database, Transaction } from "../db/database.js";
import { movements } from "../db/schema.js";

/**
 * The stock in thousandths, over the movements of one product. Each call
 * returns a new expression, because `mapWith` changes the one it is called on.
 */
export function stockSum(): SQL<number> {
  return sql<number>`coalesce(sum(case ${movements.type} when 'receipt' then ${movements.quantity} else -${movements.quantity} end), 0)`;
}

/** Returns the product's stock in thousandths. */
export function readStock(db: Database | Transaction, productId: number) {
  const row = db
    .select({ stock: stockSum() })
    .from(movements)
    .where(eq(movements.productId, productId))
    .get();
  return row?.stock ?? 0;
}

export function hasMovements(db: Database | Transaction, productId: number) {
  const movement = db
    .select({ id: movements.id })
    .from(movements)
    .where(eq(movements.productId, productId))
    .limit(1)
    .get();
  return movement !== undefined;
}
