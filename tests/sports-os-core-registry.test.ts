import assert from "node:assert/strict";
import test from "node:test";
import { coreModules, sportDomains, sportModuleAreas } from "../lib/sports-os/core-registry.ts";
import { sportModuleBlueprints } from "../lib/sports-os/module-blueprints.ts";

test("central registry contains exactly fifteen uniquely keyed modules", () => {
  assert.equal(coreModules.length, 15);
  const ids = coreModules.map((entry) => entry.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const entry of coreModules) {
    assert.ok(entry.title.trim().length > 0);
    assert.ok(entry.englishTitle.trim().length > 0);
    assert.equal(entry.shared, true);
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
  assert.ok(coreModules.every((entry) => entry.verification === "not_verified"));
});

test("every sport module area has one complete functional blueprint", () => {
  assert.equal(sportModuleBlueprints.length, sportModuleAreas.length);
  assert.deepEqual(
    [...sportModuleBlueprints.map((blueprint) => blueprint.id)].sort(),
    [...sportModuleAreas].sort(),
  );
  assert.equal(new Set(sportModuleBlueprints.map((blueprint) => blueprint.id)).size, sportModuleBlueprints.length);
  for (const blueprint of sportModuleBlueprints) {
    assert.ok(blueprint.purpose.trim().length > 20);
    assert.ok(blueprint.records.length >= 3);
    assert.ok(blueprint.workflow.length >= 3);
    assert.ok(blueprint.integrations.length >= 2);
    assert.ok(blueprint.acceptance.length >= 2);
  }
});
