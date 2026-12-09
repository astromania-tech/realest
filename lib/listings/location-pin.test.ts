import assert from "node:assert/strict";
import test from "node:test";
import {
  hasConfirmedListingPin,
  hasValidListingPin,
  hasValidOptionalListingPin,
  hasValidPinAfterUpdate,
  listingPinUpdateKind,
  listingLocationChanged,
  listingLocationKey,
  optionalListingCoordinate,
} from "./location-pin.ts";

const location = {
  address: "12 Admiralty Way",
  area: "Lekki Phase 1",
  city: "Eti-Osa",
  state: "Lagos",
};

test("pin coordinates must be finite, in range, and not the 0,0 sentinel", () => {
  assert.equal(hasValidListingPin(6.4312, 3.4211), true);
  assert.equal(hasValidListingPin(0, 3.4), true);
  assert.equal(hasValidListingPin(6.4, 0), true);
  assert.equal(hasValidListingPin(0, 0), false);
  assert.equal(hasValidListingPin(Number.NaN, 3.4), false);
  assert.equal(hasValidListingPin(91, 3.4), false);
  assert.equal(hasValidListingPin(6.4, 181), false);
  assert.equal(hasValidListingPin("", 3.4), false);
});

test("drafts may omit a pin but cannot save a partial or sentinel pin", () => {
  assert.equal(hasValidOptionalListingPin(undefined, undefined), true);
  assert.equal(hasValidOptionalListingPin(null, null), true);
  assert.equal(hasValidOptionalListingPin(null, 3.4), false);
  assert.equal(hasValidOptionalListingPin(6.4, undefined), false);
  assert.equal(hasValidOptionalListingPin(0, 0), false);
  assert.equal(hasValidOptionalListingPin("6.4", "3.4"), true);
});

test("optional coordinate parsing preserves valid zero coordinates", () => {
  assert.equal(optionalListingCoordinate("0"), 0);
  assert.equal(optionalListingCoordinate(""), undefined);
  assert.equal(optionalListingCoordinate("not-a-coordinate"), undefined);
});

test("pin confirmation belongs to the normalized current address", () => {
  const key = listingLocationKey(location);
  const pin = {
    latitude: 6.4312,
    longitude: 3.4211,
    addressKey: key,
    placeName: "Lekki Phase 1, Lagos",
  };

  assert.equal(listingLocationKey({ ...location, address: " 12   ADMIRALTY WAY " }), key);
  assert.equal(hasConfirmedListingPin(pin, key), true);
  assert.equal(hasConfirmedListingPin(pin, listingLocationKey({ ...location, address: "13 Admiralty Way" })), false);
});

test("location edits require a new pin and clear the old persisted pin", () => {
  const current = { ...location, latitude: 6.4312, longitude: 3.4211 };
  const changed = { address: "13 Admiralty Way" };

  assert.equal(listingLocationChanged(current, changed), true);
  assert.equal(listingLocationChanged(current, { address: " 12   Admiralty Way " }), false);
  assert.equal(hasValidPinAfterUpdate({
    requestedLatitude: undefined,
    requestedLongitude: undefined,
    hasRequestedPin: false,
  }), false);
});

test("submitting requires a complete valid coordinate pair in the request", () => {
  assert.equal(hasValidPinAfterUpdate({
    requestedLatitude: 6.4312,
    requestedLongitude: 3.4211,
    hasRequestedPin: false,
  }), false);
  assert.equal(hasValidPinAfterUpdate({
    requestedLatitude: 6.5,
    requestedLongitude: 3.5,
    hasRequestedPin: true,
  }), true);
  assert.equal(hasValidPinAfterUpdate({
    requestedLatitude: 0,
    requestedLongitude: 0,
    hasRequestedPin: true,
  }), false);
});

test("pin updates distinguish omission, explicit clear, complete set, and partial input", () => {
  assert.equal(listingPinUpdateKind(undefined, undefined, false, false), "omitted");
  assert.equal(listingPinUpdateKind(null, null, true, true), "clear");
  assert.equal(listingPinUpdateKind(6.4, 3.4, true, true), "set");
  assert.equal(listingPinUpdateKind(null, 3.4, true, true), "invalid");
  assert.equal(listingPinUpdateKind(6.4, undefined, true, false), "invalid");
  assert.equal(listingPinUpdateKind(91, 3.4, true, true), "invalid");
});
