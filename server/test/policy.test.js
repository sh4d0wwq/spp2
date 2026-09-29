import assert from "node:assert/strict";
import test from "node:test";
import {
  can,
  evaluateLockout,
  nextFailureState,
  pickSessionsToRevoke,
} from "../src/auth/policy.js";

test("роли различают чтение, изменение и администрирование", () => {
  assert.equal(can("reader", "books:read"), true);
  assert.equal(can("reader", "books:write"), false);
  assert.equal(can("reader", "books:delete"), false);
  assert.equal(can("reader", "users:manage"), false);

  assert.equal(can("librarian", "books:read"), true);
  assert.equal(can("librarian", "books:write"), true);
  assert.equal(can("librarian", "books:delete"), false);

  assert.equal(can("admin", "books:delete"), true);
  assert.equal(can("admin", "users:manage"), true);
  assert.equal(can("guest", "books:read"), false);
});

test("блокировка срабатывает по сроку и по числу попыток с адреса", () => {
  const now = new Date("2026-09-28T12:00:00.000Z");
  const open = evaluateLockout({
    lockedUntil: null,
    ipFailures: 2,
    now,
    maxIpAttempts: 20,
  });
  assert.equal(open.blocked, false);

  const locked = evaluateLockout({
    lockedUntil: "2026-09-28T12:10:00.000Z",
    ipFailures: 0,
    now,
    maxIpAttempts: 20,
  });
  assert.equal(locked.blocked, true);
  assert.equal(locked.reason, "account_locked");
  assert.equal(locked.retryAfterSeconds, 600);

  const expired = evaluateLockout({
    lockedUntil: "2026-09-28T11:00:00.000Z",
    ipFailures: 0,
    now,
    maxIpAttempts: 20,
  });
  assert.equal(expired.blocked, false);

  const ipLimited = evaluateLockout({
    lockedUntil: null,
    ipFailures: 20,
    now,
    maxIpAttempts: 20,
  });
  assert.equal(ipLimited.reason, "ip_rate_limited");
});

test("пятая неудачная попытка включает временную блокировку", () => {
  const now = new Date("2026-09-28T12:00:00.000Z");
  const early = nextFailureState({
    failedAttempts: 2,
    maxAttempts: 5,
    lockMinutes: 15,
    now,
  });
  assert.equal(early.justLocked, false);
  assert.equal(early.failedAttempts, 3);
  assert.equal(early.lockedUntil, null);

  const last = nextFailureState({
    failedAttempts: 4,
    maxAttempts: 5,
    lockMinutes: 15,
    now,
  });
  assert.equal(last.justLocked, true);
  assert.equal(last.failedAttempts, 5);
  assert.equal(last.lockedUntil.toISOString(), "2026-09-28T12:15:00.000Z");
});

test("лишние сессии отзываются начиная с самых старых", () => {
  const sessions = [
    { id: 3, createdAt: "2026-09-28T12:02:00.000Z" },
    { id: 1, createdAt: "2026-09-28T12:00:00.000Z" },
    { id: 2, createdAt: "2026-09-28T12:01:00.000Z" },
  ];
  assert.deepEqual(pickSessionsToRevoke(sessions, 3), [1]);
  assert.deepEqual(pickSessionsToRevoke(sessions.slice(0, 2), 3), []);
  assert.deepEqual(pickSessionsToRevoke(sessions, 1), [1, 2, 3]);
});
