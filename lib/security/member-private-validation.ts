import type { MemberPrivatePayload } from "@/lib/security/member-private-crypto";

export function parseMemberPrivatePayload(value: unknown): MemberPrivatePayload | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  if (Object.keys(input).some((key) => key !== "phone" && key !== "birth_date")) return null;

  const phone = input.phone;
  const birthDate = input.birth_date;
  if (!(phone === null || typeof phone === "string") ||
      !(birthDate === null || typeof birthDate === "string")) return null;

  const normalizedPhone = typeof phone === "string" ? phone.trim() : null;
  if (normalizedPhone !== null && (normalizedPhone.length < 3 || normalizedPhone.length > 32)) return null;

  if (typeof birthDate === "string") {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) return null;
    const date = new Date(`${birthDate}T00:00:00.000Z`);
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== birthDate) return null;
  }

  return { phone: normalizedPhone, birth_date: birthDate };
}
