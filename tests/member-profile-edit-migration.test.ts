import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";

const migration = readFileSync(
  new URL("../supabase/migrations/20261228140000_member_profile_edit_compatibility.sql", import.meta.url),
  "utf8",
);

test("member edit compatibility migration restores audited reason column and permission", () => {
  assert.match(migration, /ADD COLUMN IF NOT EXISTS change_reason text/);
  assert.match(migration, /enforce_sports_member_change_reason/);
  assert.match(migration, /GRANT UPDATE \(change_reason\).*TO authenticated/);
  assert.doesNotMatch(migration, /\bDROP\s+TABLE\b|\bDELETE\s+FROM\b/i);
});
