import { getAuthUser } from "@/lib/supabase/server";
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";
import { z } from "zod";
import { assertListingKyc } from "@/lib/kyc/store";
import {
  listingPinUpdateKind,
  hasValidPinAfterUpdate,
  listingLocationChanged,
} from "@/lib/listings/location-pin";
import type { OpenApiMetadata } from "@/lib/openapi/route-metadata";

const propertyIdSchema = z.string().uuid("Invalid property ID");

interface RouteParams {
  params: Promise<{ id: string }>;
}

export const openApiGET: OpenApiMetadata = {
  method: 'get',
  summary: 'Get dashboard property',
  description: 'Fetch a single property with all owner dashboard relations, media, documents, and inquiries.',
  tags: ['Dashboard'],
  security: [{ bearerAuth: [] }],
  parameters: [
    { name: 'id', in: 'path', required: true, schema: { type: 'string' }, description: 'Property ID' },
  ],
  responses: {
    '200': { description: 'Property retrieved successfully' },
    '401': { description: 'Unauthorized' },
    '403': { description: 'Forbidden - Property owners only' },
    '404': { description: 'Property not found or access denied' },
  },
}

export const openApiPUT: OpenApiMetadata = {
  method: 'put',
  summary: 'Update dashboard property',
  description: 'Update owner-managed property fields before verification.',
  tags: ['Dashboard'],
  security: [{ bearerAuth: [] }],
  parameters: [
    { name: 'id', in: 'path', required: true, schema: { type: 'string' }, description: 'Property ID' },
  ],
  requestBody: {
    required: true,
    content: {
      'application/json': {
        schema: { type: 'object', description: 'Partial property update payload' },
      },
    },
  },
  responses: {
    '200': { description: 'Property updated successfully' },
    '401': { description: 'Unauthorized' },
    '403': { description: 'Forbidden - Property owners only' },
    '404': { description: 'Property not found or access denied' },
  },
}

export const openApiDELETE: OpenApiMetadata = {
  method: 'delete',
  summary: 'Delete dashboard property',
  description: 'Delete a draft, unlisted, or rejected property from the dashboard.',
  tags: ['Dashboard'],
  security: [{ bearerAuth: [] }],
  parameters: [
    { name: 'id', in: 'path', required: true, schema: { type: 'string' }, description: 'Property ID' },
  ],
  responses: {
    '200': { description: 'Property deleted successfully' },
    '400': { description: 'Cannot delete property' },
    '401': { description: 'Unauthorized' },
    '403': { description: 'Forbidden - Property owners only' },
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
    if (!userRow || !["owner", "admin"].includes(userRow.role)) {
      return NextResponse.json(
        { error: "Forbidden - Property owners only" },
        { status: 403 },
      );
    }

    // Resolve owner ID for ownership filter (owner_id now → owners.id)
    let ownerIdFilter: string | undefined;
    if (userRow.role !== "admin") {
      const ownerRec = await prisma.owners.findUnique({ where: { profile_id: user.id }, select: { id: true } });
      if (!ownerRec) {
        return NextResponse.json({ error: "Property not found or access denied" }, { status: 404 });
      }
      ownerIdFilter = ownerRec.id;
    }

    // Fetch property with related data
    const property = await prisma.properties.findFirst({
      where: {
        id: propertyId,
        ...(ownerIdFilter ? { owner_id: ownerIdFilter } : {}),
      },
      include: {
        owners: { include: { profiles: { select: { full_name: true, email: true, phone: true, avatar_url: true } } } },
        property_media: true,
        property_documents: true,
        inquiries: {
          include: {
            profiles_inquiries_sender_idToprofiles: { select: { full_name: true, email: true } },
          },
        },
      },
    });

    if (!property) {
      return NextResponse.json(
        { error: "Property not found or access denied" },
        { status: 404 },
      );
    }

    return NextResponse.json({ data: property });
  } catch (error) {
    console.error("Unexpected error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}

export async function PUT(request: Request, { params }: RouteParams) {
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
    if (!userRow || !["owner", "admin", "agent"].includes(userRow.role)) {
      return NextResponse.json(
        { error: "Forbidden" },
        { status: 403 },
      );
    }

    // Parse request body
    const updates = await request.json();
    if (!updates || typeof updates !== "object" || Array.isArray(updates)) {
      return NextResponse.json({ error: "Invalid property update" }, { status: 400 });
    }
    const hasLatitudeField = Object.prototype.hasOwnProperty.call(updates, "latitude");
    const hasLongitudeField = Object.prototype.hasOwnProperty.call(updates, "longitude");
    const pinUpdate = listingPinUpdateKind(
      updates.latitude,
      updates.longitude,
      hasLatitudeField,
      hasLongitudeField,
    );
    const hasRequestedPin = pinUpdate === "set";
    if (pinUpdate === "invalid") {
      return NextResponse.json(
        { error: "Provide a complete, valid location pin or omit coordinates while saving a draft.", code: "listing_pin_invalid" },
        { status: 422 },
      );
    }

    let ownerIdFilterPut: string | undefined;
    let agentIdFilterPut: string | undefined;
    if (userRow.role === "owner") {
      const ownerRec = await prisma.owners.findUnique({ where: { profile_id: user.id }, select: { id: true } });
      if (!ownerRec) {
        return NextResponse.json({ error: "Property not found or access denied" }, { status: 404 });
      }
      ownerIdFilterPut = ownerRec.id;
    } else if (userRow.role === "agent") {
      const agentRec = await prisma.agents.findUnique({ where: { profile_id: user.id }, select: { id: true } });
      if (!agentRec) {
        return NextResponse.json({ error: "Property not found or access denied" }, { status: 404 });
      }
      agentIdFilterPut = agentRec.id;
    }

    const property = await prisma.properties.findFirst({
      where: {
        id: propertyId,
        ...(ownerIdFilterPut ? { owner_id: ownerIdFilterPut } : {}),
        ...(agentIdFilterPut ? { agent_id: agentIdFilterPut } : {}),
      },
      select: {
        owner_id: true,
        agent_id: true,
        status: true,
        address: true,
        city: true,
        state: true,
        latitude: true,
        longitude: true,
      },
    });
    if (!property) {
      return NextResponse.json({ error: "Property not found or access denied" }, { status: 404 });
    }

    const isSubmitting = updates.status === "pending_ml_validation";
    if (Object.prototype.hasOwnProperty.call(updates, "status") && !isSubmitting) {
      return NextResponse.json({ error: "Only draft submission is allowed through this endpoint." }, { status: 400 });
    }
    if (isSubmitting && property.status !== "draft") {
      return NextResponse.json({ error: "Only drafts can be submitted from this endpoint." }, { status: 409 });
    }

    const locationChanged = listingLocationChanged(property, updates);
    if (
      isSubmitting &&
      !hasValidPinAfterUpdate({
        requestedLatitude: updates.latitude,
        requestedLongitude: updates.longitude,
        hasRequestedPin,
      })
    ) {
      return NextResponse.json(
        { error: "Find and confirm a valid location pin for this address before submitting.", code: "listing_pin_required" },
        { status: 422 },
      );
    }
    if (isSubmitting) {
      const kyc = await assertListingKyc(user.id, userRow.role);
      if (!kyc.ok) {
        return NextResponse.json({ error: kyc.error }, { status: kyc.status });
      }
    }

    // Prevent updating certain fields that should be managed by the system
    const protectedFields = ["id", "owner_id", "agent_id", "status", "verified_at", "created_at"];
    const filteredUpdates = Object.fromEntries(
      Object.entries(updates).filter(([key]) => !protectedFields.includes(key)),
    );

    if (pinUpdate === "set") {
      filteredUpdates.latitude = Number(updates.latitude);
      filteredUpdates.longitude = Number(updates.longitude);
    } else if (pinUpdate === "clear" || locationChanged) {
      filteredUpdates.latitude = null;
      filteredUpdates.longitude = null;
    }
    if (isSubmitting) filteredUpdates.status = "pending_ml_validation";

    // Update property via Prisma
    const updateResult = await prisma.properties.updateMany({
      where: {
        id: propertyId,
        ...(ownerIdFilterPut ? { owner_id: ownerIdFilterPut } : {}),
        ...(agentIdFilterPut ? { agent_id: agentIdFilterPut } : {}),
        ...(isSubmitting ? { status: "draft" } : {}),
      },
      data: { ...filteredUpdates, updated_at: new Date() },
    });

    if (updateResult.count === 0) {
      return NextResponse.json(
        { error: isSubmitting ? "Draft changed before it could be submitted. Reload and try again." : "Property not found or access denied" },
        { status: isSubmitting ? 409 : 404 },
      );
    }

    const updated = await prisma.properties.findUnique({
      where: { id: propertyId },
      include: { owners: { include: { profiles: { select: { full_name: true, email: true } } } } },
    });

    return NextResponse.json({
      data: updated,
      message: "Property updated successfully",
    });
  } catch (error) {
    console.error("Unexpected error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}

export async function DELETE(request: Request, { params }: RouteParams) {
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
    if (!userRow || !["owner", "admin"].includes(userRow.role)) {
      return NextResponse.json(
        { error: "Forbidden - Property owners only" },
        { status: 403 },
      );
    }

    // Resolve owner ID for non-admin ownership filter (DELETE)
    let ownerIdFilterDel: string | undefined;
    if (userRow.role !== "admin") {
      const ownerRec = await prisma.owners.findUnique({ where: { profile_id: user.id }, select: { id: true } });
      if (!ownerRec) {
        return NextResponse.json({ error: "Property not found or access denied" }, { status: 404 });
      }
      ownerIdFilterDel = ownerRec.id;
    }

    // Check current property status - only allow deletion of draft/unlisted/rejected properties
    const currentProperty = await prisma.properties.findFirst({
      where: {
        id: propertyId,
        ...(ownerIdFilterDel ? { owner_id: ownerIdFilterDel } : {}),
      },
      select: { status: true },
    });

    if (!currentProperty) {
      return NextResponse.json(
        { error: "Property not found or access denied" },
        { status: 404 },
      );
    }

    if (!["draft", "unlisted", "rejected"].includes(currentProperty.status)) {
      return NextResponse.json(
        {
          error: "Cannot delete property",
          message: "Only draft, unlisted, or rejected properties can be deleted",
        },
        { status: 400 },
      );
    }

    // Delete property (cascades to media/documents via FK)
    await prisma.properties.delete({ where: { id: propertyId } });

    return NextResponse.json({
      message: "Property deleted successfully",
    });
  } catch (error) {
    console.error("Unexpected error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
