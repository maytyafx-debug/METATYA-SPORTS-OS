import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";

const invitationApi = readFileSync(
  new URL("../app/api/sports/member-accounts/accept-invitation/route.ts", import.meta.url),
  "utf8",
);
const adminPage = readFileSync(
  new URL("../app/admin/page.tsx", import.meta.url),
  "utf8",
);

test("invited athlete can enter the portal before sports membership activation", () => {
  assert.match(invitationApi, /select\("id,status"\).*maybeSingle\(\)/s);
  assert.match(invitationApi, /member\.status === "suspended"/);
  assert.doesNotMatch(
    invitationApi,
    /from\("sports_members"\)[\s\S]{0,180}?\.eq\("status", "active"\)/,
  );
  assert.match(invitationApi, /\.update\(\{ status: "active" \}\)/);
  assert.doesNotMatch(invitationApi, /from\("sports_members"\)[\s\S]{0,240}?\.update\(/);
});

test("legacy active members retain a separate identity-review action", () => {
  assert.match(
    adminPage,
    /item\.identity_review_status !== "verified" && <button[\s\S]{0,300}?item\.status === "active" \? "ثبت بررسی هویت"/,
  );
});
