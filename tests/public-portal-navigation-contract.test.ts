import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";

const portalPage = readFileSync(new URL("../app/portal/page.tsx", import.meta.url), "utf8");

test("every in-page public service card points to an existing section", () => {
  const servicesStart = portalPage.indexOf("const services = [");
  const servicesEnd = portalPage.indexOf("\n];", servicesStart);
  assert.notEqual(servicesStart, -1, "public services catalogue must exist");
  assert.notEqual(servicesEnd, -1, "public services catalogue must be closed");

  const servicesSource = portalPage.slice(servicesStart, servicesEnd);
  const targets = [...servicesSource.matchAll(/href: "#([a-z0-9-]+)"/g)].map((match) => match[1]);
  assert.ok(targets.length > 0, "at least one in-page service target must exist");

  for (const target of targets) {
    assert.match(
      portalPage,
      new RegExp(`\\bid=["']${target}["']`),
      `service navigation target #${target} must exist on the public portal`,
    );
  }
});

test("public facility service links to its dedicated page", () => {
  assert.match(portalPage, /href: "\/portal\/facilities"/);
  const facilitiesPage = readFileSync(new URL("../app/portal/facilities/page.tsx", import.meta.url), "utf8");
  assert.match(facilitiesPage, /PublicFacilitiesPage/);
});
