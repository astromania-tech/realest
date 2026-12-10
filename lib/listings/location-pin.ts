export type ListingLocation = {
  address?: string | null;
  area?: string | null;
  lga?: string | null;
  city?: string | null;
  state?: string | null;
};

export type ListingPin = {
  latitude: number;
  longitude: number;
  addressKey: string;
  placeName: string;
};

export type PinUpdate = {
  requestedLatitude: unknown;
  requestedLongitude: unknown;
  hasRequestedPin: boolean;
};

function coordinateNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function optionalListingCoordinate(value: unknown): number | undefined {
  const coordinate = coordinateNumber(value);
  return coordinate === null ? undefined : coordinate;
}

export function hasValidListingPin(latitude: unknown, longitude: unknown): boolean {
  const lat = coordinateNumber(latitude);
  const lng = coordinateNumber(longitude);
  return (
    lat !== null &&
    lng !== null &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180 &&
    !(lat === 0 && lng === 0)
  );
}

export type ListingPinUpdateKind = "omitted" | "clear" | "set" | "invalid";

export function listingPinUpdateKind(
  latitude: unknown,
  longitude: unknown,
  hasLatitude: boolean,
  hasLongitude: boolean,
): ListingPinUpdateKind {
  if (!hasLatitude && !hasLongitude) return "omitted";
  if (hasLatitude && hasLongitude && latitude === null && longitude === null) return "clear";
  if (hasLatitude && hasLongitude && hasValidListingPin(latitude, longitude)) return "set";
  return "invalid";
}

export function hasValidOptionalListingPin(latitude: unknown, longitude: unknown): boolean {
  return (
    (latitude === undefined && longitude === undefined) ||
    (latitude === null && longitude === null) ||
    hasValidListingPin(latitude, longitude)
  );
}

function normalizeLocationPart(value: string | null | undefined): string {
  return (value ?? "").trim().replace(/\s+/g, " ").toLocaleLowerCase("en");
}

export function listingLocationKey(location: ListingLocation): string {
  return JSON.stringify([
    location.address,
    location.area,
    location.lga,
    location.city,
    location.state,
  ].map(normalizeLocationPart));
}

export function hasConfirmedListingPin(pin: ListingPin | null | undefined, addressKey: string): boolean {
  return Boolean(
    pin &&
    pin.addressKey === addressKey &&
    hasValidListingPin(pin.latitude, pin.longitude)
  );
}

export function hasValidPinAfterUpdate(update: PinUpdate): boolean {
  return update.hasRequestedPin && hasValidListingPin(update.requestedLatitude, update.requestedLongitude);
}

export function listingLocationChanged(
  current: ListingLocation,
  updates: ListingLocation,
): boolean {
  return (["address", "area", "lga", "city", "state"] as const).some((field) => {
    if (!Object.prototype.hasOwnProperty.call(updates, field)) return false;
    return normalizeLocationPart(current[field]) !== normalizeLocationPart(updates[field]);
  });
}
