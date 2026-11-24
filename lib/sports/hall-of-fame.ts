export function hasValidHallOfFameConsent(
  consentConfirmed: boolean,
  minorSubject: boolean,
  guardianConsentConfirmed: boolean,
): boolean {
  return consentConfirmed && (!minorSubject || guardianConsentConfirmed);
}

export function isTenantHallOfFameObjectPath(path: string | null, tenantId: string): boolean {
  if (path === null) return true;
  if (!/^[0-9a-f-]{36}$/i.test(tenantId)) return false;
  return new RegExp("^" + tenantId + "/hall-of-fame/[0-9a-f-]{36}\\.(jpg|png|webp|avif|pdf)$", "i").test(path);
}
