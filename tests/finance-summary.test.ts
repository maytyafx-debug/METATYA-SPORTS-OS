import test from "node:test";
import assert from "node:assert/strict";
import { formatExactAmount, summarizeDuesInvoices } from "../lib/finance/dues-summary.ts";

test("dues totals are grouped by currency and invoice status using exact decimal addition", () => {
  const summary = summarizeDuesInvoices([
    { amount: "1000000", currency: "TOMAN", status: "issued" },
    { amount: "0.10", currency: "USD", status: "issued" },
    { amount: "0.20", currency: "USD", status: "issued" },
    { amount: "1500000", currency: "TOMAN", status: "paid" },
    { amount: "50000", currency: "TOMAN", status: "waived" },
    { amount: "12000", currency: "TOMAN", status: "void" },
  ]);
  assert.equal(summary.TOMAN.issued.amount, "1000000");
  assert.equal(summary.TOMAN.paid.amount, "1500000");
  assert.equal(summary.TOMAN.waived.amount, "50000");
  assert.equal(summary.TOMAN.void.amount, "12000");
  assert.equal(summary.USD.issued.amount, "0.3");
  assert.equal(summary.USD.issued.count, 2);
});

test("invalid amounts and blank currencies are not included in displayed finance totals", () => {
  const summary = summarizeDuesInvoices([
    { amount: "NaN", currency: "IRR", status: "issued" },
    { amount: "10", currency: " ", status: "paid" },
  ]);
  assert.deepEqual(summary, {});
});

test("formatting groups digits without applying currency-specific precision", () => {
  assert.equal(formatExactAmount("1234567.50"), "۱,۲۳۴,۵۶۷.۵۰");
});
