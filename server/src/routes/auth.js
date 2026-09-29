import { Router } from "express";
import bcrypt from "bcryptjs";
import { clientIp, userAgent } from "../clientIp.js";
import {
  APP_PUBLIC_URL,
  ATTEMPT_WINDOW_MINUTES,
  LOCK_MINUTES,
  MAX_FAILED_ATTEMPTS,
  MAX_IP_ATTEMPTS,
  MAX_SESSIONS,
  RESET_TTL_SECONDS,
  SESSION_IDLE_SECONDS,
} from "../config.js";
import { pool, withTransaction } from "../db.js";
import { HttpError } from "../httpError.js";
import { logger } from "../logger.js";
import { sendPasswordReset } from "../mailer.js";
import { asyncHandler } from "../middleware/asyncHandler.js";
import { requireAuth } from "../middleware/auth.js";
import { normalizeEmail, validateEmail, validatePassword } from "../auth/passwords.js";
import {
  evaluateLockout,
  nextFailureState,
  pickSessionsToRevoke,
  can,
} from "../auth/policy.js";
import { createResetToken, hashSecret, issueAccessToken } from "../auth/tokens.js";

const router = Router();
const DUMMY_PASSWORD_HASH = bcrypt.hashSync("not-the-password", 10);

router.use((_req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
});

function publicUser(row) {
  return { id: row.id, email: row.email, role: row.role };
}

function validationError(errors) {
  return new HttpError(400, "Ошибка валидации", {
    code: "VALIDATION_ERROR",
    errors,
  });
}

async function recordEvent(kind, email, ip) {
  await pool.query(
    "INSERT INTO security_events (kind, email, ip) VALUES ($1, $2, $3)",
    [kind, email, ip],
  );
}

async function countEvents(kind, ip, minutes) {
  const { rows } = await pool.query(
    `SELECT COUNT(*)::int AS count
     FROM security_events
     WHERE kind = $1
       AND ip = $2
       AND created_at > NOW() - ($3::int * INTERVAL '1 minute')`,
    [kind, ip, minutes],
  );
  return rows[0].count;
}

async function openSession(user, req) {
  const ip = clientIp(req);
  const agent = userAgent(req);

  return withTransaction(async (client) => {
    await client.query("SELECT pg_advisory_xact_lock($1)", [user.id]);
    await client.query(
      `UPDATE sessions
       SET revoked_at = NOW()
       WHERE user_id = $1
         AND revoked_at IS NULL
         AND last_seen_at < NOW() - ($2::int * INTERVAL '1 second')`,
      [user.id, SESSION_IDLE_SECONDS],
    );

    const active = await client.query(
      `SELECT id, created_at
       FROM sessions
       WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > NOW()
       ORDER BY created_at ASC`,
      [user.id],
    );
    const revokeIds = pickSessionsToRevoke(
      active.rows.map((row) => ({ id: row.id, createdAt: row.created_at })),
      MAX_SESSIONS,
    );
    if (revokeIds.length) {
      await client.query("UPDATE sessions SET revoked_at = NOW() WHERE id = ANY($1::int[])", [
        revokeIds,
      ]);
      logger.info({ userId: user.id, revokedSessionIds: revokeIds }, "sessions_rotated");
    }

    const issued = issueAccessToken({ userId: user.id, role: user.role });
    await client.query(
      `INSERT INTO sessions (user_id, token_hash, expires_at, ip, user_agent)
       VALUES ($1, $2, $3, $4, $5)`,
      [user.id, issued.tokenHash, issued.expiresAt, ip, agent],
    );
    return { token: issued.token, expiresAt: issued.expiresAt };
  });
}

function mapSession(row, currentSessionId) {
  return {
    id: row.id,
    email: row.email,
    ip: row.ip,
    userAgent: row.user_agent,
    createdAt: row.created_at,
    lastSeenAt: row.last_seen_at,
    expiresAt: row.expires_at,
    current: row.id === currentSessionId,
  };
}

router.post(
  "/register",
  asyncHandler(async (req, res) => {
    const email = normalizeEmail(req.body?.email);
    const password = String(req.body?.password || "");
    const errors = [];
    if (!validateEmail(email)) {
      errors.push({ field: "email", message: "Укажите корректный адрес электронной почты" });
    }
    for (const message of validatePassword(password)) {
      errors.push({ field: "password", message });
    }
    if (errors.length) throw validationError(errors);

    const existing = await pool.query("SELECT id FROM users WHERE email = $1", [email]);
    if (existing.rows[0]) {
      throw new HttpError(409, "Пользователь с такой почтой уже зарегистрирован", {
        code: "EMAIL_TAKEN",
        errors: [{ field: "email", message: "Этот адрес уже используется" }],
      });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const inserted = await pool.query(
      `INSERT INTO users (email, password_hash, role)
       VALUES ($1, $2, 'reader')
       RETURNING id, email, role`,
      [email, passwordHash],
    );
    const user = inserted.rows[0];
    const session = await openSession(user, req);
    req.user = publicUser(user);
    logger.info({ userId: user.id, email, requestId: req.id }, "user_registered");
    return res.status(201).json({
      token: session.token,
      expiresAt: session.expiresAt,
      user: publicUser(user),
    });
  }),
);

router.post(
  "/login",
  asyncHandler(async (req, res) => {
    const email = normalizeEmail(req.body?.email);
    const password = String(req.body?.password || "");
    const ip = clientIp(req);
    const errors = [];
    if (!validateEmail(email)) {
      errors.push({ field: "email", message: "Укажите корректный адрес электронной почты" });
    }
    if (!password) errors.push({ field: "password", message: "Введите пароль" });
    if (errors.length) throw validationError(errors);

    await pool.query("DELETE FROM security_events WHERE created_at < NOW() - INTERVAL '1 day'");

    const ipFailures = await countEvents("login_failure", ip, ATTEMPT_WINDOW_MINUTES);
    const ipDecision = evaluateLockout({
      lockedUntil: null,
      ipFailures,
      now: new Date(),
      maxIpAttempts: MAX_IP_ATTEMPTS,
    });
    if (ipDecision.blocked) {
      logger.warn({ email, ip, requestId: req.id }, "login_ip_rate_limited");
      throw new HttpError(429, "Слишком много попыток входа с этого адреса. Повторите позже.", {
        code: "RATE_LIMITED",
        retryAfter: ipDecision.retryAfterSeconds,
      });
    }

    const { rows } = await pool.query(
      `SELECT id, email, password_hash, role, failed_attempts, locked_until
       FROM users
       WHERE email = $1`,
      [email],
    );
    const user = rows[0];

    if (user) {
      const accountDecision = evaluateLockout({
        lockedUntil: user.locked_until,
        ipFailures: 0,
        now: new Date(),
        maxIpAttempts: MAX_IP_ATTEMPTS,
      });
      if (accountDecision.blocked) {
        logger.warn({ userId: user.id, email, ip, requestId: req.id }, "login_account_locked");
        throw new HttpError(
          429,
          "Учётная запись временно заблокирована из-за повторных неудачных попыток входа.",
          { code: "ACCOUNT_LOCKED", retryAfter: accountDecision.retryAfterSeconds },
        );
      }
    }

    const passwordOk = await bcrypt.compare(password, user?.password_hash || DUMMY_PASSWORD_HASH);
    if (!user || !passwordOk) {
      await recordEvent("login_failure", email, ip);
      if (user) {
        const next = nextFailureState({
          failedAttempts: user.failed_attempts,
          maxAttempts: MAX_FAILED_ATTEMPTS,
          lockMinutes: LOCK_MINUTES,
          now: new Date(),
        });
        await pool.query(
          "UPDATE users SET failed_attempts = $1, locked_until = $2 WHERE id = $3",
          [next.failedAttempts, next.lockedUntil, user.id],
        );
        logger.warn(
          {
            userId: user.id,
            email,
            ip,
            failedAttempts: next.failedAttempts,
            locked: next.justLocked,
            requestId: req.id,
          },
          "login_failure",
        );
        if (next.justLocked) {
          throw new HttpError(
            429,
            "Учётная запись временно заблокирована из-за повторных неудачных попыток входа.",
            { code: "ACCOUNT_LOCKED", retryAfter: LOCK_MINUTES * 60 },
          );
        }
      } else {
        logger.warn({ email, ip, requestId: req.id }, "login_failure");
      }
      throw new HttpError(401, "Неверная почта или пароль", { code: "INVALID_CREDENTIALS" });
    }

    await pool.query("UPDATE users SET failed_attempts = 0, locked_until = NULL WHERE id = $1", [
      user.id,
    ]);
    await recordEvent("login_success", email, ip);
    const session = await openSession(user, req);
    req.user = publicUser(user);
    logger.info({ userId: user.id, email, ip, requestId: req.id }, "login_success");
    return res.status(200).json({
      token: session.token,
      expiresAt: session.expiresAt,
      user: publicUser(user),
    });
  }),
);

router.post(
  "/logout",
  requireAuth,
  asyncHandler(async (req, res) => {
    await pool.query(
      "UPDATE sessions SET revoked_at = NOW() WHERE id = $1 AND revoked_at IS NULL",
      [req.sessionId],
    );
    logger.info({ userId: req.user.id, sessionId: req.sessionId, requestId: req.id }, "logout");
    return res.status(204).end();
  }),
);

router.get("/me", requireAuth, (req, res) => {
  res.status(200).json({ user: req.user });
});

router.post(
  "/forgot",
  asyncHandler(async (req, res) => {
    const email = normalizeEmail(req.body?.email);
    const ip = clientIp(req);
    const recent = await countEvents("password_reset_request", ip, ATTEMPT_WINDOW_MINUTES);
    if (recent >= 5) {
      throw new HttpError(429, "Слишком много запросов на восстановление. Повторите позже.", {
        code: "RATE_LIMITED",
        retryAfter: LOCK_MINUTES * 60,
      });
    }

    await recordEvent("password_reset_request", email || null, ip);

    const generic = {
      message:
        "Если учётная запись с такой почтой существует, на неё отправлена ссылка для восстановления доступа.",
    };

    if (!validateEmail(email)) {
      return res.status(202).json(generic);
    }

    const { rows } = await pool.query("SELECT id, email FROM users WHERE email = $1", [email]);
    if (!rows[0]) {
      logger.info({ email, ip, requestId: req.id }, "password_reset_unknown_email");
      return res.status(202).json(generic);
    }

    const token = createResetToken();
    const expiresAt = new Date(Date.now() + RESET_TTL_SECONDS * 1000);
    await pool.query("DELETE FROM password_resets WHERE user_id = $1", [rows[0].id]);
    await pool.query(
      "INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES ($1, $2, $3)",
      [rows[0].id, hashSecret(token), expiresAt],
    );

    const resetUrl = `${APP_PUBLIC_URL.replace(/\/$/, "")}/?reset=${encodeURIComponent(token)}`;
    const sent = await sendPasswordReset({ to: rows[0].email, resetUrl });
    logger.info({ userId: rows[0].id, email, requestId: req.id }, "password_reset_requested");
    return res.status(202).json({
      ...generic,
      ...(sent.preview ? { preview: sent.preview } : {}),
    });
  }),
);

router.post(
  "/reset",
  asyncHandler(async (req, res) => {
    const token = String(req.body?.token || "").trim();
    const password = String(req.body?.password || "");
    const errors = [];
    if (!token) errors.push({ field: "token", message: "Токен восстановления обязателен" });
    for (const message of validatePassword(password)) {
      errors.push({ field: "password", message });
    }
    if (errors.length) throw validationError(errors);

    const { rows } = await pool.query(
      `SELECT id, user_id, expires_at, used_at
       FROM password_resets
       WHERE token_hash = $1`,
      [hashSecret(token)],
    );
    const reset = rows[0];
    if (!reset || reset.used_at || new Date(reset.expires_at).getTime() <= Date.now()) {
      throw new HttpError(400, "Ссылка для восстановления недействительна или истекла", {
        code: "INVALID_RESET_TOKEN",
      });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    await withTransaction(async (client) => {
      const updated = await client.query(
        `UPDATE password_resets
         SET used_at = NOW()
         WHERE id = $1 AND used_at IS NULL AND expires_at > NOW()
         RETURNING id`,
        [reset.id],
      );
      if (!updated.rows[0]) {
        throw new HttpError(400, "Ссылка для восстановления недействительна или истекла", {
          code: "INVALID_RESET_TOKEN",
        });
      }
      await client.query(
        `UPDATE users
         SET password_hash = $1, failed_attempts = 0, locked_until = NULL
         WHERE id = $2`,
        [passwordHash, reset.user_id],
      );
      await client.query(
        "UPDATE sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL",
        [reset.user_id],
      );
    });

    logger.info({ userId: reset.user_id, requestId: req.id }, "password_reset_completed");
    return res.status(200).json({ message: "Пароль обновлён. Войдите с новым паролем." });
  }),
);

router.get(
  "/sessions",
  requireAuth,
  asyncHandler(async (req, res) => {
    const listAll = req.query.all === "1";
    if (listAll && !can(req.user.role, "users:manage")) {
      throw new HttpError(403, "Недостаточно прав для этого действия", { code: "FORBIDDEN" });
    }

    await pool.query(
      `UPDATE sessions
       SET revoked_at = NOW()
       WHERE revoked_at IS NULL
         AND last_seen_at < NOW() - ($1::int * INTERVAL '1 second')`,
      [SESSION_IDLE_SECONDS],
    );

    const params = [];
    let where = "s.revoked_at IS NULL AND s.expires_at > NOW()";
    if (!listAll) {
      params.push(req.user.id);
      where += ` AND s.user_id = $${params.length}`;
    }

    const { rows } = await pool.query(
      `SELECT s.id, s.ip, s.user_agent, s.created_at, s.last_seen_at, s.expires_at, u.email
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE ${where}
       ORDER BY s.created_at DESC`,
      params,
    );

    return res.status(200).json({
      items: rows.map((row) => mapSession(row, req.sessionId)),
      limit: MAX_SESSIONS,
      total: rows.length,
    });
  }),
);

router.delete(
  "/sessions/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      throw validationError([
        { field: "id", message: "id должен быть положительным целым числом" },
      ]);
    }

    const { rows } = await pool.query("SELECT id, user_id FROM sessions WHERE id = $1", [id]);
    if (!rows[0]) {
      throw new HttpError(404, "Сессия не найдена", { code: "NOT_FOUND" });
    }
    if (rows[0].user_id !== req.user.id && !can(req.user.role, "users:manage")) {
      throw new HttpError(403, "Недостаточно прав для этого действия", { code: "FORBIDDEN" });
    }

    await pool.query(
      "UPDATE sessions SET revoked_at = NOW() WHERE id = $1 AND revoked_at IS NULL",
      [id],
    );
    logger.info(
      { actorId: req.user.id, sessionId: id, requestId: req.id },
      "session_revoked",
    );
    return res.status(204).end();
  }),
);

export default router;
