import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const migration = readFileSync(new URL("../supabase/migrations/20261227190000_consent_gated_public_athlete_directory.sql", import.meta.url), "utf8");
const api = readFileSync(new URL("../app/api/public/sports-members/route.ts", import.meta.url), "utf8");
const page = readFileSync(new URL("../app/directory/public-athlete-directory.tsx", import.meta.url), "utf8");
const adminApi = readFileSync(new URL("../app/api/sports/members/route.ts", import.meta.url), "utf8");

test("public athlete directory is gated by tenant, active membership, verified identity and signed name consent", () => {
  assert.match(migration, /t\.slug=trim\(coalesce\(p_tenant_slug,''\)\)/);
  assert.match(migration, /t\.status='active'/);
  assert.match(migration, /m\.status='active'/);
  assert.match(migration, /m\.identity_review_status='verified'/);
  assert.match(migration, /m\.membership_activated_at IS NOT NULL/);
  assert.match(migration, /has_active_member_media_consent\(m\.tenant_id,m\.id,'public_name'\)/);
  assert.match(migration, /LIMIT 500/);
  assert.match(migration, /GRANT EXECUTE ON FUNCTION public\.get_public_sports_member_directory\(text\) TO anon,authenticated/);
});

test("public endpoint exposes only the approved display name and sport type without caching", () => {
  assert.match(api, /get_public_sports_member_directory/);
  assert.match(api, /Cache-Control.*no-store/);
  assert.match(api, /display_name: member\.display_name/);
  assert.match(api, /sport_type: member\.sport_type/);
  assert.doesNotMatch(api, /membership_number|contact_phone|county|birth_date|identity_document/);
});

test("public directory UI does not render private member fields", () => {
  assert.match(page, /member\.display_name/);
  assert.match(page, /member\.sport_type/);
  assert.doesNotMatch(page, /membership_number|contact_phone|county|birth_date|identity_document/);
});

test("internal county lookup uses one tenant-scoped manager-only RPC", () => {
  assert.match(migration, /CREATE OR REPLACE FUNCTION public\\.list_sports_member_private_counties\\(p_tenant_id uuid\\)/);
  assert.match(migration, /tm\\.role IN \\('owner','admin'\\)/);
  assert.match(migration, /GRANT EXECUTE ON FUNCTION public\\.list_sports_member_private_counties\\(uuid\\) TO authenticated/);
  assert.match(adminApi, /list_sports_member_private_counties/);
  assert.doesNotMatch(adminApi, /Promise\\.all\\(\\(data \\?\\? \\[\\]\\)\\.map/);
});

test("internal county data remains manager-only and private", () => {
  assert.match(adminApi, /include_private_counties/);
  assert.match(adminApi, /owner.*admin/);
  assert.match(adminApi, /private, no-store/);
});
