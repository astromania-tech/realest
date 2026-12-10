export const CLIENT_LISTING_WRITE_STATUSES = [
  "draft",
  "pending_ml_validation",
] as const;

export type ClientListingWriteStatus = (typeof CLIENT_LISTING_WRITE_STATUSES)[number];

export type ClientListingWriteState =
  | { ok: true; status: ClientListingWriteStatus | undefined }
  | { ok: false; error: string };

export class ListingWriteStateError extends Error {
  constructor(message: string, readonly status: 400 | 409 = 400) {
    super(message);
    this.name = "ListingWriteStateError";
  }
}

export function resolveListingCreateState(status: ClientListingWriteStatus | undefined) {
  const isDraft = status !== "pending_ml_validation";
  return {
    isDraft,
    status: isDraft ? "draft" as const : "pending_ml_validation" as const,
  };
}

/** Clients may request draft or submit intent. Verification outcomes remain server-owned. */
export function parseClientListingWriteState(value: unknown): ClientListingWriteState {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { ok: false, error: "Invalid property data" };
  }

  const payload = value as Record<string, unknown>;
  if (Object.prototype.hasOwnProperty.call(payload, "verification_status")) {
    return { ok: false, error: "Verification status is managed by RealEST" };
  }

  const status = payload.status;
  if (status === undefined) return { ok: true, status: undefined };
  if (CLIENT_LISTING_WRITE_STATUSES.includes(status as ClientListingWriteStatus)) {
    return { ok: true, status: status as ClientListingWriteStatus };
  }

  return { ok: false, error: "Status must be draft or pending_ml_validation" };
}

/** Only draft saves and draft-to-pending submits are writable status transitions. */
export function canClientUpdateListingStatus(
  currentStatus: string | null,
  requestedStatus: ClientListingWriteStatus | undefined,
): boolean {
  if (requestedStatus === undefined) return true;
  if (requestedStatus === "draft") return currentStatus === "draft";
  return currentStatus === "draft" || currentStatus === "pending_ml_validation";
}

export type ListingSource = "owner" | "agent";

/** Owner and agent accounts cannot relabel their listings as the other source. */
export function resolveListingSource(role: string, requested: ListingSource): ListingSource {
  if (role === "owner" || role === "agent") return role;
  return requested;
}
