import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  hasValidListingPin,
  hasValidOptionalListingPin,
  hasValidPinAfterUpdate,
} from "../../lib/listings/location-pin.ts";

type EvaluationCase = {
  id: string;
  mode: "draft" | "submit";
  role?: "owner" | "agent";
  latitude?: number | null;
  longitude?: number | null;
  hasRequestedPin?: boolean;
  locationChanged?: boolean;
  expected: boolean;
};

const here = dirname(fileURLToPath(import.meta.url));
const cases = JSON.parse(readFileSync(join(here, "cases.json"), "utf8")) as EvaluationCase[];
let passed = 0;

for (const item of cases) {
  const actual = item.mode === "draft"
    ? hasValidOptionalListingPin(item.latitude ?? undefined, item.longitude ?? undefined)
    : (item.role === undefined || item.role === "owner" || item.role === "agent") &&
      (item.hasRequestedPin ?? false) &&
      hasValidPinAfterUpdate({
        requestedLatitude: item.latitude,
        requestedLongitude: item.longitude,
        hasRequestedPin: item.hasRequestedPin ?? false,
      });

  if (item.hasRequestedPin && actual && !hasValidListingPin(item.latitude, item.longitude)) {
    throw new Error(`${item.id}: evaluator accepted an invalid requested coordinate pair`);
  }
  assert.equal(actual, item.expected, item.id);
  passed += 1;
  console.log(`pass ${item.id}`);
}

const score = passed / cases.length;
console.log(`listing-pin deterministic eval ${passed}/${cases.length} (${(score * 100).toFixed(0)}%)`);
assert.ok(score >= 1, "listing-pin eval threshold is 100%");
