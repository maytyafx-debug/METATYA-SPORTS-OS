import test from "node:test";
import assert from "node:assert/strict";
import { hasExpectedHallOfFameFileSignature } from "../lib/sports/hall-of-fame-upload.ts";

test("accepts supported file signatures", () => {
  assert.equal(hasExpectedHallOfFameFileSignature(Uint8Array.from([0xff,0xd8,0xff,0x00]), "image/jpeg"), true);
  assert.equal(hasExpectedHallOfFameFileSignature(Uint8Array.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]), "image/png"), true);
  assert.equal(hasExpectedHallOfFameFileSignature(Uint8Array.from([...Buffer.from("RIFF"),0,0,0,0,...Buffer.from("WEBP")]), "image/webp"), true);
  assert.equal(hasExpectedHallOfFameFileSignature(Uint8Array.from([...Buffer.from("0000ftypavif")]), "image/avif"), true);
  assert.equal(hasExpectedHallOfFameFileSignature(Uint8Array.from(Buffer.from("%PDF-1.7")), "application/pdf"), true);
});

test("rejects MIME spoofing, truncated data, and unsupported types", () => {
  const pdf = Uint8Array.from(Buffer.from("%PDF-1.7"));
  assert.equal(hasExpectedHallOfFameFileSignature(pdf, "image/png"), false);
  assert.equal(hasExpectedHallOfFameFileSignature(Uint8Array.from([0xff,0xd8]), "image/jpeg"), false);
  assert.equal(hasExpectedHallOfFameFileSignature(pdf, "application/octet-stream"), false);
});
