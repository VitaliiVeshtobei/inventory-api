import type { CookieOptions, Request, Response } from "express";
import { SESSION_LIFETIME_MS } from "./sessions.js";

const COOKIE_NAME = "session";

// Shared, so that the cookie is cleared with the attributes it was set with.
function cookieAttributes(secure: boolean): CookieOptions {
  return { httpOnly: true, secure, sameSite: "lax" };
}

export function setSessionCookie(
  res: Response,
  token: string,
  secure: boolean,
): void {
  res.cookie(COOKIE_NAME, token, {
    ...cookieAttributes(secure),
    maxAge: SESSION_LIFETIME_MS,
  });
}

export function clearSessionCookie(res: Response, secure: boolean): void {
  res.clearCookie(COOKIE_NAME, cookieAttributes(secure));
}

export function readSessionCookie(req: Request): string | undefined {
  const prefix = `${COOKIE_NAME}=`;
  return req.headers.cookie
    ?.split(";")
    .map((pair) => pair.trim())
    .find((pair) => pair.startsWith(prefix))
    ?.slice(prefix.length);
}
