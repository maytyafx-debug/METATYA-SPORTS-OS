import assert from "node:assert/strict";
import test from "node:test";
import {
  formatSportsDateTime,
  fromSportsDateTimeLocal,
  toSportsDateTimeLocal,
} from "../lib/sports/date-time.ts";

test("converts Ilam local date-time to UTC without using the browser timezone", () => {
  assert.equal(fromSportsDateTimeLocal("2026-12-02T15:00"), "2026-12-02T11:30:00.000Z");
});

test("round-trips an ISO timestamp through the Ilam local input format", () => {
  const local = toSportsDateTimeLocal("2026-12-02T11:30:00.000Z");
  assert.equal(local, "2026-12-02T15:00");
  assert.equal(fromSportsDateTimeLocal(local), "2026-12-02T11:30:00.000Z");
});

test("rejects invalid local date-time values", () => {
  assert.equal(fromSportsDateTimeLocal("2026-02-30T15:00"), null);
  assert.equal(fromSportsDateTimeLocal("not-a-date"), null);
});

test("formats display values using the Ilam timezone", () => {
  const formatted = formatSportsDateTime("2026-12-02T11:30:00.000Z");
  assert.match(formatted, /۱۵:۰۰/);
});
