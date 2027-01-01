import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const page = read("../app/announcements/page.tsx");
const api = read("../app/api/sports/announcements/route.ts");
const imageApi = read("../app/api/sports/announcements/image/route.ts");
const admin = read("../app/admin/page.tsx");
const css = read("../app/globals.css");

test("announcement desk supports loading an existing record into the editor", () => {
  assert.match(page, /function startEdit\(item: Announcement\)/);
  assert.match(page, /setEditingId\(item\.id\)/);
  assert.match(page, /method: editingId \? "PATCH" : "POST"/);
  assert.match(page, /ذخیره اصلاحات/);
});

test("announcement API edits content only inside the active tenant", () => {
  assert.match(api, /\.update\(\{[\s\S]*?title, summary, body: content, category/);
  assert.match(api, /\.eq\("id", input\.id\)\.eq\("tenant_id", context\.tenantId\)/);
  assert.match(api, /set_sports_announcement_publication/);
});

test("announcement images use signed direct storage upload, avoiding Netlify multipart body limits", () => {
  assert.match(page, /createSignedUploadUrl|action: "prepare"/);
  assert.match(page, /uploadToSignedUrl/);
  assert.match(page, /action: "complete"/);
  assert.match(imageApi, /createSignedUploadUrl/);
  assert.match(imageApi, /hasValidImageSignature/);
  assert.doesNotMatch(imageApi, /request\.formData\(\)/);
});

test("manager shortcuts are grouped and responsive rather than a flat button list", () => {
  assert.match(admin, /shortcut-menu/);
  assert.match(admin, /topbar-menu-group/);
  assert.match(css, /\.shortcut-menu/);
  assert.match(css, /@media\(max-width:760px\)\{\.shortcut-menu/);
});

test("image removal detaches the file without deleting the announcement", () => {
  assert.match(page, /method: "DELETE"/);
  assert.match(imageApi, /update\(\{ image_path: null \}\)/);
  assert.doesNotMatch(imageApi, /from\("sports_public_announcements"\)\.delete/);
});
