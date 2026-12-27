import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const migration = readFileSync(new URL("../supabase/migrations/20261227190000_consent_gated_public_athlete_directory.sql", import.meta.url), "utf8");
const api = readFileSync(new URL("../app/api/public/sports-members/route.ts", import.meta.url), "utf8");
const page = readFileSync(new URL("../app/directory/public-athlete-directory.tsx", import.meta.url), "utf8");
const adminApi = readFileSync(new URL("../app/api/sports/members/route.ts", import.meta.url), "utf8");

test("public athlete directory is gated by tenant, active membership, verified identity and signed name consent", () => {
  for (const fragment of [
    "t.slug=trim(coalesce(p_tenant_slug,''))",
    "t.status='active'",
    "m.status='active'",
    "m.identity_review_status='verified'",
    "m.membership_activated_at IS NOT NULL",
    "has_active_member_media_consent(m.tenant_id,m.id,'public_name')",
    "LIMIT 500",
    "GRANT EXECUTE ON FUNCTION public.get_public_sports_member_directory(text) TO anon,authenticated",
  ]) assert.ok(migration.includes(fragment), fragment);
});

test("public endpoint exposes only the approved display name and sport type without caching", () => {
  assert.ok(api.includes("get_public_sports_member_directory"));
  assert.ok(api.includes("no-store"));
  assert.ok(api.includes("display_name: member.display_name"));
  assert.ok(api.includes("sport_type: member.sport_type"));
  for (const privateField of ["membership_number", "contact_phone", "county", "birth_date", "identity_document"]) {
    assert.ok(!api.includes(privateField), privateField);
  }
});

test("public directory UI does not render private member fields", () => {
  assert.ok(page.includes("member.display_name"));
  assert.ok(page.includes("member.sport_type"));
  for (const privateField of ["membership_number", "contact_phone", "county", "birth_date", "identity_document"]) {
    assert.ok(!page.includes(privateField), privateField);
  }
});

test("internal county lookup uses one tenant-scoped manager-only RPC", () => {
  assert.ok(migration.includes("CREATE OR REPLACE FUNCTION public.list_sports_member_private_counties(p_tenant_id uuid)"));
  assert.ok(migration.includes("tm.role IN ('owner','admin')"));
  assert.ok(migration.includes("GRANT EXECUTE ON FUNCTION public.list_sports_member_private_counties(uuid) TO authenticated"));
  assert.ok(adminApi.includes("list_sports_member_private_counties"));
  assert.ok(!adminApi.includes("Promise.all((data ?? []).map"));
});

test("internal county data remains manager-only and private", () => {
  assert.ok(adminApi.includes("include_private_counties"));
  assert.ok(adminApi.includes('"owner", "admin"'));
  assert.ok(adminApi.includes("private, no-store"));
});
