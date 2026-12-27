import test from "node:test";
import assert from "node:assert/strict";
import { resolveCompetitionPaymentDecision } from "../lib/competitions/registration-payment.ts";

test("a competition without a configured fee is approved without payment", () => {
  assert.deepEqual(resolveCompetitionPaymentDecision(null, null), {
    required: false, reason: "no_fee", amount: null, currency: null,
  });
});

test("a zero-fee competition does not require an invoice", () => {
  assert.deepEqual(resolveCompetitionPaymentDecision(0, null), {
    required: false, reason: "no_fee", amount: null, currency: null,
  });
});

test("a configured positive fee remains on the normal payment path", () => {
  assert.deepEqual(resolveCompetitionPaymentDecision(1500000, "ریال"), {
    required: true, reason: "fee_configured", amount: 1500000, currency: "ریال",
  });
});

test("a positive fee without currency is identified without blocking approval", () => {
  assert.deepEqual(resolveCompetitionPaymentDecision(1500000, null), {
    required: true, reason: "currency_missing", amount: 1500000, currency: null,
  });
});

test("an invalid legacy fee value is surfaced instead of blocking approval", () => {
  assert.deepEqual(resolveCompetitionPaymentDecision(-1, "ریال"), {
    required: false, reason: "invalid_fee", amount: null, currency: null,
  });
});
