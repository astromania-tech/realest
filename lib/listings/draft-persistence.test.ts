import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  listingDraftPayloadFromFormData,
  listingFormDataFromDraft,
  listingWizardMetadataFromFormData,
  listingWizardStepFromDraft,
} from "@/lib/listings/draft-persistence";
import type { PropertyFormData } from "@/lib/hooks/usePropertyListingForm";
import { propertyDetailsSchema, propertyDraftSchema } from "@/lib/validations/property";
import { propertyForViewer } from "@/lib/listings/public-listing";

const read = (path: string) => readFileSync(path, "utf8");

const sampleFormData = {
  title: "Lekki waterfront apartment",
  description: "A bright apartment with secure access and water views near the marina.",
  propertyType: "Apartment",
  purpose: "shortlet",
  state: "Lagos",
  lga: "Eti-Osa",
  area: "Lekki Phase 1",
  address: "12 Admiralty Way, Lekki Phase 1",
  coordinates: { lat: "0", lng: "3.47" },
  bedrooms: "3",
  bathrooms: "2",
  toilets: "2",
  size: "1400",
  yearBuilt: "2022",
  floors: "4",
  buildingMaterial: "concrete",
  yearRenovated: "2025",
  price: "850,000",
  serviceCharge: "40000",
  cautionFee: "0",
  legalFee: "20000",
  agentFee: "30000",
  infrastructure: ["NEPA/Power Supply", "Borehole/Water Supply"],
  amenities: ["Swimming Pool", "Gym"],
  security: ["Gated Community"],
  images: ["https://media.example.test/listing/front.webp"],
  documents: [{ url: "https://media.example.test/listing/title.pdf", name: "title.pdf" }],
  hasBQ: false,
  bqType: "",
  bqBathrooms: "",
  bqKitchen: false,
  bqSeparateEntrance: false,
  bqCondition: "",
  hasNEPA: true,
  nepaStatus: "intermittent",
  hasInverter: false,
  hasSolarPanels: true,
  hasWater: true,
  waterSource: "borehole",
  waterTankCapacity: "1000",
  hasWaterTreatment: false,
  roadAccessibility: "all_year",
  roadCondition: "paved",
  parkingSpaces: "2",
  kitchenType: "built_in",
  securityHours: "24/7",
  hasSecurityLevy: false,
  securityLevyAmount: "",
  isGated: true,
  hasGoodRoads: true,
  internetType: "fiber",
} as unknown as PropertyFormData;

test("draft payload persists listing type, location, dimensions, and full wizard data", () => {
  const payload = listingDraftPayloadFromFormData(sampleFormData, 5);
  const root = propertyDraftSchema.parse(payload);
  const details = propertyDetailsSchema.parse(payload);

  assert.equal(root.status, "draft");
  assert.equal(root.listing_type, "short_let");
  assert.equal(root.city, "Eti-Osa");
  assert.equal(root.state, "Lagos");
  assert.equal(root.latitude, 0);
  assert.equal(root.bedrooms, 3);
  assert.equal(root.bathrooms, 2);
  assert.equal(root.square_feet, 1400);
  const wizardSnapshot = details.metadata?.listing_wizard as {
    current_step?: unknown;
    form_data?: unknown;
  } | undefined;
  assert.equal(wizardSnapshot?.current_step, 5);
  const snapshotFormData = wizardSnapshot?.form_data as Record<string, unknown>;
  assert.equal("images" in snapshotFormData, false);
  assert.equal("documents" in snapshotFormData, false);
  assert.doesNotMatch(JSON.stringify(wizardSnapshot), /front\.webp|title\.pdf/);
  assert.deepEqual(details.amenities, sampleFormData.amenities);
  assert.deepEqual(details.features, {
    infrastructure: sampleFormData.infrastructure,
    security: sampleFormData.security,
  });
});

test("server draft hydration restores step, zero/false values, assets, and detailed fields", () => {
  const payload = listingDraftPayloadFromFormData(sampleFormData, 6);
  const property = {
    id: "draft-property",
    status: "draft",
    title: payload.title,
    property_type: payload.property_type,
    listing_type: payload.listing_type,
    price: payload.price,
    address: payload.address,
    city: payload.city,
    state: payload.state,
    latitude: payload.latitude,
    longitude: payload.longitude,
    property_details: [{ metadata: payload.metadata }],
    property_media: [{ media_url: "https://media.example.test/listing/front.webp" }],
    property_documents: [{
      document_url: "https://media.example.test/listing/title.pdf",
      file_name: "title.pdf",
    }],
  };

  const ownerRestored = listingFormDataFromDraft(propertyForViewer(property, "private"));
  const agentRestored = listingFormDataFromDraft(propertyForViewer(property, "agent"));
  assert.equal(listingWizardStepFromDraft(property), 6);
  for (const restored of [ownerRestored, agentRestored]) {
    assert.equal(restored.purpose, "shortlet");
    assert.equal(restored.state, "Lagos");
    assert.equal(restored.lga, "Eti-Osa");
    assert.equal(restored.area, "Lekki Phase 1");
    assert.equal(restored.coordinates?.lat, "0");
    assert.equal(restored.hasBQ, false);
    assert.equal(restored.hasSecurityLevy, false);
    assert.deepEqual(restored.images, sampleFormData.images);
    assert.deepEqual(restored.documents, sampleFormData.documents);
    assert.deepEqual(restored.infrastructure, sampleFormData.infrastructure);
    assert.equal(restored.waterSource, "borehole");
  }
  assert.deepEqual(propertyForViewer(property, "agent").property_documents, property.property_documents);
});

test("step recovery clamps unsupported and legacy values safely", () => {
  const property = (step: number) => ({
    property_details: [{ metadata: listingWizardMetadataFromFormData(sampleFormData, step) }],
  });

  assert.equal(listingWizardStepFromDraft(property(99)), 7);
  assert.equal(listingWizardStepFromDraft(property(0)), 1);
  assert.equal(listingWizardStepFromDraft({ property_details: [] }), 1);
});

test("canonical review renders hydrated server data and saves before navigation", () => {
  const form = read("components/patterns/forms/PropertyListingForm.tsx");
  const reviewStart = form.indexOf("case 7:");
  const reviewEnd = form.indexOf("default:", reviewStart);
  const review = form.slice(reviewStart, reviewEnd);
  const route = read("app/(dashboard)/listings/new/page.tsx");

  assert.match(form, /isCanonicalDraftFlow && !\(await saveDraftToApi\(next\)\)/);
  assert.match(form, /fetch\(`\/api\/properties\/\$\{encodeURIComponent\(savedDraftId\)\}`\)/);
  assert.match(review, /listingFormDataFromDraft\(serverDraft\)/);
  assert.doesNotMatch(review, /formData\.(?:title|description|price|state|lga)/);
  assert.match(route, /<PropertyListingForm role=\{role\} \/>/);
  assert.doesNotMatch(route, /onSaveDraft|onSubmit/);
});

test("draft API create and update persist details metadata instead of swallowing failures", () => {
  const createRoute = read("app/api/properties/route.ts");
  const updateRoute = read("app/api/properties/[id]/route.ts");

  assert.match(createRoute, /const validatedPropertyDetails = propertyDetailsSchema\.parse\(body\)/);
  assert.match(createRoute, /property_details:\s*\{\s*create:/);
  assert.match(createRoute, /metadata: validatedPropertyDetails\.metadata as Prisma\.InputJsonValue/);
  assert.match(updateRoute, /const result = await prisma\.property_details\.updateMany/);
  assert.match(updateRoute, /if \(result\.count === 0\)/);
  assert.doesNotMatch(updateRoute, /catch \(detailsError\)/);
  assert.match(updateRoute, /\.\.\.\(canViewListing\s*\?\s*\{\s*property_documents:/);
  assert.match(updateRoute, /privateViewer \? "private" : isAgent \? "agent" : "public"/);
});


test("semi-detached and detached labels survive draft save and recovery", () => {
  const types = [
    ["Semi-detached", "semi_detached_house"],
    ["Detached", "detached_house"],
  ] as const;

  for (const [label, apiValue] of types) {
    const payload = listingDraftPayloadFromFormData(
      { ...sampleFormData, propertyType: label },
      1,
    );
    assert.equal(payload.property_type, apiValue);
    assert.equal(
      listingFormDataFromDraft({ property_type: payload.property_type }).propertyType,
      label,
    );
  }
});
