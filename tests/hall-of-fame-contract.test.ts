import test from "node:test";
import assert from "node:assert/strict";
import { hasValidHallOfFameConsent, isTenantHallOfFameObjectPath } from "../lib/sports/hall-of-fame.ts";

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

test("Hall of Fame object paths must be tenant-scoped and use generated file names", () => {
  assert.equal(isTenantHallOfFameObjectPath(null, tenantId), true);
  assert.equal(isTenantHallOfFameObjectPath(`${tenantId}/hall-of-fame/123e4567-e89b-12d3-a456-426614174000.jpg`, tenantId), true);
  assert.equal(isTenantHallOfFameObjectPath(`other-tenant/hall-of-fame/123e4567-e89b-12d3-a456-426614174000.jpg`, tenantId), false);
  assert.equal(isTenantHallOfFameObjectPath(`${tenantId}/hall-of-fame/../../private.pdf`, tenantId), false);
});

import { readFileSync } from "node:fs";

const publicRouteSource = readFileSync(
  new URL("../app/api/sports/hall-of-fame/route.ts", import.meta.url),
  "utf8",
);

test("public Hall of Fame API uses the server-only client", () => {
  assert.match(publicRouteSource, /createSupabaseAdminClient/);
  assert.doesNotMatch(publicRouteSource, /createSupabasePublicClient/);
});
