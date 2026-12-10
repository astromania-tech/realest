import { readFileSync } from "node:fs";
import { resolveListingSource } from "../../lib/listings/write-status";

const read = (path: string) => readFileSync(path, "utf8");
const spec = JSON.parse(read("evals/listing-write-state/cases.json")) as {
  threshold: number;
  cases: Array<{ id: string; check: string }>;
};

const checks: Record<string, () => boolean> = {
  property_create_state: () => {
    const route = read("app/api/properties/route.ts");
    return /parseClientListingWriteState\(body\)/.test(route) &&
      /resolveListingCreateState\(writeState\.status\)/.test(route) &&
      /if \(!writeState\.ok\)[\s\S]{0,160}status: 400/.test(route) &&
      /status: nextStatus/.test(route);
  },
  property_update_state: () => {
    const route = read("app/api/properties/[id]/route.ts");
    return /parseClientListingWriteState\(body\)/.test(route) &&
      /requestedStatus !== undefined \? \{ status: requestedStatus \}/.test(route) &&
      /propertyFields\.length > 0 \|\| requestedStatus !== undefined/.test(route) &&
      /canClientUpdateListingStatus\(lockedProperty\.status, requestedStatus\)/.test(route) &&
      /verification_status/.test(route);
  },
  dashboard_create_state: () => {
    const route = read("app/api/dashboard/listings/route.ts");
    return /parseClientListingWriteState\(body\)/.test(route) &&
      /writeState\.status !== undefined && writeState\.status !== "draft"/.test(route) &&
      /if \(!writeState\.ok\)[\s\S]{0,160}status: 400/.test(route) &&
      /status:\s*["']draft["']/.test(route);
  },
  dashboard_update_state: () => {
    const route = read("app/api/dashboard/listings/[id]/route.ts");
    return /parseClientListingWriteState\(updates\)/.test(route) &&
      /writeState\.status !== undefined \? \{ status: writeState\.status \}/.test(route) &&
      /parseDashboardPropertyUpdate\(updates\)/.test(route) &&
      /\.\.\.validatedUpdates\.data/.test(route) &&
      !/Object\.entries\(updates\)/.test(route);
  },
  server_owned_listing_source: () => {
    const route = read("app/api/dashboard/listings/route.ts");
    return resolveListingSource("owner", "agent") === "owner" &&
      resolveListingSource("agent", "owner") === "agent" &&
      resolveListingSource("admin", "agent") === "agent" &&
      route.includes("listing_source: resolveListingSource(userRowPost.role, validPropertyData.listing_source)");
  },
  form_omits_verification_state: () => {
    const form = read("components/patterns/forms/PropertyListingForm.tsx");
    return /verification_status: _verificationStatus, \.\.\.listingData/.test(form) &&
      /\.\.\.listingData,[\s\S]{0,100}status: ['"]pending_ml_validation['"]/.test(form);
  },
};

const results = spec.cases.map(({ id, check }) => {
  const passed = checks[check]?.() ?? false;
  console.log(`${passed ? "pass" : "FAIL"} ${id}`);
  return passed;
});
const passed = results.filter(Boolean).length;
const score = results.length === 0 ? 0 : passed / results.length;
console.log(`${passed}/${results.length} passed; score ${score} threshold ${spec.threshold}`);
if (score < spec.threshold) process.exit(1);
