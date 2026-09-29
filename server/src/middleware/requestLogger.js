import crypto from "node:crypto";
import { logger } from "../logger.js";
import { clientIp } from "../clientIp.js";

export function requestLogger(req, res, next) {
  const requestId = readRequestId(req) || crypto.randomUUID();
  const path = String(req.originalUrl || req.url || "").split("?")[0];
  req.id = requestId;
  res.setHeader("X-Request-Id", requestId);

  const started = process.hrtime.bigint();
  res.on("finish", () => {
    const durationMs = Number(process.hrtime.bigint() - started) / 1e6;
    const payload = {
      requestId,
      method: req.method,
      path,
      status: res.statusCode,
      durationMs: Math.round(durationMs * 10) / 10,
      userId: req.user?.id ?? null,
      ip: clientIp(req),
    };
    if (res.statusCode >= 500) logger.error(payload, "http_request");
    else if (res.statusCode >= 400) logger.warn(payload, "http_request");
    else logger.info(payload, "http_request");
  });

  next();
}

function readRequestId(req) {
  const value = req.headers["x-request-id"];
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  if (!/^[A-Za-z0-9-]{8,64}$/.test(trimmed)) return "";
  return trimmed;
}
