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
const publicResultsPage = readFileSync(
  new URL("../app/portal/results/page.tsx", import.meta.url),
  "utf8",
);
const publicPortalPage = readFileSync(
  new URL("../app/portal/page.tsx", import.meta.url),
  "utf8",
);

test("public news API requests the full-content RPC and signs private announcement images", () => {
  assert.match(publicFeedApi, /get_public_sports_announcements_v3/);
  assert.match(publicFeedApi, /get_public_sports_announcements_v2/);
  assert.match(publicFeedApi, /sports_public_announcements/);
  assert.match(publicFeedApi, /sports-announcement-images/);
  assert.match(publicFeedApi, /image_url:/);
});

test("public news cards render complete body text and optional image", () => {
  assert.match(publicFeedUi, /body\?: string \| null/);
  assert.match(publicFeedUi, /image_url\?: string \| null/);
  assert.match(publicFeedUi, /item\\.image_url \\? <Image/);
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

test("latest-news dashboard cards do not discard full article body or image", () => {
  assert.match(publicFeedUi, /announcements\.slice\(0, 3\)\.map/);
  assert.match(publicFeedUi, /public-announcement-image/);
  assert.match(publicFeedUi, /public-announcement-body/);
  assert.match(publicFeedUi, /public-announcement-image-placeholder/);
});

test("announcement management exposes full text and publication metadata", () => {
  const adminPage = readFileSync(new URL("../app/announcements/page.tsx", import.meta.url), "utf8");
  assert.match(adminPage, /(?:مشاهده|نمایش) متن کامل و جزئیات/);
  assert.match(adminPage, /item\.body/);
  assert.match(adminPage, /تاریخ انتشار/);
  assert.match(adminPage, /پایان نمایش/);
});

test("dashboard news body splits on actual newline characters", () => {
  assert.match(publicFeedUi, /item\.body\.split\(\/\\r\?\\n\/\)/);
  assert.doesNotMatch(publicFeedUi, /item\.body\.split\(\/\\\\r\?\\\\n\/\)/);
});


test("all visible public news cards receive image URLs and the results center has a working route", () => {
  assert.doesNotMatch(publicFeedApi, /announcementPaths[\s\S]{0,500}\.slice\(0,\s*3\)/);
  assert.match(publicFeedApi, /announcementRows\.slice\(0,\s*10\)/);
  assert.match(publicResultsPage, /PublicSportsFeed section="results"/);
  assert.match(publicFeedUi, /item\.member_name \|\| "نام عمومی ثبت نشده"/);
  assert.match(publicPortalPage, /href="\/portal\/results"/);
});
