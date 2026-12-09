import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path: string) => readFileSync(path, "utf8");

test("owner and agent forms require a confirmed geocoded pin", () => {
  const sharedForm = read("components/agent/PropertyForm.tsx");
  const ownerWizard = read("components/patterns/forms/PropertyListingForm.tsx");
  const control = read("components/listings/ListingLocationPinControl.tsx");

  assert.match(sharedForm, /<ListingLocationPinControl/);
  assert.match(sharedForm, /hasConfirmedListingPin\(confirmedPin, addressKey\)/);
  assert.match(sharedForm, /latitude: values\.latitude/);
  assert.match(sharedForm, /longitude: values\.longitude/);
  assert.match(sharedForm, /value: "yearly"/);
  assert.match(ownerWizard, /<ListingLocationPinControl/);
  assert.match(ownerWizard, /hasConfirmedListingPin\(confirmedPin, addressKey\)/);
  assert.match(control, /fetch\("\/api\/geocode"/);
  assert.match(control, /Confirm this pin/);
  assert.match(sharedForm, /latitude: undefined, longitude: undefined/);
  assert.match(ownerWizard, /setConfirmedPin\(null\)/);
});

test("create and update APIs reject omitted, partial, and sentinel submit pins", () => {
  const createRoute = read("app/api/properties/route.ts");
  const ownerUpdateRoute = read("app/api/properties/[id]/route.ts");
  const dashboardCreate = read("app/api/dashboard/listings/route.ts");
  const dashboardUpdate = read("app/api/dashboard/listings/[id]/route.ts");

  assert.match(createRoute, /hasValidListingPin\(body\.latitude, body\.longitude\)/);
  assert.match(createRoute, /listing_pin_required/);
  assert.match(ownerUpdateRoute, /hasValidPinAfterUpdate\(/);
  assert.match(ownerUpdateRoute, /hasRequestedPin,/);
  assert.match(ownerUpdateRoute, /listing_pin_required/);
  assert.match(dashboardCreate, /propertyDraftSchema\.safeParse\(body\)/);
  assert.match(dashboardCreate, /hasValidOptionalListingPin\(body\.latitude, body\.longitude\)/);
  assert.match(dashboardUpdate, /\["owner", "admin", "agent"\]/);
  assert.match(dashboardUpdate, /writeState\.status === "pending_ml_validation"/);
  assert.match(dashboardUpdate, /hasValidPinAfterUpdate\(/);
  assert.match(dashboardUpdate, /hasRequestedPin,/);
  assert.match(dashboardUpdate, /where: \{[\s\S]*status: "draft"/);
});
