import assert from "node:assert/strict";
import { test } from "node:test";
import { canManagePropertyDocuments } from "../listings/document-access";
import {
  fallbackValidationSubmissionKey,
  resolveValidationSubmissionKey,
  sameValidationSubmissionPayload,
  scopeValidationSubmissionKey,
} from "./submit-idempotency";

test("submit keys are scoped to the authenticated user and stable across retries", () => {
  const first = scopeValidationSubmissionKey("user-1", "attempt-1");
  const retry = scopeValidationSubmissionKey("user-1", "attempt-1");

  assert.equal(first, "listing-submit:user-1:attempt-1");
  assert.equal(retry, first);
  assert.notEqual(scopeValidationSubmissionKey("user-2", "attempt-1"), first);
});

test("malformed idempotency headers are rejected", () => {
  assert.throws(() => scopeValidationSubmissionKey("user-1", "   "), /1 to 200/);
  assert.throws(() => scopeValidationSubmissionKey("user-1", "x".repeat(201)), /1 to 200/);
  assert.equal(scopeValidationSubmissionKey("user-1", null), null);
});

test("draft media and document uploads do not resolve a validation job key", () => {
  assert.equal(resolveValidationSubmissionKey({
    status: "draft",
    storedKey: null,
    generatedKey: "generated",
  }), null);
});

test("retry and asset callers reuse the persisted key", () => {
  const key = "listing-submit:user-1:attempt-1";
  assert.equal(resolveValidationSubmissionKey({
    status: "pending_ml_validation",
    storedKey: key,
    requestedKey: key,
    generatedKey: "unused",
  }), key);
  assert.equal(resolveValidationSubmissionKey({
    status: "pending_ml_validation",
    storedKey: key,
    generatedKey: "unused",
  }), key);
});

test("a new accepted submit uses its supplied key or a fresh server key", () => {
  assert.equal(resolveValidationSubmissionKey({
    status: "pending_ml_validation",
    storedKey: "old",
    requestedKey: "new",
    generatedKey: "unused",
    newSubmission: true,
  }), "new");
  assert.equal(resolveValidationSubmissionKey({
    status: "pending_ml_validation",
    storedKey: "old",
    generatedKey: "new-server-key",
    newSubmission: true,
  }), "new-server-key");
});

test("document metadata access is limited to the owner, assigned agent, or admin", () => {
  const base = {
    role: "owner",
    propertyOwnerId: "owner-1",
    propertyAgentId: "agent-1",
    userOwnerId: null,
    userAgentId: null,
  };

  assert.equal(canManagePropertyDocuments({ ...base, userOwnerId: "owner-1" }), true);
  assert.equal(canManagePropertyDocuments({ ...base, role: "agent", userAgentId: "agent-1" }), true);
  assert.equal(canManagePropertyDocuments({ ...base, role: "admin" }), true);
  assert.equal(canManagePropertyDocuments({ ...base, role: "agent", userAgentId: "agent-2" }), false);
  assert.equal(canManagePropertyDocuments({ ...base, role: "seeker", userOwnerId: "owner-1" }), false);
  assert.equal(canManagePropertyDocuments({ ...base, role: "owner", userAgentId: "agent-1" }), false);
});


test("fallback POST keys deduplicate reordered payloads and scope them by user", () => {
  const first = fallbackValidationSubmissionKey("user-1", {
    listing: { title: "House", city: "Lagos" },
    details: { amenities: { pool: false, parking: true } },
  });
  const reordered = fallbackValidationSubmissionKey("user-1", {
    details: { amenities: { parking: true, pool: false } },
    listing: { city: "Lagos", title: "House" },
  });

  assert.equal(first, reordered);
  assert.notEqual(fallbackValidationSubmissionKey("user-2", {
    listing: { title: "House", city: "Lagos" },
    details: { amenities: { pool: false, parking: true } },
  }), first);
});

test("simultaneous and repeated headerless POST retries share one stable fallback key", async () => {
  const normalizedBody = {
    listing: { status: "pending_ml_validation", title: "House", city: "Lagos", price: 250000 },
    details: { amenities: { pool: false, parking: true } },
  };
  const simultaneous = await Promise.all(
    Array.from({ length: 32 }, () => Promise.resolve(fallbackValidationSubmissionKey("user-1", normalizedBody))),
  );
  const retry = fallbackValidationSubmissionKey("user-1", normalizedBody);

  assert.equal(new Set(simultaneous).size, 1);
  assert.equal(retry, simultaneous[0]);
});


test("pending submit comparison replays identical data and detects edits", () => {
  assert.equal(sameValidationSubmissionPayload(
    { listing: { title: "House", price: 250000 }, details: { amenities: { pool: false } } },
    { details: { amenities: { pool: false } }, listing: { price: 250000, title: "House" } },
  ), true);
  assert.equal(sameValidationSubmissionPayload(
    { listing: { title: "House", price: 250000 }, details: { amenities: { pool: false } } },
    { listing: { title: "Updated House", price: 250000 }, details: { amenities: { pool: false } } },
  ), false);
  assert.equal(sameValidationSubmissionPayload({ listing: { price: 250000 } }, { listing: { price: 250000 } }), true);
});
