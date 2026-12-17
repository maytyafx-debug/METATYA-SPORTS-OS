import assert from "node:assert/strict";
import testCase from "node:test";
import { canActivateSportsModule, getSportsModule, SPORTS_MODULES } from "../lib/platform/module-registry.ts";

testCase("module registry has unique stable keys and feature flags", () => {
  const keys = SPORTS_MODULES.map((entry) => entry.key);
  const flags = SPORTS_MODULES.map((entry) => entry.featureFlag);

  assert.equal(new Set(keys).size, keys.length);
  assert.equal(new Set(flags).size, flags.length);
  for (const entry of SPORTS_MODULES) {
    assert.match(entry.key, /^[a-z][a-z0-9-]*$/);
    assert.match(entry.featureFlag, /^sports\.module\.[a-z][a-z0-9-]*$/);
    assert.equal(entry.coreContractVersion, 1);
    assert.equal(entry.scope, "organization");
  }
});

testCase("implemented shared modules are available for activation", () => {
  for (const entry of SPORTS_MODULES) {
    assert.equal(entry.enabledByDefault, false);
    if (["organization", "coaches", "referees", "competitions", "training", "team-assignments", "announcements", "honors", "board", "facilities", "reports"].includes(entry.key)) {
      assert.equal(entry.lifecycle, "available");
      assert.equal(canActivateSportsModule(entry), true);
    } else {
      assert.equal(entry.lifecycle, "planned");
      assert.equal(canActivateSportsModule(entry), false);
    }
    if (entry.key === "competitions") assert.equal(entry.routePath, "/admin/competitions");
    if (entry.key === "board") assert.equal(entry.routePath, "/admin/board");
  }
});

testCase("module lookup returns only registered modules", () => {
  assert.equal(getSportsModule("coaches")?.title, "بانک اطلاعات مربیان");
  assert.equal(getSportsModule("training")?.key, "training");
  assert.equal(getSportsModule("sponsorship"), undefined);
  assert.equal(getSportsModule("hall-of-fame"), undefined);
  const honorsModule = getSportsModule("honors");
  assert.ok(honorsModule && "routePath" in honorsModule);
  if (honorsModule && "routePath" in honorsModule) assert.equal(honorsModule.routePath, "/honors");
  assert.equal(getSportsModule("../admin"), undefined);
});
