import express from "express";
import cors from "cors";
import { GENRES, PORT, UPLOAD_DIR } from "./config.js";
import { initDb, waitForDb } from "./db.js";
import { logger } from "./logger.js";
import { requireAuth, requirePermission } from "./middleware/auth.js";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.js";
import { requestLogger } from "./middleware/requestLogger.js";
import authRouter from "./routes/auth.js";
import booksRouter from "./routes/books.js";
import usersRouter from "./routes/users.js";

const app = express();
app.set("trust proxy", 1);
app.disable("x-powered-by");

app.use(requestLogger);
app.use(cors());
app.use(express.json({ limit: "1mb" }));
app.use("/uploads", express.static(UPLOAD_DIR));

app.get("/api/health", (_req, res) => {
  res.status(200).json({ status: "ok" });
});

app.get("/api/genres", requireAuth, requirePermission("books:read"), (_req, res) => {
  res.status(200).json({ items: GENRES });
});

app.use("/api/auth", authRouter);
app.use("/api/users", usersRouter);
app.use("/api/books", booksRouter);
app.use("/api", notFoundHandler);
app.use(notFoundHandler);
app.use(errorHandler);

async function start() {
  await waitForDb();
  await initDb();
  app.listen(PORT, "0.0.0.0", () => {
    logger.info({ port: PORT }, "api_listening");
  });
}

start().catch((error) => {
  logger.fatal({ err: { message: error.message, stack: error.stack } }, "failed_to_start");
  process.exit(1);
});
