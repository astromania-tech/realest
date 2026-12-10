import { getAuthUser } from "@/lib/supabase/server";
import { prisma } from "@/lib/prisma";
import { enqueueTrustRead } from "@/lib/trust/enqueue";
import { NextResponse } from "next/server";
import { generateSignedUrl } from "@/lib/utils/upload-utils";
import { createServiceClient } from "@/lib/supabase/service";
import {
  canManageListingMedia,
  isValidPropertyMediaSize,
  mediaTypeForMimeType,
  propertyMediaAccessWhere,
  safePropertyMediaFileName,
} from "@/lib/listings/media-management";
import { z } from "zod";
import type { OpenApiMetadata } from "@/lib/openapi/route-metadata";

const propertyIdSchema = z.string().uuid("Invalid property ID");

interface RouteParams {
  params: Promise<{ id: string }>;
}

export const openApiGET: OpenApiMetadata = {
  method: 'get',
  summary: 'List dashboard property media',
  description: 'Retrieve all media files associated with a property in the dashboard.',
  tags: ['Dashboard'],
  security: [{ bearerAuth: [] }],
  parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' }, description: 'Property ID' }],
  responses: {
    '200': { description: 'Media list retrieved successfully' },
    '401': { description: 'Unauthorized' },
    '403': { description: 'Forbidden' },
    '404': { description: 'Property not found or access denied' },
  },
}

export const openApiPOST: OpenApiMetadata = {
  method: 'post',
  summary: 'Upload dashboard property media',
  description: 'Upload a media file for a property and store the signed upload result.',
  tags: ['Dashboard'],
  security: [{ bearerAuth: [] }],
  parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' }, description: 'Property ID' }],
  requestBody: {
    required: true,
    content: {
      'multipart/form-data': {
        schema: {
          type: 'object',
          required: ['file', 'media_type'],
          properties: {
            file: { type: 'string', format: 'binary' },
            media_type: { type: 'string', enum: ['image', 'video'] },
            is_featured: { type: 'boolean' },
          },
        },
      },
    },
  },
  responses: {
    '201': { description: 'Media uploaded successfully' },
    '400': { description: 'Invalid file type, size, or missing file' },
    '401': { description: 'Unauthorized' },
    '403': { description: 'Forbidden' },
    '404': { description: 'Property not found or access denied' },
  },
}

export async function GET(request: Request, { params }: RouteParams) {
  try {
    const { id } = await params;
    const propertyIdResult = propertyIdSchema.safeParse(id);
    if (!propertyIdResult.success) {
      return NextResponse.json({ error: "Property not found or access denied" }, { status: 404 });
    }
    const propertyId = propertyIdResult.data;

    // Verify authentication
    const {
      data: { user },
      error: authError,
    } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Verify role via Prisma
    const userRow = await prisma.users.findUnique({
      where: { id: user.id },
      select: { role: true },
    });
    if (!userRow || !["owner", "agent", "admin"].includes(userRow.role)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const accessWhere = propertyMediaAccessWhere(userRow.role, user.id, propertyId);
    if (!accessWhere) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const propertyExists = await prisma.properties.findUnique({
      where: { id: propertyId },
      select: { id: true },
    });
    if (!propertyExists) {
      return NextResponse.json(
        { error: "Property not found" },
        { status: 404 },
      );
    }
    const accessibleProperty = await prisma.properties.findFirst({ where: accessWhere, select: { id: true } });
    if (!accessibleProperty) {
      return NextResponse.json({ error: "You do not have access to this property" }, { status: 403 });
    }

    // Fetch media for this property
    const media = await prisma.property_media.findMany({
      where: { property_id: propertyId },
      orderBy: { display_order: "asc" },
    });

    return NextResponse.json({ data: media });
  } catch (error) {
    console.error("Unexpected error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}

export async function POST(request: Request, { params }: RouteParams) {
  try {
    const { id } = await params;
    const propertyIdResult = propertyIdSchema.safeParse(id);
    if (!propertyIdResult.success) {
      return NextResponse.json({ error: "Property not found or access denied" }, { status: 404 });
    }
    const propertyId = propertyIdResult.data;

    // Verify authentication
    const {
      data: { user },
      error: authError,
    } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Verify role via Prisma
    const userRow = await prisma.users.findUnique({
      where: { id: user.id },
      select: { role: true },
    });
    if (!userRow || !["owner", "agent", "admin"].includes(userRow.role)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const accessWhere = propertyMediaAccessWhere(userRow.role, user.id, propertyId);
    if (!accessWhere) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const property = await prisma.properties.findUnique({
      where: { id: propertyId },
      select: { id: true, status: true },
    });
    if (!property) {
      return NextResponse.json(
        { error: "Property not found" },
        { status: 404 },
      );
    }
    const accessibleProperty = await prisma.properties.findFirst({ where: accessWhere, select: { id: true } });
    if (!accessibleProperty) {
      return NextResponse.json({ error: "You do not have access to this property" }, { status: 403 });
    }
    if (!canManageListingMedia(property.status)) {
      return NextResponse.json(
        { error: "Media can only be changed while a listing is a draft or pending review" },
        { status: 400 },
      );
    }

    // Parse form data for file upload
    const formData = await request.formData();
    const fileValue = formData.get("file");
    const file = fileValue instanceof File ? fileValue : null;
    const requestedMediaType = formData.get("media_type");
    const isFeatured = formData.get("is_featured") === "true";

    if (!file) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }

    // Keep file MIME, media type, and the signed-upload size contract aligned.
    const mediaType = mediaTypeForMimeType(file.type);
    const storageFileName = safePropertyMediaFileName(file.name, file.type);
    if (!mediaType || !storageFileName || requestedMediaType !== mediaType) {
      return NextResponse.json(
        { error: "Invalid media type. Use JPEG, PNG, or WebP images and MP4 videos." },
        { status: 400 },
      );
    }

    if (!isValidPropertyMediaSize(file.size)) {
      return NextResponse.json(
        { error: "File must be between 1 byte and 10 MB." },
        { status: 400 },
      );
    }

    // Generate signed URL for upload
    const signedUrlResult = await generateSignedUrl({
      bucket: "property-media",
      file_name: storageFileName,
      file_type: file.type,
      file_size: file.size,
      user_id: user.id,
      property_id: propertyId,
    });

    // Upload file to signed URL
    const uploadResponse = await fetch(signedUrlResult.signed_url, {
      method: "PUT",
      body: file,
      headers: { "Content-Type": file.type },
    });

    if (!uploadResponse.ok) {
      console.error("Upload to signed URL failed:", uploadResponse.statusText);
      return NextResponse.json({ error: "Failed to upload file" }, { status: 500 });
    }

    const publicUrl = signedUrlResult.public_url;
    const serviceSupabase = createServiceClient();
    let mediaRecord: Awaited<ReturnType<typeof prisma.property_media.create>> | null = null;
    let lockedStatusFailure = false;
    try {
      const transactionResult = await prisma.$transaction(async (tx) => {
        // Serialize feature selection and initial featured uploads per property.
        const lockedRows = await tx.$queryRaw<Array<{ id: string; status: string | null }>>`
          SELECT id, status FROM public.properties WHERE id = ${propertyId}::uuid FOR UPDATE
        `;
        const lockedProperty = lockedRows[0];
        if (!lockedProperty || !canManageListingMedia(lockedProperty.status ?? "")) {
          return { kind: "status_blocked" as const };
        }

        const existing = await tx.property_media.findFirst({
          where: { property_id: propertyId, media_url: publicUrl },
        });
        if (existing) {
          await enqueueTrustRead(propertyId, user.id, tx);
          return { kind: "saved" as const, media: existing, reused: true };
        }

        const lastMedia = await tx.property_media.findFirst({
          where: { property_id: propertyId },
          orderBy: { display_order: "desc" },
          select: { display_order: true },
        });
        const nextOrder = (lastMedia?.display_order ?? 0) + 1;

        if (isFeatured) {
          await tx.property_media.updateMany({
            where: { property_id: propertyId },
            data: { is_featured: false },
          });
        }

        const record = await tx.property_media.create({
          data: {
            property_id: propertyId,
            media_type: mediaType,
            media_url: publicUrl,
            file_name: file.name,
            display_order: nextOrder,
            is_featured: isFeatured,
          },
        });
        await enqueueTrustRead(propertyId, user.id, tx);
        return { kind: "saved" as const, media: record, reused: false };
      });

      if (transactionResult.kind === "status_blocked") {
        lockedStatusFailure = true;
      } else {
        mediaRecord = transactionResult.media;
        // A newly created object may have been uploaded while another request changed
        // the listing state. Do not remove storage when an existing row was reused.
        if (transactionResult.reused) {
          lockedStatusFailure = false;
        }
      }
    } catch (databaseError) {
      const { error: cleanupError } = await serviceSupabase.storage
        .from("property-media")
        .remove([signedUrlResult.file_path]);
      if (cleanupError) {
        console.error("Failed to clean up uploaded media after database error:", cleanupError);
      }
      throw databaseError;
    }
    if (lockedStatusFailure) {
      const { error: cleanupError } = await serviceSupabase.storage
        .from("property-media")
        .remove([signedUrlResult.file_path]);
      if (cleanupError) {
        console.error("Failed to clean up media after listing became read-only:", cleanupError);
      }
      return NextResponse.json(
        { error: "Media can only be added while the listing is a draft or pending review" },
        { status: 400 },
      );
    }

    if (!mediaRecord) throw new Error("Media transaction completed without a record");

    return NextResponse.json(
      { data: mediaRecord, message: "Media uploaded successfully" },
      { status: 201 },
    );
  } catch (error) {
    console.error("Unexpected error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
