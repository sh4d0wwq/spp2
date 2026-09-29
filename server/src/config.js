import path from "node:path";

export const PORT = Number(process.env.PORT) || 3000;

export const DATABASE_URL =
  process.env.DATABASE_URL ||
  "postgres://bookshelf:bookshelf@localhost:5432/bookshelf";

export const UPLOAD_DIR =
  process.env.UPLOAD_DIR || path.resolve(process.cwd(), "uploads");

export const MAX_FILE_SIZE = 5 * 1024 * 1024;

export const ALLOWED_MIME = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

export const MIME_TO_EXT = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/gif": ".gif",
};

export const GENRES = [
  "роман",
  "фантастика",
  "детектив",
  "научная литература",
  "биография",
  "поэзия",
  "другое",
];

export const TOKEN_SECRET = process.env.TOKEN_SECRET || "lab3-dev-secret-change-me";
export const TOKEN_TTL_SECONDS = Number(process.env.TOKEN_TTL_SECONDS) || 30 * 60;
export const RESET_TTL_SECONDS = Number(process.env.RESET_TTL_SECONDS) || 30 * 60;
export const SESSION_IDLE_SECONDS = Number(process.env.SESSION_IDLE_SECONDS) || 20 * 60;
export const MAX_SESSIONS = Number(process.env.MAX_SESSIONS) || 3;
export const MAX_FAILED_ATTEMPTS = Number(process.env.MAX_FAILED_ATTEMPTS) || 5;
export const MAX_IP_ATTEMPTS = Number(process.env.MAX_IP_ATTEMPTS) || 20;
export const ATTEMPT_WINDOW_MINUTES = Number(process.env.ATTEMPT_WINDOW_MINUTES) || 15;
export const LOCK_MINUTES = Number(process.env.LOCK_MINUTES) || 15;
export const APP_PUBLIC_URL = process.env.APP_PUBLIC_URL || "http://localhost:5173";

export const SMTP_HOST = process.env.SMTP_HOST || "";
export const SMTP_PORT = Number(process.env.SMTP_PORT) || 587;
export const SMTP_USER = process.env.SMTP_USER || "";
export const SMTP_PASS = process.env.SMTP_PASS || "";
export const SMTP_FROM = process.env.SMTP_FROM || "bookshelf@localhost";
