import assert from "node:assert/strict";
import test from "node:test";
import { normalizeEmail, validateEmail, validatePassword } from "../src/auth/passwords.js";

test("почта приводится к нижнему регистру", () => {
  assert.equal(normalizeEmail("  Reader@Bookshelf.Local "), "reader@bookshelf.local");
  assert.equal(validateEmail("reader@bookshelf.local"), true);
  assert.equal(validateEmail("not-an-email"), false);
});

test("пароль требует длину, букву и цифру", () => {
  assert.deepEqual(validatePassword("Reader123!"), []);
  assert.ok(validatePassword("short1").length > 0);
  assert.ok(validatePassword("longpassword").some((item) => item.includes("цифр")));
  assert.ok(validatePassword("12345678").some((item) => item.includes("букв")));
});
