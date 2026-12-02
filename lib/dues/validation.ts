export function parseOptionalAmount(value: unknown): number | null | undefined {
  if (value === null || value === undefined || (typeof value === "string" && value.trim() === "")) {
    return null;
  }
  const raw = typeof value === "number" ? String(value) : typeof value === "string" ? value.trim() : "";
  if (!/^\d{1,16}(?:\.\d{1,4})?$/.test(raw)) return undefined;
  const amount = Number(raw);
  return Number.isFinite(amount) && amount > 0 ? amount : undefined;
}

export function parseOptionalCurrency(value: unknown): string | null | undefined {
  if (value === null || value === undefined || (typeof value === "string" && value.trim() === "")) {
    return null;
  }
  if (typeof value !== "string") return undefined;
  const currency = value.trim();
  return currency.length >= 1 && currency.length <= 12 ? currency : undefined;
}

export function isAmountCurrencyPairValid(amount: number | null, currency: string | null): boolean {
  return (amount === null && currency === null)
    || (amount !== null && Number.isFinite(amount) && amount > 0 && currency !== null && currency.trim().length > 0);
}

export function isActiveTariffConfigured(amount: number | null, currency: string | null): boolean {
  return amount !== null && Number.isFinite(amount) && amount > 0
    && currency !== null && currency.trim().length >= 1 && currency.trim().length <= 12;
}

export function isValidDateOnly(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}
