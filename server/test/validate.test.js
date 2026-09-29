import assert from "node:assert/strict";
import test from "node:test";
import { HttpError } from "../src/httpError.js";
import { validateBookPayload, validateIdParam } from "../src/middleware/validate.js";

test("пустая карточка книги не проходит валидацию", () => {
  const { errors } = validateBookPayload({}, { required: true });
  const fields = errors.map((item) => item.field);
  assert.ok(fields.includes("title"));
  assert.ok(fields.includes("author"));
  assert.ok(fields.includes("year"));
  assert.ok(fields.includes("genre"));
});

test("корректная карточка книги принимается", () => {
  const { errors, data } = validateBookPayload(
    {
      title: "1984",
      author: "Джордж Оруэлл",
      year: "1949",
      genre: "фантастика",
      isbn: "978-0-452-28423-4",
      description: "Антиутопия",
    },
    { required: true },
  );
  assert.equal(errors.length, 0);
  assert.equal(data.year, 1949);
  assert.equal(data.genre, "фантастика");
});

test("некорректный id книги возвращает 400", () => {
  const req = { params: { id: "0" } };
  let forwarded;
  validateIdParam(req, {}, (error) => {
    forwarded = error;
  });
  assert.ok(forwarded instanceof HttpError);
  assert.equal(forwarded.status, 400);
  assert.equal(forwarded.code, "VALIDATION_ERROR");
});
