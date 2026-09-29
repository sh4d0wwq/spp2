import assert from "node:assert/strict";
import test from "node:test";
import { describeError, HttpError } from "../src/httpError.js";

test("ошибки приложения сохраняют семантику HTTP", () => {
  const unauthorized = describeError(new HttpError(401, "Требуется аутентификация", { code: "UNAUTHORIZED" }));
  assert.equal(unauthorized.status, 401);
  assert.equal(unauthorized.code, "UNAUTHORIZED");
  assert.equal(unauthorized.unexpected, false);

  const forbidden = describeError(new HttpError(403, "Недостаточно прав", { code: "FORBIDDEN" }));
  assert.equal(forbidden.status, 403);

  const missing = describeError(new HttpError(404, "Не найдено", { code: "NOT_FOUND" }));
  assert.equal(missing.status, 404);

  const conflict = describeError(new HttpError(409, "Занято", { code: "EMAIL_TAKEN" }));
  assert.equal(conflict.code, "EMAIL_TAKEN");

  const limited = describeError(
    new HttpError(429, "Слишком много попыток", { code: "ACCOUNT_LOCKED", retryAfter: 90 }),
  );
  assert.equal(limited.status, 429);
  assert.equal(limited.retryAfter, 90);
});

test("технические сбои не раскрывают внутренние детали", () => {
  const syntax = new SyntaxError("Unexpected token");
  syntax.status = 400;
  syntax.body = {};
  const invalidJson = describeError(syntax);
  assert.equal(invalidJson.status, 400);
  assert.equal(invalidJson.code, "INVALID_JSON");

  const tooLarge = describeError({ type: "entity.too.large", status: 413, message: "too large" });
  assert.equal(tooLarge.status, 413);
  assert.equal(tooLarge.code, "PAYLOAD_TOO_LARGE");

  const duplicate = describeError({ code: "23505", message: "duplicate key value" });
  assert.equal(duplicate.status, 409);
  assert.equal(duplicate.message, "Такая запись уже существует");

  const unavailable = describeError({ code: "ECONNREFUSED", message: "connect ECONNREFUSED 127.0.0.1:5432" });
  assert.equal(unavailable.status, 503);
  assert.equal(unavailable.message, "Сервис временно недоступен");

  const internal = describeError(new Error("secret sql"));
  assert.equal(internal.status, 500);
  assert.equal(internal.message, "Внутренняя ошибка сервера");
  assert.equal(internal.unexpected, true);
});
