export const CLIENT_LISTING_WRITE_STATUSES = [
  "draft",
  "pending_ml_validation",
] as const;

export type ClientListingWriteStatus = (typeof CLIENT_LISTING_WRITE_STATUSES)[number];

export type ClientListingWriteState =
  | { ok: true; status: ClientListingWriteStatus | undefined }
  | { ok: false; error: string };

export function resolveListingCreateState(status: ClientListingWriteStatus | undefined) {
  const isDraft = status !== "pending_ml_validation";
  return {
    isDraft,
    status: isDraft ? "draft" as const : "pending_ml_validation" as const,
  };
}

/**
 * Accept only the two marketplace write intents. The API maps these intents to
 * persisted listing state; clients cannot write publication or verification outcomes.
 */
export function parseClientListingWriteState(body: unknown): ClientListingWriteState {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, error: "Invalid property data" };
  }

  const payload = body as Record<string, unknown>;
  if (Object.prototype.hasOwnProperty.call(payload, "verification_status")) {
    return { ok: false, error: "Verification status is managed by RealEST" };
  }

  const status = payload.status;
  if (status === undefined) return { ok: true, status: undefined };
  if (CLIENT_LISTING_WRITE_STATUSES.includes(status as ClientListingWriteStatus)) {
    return { ok: true, status: status as ClientListingWriteStatus };
  }

  return {
    ok: false,
    error: "Status must be draft or pending_ml_validation",
  };
}

export type ListingSource = "owner" | "agent";

/** Owner and agent accounts cannot relabel their listings as the other source. */
export function resolveListingSource(role: string, requested: ListingSource): ListingSource {
  if (role === "owner" || role === "agent") return role;
  return requested;
}
