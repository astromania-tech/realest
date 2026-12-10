// realest/app/api/properties/[id]/documents/route.ts
import { NextRequest, NextResponse } from "next/server";
import { getAuthUser } from "@/lib/supabase/server";
import { prisma } from "@/lib/prisma";
import { enqueueTrustRead } from "@/lib/trust/enqueue";
import { correctionReplacementAllowed } from "@/lib/trust/visit";
import { readStoredVisit, resumeAfterCorrection } from "@/lib/trust/visit-store";
import { z } from "zod";
import { propertyDocumentSchema } from "@/lib/validations/property";
import { canManagePropertyDocuments } from "@/lib/listings/document-access";
import type { OpenApiMetadata } from "@/lib/openapi/route-metadata";

const propertyIdSchema = z.string().uuid("Invalid property ID");

/**
 * OpenAPI metadata for GET /api/properties/{id}/documents
 * Retrieves property verification documents
 */
export const openApiGET: OpenApiMetadata = {
  method: "get",
  summary: "Get property documents",
  description: "Retrieve property documents. Accessible to the listing owner, assigned agent, or admin.",
  tags: ["Properties"],
  security: [{ bearerAuth: [] }],
  parameters: [
    {
      name: "id",
      in: "path",
      required: true,
      schema: { type: "string", format: "uuid" },
      description: "Property ID",
    },
  ],
  responses: {
    "200": {
      description: "Documents list retrieved successfully",
      content: {
        "application/json": {
          schema: {
            type: "object",
            properties: {
              documents: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    id: { type: "string" },
                    property_id: { type: "string", format: "uuid" },
                    document_type: { type: "string" },
                    document_url: { type: "string", format: "url" },
                    file_name: { type: "string" },
                    file_size: { type: "integer", minimum: 1 },
                    verification_status: { type: "string", enum: ["pending", "approved", "rejected"] },
                    created_at: { type: "string", format: "date-time" },
                  },
                },
              },
            },
          },
        },
      },
    },
    "401": { description: "Unauthorized" },
    "403": { description: "Access denied" },
    "404": { description: "Property not found" },
  },
};

/**
 * OpenAPI metadata for POST /api/properties/{id}/documents
 * Upload verification documents for a property
 */
export const openApiPOST: OpenApiMetadata = {
  method: "post",
  summary: "Upload property document",
  description: "Upload property papers with document type and file size metadata. The listing owner, assigned agent, or admin can upload. Draft uploads wait for listing submission before validation; correction uploads follow the requested correction type.",
  tags: ["Properties"],
  security: [{ bearerAuth: [] }],
  parameters: [
    {
      name: "id",
      in: "path",
      required: true,
      schema: { type: "string", format: "uuid" },
      description: "Property ID",
    },
  ],
  requestBody: {
    required: true,
    content: {
      "application/json": {
        schema: {
          type: "object",
          required: ["document_type", "document_url", "file_name"],
          properties: {
            document_type: { type: "string", description: "Type of document (title_deed, permit, etc)" },
            document_url: { type: "string", format: "url", description: "URL to document file" },
            file_name: { type: "string", description: "Original file name" },
            file_size: { type: "integer", minimum: 1, description: "Uploaded file size in bytes" },
          },
        },
      },
    },
  },
  responses: {
    "201": {
      description: "Document saved to the listing. Validation is queued when the listing state requires it.",
      content: {
        "application/json": {
          schema: {
            type: "object",
            properties: {
              document: { type: "object" },
              message: { type: "string" },
            },
          },
        },
      },
    },
    "400": { description: "Invalid request or property is published" },
    "401": { description: "Unauthorized" },
    "404": { description: "Property not found or access denied" },
  },
};

// GET /api/properties/[id]/documents - Get property documents
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const propertyIdResult = propertyIdSchema.safeParse(id);
    if (!propertyIdResult.success) {
      return NextResponse.json({ error: "Property not found" }, { status: 404 });
    }
    const propertyId = propertyIdResult.data;

    // Auth
    const { data: { user } } = await getAuthUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Check property exists and access
    const property = await prisma.properties.findUnique({
      where: { id: propertyId },
      select: { owner_id: true, agent_id: true, status: true },
    });

    if (!property) {
      return NextResponse.json({ error: "Property not found" }, { status: 404 });
    }

    const [ownerRecord, agentRecord, userRow] = await Promise.all([
      prisma.owners.findUnique({ where: { profile_id: user.id }, select: { id: true } }),
      prisma.agents.findUnique({ where: { profile_id: user.id }, select: { id: true } }),
      prisma.users.findUnique({ where: { id: user.id }, select: { role: true } }),
    ]);
    const canManage = canManagePropertyDocuments({
      role: userRow?.role,
      propertyOwnerId: property.owner_id,
      propertyAgentId: property.agent_id,
      userOwnerId: ownerRecord?.id ?? null,
      userAgentId: agentRecord?.id ?? null,
    });

    if (!canManage) {
      return NextResponse.json({ error: "Access denied" }, { status: 403 });
    }

    const documents = await prisma.property_documents.findMany({
      where: { property_id: propertyId },
      orderBy: { created_at: "desc" },
    });

    return NextResponse.json({ documents });
  } catch (error) {
    console.error("Documents API error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// POST /api/properties/[id]/documents - Upload document for property
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const propertyIdResult = propertyIdSchema.safeParse(id);
    if (!propertyIdResult.success) {
      return NextResponse.json({ error: "Property not found or access denied" }, { status: 404 });
    }
    const propertyId = propertyIdResult.data;

    const { data: { user }, error: authError } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const property = await prisma.properties.findUnique({
      where: { id: propertyId },
      select: { owner_id: true, agent_id: true, status: true },
    });

    if (!property) {
      return NextResponse.json({ error: "Property not found or access denied" }, { status: 404 });
    }
    const [ownerRecordPost, agentRecordPost, userRowPost] = await Promise.all([
      prisma.owners.findUnique({ where: { profile_id: user.id }, select: { id: true } }),
      prisma.agents.findUnique({ where: { profile_id: user.id }, select: { id: true } }),
      prisma.users.findUnique({ where: { id: user.id }, select: { role: true } }),
    ]);
    const canManage = canManagePropertyDocuments({
      role: userRowPost?.role,
      propertyOwnerId: property.owner_id,
      propertyAgentId: property.agent_id,
      userOwnerId: ownerRecordPost?.id ?? null,
      userAgentId: agentRecordPost?.id ?? null,
    });
    if (!canManage) {
      return NextResponse.json({ error: "Property not found or access denied" }, { status: 404 });
    }

    const body = await request.json();
    const validatedData = propertyDocumentSchema.parse({ ...body, property_id: propertyId });
    const result = await prisma.$transaction(async (tx) => {
      const lockedRows = await tx.$queryRaw<Array<{ status: string | null }>>`
        select status
        from public.properties
        where id = ${propertyId}::uuid
        for update
      `;
      const lockedProperty = lockedRows[0];
      if (!lockedProperty) return { error: "Property not found or access denied", status: 404 as const };
      if (lockedProperty.status === "live") {
        return { error: "Cannot upload documents to live properties", status: 400 as const };
      }

      const visit = lockedProperty.status === "pending_correction" ? await readStoredVisit(propertyId, tx) : null;
      const replacement = correctionReplacementAllowed({
        status: lockedProperty.status ?? "",
        correctionDocumentType: visit?.correctionDocumentType ?? null,
        uploadedType: validatedData.document_type,
      });
      if (!replacement.ok) return { error: replacement.error, status: 400 as const };

      const existing = await tx.property_documents.findFirst({
        where: { property_id: propertyId, document_url: validatedData.document_url },
      });
      const document = existing
        ? await tx.property_documents.update({
            where: { id: existing.id },
            data: {
              document_type: validatedData.document_type,
              file_name: validatedData.file_name,
              ...(validatedData.file_size !== undefined ? { file_size: validatedData.file_size } : {}),
            },
          })
        : await tx.property_documents.create({
            data: {
              property_id: propertyId,
              document_type: validatedData.document_type,
              document_url: validatedData.document_url,
              file_name: validatedData.file_name,
              file_size: validatedData.file_size ?? null,
              verification_status: "pending",
            },
          });

      if (lockedProperty.status === "pending_correction") {
        await resumeAfterCorrection(propertyId, tx);
      }
      const queued = lockedProperty.status !== "draft";
      if (queued) await enqueueTrustRead(propertyId, user.id, tx);
      return { document, queued };
    });

    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json(
      {
        document: result.document,
        message: result.queued
          ? "Document uploaded successfully. Validation in progress."
          : "Document saved to draft. Validation starts after listing submission.",
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("Document upload API error:", error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: "Invalid document data", details: error.errors }, { status: 400 });
    }
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
