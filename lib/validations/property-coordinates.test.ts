import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  transformFormDataToSchema,
  type PropertyFormData,
} from "@/lib/hooks/usePropertyListingForm";
import { zodToSchema } from "@/lib/openapi/zod-to-schema";
import {
  parseCoordinateInput,
  isValidCoordinatePairAfterUpdate,
  isZeroCoordinatePairAfterUpdate,
  propertyDraftSchema,
  propertyListingSchema,
  propertyListingUpdateSchema,
} from "@/lib/validations/property";

const listing = {
  title: "Three bedroom flat in Victoria Island",
  description: "A bright three bedroom flat close to shops, transit, and the Victoria Island business district.",
  property_type: "apartment",
  listing_type: "for_rent",
  address: "12 Adeola Odeku",
  city: "Victoria Island",
  state: "Lagos",
  price: 2500000,
  latitude: 6.4281,
  longitude: 3.4219,
};

function formWithCoordinates(lat: string, lng: string): PropertyFormData {
  return {
    title: listing.title,
    description: listing.description,
    propertyType: "Apartment",
    purpose: "rent",
    state: "Lagos",
    lga: "Victoria Island",
    area: "",
    address: listing.address,
    coordinates: { lat, lng },
    bedrooms: "",
    bathrooms: "",
    toilets: "",
    size: "",
    yearBuilt: "",
    floors: "",
    buildingMaterial: "",
    yearRenovated: "",
    price: "2500000",
    serviceCharge: "",
    cautionFee: "",
    legalFee: "",
    agentFee: "",
    infrastructure: [],
    amenities: [],
    security: [],
    images: [],
    documents: [],
    hasBQ: false,
    bqType: "",
    bqBathrooms: "",
    bqKitchen: false,
    bqSeparateEntrance: false,
    bqCondition: "",
    hasNEPA: false,
    nepaStatus: "none",
    hasInverter: false,
    hasSolarPanels: false,
    hasWater: false,
    waterSource: "",
    waterTankCapacity: "",
    hasWaterTreatment: false,
    roadAccessibility: "",
    roadCondition: "",
    parkingSpaces: "",
    kitchenType: "",
    securityHours: "",
    hasSecurityLevy: false,
    securityLevyAmount: "",
    isGated: false,
    hasGoodRoads: false,
    internetType: "",
  };
}

test("coordinate parser rejects blanks, partial numbers, and non-finite values without defaulting to zero", () => {
  for (const value of ["", "   ", "6.42north", "--1", "Infinity", "NaN", Infinity, NaN, null]) {
    assert.equal(parseCoordinateInput(value), undefined, `expected ${String(value)} to be rejected`);
  }

  assert.equal(parseCoordinateInput("0"), 0);
  assert.equal(parseCoordinateInput(" -0.25 "), -0.25);
  assert.equal(parseCoordinateInput(0), 0);
});

test("listing form transform omits blank or malformed coordinates instead of replacing them with zero", () => {
  const blank = transformFormDataToSchema(formWithCoordinates("", ""));
  assert.equal(blank.latitude, undefined);
  assert.equal(blank.longitude, undefined);
  assert.equal(propertyListingSchema.safeParse({ ...listing, ...blank }).success, false);

  const malformed = transformFormDataToSchema(formWithCoordinates("6.42north", "3.42"));
  assert.equal(malformed.latitude, undefined);
  assert.equal(propertyListingSchema.safeParse({ ...listing, ...malformed }).success, false);

  const validZeroAxis = transformFormDataToSchema(formWithCoordinates("0", "3.42"));
  assert.equal(validZeroAxis.latitude, 0);
  assert.equal(propertyListingSchema.safeParse({ ...listing, ...validZeroAxis }).success, true);
});

test("full submissions reject missing, blank, malformed, and out-of-range coordinates", () => {
  const invalidCases = [
    { name: "missing latitude", value: { ...listing, latitude: undefined } },
    { name: "blank latitude", value: { ...listing, latitude: "" } },
    { name: "blank longitude", value: { ...listing, longitude: "  " } },
    { name: "malformed latitude", value: { ...listing, latitude: "6.42north" } },
    { name: "malformed longitude", value: { ...listing, longitude: "3.42.1" } },
    { name: "latitude below range", value: { ...listing, latitude: -90.01 } },
    { name: "latitude above range", value: { ...listing, latitude: 90.01 } },
    { name: "longitude below range", value: { ...listing, longitude: -180.01 } },
    { name: "longitude above range", value: { ...listing, longitude: 180.01 } },
  ];

  for (const item of invalidCases) {
    assert.equal(propertyListingSchema.safeParse(item.value).success, false, item.name);
  }
});

test("full submissions reject (0, 0) but allow a zero on either individual axis", () => {
  assert.equal(
    propertyListingSchema.safeParse({ ...listing, latitude: 0, longitude: 0 }).success,
    false,
  );
  assert.equal(
    propertyListingSchema.safeParse({ ...listing, latitude: 0, longitude: 3.4219 }).success,
    true,
  );
  assert.equal(
    propertyListingSchema.safeParse({ ...listing, latitude: 6.4281, longitude: 0 }).success,
    true,
  );
});

test("numeric coordinate strings are parsed strictly and valid coordinates pass", () => {
  const result = propertyListingSchema.safeParse({
    ...listing,
    latitude: "6.4281",
    longitude: "3.4219",
  });

  assert.equal(result.success, true);
  if (result.success) {
    assert.equal(result.data.latitude, 6.4281);
    assert.equal(result.data.longitude, 3.4219);
  }
});

test("coordinate-free drafts remain valid while explicit blank coordinates fail", () => {
  const draft = {
    title: "Draft flat",
    property_type: "apartment",
    listing_type: "for_rent",
    price: 0,
    address: "Draft address",
    city: "Lagos",
  };

  assert.equal(propertyDraftSchema.safeParse(draft).success, true);
  assert.equal(propertyDraftSchema.safeParse({ ...draft, latitude: "" }).success, false);
  assert.equal(propertyDraftSchema.safeParse({ ...draft, longitude: "3.42bad" }).success, false);
});

test("PUT partial schema remains an object schema and does not require a coordinate pair", () => {
  assert.equal(propertyListingUpdateSchema.safeParse({ latitude: 0 }).success, true);
  assert.equal(propertyListingUpdateSchema.safeParse({ latitude: 0, longitude: 0 }).success, false);
});

test("PUT coordinate updates validate the merged stored pair and preserve valid single-axis zero", () => {
  assert.equal(
    isZeroCoordinatePairAfterUpdate({ latitude: 0, longitude: 3.4 }, { longitude: 0 }),
    true,
  );
  assert.equal(
    isZeroCoordinatePairAfterUpdate({ latitude: 6.4, longitude: 0 }, { latitude: 0 }),
    true,
  );
  assert.equal(
    isZeroCoordinatePairAfterUpdate({ latitude: 6.4, longitude: 3.4 }, { latitude: 0 }),
    false,
  );
  assert.equal(
    isZeroCoordinatePairAfterUpdate({ latitude: 6.4, longitude: 3.4 }, { longitude: 0 }),
    false,
  );
  assert.equal(
    isZeroCoordinatePairAfterUpdate({ latitude: null, longitude: 3.4 }, { latitude: 0 }),
    false,
  );
});

test("PUT submission requires a complete in-range non-zero coordinate pair", () => {
  assert.equal(
    isValidCoordinatePairAfterUpdate({ latitude: null, longitude: null }, {}),
    false,
  );
  assert.equal(
    isValidCoordinatePairAfterUpdate({ latitude: 91, longitude: 3.4 }, {}),
    false,
  );
  assert.equal(
    isValidCoordinatePairAfterUpdate({ latitude: 6.4, longitude: 3.4 }, {}),
    true,
  );
  assert.equal(
    isValidCoordinatePairAfterUpdate({ latitude: 0, longitude: 3.4 }, {}),
    true,
  );
  assert.equal(
    isValidCoordinatePairAfterUpdate(
      { latitude: 6.4, longitude: 3.4 },
      { latitude: 0, longitude: 0 },
    ),
    false,
  );
});

test("PUT route requires coordinates before submission and guards concurrent updates", () => {
  const route = readFileSync(
    new URL("../../app/api/properties/[id]/route.ts", import.meta.url),
    "utf8",
  );
  const coordinateGuard = route.indexOf("const coordinatesChanged");
  const mergedPairCheck = route.indexOf("isZeroCoordinatePairAfterUpdate(", coordinateGuard);
  const submissionCheck = route.indexOf("isValidCoordinatePairAfterUpdate(", mergedPairCheck);
  const conditionalWrite = route.indexOf("tx.properties.update({");

  const parsedWriteState = route.indexOf("const writeState = parseClientListingWriteState(body)");
  const validatedStatus = route.indexOf('const isSubmission = requestedStatus === "pending_ml_validation"');
  assert.ok(
    parsedWriteState >= 0 && validatedStatus > parsedWriteState,
    "submission intent must come from the validated write-state parser",
  );
  assert.equal(route.includes("const isSubmission = body.status"), false);
  assert.match(route, /latitude:\s*true,\s*longitude:\s*true/);
  assert.match(route, /select status, verification_status, validation_submission_key, latitude, longitude, address, city, state[\s\S]{0,100}for update/);
  assert.match(route, /lockedProperty\.latitude[\s\S]{0,250}property\.latitude/);
  assert.match(route, /lockedProperty\.status !== property\.status[\s\S]{0,240}lockedProperty\.verification_status !== property\.verification_status/);
  assert.match(route, /Property changed during the update\. Reload and try again\.", 409/);
  assert.ok(coordinateGuard > 0 && mergedPairCheck > coordinateGuard);
  assert.ok(submissionCheck > mergedPairCheck);
  assert.ok(conditionalWrite > submissionCheck);
});

test("OpenAPI still documents latitude and longitude as numbers", () => {
  const schema = zodToSchema(propertyListingSchema);
  assert.equal(schema.properties.latitude.type, "number");
  assert.equal(schema.properties.longitude.type, "number");
});
