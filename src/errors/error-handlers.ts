import type { ErrorRequestHandler, RequestHandler, Response } from "express";

export function sendError(
  res: Response,
  status: number,
  code: string,
  message: string,
): void {
  res.status(status).json({ error: { code, message } });
}

export const notFoundHandler: RequestHandler = (_req, res) => {
  sendError(res, 404, "NOT_FOUND", "Route not found");
};

/** Whether the body parser rejected the request, as for malformed JSON. */
function isBodyError(error: unknown): boolean {
  return (
    error instanceof Error &&
    // The body parser marks its errors with both a type and a status.
    "type" in error &&
    "status" in error &&
    typeof error.status === "number" &&
    error.status >= 400 &&
    error.status < 500
  );
}

/** Whether the router could not decode a path parameter, such as `%ZZ`. */
function isPathError(error: unknown): boolean {
  return error instanceof URIError && "status" in error && error.status === 400;
}

// Express recognizes error handlers by their four parameters.
export const errorHandler: ErrorRequestHandler = (error, req, res, next) => {
  if (isPathError(error) && !res.headersSent) {
    notFoundHandler(req, res, next);
    return;
  }
  if (isBodyError(error) && !res.headersSent) {
    sendError(res, 400, "INVALID_REQUEST", "The body could not be read");
    return;
  }
  console.error("Unhandled request error:", error);
  if (res.headersSent) {
    next(error);
    return;
  }
  sendError(res, 500, "INTERNAL_ERROR", "Internal server error");
};
