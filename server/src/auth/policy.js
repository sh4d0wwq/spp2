export const ROLES = ["reader", "librarian", "admin"];

const ROLE_PERMISSIONS = {
  reader: ["books:read"],
  librarian: ["books:read", "books:write"],
  admin: ["books:read", "books:write", "books:delete", "users:manage"],
};

export function isRole(value) {
  return ROLES.includes(value);
}

export function can(role, permission) {
  return (ROLE_PERMISSIONS[role] || []).includes(permission);
}

export function evaluateLockout({
  lockedUntil,
  ipFailures = 0,
  now,
  maxIpAttempts,
}) {
  const moment = now instanceof Date ? now : new Date(now);

  if (lockedUntil) {
    const until = new Date(lockedUntil);
    if (until > moment) {
      return {
        blocked: true,
        reason: "account_locked",
        retryAfterSeconds: Math.max(1, Math.ceil((until.getTime() - moment.getTime()) / 1000)),
      };
    }
  }

  if (ipFailures >= maxIpAttempts) {
    return {
      blocked: true,
      reason: "ip_rate_limited",
      retryAfterSeconds: 60,
    };
  }

  return { blocked: false, reason: null, retryAfterSeconds: 0 };
}

export function nextFailureState({ failedAttempts, maxAttempts, lockMinutes, now }) {
  const attempts = failedAttempts + 1;
  if (attempts >= maxAttempts) {
    return {
      failedAttempts: attempts,
      lockedUntil: new Date(now.getTime() + lockMinutes * 60 * 1000),
      justLocked: true,
    };
  }
  return { failedAttempts: attempts, lockedUntil: null, justLocked: false };
}

export function pickSessionsToRevoke(sessions, maxSessions) {
  if (!Number.isInteger(maxSessions) || maxSessions < 1) {
    throw new Error("maxSessions должен быть положительным целым числом");
  }
  if (sessions.length < maxSessions) return [];

  const overflow = sessions.length - maxSessions + 1;
  return [...sessions]
    .sort((left, right) => {
      const byTime = new Date(left.createdAt) - new Date(right.createdAt);
      if (byTime !== 0) return byTime;
      return left.id - right.id;
    })
    .slice(0, overflow)
    .map((session) => session.id);
}
