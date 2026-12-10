// realest/app/api/properties/[id]/route.ts
import { NextRequest, NextResponse } from "next/server";
import { getAuthUser } from "@/lib/supabase/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { isPublicListing, propertyForViewer } from "@/lib/listings/public-listing";
import { canManageListingForRole } from "@/lib/listings/property-access";
import { 
  isValidCoordinatePairAfterUpdate,
  isZeroCoordinatePairAfterUpdate,
  propertyDraftUpdateSchema,
  propertyListingUpdateSchema,
  propertyDetailsSchema 
} from "@/lib/validations/property";
import {
  listingPinUpdateKind,
  hasValidPinAfterUpdate,
  listingLocationChanged,
} from "@/lib/listings/location-pin";
import type { OpenApiMetadata } from "@/lib/openapi/route-metadata";
import { canClientUpdateListingStatus, ListingWriteStateError, parseClientListingWriteState } from "@/lib/listings/write-status";
import { fallbackValidationSubmissionKey, sameValidationSubmissionPayload, scopeValidationSubmissionKey, ValidationSubmissionConflictError, VALIDATION_SUBMIT_IDEMPOTENCY_HEADER } from "@/lib/validation/submit-idempotency";
import { enqueueTrustRead } from "@/lib/trust/enqueue";

const propertyIdSchema = z.string().uuid("Invalid property ID");

/**
 * OpenAPI metadata for GET /api/properties/[id]
 * Documented endpoint: Get single property with full details
 */
export const openApiGET: OpenApiMetadata = {
  method: 'get',
  summary: 'Get property details',
  description: 'Public viewers receive a live, verified listing without documents, inquiries, email, or phone. The owner and an admin receive the full record; an assigned agent may view their listing without owner contact details.',
  tags: ['Properties'],
  parameters: [
    {
      name: 'id',
      in: 'path',
      required: true,
      schema: { type: 'string' },
      description: 'Property ID',
    },
  ],
  responses: {
    '200': {
      description: 'Property details retrieved successfully',
      content: {
        'application/json': {
          schema: {
            type: 'object',
            properties: {
              property: { $ref: '#/components/schemas/PropertyDetails' },
            },
          },
        },
      },
    },
    '404': {
      description: 'Property not found or not accessible',
      content: {
        'application/json': {
          schema: { $ref: '#/components/schemas/Error' },
        },
      },
    },
    '500': {
      description: 'Server error',
      content: {
        'application/json': {
          schema: { $ref: '#/components/schemas/Error' },
        },
      },
    },
  },
}

const ownerProfileSelect = {
  id: true,
  full_name: true,
  avatar_url: true,
  created_at: true,
} as const;

const mediaSelect = {
  select: {
    id: true,
    media_url: true,
    media_type: true,
    is_featured: true,
    display_order: true,
  },
  orderBy: { display_order: "asc" as const },
  take: 24,
};

// GET /api/properties/[id] - Get single property with full details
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

    const { data: { user } } = await getAuthUser();
    const [userRow, lite] = await Promise.all([
      user
        ? prisma.users.findUnique({ where: { id: user.id }, select: { role: true } })
        : Promise.resolve(null),
      prisma.properties.findUnique({
        where: { id: propertyId },
        select: {
          id: true,
          owner_id: true,
          agent_id: true,
          status: true,
          verification_status: true,
        },
      }),
    ]);

    if (!lite) {
      return NextResponse.json({ error: "Property not found" }, { status: 404 });
    }

    const [ownerRecord, agentRecord] = user
      ? await Promise.all([
          prisma.owners.findUnique({
            where: { profile_id: user.id },
            select: { id: true },
          }),
          userRow?.role === "agent"
            ? prisma.agents.findFirst({
                where: { profile_id: user.id },
                select: { id: true },
              })
            : Promise.resolve(null),
        ])
      : [null, null];
    const isOwner = ownerRecord !== null && lite.owner_id === ownerRecord.id;
    const isAgent = userRow?.role === "agent" && agentRecord !== null && lite.agent_id === agentRecord.id;
    const isAdmin = userRow?.role === "admin";

    const canViewListing = isOwner || isAgent || isAdmin;
    const privateViewer = isOwner || isAdmin;
    if (!canViewListing && !isPublicListing(lite)) {
      return NextResponse.json({ error: "Property not available" }, { status: 404 });
    }

    const property = await prisma.properties.findFirst({
      where: {
        id: propertyId,
        ...(isAgent && agentRecord ? { agent_id: agentRecord.id } : {}),
      },
      select: {
        id: true,
        owner_id: true,
        agent_id: true,
        title: true,
        description: true,
        price: true,
        price_frequency: true,
        property_type: true,
        listing_type: true,
        listing_source: true,
        address: true,
        city: true,
        state: true,
        country: true,
        postal_code: true,
        latitude: true,
        longitude: true,
        bedrooms: true,
        bathrooms: true,
        square_feet: true,
        year_built: true,
        status: true,
        verification_status: true,
        created_at: true,
        updated_at: true,
        property_details: true,
        property_media: mediaSelect,
        owners: {
          select: {
            id: true,
            profiles: {
              select: privateViewer
                ? { ...ownerProfileSelect, phone: true }
                : ownerProfileSelect,
            },
          },
        },
        ...(canViewListing
          ? {
              property_documents: {
                select: {
                  id: true,
                  document_type: true,
                  document_url: true,
                  file_name: true,
                  file_size: true,
                  created_at: true,
                },
                take: 50,
              },
            }
          : {}),
        ...(privateViewer
          ? {
              inquiries: {
                select: {
                  id: true,
                  message: true,
                  status: true,
                  created_at: true,
                  profiles_inquiries_sender_idToprofiles: {
                    select: { full_name: true, avatar_url: true },
                  },
                },
                orderBy: { created_at: "desc" as const },
                take: 50,
              },
            }
          : {}),
      },
    });

    if (!property) {
      return NextResponse.json({ error: "Property not found" }, { status: 404 });
    }

    return NextResponse.json({
      property: propertyForViewer(
        property,
        privateViewer ? "private" : isAgent ? "agent" : "public",
      ),
    });
  } catch (error) {
    console.error("Property API error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// Use partial schemas for updates (all fields optional)
const updatePropertyDetailsSchema = propertyDetailsSchema.partial();

/**
 * OpenAPI metadata for PUT /api/properties/[id]
 * Documented endpoint: Update property
 */
export const openApiPUT: OpenApiMetadata = {
  method: 'put',
  summary: 'Update property details',
  description: 'Update listing fields or submit a draft by transitioning it to pending_ml_validation. Verification outcomes remain server-managed. Submits accept an optional Idempotency-Key; without one, a stable per-user fingerprint lets identical retries replay safely.',
  tags: ['Properties'],
  security: [{ bearerAuth: [] }],
  parameters: [
    { name: "Idempotency-Key", in: "header", required: false, schema: { type: "string", minLength: 1, maxLength: 200 }, description: "Optional retry key for listing submits." },
    {
      name: 'id',
      in: 'path',
      required: true,
      schema: { type: 'string' },
      description: 'Property ID',
    },
  ],
  requestBody: {
    required: true,
    description: 'Updated property fields (all optional)',
    content: {
      'application/json': {
        schema: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            description: { type: 'string' },
            price: { type: 'number' },
            bedrooms: { type: 'integer' },
            bathrooms: { type: 'integer' },
          },
          'x-source': '@/lib/validations/property.ts → propertyListingUpdateSchema',
        },
      },
    },
  },
  responses: {
    '200': {
      description: 'Property updated successfully',
      content: {
        'application/json': {
          schema: {
            type: 'object',
            properties: {
              property: { $ref: '#/components/schemas/Property' },
              message: { type: 'string' },
            },
          },
        },
      },
    },
    '400': {
      description: 'Invalid data, zero coordinate pair, or property is already verified',
      content: {
        'application/json': {
          schema: { $ref: '#/components/schemas/Error' },
        },
      },
    },
    '401': {
      description: 'Unauthorized',
      content: {
        'application/json': {
          schema: { $ref: '#/components/schemas/Error' },
        },
      },
    },
    '404': {
      description: 'Property not found or access denied',
      content: {
        'application/json': {
          schema: { $ref: '#/components/schemas/Error' },
        },
      },
    },
    '409': {
      description: 'Property coordinates changed during the update; reload and retry',
      content: {
        'application/json': {
          schema: { $ref: '#/components/schemas/Error' },
        },
      },
    },
  },
}

// PUT /api/properties/[id] - Update property (owner or assigned agent, pre-verification)
export async function PUT(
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

    const [userRowPut, ownerRecordPut] = await Promise.all([
      prisma.users.findUnique({ where: { id: user.id }, select: { role: true } }),
      prisma.owners.findUnique({ where: { profile_id: user.id }, select: { id: true } }),
    ]);
    const agentRecordPut = userRowPut?.role === "agent"
      ? await prisma.agents.findFirst({ where: { profile_id: user.id }, select: { id: true } })
      : null;

    const property = userRowPut?.role === "agent"
      ? agentRecordPut
        ? await prisma.properties.findFirst({
            where: { id: propertyId, agent_id: agentRecordPut.id },
            select: {
              owner_id: true, agent_id: true, status: true, verification_status: true,
              address: true, city: true, state: true, latitude: true, longitude: true,
            },
          })
        : null
      : await prisma.properties.findUnique({
          where: { id: propertyId },
          select: {
            owner_id: true, agent_id: true, status: true, verification_status: true,
            address: true, city: true, state: true, latitude: true, longitude: true,
          },
        });

    if (!property || !canManageListingForRole(property, {
      role: userRowPut?.role,
      ownerId: ownerRecordPut?.id ?? null,
      agentId: agentRecordPut?.id ?? null,
    })) {
      return NextResponse.json({ error: "Property not found or access denied" }, { status: 404 });
    }

    if (property.status === "live" || property.verification_status === "verified") {
      return NextResponse.json({ error: "Cannot update verified properties. Contact support." }, { status: 400 });
    }

    const body = await request.json();
    const writeState = parseClientListingWriteState(body);
    if (!writeState.ok) return NextResponse.json({ error: writeState.error }, { status: 400 });

    const requestedStatus = writeState.status;
    const isDraft = requestedStatus === "draft";
    const hasLatitudeField = Object.prototype.hasOwnProperty.call(body, "latitude");
    const hasLongitudeField = Object.prototype.hasOwnProperty.call(body, "longitude");
    const pinUpdate = listingPinUpdateKind(body.latitude, body.longitude, hasLatitudeField, hasLongitudeField);
    const hasRequestedPin = pinUpdate === "set";
    if (pinUpdate === "invalid") {
      return NextResponse.json(
        { error: "Provide a complete, valid location pin or omit coordinates while saving a draft.", code: "listing_pin_invalid" },
        { status: 422 },
      );
    }

    const locationChanged = listingLocationChanged(property, body);
    const isSubmission = requestedStatus === "pending_ml_validation";
    if (isSubmission && !hasValidPinAfterUpdate({
      requestedLatitude: body.latitude,
      requestedLongitude: body.longitude,
      hasRequestedPin,
    })) {
      return NextResponse.json(
        { error: "Find and confirm a valid location pin for this address before submitting.", code: "listing_pin_required" },
        { status: 422 },
      );
    }

    const bodyForValidation = pinUpdate === "clear" ? { ...body, latitude: undefined, longitude: undefined } : body;
    const validatedPropertyData = isDraft
      ? propertyDraftUpdateSchema.parse(bodyForValidation)
      : propertyListingUpdateSchema.parse(bodyForValidation);
    const validatedDetailsData = updatePropertyDetailsSchema.parse(body);
    const {
      status: _clientStatus,
      listing_source: _clientListingSource,
      ...validatedListingFields
    } = validatedPropertyData;
    const propertyFields = Object.keys(validatedListingFields).filter((key) => !["images", "documents"].includes(key));
    const detailsFields = Object.keys(validatedDetailsData);
    const coordinatesChanged = pinUpdate !== "omitted"
      || locationChanged
      || validatedPropertyData.latitude !== undefined
      || validatedPropertyData.longitude !== undefined;

    if (pinUpdate === "set" && coordinatesChanged && isZeroCoordinatePairAfterUpdate(
      {
        latitude: property.latitude === null ? null : Number(property.latitude),
        longitude: property.longitude === null ? null : Number(property.longitude),
      },
      validatedPropertyData,
    )) {
      return NextResponse.json({ error: "Property coordinates cannot be (0, 0)." }, { status: 400 });
    }

    if (isSubmission && !isValidCoordinatePairAfterUpdate(
      {
        latitude: property.latitude === null ? null : Number(property.latitude),
        longitude: property.longitude === null ? null : Number(property.longitude),
      },
      validatedPropertyData,
    )) {
      return NextResponse.json({ error: "Add a valid property location before submitting this listing." }, { status: 400 });
    }

    let requestedSubmissionKey: string | null = null;
    try {
      if (isSubmission) {
        requestedSubmissionKey = scopeValidationSubmissionKey(user.id, request.headers.get(VALIDATION_SUBMIT_IDEMPOTENCY_HEADER));
      }
    } catch (keyError) {
      return NextResponse.json({ error: keyError instanceof Error ? keyError.message : "Invalid idempotency key" }, { status: 400 });
    }

    const result = await prisma.$transaction(async (tx) => {
      const lockedRows = await tx.$queryRaw<Array<{
        status: string | null;
        verification_status: string | null;
        validation_submission_key: string | null;
        latitude: number | string | null;
        longitude: number | string | null;
        address: string | null;
        city: string | null;
        state: string | null;
      }>>`
        select status, verification_status, validation_submission_key, latitude, longitude, address, city, state
        from public.properties where id = ${propertyId}::uuid for update
      `;
      const lockedProperty = lockedRows[0];
      if (!lockedProperty) throw new ListingWriteStateError("Property no longer exists", 409);
      if (
        lockedProperty.status !== property.status
        || lockedProperty.verification_status !== property.verification_status
        || (lockedProperty.latitude === null ? null : Number(lockedProperty.latitude)) !== (property.latitude === null ? null : Number(property.latitude))
        || (lockedProperty.longitude === null ? null : Number(lockedProperty.longitude)) !== (property.longitude === null ? null : Number(property.longitude))
        || lockedProperty.address !== property.address
        || lockedProperty.city !== property.city
        || lockedProperty.state !== property.state
      ) {
        throw new ListingWriteStateError("Property changed during the update. Reload and try again.", 409);
      }
      if (lockedProperty.status === "live" || lockedProperty.verification_status === "verified") {
        throw new ListingWriteStateError("Cannot update verified properties. Contact support.");
      }
      if (!canClientUpdateListingStatus(lockedProperty.status, requestedStatus)) {
        throw new ListingWriteStateError("Only draft listings can be submitted, and submitted listings cannot return to draft");
      }

      let priorPropertyJob: { id: string; idempotency_key: string | null } | null = null;
      if (isSubmission && lockedProperty.status === "pending_ml_validation") {
        const priorJobs = await tx.$queryRaw<Array<{ id: string; idempotency_key: string | null }>>`
          select id::text, idempotency_key from public.property_validation_jobs
          where property_id = ${propertyId}::uuid and job_kind = 'property'
            and source = 'trust-reader' and requested_by = ${user.id}::uuid
          order by queued_at asc limit 1
        `;
        priorPropertyJob = priorJobs[0] ?? null;
      }

      const storedSubmissionKey = lockedProperty.validation_submission_key ?? priorPropertyJob?.idempotency_key ?? null;
      const fallbackKey = fallbackValidationSubmissionKey(user.id, {
        propertyId,
        listing: validatedListingFields,
        details: validatedDetailsData,
      });
      const submissionKey = isSubmission ? requestedSubmissionKey ?? fallbackKey : null;

      if (submissionKey) {
        await tx.$queryRaw`select pg_advisory_xact_lock(hashtextextended(${submissionKey}, 0))`;
        const priorJobs = await tx.$queryRaw<Array<{ property_id: string; job_kind: string; source: string; requested_by: string | null }>>`
          select property_id::text, job_kind, source, requested_by::text from public.property_validation_jobs
          where idempotency_key = ${submissionKey} limit 1
        `;
        if (priorJobs[0]) {
          const prior = priorJobs[0];
          if (prior.property_id !== propertyId || prior.job_kind !== "property" || prior.source !== "trust-reader" || prior.requested_by !== user.id) {
            throw new ValidationSubmissionConflictError();
          }
          const replayedProperty = await tx.properties.findUnique({ where: { id: propertyId } });
          return { property: replayedProperty, replayed: true };
        }
      }

      if (isSubmission && priorPropertyJob && !priorPropertyJob.idempotency_key
        && (!storedSubmissionKey || storedSubmissionKey === submissionKey) && submissionKey) {
        const currentProperty = await tx.properties.findUnique({ where: { id: propertyId } });
        const currentDetails = await tx.property_details.findFirst({ where: { property_id: propertyId } });
        const currentPayload = {
          listing: Object.fromEntries(Object.keys(validatedListingFields).map((key) => [key, (currentProperty as unknown as Record<string, unknown> | null)?.[key]])),
          details: Object.fromEntries(Object.keys(validatedDetailsData).map((key) => [key, (currentDetails as unknown as Record<string, unknown> | null)?.[key]])),
        };
        const requestedPayload = { listing: validatedListingFields, details: validatedDetailsData };
        if (sameValidationSubmissionPayload(requestedPayload, currentPayload)) {
          await tx.property_validation_jobs.update({ where: { id: priorPropertyJob.id }, data: { idempotency_key: submissionKey } });
          const replayedProperty = lockedProperty.validation_submission_key
            ? await tx.properties.findUnique({ where: { id: propertyId } })
            : await tx.properties.update({ where: { id: propertyId }, data: { validation_submission_key: submissionKey } });
          return { property: replayedProperty ?? currentProperty, replayed: true };
        }
      }

      const pinFields = pinUpdate === "set"
        ? { latitude: validatedPropertyData.latitude, longitude: validatedPropertyData.longitude }
        : pinUpdate === "clear" || locationChanged
          ? { latitude: null, longitude: null }
          : {};
      const shouldUpdateProperty = propertyFields.length > 0 || requestedStatus !== undefined || isSubmission
        || pinUpdate !== "omitted" || locationChanged;
      if (shouldUpdateProperty) {
        await tx.properties.update({
          where: { id: propertyId },
          data: {
            ...validatedListingFields as any,
            ...(requestedStatus !== undefined ? { status: requestedStatus } : {}),
            ...(submissionKey ? { validation_submission_key: submissionKey } : {}),
            ...pinFields,
            updated_at: new Date(),
          },
        });
      }

      if (detailsFields.length > 0) {
        const updated = await tx.property_details.updateMany({
          where: { property_id: propertyId },
          data: { ...validatedDetailsData as any, updated_at: new Date() },
        });
        if (updated.count === 0) {
          await tx.property_details.create({
            data: { ...validatedDetailsData as any, property_id: propertyId, updated_at: new Date() },
          });
        }
      }

      if (isSubmission) await enqueueTrustRead(propertyId, user.id, tx);
      const responseProperty = await tx.properties.findUnique({ where: { id: propertyId } });
      return { property: responseProperty, replayed: false };
    });

    if (!result.property) return NextResponse.json({ error: "Property not found" }, { status: 404 });
    return NextResponse.json({
      property: result.property,
      message: result.replayed ? "Property submit was already accepted." : "Property updated successfully",
    });
  } catch (error) {
    console.error("Property update API error:", error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: "Invalid property data", details: error.errors }, { status: 400 });
    }
    if (error instanceof ValidationSubmissionConflictError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    if (error instanceof ListingWriteStateError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

/**
 * OpenAPI metadata for DELETE /api/properties/[id]
 * Documented endpoint: Delete property
 */
export const openApiDELETE: OpenApiMetadata = {
  method: 'delete',
  summary: 'Delete property',
  description: 'Delete a property listing. Only available for draft properties. Requires owner role.',
  tags: ['Properties'],
  security: [{ bearerAuth: [] }],
  parameters: [
    {
      name: 'id',
      in: 'path',
      required: true,
      schema: { type: 'string' },
      description: 'Property ID',
    },
  ],
  responses: {
    '200': {
      description: 'Property deleted successfully',
      content: {
        'application/json': {
          schema: {
            type: 'object',
            properties: {
              message: { type: 'string' },
            },
          },
        },
      },
    },
    '400': {
      description: 'Cannot delete published properties',
      content: {
        'application/json': {
          schema: { $ref: '#/components/schemas/Error' },
        },
      },
    },
    '401': {
      description: 'Unauthorized',
      content: {
        'application/json': {
          schema: { $ref: '#/components/schemas/Error' },
        },
      },
    },
    '404': {
      description: 'Property not found or access denied',
      content: {
        'application/json': {
          schema: { $ref: '#/components/schemas/Error' },
        },
      },
    },
  },
}

// DELETE /api/properties/[id] - Delete property (owner only, draft status)
export async function DELETE(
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
      select: { owner_id: true, status: true },
    });

    const ownerRecordDel = await prisma.owners.findUnique({ where: { profile_id: user.id }, select: { id: true } });
    if (!property || !ownerRecordDel || property.owner_id !== ownerRecordDel.id) {
      return NextResponse.json({ error: "Property not found or access denied" }, { status: 404 });
    }

    if (property.status !== "draft") {
      return NextResponse.json({ error: "Cannot delete published properties" }, { status: 400 });
    }

    await prisma.properties.delete({ where: { id: propertyId } });

    return NextResponse.json({ message: "Property deleted successfully" });
  } catch (error) {
    console.error("Property deletion API error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
