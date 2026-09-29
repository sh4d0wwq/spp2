import { HttpError, describeError } from "../httpError.js";
import { logger } from "../logger.js";

export function notFoundHandler(_req, _res, next) {
  next(new HttpError(404, "Маршрут не найден", { code: "NOT_FOUND" }));
}

export function errorHandler(error, req, res, _next) {
  const described = describeError(error);

  if (described.unexpected) {
    logger.error(
      {
        requestId: req.id,
        err: {
          message: error.message,
          code: error.code,
          stack: error.stack,
        },
      },
      "request_failed",
    );
  }

  if (res.headersSent) return;

  if (described.status === 401) {
    res.setHeader("WWW-Authenticate", "Bearer");
  }
  if (described.retryAfter) {
    res.setHeader("Retry-After", String(described.retryAfter));
  }

  const body = {
    message: described.message,
    code: described.code,
    requestId: req.id || null,
  };
  if (described.errors?.length) body.errors = described.errors;
  res.status(described.status).json(body);
}
