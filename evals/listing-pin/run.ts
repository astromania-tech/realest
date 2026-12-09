import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  hasValidListingPin,
  hasValidOptionalListingPin,
  hasValidPinAfterUpdate,
  listingPinUpdateKind,
} from "../../lib/listings/location-pin.ts";

type EvaluationCase = {
  id: string;
  mode: "draft" | "submit" | "route_contract";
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
    ? hasValidOptionalListingPin(item.latitude, item.longitude)
    : item.mode === "submit"
      ? (item.role === undefined || item.role === "owner" || item.role === "agent") &&
        (item.hasRequestedPin ?? false) &&
        hasValidPinAfterUpdate({
          requestedLatitude: item.latitude,
          requestedLongitude: item.longitude,
          hasRequestedPin: item.hasRequestedPin ?? false,
        })
      : listingPinUpdateKind(null, null, true, true) === "clear" &&
        (() => {
          const propertyRoute = readFileSync(join(here, "../../app/api/properties/[id]/route.ts"), "utf8");
          const dashboardRoute = readFileSync(join(here, "../../app/api/dashboard/listings/[id]/route.ts"), "utf8");
          return [propertyRoute, dashboardRoute].every((route) =>
            route.includes("listingPinUpdateKind(") && route.includes('pinUpdate === "clear"')
          ) &&
            propertyRoute.includes('const bodyForValidation = pinUpdate === "clear"') &&
            propertyRoute.includes("latitude: undefined, longitude: undefined") &&
            propertyRoute.includes('pinUpdate === "clear" || locationChanged');
        })();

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
