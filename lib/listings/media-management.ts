export const PROPERTY_MEDIA_WRITE_STATUSES = ["draft", "pending_ml_validation"] as const;
export const PROPERTY_MEDIA_MAX_FILE_SIZE = 10 * 1024 * 1024;

const MEDIA_TYPES_BY_MIME: Readonly<Record<string, "image" | "video">> = {
  "image/jpeg": "image",
  "image/png": "image",
  "image/webp": "image",
  "video/mp4": "video",
};

const FILE_EXTENSIONS_BY_MIME: Readonly<Record<string, string>> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "video/mp4": "mp4",
};

export function canManageListingMedia(status: string): boolean {
  return PROPERTY_MEDIA_WRITE_STATUSES.includes(status as (typeof PROPERTY_MEDIA_WRITE_STATUSES)[number]);
}

export function mediaTypeForMimeType(mimeType: string): "image" | "video" | null {
  return Object.hasOwn(MEDIA_TYPES_BY_MIME, mimeType) ? MEDIA_TYPES_BY_MIME[mimeType] : null;
}

export function safePropertyMediaFileName(fileName: string, mimeType: string): string | null {
  const extension = Object.hasOwn(FILE_EXTENSIONS_BY_MIME, mimeType)
    ? FILE_EXTENSIONS_BY_MIME[mimeType]
    : null;
  if (!extension) return null;

  const stem = fileName
    .replace(/\.[^.]*$/, "")
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .slice(0, 80);
  return `${stem || "property-media"}.${extension}`;
}

export function isValidPropertyMediaSize(size: number): boolean {
  return Number.isInteger(size) && size > 0 && size <= PROPERTY_MEDIA_MAX_FILE_SIZE;
}

/** Build the Prisma relation filter shared by listing media read/write routes. */
export function propertyMediaAccessWhere(role: string, userId: string, propertyId: string) {
  if (role === "admin") return { id: propertyId };
  if (role === "owner") return { id: propertyId, owners: { profile_id: userId } };
  if (role === "agent") {
    return {
      id: propertyId,
      OR: [
        { owners: { profile_id: userId } },
        { agent: { profile_id: userId } },
      ],
    };
  }
  return null;
}

export type ListingMediaDeleteResult =
  | { kind: "not_found" }
  | { kind: "deleted" }
  | { kind: "storage_cleanup_failed"; error: unknown };

/** Delete the visible DB record first, then clean up its storage object. */
export async function deleteListingMediaRecordBeforeStorage(input: {
  deleteRecord: () => Promise<number>;
  removeStorageObject: () => Promise<{ error: unknown | null }>;
}): Promise<ListingMediaDeleteResult> {
  const deletedCount = await input.deleteRecord();
  if (deletedCount !== 1) return { kind: "not_found" };

  try {
    const { error } = await input.removeStorageObject();
    if (error) return { kind: "storage_cleanup_failed", error };
  } catch (error) {
    return { kind: "storage_cleanup_failed", error };
  }

  return { kind: "deleted" };
}

/** Return the storage object path only for this bucket and this property's folder. */
export function propertyMediaStoragePath(
  mediaUrl: string,
  bucketPublicUrl: string,
  propertyId: string,
): string | null {
  let media: URL;
  let bucket: URL;
  try {
    media = new URL(mediaUrl);
    bucket = new URL(bucketPublicUrl);
  } catch {
    return null;
  }

  const bucketPath = bucket.pathname.replace(/\/+$/, "");
  const objectPrefix = `${bucketPath}/`;
  if (media.origin !== bucket.origin || !media.pathname.startsWith(objectPrefix)) return null;

  let objectPath: string;
  try {
    objectPath = decodeURIComponent(media.pathname.slice(objectPrefix.length));
  } catch {
    return null;
  }
  const pathParts = objectPath.split("/");
  if (
    pathParts.length < 3 ||
    pathParts[1] !== propertyId ||
    pathParts.some((part) => !part || part === "." || part === "..")
  ) {
    throw new Error("Media storage object is outside the requested property folder");
  }

  return objectPath;
}
