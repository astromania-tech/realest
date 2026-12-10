import type { PropertyFormData } from "@/lib/hooks/usePropertyListingForm";

const propertyTypeApiValues: Record<string, string> = {
  Apartment: "apartment",
  Duplex: "duplex",
  Bungalow: "bungalow",
  "Boys Quarters (BQ)": "flat",
  "Self-contained": "self_contained",
  "Mini Flat": "mini_flat",
  "Face-me-I-face-you": "room_and_parlor",
  Mansion: "house",
  Terrace: "terrace",
  "Semi-detached": "semi_detached_house",
  Detached: "detached_house",
  Penthouse: "penthouse",
};

const propertyTypeFormValues = Object.fromEntries(
  Object.entries(propertyTypeApiValues).map(([label, value]) => [value, label]),
);

const listingTypeApiValues: Record<PropertyFormData["purpose"], string> = {
  rent: "for_rent",
  sale: "for_sale",
  lease: "for_lease",
  shortlet: "short_let",
  location: "location",
};

const listingTypeFormValues: Record<string, PropertyFormData["purpose"]> = {
  for_rent: "rent",
  for_sale: "sale",
  for_lease: "lease",
  short_let: "shortlet",
  location: "location",
};

type UnknownRecord = Record<string, unknown>;

function asRecord(value: unknown): UnknownRecord | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as UnknownRecord)
    : null;
}

function text(value: unknown, fallback = ""): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return fallback;
}

function numberValue(value: string, minimum = 0, maximum = Number.POSITIVE_INFINITY): number | undefined {
  if (!value.trim()) return undefined;
  const parsed = Number(value.replace(/,/g, ""));
  return Number.isFinite(parsed) && parsed >= minimum && parsed <= maximum ? parsed : undefined;
}

function coordinates(value: unknown): { lat: string; lng: string } {
  const point = asRecord(value);
  return { lat: text(point?.lat), lng: text(point?.lng) };
}

function snapshotForProperty(property: unknown): UnknownRecord | null {
  const row = asRecord(property);
  const details = Array.isArray(row?.property_details) ? row.property_details : [];
  const metadata = asRecord(asRecord(details[0])?.metadata);
  return asRecord(metadata?.listing_wizard);
}

export function listingWizardMetadataFromFormData(
  formData: PropertyFormData,
  currentStep: number,
) {
  const { images: _images, documents: _documents, ...savedFormData } = formData;
  return {
    // The metadata schema requires these groups; wizard-specific values live in the versioned snapshot.
    road: {},
    bq: {},
    listing_wizard: {
      version: 1,
      current_step: Math.max(1, Math.min(7, Math.floor(currentStep))),
      form_data: savedFormData,
    },
  };
}

export function listingDraftPayloadFromFormData(
  formData: PropertyFormData,
  currentStep: number,
) {
  const propertyType =
    propertyTypeApiValues[formData.propertyType] ??
    formData.propertyType.toLowerCase().replace(/\s+/g, "_");

  return {
    title: formData.title.trim() || "Untitled draft",
    property_type: propertyType || "house",
    listing_type: listingTypeApiValues[formData.purpose] ?? "for_sale",
    price: numberValue(formData.price) ?? 0,
    price_frequency: formData.purpose === "rent" ? "yearly" : "sale",
    address: formData.address.trim() || formData.area.trim() || formData.lga.trim() || "Draft address",
    city: formData.lga.trim() || formData.area.trim() || "Draft location",
    state: formData.state || undefined,
    description: formData.description,
    latitude: numberValue(formData.coordinates.lat, -90, 90),
    longitude: numberValue(formData.coordinates.lng, -180, 180),
    bedrooms: numberValue(formData.bedrooms),
    bathrooms: numberValue(formData.bathrooms),
    square_feet: numberValue(formData.size, 1),
    year_built: numberValue(formData.yearBuilt, 1900, new Date().getFullYear()),
    status: "draft" as const,
    metadata: listingWizardMetadataFromFormData(formData, currentStep),
    amenities: formData.amenities,
    features: {
      infrastructure: formData.infrastructure,
      security: formData.security,
    },
  };
}

export function listingWizardStepFromDraft(property: unknown, totalSteps = 7): number {
  const step = snapshotForProperty(property)?.current_step;
  if (typeof step !== "number" || !Number.isFinite(step)) return 1;
  return Math.max(1, Math.min(totalSteps, Math.floor(step)));
}

export function listingFormDataFromDraft(property: unknown): Partial<PropertyFormData> {
  const row = asRecord(property);
  const wizard = snapshotForProperty(property);
  const savedFormData = asRecord(wizard?.form_data);
  const details = Array.isArray(row?.property_details) ? row.property_details : [];
  const metadata = asRecord(asRecord(details[0])?.metadata);
  const media = Array.isArray(row?.property_media) ? row.property_media : [];
  const documents = Array.isArray(row?.property_documents) ? row.property_documents : [];
  const restoredCoordinates = coordinates(savedFormData?.coordinates);

  return {
    ...((savedFormData ?? {}) as Partial<PropertyFormData>),
    title: text(savedFormData?.title, text(row?.title)),
    description: text(savedFormData?.description, text(row?.description)),
    propertyType: text(
      savedFormData?.propertyType,
      propertyTypeFormValues[text(row?.property_type)] ?? text(row?.property_type),
    ),
    purpose:
      (text(savedFormData?.purpose) as PropertyFormData["purpose"] | "") ||
      listingTypeFormValues[text(row?.listing_type)] ||
      "rent",
    state: text(savedFormData?.state, text(row?.state)),
    lga: text(savedFormData?.lga, text(row?.city)),
    area: text(savedFormData?.area),
    address: text(savedFormData?.address, text(row?.address)),
    coordinates:
      savedFormData && asRecord(savedFormData.coordinates)
        ? restoredCoordinates
        : { lat: text(row?.latitude), lng: text(row?.longitude) },
    bedrooms: text(savedFormData?.bedrooms, text(row?.bedrooms)),
    bathrooms: text(savedFormData?.bathrooms, text(row?.bathrooms)),
    size: text(savedFormData?.size, text(row?.square_feet)),
    yearBuilt: text(savedFormData?.yearBuilt, text(row?.year_built)),
    price: text(savedFormData?.price, text(row?.price)),
    images: media.flatMap((value) => {
      const url = asRecord(value)?.media_url;
      return typeof url === "string" ? [url] : [];
    }),
    documents: documents.flatMap((value) => {
      const document = asRecord(value);
      if (typeof document?.document_url !== "string") return [];
      return [{
        url: document.document_url,
        name: text(document.file_name, "Property document"),
        ...(typeof document.document_type === "string" && document.document_type
          ? { documentType: document.document_type }
          : {}),
        ...(typeof document.file_size === "number" && document.file_size > 0
          ? { fileSize: document.file_size }
          : {}),
      }];
    }),
    amenities: Array.isArray(savedFormData?.amenities)
      ? savedFormData.amenities.filter((value): value is string => typeof value === "string")
      : Array.isArray(metadata?.amenities)
        ? metadata.amenities.filter((value): value is string => typeof value === "string")
        : [],
    infrastructure: Array.isArray(savedFormData?.infrastructure)
      ? savedFormData.infrastructure.filter((value): value is string => typeof value === "string")
      : [],
    security: Array.isArray(savedFormData?.security)
      ? savedFormData.security.filter((value): value is string => typeof value === "string")
      : [],
  };
}
