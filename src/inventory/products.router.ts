import { and, eq, ne } from "drizzle-orm";
import express, { type Response, Router } from "express";
import { z } from "zod";
import type { Database, Transaction } from "../db/database.js";
import { movements, products, UNITS } from "../db/schema.js";
import { sendError } from "../errors/error-handlers.js";
import { fromThousandths } from "./quantity.js";
import { hasMovements, stockSum } from "./stock.js";

const productSchema = z.object({
  name: z
    .string()
    .trim()
    // Counts characters, not UTF-16 units.
    .refine((name) => name !== "" && [...name].length <= 200),
  sku: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9._/-]{1,64}$/)
    .toUpperCase(),
  unit: z.enum(UNITS),
});

const productUpdateSchema = productSchema
  .partial()
  .refine((update) => Object.keys(update).length > 0);

const INVALID_PRODUCT =
  'name must have 1 to 200 characters, sku 1 to 64 characters (Latin letters, digits, ".", "_", "-" and "/"), and unit must be pcs, kg, l or m';

/** The columns that make up a product in a response. */
const productColumns = {
  id: products.id,
  name: products.name,
  sku: products.sku,
  unit: products.unit,
  stock: stockSum().mapWith(fromThousandths),
};

/** Selects products as they appear in a response, with or without movements. */
function selectProducts(db: Database | Transaction) {
  return db
    .select(productColumns)
    .from(products)
    .leftJoin(movements, eq(movements.productId, products.id))
    .groupBy(products.id);
}

// SQLite's own order misplaces Ukrainian letters such as "і" and "є".
const byName = new Intl.Collator("uk", { sensitivity: "accent" });

/** Returns undefined if the path parameter is not a valid id. */
export function parseId(param: string): number | undefined {
  const id = /^[1-9]\d*$/.test(param) ? Number(param) : undefined;
  return Number.isSafeInteger(id) ? id : undefined;
}

export function sendProductNotFound(res: Response): void {
  sendError(res, 404, "NOT_FOUND", "Product not found");
}

function sendSkuTaken(res: Response): void {
  sendError(res, 409, "SKU_TAKEN", "Another product has this SKU");
}

/**
 * Returns the updated product, undefined if it does not exist, "SKU_TAKEN" if
 * another product has the SKU, or "UNIT_LOCKED" if the unit would change after
 * a movement.
 */
function updateProduct(
  db: Database,
  id: number,
  update: z.infer<typeof productUpdateSchema>,
) {
  // The write lock keeps another process from taking the SKU or recording a
  // movement between the checks and the update.
  return db.transaction(
    (tx) => {
      const current = tx
        .select({ unit: products.unit })
        .from(products)
        .where(eq(products.id, id))
        .get();
      if (!current) {
        return undefined;
      }
      const isSkuTaken =
        update.sku !== undefined &&
        tx
          .select({ id: products.id })
          .from(products)
          .where(and(eq(products.sku, update.sku), ne(products.id, id)))
          .get();
      if (isSkuTaken) {
        return "SKU_TAKEN";
      }
      const isUnitChanged =
        update.unit !== undefined && update.unit !== current.unit;
      if (isUnitChanged && hasMovements(tx, id)) {
        return "UNIT_LOCKED";
      }
      tx.update(products).set(update).where(eq(products.id, id)).run();
      return selectProducts(tx).where(eq(products.id, id)).get();
    },
    { behavior: "immediate" },
  );
}

/** Mount it after `requireEmployee`. */
export function createProductsRouter(db: Database): Router {
  const router = Router();

  router.post("/products", express.json(), (req, res) => {
    const body = productSchema.safeParse(req.body);
    if (!body.success) {
      sendError(res, 400, "INVALID_REQUEST", INVALID_PRODUCT);
      return;
    }

    const created = db
      .insert(products)
      .values({ ...body.data, createdAt: new Date() })
      .onConflictDoNothing({ target: products.sku })
      .returning({ id: products.id })
      .get();
    if (!created) {
      sendSkuTaken(res);
      return;
    }
    const product = selectProducts(db).where(eq(products.id, created.id)).get();
    res.status(201).json(product);
  });

  router.get("/products", (_req, res) => {
    const items = selectProducts(db).all();
    items.sort((a, b) => byName.compare(a.name, b.name) || a.id - b.id);
    res.json({ items });
  });

  router.get("/products/:id", (req, res) => {
    const id = parseId(req.params.id);
    const product =
      id === undefined
        ? undefined
        : selectProducts(db).where(eq(products.id, id)).get();
    if (!product) {
      sendProductNotFound(res);
      return;
    }
    res.json(product);
  });

  router.patch("/products/:id", express.json(), (req, res) => {
    const id = parseId(req.params.id);
    if (id === undefined) {
      sendProductNotFound(res);
      return;
    }
    const body = productUpdateSchema.safeParse(req.body);
    if (!body.success) {
      sendError(
        res,
        400,
        "INVALID_REQUEST",
        `Send at least one of name, sku and unit: ${INVALID_PRODUCT}`,
      );
      return;
    }

    const product = updateProduct(db, id, body.data);
    if (!product) {
      sendProductNotFound(res);
      return;
    }
    if (product === "SKU_TAKEN") {
      sendSkuTaken(res);
      return;
    }
    if (product === "UNIT_LOCKED") {
      sendError(
        res,
        409,
        "UNIT_LOCKED",
        "The unit cannot change after the first movement",
      );
      return;
    }
    res.json(product);
  });

  return router;
}
