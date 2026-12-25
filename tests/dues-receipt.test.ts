import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";

const migration = readFileSync(resolve(process.cwd(), "supabase/migrations/20261222183000_member_dues_receipt_upload.sql"), "utf8");
const route = readFileSync(resolve(process.cwd(), "app/api/sports/member-dues-receipts/route.ts"), "utf8");
const portal = readFileSync(resolve(process.cwd(), "app/portal/account/dues-receipt-upload.tsx"), "utf8");
const adminApi = readFileSync(resolve(process.cwd(), "app/api/sports/dues/route.ts"), "utf8");
const adminPage = readFileSync(resolve(process.cwd(), "app/admin/dues/page.tsx"), "utf8");

test("dues receipt storage is private, bounded, and restricted to linked members and managers", () => {
  assert.match(migration, /'sports-member-dues-receipts',[\s\S]*?false,[\s\S]*?10485760/);
  assert.match(migration, /CREATE POLICY sports_member_dues_receipts_insert[\s\S]*?role = 'member'/);
  assert.match(migration, /CREATE POLICY sports_member_dues_receipts_select[\s\S]*?role IN \('owner','admin'\)/);
  assert.match(migration, /GRANT EXECUTE ON FUNCTION public\.submit_sports_member_dues_receipt[\s\S]*?TO authenticated/);
  assert.doesNotMatch(migration, /TO anon/);
});

test("receipt RPC binds the upload to the authenticated linked member and an unpaid invoice", () => {
  assert.match(migration, /a\.user_id = auth\.uid\(\)[\s\S]*?tm\.status = 'active' AND tm\.role = 'member'/);
  assert.match(migration, /i\.status = 'issued'[\s\S]*?i\.receipt_storage_path IS NULL/);
  assert.match(migration, /receipt_storage_path = p_storage_path/);
});

test("upload API validates file size, MIME type, file signature and cleans failed uploads", () => {
  assert.match(route, /MAX_FILE_SIZE = 10 \* 1024 \* 1024/);
  assert.match(route, /hasValidFileSignature\(file\)/);
  assert.match(route, /upsert: false/);
  assert.match(route, /storage\.from\(BUCKET\)\.remove\(\[storagePath\]\)/);
  assert.match(route, /submit_sports_member_dues_receipt/);
});

test("athlete portal and dues manager expose only short-lived signed receipt links", () => {
  assert.match(portal, /\/api\/sports\/member-dues-receipts/);
  assert.match(portal, /target="_blank" rel="noreferrer"/);
  assert.match(adminApi, /createSignedUrl\(invoice\.receipt_storage_path, 300\)/);
  assert.match(adminPage, /مشاهده امن رسید متقاضی/);
});
