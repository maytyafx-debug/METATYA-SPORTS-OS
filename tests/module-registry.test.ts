import assert from "node:assert/strict";
import testCase from "node:test";
import { getSportsModule, SPORTS_MODULES } from "../lib/platform/module-registry.ts";

testCase("module registry has unique stable keys and feature flags", () => {
  const keys = SPORTS_MODULES.map((module) => module.key);
  const flags = SPORTS_MODULES.map((module) => module.featureFlag);

  assert.equal(new Set(keys).size, keys.length);
  assert.equal(new Set(flags).size, flags.length);
  for (const module of SPORTS_MODULES) {
    assert.match(module.key, /^[a-z][a-z0-9-]*$/);
    assert.match(module.featureFlag, /^sports\.module\.[a-z][a-z0-9-]*$/);
    assert.equal(module.coreContractVersion, 1);
    assert.equal(module.scope, "organization");
  }
});

testCase("all roadmap modules remain disabled until separately authorized", () => {
  for (const module of SPORTS_MODULES) {
    assert.equal(module.enabledByDefault, false);
    assert.equal(module.lifecycle, "planned");
  }
});

testCase("module lookup returns only registered modules", () => {
  assert.equal(getSportsModule("coaches")?.title, "بانک اطلاعات مربیان");
  assert.equal(getSportsModule("sponsorship"), undefined);
  assert.equal(getSportsModule("../admin"), undefined);
});
