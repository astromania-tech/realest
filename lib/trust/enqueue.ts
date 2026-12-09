import { randomUUID } from "node:crypto";
import { prisma, Prisma } from "@/lib/prisma";
import { enqueueValidationJob } from "@/lib/validation/validation-job-worker";
import { resolveValidationSubmissionKey } from "@/lib/validation/submit-idempotency";
import { beginPrecheck } from "@/lib/trust/visit-store";

type EnqueueDb = Prisma.TransactionClient;

async function enqueueTrustReadInTransaction(propertyId: string, requestedBy: string | null, db: EnqueueDb) {
  const rows = await db.$queryRaw<Array<{ status: string | null; validation_submission_key: string | null }>>`
    select status, validation_submission_key
    from public.properties
    where id = ${propertyId}::uuid
    for update
  `;
  const property = rows[0];
  if (!property || property.status !== "pending_ml_validation") return null;

  const key = resolveValidationSubmissionKey({
    status: property.status,
    storedKey: property.validation_submission_key,
    generatedKey: "listing-submit:" + propertyId + ":" + randomUUID(),
  });
  if (!key) return null;

  if (property.validation_submission_key !== key) {
    await db.$executeRaw`
      update public.properties
      set validation_submission_key = ${key}, updated_at = now()
      where id = ${propertyId}::uuid
        and status = 'pending_ml_validation'
    `;
  }

  await beginPrecheck(propertyId, db);
  return enqueueValidationJob({
    propertyId,
    jobKind: "property",
    source: "trust-reader",
    requestPayload: { kind: "property", propertyId },
    requestedBy,
    idempotencyKey: key,
    db,
  });
}

export async function enqueueTrustRead(
  propertyId: string,
  requestedBy?: string | null,
  db?: Prisma.TransactionClient,
) {
  if (db) return enqueueTrustReadInTransaction(propertyId, requestedBy ?? null, db);
  return prisma.$transaction((tx) => enqueueTrustReadInTransaction(propertyId, requestedBy ?? null, tx));
}
