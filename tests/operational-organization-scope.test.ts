import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const operationalPages = [
  "app/admin/competitions/page.tsx",
  "app/admin/specialists/page.tsx",
  "app/announcements/page.tsx",
  "app/directory/page.tsx",
  "app/facilities/page.tsx",
  "app/global-sites/page.tsx",
  "app/honors/page.tsx",
  "app/inquiries/page.tsx",
  "app/member-access/page.tsx",
  "app/membership-renewals/page.tsx",
  "app/publication/page.tsx",
  "app/reports/page.tsx",
  "app/talent-development/page.tsx",
  "app/team-assignments/page.tsx",
  "app/training/page.tsx",
];

function source(path: string): string {
  return readFileSync(join(process.cwd(), path), "utf8");
}

test("operational pages scope their organization membership to Ilam Shooting", () => {
  for (const path of operationalPages) {
    const contents = source(path);
    assert.match(contents, /ilam-shooting/, `${path} must identify the Ilam Shooting tenant`);
    assert.match(
      contents,
      /sports_tenants\?\.slug\s*===\s*["']ilam-shooting["']|sports_tenants\.slug["']?[,)]\s*["']ilam-shooting["']/,
      `${path} must filter memberships by the Ilam Shooting slug`,
    );
    assert.match(contents, /setMemberships\(/, `${path} must store the filtered membership set`);
  }
});

test("the admin dashboard only offers Ilam Shooting in its operational selector", () => {
  const contents = source("app/admin/page.tsx");
  assert.match(contents, /shootingMembership/);
  assert.match(contents, /memberships\.filter\([^\n]*ilam-shooting/);
  assert.match(contents, /memberships\.some\([^\n]*ilam-shooting/);
});

test("organization hierarchy management remains an explicit exception", () => {
  const contents = source("app/admin/organization/page.tsx");
  assert.match(contents, /memberships\.map\(/);
  assert.match(contents, /sports_tenants\??\.status/);
  assert.doesNotMatch(contents, /memberships\.filter\([^\n]*ilam-shooting/);
});
