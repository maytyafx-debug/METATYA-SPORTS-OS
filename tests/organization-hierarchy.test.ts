import test from "node:test";
import assert from "node:assert/strict";
import { createsOrganizationCycle } from "../lib/admin-support/organization-hierarchy.ts";

test("rejects a direct descendant as the proposed parent", () => {
  const parents = new Map<string, string | null>([
    ["root", null],
    ["child", "root"],
  ]);
  assert.equal(createsOrganizationCycle("child", "root", parents), true);
});

test("rejects a deeper descendant as the proposed parent", () => {
  const parents = new Map<string, string | null>([
    ["root", null],
    ["child", "root"],
    ["grandchild", "child"],
  ]);
  assert.equal(createsOrganizationCycle("grandchild", "root", parents), true);
});

test("allows a parent outside the edited unit subtree", () => {
  const parents = new Map<string, string | null>([
    ["root-a", null],
    ["root-b", null],
    ["child-a", "root-a"],
  ]);
  assert.equal(createsOrganizationCycle("root-b", "root-a", parents), false);
});

test("rejects a chain that already contains a cycle", () => {
  const parents = new Map<string, string | null>([
    ["a", "b"],
    ["b", "a"],
  ]);
  assert.equal(createsOrganizationCycle("a", "unit-x", parents), true);
});
