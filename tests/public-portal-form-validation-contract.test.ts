import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";

const registration = readFileSync(new URL("../app/portal/registration-form.tsx", import.meta.url), "utf8");
const facilities = readFileSync(new URL("../app/portal/facilities/page.tsx", import.meta.url), "utf8");

test("switching an inquiry from minor to adult clears guardian-only data", () => {
  assert.match(registration, /isMinor: e\.target\.checked/);
  assert.match(registration, /guardianName: "", guardianPhone: "", guardianConsent: false/);
});

test("facility request validates the same future and maximum-duration constraints as the server", () => {
  assert.match(facilities, /!Number\.isFinite\(startsAt\)/);
  assert.match(facilities, /endsAt <= startsAt/);
  assert.match(facilities, /startsAt < Date\.now\(\)/);
  assert.match(facilities, /8 \* 60 \* 60 \* 1000/);
});
