import express, { type Express } from "express";
import { createAuthRouter, createLoginRouter } from "./auth/auth.router.js";
import { requireEmployee } from "./auth/require-employee.js";
import type { Database } from "./db/database.js";
import { errorHandler, notFoundHandler } from "./errors/error-handlers.js";
import { createHealthRouter } from "./health/health.router.js";
import { createMovementsRouter } from "./inventory/movements.router.js";
import { createProductsRouter } from "./inventory/products.router.js";

export interface AppOptions {
  /** Whether browsers send the session cookie only over HTTPS. */
  cookieSecure: boolean;
}

export function createApp(db: Database, { cookieSecure }: AppOptions): Express {
  const app = express();

  // Open routes. Everything after `requireEmployee` needs a session.
  app.use(createHealthRouter(db));
  app.use(createLoginRouter(db, cookieSecure));

  app.use(requireEmployee(db));
  app.use(createAuthRouter(db, cookieSecure));
  app.use(createProductsRouter(db));
  app.use(createMovementsRouter(db));
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
