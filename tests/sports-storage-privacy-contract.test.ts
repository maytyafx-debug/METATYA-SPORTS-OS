import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";

function source(path: string): string {
  return readFileSync(new URL(path, import.meta.url), "utf8");
}

const uploadRoute = source("../app/api/sports/hall-of-fame/upload/route.ts");
const publicHallRoute = source("../app/api/sports/hall-of-fame/route.ts");
const managerHallRoute = source("../app/api/sports/hall-of-fame/manage/route.ts");
const storageMigration = source("../supabase/migrations/20261125093159_sports_honors_storage.sql");
const publicationMigration = source("../supabase/migrations/20261125093205_sports_honors_active_tenant_publication.sql");
const objectPath = source("../lib/sports/hall-of-fame.ts");
const privateBucketMigration = source("../supabase/migrations/20261029043344_create_private_paid_packs_bucket.sql");

test("sports media bucket is private and has bounded size and MIME types", () => {
  assert.match(storageMigration, /'sports-honors',[\s\S]*?false,[\s\S]*?8388608/);
  assert.match(storageMigration, /image\/jpeg/);
  assert.match(storageMigration, /image\/png/);
  assert.match(storageMigration, /image\/webp/);
  assert.match(storageMigration, /image\/avif/);
  assert.match(storageMigration, /application\/pdf/);
  assert.match(storageMigration, /public = false/);
  assert.match(privateBucketMigration, /'paid-packs',[\s\S]*?false/);
});

test("upload API is manager-only, tenant-prefixed, size-limited, and signature-validated", () => {
  assert.match(uploadRoute, /resolveTenant/);
  assert.match(uploadRoute, /canManageMemberships\(context\.role\)/);
  assert.match(uploadRoute, /MAX_BYTES = 8 \* 1024 \* 1024/);
  assert.match(uploadRoute, /hasExpectedHallOfFameFileSignature\(bytes, file\.type\)/);
  assert.match(uploadRoute, /context\.tenantId \+ "\/hall-of-fame\/" \+ crypto\.randomUUID\(\)/);
  assert.match(uploadRoute, /upsert: false/);
  assert.match(uploadRoute, /Cache-Control": "private, no-store/);
  assert.match(objectPath, /new RegExp\("\^" \+ tenantId \+ "\/hall-of-fame\//);
});

test("storage manager policies bind access to active owner/admin membership in the path tenant", () => {
  assert.match(storageMigration, /sports_honors_media_manager_select[\s\S]*?storage\.foldername\(name\)\)\[1\]/);
  assert.match(storageMigration, /sports_honors_media_manager_insert[\s\S]*?storage\.foldername\(name\)\)\[1\]/);
  assert.match(storageMigration, /sports_honors_media_manager_delete[\s\S]*?storage\.foldername\(name\)\)\[1\]/);
  assert.match(storageMigration, /m\.tenant_id = \(\(storage\.foldername\(name\)\)\[1\]\)::uuid/);
  assert.match(storageMigration, /m\.user_id = \(SELECT auth\.uid\(\)\)/);
  assert.match(storageMigration, /m\.status = 'active'/);
  assert.match(storageMigration, /m\.role IN \('owner','admin'\)/);
});

test("public object reads require a published honor, active tenant, consent, and guardian gate", () => {
  assert.match(storageMigration, /sports_honors_media_public_select[\s\S]*?can_read_public_sports_honor_image\(name\)/);
  assert.match(publicationMigration, /JOIN public\.sports_tenants t ON t\.id = h\.tenant_id/);
  assert.match(publicationMigration, /t\.status = 'active'/);
  assert.match(publicationMigration, /h\.is_public = true/);
  assert.match(publicationMigration, /h\.consent_status = 'approved'/);
  assert.match(publicationMigration, /NOT h\.minor_subject OR h\.guardian_consent_confirmed/);
  assert.match(publicHallRoute, /\.eq\("status", "approved"\)/);
  assert.match(publicHallRoute, /\.eq\("consent_status", "approved"\)/);
  assert.match(publicHallRoute, /createSignedUrl\(item\.image_url, 1800\)/);
  assert.match(managerHallRoute, /\.eq\("tenant_id", context\.tenantId\)/);
  assert.match(managerHallRoute, /private, no-store/);
});

test("public image signing is restricted to image fields; uploaded documents are not returned by public listing", () => {
  assert.match(publicHallRoute, /select\("id,tenant_id,athlete_name,display_title,discipline_name,image_url,biography,status,medal_type,achievement_date,created_at"\)/);
  assert.doesNotMatch(publicHallRoute, /document_url/);
  assert.match(uploadRoute, /kind !== "image" && kind !== "document"/);
});
