import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";

const memberApi = readFileSync(new URL("../app/api/sports/members/route.ts", import.meta.url), "utf8");
const adminPage = readFileSync(new URL("../app/admin/page.tsx", import.meta.url), "utf8");

test("member list and create responses include the sport catalogue identity", () => {
  assert.match(memberApi, /select\("id,full_name,sport_type,sport_catalogue_id,membership_number,category,status,identity_review_status/);
  assert.match(memberApi, /select\("id,full_name,sport_type,sport_catalogue_id,membership_number,category,status"\)/);
});

test("editing a member restores and persists the selected sport catalogue entry", () => {
  assert.match(adminPage, /setMemberSportCatalogueId\(item\.sport_catalogue_id \?\? ""\)/);
  assert.match(memberApi, /"sport_type" in input \|\| "sport_catalogue_id" in input/);
  assert.match(memberApi, /resolveSportCatalogueSelection\([\s\S]*?input\.sport_catalogue_id[\s\S]*?sportType/);
  assert.match(memberApi, /updates\.sport_catalogue_id = catalogue\.id/);
});


test("member edits require and clearly report the audited change-reason column", () => {
  assert.match(memberApi, /updates\.change_reason = "ویرایش پرونده از پنل مدیریت"/);
  assert.match(memberApi, /missingAuditColumn/);
  assert.match(memberApi, /مهاجرت تکمیلی پرونده اعضا/);
});

test("result review lifecycle remains available when only optional image/category columns are absent", () => {
  const resultApi = readFileSync(new URL("../app/api/sports/results/route.ts", import.meta.url), "utf8");
  assert.match(resultApi, /Retry with the lifecycle contract/);
  assert.match(resultApi, /approval_status,reviewed_at,reviewed_by,review_reason/);
  assert.match(resultApi, /category_label: null/);
  assert.match(resultApi, /result_image_url: null/);
});
