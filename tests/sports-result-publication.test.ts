import assert from "node:assert/strict";
import test from "node:test";
import { canPublishResults, canUpdateResult } from "../lib/tenancy/permissions.ts";

test("only tenant owners and admins can publish or void official results", () => {
  for (const role of ["owner", "admin"]) {
    assert.equal(canPublishResults(role), true);
    assert.equal(canUpdateResult(role), true);
  }
  for (const role of ["referee", "coach", "staff", "member", "unknown", ""]) {
    assert.equal(canPublishResults(role), false);
  }
  assert.equal(canUpdateResult("referee"), false);
});

test("publication capability is not implied by result creation", () => {
  assert.equal(canPublishResults("referee"), false);
});
