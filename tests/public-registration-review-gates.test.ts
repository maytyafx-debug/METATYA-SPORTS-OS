import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const intake = read("../app/api/public/sports-inquiries/route.ts");
const catalogue = read("../app/api/public/sports-catalogue/route.ts");
const review = read("../app/api/sports/public-inquiries/route.ts");
const page = read("../app/inquiries/page.tsx");

test("public intake is server-gated and uses the anonymous Supabase client without SSR cookies", () => {
  assert.match(intake, /SPORTS_PUBLIC_REGISTRATION_ENABLED !== "true"/);
  assert.match(intake, /createClient\(supabaseUrl, supabaseKey/);
  assert.match(intake, /AbortSignal\.timeout\(RPC_TIMEOUT_MS\)/);
  assert.doesNotMatch(intake, /createSupabaseServerClient/);
});

test("public sport catalogue does not depend on an authenticated SSR session", () => {
  assert.match(catalogue, /list_public_sports_catalogue/);
  assert.match(catalogue, /createClient\(supabaseUrl, supabaseKey/);
  assert.doesNotMatch(catalogue, /createSupabaseServerClient/);
});

test("member approval and activation remain tenant-scoped and document-gated", () => {
  assert.match(review, /\.eq\("tenant_id", context\.tenantId\)/);
  assert.match(review, /sports_member_identity_documents/);
  assert.match(review, /identity_document_status/);
  assert.match(review, /guardian_consent_document_status/);
  assert.match(page, /item\.identity_document_status !== "approved"/);
  assert.match(page, /item\.guardian_consent_document_status !== "approved"/);
  assert.match(page, /رفتن به صف بررسی مدارک هویتی و رضایت سرپرست/);
});
