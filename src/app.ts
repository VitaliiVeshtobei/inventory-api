import express, { type Express } from "express";
import type { Database } from "./db/database.js";
import { errorHandler, notFoundHandler } from "./errors/error-handlers.js";
import { createHealthRouter } from "./health/health.router.js";

export function createApp(db: Database): Express {
  const app = express();

  app.use(createHealthRouter(db));
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
