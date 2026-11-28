import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

test("management login returns to the internal dashboard", () => {
  const login = source("../app/login/page.tsx");
  assert.match(login, /router\.replace\("\/"\)/);
  assert.doesNotMatch(login, /router\.replace\("\/portal"\)/);
});

test("main dashboard rejects responses from a previous tenant", () => {
  const page = source("../app/page.tsx");
  assert.match(page, /const tenantRequestId = useRef\(0\)/);
  assert.match(page, /const activeTenantId = useRef\("?"\)/);
  assert.match(page, /requestedTenantId !== activeTenantId\.current/);
  assert.match(page, /setMembers\(\[\]\);\s*setEvents\(\[\]\);\s*setResults\(\[\]\)/);
  assert.match(page, /activeTenantId\.current = nextTenantId/);
});

test("athlete portal clears organization-scoped data and guards late responses", () => {
  const page = source("../app/portal/account/page.tsx");
  assert.match(page, /requestedTenantId !== activeTenantId\.current/);
  assert.match(page, /setMember\(null\)/);
  assert.match(page, /setRequests\(\[\]\)/);
  assert.match(page, /setCompetitionResults\(\[\]\)/);
  assert.match(page, /activeTenantId\.current = event\.target\.value/);
});

test("talent dashboard ignores stale tenant responses and clears old data", () => {
  const page = source("../app/talent-development/page.tsx");
  assert.match(page, /requestId !== tenantRequestId\.current \|\| id !== activeTenantId\.current/);
  assert.match(page, /setMembers\(\[\]\)/);
  assert.match(page, /setResults\(\[\]\)/);
  assert.match(page, /setEvents\(\[\]\)/);
  assert.match(page, /activeTenantId\.current = event\.target\.value/);
});

test("volleyball dashboard ignores late data from the previous organization", () => {
  const page = source("../app/volleyball/page.tsx");
  assert.match(page, /requestId !== tenantRequestId\.current \|\| tenantId !== activeTenantId\.current/);
  assert.match(page, /setMembers\(\[\]\)/);
  assert.match(page, /setPlayers\(\[\]\)/);
  assert.match(page, /activeTenantId\.current=e\.target\.value/);
});
