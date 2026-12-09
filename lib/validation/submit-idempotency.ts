import { createHash } from "node:crypto";

export const VALIDATION_SUBMIT_IDEMPOTENCY_HEADER = "Idempotency-Key";
export const MAX_VALIDATION_SUBMIT_KEY_LENGTH = 200;

export function scopeValidationSubmissionKey(userId: string, rawKey: string | null): string | null {
  if (rawKey === null) return null;

  const key = rawKey.trim();
  if (!key || key.length > MAX_VALIDATION_SUBMIT_KEY_LENGTH) {
    throw new Error("Idempotency-Key must contain 1 to 200 characters");
  }

  return `listing-submit:${userId}:${key}`;
}

export function resolveValidationSubmissionKey(input: {
  status: string | null;
  storedKey: string | null;
  requestedKey?: string | null;
  generatedKey: string;
  newSubmission?: boolean;
}): string | null {
  if (input.status !== "pending_ml_validation") return null;
  if (input.requestedKey) return input.requestedKey;
  if (!input.newSubmission && input.storedKey) return input.storedKey;
  return input.generatedKey;
}

export class ValidationSubmissionConflictError extends Error {
  constructor() {
    super("This idempotency key has already been used for another listing submit");
    this.name = "ValidationSubmissionConflictError";
  }
}


function stableSerialize(value: unknown): string {
  if (Array.isArray(value)) {
    return "[" + value.map(stableSerialize).join(",") + "]";
  }
  if (typeof value === "number") return `number:${JSON.stringify(value)}`;
  if (value !== null && typeof value === "object") {
    const decimal = value as { toNumber?: () => number };
    if (typeof decimal.toNumber === "function") return stableSerialize(decimal.toNumber());
    if (value instanceof Date) return stableSerialize(value.toISOString());
    const jsonValue = value as { toJSON?: () => unknown };
    if (typeof jsonValue.toJSON === "function") {
      const serialized = jsonValue.toJSON();
      if (serialized !== value) return stableSerialize(serialized);
    }
    const fields = Object.entries(value as Record<string, unknown>)
      .filter(([, field]) => field !== undefined)
      .sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0);
    return "{" + fields.map(([key, field]) => JSON.stringify(key) + ":" + stableSerialize(field)).join(",") + "}";
  }
  return JSON.stringify(value) ?? "null";
}

/**
 * Compatibility key for accepted POST callers that predate the Idempotency-Key header.
 * Identical normalized request bodies from one user intentionally replay one accepted listing.
 */
export function fallbackValidationSubmissionKey(userId: string, normalizedPayload: unknown): string {
  const digest = createHash("sha256").update(stableSerialize(normalizedPayload)).digest("hex");
  return "listing-submit:" + userId + ":payload:" + digest;
}

export function sameValidationSubmissionPayload(left: unknown, right: unknown): boolean {
  return stableSerialize(left) === stableSerialize(right);
}
