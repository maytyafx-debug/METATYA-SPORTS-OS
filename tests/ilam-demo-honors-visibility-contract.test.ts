import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const migration = readFileSync(
  "supabase/migrations/20261212130000_hide_ilam_honors_demo_records.sql",
  "utf8",
);

test("Ilam demo-honor visibility update is tenant- and record-scoped", () => {
  assert.match(migration, /t\.slug = 'ilam-sports-board'/);
  assert.match(migration, /h\.achievement_year = 2026/);
  assert.match(migration, /h\.title = 'قهرمانی کشور'/);
  assert.match(migration, /h\.competition_name = 'ساری'/);
  assert.match(migration, /h\.sport_type = 'تفنگ'/);
  assert.match(migration, /h\.achievement_level = 'national'/);
  assert.match(migration, /h\.title = 'قهرمانی اسیا'/);
  assert.match(migration, /h\.competition_name = 'اسیا'/);
  assert.match(migration, /h\.sport_type = 'تیراندازی'/);
  assert.match(migration, /h\.achievement_level = 'international'/);
  assert.match(migration, /lower\(btrim\(coalesce\(h\.description, ''\)\)\) IN \('تست نرم افزار', 'تست نرم‌افزار'\)/);
  assert.match(migration, /lower\(btrim\(coalesce\(h\.description, ''\)\)\) = 'تست'/);
});

test("migration only revokes public visibility and never deletes honor records", () => {
  assert.match(migration, /SET is_public = false/);
  assert.match(migration, /AND h\.is_public = true/);
  assert.doesNotMatch(migration, /\bDELETE\s+FROM\s+public\.sports_honors\b/i);
  assert.doesNotMatch(migration, /DROP\s+TABLE\s+public\.sports_honors/i);
  assert.doesNotMatch(migration, /TRUNCATE\s+public\.sports_honors/i);
});
