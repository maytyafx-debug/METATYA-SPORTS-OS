import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import { hasValidHallOfFameConsent, isTenantHallOfFameObjectPath, isValidHallOfFameDateOnly } from "../lib/sports/hall-of-fame.ts";

const tenantId = "18dbd7e2-bdb1-4a82-b742-b1c6b2e0128c";

test("adult publication requires explicit consent", () => {
  assert.equal(hasValidHallOfFameConsent(true, false, false), true);
  assert.equal(hasValidHallOfFameConsent(false, false, false), false);
});

test("minor publication requires both consent and guardian confirmation", () => {
  assert.equal(hasValidHallOfFameConsent(true, true, false), false);
  assert.equal(hasValidHallOfFameConsent(false, true, true), false);
  assert.equal(hasValidHallOfFameConsent(true, true, true), true);
});

test("achievement date validation rejects impossible calendar dates", () => {
  assert.equal(isValidHallOfFameDateOnly("2026-11-26"), true);
  assert.equal(isValidHallOfFameDateOnly("2024-02-29"), true);
  assert.equal(isValidHallOfFameDateOnly("2025-02-29"), false);
  assert.equal(isValidHallOfFameDateOnly("2026-02-31"), false);
  assert.equal(isValidHallOfFameDateOnly("2026-13-01"), false);
  assert.equal(isValidHallOfFameDateOnly("2026-2-01"), false);
  assert.equal(isValidHallOfFameDateOnly("not-a-date"), false);
});

test("Hall of Fame object paths must be tenant-scoped and use generated file names", () => {
  assert.equal(isTenantHallOfFameObjectPath(null, tenantId), true);
  assert.equal(isTenantHallOfFameObjectPath(`${tenantId}/hall-of-fame/123e4567-e89b-12d3-a456-426614174000.jpg`, tenantId), true);
  assert.equal(isTenantHallOfFameObjectPath(`other-tenant/hall-of-fame/123e4567-e89b-12d3-a456-426614174000.jpg`, tenantId), false);
  assert.equal(isTenantHallOfFameObjectPath(`${tenantId}/hall-of-fame/../../private.pdf`, tenantId), false);
});

const publicRouteSource = readFileSync(
  new URL("../app/api/sports/hall-of-fame/route.ts", import.meta.url),
  "utf8",
);
const managerRouteSource = readFileSync(
  new URL("../app/api/sports/hall-of-fame/manage/route.ts", import.meta.url),
  "utf8",
);
const approvalRouteSource = readFileSync(
  new URL("../app/api/sports/hall-of-fame/[id]/route.ts", import.meta.url),
  "utf8",
);
const uploadRouteSource = readFileSync(
  new URL("../app/api/sports/hall-of-fame/upload/route.ts", import.meta.url),
  "utf8",
);

test("Hall of Fame APIs use public RLS and authenticated tenant-scoped RLS without service-role access", () => {
  assert.match(publicRouteSource, /createSupabasePublicClient/);
  assert.match(publicRouteSource, /SPORTS_PUBLIC_TENANT_ID/);
  assert.doesNotMatch(publicRouteSource, /createSupabaseAdminClient/);
  for (const source of [managerRouteSource, approvalRouteSource]) {
    assert.match(source, /context\.supabase/);
    assert.doesNotMatch(source, /createSupabaseAdminClient/);
  }
  assert.match(uploadRouteSource, /context\.supabase/);
  for (const source of [publicRouteSource, managerRouteSource, approvalRouteSource, uploadRouteSource]) {
    assert.doesNotMatch(source, /SUPABASE_SERVICE_ROLE_KEY|createSupabaseAdminClient/);
  }
});


const storageMigrationSource = readFileSync(
  new URL("../supabase/migrations/20261125093159_sports_honors_storage.sql", import.meta.url),
  "utf8",
);
const imagePolicyMigrationSource = readFileSync(
  new URL("../supabase/migrations/20261207100000_sports_hall_of_fame_storage_public_read.sql", import.meta.url),
  "utf8",
);

test("Hall of Fame uploads are tenant-scoped, bounded, and stored in a private bucket", () => {
  assert.match(uploadRouteSource, /canManageMemberships\(context\.role\)/);
  assert.match(uploadRouteSource, /MAX_BYTES\s*=\s*8\s*\*\s*1024\s*\*\s*1024/);
  assert.match(uploadRouteSource, /crypto\.randomUUID\(\)/);
  assert.match(uploadRouteSource, /context\.tenantId\s*\+\s*["']\/hall-of-fame\//);
  assert.match(uploadRouteSource, /upsert:\s*false/);
  assert.match(storageMigrationSource, /'sports-honors',[\s\S]*?false/);
  assert.match(storageMigrationSource, /sports_honors_media_manager_insert/);
  assert.match(storageMigrationSource, /sports_tenant_memberships/);
});

test("public image authorization reads only approved, consent-cleared current Hall of Fame records", () => {
  assert.match(imagePolicyMigrationSource, /FROM public\.sports_hall_of_fame h/);
  assert.match(imagePolicyMigrationSource, /h\.image_url\s*=\s*p_path/);
  assert.match(imagePolicyMigrationSource, /h\.status\s*=\s*'approved'/);
  assert.match(imagePolicyMigrationSource, /h\.consent_status\s*=\s*'approved'/);
  assert.match(imagePolicyMigrationSource, /h\.guardian_consent_confirmed/);
  assert.doesNotMatch(imagePolicyMigrationSource, /FROM public\.sports_honors\s/);
});
