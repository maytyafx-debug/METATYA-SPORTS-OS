import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import testCase from "node:test";

const page = readFileSync(new URL("../app/football/portal/page.tsx", import.meta.url), "utf8");
const feed = readFileSync(new URL("../app/portal/public-feed.tsx", import.meta.url), "utf8");
const registration = readFileSync(new URL("../app/portal/registration-form.tsx", import.meta.url), "utf8");
const styles = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");

testCase("football public portal reuses real public feed and membership request modules", () => {
  assert.match(page, /PublicSportsFeed section="calendar" sportType="فوتبال"/);
  assert.match(page, /PublicSportsFeed section="results" sportType="فوتبال"/);
  assert.match(page, /PublicSportsFeed section="honors" sportType="فوتبال"/);
  assert.match(page, /PublicSportsFeed section="directory" sportType="فوتبال"/);
  assert.match(page, /RegistrationForm fixedSportCode="football"/);
});

testCase("public feed filters sport-specific events, results, clubs and honors", () => {
  assert.match(feed, /matchesSport\(item\.sport_type\)/);
  assert.match(feed, /matchesSport\(entry\.sport_type\)/);
  assert.match(feed, /matchesSport\(honor\.sport_type\)/);
  assert.match(feed, /normalized\.includes\("فوتبال"\)/);
});

testCase("football registration locks the selected catalogue sport", () => {
  assert.match(registration, /fixedSportCode/);
  assert.match(registration, /item\.code === fixedSportCode/);
  assert.match(registration, /disabled=\{Boolean\(fixedSportCode\)\}/);
});

testCase("football public portal has responsive visual styles", () => {
  assert.match(styles, /\.football-public-portal/);
  assert.match(styles, /@media\(max-width:800px\)\{\.football-hero-visual/);
});
