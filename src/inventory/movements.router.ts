import { and, desc, eq, lt } from "drizzle-orm";
import express, { type RequestHandler, Router } from "express";
import { z } from "zod";
import { currentEmployee } from "../auth/require-employee.js";
import type { Employee } from "../auth/sessions.js";
import type { Database } from "../db/database.js";
import { employees, movements, products } from "../db/schema.js";
import { sendError } from "../errors/error-handlers.js";
import {
  parsePositiveInteger,
  sendProductNotFound,
} from "./products.router.js";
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

/** A whole number greater than 0 in a query parameter. */
const queryNumber = z.string().transform((param, context) => {
  const value = parsePositiveInteger(param);
  if (value === undefined) {
    context.addIssue({ code: "custom", message: "Not a positive integer" });
    return z.NEVER;
  }
  return value;
});

const historySchema = z.object({
  limit: queryNumber.pipe(z.number().max(200)).default(50),
  before: queryNumber.optional(),
});

const INVALID_HISTORY =
  "limit must be a whole number from 1 to 200, and before the id of a movement";

const INVALID_MOVEMENT =
  "quantity must be a number greater than 0 and at most 1000000, whole for pcs and with up to 3 decimal places for other units, and comment at most 500 characters";

/** The movement as it appears in a response. */
function toResponse(
  movement: typeof movements.$inferSelect,
  { id, username }: Employee,
) {
  return {
    id: movement.id,
    type: movement.type,
    quantity: fromThousandths(movement.quantity),
    comment: movement.comment,
    createdAt: movement.createdAt,
    employee: { id, username },
  };
}

/** Records the movement, or returns why it is refused. */
function recordMovement(
  db: Database,
  movement: Omit<typeof movements.$inferInsert, "id" | "createdAt">,
) {
  const { productId, type, quantity } = movement;
  // The write lock keeps another process from issuing the same stock, changing
  // the unit or archiving the product between the checks and the insert.
  return db.transaction(
    (tx) => {
      const product = tx
        .select({ unit: products.unit, archivedAt: products.archivedAt })
        .from(products)
        .where(eq(products.id, productId))
        .get();
      if (!product) {
        return { refusal: "NOT_FOUND" } as const;
      }
      if (product.unit === "pcs" && quantity % 1000 !== 0) {
        return { refusal: "FRACTIONAL_PIECES" } as const;
      }
      if (product.archivedAt) {
        return { refusal: "PRODUCT_ARCHIVED" } as const;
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

/**
 * Reads one page of the product's movements, newest first, or returns undefined
 * if the product does not exist.
 */
function readHistory(
  db: Database,
  productId: number,
  { limit, before }: z.infer<typeof historySchema>,
) {
  const product = db
    .select({ id: products.id })
    .from(products)
    .where(eq(products.id, productId))
    .get();
  if (!product) {
    return undefined;
  }
  const rows = db
    .select({
      movement: movements,
      employee: { id: employees.id, username: employees.username },
    })
    .from(movements)
    .innerJoin(employees, eq(movements.employeeId, employees.id))
    .where(
      and(
        eq(movements.productId, productId),
        before === undefined ? undefined : lt(movements.id, before),
      ),
    )
    .orderBy(desc(movements.id))
    // One more than the page, to know whether there are older movements.
    .limit(limit + 1)
    .all();
  const items = rows
    .slice(0, limit)
    .map((row) => toResponse(row.movement, row.employee));
  const nextBefore = rows.length > limit ? items.at(-1)?.id : null;
  return { items, nextBefore };
}

/** Mount it after `requireEmployee`. */
export function createMovementsRouter(db: Database): Router {
  const router = Router();

  function handleMovement(type: MovementType): RequestHandler<{ id: string }> {
    return (req, res) => {
      const productId = parsePositiveInteger(req.params.id);
      if (productId === undefined) {
        sendProductNotFound(res);
        return;
      }
      const body = movementSchema.safeParse(req.body);
      if (!body.success) {
        sendError(res, 400, "INVALID_REQUEST", INVALID_MOVEMENT);
        return;
      }

      const employee = currentEmployee(res);
      const result = recordMovement(db, {
        productId,
        employeeId: employee.id,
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
        if (result.refusal === "PRODUCT_ARCHIVED") {
          sendError(
            res,
            409,
            "PRODUCT_ARCHIVED",
            "An archived product accepts no movements",
          );
          return;
        }
        const stock = `${fromThousandths(result.stock)} ${result.unit}`;
        sendError(res, 409, result.refusal, `Only ${stock} in stock`);
        return;
      }
      res.status(201).json(toResponse(result, employee));
    };
  }

  router.post(
    "/products/:id/receipts",
    express.json(),
    handleMovement("receipt"),
  );
  router.post("/products/:id/issues", express.json(), handleMovement("issue"));

  router.get("/products/:id/movements", (req, res) => {
    const productId = parsePositiveInteger(req.params.id);
    if (productId === undefined) {
      sendProductNotFound(res);
      return;
    }
    const query = historySchema.safeParse(req.query);
    if (!query.success) {
      sendError(res, 400, "INVALID_REQUEST", INVALID_HISTORY);
      return;
    }
    const history = readHistory(db, productId, query.data);
    if (!history) {
      sendProductNotFound(res);
      return;
    }
    res.json(history);
  });

  return router;
}
