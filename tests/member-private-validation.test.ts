import assert from "node:assert/strict";
import test from "node:test";
import { parseMemberPrivatePayload } from "../lib/security/member-private-validation.ts";

test("accepts normalized private member fields", () => {
  assert.deepEqual(parseMemberPrivatePayload({ phone: " +989120000000 ", birth_date: "2000-02-29" }), {
    phone: "+989120000000", birth_date: "2000-02-29",
  });
  assert.deepEqual(parseMemberPrivatePayload({ phone: null, birth_date: null }), { phone: null, birth_date: null });
});

test("rejects unknown fields, malformed phones and impossible dates", () => {
  assert.equal(parseMemberPrivatePayload({ phone: "123", birth_date: "2001-02-29" }), null);
  assert.equal(parseMemberPrivatePayload({ phone: "x", birth_date: null }), null);
  assert.equal(parseMemberPrivatePayload({ phone: "123", birth_date: null, tenant_id: "foreign" }), null);
  assert.equal(parseMemberPrivatePayload({ phone: 123, birth_date: null }), null);
});
