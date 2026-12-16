import assert from "node:assert/strict";
import test from "node:test";
import {
  validateCompetitionScheduleSource,
  validateUniqueScheduleSourceMappings,
  type CompetitionScheduleSource,
} from "../lib/sports/officials/schedule-contract.ts";

const source: CompetitionScheduleSource = {
  scheduleId: "schedule-a",
  tenantId: "tenant-a",
  eventId: "event-a",
  sportKey: "volleyball",
  sourceKind: "competition_schedule",
  sourceId: "row-a",
  startsAt: "2026-12-10T10:00:00+03:30",
  endsAt: "2026-12-10T12:00:00+03:30",
  timezoneName: "Asia/Tehran",
};

test("accepts an explicit, positive schedule interval and IANA timezone", () => {
  assert.deepEqual(validateCompetitionScheduleSource(source), { valid: true });
});

test("rejects timestamps without an explicit offset", () => {
  const result = validateCompetitionScheduleSource({
    ...source,
    startsAt: "2026-12-10T10:00:00",
  });
  assert.equal(result.valid, false);
});

test("rejects an end time that is equal to or earlier than start", () => {
  assert.equal(validateCompetitionScheduleSource({
    ...source,
    endsAt: source.startsAt,
  }).valid, false);
  assert.equal(validateCompetitionScheduleSource({
    ...source,
    endsAt: "2026-12-10T09:59:59+03:30",
  }).valid, false);
});

test("rejects invalid calendar timestamps and unknown timezone names", () => {
  assert.equal(validateCompetitionScheduleSource({
    ...source,
    startsAt: "2026-02-30T10:00:00Z",
  }).valid, false);
  assert.equal(validateCompetitionScheduleSource({
    ...source,
    startsAt: "2025-02-29T10:00:00Z",
  }).valid, false);
  assert.equal(validateCompetitionScheduleSource({
    ...source,
    startsAt: "2024-02-29T10:00:00Z",
  }).valid, true);
  assert.equal(validateCompetitionScheduleSource({
    ...source,
    timezoneName: "Mars/Olympus",
  }).valid, false);
});

test("requires tenant, event, canonical sport and native source identity", () => {
  assert.equal(validateCompetitionScheduleSource({
    ...source,
    tenantId: "",
    eventId: "",
    sportKey: "",
    sourceKind: "",
    sourceId: "",
  }).valid, false);
});

test("rejects duplicate native schedule mappings within the same tenant", () => {
  assert.equal(validateUniqueScheduleSourceMappings([
    { tenantId: "tenant-a", sourceKind: "match", sourceId: "match-a" },
    { tenantId: "tenant-a", sourceKind: "match", sourceId: "match-a" },
  ]).valid, false);
});

test("allows the same native identifier in separate tenants or source kinds", () => {
  assert.deepEqual(validateUniqueScheduleSourceMappings([
    { tenantId: "tenant-a", sourceKind: "match", sourceId: "same-id" },
    { tenantId: "tenant-b", sourceKind: "match", sourceId: "same-id" },
    { tenantId: "tenant-a", sourceKind: "session", sourceId: "same-id" },
  ]), { valid: true });
});

test("fails closed for incomplete source mapping keys", () => {
  assert.equal(validateUniqueScheduleSourceMappings([
    { tenantId: "tenant-a", sourceKind: "match", sourceId: "" },
  ]).valid, false);
});
