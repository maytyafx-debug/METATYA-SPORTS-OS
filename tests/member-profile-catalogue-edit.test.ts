import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";

const memberApi = readFileSync(new URL("../app/api/sports/members/route.ts", import.meta.url), "utf8");
const adminPage = readFileSync(new URL("../app/admin/page.tsx", import.meta.url), "utf8");

test("member list and create responses include the sport catalogue identity", () => {
  assert.match(memberApi, /\.select\("id,full_name,sport_type,sport_catalogue_id,membership_number,category,status,identity_review_status,identity_review_note,identity_reviewed_at,membership_activated_at"\)/);
  assert.match(memberApi, /\.insert\([\s\S]*?\)\s*\.select\("id,full_name,sport_type,sport_catalogue_id,membership_number,category,status,identity_review_status"\)/);
});

test("editing a member restores and persists the selected sport catalogue entry", () => {
  assert.match(adminPage, /setMemberSportCatalogueId\(item\.sport_catalogue_id \?\? ""\)/);
  assert.match(memberApi, /"sport_type" in input \|\| "sport_catalogue_id" in input/);
  assert.match(memberApi, /resolveSportCatalogueSelection\([\s\S]*?input\.sport_catalogue_id[\s\S]*?sportType/);
  assert.match(memberApi, /updates\.sport_catalogue_id = catalogue\.id/);
});

test("member creation keeps the created record selected when supplemental data or document upload fails", () => {
  assert.match(memberApi, /privateProfileSaved = false/);
  assert.match(memberApi, /\{ member: data, privateProfileSaved, warning \}/);
  assert.match(adminPage, /setEditingMemberId\(createdMemberId\)/);
  assert.match(adminPage, /followUpWarnings\.length/);
  assert.match(adminPage, /دوباره ثبت عضو نکنید/);
});
