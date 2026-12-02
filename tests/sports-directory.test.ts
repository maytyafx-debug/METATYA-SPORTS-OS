import assert from "node:assert/strict";
import test from "node:test";
import {isValidDateOnly,normalizeOfficialWebsiteUrl} from "../lib/sports/federation-directory.ts";
test("date-only validation rejects impossible calendar dates",()=>{
 assert.equal(isValidDateOnly(null),true);assert.equal(isValidDateOnly("2026-11-23"),true);
 assert.equal(isValidDateOnly("2024-02-29"),true);assert.equal(isValidDateOnly("2025-02-29"),false);
 assert.equal(isValidDateOnly("2026-13-01"),false);assert.equal(isValidDateOnly("2026-2-01"),false);
});
test("official website URL is optional and HTTPS-only",()=>{
 assert.equal(normalizeOfficialWebsiteUrl(null),null);assert.equal(normalizeOfficialWebsiteUrl(""),null);
 assert.equal(normalizeOfficialWebsiteUrl(" https://www.example.org/federation "),"https://www.example.org/federation");
 assert.equal(normalizeOfficialWebsiteUrl("http://example.org"),undefined);
 assert.equal(normalizeOfficialWebsiteUrl("javascript:alert(1)"),undefined);
 assert.equal(normalizeOfficialWebsiteUrl("https://user:pass@example.org"),undefined);
 assert.equal(normalizeOfficialWebsiteUrl("not a url"),undefined);
});
