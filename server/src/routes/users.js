import { Router } from "express";
import { pool } from "../db.js";
import { HttpError } from "../httpError.js";
import { logger } from "../logger.js";
import { asyncHandler } from "../middleware/asyncHandler.js";
import { requireAuth, requirePermission } from "../middleware/auth.js";
import { isRole } from "../auth/policy.js";

const router = Router();

router.use(requireAuth, requirePermission("users:manage"));

function readUserId(value) {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) {
    throw new HttpError(400, "Некорректный идентификатор", {
      code: "VALIDATION_ERROR",
      errors: [{ field: "id", message: "id должен быть положительным целым числом" }],
    });
  }
  return id;
}

function mapUser(row) {
  return {
    id: row.id,
    email: row.email,
    role: row.role,
    failedAttempts: row.failed_attempts,
    lockedUntil: row.locked_until,
    createdAt: row.created_at,
  };
}

router.get(
  "/",
  asyncHandler(async (_req, res) => {
    const { rows } = await pool.query(
      `SELECT id, email, role, failed_attempts, locked_until, created_at
       FROM users
       ORDER BY id`,
    );
    res.status(200).json({ items: rows.map(mapUser) });
  }),
);

router.patch(
  "/:id/role",
  asyncHandler(async (req, res) => {
    const id = readUserId(req.params.id);
    const role = String(req.body?.role || "");
    if (!isRole(role)) {
      throw new HttpError(400, "Ошибка валидации", {
        code: "VALIDATION_ERROR",
        errors: [{ field: "role", message: "Роль должна быть reader, librarian или admin" }],
      });
    }
    if (id === req.user.id) {
      throw new HttpError(409, "Нельзя изменить собственную роль", { code: "ROLE_CONFLICT" });
    }

    const { rows } = await pool.query(
      `UPDATE users
       SET role = $1
       WHERE id = $2
       RETURNING id, email, role, failed_attempts, locked_until, created_at`,
      [role, id],
    );
    if (!rows[0]) {
      throw new HttpError(404, "Пользователь не найден", { code: "NOT_FOUND" });
    }

    logger.info({ actorId: req.user.id, userId: id, role, requestId: req.id }, "user_role_changed");
    res.status(200).json(mapUser(rows[0]));
  }),
);

router.post(
  "/:id/unlock",
  asyncHandler(async (req, res) => {
    const id = readUserId(req.params.id);
    const { rows } = await pool.query(
      `UPDATE users
       SET failed_attempts = 0, locked_until = NULL
       WHERE id = $1
       RETURNING id, email, role, failed_attempts, locked_until, created_at`,
      [id],
    );
    if (!rows[0]) {
      throw new HttpError(404, "Пользователь не найден", { code: "NOT_FOUND" });
    }

    logger.info({ actorId: req.user.id, userId: id, requestId: req.id }, "user_unlocked");
    res.status(200).json(mapUser(rows[0]));
  }),
);

export default router;
