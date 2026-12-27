import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";

const migration = readFileSync(
  new URL("../supabase/migrations/20261220095836_unified_people_honors_identity_workflow.sql", import.meta.url),
  "utf8",
);
const membersApi = readFileSync(new URL("../app/api/sports/members/route.ts", import.meta.url), "utf8");
const privateProfileMigration = readFileSync(
  new URL("../supabase/migrations/20261224120000_member_registration_private_profile.sql", import.meta.url),
  "utf8",
);
const specialistsApi = readFileSync(new URL("../app/api/sports/specialists/route.ts", import.meta.url), "utf8");
const personnelDirectoryApi = readFileSync(new URL("../lib/sports/personnel-directory.ts", import.meta.url), "utf8");
const specialistsPage = readFileSync(new URL("../app/admin/specialists/page.tsx", import.meta.url), "utf8");
const honorsApi = readFileSync(new URL("../app/api/sports/honors/route.ts", import.meta.url), "utf8");
const honorsPage = readFileSync(new URL("../app/honors/page.tsx", import.meta.url), "utf8");
const adminPage = readFileSync(new URL("../app/admin/page.tsx", import.meta.url), "utf8");
const identityDocumentsMigration = readFileSync(
  new URL("../supabase/migrations/20261220095842_member_identity_documents_workflow.sql", import.meta.url),
  "utf8",
);
const identityDocumentsApi = readFileSync(new URL("../app/api/sports/member-identity-documents/route.ts", import.meta.url), "utf8");
const athleteAccountPage = readFileSync(new URL("../app/portal/account/page.tsx", import.meta.url), "utf8");
const identityDocumentsAdminPage = readFileSync(new URL("../app/admin/identity-documents/page.tsx", import.meta.url), "utf8");
const athleteRecordsMigration = readFileSync(
  new URL("../supabase/migrations/20261220095844_athlete_honor_submissions_and_record_requests.sql", import.meta.url),
  "utf8",
);
const memberHonorsApi = readFileSync(new URL("../app/api/sports/member-honors/route.ts", import.meta.url), "utf8");
const memberRecordRequestsApi = readFileSync(new URL("../app/api/sports/member-record-requests/route.ts", import.meta.url), "utf8");
const athleteSubmissionsPage = readFileSync(new URL("../app/admin/athlete-submissions/page.tsx", import.meta.url), "utf8");
const memberRecordRequestsPage = readFileSync(new URL("../app/admin/member-record-requests/page.tsx", import.meta.url), "utf8");
const resultsApi = readFileSync(new URL("../app/api/sports/results/route.ts", import.meta.url), "utf8");
const eventsApi = readFileSync(new URL("../app/api/sports/events/route.ts", import.meta.url), "utf8");
const teamResultsMigration = readFileSync(new URL("../supabase/migrations/20261219193339_complete_shared_team_results_foundation.sql", import.meta.url), "utf8");
const inquiriesApi = readFileSync(new URL("../app/api/sports/public-inquiries/route.ts", import.meta.url), "utf8");
const inquiriesPage = readFileSync(new URL("../app/inquiries/page.tsx", import.meta.url), "utf8");
const boardApi = readFileSync(new URL("../app/api/sports/board/route.ts", import.meta.url), "utf8");
const publicHallOfFameApi = readFileSync(new URL("../app/api/sports/hall-of-fame/route.ts", import.meta.url), "utf8");

test("specialist roles can attach to an existing tenant-scoped person instead of creating a duplicate", () => {
  assert.match(migration, /p_member_id uuid/);
  assert.match(migration, /WHERE id = p_member_id AND tenant_id = p_tenant_id FOR UPDATE/);
  assert.match(migration, /REFERENCES public\.sports_members\(id, tenant_id\)/);
  assert.match(specialistsApi, /rpc\("create_sports_specialist"/);
  assert.match(specialistsApi, /p_member_id: memberId/);
  assert.match(specialistsApi, /sports_coach_profiles/);
  assert.match(specialistsApi, /sports_referee_profiles/);
  assert.match(specialistsPage, /اتصال به پرونده هویتی موجود/);
});

test("specialist edits cannot leave a profile unlinked and legacy APIs support tenant-safe linking", () => {
  assert.match(specialistsApi, /if \(!effectiveMemberId\)/);
  assert.match(specialistsApi, /اتصال به یک عضو فعال الزامی است/);
  assert.match(personnelDirectoryApi, /body\.member_id === undefined/);
  assert.match(personnelDirectoryApi, /اتصال هویتی ثبت‌شده قابل تعویض یا حذف نیست/);
  assert.match(personnelDirectoryApi, /\.eq\("tenant_id", context\.tenantId\)/);
  assert.match(personnelDirectoryApi, /member_id: linkedMemberId/);
});

test("identity review is audited and activation is possible only after verified status", () => {
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.sports_member_identity_decisions/);
  assert.match(migration, /p_review_status <> 'verified'/);
  assert.match(migration, /guardian_consent IS NOT TRUE/);
  assert.match(migration, /membership_activated_at/);
  assert.ok(migration.includes("REVOKE INSERT (status), UPDATE (status) ON TABLE public.sports_members FROM PUBLIC, anon, authenticated;"));
  assert.match(migration, /ALTER TABLE public\.sports_members ALTER COLUMN status SET DEFAULT 'inactive'/);
  assert.match(migration, /CREATE OR REPLACE FUNCTION public\.set_sports_member_status/);
  assert.match(migration, /from_member_status, to_member_status/);
  assert.ok(!migration.includes("membership_activated_by, status)"));
  const reviewFunction = migration.slice(migration.indexOf("CREATE OR REPLACE FUNCTION public.review_sports_member_identity"));
  assert.match(reviewFunction, /SECURITY DEFINER/);
  assert.match(reviewFunction, /SET search_path = pg_catalog/);
  assert.match(membersApi, /set_sports_member_status/);
  assert.match(membersApi, /status: "inactive"/);
  assert.match(membersApi, /review_sports_member_identity/);
  assert.match(membersApi, /updates\.change_reason = "ویرایش پرونده از پنل مدیریت"/);
  assert.match(membersApi, /فعال‌سازی فقط از مسیر بررسی و تأیید هویت مجاز است/);
  assert.match(inquiriesPage, /تأیید هویت و فعال‌سازی/);
});

test("event edits and lifecycle transitions always attach an audit reason", () => {
  assert.match(eventsApi, /status:"completed",change_reason:"ثبت اتمام رویداد از پنل مدیریت"/);
  assert.match(eventsApi, /status:"cancelled",change_reason:"لغو رویداد از پنل مدیریت"/);
  assert.match(eventsApi, /change_reason:"ویرایش رویداد از پنل مدیریت"/);
});

test("team honors are one canonical honor row with separately linked members", () => {
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.sports_honor_team_members/);
  assert.match(migration, /CREATE OR REPLACE FUNCTION public\.create_sports_team_honor/);
  assert.match(migration, /FOREACH v_member_id IN ARRAY/);
  assert.match(migration, /CASE WHEN h\.subject_kind = 'team' THEN h\.team_name ELSE h\.recipient_display END/);
  assert.match(honorsApi, /create_sports_team_honor/);
  assert.match(honorsPage, /یک رکورد برای کل تیم/);
});

test("honors support edit and archive without hard deletion", () => {
  assert.match(honorsApi, /input\.action === "edit"/);
  assert.match(honorsApi, /input\.action === "archive"/);
  assert.match(honorsApi, /is_archived: true/);
  assert.match(honorsPage, /function editHonor/);
  assert.match(honorsPage, /function archiveHonor/);
  assert.doesNotMatch(honorsApi, /\.delete\(\)/);
});

test("all new identity and honor operations remain tenant-scoped and manager-gated", () => {
  assert.match(migration, /tm\.tenant_id = p_tenant_id/);
  assert.match(migration, /tm\.role IN \('owner','admin'\)/);
  assert.match(membersApi, /canUpdateMember\(context\.role\)/);
  assert.match(specialistsApi, /isManager\(context\.role\)/);
  assert.match(honorsApi, /canManageMemberships\(context\.role\)/);
});


test("membership numbers are generated once per tenant and cannot be manually changed", () => {
  const numberingMigration = readFileSync(
    new URL("../supabase/migrations/20261220095839_auto_membership_numbers.sql", import.meta.url),
    "utf8",
  );
  assert.match(numberingMigration, /CREATE TABLE IF NOT EXISTS public\.sports_membership_counters/);
  assert.match(numberingMigration, /ON CONFLICT \(tenant_id\) DO UPDATE/);
  assert.match(numberingMigration, /NEW\.membership_number := v_prefix \|\|/);
  assert.match(numberingMigration, /BEFORE INSERT ON public\.sports_members/);
  assert.match(numberingMigration, /BEFORE UPDATE OF membership_number ON public\.sports_members/);
  assert.match(numberingMigration, /Duplicate existing membership numbers detected/);
  assert.match(membersApi, /شماره عضویت توسط سامانه تولید می‌شود/);
  assert.match(membersApi, /شماره عضویت سیستمی است و قابل ویرایش دستی نیست/);
  assert.doesNotMatch(membersApi, /membership_number: typeof membershipNumber/);
  assert.match(adminPage, /شناسه عضویت \(تولید خودکار\)/);
  assert.match(adminPage, /اعضای فعال/);
  assert.match(adminPage, /readOnly aria-readonly="true"/);
});

test("member identity documents stay private and manager-reviewed with an append-only decision audit", () => {
  assert.match(identityDocumentsMigration, /sports-member-identity-documents/);
  assert.ok(identityDocumentsMigration.includes("  'sports-member-identity-documents',\n  'sports-member-identity-documents',\n  false,"));
  assert.match(identityDocumentsMigration, /ENABLE ROW LEVEL SECURITY/);
  assert.match(identityDocumentsMigration, /FORCE ROW LEVEL SECURITY/);
  assert.match(identityDocumentsMigration, /CREATE TABLE IF NOT EXISTS public\.sports_member_identity_document_decisions/);
  assert.match(identityDocumentsMigration, /CREATE OR REPLACE FUNCTION public\.review_sports_member_identity_document/);
  assert.match(identityDocumentsMigration, /SECURITY DEFINER/);
  assert.match(identityDocumentsMigration, /SET search_path = pg_catalog/);
  assert.match(identityDocumentsMigration, /p_tenant_id/);
  assert.ok(identityDocumentsApi.includes("createSignedUrl(row.storage_path, 300)"));
  assert.match(identityDocumentsApi, /review_sports_member_identity_document/);
  assert.match(identityDocumentsApi, /upsert: false/);
  assert.match(athleteAccountPage, /بارگذاری مدرک خصوصی/);
  assert.match(athleteAccountPage, /تأیید مدرک با مدیر هیئت است/);
  assert.match(identityDocumentsAdminPage, /تأیید مدرک/);
  assert.match(identityDocumentsAdminPage, /درخواست بارگذاری مجدد/);
});

test("athlete record submissions and correction requests stay in canonical records and require manager review", () => {
  assert.match(athleteRecordsMigration, /submission_status text NOT NULL DEFAULT 'approved'/);
  assert.match(athleteRecordsMigration, /get_member_birth_date_for_owner/);
  assert.match(athleteRecordsMigration, /sports_honors_member_insert_pending/);
  assert.match(athleteRecordsMigration, /sports_honors_member_update_own_pending/);
  assert.match(athleteRecordsMigration, /sports_honor_review_decisions/);
  assert.match(athleteRecordsMigration, /enforce_sports_honor_publication_gate/);
  assert.match(athleteRecordsMigration, /h\.submission_status = 'approved'/);
  assert.match(athleteRecordsMigration, /sports_member_record_change_requests/);
  assert.match(athleteRecordsMigration, /review_sports_member_record_change_request/);
  assert.match(memberHonorsApi, /get_member_birth_date_for_owner/);
  assert.match(memberHonorsApi, /submission_status: "pending"/);
  assert.match(memberHonorsApi, /is_public: false/);
  assert.match(memberHonorsApi, /guardian_consent_confirmed: false/);
  assert.match(memberRecordRequestsApi, /review_sports_member_record_change_request/);
  assert.match(athleteSubmissionsPage, /تأیید سابقه/);
  assert.match(memberRecordRequestsPage, /تأیید و اعمال اصلاح/);
});


test("team results use the existing canonical result row, tenant-scoped team, and rank-derived medals", () => {
  assert.match(teamResultsMigration, /sports_results_exactly_one_participant_check/);
  assert.match(teamResultsMigration, /sports_results_team_tenant_fk/);
  assert.match(resultsApi, /function medalForRank/);
  assert.match(resultsApi, /rank === 1 \? "gold" : rank === 2 \? "silver" : rank === 3 \? "bronze"/);
  assert.match(resultsApi, /from\("sports_teams"\)[\s\S]*?\.eq\("tenant_id", context\.tenantId\)/);
  assert.match(resultsApi, /team\.sport_catalogue_id !== event\.sport_catalogue_id/);
  assert.match(resultsApi, /member_id: isTeamResult \? null : input\.member_id/);
  assert.match(resultsApi, /team_id: isTeamResult \? input\.team_id : null/);
  assert.match(resultsApi, /team_name: item\.team_id \? teamNames\.get\(item\.team_id\)/);
  assert.match(resultsApi, /medal_type: medalForRank/);
  assert.doesNotMatch(resultsApi, /ثبت نتیجه تیمی هنوز فعال نشده است/);
});

test("approved inquiry activation uses the audited identity-review RPC rather than direct status writes", () => {
  assert.match(inquiriesApi, /identity_review_status/);
  assert.match(inquiriesApi, /membership_activated_at/);
  assert.match(inquiriesPage, /action: "identity_review"/);
  assert.match(inquiriesApi, /p_review_status: "verified"/);
  assert.match(inquiriesApi, /p_activate: true/);
  assert.match(inquiriesPage, /reviewIdentityAndActivate/);
  assert.doesNotMatch(inquiriesPage, /status:\s*"active"/);
  assert.match(membersApi, /review_sports_member_identity/);
});

test("board terms and honors both reuse the canonical tenant member identity, and public team honors show the team name", () => {
  assert.match(boardApi, /from\("sports_board_membership_terms"\)/);
  assert.match(boardApi, /member_id/);
  assert.match(honorsApi, /member_id: memberId/);
  assert.match(honorsApi, /create_sports_team_honor/);
  assert.match(athleteRecordsMigration, /get_public_sports_honors_v2/);
  assert.match(athleteRecordsMigration, /h\.submission_status = 'approved'/);
  assert.match(athleteRecordsMigration, /CASE WHEN h\.subject_kind = 'team' THEN h\.team_name ELSE h\.recipient_display END/);
  assert.match(publicHallOfFameApi, /rpc\("get_public_sports_honors_v2"/);
  assert.match(publicHallOfFameApi, /SPORTS_PUBLIC_TENANT_SLUG/);
  assert.match(inquiriesPage, /\.eq\("user_id", user\.id\)/);
  assert.match(inquiriesPage, /item\.role === "owner" \|\| item\.role === "admin"/);
  assert.doesNotMatch(inquiriesPage, /ilam-shooting/);
  assert.match(resultsApi, /ثبت نتیجه تیمی فقط برای مدیر یا مالک سازمان مجاز است/);
  assert.match(adminPage, /api\/sports\/team-assignments/);
  assert.match(adminPage, /resultParticipantKind/);
  assert.match(adminPage, /team_id: resultTeam/);
  assert.match(adminPage, /item\.team_name/);
  assert.match(adminPage, /مدال طلا/);
});

test("member contact and identity correction is part of the shared manager workflow", () => {
  assert.match(privateProfileMigration, /sports_member_private_identity/);
  assert.match(privateProfileMigration, /ENABLE ROW LEVEL SECURITY/);
  assert.match(privateProfileMigration, /FORCE ROW LEVEL SECURITY/);
  assert.match(privateProfileMigration, /tm\.role IN \('owner','admin'\)/);
  assert.match(privateProfileMigration, /national_id ~ '\^\[0-9\]\{10\}\$'/);
  assert.match(membersApi, /get_sports_member_private_profile/);
  assert.match(membersApi, /save_sports_member_private_profile/);
  assert.match(membersApi, /input\.action === "private_profile"/);
  assert.match(membersApi, /sport_catalogue_id/);
  assert.match(membersApi, /updates\.change_reason = "ویرایش پرونده از پنل مدیریت"/);
  assert.match(adminPage, /تلفن همراه \/ تماس/);
  assert.match(adminPage, /شهرستان/);
  assert.match(adminPage, /کد ملی/);
  assert.match(adminPage, /بارگذاری مدرک \/ اصلاح مدارک/);
  assert.match(adminPage, /دوباره ثبت عضو نکنید/);
  assert.match(adminPage, /setMemberSportCatalogueId\(item\.sport_catalogue_id \?\? ""\)/);
});
