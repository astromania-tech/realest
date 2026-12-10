import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  canManageListingMedia,
  isValidPropertyMediaSize,
  mediaTypeForMimeType,
  PROPERTY_MEDIA_MAX_FILE_SIZE,
  propertyMediaAccessWhere,
  safePropertyMediaFileName,
} from "../../lib/listings/media-management";
import { scoreEvalResults } from "./score";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const spec = JSON.parse(readFileSync(join(root, "evals/listing-media/cases.json"), "utf8")) as {
  threshold: number;
  cases: Array<{ id: string; check: string }>;
};
const source = (path: string) => readFileSync(join(root, path), "utf8");
const uploadRoute = source("app/api/dashboard/listings/[id]/media/route.ts");
const itemRoute = source("app/api/dashboard/listings/[id]/media/[mediaId]/route.ts");
const page = source("app/(dashboard)/owner/listings/[id]/media/page.tsx");
const uploadUtils = source("lib/utils/upload-utils.ts");
const openApi = JSON.parse(source("lib/openapi/generated.json")) as {
  paths: Record<string, Record<string, unknown>>;
};

const checks: Record<string, () => boolean> = {
  editable_statuses: () => canManageListingMedia("draft") && canManageListingMedia("pending_ml_validation"),
  locked_statuses: () => !canManageListingMedia("live") && !canManageListingMedia("rejected"),
  mime_allowlist: () =>
    mediaTypeForMimeType("image/jpeg") === "image" &&
    mediaTypeForMimeType("image/png") === "image" &&
    mediaTypeForMimeType("image/webp") === "image" &&
    mediaTypeForMimeType("video/mp4") === "video" &&
    mediaTypeForMimeType("image/gif") === null &&
    mediaTypeForMimeType("video/quicktime") === null,
  size_limit: () =>
    PROPERTY_MEDIA_MAX_FILE_SIZE === 10 * 1024 * 1024 &&
    /isValidPropertyMediaSize\(file\.size\)/.test(uploadRoute) &&
    !isValidPropertyMediaSize(0) &&
    isValidPropertyMediaSize(PROPERTY_MEDIA_MAX_FILE_SIZE) &&
    !isValidPropertyMediaSize(PROPERTY_MEDIA_MAX_FILE_SIZE + 1),
  ownership_scope: () =>
    Boolean(propertyMediaAccessWhere("owner", "owner", "property")) &&
    Boolean(propertyMediaAccessWhere("agent", "agent", "property")) &&
    Boolean(propertyMediaAccessWhere("admin", "admin", "property")) &&
    propertyMediaAccessWhere("seeker", "seeker", "property") === null,
  cross_user_forbidden: () =>
    [...uploadRoute.matchAll(/You do not have access to this property/g)].length === 2 &&
    /You do not have access to this property[\s\S]{0,80}status: 403/.test(itemRoute) &&
    uploadRoute.indexOf("getAuthUser()") < uploadRoute.indexOf("generateSignedUrl(") &&
    uploadRoute.indexOf("accessibleProperty") < uploadRoute.indexOf("generateSignedUrl("),
  safe_storage_name: () =>
    safePropertyMediaFileName("../escape/photo.jpg", "image/jpeg") === "___escape_photo.jpg" &&
    safePropertyMediaFileName("video", "video/mp4") === "video.mp4",
  mutation_scope: () =>
    /where: \{ id: mediaIdResult\.data, property_id: propertyIdResult\.data \}/.test(itemRoute) &&
    /where: \{ id: authorized\.mediaId, property_id: authorized\.propertyId \}/.test(itemRoute) &&
    /storage\.remove\(\[storagePath\]\)/.test(itemRoute) &&
    /propertyMediaStoragePath\(/.test(itemRoute) &&
    /canManageListingMedia\(property\.status\)/.test(itemRoute) &&
    /where: \{ property_id: authorized\.propertyId, is_featured: true \}/.test(itemRoute) &&
    /updated\.count !== 1/.test(itemRoute) &&
    Boolean(openApi.paths["/api/dashboard/listings/{id}/media/{mediaId}"]?.patch) &&
    Boolean(openApi.paths["/api/dashboard/listings/{id}/media/{mediaId}"]?.delete) &&
    /createClient\(\)/.test(uploadUtils) &&
    /\$\{input\.user_id\}\/\$\{input\.property_id\}/.test(uploadUtils),
  database_failure_preserves_storage: () => {
    const deletionHelper = source("lib/listings/media-management.ts");
    const databaseDelete = deletionHelper.indexOf("const deletedCount = await input.deleteRecord();");
    const storageDelete = deletionHelper.indexOf("await input.removeStorageObject()");
    return databaseDelete !== -1 && storageDelete > databaseDelete &&
      itemRoute.includes("storageCleanupWarning:") &&
      !itemRoute.includes("{ status: 502 }");
  },
  delete_ordering: () => {
    const deletionHelper = source("lib/listings/media-management.ts");
    const databaseDelete = deletionHelper.indexOf("const deletedCount = await input.deleteRecord();");
    const storageDelete = deletionHelper.indexOf("await input.removeStorageObject()");
    return databaseDelete !== -1 && storageDelete > databaseDelete;
  },
  featured_write_serialization: () => {
    const uploadTransaction = uploadRoute.slice(uploadRoute.indexOf("const transactionResult = await prisma.$transaction"));
    const featureTransaction = itemRoute.slice(itemRoute.indexOf("await prisma.$transaction(async (tx) =>"));
    return /tx\.\$queryRaw<Array<\{ id: string; status: string \| null \}>>`[\s\S]*SELECT id, status FROM public\.properties[\s\S]*FOR UPDATE/.test(uploadTransaction) &&
      uploadTransaction.indexOf("FOR UPDATE") < uploadTransaction.indexOf("tx.property_media.updateMany") &&
      uploadTransaction.indexOf("FOR UPDATE") < uploadTransaction.indexOf("tx.property_media.create") &&
      /tx\.\$queryRaw`SELECT id FROM properties WHERE id = \$\{authorized\.propertyId\}::uuid FOR UPDATE`/.test(featureTransaction) &&
      featureTransaction.indexOf("FOR UPDATE") < featureTransaction.indexOf("tx.property_media.updateMany");
  },
  locked_status_transaction: () => {
    const dashboardTransaction = uploadRoute.slice(uploadRoute.indexOf("const transactionResult = await prisma.$transaction"));
    const propertyRoute = source("app/api/properties/[id]/media/route.ts");
    const propertyTransaction = propertyRoute.slice(propertyRoute.indexOf("const result = await prisma.$transaction"));
    const dashboardLock = dashboardTransaction.indexOf("FOR UPDATE");
    const dashboardState = dashboardTransaction.indexOf("canManageListingMedia(lockedProperty.status");
    const propertyLock = propertyTransaction.indexOf("for update");
    const propertyState = propertyTransaction.indexOf("canManageListingMedia(lockedProperty.status");
    return dashboardLock >= 0 && dashboardState > dashboardLock
      && dashboardTransaction.indexOf("tx.property_media.create") > dashboardState
      && propertyLock >= 0 && propertyState > propertyLock
      && propertyTransaction.indexOf("tx.property_media.create") > propertyState
      && propertyTransaction.indexOf("enqueueTrustRead(propertyId, user.id, tx)") > propertyState;
  },
  cleanup_warning_reaches_user: () =>
    page.includes("body.storageCleanupWarning") &&
    page.includes('"Media deleted. " + body.storageCleanupWarning'),
  real_ui_flow: () =>
    /\/api\/dashboard\/listings\/\$\{propertyId\}\/media/.test(page) &&
    /\/api\/dashboard\/listings\/\$\{propertyId\}\/media\/\$\{mediaId\}/.test(page) &&
    /role="alert"/.test(page) &&
    /xhr\.upload\.addEventListener\("progress"/.test(page) &&
    /role="progressbar"/.test(page) &&
    /image\/jpeg,image\/png,image\/webp,video\/mp4/.test(page) &&
    !/TODO: Implement actual file upload|Mock Media/.test(page) &&
    /canManageListingMedia\(property\.status\)/.test(uploadRoute),
};

const results = spec.cases.map(({ id, check }) => {
  const passed = checks[check]?.() ?? false;
  console.log((passed ? "pass" : "FAIL") + "  " + id);
  return passed;
});
const result = scoreEvalResults(results);
console.log(`${result.passed}/${result.total} passed; score ${result.score} threshold ${spec.threshold}`);
if (result.score < spec.threshold) process.exit(1);
