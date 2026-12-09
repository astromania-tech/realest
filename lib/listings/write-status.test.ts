import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { parseClientListingWriteState } from "./write-status";

const read = (path: string) => readFileSync(path, "utf8");

test("client listing writes accept only draft and pending validation intents", () => {
  assert.deepEqual(parseClientListingWriteState({}), { ok: true, status: undefined });
  assert.deepEqual(parseClientListingWriteState({ status: "draft" }), { ok: true, status: "draft" });
  assert.deepEqual(parseClientListingWriteState({ status: "pending_ml_validation" }), {
    ok: true,
    status: "pending_ml_validation",
  });

  for (const status of ["active", "live", "sold", "rented", "rejected", "pending_vetting", null]) {
    assert.equal(parseClientListingWriteState({ status }).ok, false, `${status} must be rejected`);
  }
  for (const body of [null, [], "draft", 12]) {
    assert.equal(parseClientListingWriteState(body).ok, false, `${String(body)} must be rejected`);
  }
});

test("verification outcome fields are server-managed", () => {
  assert.deepEqual(parseClientListingWriteState({ verification_status: "pending" }), {
    ok: false,
    error: "Verification status is managed by RealEST",
  });
  assert.equal(parseClientListingWriteState({ status: "pending_ml_validation", verification_status: "verified" }).ok, false);
});

test("all user-facing listing write routes validate the client state intent", () => {
  const propertyCreate = read("app/api/properties/route.ts");
  const propertyUpdate = read("app/api/properties/[id]/route.ts");
  const dashboardCreate = read("app/api/dashboard/listings/route.ts");
  const dashboardUpdate = read("app/api/dashboard/listings/[id]/route.ts");

  assert.match(propertyCreate, /parseClientListingWriteState\(body\)/, "property POST must validate client state intent");
  assert.match(propertyCreate, /if \(!writeState\.ok\)[\s\S]{0,160}status: 400/);
  assert.match(propertyCreate, /status: nextStatus/);
  assert.match(propertyUpdate, /parseClientListingWriteState\(body\)/, "property PUT must validate client state intent");
  assert.match(propertyUpdate, /writeState\.status !== undefined \? \{ status: writeState\.status \}/);
  assert.match(propertyUpdate, /propertyFields\.length > 0 \|\| writeState\.status !== undefined/);
  assert.match(dashboardCreate, /parseClientListingWriteState\(body\)/, "dashboard POST must validate client state intent");
  assert.match(dashboardCreate, /writeState\.status !== undefined && writeState\.status !== "draft"/);
  assert.match(dashboardCreate, /status:\s*['"]draft['"]/, "dashboard POST must assign draft state itself");
  assert.match(dashboardUpdate, /parseClientListingWriteState\(updates\)/, "dashboard PUT must validate client state intent");
  assert.match(dashboardUpdate, /writeState\.status !== undefined \? \{ status: writeState\.status \}/);
  assert.match(dashboardUpdate, /"verification_status"/);
});

test("canonical form sends submit intent without a client verification outcome", () => {
  const form = read("components/patterns/forms/PropertyListingForm.tsx");
  assert.match(form, /verification_status: _verificationStatus, \.\.\.listingData/);
  assert.match(form, /\.\.\.listingData,[\s\S]{0,100}status: ['"]pending_ml_validation['"]/);
});
