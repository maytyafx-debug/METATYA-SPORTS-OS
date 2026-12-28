import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const page = read("../app/announcements/page.tsx");
const route = read("../app/api/sports/announcements/route.ts");
const migration = read("../supabase/migrations/20261228150000_sports_announcements_edit_and_images.sql");
const feedMigration = read("../supabase/migrations/20261226010000_athlete_public_profiles_and_podium_feed.sql");

test("announcement drafts remain visible and editable when image upload fails", () => {
  assert.match(page, /setEditingId\(id\)/);
  assert.match(page, /setItems\(\(current\) => \[payload\.announcement/);
  assert.match(page, /پیش‌نویس ذخیره شد، اما بارگذاری تصویر انجام نشد/);
  assert.match(page, /if \(savedId\)[\s\S]*await load\(tenantId\)/);
  assert.match(page, /if \(wasEditing \|\| hasNewImage\)/);
});

test("announcement API reports safe actionable save errors and scopes writes by tenant", () => {
  assert.match(route, /code === "42501"/);
  assert.match(route, /code === "42703"/);
  assert.match(route, /\.eq\("id", input\.id\)\.eq\("tenant_id", context\.tenantId\)/);
  assert.match(route, /imagePath\.startsWith\(context\.tenantId \+ "\/" \+ input\.id/);
});

test("announcement migration adds tenant-scoped editing and private image storage", () => {
  assert.match(migration, /ADD COLUMN IF NOT EXISTS image_path text/);
  assert.match(migration, /GRANT UPDATE \(title, summary, body, category, starts_at, expires_at, image_path, updated_at\)/);
  assert.match(migration, /sports-announcement-images/);
  assert.match(migration, /sports_announcement_images_manager_insert/);
  assert.match(migration, /sports_announcement_images_public_select/);
  assert.doesNotMatch(migration, /DROP TABLE|DELETE FROM/i);
});

test("historical public feed function has a balanced dollar-quote terminator", () => {
  assert.match(feedMigration, /AS \$\$[\s\S]*?LIMIT 100;\s*\$\$;/);
});
