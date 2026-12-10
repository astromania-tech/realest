import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  canClientUpdateListingStatus,
  parseClientListingWriteState,
  resolveListingCreateState,
  resolveListingSource,
} from "./write-status";
import { parseDashboardPropertyUpdate } from "./dashboard-update";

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

test("omitted and draft create intents create drafts; explicit submit creates pending validation", () => {
  assert.deepEqual(resolveListingCreateState(undefined), { isDraft: true, status: "draft" });
  assert.deepEqual(resolveListingCreateState("draft"), { isDraft: true, status: "draft" });
  assert.deepEqual(resolveListingCreateState("pending_ml_validation"), {
    isDraft: false,
    status: "pending_ml_validation",
  });
});

test("dashboard listing updates only return explicitly editable fields", () => {
  const parsed = parseDashboardPropertyUpdate({
    title: "A valid listing title",
    price: 150000,
    status: "pending_ml_validation",
    owner_id: "another-owner",
    agent_id: "another-agent",
    listing_source: "agent",
    vetting_officer_id: "staff-user",
    vetting_visit_on: "2026-12-09",
    verification_status: "verified",
  });

  assert.deepEqual(parsed, {
    success: true,
    data: { title: "A valid listing title", price: 150000 },
  });
});

test("all user-facing listing write routes validate the client state intent", () => {
  const propertyCreate = read("app/api/properties/route.ts");
  const propertyUpdate = read("app/api/properties/[id]/route.ts");
  const dashboardCreate = read("app/api/dashboard/listings/route.ts");
  const dashboardUpdate = read("app/api/dashboard/listings/[id]/route.ts");
  const writeStatus = read("lib/listings/write-status.ts");

  assert.match(propertyCreate, /parseClientListingWriteState\(body\)/, "property POST must validate client state intent");
  assert.match(propertyCreate, /if \(!writeState\.ok\)[\s\S]{0,160}status: 400/);
  assert.match(propertyCreate, /resolveListingCreateState\(writeState\.status\)/);
  assert.match(propertyCreate, /status: nextStatus/);
  assert.match(propertyUpdate, /parseClientListingWriteState\(body\)/, "property PUT must validate client state intent");
  assert.match(propertyUpdate, /requestedStatus !== undefined \? \{ status: requestedStatus \}/);
  assert.match(propertyUpdate, /propertyFields\.length > 0 \|\| requestedStatus !== undefined/);
  assert.match(dashboardCreate, /parseClientListingWriteState\(body\)/, "dashboard POST must validate client state intent");
  assert.match(dashboardCreate, /writeState\.status !== undefined && writeState\.status !== "draft"/);
  assert.match(dashboardCreate, /status:\s*['"]draft['"]/, "dashboard POST must assign draft state itself");
  assert.match(dashboardUpdate, /parseClientListingWriteState\(updates\)/, "dashboard PUT must validate client state intent");
  assert.match(dashboardUpdate, /parseDashboardPropertyUpdate\(updates\)/, "dashboard PUT must allowlist client-editable fields");
  assert.match(dashboardUpdate, /\.\.\.validatedUpdates\.data/);
  assert.doesNotMatch(dashboardUpdate, /Object\.entries\(updates\)/, "dashboard PUT must not spread arbitrary request fields");
  assert.match(dashboardUpdate, /writeState\.status !== undefined \? \{ status: writeState\.status \}/);
  assert.match(writeStatus, /hasOwnProperty\.call\(payload, "verification_status"\)/);
});

test("canonical form sends submit intent without a client verification outcome", () => {
  const form = read("components/patterns/forms/PropertyListingForm.tsx");
  assert.match(form, /verification_status: _verificationStatus, \.\.\.listingData/);
  assert.match(form, /\.\.\.listingData,/);
  assert.match(form, /status: ['"]pending_ml_validation['"]/);
});

test("owner and agent roles determine listing source; admins retain the requested source", () => {
  assert.equal(resolveListingSource("owner", "agent"), "owner");
  assert.equal(resolveListingSource("agent", "owner"), "agent");
  assert.equal(resolveListingSource("admin", "owner"), "owner");
  assert.equal(resolveListingSource("admin", "agent"), "agent");

  const dashboardCreate = read("app/api/dashboard/listings/route.ts");
  assert.match(dashboardCreate, /listing_source:\s*resolveListingSource\(userRowPost\.role,\s*validPropertyData\.listing_source\)/);
});

test("PUT permits draft saves and draft-to-pending submits only", () => {
  assert.equal(canClientUpdateListingStatus("draft", "draft"), true);
  assert.equal(canClientUpdateListingStatus("draft", "pending_ml_validation"), true);
  assert.equal(canClientUpdateListingStatus("pending_ml_validation", "pending_ml_validation"), true);
  assert.equal(canClientUpdateListingStatus("pending_ml_validation", "draft"), false);
  assert.equal(canClientUpdateListingStatus("live", "pending_ml_validation"), false);
  assert.equal(canClientUpdateListingStatus("pending_correction", "pending_ml_validation"), false);
  assert.equal(canClientUpdateListingStatus("rejected", "pending_ml_validation"), false);
});
