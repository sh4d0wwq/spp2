import assert from "node:assert/strict";
import test from "node:test";
import { hashSecret, issueAccessToken, TokenError, verifyAccessToken } from "../src/auth/tokens.js";

test("временный ключ подписывается и проверяется", () => {
  const issued = issueAccessToken({ userId: 7, role: "librarian", ttlSeconds: 60 });
  const payload = verifyAccessToken(issued.token);
  assert.equal(payload.sub, 7);
  assert.equal(payload.role, "librarian");
  assert.equal(payload.typ, "access");
  assert.equal(issued.tokenHash, hashSecret(issued.token));
  assert.equal(issued.tokenHash.length, 64);
  assert.ok(issued.expiresAt.getTime() > Date.now());
});

test("подмена подписи и истёкший ключ отклоняются", () => {
  const issued = issueAccessToken({ userId: 1, role: "reader", ttlSeconds: 60 });
  const tampered = `${issued.token.slice(0, -1)}${issued.token.endsWith("a") ? "b" : "a"}`;
  assert.throws(() => verifyAccessToken(tampered), TokenError);
  assert.throws(
    () => verifyAccessToken(issueAccessToken({ userId: 1, role: "reader", ttlSeconds: -10 }).token),
    TokenError,
  );
  assert.throws(() => verifyAccessToken("not-a-key"), TokenError);
});
