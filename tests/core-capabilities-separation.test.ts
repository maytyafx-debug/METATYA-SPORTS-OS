import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const migration = readFileSync(new URL("../supabase/migrations/20261210210000_sports_tenant_core_capabilities.sql", import.meta.url), "utf8");
const api = readFileSync(new URL("../app/api/core/capabilities/route.ts", import.meta.url), "utf8");
const page = readFileSync(new URL("../app/core/page.tsx", import.meta.url), "utf8");
const controls = readFileSync(new URL("../app/core/module-controls.tsx", import.meta.url), "utf8");
const legacyApi = readFileSync(new URL("../app/api/core/modules/route.ts", import.meta.url), "utf8");

test("central capabilities use a separate tenant-scoped table", () => {
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.sports_tenant_core_capabilities/);
  assert.match(migration, /UNIQUE \(tenant_id, capability_key\)/);
  assert.match(migration, /ENABLE ROW LEVEL SECURITY/);
  assert.match(migration, /FORCE ROW LEVEL SECURITY/);
  assert.doesNotMatch(migration, /sports_tenant_modules/);
});

test("capability API never writes to the sport-specific registry", () => {
  assert.match(api, /sports_tenant_core_capabilities/);
  assert.doesNotMatch(api, /sports_tenant_modules/);
  assert.match(api, /\["owner", "admin"\]/);
  assert.match(api, /updated_by: user\.id/);
});

test("core UI reads the two registries independently", () => {
  assert.match(page, /from\("sports_tenant_modules"\)/);
  assert.match(page, /from\("sports_tenant_core_capabilities"\)/);
  assert.match(controls, /\/api\/core\/capabilities/);
  assert.match(controls, /قابلیت‌های مرکزی این سازمان/);
});

test("legacy write endpoint is retired rather than redirected to the old table", () => {
  assert.match(legacyApi, /status: 410/);
  assert.doesNotMatch(legacyApi, /sports_tenant_modules/);
});
