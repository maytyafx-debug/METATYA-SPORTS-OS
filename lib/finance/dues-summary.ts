export type DuesInvoiceStatus = "issued" | "paid" | "waived" | "void";
export type DuesInvoiceAmount = { amount: number | string; currency: string; status: DuesInvoiceStatus };
export type CurrencyDuesSummary = Record<DuesInvoiceStatus, { count: number; amount: string }>;

const STATUSES: readonly DuesInvoiceStatus[] = ["issued", "paid", "waived", "void"];

function decimalParts(value: number | string): { integer: bigint; scale: number } | null {
  const text = String(value).trim();
  if (!/^\d+(?:\.\d+)?$/.test(text)) return null;
  const [whole, fraction = ""] = text.split(".");
  return { integer: BigInt(whole + fraction), scale: fraction.length };
}

function addExact(left: string, right: string): string {
  const a = decimalParts(left);
  const b = decimalParts(right);
  if (!a || !b) return left;
  const scale = Math.max(a.scale, b.scale);
  const factorA = BigInt(10) ** BigInt(scale - a.scale);
  const factorB = BigInt(10) ** BigInt(scale - b.scale);
  const sum = a.integer * factorA + b.integer * factorB;
  const digits = sum.toString().padStart(scale + 1, "0");
  if (!scale) return digits;
  const integer = digits.slice(0, -scale);
  const fraction = digits.slice(-scale).replace(/0+$/, "");
  return fraction ? `${integer}.${fraction}` : integer;
}

export function summarizeDuesInvoices(invoices: readonly DuesInvoiceAmount[]): Record<string, CurrencyDuesSummary> {
  const result: Record<string, CurrencyDuesSummary> = {};
  for (const invoice of invoices) {
    if (!STATUSES.includes(invoice.status)) continue;
    const amount = decimalParts(invoice.amount);
    if (!amount || !invoice.currency.trim()) continue;
    const currency = invoice.currency.trim();
    result[currency] ??= {
      issued: { count: 0, amount: "0" },
      paid: { count: 0, amount: "0" },
      waived: { count: 0, amount: "0" },
      void: { count: 0, amount: "0" },
    };
    const bucket = result[currency][invoice.status];
    bucket.count += 1;
    bucket.amount = addExact(bucket.amount, String(invoice.amount));
  }
  return result;
}

export function formatExactAmount(value: string): string {
  const [integer, fraction] = value.split(".");
  const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const ascii = fraction ? `${grouped}.${fraction}` : grouped;
  return ascii.replace(/\d/g, (digit) => String.fromCharCode(digit.charCodeAt(0) + 1728));
}
