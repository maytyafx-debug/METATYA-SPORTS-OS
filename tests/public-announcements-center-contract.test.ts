import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const managerPage = readFileSync(new URL("../app/announcements/page.tsx", import.meta.url), "utf8");
const publicFeed = readFileSync(new URL("../app/portal/public-feed.tsx", import.meta.url), "utf8");
const detailPage = readFileSync(new URL("../app/news/[id]/page.tsx", import.meta.url), "utf8");
const migration = readFileSync(new URL("../supabase/migrations/20261228010000_public_announcement_detail_rpc.sql", import.meta.url), "utf8");
const managerPermissions = readFileSync(new URL("../supabase/migrations/20261228020000_announcement_manager_edit_delete_rls.sql", import.meta.url), "utf8");
const managerApi = readFileSync(new URL("../app/api/sports/announcements/route.ts", import.meta.url), "utf8");
const imageApi = readFileSync(new URL("../app/api/sports/announcements/image/route.ts", import.meta.url), "utf8");
const publicFeedApi = readFileSync(new URL("../app/api/public/sports-feed/route.ts", import.meta.url), "utf8");
const publicDetailPage = readFileSync(new URL("../app/news/[id]/page.tsx", import.meta.url), "utf8");

test("announcement manager supports editing, scheduling, filtering and safe draft deletion", () => {
  assert.match(managerPage, /method: "PATCH"/);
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

test("announcement drafts persist before image upload and remain recoverable on upload failure", () => {
  assert.match(managerPage, /\/api\/sports\/announcements\/image/);
  assert.doesNotMatch(managerPage, /storage\.from\(announcementImageBucket\)\.upload/);
  assert.match(imageApi, /sports-announcement-images/);
  assert.match(imageApi, /createSupabaseAdminClient/);
  assert.match(imageApi, /resolveTenant/);
  assert.match(imageApi, /uuid\.test\(context\.tenantId\)/);
  assert.match(managerPage, /tenantUuid\.test\(tenantId\)/);
  assert.match(managerPage, /نام سازمان نباید به‌جای شناسه UUID ارسال شود/);
  assert.match(imageApi, /canManageMemberships/);
  assert.match(imageApi, /file\.size > maxFileSize/);
  assert.match(imageApi, /\.update\(\{ image_path:/);
  assert.match(managerPage, /imageFile\.size > 5 \* 1024 \* 1024/);
  assert.match(managerPage, /setItems\(\(current\) => \[payload\.announcement/);
  assert.match(managerPage, /const prefix = wasEditing \? "ویرایش متن ذخیره نشد؛ " : "پیش‌نویس متن ذخیره شد؛ "/);
  assert.match(managerPage, /if \(savedId\)[\s\S]*await load\(tenantId\)/);
  assert.match(managerPage, /image_path: imagePath/);
  assert.match(managerApi, /code === "42501"/);
  assert.match(managerApi, /code === "42703"/);
  assert.match(managerApi, /imagePath\.startsWith\(context\.tenantId \+ "\/" \+ input\.id/);
  assert.match(managerApi, /\.select\(columns \+ \(imagePath \? ",image_path" : ""\)\)/);
});

test("announcement image storage is private, tenant-scoped and limited to five megabytes", () => {
  const imageMigration = readFileSync(new URL("../supabase/migrations/20261228150000_sports_announcements_edit_and_images.sql", import.meta.url), "utf8");
  assert.match(imageMigration, /ADD COLUMN IF NOT EXISTS image_path text/);
  assert.match(imageMigration, /sports-announcement-images', 'sports-announcement-images', false, 5242880/);
  assert.match(imageMigration, /sports_announcement_images_manager_insert/);
  assert.match(imageMigration, /sports_announcement_images_public_select/);
  assert.match(imageMigration, /get_public_sports_announcements_full/);
  assert.match(imageMigration, /get_public_sports_announcement_detail_v2/);
  assert.match(imageMigration, /GRANT UPDATE \(title, summary, body, category, starts_at, expires_at, image_path, updated_at\)/);
  assert.doesNotMatch(imageMigration, /DROP TABLE|DELETE FROM/i);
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

const serviceWorker = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");
const manifest = readFileSync(new URL("../public/manifest.webmanifest", import.meta.url), "utf8");

test("PWA uses the federation background and a non-caching installable service worker", () => {
  assert.match(manifest, /"background_color": "#0a100d"/);
  assert.match(manifest, /"theme_color": "#0a100d"/);
  assert.match(manifest, /"sizes": "192x192"/);
  assert.match(manifest, /"sizes": "512x512"/);
  assert.match(serviceWorker, /addEventListener\("fetch"/);
  assert.match(serviceWorker, /event\.respondWith\(fetch\(request\)\)/);
  assert.doesNotMatch(serviceWorker, /caches\.open|cache\.put|cache\.add/i);
});

test("public content remains readable on the current legacy database schema", () => {
  assert.match(publicFeedApi, /get_public_sports_announcements/);
  assert.match(publicFeedApi, /legacyAnnouncements/);
  assert.match(publicFeedApi, /get_public_sports_feed/);
  assert.match(managerApi, /baseColumns \+ ",image_path"/);
  assert.match(managerApi, /select\(baseColumns\)/);
  assert.match(publicDetailPage, /createSupabaseAdminClient/);
  assert.match(publicDetailPage, /\.eq\(\"tenant_id\", tenant\.id\)/);
  assert.match(publicDetailPage, /\.eq\(\"is_public\", true\)/);
  assert.match(publicDetailPage, /announcement\.expires_at/);
});
