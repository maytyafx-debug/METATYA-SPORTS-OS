import assert from "node:assert/strict";
import { test } from "node:test";
import { decryptMemberPrivate, encryptMemberPrivate } from "../lib/security/member-private-crypto.ts";
import { base64ToPostgresBytea, postgresByteaToBase64 } from "../lib/security/member-private-bytea.ts";

test("PostgreSQL bytea hex conversion round-trips every envelope component", () => {
  const values = ["AAECAwQFBgcICQoL", "EBESExQVFhcYGRobHB0eHw==", "YWJjZGVmZ2hpamtsbW5vcA=="];
  for (const value of values) {
    const sqlBytea = base64ToPostgresBytea(value);
    assert.match(sqlBytea, /^\\\\x[0-9a-f]+$/);
    assert.equal(postgresByteaToBase64(sqlBytea), value);
  }
});

test("bytea conversion rejects malformed and empty values", () => {
  assert.throws(() => base64ToPostgresBytea(""));
  assert.throws(() => base64ToPostgresBytea("not base64!"));
  assert.throws(() => postgresByteaToBase64("abc"));
  assert.throws(() => postgresByteaToBase64("\\\\xzz"));
});

test("encrypted envelope survives PostgreSQL bytea serialization", () => {
  process.env.SPORTS_MEMBER_PRIVATE_ACTIVE_KEY_VERSION = "1";
  process.env.SPORTS_MEMBER_PRIVATE_KEY_V1 = Buffer.alloc(32, 7).toString("base64");
  const tenant = "10000000-0000-4000-8000-000000000001";
  const member = "10000000-0000-4000-8000-000000000030";
  const original = { phone: "+989120000000", birth_date: "2000-01-02" };
  const encrypted = encryptMemberPrivate(original, tenant, member);
  const restored = {
    ...encrypted,
    encrypted_payload: postgresByteaToBase64(base64ToPostgresBytea(encrypted.encrypted_payload)),
    nonce: postgresByteaToBase64(base64ToPostgresBytea(encrypted.nonce)),
    auth_tag: postgresByteaToBase64(base64ToPostgresBytea(encrypted.auth_tag)),
  };
  assert.deepEqual(decryptMemberPrivate(restored, tenant, member), original);
});
