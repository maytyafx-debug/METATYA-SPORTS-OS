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
