import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";

const publicFeedApi = readFileSync(
  new URL("../app/api/public/sports-feed/route.ts", import.meta.url),
  "utf8",
);
const publicFeedUi = readFileSync(
  new URL("../app/portal/public-feed.tsx", import.meta.url),
  "utf8",
);
const announcementMigration = readFileSync(
  new URL("../supabase/migrations/20261231120000_public_announcements_full_content.sql", import.meta.url),
  "utf8",
);

test("public news API requests the full-content RPC and signs private announcement images", () => {
  assert.match(publicFeedApi, /get_public_sports_announcements_v3/);
  assert.match(publicFeedApi, /sports-announcement-images/);
  assert.match(publicFeedApi, /image_url:/);
});

test("public news cards render complete body text and optional image", () => {
  assert.match(publicFeedUi, /body\?: string \| null/);
  assert.match(publicFeedUi, /image_url\?: string \| null/);
  assert.match(publicFeedUi, /item\.image_url && <Image/);
  assert.match(publicFeedUi, /item\.body &&/);
});

test("public announcement RPC exposes full body and keeps publication visibility rules", () => {
  assert.match(announcementMigration, /get_public_sports_announcements_v3/);
  assert.match(announcementMigration, /summary text,[\s\S]*body text,[\s\S]*image_path text/);
  assert.match(announcementMigration, /a\.is_public=true/);
  assert.match(announcementMigration, /a\.published_at IS NOT NULL/);
  assert.match(announcementMigration, /a\.expires_at IS NULL OR a\.expires_at>now\(\)/);
});

test("public feed requests are deduplicated and briefly cached across portal sections", () => {
  assert.match(publicFeedUi, /publicFeedInFlight/);
  assert.match(publicFeedUi, /expiresAt: Date\.now\(\) \+ 30_000/);
  assert.match(publicFeedUi, /loadPublicFeed\(\)/);
});
