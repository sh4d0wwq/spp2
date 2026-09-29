import crypto from "node:crypto";
import { TOKEN_SECRET, TOKEN_TTL_SECONDS } from "../config.js";

export class TokenError extends Error {
  constructor(message) {
    super(message);
    this.name = "TokenError";
  }
}

export function hashSecret(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

export function createResetToken() {
  return crypto.randomBytes(32).toString("base64url");
}

export function issueAccessToken({ userId, role, ttlSeconds = TOKEN_TTL_SECONDS }) {
  const issuedAt = Math.floor(Date.now() / 1000);
  const exp = issuedAt + ttlSeconds;
  const encoded = Buffer.from(
    JSON.stringify({
      sub: userId,
      role,
      typ: "access",
      iat: issuedAt,
      exp,
      jti: crypto.randomBytes(16).toString("hex"),
    }),
  ).toString("base64url");
  const signature = crypto.createHmac("sha256", TOKEN_SECRET).update(encoded).digest("base64url");
  const token = `${encoded}.${signature}`;
  return {
    token,
    tokenHash: hashSecret(token),
    expiresAt: new Date(exp * 1000),
  };
}

export function verifyAccessToken(token) {
  if (typeof token !== "string" || token.length < 20 || token.length > 4096) {
    throw new TokenError("malformed");
  }

  const dot = token.indexOf(".");
  if (dot <= 0 || token.indexOf(".", dot + 1) !== -1) {
    throw new TokenError("malformed");
  }

  const encoded = token.slice(0, dot);
  const signature = token.slice(dot + 1);
  const expected = crypto.createHmac("sha256", TOKEN_SECRET).update(encoded).digest("base64url");
  if (!signaturesMatch(signature, expected)) {
    throw new TokenError("bad-signature");
  }

  let payload;
  try {
    payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
  } catch {
    throw new TokenError("malformed");
  }

  if (!payload || payload.typ !== "access" || !Number.isFinite(payload.exp) || !payload.sub) {
    throw new TokenError("malformed");
  }
  if (payload.exp * 1000 <= Date.now()) {
    throw new TokenError("expired");
  }
  return payload;
}

function signaturesMatch(actual, expected) {
  const actualBuffer = Buffer.from(actual);
  const expectedBuffer = Buffer.from(expected);
  if (actualBuffer.length !== expectedBuffer.length) return false;
  return crypto.timingSafeEqual(actualBuffer, expectedBuffer);
}
