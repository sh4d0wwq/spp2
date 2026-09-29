import { SESSION_IDLE_SECONDS } from "../config.js";
import { pool } from "../db.js";
import { HttpError } from "../httpError.js";
import { can } from "../auth/policy.js";
import { hashSecret, TokenError, verifyAccessToken } from "../auth/tokens.js";

export async function requireAuth(req, _res, next) {
  try {
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice("Bearer ".length).trim() : "";
    if (!token) {
      throw new HttpError(401, "Требуется аутентификация", { code: "UNAUTHORIZED" });
    }

    let payload;
    try {
      payload = verifyAccessToken(token);
    } catch (error) {
      if (error instanceof TokenError) {
        throw new HttpError(401, "Ключ доступа недействителен или истёк", {
          code: "INVALID_TOKEN",
        });
      }
      throw error;
    }

    const { rows } = await pool.query(
      `SELECT s.id, s.user_id, s.expires_at, s.last_seen_at, s.revoked_at, u.email, u.role
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = $1`,
      [hashSecret(token)],
    );
    const session = rows[0];
    if (!session || session.revoked_at || Number(session.user_id) !== Number(payload.sub)) {
      throw new HttpError(401, "Сессия завершена", { code: "SESSION_EXPIRED" });
    }
    if (new Date(session.expires_at).getTime() <= Date.now()) {
      throw new HttpError(401, "Срок действия ключа доступа истёк", { code: "SESSION_EXPIRED" });
    }

    const idleMs = SESSION_IDLE_SECONDS * 1000;
    if (Date.now() - new Date(session.last_seen_at).getTime() > idleMs) {
      await pool.query("UPDATE sessions SET revoked_at = NOW() WHERE id = $1", [session.id]);
      throw new HttpError(401, "Сессия завершена из-за неактивности", { code: "SESSION_IDLE" });
    }

    await pool.query(
      `UPDATE sessions
       SET last_seen_at = NOW()
       WHERE id = $1 AND last_seen_at < NOW() - INTERVAL '60 seconds'`,
      [session.id],
    );

    req.user = { id: session.user_id, email: session.email, role: session.role };
    req.sessionId = session.id;
    return next();
  } catch (error) {
    return next(error);
  }
}

export function requirePermission(permission) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new HttpError(401, "Требуется аутентификация", { code: "UNAUTHORIZED" }));
    }
    if (!can(req.user.role, permission)) {
      return next(
        new HttpError(403, "Недостаточно прав для этого действия", { code: "FORBIDDEN" }),
      );
    }
    return next();
  };
}
