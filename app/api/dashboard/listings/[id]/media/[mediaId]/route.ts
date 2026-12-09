import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getAuthUser } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import {
  canManageListingMedia,
  deleteListingMediaRecordBeforeStorage,
  propertyMediaAccessWhere,
  propertyMediaStoragePath,
} from "@/lib/listings/media-management";
import { enqueueTrustRead } from "@/lib/trust/enqueue";
import type { OpenApiMetadata } from "@/lib/openapi/route-metadata";

const idSchema = z.string().uuid();
const featureSchema = z.object({ is_featured: z.literal(true) }).strict();

class MediaNoLongerExistsError extends Error {}

interface RouteParams {
  params: Promise<{ id: string; mediaId: string }>;
}

export const openApiPATCH: OpenApiMetadata = {
  method: "patch",
  summary: "Feature dashboard property media",
  description: "Mark one property media item as the featured image or video.",
  tags: ["Dashboard"],
  security: [{ bearerAuth: [] }],
  parameters: [
    { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
    { name: "mediaId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
  ],
  requestBody: {
    required: true,
    content: { "application/json": { schema: { type: "object", required: ["is_featured"], properties: { is_featured: { type: "boolean", enum: [true] } } } } },
  },
  responses: {
    "200": { description: "Featured media updated" },
    "400": { description: "Listing is not editable or request is invalid" },
    "401": { description: "Unauthorized" },
    "404": { description: "Listing or media not found" },
  },
};

export const openApiDELETE: OpenApiMetadata = {
  method: "delete",
  summary: "Delete dashboard property media",
  description: "Delete one media item from an editable property owned by or assigned to the requester.",
  tags: ["Dashboard"],
  security: [{ bearerAuth: [] }],
  parameters: [
    { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
    { name: "mediaId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
  ],
  responses: {
    "200": { description: "Media deleted. A storage cleanup warning is included if the file could not be removed." },
    "400": { description: "Listing is not editable" },
    "401": { description: "Unauthorized" },
    "404": { description: "Listing or media not found" },
  },
};

async function authorizeMediaEdit(params: RouteParams["params"]) {
  const { id, mediaId } = await params;
  const propertyIdResult = idSchema.safeParse(id);
  const mediaIdResult = idSchema.safeParse(mediaId);
  if (!propertyIdResult.success || !mediaIdResult.success) {
    return { response: NextResponse.json({ error: "Property or media not found" }, { status: 404 }) };
  }

  const { data: { user }, error: authError } = await getAuthUser();
  if (authError || !user) {
    return { response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }

  const userRow = await prisma.users.findUnique({
    where: { id: user.id },
    select: { role: true },
  });
  if (!userRow) {
    return { response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }

  const accessWhere = propertyMediaAccessWhere(userRow.role, user.id, propertyIdResult.data);
  if (!accessWhere) {
    return { response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }

  const property = await prisma.properties.findUnique({
    where: { id: propertyIdResult.data },
    select: { id: true, status: true },
  });
  if (!property) {
    return { response: NextResponse.json({ error: "Property not found" }, { status: 404 }) };
  }
  const accessibleProperty = await prisma.properties.findFirst({ where: accessWhere, select: { id: true } });
  if (!accessibleProperty) {
    return { response: NextResponse.json({ error: "You do not have access to this property" }, { status: 403 }) };
  }
  if (!canManageListingMedia(property.status)) {
    return { response: NextResponse.json({ error: "Media can only be changed while a listing is a draft or pending review" }, { status: 400 }) };
  }

  const media = await prisma.property_media.findFirst({
    where: { id: mediaIdResult.data, property_id: propertyIdResult.data },
  });
  if (!media) {
    return { response: NextResponse.json({ error: "Property or media not found" }, { status: 404 }) };
  }

  return { userId: user.id, propertyId: propertyIdResult.data, mediaId: mediaIdResult.data, media };
}

async function queueTrustRead(propertyId: string, userId: string) {
  try {
    await enqueueTrustRead(propertyId, userId);
  } catch (error) {
    console.error("Trust read queue error:", error);
  }
}

export async function PATCH(_request: Request, { params }: RouteParams) {
  try {
    const authorized = await authorizeMediaEdit(params);
    if ("response" in authorized) return authorized.response;

    let body: unknown;
    try {
      body = await _request.json();
    } catch {
      return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
    }
    if (!featureSchema.safeParse(body).success) {
      return NextResponse.json({ error: "Set is_featured to true to feature this media" }, { status: 400 });
    }

    await prisma.$transaction(async (tx) => {
      // Serialize feature selection and initial featured uploads per property.
      await tx.$queryRaw`SELECT id FROM properties WHERE id = ${authorized.propertyId}::uuid FOR UPDATE`;

      await tx.property_media.updateMany({
        where: { property_id: authorized.propertyId, is_featured: true },
        data: { is_featured: false },
      });
      const updated = await tx.property_media.updateMany({
        where: { id: authorized.mediaId, property_id: authorized.propertyId },
        data: { is_featured: true },
      });
      if (updated.count !== 1) throw new MediaNoLongerExistsError();
    });

    await queueTrustRead(authorized.propertyId, authorized.userId);
    return NextResponse.json({ message: "Featured media updated" });
  } catch (error) {
    if (error instanceof MediaNoLongerExistsError) {
      return NextResponse.json({ error: "Property or media not found" }, { status: 404 });
    }
    console.error("Failed to feature property media:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function DELETE(_request: Request, { params }: RouteParams) {
  try {
    const authorized = await authorizeMediaEdit(params);
    if ("response" in authorized) return authorized.response;

    const serviceSupabase = createServiceClient();
    const storage = serviceSupabase.storage.from("property-media");
    const bucketUrl = storage.getPublicUrl("").data.publicUrl;
    const storagePath = propertyMediaStoragePath(
      authorized.media.media_url,
      bucketUrl,
      authorized.propertyId,
    );
    const deletion = await deleteListingMediaRecordBeforeStorage({
      deleteRecord: async () => {
        const deleted = await prisma.property_media.deleteMany({
          where: { id: authorized.mediaId, property_id: authorized.propertyId },
        });
        return deleted.count;
      },
      removeStorageObject: async () => storagePath
        ? storage.remove([storagePath])
        : { error: null },
    });
    if (deletion.kind === "not_found") {
      return NextResponse.json({ error: "Property or media not found" }, { status: 404 });
    }

    await queueTrustRead(authorized.propertyId, authorized.userId);
    if (deletion.kind === "storage_cleanup_failed") {
      console.error("Media record was deleted but storage cleanup failed:", {
        propertyId: authorized.propertyId,
        mediaId: authorized.mediaId,
        storagePath,
        error: deletion.error,
      });
      return NextResponse.json({
        message: "Media deleted",
        storageCleanupWarning: "The listing entry was removed, but its storage file could not be deleted.",
      });
    }

    return NextResponse.json({ message: "Media deleted" });
  } catch (error) {
    console.error("Failed to delete property media:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
