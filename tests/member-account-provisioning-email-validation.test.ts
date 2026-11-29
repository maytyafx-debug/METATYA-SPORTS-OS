import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const route = readFileSync(
  "app/api/sports/member-accounts/provision/route.ts",
  "utf8",
);

test("member invitation route keeps the standard email validation expression", () => {
  assert.ok(route.includes(String.raw`const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;`));
});

test("email validation accepts common valid addresses and rejects malformed ones", () => {
  const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  for (const value of ["athlete@example.com", "first.last+club@example.org"]) {
    assert.equal(email.test(value), true, value);
  }
  for (const value of ["bad@", "@example.com", "athlete@example", "athlete example@example.com"]) {
    assert.equal(email.test(value), false, value);
  }
});

test("existing member-account links are checked before sending an invitation", () => {
  const preflight = route.indexOf("Check the member-to-account uniqueness boundary");
  const invitation = route.indexOf("inviteUserByEmail");
  assert.notEqual(preflight, -1);
  assert.notEqual(invitation, -1);
  assert.ok(preflight < invitation);
});

test("account provisioning uses an invitation rather than caller-asserted email verification", () => {
  assert.match(route, /inviteUserByEmail/);
  assert.doesNotMatch(route, /email_confirm\s*:\s*true/);
  assert.doesNotMatch(route, /email_ownership_confirmed/);
  assert.doesNotMatch(route, /password\s*:/);
});

test("ordinary provisioning failures never hard-delete an Auth identity", () => {
  assert.doesNotMatch(route, /auth\.admin\.deleteUser/);
});

test("new membership remains invited and is not activated by the request", () => {
  assert.match(route, /role:\s*"member",\s*status:\s*"invited"/);
  assert.match(route, /state:\s*"invited"/);
});

test("provisioning persists the member-account link after membership handling", () => {
  const membership = route.indexOf('from("sports_tenant_memberships")');
  const linkWrite = route.indexOf('from("sports_member_accounts").insert');
  const success = route.indexOf('state: "invited"');
  assert.notEqual(membership, -1);
  assert.notEqual(linkWrite, -1);
  assert.notEqual(success, -1);
  assert.ok(membership < linkWrite);
  assert.ok(linkWrite < success);
});

test("provisioning never overwrites a user link to a different member", () => {
  assert.match(route, /existingUserLink\.member_id !== memberId/);
  assert.match(route, /state: "needs_review"/);
});
