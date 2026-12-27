import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";

const memberApi = readFileSync(new URL("../app/api/sports/members/route.ts", import.meta.url), "utf8");
const adminPage = readFileSync(new URL("../app/admin/page.tsx", import.meta.url), "utf8");
const memberRegistryMigration = readFileSync(new URL("../supabase/migrations/20261227140000_shared_person_registry_deduplication.sql", import.meta.url), "utf8");

test("member list and create responses include the sport catalogue identity", () => {
  assert.match(memberApi, /select\("id,full_name,sport_type,sport_catalogue_id,membership_number,category,status,identity_review_status/);
  assert.match(memberApi, /is\("merged_into_member_id", null\)/);
  assert.match(memberApi, /create_sports_member_record/);
  assert.match(memberApi, /p_sport_catalogue_id: catalogue\.id/);
  assert.match(memberRegistryMigration, /'sport_catalogue_id',\s*v_member\.sport_catalogue_id/);
});

test("editing a member restores and persists the selected sport catalogue entry", () => {
  assert.match(adminPage, /setMemberSportCatalogueId\(item\.sport_catalogue_id \?\? ""\)/);
  assert.match(memberApi, /"sport_type" in input \|\| "sport_catalogue_id" in input/);
  assert.match(memberApi, /resolveSportCatalogueSelection\([\s\S]*?input\.sport_catalogue_id[\s\S]*?sportType/);
  assert.match(memberApi, /updates\.sport_catalogue_id = catalogue\.id/);
});
