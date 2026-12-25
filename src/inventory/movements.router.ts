import { eq } from "drizzle-orm";
import express, { type RequestHandler, Router } from "express";
import { z } from "zod";
import { currentEmployee } from "../auth/require-employee.js";
import type { Database } from "../db/database.js";
import { movements, products } from "../db/schema.js";
import { sendError } from "../errors/error-handlers.js";
import { parseId, sendProductNotFound } from "./products.router.js";
import { fromThousandths, toThousandths } from "./quantity.js";
import { readStock } from "./stock.js";

type MovementType = (typeof movements.$inferSelect)["type"];

const movementSchema = z.object({
  /** In thousandths after parsing. */
  quantity: z
    .number()
    .positive()
    .max(1_000_000)
    .transform((quantity, context) => {
      const thousandths = toThousandths(quantity);
      if (thousandths === undefined) {
        context.addIssue({ code: "custom", message: "Too many decimals" });
        return z.NEVER;
      }
      return thousandths;
    }),
  comment: z
    .string()
    .trim()
    // Counts characters, not UTF-16 units.
    .refine((comment) => [...comment].length <= 500)
    .transform((comment) => comment || null)
    .optional(),
});

const INVALID_MOVEMENT =
  "quantity must be a number greater than 0 and at most 1000000, whole for pcs and with up to 3 decimal places for other units, and comment at most 500 characters";

/** Records the movement, or returns why it is refused. */
function recordMovement(
  db: Database,
  movement: Omit<typeof movements.$inferInsert, "id" | "createdAt">,
) {
  const { productId, type, quantity } = movement;
  // The write lock keeps another process from issuing the same stock or
  // changing the unit between the checks and the insert.
  return db.transaction(
    (tx) => {
      const product = tx
        .select({ unit: products.unit })
        .from(products)
        .where(eq(products.id, productId))
        .get();
      if (!product) {
        return { refusal: "NOT_FOUND" } as const;
      }
      if (product.unit === "pcs" && quantity % 1000 !== 0) {
        return { refusal: "FRACTIONAL_PIECES" } as const;
      }
      if (type === "issue") {
        const stock = readStock(tx, productId);
        if (quantity > stock) {
          const { unit } = product;
          return { refusal: "INSUFFICIENT_STOCK", stock, unit } as const;
        }
      }
      return tx
        .insert(movements)
        .values({ ...movement, createdAt: new Date() })
        .returning()
        .get();
    },
    { behavior: "immediate" },
  );
}

/** Mount it after `requireEmployee`. */
export function createMovementsRouter(db: Database): Router {
  const router = Router();

  function handleMovement(type: MovementType): RequestHandler<{ id: string }> {
    return (req, res) => {
      const productId = parseId(req.params.id);
      if (productId === undefined) {
        sendProductNotFound(res);
        return;
      }
      const body = movementSchema.safeParse(req.body);
      if (!body.success) {
        sendError(res, 400, "INVALID_REQUEST", INVALID_MOVEMENT);
        return;
      }

      const { id: employeeId, username } = currentEmployee(res);
      const result = recordMovement(db, {
        productId,
        employeeId,
        type,
        ...body.data,
      });
      if ("refusal" in result) {
        if (result.refusal === "NOT_FOUND") {
          sendProductNotFound(res);
          return;
        }
        if (result.refusal === "FRACTIONAL_PIECES") {
          sendError(res, 400, "INVALID_REQUEST", INVALID_MOVEMENT);
          return;
        }
        const stock = `${fromThousandths(result.stock)} ${result.unit}`;
        sendError(res, 409, result.refusal, `Only ${stock} in stock`);
        return;
      }
      res.status(201).json({
        id: result.id,
        type: result.type,
        quantity: fromThousandths(result.quantity),
        comment: result.comment,
        createdAt: result.createdAt,
        employee: { id: employeeId, username },
      });
    };
  }

  router.post(
    "/products/:id/receipts",
    express.json(),
    handleMovement("receipt"),
  );
  router.post("/products/:id/issues", express.json(), handleMovement("issue"));

  return router;
}
