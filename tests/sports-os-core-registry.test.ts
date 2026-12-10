import assert from "node:assert/strict";
import test from "node:test";
import { coreModules, sportDomains, sportModuleAreas } from "../lib/sports-os/core-registry.ts";

test("central registry contains exactly fifteen uniquely keyed modules", () => {
  assert.equal(coreModules.length, 15);
  const ids = coreModules.map((module) => module.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const module of coreModules) {
    assert.ok(module.title.trim().length > 0);
    assert.ok(module.englishTitle.trim().length > 0);
    assert.equal(module.shared, true);
  }
});

test("initial sport domains are shooting, football, and volleyball", () => {
  assert.deepEqual(sportDomains.map((sport) => sport.id), ["shooting", "football", "volleyball"]);
  assert.deepEqual(sportDomains.map((sport) => sport.sequence), [1, 2, 3]);
  assert.equal(new Set(sportDomains.map((sport) => sport.route)).size, sportDomains.length);
});

test("sport module areas are unique and operational claims remain unverified", () => {
  assert.ok(sportModuleAreas.length >= 15);
  assert.equal(new Set(sportModuleAreas).size, sportModuleAreas.length);
  assert.ok(coreModules.every((module) => module.verification === "not_verified"));
});
