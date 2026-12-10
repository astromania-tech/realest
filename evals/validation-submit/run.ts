import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  fallbackValidationSubmissionKey,
  resolveValidationSubmissionKey,
  scopeValidationSubmissionKey,
} from "../../lib/validation/submit-idempotency.ts";
import { canClientUpdateListingStatus, parseClientListingWriteState, resolveListingCreateState } from "../../lib/listings/write-status.ts";

const cases = JSON.parse(readFileSync("evals/validation-submit/cases.json", "utf8")) as Array<{ id: string; expectedJobs: number }>;
const migration = readFileSync("supabase/migrations/20261209120750_rmvp51_idempotent_validation_submit.sql", "utf8");
const worker = readFileSync("lib/validation/validation-job-worker.ts", "utf8");
const createRoute = readFileSync("app/api/properties/route.ts", "utf8");
const updateRoute = readFileSync("app/api/properties/[id]/route.ts", "utf8");
const form = readFileSync("components/patterns/forms/PropertyListingForm.tsx", "utf8");
const documentPersistence = readFileSync("lib/listings/property-documents.ts", "utf8");
const assetRoutes = [
  "app/api/properties/[id]/media/route.ts",
  "app/api/properties/[id]/documents/route.ts",
  "app/api/dashboard/listings/[id]/media/route.ts",
  "app/api/dashboard/listings/[id]/documents/route.ts",
].map((path) => readFileSync(path, "utf8"));
const documentsRoute = assetRoutes[1];
const documentAccess = readFileSync("lib/listings/document-access.ts", "utf8");
const jobs = new Set<string>();

const enqueue = (status: string, key: string | null) => {
  const resolved = resolveValidationSubmissionKey({
    status,
    storedKey: key,
    generatedKey: "server-generated",
  });
  if (resolved) jobs.add(resolved);
};

const results = new Map<string, boolean>();
enqueue("draft", null);
results.set("draft-assets-do-not-queue", jobs.size === cases[0].expectedJobs);

const firstKey = scopeValidationSubmissionKey("user-1", "submit-1")!;
enqueue("pending_ml_validation", firstKey);
results.set("submit-without-assets-queues-one", jobs.size === cases[1].expectedJobs);
enqueue("pending_ml_validation", firstKey);
enqueue("pending_ml_validation", firstKey);
results.set("many-asset-calls-share-submit-key", jobs.size === cases[2].expectedJobs);
enqueue("pending_ml_validation", firstKey);
results.set("same-submit-retry-shares-key", jobs.size === cases[3].expectedJobs);

const secondKey = scopeValidationSubmissionKey("user-1", "submit-2")!;
enqueue("pending_ml_validation", secondKey);
results.set("new-submit-key-creates-one-new-job", jobs.size === cases[4].expectedJobs);
const correctionKey = "listing-submit:property-1:correction-2";
enqueue("pending_ml_validation", correctionKey);
results.set("correction-resubmit-uses-a-fresh-key", jobs.size === cases[5].expectedJobs);

results.set(
  "database-constraint-covers-concurrent-inserts",
  /create unique index if not exists idx_property_validation_jobs_idempotency_key[\s\S]*where idempotency_key is not null/i.test(migration)
    && /on conflict \(idempotency_key\) where idempotency_key is not null do nothing/i.test(worker),
);

const submitPosition = form.indexOf('method: "PUT"');
const mediaPosition = form.indexOf("/media");
const documentPosition = form.indexOf("await persistListingDocuments(savedDraftId)");
results.set(
  "form-saves-assets-before-final-submit",
  mediaPosition >= 0 && documentPosition >= 0 && submitPosition > mediaPosition && submitPosition > documentPosition
    && documentPersistence.includes("/api/properties/${encodeURIComponent(propertyId)}/documents")
    && form.includes('"Idempotency-Key": idempotencyKey')
    && form.includes('status: "pending_ml_validation"'),
);
results.set(
  "all-asset-routes-share-the-submit-transaction",
  assetRoutes.every((source) => source.includes("prisma.$transaction(async (tx)")
    && source.includes("await enqueueTrustRead(propertyId, user.id, tx)")),
);
results.set(
  "correction-transition-enqueues-atomically",
  assetRoutes[1].includes("resumeAfterCorrection(propertyId, tx)")
    && assetRoutes[3].includes("resumeAfterCorrection(propertyId, tx)")
    && assetRoutes[1].includes("await enqueueTrustRead(propertyId, user.id, tx)")
    && assetRoutes[3].includes("await enqueueTrustRead(propertyId, user.id, tx)"),
);
results.set(
  "documents-authorize-owner-agent-admin-and-skip-draft-queue",
  documentsRoute.includes("canManagePropertyDocuments")
    && documentsRoute.includes('const queued = lockedProperty.status !== "draft"')
    && documentsRoute.includes('if (queued) await enqueueTrustRead(propertyId, user.id, tx)')
    && documentAccess.includes('input.role === "admin"')
    && documentAccess.includes("input.propertyAgentId === input.userAgentId"),
);


const omittedCreate = parseClientListingWriteState({});
results.set(
  "create-omitted-status-defaults-to-draft",
  omittedCreate.ok
    && resolveListingCreateState(omittedCreate.status).isDraft
    && resolveListingCreateState(omittedCreate.status).status === "draft"
    && createRoute.includes("parseClientListingWriteState(body)")
    && createRoute.includes("resolveListingCreateState(writeState.status)"),
);
results.set(
  "create-invalid-status-is-rejected",
  !parseClientListingWriteState({ status: "live" }).ok
    && !parseClientListingWriteState({ status: "active" }).ok
    && !parseClientListingWriteState({ verification_status: "pending" }).ok
    && createRoute.includes("if (!writeState.ok)"),
);
const normalizedSubmitBody = {
  listing: { status: "pending_ml_validation", title: "House", city: "Lagos", price: 250000 },
  details: { amenities: { pool: false, parking: true } },
};
const simultaneousKeys = Array.from(
  { length: 32 },
  () => fallbackValidationSubmissionKey("user-1", normalizedSubmitBody),
);
const postAdvisoryLock = createRoute.indexOf("pg_advisory_xact_lock");
results.set(
  "headerless-simultaneous-post-retries-share-one-key",
  new Set(simultaneousKeys).size === 1
    && fallbackValidationSubmissionKey("user-1", normalizedSubmitBody) === simultaneousKeys[0]
    && createRoute.includes("fallbackValidationSubmissionKey(user.id")
    && postAdvisoryLock >= 0
    && createRoute.slice(postAdvisoryLock).includes("where idempotency_key = ${submissionKey}"),
);
const versionedSubmitKeys = new Set([firstKey, secondKey]);
results.set(
  "put-new-key-creates-versioned-submit-job",
  versionedSubmitKeys.size === cases.find((item) => item.id === "put-new-key-creates-versioned-submit-job")?.expectedJobs
    && updateRoute.includes("requestedSubmissionKey ?? fallbackKey")
    && !updateRoute.includes("requestedSubmissionKey !== storedSubmissionKey")
    && updateRoute.includes("sameValidationSubmissionPayload(requestedPayload, currentPayload)"),
);
results.set(
  "put-accepts-only-draft-to-pending-transition",
  canClientUpdateListingStatus("draft", "pending_ml_validation")
    && !canClientUpdateListingStatus("live", "pending_ml_validation")
    && !canClientUpdateListingStatus("pending_ml_validation", "draft")
    && updateRoute.includes("parseClientListingWriteState(body)")
    && updateRoute.includes("canClientUpdateListingStatus(lockedProperty.status, requestedStatus)")
    && updateRoute.includes("select status, verification_status, validation_submission_key")
    && updateRoute.includes("await enqueueTrustRead(propertyId, user.id, tx)"),
);
results.set(
  "draft-post-and-submit-put-contract-is-preserved",
  createRoute.includes("resolveListingCreateState(writeState.status)")
    && form.includes('status: "draft"')
    && form.includes('status: "pending_ml_validation"')
    && form.includes('"Idempotency-Key": idempotencyKey')
    && form.includes("fetch(`/api/properties/${newPropertyId}`"),
);
results.set(
  "document-transaction-preserves-rmvp62-metadata-and-draft-state",
  documentsRoute.includes("select status")
    && documentsRoute.includes("for update")
    && documentsRoute.includes("lockedProperty.status")
    && documentsRoute.includes("property_id: propertyId")
    && documentsRoute.includes("document_type: validatedData.document_type")
    && documentsRoute.includes("file_size: validatedData.file_size ?? null")
    && documentsRoute.includes("Document saved to draft. Validation starts after listing submission.")
    && documentsRoute.includes("if (queued) await enqueueTrustRead(propertyId, user.id, tx)"),
);
results.set(
  "openapi-documents-optional-idempotency-key",
  createRoute.includes('name: "Idempotency-Key"')
    && updateRoute.includes('name: "Idempotency-Key"')
    && createRoute.includes("required: false")
    && updateRoute.includes("required: false")
    && createRoute.includes("identical normalized request bodies from the same user replay")
    && updateRoute.includes("stable per-user fingerprint"),
);

for (const item of cases) {
  assert.equal(results.get(item.id), true, `failed eval case: ${item.id}`);
  console.log(`pass ${item.id}`);
}
console.log(`validation submit eval ${results.size}/${cases.length}`);
