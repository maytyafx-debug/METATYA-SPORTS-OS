import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";

function source(path: string): string {
  return readFileSync(new URL(path, import.meta.url), "utf8");
}

const reports = source("../app/api/sports/reports/route.ts");
const members = source("../app/api/sports/members/route.ts");
const selfService = source("../app/api/sports/member-self-service/route.ts");
const memberAudit = source("../supabase/migrations/20261128110000_member_history_acl_and_encrypted_private_sidecar.sql");
const specialistAudit = source("../supabase/migrations/20261128170000_specialist_profile_audit_private_redaction.sql");

test("management reports expose aggregate counts only, not member-private fields", () => {
  assert.match(reports, /select\("id",\s*\{ count: "exact", head: true \}\)/);
  assert.doesNotMatch(reports, /phone|birth_date|privateData|sports_member_private|sports_specialist_profile_history/i);
  assert.match(reports, /Content-Type": "text\/csv/);
  assert.match(reports, /report\.totals\.members/);
});

test("member directory and self-service routes do not select legacy phone or birth-date columns", () => {
  assert.match(members, /select\("id,full_name,sport_type,membership_number,category,status,created_at"\)/);
  assert.doesNotMatch(members, /select\([^\n]*(phone|birth_date)/i);
  assert.match(selfService, /select\("id,full_name,sport_type,membership_number,category,status"\)/);
  assert.doesNotMatch(selfService, /select\([^\n]*(phone|birth_date)/i);
});

test("member audit snapshots redact phone and birth_date values", () => {
  assert.match(memberAudit, /to_jsonb\(new\)\s*-\s*'phone'\s*-\s*'birth_date'/);
  assert.match(memberAudit, /to_jsonb\(old\)\s*-\s*'phone'\s*-\s*'birth_date'/);
  assert.match(memberAudit, /private_fields_present/);
  assert.match(memberAudit, /private_fields_changed/);
});

test("specialist audit snapshots redact phone and birth_date values", () => {
  assert.match(specialistAudit, /to_jsonb\(new\)\s*-\s*'phone'\s*-\s*'birth_date'/);
  assert.match(specialistAudit, /to_jsonb\(old\)\s*-\s*'phone'\s*-\s*'birth_date'/);
  assert.match(specialistAudit, /private_fields_present/);
  assert.match(specialistAudit, /private_fields_changed/);
});
