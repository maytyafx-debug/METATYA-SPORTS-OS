import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";

const configPath = resolve(process.cwd(), "config/dues/rate-suggestions.json");
const config = JSON.parse(readFileSync(configPath, "utf8")) as {
  schema_version: number;
  source_label: string;
  tariffs: Array<{
    id: string;
    name: string;
    description: string;
    amount: number;
    currency: string;
    cadence_label: string | null;
    tenant_id?: unknown;
    status?: unknown;
  }>;
};

test("local dues suggestions contain the declared rates but no invented cadence or tenant records", () => {
  assert.equal(config.schema_version, 1);
  assert.equal(config.tariffs.length, 2);
  assert.deepEqual(config.tariffs.map(({ id, name, amount, currency, cadence_label }) => ({ id, name, amount, currency, cadence_label })), [
    { id: "education", name: "شهریه آموزشی", amount: 1500000, currency: "تومان", cadence_label: null },
    { id: "specialized", name: "شهریه تخصصی", amount: 800000, currency: "تومان", cadence_label: null },
  ]);
  assert.ok(config.source_label.length > 0);
  assert.equal(new Set(config.tariffs.map((item) => item.id)).size, config.tariffs.length);
  for (const tariff of config.tariffs) {
    assert.equal("tenant_id" in tariff, false);
    assert.equal("status" in tariff, false);
    assert.ok(tariff.description.length > 0);
  }
});
