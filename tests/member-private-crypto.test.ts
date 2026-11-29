import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, test } from "node:test";
import { decryptMemberPrivate, encryptMemberPrivate } from "../lib/security/member-private-crypto.ts";

const tenantA = "10000000-0000-4000-8000-000000000001";
const tenantB = "20000000-0000-4000-8000-000000000001";
const memberA = "10000000-0000-4000-8000-000000000030";
const original = {
  active: process.env.SPORTS_MEMBER_PRIVATE_ACTIVE_KEY_VERSION,
  key1: process.env.SPORTS_MEMBER_PRIVATE_KEY_V1,
  key2: process.env.SPORTS_MEMBER_PRIVATE_KEY_V2,
};

before(() => {
  process.env.SPORTS_MEMBER_PRIVATE_ACTIVE_KEY_VERSION = "1";
  process.env.SPORTS_MEMBER_PRIVATE_KEY_V1 = randomBytes(32).toString("base64");
  process.env.SPORTS_MEMBER_PRIVATE_KEY_V2 = randomBytes(32).toString("base64");
});
after(() => {
  if (original.active === undefined) delete process.env.SPORTS_MEMBER_PRIVATE_ACTIVE_KEY_VERSION;
  else process.env.SPORTS_MEMBER_PRIVATE_ACTIVE_KEY_VERSION = original.active;
  if (original.key1 === undefined) delete process.env.SPORTS_MEMBER_PRIVATE_KEY_V1;
  else process.env.SPORTS_MEMBER_PRIVATE_KEY_V1 = original.key1;
  if (original.key2 === undefined) delete process.env.SPORTS_MEMBER_PRIVATE_KEY_V2;
  else process.env.SPORTS_MEMBER_PRIVATE_KEY_V2 = original.key2;
});

test("AES-256-GCM round trip with tenant/member AAD", () => {
  const payload = { phone: "+989120000000", birth_date: "2000-01-02" };
  const encrypted = encryptMemberPrivate(payload, tenantA, memberA);
  assert.equal(encrypted.encryption_algorithm, "AES-256-GCM");
  assert.equal(encrypted.key_version, 1);
  assert.deepEqual(decryptMemberPrivate(encrypted, tenantA, memberA), payload);
  assert.notEqual(encrypted.encrypted_payload, JSON.stringify(payload));
});

test("uses a fresh nonce for each encryption", () => {
  const payload = { phone: null, birth_date: null };
  assert.notEqual(
    encryptMemberPrivate(payload, tenantA, memberA).nonce,
    encryptMemberPrivate(payload, tenantA, memberA).nonce,
  );
});

test("rejects ciphertext moved to another tenant or member", () => {
  const encrypted = encryptMemberPrivate({ phone: "private", birth_date: null }, tenantA, memberA);
  assert.throws(() => decryptMemberPrivate(encrypted, tenantB, memberA));
  assert.throws(() => decryptMemberPrivate(encrypted, tenantA, "10000000-0000-4000-8000-000000000031"));
});

test("rejects modified ciphertext and authentication tag", () => {
  const encrypted = encryptMemberPrivate({ phone: "private", birth_date: "1999-12-31" }, tenantA, memberA);
  const ciphertext = Buffer.from(encrypted.encrypted_payload, "base64");
  ciphertext[0] ^= 1;
  assert.throws(() => decryptMemberPrivate({ ...encrypted, encrypted_payload: ciphertext.toString("base64") }, tenantA, memberA));
  const tag = Buffer.from(encrypted.auth_tag, "base64");
  tag[0] ^= 1;
  assert.throws(() => decryptMemberPrivate({ ...encrypted, auth_tag: tag.toString("base64") }, tenantA, memberA));
});

test("decrypts historical key versions during rotation", () => {
  const old = encryptMemberPrivate({ phone: "old-key", birth_date: null }, tenantA, memberA);
  process.env.SPORTS_MEMBER_PRIVATE_ACTIVE_KEY_VERSION = "2";
  const current = encryptMemberPrivate({ phone: "new-key", birth_date: null }, tenantA, memberA);
  assert.equal(current.key_version, 2);
  assert.deepEqual(decryptMemberPrivate(old, tenantA, memberA), { phone: "old-key", birth_date: null });
  assert.deepEqual(decryptMemberPrivate(current, tenantA, memberA), { phone: "new-key", birth_date: null });
});

test("rejects malformed payloads and invalid key material", () => {
  process.env.SPORTS_MEMBER_PRIVATE_ACTIVE_KEY_VERSION = "1";
  assert.throws(() => encryptMemberPrivate({ phone: 4 as unknown as string, birth_date: null }, tenantA, memberA));
  const encrypted = encryptMemberPrivate({ phone: null, birth_date: null }, tenantA, memberA);
  const validKey = process.env.SPORTS_MEMBER_PRIVATE_KEY_V1;
  process.env.SPORTS_MEMBER_PRIVATE_KEY_V1 = randomBytes(16).toString("base64");
  assert.throws(() => decryptMemberPrivate(encrypted, tenantA, memberA));
  process.env.SPORTS_MEMBER_PRIVATE_KEY_V1 = validKey;
});
