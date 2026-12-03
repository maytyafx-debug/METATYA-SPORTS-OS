import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";

const page = readFileSync(new URL("../app/admin/competitions/page.tsx", import.meta.url), "utf8");
const catalogueField = readFileSync(new URL("../components/sports/sport-catalogue-field.tsx", import.meta.url), "utf8");
const api = readFileSync(new URL("../app/api/sports/events/route.ts", import.meta.url), "utf8");

test("competition editor uses canonical sport selection and preserves legacy text fallback", () => {
  assert.match(page, /SportCatalogueField/);
  assert.match(page, /sport_catalogue_id:sportCatalogueId\|\|null/);
  assert.match(page, /sport_catalogue_id:string\|null/);
  assert.match(page, /متن آزاد برای موارد ثبت‌نشده/);
  assert.match(catalogueField, /\/api\/sports\/catalogue/);
  assert.match(api, /resolveSportCatalogueSelection/);
});

test("editing an event retains its canonical catalogue reference", () => {
  assert.match(page, /setSportCatalogueId\(e\.sport_catalogue_id\?\?""\)/);
});
