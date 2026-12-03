import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";

const migration = readFileSync(new URL("../supabase/migrations/20261203120000_membership_renewal_review.sql", import.meta.url), "utf8");
const route = readFileSync(new URL("../app/api/sports/membership-renewals/route.ts", import.meta.url), "utf8");
const page = readFileSync(new URL("../app/membership-renewals/page.tsx", import.meta.url), "utf8");
const selfService = readFileSync(new URL("../app/api/sports/member-self-service/route.ts", import.meta.url), "utf8");
const athleteAccount = readFileSync(new URL("../app/portal/account/page.tsx", import.meta.url), "utf8");
const dashboard = readFileSync(new URL("../app/admin/page.tsx", import.meta.url), "utf8");

test("renewal approval records explicit expiry and is tenant-authorized in the database", () => {
  assert.match(migration, /membership_expires_at date/);
  assert.match(migration, /m\.role IN \('owner','admin'\)/);
  assert.match(migration, /p_tenant_id/);
  assert.match(migration, /p_membership_expires_at/);
  assert.match(migration, /SET status='active',membership_expires_at=p_membership_expires_at/);
  assert.match(migration, /sports_membership_renewal_audit/);
  assert.match(migration, /FORCE ROW LEVEL SECURITY/);
  assert.match(migration, /DROP POLICY IF EXISTS sports_renewals_update_admin/);
  assert.match(migration, /REVOKE UPDATE ON TABLE public\.sports_membership_renewal_requests FROM PUBLIC, anon, authenticated/);
});

test("renewal API delegates final decisions to the protected database RPC", () => {
  assert.match(route, /context\.role/);
  assert.match(route, /review_sports_membership_renewal/);
  assert.match(route, /membership_expires_at/);
  assert.match(route, /\.eq\("tenant_id", context\.tenantId\)/);
});

test("manager workspace supports review notes, explicit expiry and decision history", () => {
  assert.match(page, /تأیید تمدید/);
  assert.match(page, /رد درخواست/);
  assert.match(page, /type="date"/);
  assert.match(page, /سوابق تصمیم‌ها/);
  assert.match(dashboard, /\/membership-renewals/);
});

test("athlete self-service unifies renewal expiry and competition registration history", () => {
  assert.match(selfService, /membership_expires_at/);
  assert.match(selfService, /sports_event_registrations/);
  assert.match(selfService, /eventRegistrations/);
  assert.match(selfService, /sports_facility_bookings/);
  assert.match(selfService, /facilityBookings/);
  assert.match(athleteAccount, /درخواست‌های مسابقات/);
  assert.match(athleteAccount, /درخواست‌های رزرو اماکن/);
  assert.match(athleteAccount, /اعتبار عضویت/);
  assert.match(athleteAccount, /review_note/);
});
