export function hasValidHallOfFameConsent(
  consentConfirmed: boolean,
  minorSubject: boolean,
  guardianConsentConfirmed: boolean,
): boolean {
  return consentConfirmed && (!minorSubject || guardianConsentConfirmed);
}

export function isValidHallOfFameDateOnly(value: string): boolean {
  if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(value)) return false;
  const parsed = new Date(value + "T00:00:00.000Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function isTenantHallOfFameObjectPath(path: string | null, tenantId: string): boolean {
  if (path === null) return true;
  if (!/^[0-9a-f-]{36}$/i.test(tenantId)) return false;
  return new RegExp("^" + tenantId + "/hall-of-fame/[0-9a-f-]{36}\\\\.(jpg|png|webp|avif|pdf)$", "i").test(path);
}
