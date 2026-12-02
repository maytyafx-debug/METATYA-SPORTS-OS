import assert from "node:assert/strict";
import test from "node:test";
import {
  isActiveTariffConfigured,
  isAmountCurrencyPairValid,
  isValidDateOnly,
  parseOptionalAmount,
  parseOptionalCurrency,
} from "../lib/dues/validation.ts";

test("tariff fields have no invented defaults and may remain a blank draft", () => {
  const amount = parseOptionalAmount("");
  const currency = parseOptionalCurrency("");
  assert.equal(amount, null);
  assert.equal(currency, null);
  assert.equal(isAmountCurrencyPairValid(amount, currency), true);
  assert.equal(isActiveTariffConfigured(amount, currency), false);
});

test("synthetic validation accepts a positive amount only when paired with a configured currency label", () => {
  const amount = parseOptionalAmount("42.125");
  const currency = parseOptionalCurrency("TEST");
  assert.equal(amount, 42.125);
  assert.equal(currency, "TEST");
  assert.equal(isAmountCurrencyPairValid(amount, currency), true);
  assert.equal(isActiveTariffConfigured(amount, currency), true);
});

test("amount validation rejects zero, negative, malformed, excessive precision and overflow values", () => {
  for (const value of ["0", "-1", "1,000", "NaN", "1.12345", "12345678901234567", {}, true]) {
    assert.equal(parseOptionalAmount(value), undefined, `expected invalid amount: ${String(value)}`);
  }
  assert.equal(parseOptionalAmount("1"), 1);
});

test("currency validation does not assume or preselect an official currency", () => {
  assert.equal(parseOptionalCurrency(undefined), null);
  assert.equal(parseOptionalCurrency("  "), null);
  assert.equal(parseOptionalCurrency("TEST"), "TEST");
  assert.equal(parseOptionalCurrency("1234567890123"), undefined);
  assert.equal(parseOptionalCurrency(42), undefined);
  assert.equal(isAmountCurrencyPairValid(42, null), false);
  assert.equal(isAmountCurrencyPairValid(null, "TEST"), false);
});

test("due dates must be real ISO calendar dates", () => {
  assert.equal(isValidDateOnly("2026-12-02"), true);
  assert.equal(isValidDateOnly("2026-02-30"), false);
  assert.equal(isValidDateOnly("02/12/2026"), false);
  assert.equal(isValidDateOnly(null), false);
});
