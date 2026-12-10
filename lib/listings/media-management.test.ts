import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  canManageListingMedia,
  deleteListingMediaRecordBeforeStorage,
  isValidPropertyMediaSize,
  mediaTypeForMimeType,
  PROPERTY_MEDIA_MAX_FILE_SIZE,
  propertyMediaAccessWhere,
  propertyMediaStoragePath,
  safePropertyMediaFileName,
} from "./media-management";

const read = (path: string) => readFileSync(path, "utf8");

test("media writes are allowed for drafts and pending validation only", () => {
  assert.equal(canManageListingMedia("draft"), true);
  assert.equal(canManageListingMedia("pending_ml_validation"), true);
  assert.equal(canManageListingMedia("live"), false);
  assert.equal(canManageListingMedia("pending_vetting"), false);
  assert.equal(canManageListingMedia("rejected"), false);
});

test("media MIME allowlist matches the supported image and video types and 10 MB limit", () => {
  assert.equal(mediaTypeForMimeType("image/jpeg"), "image");
  assert.equal(mediaTypeForMimeType("image/png"), "image");
  assert.equal(mediaTypeForMimeType("image/webp"), "image");
  assert.equal(mediaTypeForMimeType("video/mp4"), "video");
  assert.equal(mediaTypeForMimeType("image/gif"), null);
  assert.equal(mediaTypeForMimeType("video/quicktime"), null);
  assert.equal(mediaTypeForMimeType("toString"), null);
  assert.equal(PROPERTY_MEDIA_MAX_FILE_SIZE, 10 * 1024 * 1024);
  assert.equal(isValidPropertyMediaSize(0), false);
  assert.equal(isValidPropertyMediaSize(1), true);
  assert.equal(isValidPropertyMediaSize(PROPERTY_MEDIA_MAX_FILE_SIZE), true);
  assert.equal(isValidPropertyMediaSize(PROPERTY_MEDIA_MAX_FILE_SIZE + 1), false);
  assert.equal(safePropertyMediaFileName("../private/path.png", "image/png"), "___private_path.png");
  assert.equal(safePropertyMediaFileName("photo", "image/jpeg"), "photo.jpg");
  assert.equal(safePropertyMediaFileName("photo.gif", "image/gif"), null);
});

test("media route access is scoped to owners, assigned agents, or admins", () => {
  assert.deepEqual(propertyMediaAccessWhere("owner", "owner-profile", "listing-id"), {
    id: "listing-id",
    owners: { profile_id: "owner-profile" },
  });
  assert.deepEqual(propertyMediaAccessWhere("agent", "agent-profile", "listing-id"), {
    id: "listing-id",
    OR: [
      { owners: { profile_id: "agent-profile" } },
      { agent: { profile_id: "agent-profile" } },
    ],
  });
  assert.deepEqual(propertyMediaAccessWhere("admin", "admin-profile", "listing-id"), { id: "listing-id" });
  assert.equal(propertyMediaAccessWhere("seeker", "seeker-profile", "listing-id"), null);
});

test("managed media URLs resolve only to storage objects under the same listing", () => {
  const base = "https://example.supabase.co/storage/v1/object/public/property-media/";
  const listingId = "listing-uuid";

  assert.equal(
    propertyMediaStoragePath(
      `${base}user-uuid/${listingId}/photo.webp`,
      base,
      listingId,
    ),
    `user-uuid/${listingId}/photo.webp`,
  );
  assert.equal(propertyMediaStoragePath("https://cdn.example/photo.webp", base, listingId), null);
  assert.throws(
    () => propertyMediaStoragePath(`${base}other-user/other-listing/photo.webp`, base, listingId),
    /outside the requested property folder/,
  );
  assert.throws(
    () => propertyMediaStoragePath(`${base}user-uuid/%2E%2E/photo.webp`, base, listingId),
    /outside the requested property folder/,
  );
  assert.equal(propertyMediaStoragePath(`${base}user-uuid/%E0%A4%A/photo.webp`, base, listingId), null);
});

test("owner media UI and write APIs use the persistent media contract", () => {
  const page = read("app/(dashboard)/owner/listings/[id]/media/page.tsx");
  const uploadRoute = read("app/api/dashboard/listings/[id]/media/route.ts");
  const itemRoute = read("app/api/dashboard/listings/[id]/media/[mediaId]/route.ts");
  const uploadUtils = read("lib/utils/upload-utils.ts");

  assert.match(page, /\/api\/dashboard\/listings\/\$\{propertyId\}\/media/);
  assert.match(page, /\/api\/dashboard\/listings\/\$\{propertyId\}\/media\/\$\{mediaId\}/);
  assert.doesNotMatch(page, /TODO: Implement actual file upload|Mock Media/);
  assert.match(page, /xhr\.upload\.addEventListener\("progress"/);
  assert.match(page, /role="progressbar"/);
  assert.match(uploadRoute, /canManageListingMedia\(property\.status\)/);
  assert.match(uploadRoute, /mediaTypeForMimeType\(file\.type\)/);
  assert.match(uploadRoute, /safePropertyMediaFileName\(file\.name, file\.type\)/);
  assert.match(uploadRoute, /isValidPropertyMediaSize\(file\.size\)/);
  assert.equal([...uploadRoute.matchAll(/You do not have access to this property/g)].length, 2);
  assert.ok(uploadRoute.indexOf("getAuthUser()") < uploadRoute.indexOf("generateSignedUrl("));
  assert.ok(uploadRoute.indexOf("accessibleProperty") < uploadRoute.indexOf("generateSignedUrl("));
  assert.ok(uploadUtils.indexOf("createClient()") < uploadUtils.indexOf("createSignedUploadUrl(filePath)"));
  assert.match(uploadUtils, /\$\{input\.user_id\}\/\$\{input\.property_id\}/);
  assert.match(itemRoute, /propertyMediaAccessWhere\(/);
  assert.match(itemRoute, /You do not have access to this property[\s\S]{0,80}status: 403/);
  assert.match(itemRoute, /property_id: propertyId/);
  assert.match(itemRoute, /storage\.from\("property-media"\)/);
  assert.match(itemRoute, /storage\.remove\(\[storagePath\]\)/);
  assert.match(itemRoute, /canManageListingMedia\(property\.status\)/);
  assert.match(itemRoute, /where: \{ id: authorized\.mediaId, property_id: authorized\.propertyId \}/);
  assert.match(itemRoute, /where: \{ property_id: authorized\.propertyId, is_featured: true \}/);
  assert.match(itemRoute, /if \(updated\.count !== 1\) throw new MediaNoLongerExistsError\(\)/);

  const generatedSpec = JSON.parse(read("lib/openapi/generated.json")) as {
    paths: Record<string, Record<string, unknown>>;
  };
  assert.ok(generatedSpec.paths["/api/dashboard/listings/{id}/media/{mediaId}"].patch);
  assert.ok(generatedSpec.paths["/api/dashboard/listings/{id}/media/{mediaId}"].delete);
});

test("featured media writes lock the property row before changing featured flags", () => {
  const uploadRoute = read("app/api/dashboard/listings/[id]/media/route.ts");
  const itemRoute = read("app/api/dashboard/listings/[id]/media/[mediaId]/route.ts");
  const uploadTransaction = uploadRoute.slice(uploadRoute.indexOf("const transactionResult = await prisma.$transaction"));
  const featureTransaction = itemRoute.slice(itemRoute.indexOf("await prisma.$transaction(async (tx) =>"));

  assert.match(uploadTransaction, /tx\.\$queryRaw<Array<\{ id: string; status: string \| null \}>>`[\s\S]*SELECT id, status FROM public\.properties[\s\S]*FOR UPDATE/);
  assert.ok(uploadTransaction.indexOf("FOR UPDATE") < uploadTransaction.indexOf("tx.property_media.updateMany"));
  assert.ok(uploadTransaction.indexOf("FOR UPDATE") < uploadTransaction.indexOf("tx.property_media.create"));
  assert.match(featureTransaction, /tx\.\$queryRaw`SELECT id FROM properties WHERE id = \$\{authorized\.propertyId\}::uuid FOR UPDATE`/);
  assert.ok(featureTransaction.indexOf("FOR UPDATE") < featureTransaction.indexOf("tx.property_media.updateMany"));
});

test("media upload rechecks the listing state after locking the property row", () => {
  const uploadRoute = read("app/api/properties/[id]/media/route.ts");
  const transaction = uploadRoute.slice(uploadRoute.indexOf("const result = await prisma.$transaction"));
  const lock = transaction.indexOf("for update");
  const stateCheck = transaction.indexOf("canManageListingMedia(lockedProperty.status");
  const mediaWrite = transaction.indexOf("tx.property_media.create");
  const queueWrite = transaction.indexOf("enqueueTrustRead(propertyId, user.id, tx)");

  assert.ok(lock >= 0, "the listing row must be locked");
  assert.ok(stateCheck > lock, "the status check must use the locked row");
  assert.ok(mediaWrite > stateCheck, "a state change must block media insertion");
  assert.ok(queueWrite > stateCheck, "a state change must block validation enqueue");
});

test("media deletion removes the database row before cleaning up storage", async () => {
  const steps: string[] = [];
  const result = await deleteListingMediaRecordBeforeStorage({
    deleteRecord: async () => { steps.push("database"); return 1; },
    removeStorageObject: async () => { steps.push("storage"); return { error: null }; },
  });

  assert.deepEqual(steps, ["database", "storage"]);
  assert.deepEqual(result, { kind: "deleted" });
});

test("a missing media row does not delete a storage object", async () => {
  let storageCalled = false;
  const result = await deleteListingMediaRecordBeforeStorage({
    deleteRecord: async () => 0,
    removeStorageObject: async () => { storageCalled = true; return { error: null }; },
  });

  assert.equal(storageCalled, false);
  assert.deepEqual(result, { kind: "not_found" });
});

test("storage cleanup failure is reported after removing the listing record", async () => {
  const steps: string[] = [];
  const storageError = new Error("storage unavailable");
  const result = await deleteListingMediaRecordBeforeStorage({
    deleteRecord: async () => { steps.push("database"); return 1; },
    removeStorageObject: async () => { steps.push("storage"); return { error: storageError }; },
  });

  assert.deepEqual(steps, ["database", "storage"]);
  assert.equal(result.kind, "storage_cleanup_failed");
  if (result.kind === "storage_cleanup_failed") assert.equal(result.error, storageError);
});

test("a failed database delete leaves the storage object untouched", async () => {
  let storageCalled = false;
  await assert.rejects(
    deleteListingMediaRecordBeforeStorage({
      deleteRecord: async () => { throw new Error("database unavailable"); },
      removeStorageObject: async () => { storageCalled = true; return { error: null }; },
    }),
    /database unavailable/,
  );
  assert.equal(storageCalled, false);
});

test("media deletion UI shows a warning when storage cleanup is incomplete", () => {
  const page = readFileSync("app/(dashboard)/owner/listings/[id]/media/page.tsx", "utf8");
  assert.match(page, /body\.storageCleanupWarning/);
  assert.ok(page.includes('"Media deleted. " + body.storageCleanupWarning'));
});
