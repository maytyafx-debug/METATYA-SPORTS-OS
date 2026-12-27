import assert from "node:assert/strict";
import test from "node:test";
import { hasMarketplaceCapability } from "../lib/marketplace/permissions.ts";

test("public_athlete receives only athlete-side marketplace capabilities", () => {
  assert.equal(hasMarketplaceCapability("public_athlete", "marketplace:profile:create"), true);
  assert.equal(hasMarketplaceCapability("public_athlete", "marketplace:profile:update"), true);
  assert.equal(hasMarketplaceCapability("public_athlete", "marketplace:contracts:read"), true);
  assert.equal(hasMarketplaceCapability("public_athlete", "marketplace:sponsorship:request"), false);
  assert.equal(hasMarketplaceCapability("public_athlete", "marketplace:sponsor:register"), false);
});

test("verified sponsor role receives sponsor-side capabilities", () => {
  assert.equal(hasMarketplaceCapability("sponsor", "marketplace:athletes:discover"), true);
  assert.equal(hasMarketplaceCapability("sponsor", "marketplace:sponsor:register"), true);
  assert.equal(hasMarketplaceCapability("sponsor", "marketplace:sponsorship:request"), true);
  assert.equal(hasMarketplaceCapability("sponsor", "marketplace:profile:create"), false);
});

test("unknown and tenant-only roles are denied marketplace capabilities", () => {
  assert.equal(hasMarketplaceCapability("owner", "marketplace:sponsorship:request"), false);
  assert.equal(hasMarketplaceCapability("admin", "marketplace:profile:publish"), false);
  assert.equal(hasMarketplaceCapability("", "marketplace:athletes:discover"), false);
});
