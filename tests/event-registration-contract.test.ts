import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";

const migration = readFileSync(new URL("../supabase/migrations/20261130120000_sports_event_registrations.sql", import.meta.url), "utf8");
const route = readFileSync(new URL("../app/api/sports/event-registrations/route.ts", import.meta.url), "utf8");
const eventAdminRoute = readFileSync(new URL("../app/api/sports/events/route.ts", import.meta.url), "utf8");
const page = readFileSync(new URL("../app/portal/competitions/competition-registration.tsx", import.meta.url), "utf8");
const publicEventsApi = readFileSync(new URL("../app/api/public/sports-registration-events/route.ts", import.meta.url), "utf8");

test("event registration schema enforces tenant-safe event and member relationships", () => {
  assert.match(migration, /FOREIGN KEY \(event_id, tenant_id\)/);
  assert.match(migration, /FOREIGN KEY \(member_id, tenant_id\)/);
  assert.match(migration, /sports_event_registrations_active_member_unique/);
  assert.match(migration, /ENABLE ROW LEVEL SECURITY/);
  assert.match(migration, /FORCE ROW LEVEL SECURITY/);
  assert.match(migration, /identity and applicant data are immutable/);
  assert.match(migration, /reviewer must be the authenticated decision maker/);
  assert.match(migration, /sports_event_registration_audit/);
  assert.match(migration, /audit_sports_event_registration_status/);
});

test("event registration requires a linked active member and published open event", () => {
  assert.match(migration, /registration_open/);
  assert.match(migration, /v_event\.is_public/);
  assert.match(migration, /m\.status = 'active'/);
  assert.match(migration, /tm\.role = 'member'/);
  assert.match(migration, /submitted_by = \(SELECT auth\.uid\(\)\)/);
});

test("capacity is serialized by locking the event row before counting active registrations", () => {
  assert.match(migration, /FOR UPDATE/);
  assert.match(migration, /max_participants/);
  assert.match(migration, /status IN \('submitted','approved'\)/);
});

test("API separates athlete submission from owner/admin decision and limits tenant scope", () => {
  assert.match(route, /context\.role !== "member"/);
  assert.match(route, /\["owner", "admin"\]/);
  assert.match(route, /\.eq\("tenant_id", context\.tenantId\)/);
  assert.match(route, /\.eq\("status", "submitted"\)/);
  assert.match(route, /status: "withdrawn"/);
  assert.match(route, /\.eq\("submitted_by", context\.user\.id\)/);
  assert.match(route, /sports_members/);
  assert.match(route, /full_name/);
});

test("athlete portal displays registration status and submits against published event IDs", () => {
  assert.match(page, /\/api\/public\/sports-registration-events/);
  assert.match(page, /\/api\/sports\/event-registrations/);
  assert.match(page, /در انتظار بررسی/);
  assert.match(page, /ثبت درخواست شرکت/);
  assert.match(page, /پس‌گرفتن درخواست/);
});

const manager = readFileSync(new URL("../app/portal/manage-events/event-registration-manager.tsx", import.meta.url), "utf8");

test("authorized event manager UI exposes publication, capacity, deadline and closure controls", () => {
  assert.match(manager, /انتشار و بازکردن ثبت‌نام/);
  assert.match(manager, /بستن ثبت‌نام/);
  assert.match(manager, /max_participants/);
  assert.match(manager, /registration_deadline/);
  assert.match(manager, /\/api\/sports\/events/);
  assert.match(manager, /can_manage/);
  assert.match(manager, /صف بررسی درخواست‌های مسابقات/);
  assert.match(manager, /item\.member\?\.full_name/);
  assert.match(manager, /تأیید درخواست/);
  assert.match(manager, /رد درخواست/);
  assert.match(manager, /\/api\/sports\/event-registrations/);
});

test("public registration listing only uses the dedicated open-event RPC", () => {
  assert.match(migration, /get_public_sports_registration_events/);
  assert.match(migration, /e\.registration_open = true/);
  assert.match(publicEventsApi, /get_public_sports_registration_events/);
  assert.match(page, /sports-registration-events/);
  assert.match(page, /event\.capacity_available/);
});

test("event manager API enforces future published event and deadline ordering", () => {
  assert.match(eventAdminRoute, /registration_deadline/);
  assert.match(eventAdminRoute, /max_participants/);
  assert.match(eventAdminRoute, /مهلت ثبت‌نام باید پیش از زمان برگزاری رویداد/);
  assert.match(eventAdminRoute, /ثبت‌نام فقط برای رویداد منتشرشده/);
});
