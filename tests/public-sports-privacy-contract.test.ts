import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";

function source(path: string): string {
  return readFileSync(new URL(path, import.meta.url), "utf8");
}

const feedRoute = source("../app/api/public/sports-feed/route.ts");
const publicPage = source("../app/public/page.tsx");
const hallRoute = source("../app/api/sports/hall-of-fame/route.ts");
const directoryRpc = source("../supabase/migrations/20261125093020_public_sports_directory.sql");
const honorsRpc = source("../supabase/migrations/20261125093134_sports_honors_gallery.sql");
const feedRpc = source("../supabase/migrations/20261125093003_public_sports_publication.sql");
const inquiryRoute = source("../app/api/public/sports-inquiries/route.ts");
const facilityInquiryRoute = source("../app/api/public/sports-facilities/route.ts");

test("public feed delegates to tenant-scoped publication RPCs and does not read member-private tables", () => {
  assert.match(feedRoute, /get_public_sports_feed/);
  assert.match(feedRoute, /get_public_sports_announcements/);
  assert.match(feedRoute, /get_public_sports_directory/);
  assert.match(feedRoute, /get_public_sports_honors/);
  assert.doesNotMatch(feedRoute, /sports_members|sports_member_private|sports_athlete_profiles|birth_date|contact_phone|guardian_phone/i);
  assert.doesNotMatch(publicPage, /phone|birth_date|contact_phone|guardian_phone/i);
  assert.match(feedRpc, /e\.is_public = true/);
  assert.match(feedRpc, /r\.is_public = true AND e\.is_public = true/);
  assert.match(feedRpc, /t\.slug = trim\(coalesce\(p_tenant_slug, ''\)\)/);
});

test("public directory exposes only explicitly public directory contact fields", () => {
  assert.match(directoryRpc, /FROM public\.sports_public_directory d/);
  assert.match(directoryRpc, /d\.is_public = true/);
  assert.match(directoryRpc, /d\.public_phone/);
  assert.doesNotMatch(directoryRpc, /sports_members|sports_member_private|sports_athlete_profiles|birth_date|guardian_phone/i);
});

test("public honors require publication and consent gates and project only approved display fields", () => {
  assert.match(honorsRpc, /h\.is_public = true/);
  assert.match(honorsRpc, /h\.consent_status = 'approved'/);
  assert.match(honorsRpc, /NOT h\.minor_subject OR h\.guardian_consent_confirmed/);
  assert.doesNotMatch(honorsRpc, /phone|birth_date|contact_email|guardian_phone/i);
  assert.match(hallRoute, /\.eq\("status", "approved"\)/);
  assert.match(hallRoute, /\.eq\("consent_status", "approved"\)/);
  assert.match(hallRoute, /guardian_consent_confirmed\.eq\.true/);
  assert.doesNotMatch(hallRoute, /\.select\([^\n]*(phone|birth_date|contact_phone)/i);
});

test("public inquiry endpoints accept contact data but do not expose a public inquiry read route", () => {
  assert.match(inquiryRoute, /submit_sports_public_inquiry_with_catalogue/);
  assert.match(inquiryRoute, /p_contact_consent: consent/);
  assert.match(inquiryRoute, /p_guardian_consent: isMinor && guardianConsent/);
  assert.doesNotMatch(inquiryRoute, /export async function GET/);
  assert.match(facilityInquiryRoute, /submit_public_sports_facility_inquiry/);
  assert.match(facilityInquiryRoute, /p_privacy_consent: true/);
  assert.doesNotMatch(facilityInquiryRoute, /export async function GET/);
});
