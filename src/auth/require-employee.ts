import type { RequestHandler, Response } from "express";
import type { Database } from "../db/database.js";
import { sendError } from "../errors/error-handlers.js";
import { readSessionCookie } from "./session-cookie.js";
import { type Employee, findSessionEmployee } from "./sessions.js";

/** Responds 401 unless the request has a valid session. */
export function requireEmployee(db: Database): RequestHandler {
  return (req, res, next) => {
    const token = readSessionCookie(req);
    const employee = token && findSessionEmployee(db, token);
    if (!token || !employee) {
      sendError(res, 401, "UNAUTHENTICATED", "Authentication required");
      return;
    }
    res.locals.employee = employee;
    res.locals.sessionToken = token;
    next();
  };
}

/** The employee who made the request, for handlers behind `requireEmployee`. */
export function currentEmployee(res: Response): Employee {
  const employee: Employee | undefined = res.locals.employee;
  if (!employee) {
    throw new Error("The route is not behind requireEmployee");
  }
  return employee;
}

/** The token of the request's session, for handlers behind `requireEmployee`. */
export function currentSessionToken(res: Response): string {
  const token: string | undefined = res.locals.sessionToken;
  if (!token) {
    throw new Error("The route is not behind requireEmployee");
  }
  return token;
}
