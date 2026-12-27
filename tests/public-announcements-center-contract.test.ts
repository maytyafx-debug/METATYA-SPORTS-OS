import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const managerPage = readFileSync(new URL("../app/announcements/page.tsx", import.meta.url), "utf8");
const publicFeed = readFileSync(new URL("../app/portal/public-feed.tsx", import.meta.url), "utf8");
const detailPage = readFileSync(new URL("../app/news/[id]/page.tsx", import.meta.url), "utf8");
const migration = readFileSync(new URL("../supabase/migrations/20261228010000_public_announcement_detail_rpc.sql", import.meta.url), "utf8");
const managerPermissions = readFileSync(new URL("../supabase/migrations/20261228020000_announcement_manager_edit_delete_rls.sql", import.meta.url), "utf8");
const managerApi = readFileSync(new URL("../app/api/sports/announcements/route.ts", import.meta.url), "utf8");

test("announcement manager supports editing, scheduling, filtering and safe draft deletion", () => {
  assert.match(managerPage, /action: "update"/);
  assert.match(managerPage, /starts_at: startsAtIso/);
  assert.match(managerPage, /expires_at: expiresAtIso/);
  assert.match(managerPage, /categoryFilter/);
  assert.match(managerPage, /statusFilter/);
  assert.match(managerPage, /removeDraft/);
  assert.match(managerPage, /new AbortController\(\)/);
  assert.match(managerPage, /controller\.abort\(\)/);
  assert.match(managerApi, /\.eq\("is_public",\s*false\)/);
  assert.match(managerApi, /\.eq\("tenant_id", context\.tenantId\)/);
  assert.match(managerApi, /updated_at: new Date\(\)\.toISOString\(\)/);
  assert.match(managerPermissions, /FOR UPDATE TO authenticated/);
  assert.match(managerPermissions, /FOR DELETE TO authenticated/);
  assert.match(managerPermissions, /is_public = false/);
  assert.match(managerPermissions, /GRANT UPDATE \(title, summary, body, category, starts_at, expires_at, updated_at\)/);
  assert.match(managerPermissions, /GRANT DELETE ON public\.sports_public_announcements TO authenticated/);
  assert.doesNotMatch(managerPermissions, /GRANT UPDATE ON public\.sports_public_announcements TO authenticated/);
});

test("public news cards open full article pages and preserve publication metadata", () => {
  assert.match(publicFeed, /href=\{["']\/news\/["'] \+ item\.id\}/);
  assert.match(publicFeed, /formatSportsDateTime\(item\.published_at\)/);
  assert.match(detailPage, /get_public_sports_announcement_detail/);
  assert.match(detailPage, /notFound\(\)/);
  assert.match(detailPage, /announcement\.body/);
});

test("public article detail RPC returns only published content in its visibility window", () => {
  assert.match(migration, /SECURITY DEFINER/);
  assert.match(migration, /SET search_path = pg_catalog, public/);
  assert.match(migration, /a\.is_public = true/);
  assert.match(migration, /a\.published_at IS NOT NULL/);
  assert.match(migration, /a\.starts_at IS NULL OR a\.starts_at <= now\(\)/);
  assert.match(migration, /a\.expires_at IS NULL OR a\.expires_at > now\(\)/);
  assert.match(migration, /t\.slug = trim\(coalesce\(p_tenant_slug, ''\)\)/);
  assert.match(migration, /REVOKE ALL ON FUNCTION/);
  assert.match(migration, /GRANT EXECUTE ON FUNCTION/);
});
