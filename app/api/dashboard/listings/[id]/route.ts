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
import { parseClientListingWriteState } from "@/lib/listings/write-status";
import { parseDashboardPropertyUpdate } from "@/lib/listings/dashboard-update";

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
  description: 'Update owner-managed property fields. Owners may request draft or pending_ml_validation state; verification outcomes are server-managed.',
  tags: ['Dashboard'],
  security: [{ bearerAuth: [] }],
  parameters: [
    { name: 'id', in: 'path', required: true, schema: { type: 'string' }, description: 'Property ID' },
  ],
  requestBody: {
    required: true,
    content: {
      'application/json': {
        schema: {
          type: 'object',
          description: 'Partial update for editable listing fields. Accepts draft or pending_ml_validation as a status intent; ownership, assignment, source, and verification fields are server-managed.',
        },
      },
    },
  },
  responses: {
    '200': { description: 'Property updated successfully' },
    '400': { description: 'Invalid data or unsupported listing state' },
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
    const writeState = parseClientListingWriteState(updates)
    if (!writeState.ok) {
      return NextResponse.json({ error: writeState.error }, { status: 400 })
    }
    if (Object.prototype.hasOwnProperty.call(updates, "status") && writeState.status !== "pending_ml_validation") {
      return NextResponse.json({ error: "Only draft submission is allowed through this endpoint." }, { status: 400 });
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
    const validatedUpdates = parseDashboardPropertyUpdate(updates);
    if (!validatedUpdates.success) {
      return NextResponse.json({ error: "Invalid property updates" }, { status: 400 });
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

    const isSubmitting = writeState.status === "pending_ml_validation";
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

    const pinFields = pinUpdate === "set"
      ? { latitude: validatedUpdates.data.latitude, longitude: validatedUpdates.data.longitude }
      : pinUpdate === "clear" || locationChanged
        ? { latitude: null, longitude: null }
        : {};

    // Update property via Prisma
    const updateResult = await prisma.properties.updateMany({
      where: {
        id: propertyId,
        ...(ownerIdFilterPut ? { owner_id: ownerIdFilterPut } : {}),
        ...(agentIdFilterPut ? { agent_id: agentIdFilterPut } : {}),
        ...(isSubmitting ? { status: "draft" } : {}),
      },
      data: {
        ...validatedUpdates.data,
        ...(writeState.status !== undefined ? { status: writeState.status } : {}),
        ...pinFields,
        updated_at: new Date(),
      },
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
