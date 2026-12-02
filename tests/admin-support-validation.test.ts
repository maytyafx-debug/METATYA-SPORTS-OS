import test from "node:test";
import assert from "node:assert/strict";
import { dateOnlyOrNull, isOneOf, optionalText, positiveInteger, requiredText, UUID_PATTERN } from "../lib/admin-support/validation.ts";

test("required text is trimmed and bounded", () => {
  assert.equal(requiredText("  ایلام  ", 2, 10), "ایلام");
  assert.equal(requiredText("x", 2, 10), undefined);
  assert.equal(requiredText("too long", 2, 4), undefined);
});

test("optional text distinguishes blank from malformed input", () => {
  assert.equal(optionalText("  ", 10), null);
  assert.equal(optionalText("reference", 10), "reference");
  assert.equal(optionalText("too long", 3), undefined);
  assert.equal(optionalText(12, 10), undefined);
});

test("date-only validation rejects impossible calendar dates", () => {
  assert.equal(dateOnlyOrNull("2024-02-29"), "2024-02-29");
  assert.equal(dateOnlyOrNull("2025-02-29"), undefined);
  assert.equal(dateOnlyOrNull("2026-13-01"), undefined);
  assert.equal(dateOnlyOrNull(null), null);
});

test("inventory quantities must be positive safe integers", () => {
  assert.equal(positiveInteger("3"), 3);
  assert.equal(positiveInteger(1), 1);
  assert.equal(positiveInteger("1.5"), undefined);
  assert.equal(positiveInteger(0), undefined);
  assert.equal(positiveInteger(Number.MAX_SAFE_INTEGER + 1), undefined);
});

test("enum and UUID helpers reject unknown values", () => {
  assert.equal(isOneOf("incoming", ["incoming", "outgoing"] as const), true);
  assert.equal(isOneOf("other", ["incoming", "outgoing"] as const), false);
  assert.equal(UUID_PATTERN.test("10000000-0000-4000-8000-000000000001"), true);
  assert.equal(UUID_PATTERN.test("not-a-uuid"), false);
});
