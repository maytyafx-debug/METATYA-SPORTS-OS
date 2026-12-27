export type CompetitionPaymentDecision =
  | { required: false; reason: "no_fee" | "invalid_fee"; amount: null; currency: null }
  | { required: true; reason: "fee_configured" | "currency_missing"; amount: number; currency: string | null };

export function resolveCompetitionPaymentDecision(
  amount: number | string | null | undefined,
  currency: string | null | undefined,
): CompetitionPaymentDecision {
  if (amount === null || amount === undefined || amount === "") {
    return { required: false, reason: "no_fee", amount: null, currency: null };
  }

  const parsed = Number(amount);
  if (parsed === 0) {
    return { required: false, reason: "no_fee", amount: null, currency: null };
  }
  if (!Number.isSafeInteger(parsed) || parsed < 0) {
    return { required: false, reason: "invalid_fee", amount: null, currency: null };
  }

  const normalizedCurrency = typeof currency === "string" && currency.trim()
    ? currency.trim()
    : null;

  return {
    required: true,
    reason: normalizedCurrency ? "fee_configured" : "currency_missing",
    amount: parsed,
    currency: normalizedCurrency,
  };
}
