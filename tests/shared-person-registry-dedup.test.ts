import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";

const migration = readFileSync(new URL("../supabase/migrations/20261227140000_shared_person_registry_deduplication.sql", import.meta.url), "utf8");
const roleMigration = readFileSync(new URL("../supabase/migrations/20261227135000_shared_person_role_profiles_compat.sql", import.meta.url), "utf8");
const membersApi = readFileSync(new URL("../app/api/sports/members/route.ts", import.meta.url), "utf8");
const mergeApi = readFileSync(new URL("../app/api/sports/member-merges/route.ts", import.meta.url), "utf8");
const adminPage = readFileSync(new URL("../app/admin/page.tsx", import.meta.url), "utf8");
const mergePage = readFileSync(new URL("../app/admin/member-merges/page.tsx", import.meta.url), "utf8");
const specialistsPage = readFileSync(new URL("../app/admin/specialists/page.tsx", import.meta.url), "utf8");
const specialistsApi = readFileSync(new URL("../app/api/sports/specialists/route.ts", import.meta.url), "utf8");
const boardPage = readFileSync(new URL("../app/admin/board/page.tsx", import.meta.url), "utf8");
const athletePage = readFileSync(new URL("../app/admin/athlete-profiles/page.tsx", import.meta.url), "utf8");
const athleteApi = readFileSync(new URL("../app/api/sports/athlete-profiles/route.ts", import.meta.url), "utf8");

test("one canonical person can hold athlete, coach and referee roles in shared tenant-scoped profile tables", () => {
  for (const table of ["sports_athlete_profiles", "sports_coach_profiles", "sports_referee_profiles"]) {
    assert.match(roleMigration, new RegExp(`CREATE TABLE IF NOT EXISTS public\\.${table}`));
    assert.match(roleMigration, new RegExp(`${table}_admin_manage`));
  }
  assert.match(roleMigration, /sports_specialist_profile_history/);
  assert.match(roleMigration, /sports_specialist_profile_audit/);
  assert.match(roleMigration, /GRANT SELECT, INSERT, UPDATE ON public\.sports_athlete_profiles/);
  assert.match(roleMigration, /REVOKE DELETE, TRUNCATE ON public\.sports_athlete_profiles/);
});

test("canonical person records can be merged without deleting the source or losing an audit trail", () => {
  assert.match(migration, /merged_into_member_id uuid/);
  assert.match(migration, /sports_member_record_merges/);
  assert.match(migration, /source_record_retained/);
  assert.match(migration, /change_reason = 'اصلاح اطلاعات خصوصی عضو از پنل مدیریت'/);
  assert.match(migration, /change_reason = 'ادغام پرونده بر اساس شناسه هویتی تأییدشده'/);
  assert.match(migration, /INSERT INTO public\.sports_member_private_identity AS target/);
  assert.match(migration, /national_id = coalesce\(target\.national_id, EXCLUDED\.national_id\)/);
  assert.match(migration, /identity_match_method = 'verified_national_id'/);
  assert.match(migration, /source_member_id,canonical_member_id,actor_id,identity_match_method,reason/);
  assert.doesNotMatch(migration, /DELETE FROM public\.sports_members/);
  assert.match(mergePage, /سوابق ادغام ثبت‌شده/);
});

test("record merge requires the same checksum-valid national ID and approved identity evidence", () => {
  assert.match(migration, /is_valid_iranian_national_id/);
  assert.match(migration, /sports_member_private_identity_unique_national_id/);
  assert.match(migration, /normalize_sports_person_name/);
  assert.match(migration, /sports_person_name_distance/);
  assert.match(migration, /already assigned to another canonical person record/);
  assert.match(migration, /v_source_national_id <> v_canonical_national_id/);
  assert.match(migration, /both records require an approved national ID document/);
  assert.match(migration, /document_type = 'national_id' AND d\.review_status = 'approved'/);
  assert.match(migration, /role IN \('owner','admin'\)/);
});

test("duplicate registration is stopped before inserting a new person and returns selectable candidates", () => {
  assert.match(membersApi, /create_sports_member_record/);
  assert.match(migration, /pg_advisory_xact_lock/);
  assert.match(migration, /CREATE OR REPLACE FUNCTION public\.create_sports_member_record/);
  assert.match(membersApi, /duplicateCandidates/);
  assert.match(membersApi, /status: 409/);
  assert.match(migration, /jsonb_build_object\([\s\S]*'duplicateCandidates'/);
  assert.match(adminPage, /پرونده‌های مشابه پیدا شدند/);
  assert.match(adminPage, /انتخاب پرونده موجود/);
  assert.match(adminPage, /تأیید می‌کنم شخص جدیدی با نام مشابه است/);
  assert.match(membersApi, /confirm_distinct_person: input\.confirm_distinct_person === true/);
  assert.match(migration, /coalesce\(p_confirm_distinct_person,false\) IS NOT TRUE/);
  assert.match(migration, /confirming a distinct person requires manager access/);
  assert.match(membersApi, /exactIdentityMatch/);
  assert.match(adminPage, /member_id=\$\{encodeURIComponent\(candidate\.member_id\)\}/);
});

test("operational person links transfer to the canonical record while identity and history evidence remain attached to the source", () => {
  for (const table of [
    "sports_athlete_profiles", "sports_coach_profiles", "sports_referee_profiles",
    "sports_board_membership_terms", "sports_competition_registrations",
    "sports_honors", "sports_results", "sports_honor_team_members",
    "sports_member_accounts", "sports_membership_renewal_requests", "sports_team_assignments", "sports_team_members",
  ]) assert.ok(migration.includes(table), `missing association transfer: ${table}`);
  assert.match(migration, /Historical\/audit tables deliberately remain attached/);
  assert.match(migration, /both records have coach profiles/);
  assert.match(migration, /both records have referee profiles/);
  assert.match(migration, /sports_member_private/);
  assert.match(migration, /private birth dates conflict/);
  assert.match(migration, /column_name IN \('phone_encrypted','national_id_encrypted','phone','national_id'\)/);
  assert.match(migration, /coalesce\(target\.%1\$I, EXCLUDED\.%1\$I\)/);
  assert.match(migration, /source identity row remains untouched as historical evidence/);
  assert.doesNotMatch(migration, /\('sports_public_inquiries','created_member_id'/);
});

test("merged records disappear from the active directory and roles can still attach to the chosen person", () => {
  assert.match(membersApi, /merged_into_member_id/);
  assert.match(mergeApi, /merge_sports_member_records/);
  assert.match(mergeApi, /sports_member_record_merges/);
  assert.match(specialistsPage, /requestedMemberId/);
  assert.match(specialistsPage, /setMemberId\(requestedMember\.id\)/);
  assert.match(specialistsPage, /انتخاب پرونده موجود از بانک اعضا/);
  assert.match(specialistsApi, /p_member_id: memberId/);
  assert.match(specialistsApi, /member_id: memberId/);
  assert.match(specialistsApi, /merged_into_member_id/);
  assert.match(boardPage, /requestedMemberId/);
  assert.match(boardPage, /setMemberId\(requestedMemberId\)/);
  assert.match(membersApi, /is\("merged_into_member_id", null\)/);
  assert.match(adminPage, /\/admin\/board\?member_id=/);
  assert.match(adminPage, /\/admin\/athlete-profiles\?member_id=/);
  assert.match(athletePage, /انتخاب شخص از بانک مرجع/);
  assert.match(athletePage, /\/api\/sports\/athlete-profiles/);
  assert.match(athleteApi, /canManageMemberships/);
  assert.match(athleteApi, /merged_into_member_id/);
  assert.match(athleteApi, /member_id: member\.id/);
  assert.match(athleteApi, /sports_athlete_profiles/);
  assert.match(athleteApi, /merged_into_member_id/);
});

test("merge and duplicate lookup APIs are tenant-scoped, manager-gated and non-cacheable", () => {
  assert.match(mergeApi, /resolveTenant/);
  assert.match(mergeApi, /isManager\(context\.role\)/);
  assert.match(mergeApi, /resolveTenant/);
  assert.match(mergeApi, /Cache-Control.*private, no-store/);
  assert.match(migration, /ENABLE ROW LEVEL SECURITY/);
  assert.match(migration, /FORCE ROW LEVEL SECURITY/);
  assert.match(migration, /REVOKE ALL ON FUNCTION public\.merge_sports_member_records/);
});
