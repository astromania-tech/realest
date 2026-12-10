// realest/app/api/properties/route.ts
import { NextRequest, NextResponse } from "next/server";
import { getAuthUser } from "@/lib/supabase/server";
import { prisma, Prisma } from "@/lib/prisma";
import { z } from "zod";
import { enqueueTrustRead } from "@/lib/trust/enqueue";
import { assertListingKyc } from "@/lib/kyc/store";
import { propertyForViewer, publicListingWhere } from "@/lib/listings/public-listing";
import { hasValidListingPin, hasValidOptionalListingPin } from "@/lib/listings/location-pin";
import {
  propertyListingSchema,
  propertyDraftSchema,
  propertyDetailsSchema,
} from "@/lib/validations/property";
import type { OpenApiMetadata } from "@/lib/openapi/route-metadata";
import { consumeRateLimit } from "@/lib/http/rate-limit";
import { lookupNipostPostcode } from "@/lib/postcode/nipost";
import {
  LISTING_SUBMIT_BUCKET,
  LISTING_SUBMIT_LIMIT,
  LISTING_SUBMIT_WINDOW_MS,
  listingRejectCooldownAllows,
  listingSubmitRateMessage,
  rejectCooldownSince,
} from "@/lib/trust/listing-resubmit-limit";
import { parseClientListingWriteState, resolveListingCreateState } from "@/lib/listings/write-status";
import { fallbackValidationSubmissionKey, scopeValidationSubmissionKey, ValidationSubmissionConflictError, VALIDATION_SUBMIT_IDEMPOTENCY_HEADER } from "@/lib/validation/submit-idempotency";

const searchQuerySchema = z.object({
  query: z.string().optional(),
  state: z.string().optional(),
  city: z.string().optional(),
  property_type: z.string().optional(),
  listing_type: z.enum(["for_rent", "for_sale", "for_lease", "short_let"]).optional(),
  min_price: z.number().optional(),
  max_price: z.number().optional(),
  bedrooms: z.number().optional(),
  bathrooms: z.number().optional(),
  nepa_status: z.string().optional(),
  has_bq: z.boolean().optional(),
  gated_community: z.boolean().optional(),
  page: z.number().min(1).default(1),
  limit: z.number().min(1).max(50).default(20),
});

/**
 * OpenAPI metadata for GET /api/properties
 * Documented endpoint: Search & list properties with filters
 */
export const openApiGET: OpenApiMetadata = {
  method: 'get',
  summary: 'Search and list properties',
  description: 'Search properties by location, type, price, and other filters. Returns paginated results.',
  tags: ['Properties'],
  parameters: [
    {
      name: 'query',
      in: 'query',
      schema: { type: 'string' },
      description: 'Search query (title, description, or address)',
    },
    {
      name: 'state',
      in: 'query',
      schema: { type: 'string' },
      description: 'Filter by Nigerian state',
    },
    {
      name: 'city',
      in: 'query',
      schema: { type: 'string' },
      description: 'Filter by city',
    },
    {
      name: 'property_type',
      in: 'query',
      schema: { type: 'string', enum: ['house', 'apartment', 'land', 'commercial', 'event_center', 'hotel', 'shop', 'office', 'duplex', 'bungalow', 'flat', 'self_contained', 'mini_flat', 'room_and_parlor', 'single_room', 'penthouse', 'terrace', 'detached_house', 'warehouse', 'showroom', 'restaurant', 'residential_land', 'commercial_land', 'mixed_use_land', 'farmland'] },
      description: 'Filter by property type',
    },
    {
      name: 'listing_type',
      in: 'query',
      schema: { type: 'string', enum: ['for_rent', 'for_sale', 'for_lease', 'short_let'] },
      description: 'Filter by listing type',
    },
    {
      name: 'min_price',
      in: 'query',
      schema: { type: 'number' },
      description: 'Minimum price (Naira)',
    },
    {
      name: 'max_price',
      in: 'query',
      schema: { type: 'number' },
      description: 'Maximum price (Naira)',
    },
    {
      name: 'bedrooms',
      in: 'query',
      schema: { type: 'integer', minimum: 0 },
      description: 'Minimum number of bedrooms',
    },
    {
      name: 'bathrooms',
      in: 'query',
      schema: { type: 'integer', minimum: 0 },
      description: 'Minimum number of bathrooms',
    },
    {
      name: 'nepa_status',
      in: 'query',
      schema: { type: 'string' },
      description: 'NEPA/electricity status',
    },
    {
      name: 'has_bq',
      in: 'query',
      schema: { type: 'boolean' },
      description: 'Has Boys Quarters (BQ)',
    },
    {
      name: 'gated_community',
      in: 'query',
      schema: { type: 'boolean' },
      description: 'Is in gated community',
    },
    {
      name: 'page',
      in: 'query',
      schema: { type: 'integer', minimum: 1, default: 1 },
      description: 'Page number for pagination',
    },
    {
      name: 'limit',
      in: 'query',
      schema: { type: 'integer', minimum: 1, maximum: 50, default: 20 },
      description: 'Results per page',
    },
  ],
  responses: {
    '200': {
      description: 'Properties list with pagination',
      content: {
        'application/json': {
          schema: {
            type: 'object',
            properties: {
              properties: {
                type: 'array',
                items: {
                  $ref: '#/components/schemas/PropertyListing',
                },
              },
              pagination: {
                type: 'object',
                properties: {
                  page: { type: 'integer' },
                  limit: { type: 'integer' },
                  total: { type: 'integer' },
                  pages: { type: 'integer' },
                },
              },
            },
          },
        },
      },
    },
    '400': {
      description: 'Invalid search parameters',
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

// GET /api/properties - List properties with search and filters
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);

    const searchData = {
      query: searchParams.get("query") || undefined,
      state: searchParams.get("state") || undefined,
      city: searchParams.get("city") || undefined,
      property_type: searchParams.get("property_type") || undefined,
      listing_type: (searchParams.get("listing_type") as "for_rent" | "for_sale" | "for_lease" | "short_let") || undefined,
      min_price: searchParams.get("min_price") ? parseFloat(searchParams.get("min_price")!) : undefined,
      max_price: searchParams.get("max_price") ? parseFloat(searchParams.get("max_price")!) : undefined,
      bedrooms: searchParams.get("bedrooms") ? parseInt(searchParams.get("bedrooms")!) : undefined,
      bathrooms: searchParams.get("bathrooms") ? parseInt(searchParams.get("bathrooms")!) : undefined,
      nepa_status: searchParams.get("nepa_status") || undefined,
      has_bq: searchParams.get("has_bq") === "true" ? true : searchParams.get("has_bq") === "false" ? false : undefined,
      gated_community: searchParams.get("gated_community") === "true" ? true : undefined,
      page: parseInt(searchParams.get("page") || "1"),
      limit: parseInt(searchParams.get("limit") || "20"),
    };

    const validatedSearch = searchQuerySchema.parse(searchData);
    const skip = (validatedSearch.page - 1) * validatedSearch.limit;

    const where: Prisma.propertiesWhereInput = { ...publicListingWhere };

    if (validatedSearch.state) where.state = { contains: validatedSearch.state, mode: "insensitive" };
    if (validatedSearch.city) where.city = { contains: validatedSearch.city, mode: "insensitive" };
    if (validatedSearch.property_type) where.property_type = validatedSearch.property_type;
    if (validatedSearch.listing_type) where.listing_type = validatedSearch.listing_type;
    if (validatedSearch.bedrooms !== undefined) where.bedrooms = { gte: validatedSearch.bedrooms };
    if (validatedSearch.bathrooms !== undefined) where.bathrooms = { gte: validatedSearch.bathrooms };
    if (validatedSearch.min_price !== undefined || validatedSearch.max_price !== undefined) {
      where.price = {};
      if (validatedSearch.min_price !== undefined) where.price = { ...where.price as object, gte: validatedSearch.min_price };
      if (validatedSearch.max_price !== undefined) where.price = { ...where.price as object, lte: validatedSearch.max_price };
    }
    if (validatedSearch.query) {
      where.OR = [
        { title: { contains: validatedSearch.query, mode: "insensitive" } },
        { description: { contains: validatedSearch.query, mode: "insensitive" } },
        { address: { contains: validatedSearch.query, mode: "insensitive" } },
      ];
    }

    const [properties, total] = await Promise.all([
      prisma.properties.findMany({
        where,
        select: {
          id: true,
          title: true,
          description: true,
          price: true,
          price_frequency: true,
          listing_type: true,
          listing_source: true,
          property_type: true,
          address: true,
          city: true,
          state: true,
          country: true,
          latitude: true,
          longitude: true,
          bedrooms: true,
          bathrooms: true,
          square_feet: true,
          status: true,
          verification_status: true,
          created_at: true,
          property_details: {
            select: { metadata: true },
            take: 1,
          },
          property_media: {
            select: { media_url: true, media_type: true },
            take: 1,
            orderBy: { is_featured: "desc" },
          },
          owners: {
            select: {
              id: true,
              profiles: { select: { full_name: true, avatar_url: true } },
            },
          },
        },
        orderBy: { created_at: "desc" },
        skip,
        take: validatedSearch.limit,
      }),
      prisma.properties.count({ where }),
    ]);

    return NextResponse.json({
      properties: properties.map((property) => propertyForViewer(property, "public")),
      pagination: {
        page: validatedSearch.page,
        limit: validatedSearch.limit,
        total,
        pages: Math.ceil(total / validatedSearch.limit),
      },
    });
  } catch (error) {
    console.error("Properties API error:", error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: "Invalid search parameters", details: error.errors }, { status: 400 });
    }
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

/**
 * OpenAPI metadata for POST /api/properties
 * Documented endpoint: Create new property listing
 */
export const openApiPOST: OpenApiMetadata = {
  method: 'post',
  summary: 'Create new property listing',
  description: 'Create a listing as a draft or submit it for validation. Submissions accept an optional Idempotency-Key; without one, a stable per-user fingerprint makes identical normalized request bodies from the same user replay the accepted listing. Use a distinct key for a deliberate new submission.',
  tags: ['Properties'],
  security: [{ bearerAuth: [] }],
  parameters: [{
    name: "Idempotency-Key",
    in: 'header',
    required: false,
    schema: { type: 'string', minLength: 1, maxLength: 200 },
    description: 'Optional retry key for accepted submits. Identical normalized request bodies from one user intentionally replay one accepted listing.',
  }],
  requestBody: {
    required: true,
    description: 'Property details for creation. The optional status intent is draft or pending_ml_validation; verification_status is server-managed.',
    content: {
      'application/json': {
        schema: {
          $ref: '#/components/schemas/PropertyListing',
          'x-source': '@/lib/validations/property.ts → propertyListingSchema',
        },
      },
    },
  },
  responses: {
    '200': {
      description: 'An identical submission was already accepted and is returned as a replay',
    },
    '201': {
      description: 'Property created successfully',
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
      description: 'Invalid property data or validation error',
      content: {
        'application/json': {
          schema: { $ref: '#/components/schemas/Error' },
        },
      },
    },
    '401': {
      description: 'Unauthorized - authentication required',
      content: {
        'application/json': {
          schema: { $ref: '#/components/schemas/Error' },
        },
      },
    },
    '403': {
      description: 'Forbidden. The caller is not an owner or agent, or Youverify has not approved their identity.',
      content: {
        'application/json': {
          schema: { $ref: '#/components/schemas/Error' },
        },
      },
    },
    '409': {
      description: 'Conflict - duplicate property detected',
      content: {
        'application/json': {
          schema: {
            type: 'object',
            properties: {
              error: { type: 'string' },
              message: { type: 'string' },
              duplicates: { type: 'array' },
            },
          },
        },
      },
    },
  },
}

// POST /api/properties - Create new property
export async function POST(request: NextRequest) {
  try {
    const { data: { user }, error: authError } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Role check via Prisma
    const userRow = await prisma.users.findUnique({ where: { id: user.id }, select: { role: true } });
    if (!userRow || !["owner", "agent"].includes(userRow.role ?? "")) {
      return NextResponse.json(
        { error: "Only agents and property owners can create listings" },
        { status: 403 },
      );
    }

    const kyc = await assertListingKyc(user.id, userRow.role);
    if (!kyc.ok) {
      return NextResponse.json({ error: kyc.error }, { status: kyc.status });
    }

    const body = await request.json();
    const writeState = parseClientListingWriteState(body);
    if (!writeState.ok) {
      return NextResponse.json({ error: writeState.error }, { status: 400 });
    }

    const { isDraft, status: nextStatus } = resolveListingCreateState(writeState.status);
    if (!hasValidOptionalListingPin(body.latitude, body.longitude)) {
      return NextResponse.json(
        { error: "Provide a complete, valid location pin or omit coordinates while saving a draft.", code: "listing_pin_invalid" },
        { status: 422 },
      );
    }
    if (!isDraft && !hasValidListingPin(body.latitude, body.longitude)) {
      return NextResponse.json(
        { error: "Find and confirm a valid location pin before submitting this listing.", code: "listing_pin_required" },
        { status: 422 },
      );
    }
    const validatedData = isDraft ? propertyDraftSchema.parse(body) : propertyListingSchema.parse(body);
    const validatedPropertyDetails = propertyDetailsSchema.parse(body);
    let submissionKey: string | null = null;
    try {
      if (!isDraft) {
        submissionKey = scopeValidationSubmissionKey(user.id, request.headers.get(VALIDATION_SUBMIT_IDEMPOTENCY_HEADER))
          ?? fallbackValidationSubmissionKey(user.id, { listing: validatedData, details: validatedPropertyDetails });
      }
    } catch (keyError) {
      return NextResponse.json({ error: keyError instanceof Error ? keyError.message : "Invalid idempotency key" }, { status: 400 });
    }

    if (submissionKey) {
      const priorJobs = await prisma.$queryRaw<Array<{ property_id: string; job_kind: string; source: string; requested_by: string | null }>>`
        select property_id::text, job_kind, source, requested_by::text
        from public.property_validation_jobs
        where idempotency_key = ${submissionKey}
        limit 1
      `;
      const prior = priorJobs[0];
      if (prior) {
        if (prior.job_kind !== "property" || prior.source !== "trust-reader" || prior.requested_by !== user.id) {
          return NextResponse.json({ error: "Idempotency-Key was already used" }, { status: 409 });
        }
        const replayedProperty = await prisma.properties.findUnique({ where: { id: prior.property_id } });
        if (replayedProperty) {
          return NextResponse.json({ property: replayedProperty, message: "Property was already accepted and queued for validation." }, { status: 200 });
        }
      }
    }

    let postalCode = validatedData.postal_code;
    if (postalCode) {
      const lookedUp = await lookupNipostPostcode(postalCode);
      if (!lookedUp.ok) {
        return NextResponse.json({ error: lookedUp.message }, { status: lookedUp.status });
      }
      if (!lookedUp.lookup.valid) {
        return NextResponse.json({ error: "NIPOST does not recognise this postcode" }, { status: 422 });
      }
      postalCode = lookedUp.lookup.postcode;
    }

    // Non-draft submits: cooldown after repeated rejects + submit rate limit
    if (!isDraft) {
      const ownerRec = await prisma.owners.findUnique({
        where: { profile_id: user.id },
        select: { id: true },
      });
      const agentRec = await prisma.agents.findUnique({
        where: { profile_id: user.id },
        select: { id: true },
      });
      const ownershipFilters = [
        ...(ownerRec ? [{ owner_id: ownerRec.id }] : []),
        ...(agentRec ? [{ agent_id: agentRec.id }] : []),
      ];
      const rejectedInWindow =
        ownershipFilters.length === 0
          ? 0
          : await prisma.properties.count({
              where: {
                status: "rejected",
                updated_at: { gte: rejectCooldownSince() },
                OR: ownershipFilters,
              },
            });
      const cooldown = listingRejectCooldownAllows(rejectedInWindow);
      if (!cooldown.ok) {
        return NextResponse.json(
          { error: cooldown.error, code: cooldown.code },
          { status: 429 },
        );
      }

      const rate = await consumeRateLimit({
        bucket: LISTING_SUBMIT_BUCKET,
        subject: user.id,
        limit: LISTING_SUBMIT_LIMIT,
        windowMs: LISTING_SUBMIT_WINDOW_MS,
      });
      if (!rate.allowed) {
        return NextResponse.json(
          { error: listingSubmitRateMessage(), code: "submit_rate" },
          { status: 429 },
        );
      }
    }

    // Duplicate check (skip for drafts)
    if (!isDraft) {
      const [byAddress, byCoords] = await Promise.all([
        prisma.properties.findFirst({
          where: { address: validatedData.address, NOT: { status: "draft" } },
          select: { id: true, address: true, latitude: true, longitude: true },
        }),
        prisma.properties.findFirst({
          where: {
            status: "live",
            latitude: validatedData.latitude as any,
            longitude: validatedData.longitude as any,
          },
          select: { id: true, address: true, latitude: true, longitude: true },
        }),
      ]);

      const existingProperties = [byAddress, byCoords].filter(Boolean);
      if (existingProperties.length > 0) {
        if (submissionKey) {
          const racedJobs = await prisma.$queryRaw<Array<{ property_id: string; job_kind: string; source: string; requested_by: string | null }>>`
            select property_id::text, job_kind, source, requested_by::text
            from public.property_validation_jobs
            where idempotency_key = ${submissionKey}
            limit 1
          `;
          const raced = racedJobs[0];
          if (raced?.job_kind === "property" && raced.source === "trust-reader" && raced.requested_by === user.id) {
            const replayedProperty = await prisma.properties.findUnique({ where: { id: raced.property_id } });
            if (replayedProperty) {
              return NextResponse.json({ property: replayedProperty, message: "Property was already accepted and queued for validation." }, { status: 200 });
            }
          }
        }
        return NextResponse.json(
          {
            error: "A property with this address or location already exists",
            duplicates: existingProperties,
            message: "Please verify this is a unique property or contact support if you believe this is an error.",
          },
          { status: 409 },
        );
      }
    }

    // For agents, look up agents.id; for owners, upsert owner record (owner_id now → owners.id)
    let agentId: string | null = null;
    let ownerId: string | null = null;
    if (userRow.role === "agent") {
      const agentRecord = await prisma.agents.findFirst({
        where: { profile_id: user.id },
        select: { id: true },
      });

      if (!agentRecord) {
        return NextResponse.json(
          { error: "Agent record not found. Please contact support." },
          { status: 400 },
        );
      }
      agentId = agentRecord.id;
    } else if (userRow.role === "owner") {
      const ownerRec = await prisma.owners.upsert({
        where: { profile_id: user.id },
        create: { profile_id: user.id },
        update: {},
        select: { id: true },
      });
      ownerId = ownerRec.id;
    }

    const result = await prisma.$transaction(async (tx) => {
      if (submissionKey) {
        await tx.$queryRaw`select pg_advisory_xact_lock(hashtextextended(${submissionKey}, 0))`;
        const priorJobs = await tx.$queryRaw<Array<{ property_id: string; job_kind: string; source: string; requested_by: string | null }>>`
          select property_id::text, job_kind, source, requested_by::text
          from public.property_validation_jobs
          where idempotency_key = ${submissionKey}
          limit 1
        `;
        const prior = priorJobs[0];
        if (prior) {
          if (prior.job_kind !== "property" || prior.source !== "trust-reader" || prior.requested_by !== user.id) {
            throw new ValidationSubmissionConflictError();
          }
          const replayedProperty = await tx.properties.findUnique({ where: { id: prior.property_id } });
          if (replayedProperty) return { property: replayedProperty, replayed: true };
        }
      }

      const property = await tx.properties.create({
        data: {
          owner_id: ownerId,
          agent_id: agentId,
          title: validatedData.title,
          description: validatedData.description,
          price: validatedData.price,
          price_frequency: validatedData.price_frequency,
          property_type: validatedData.property_type,
          listing_type: validatedData.listing_type,
          address: validatedData.address,
          city: validatedData.city,
          state: validatedData.state,
          postal_code: postalCode,
          country: validatedData.country,
          latitude: validatedData.latitude as any,
          longitude: validatedData.longitude as any,
          bedrooms: validatedData.bedrooms,
          bathrooms: validatedData.bathrooms,
          square_feet: validatedData.square_feet,
          year_built: validatedData.year_built,
          status: nextStatus,
          validation_submission_key: submissionKey,
          listing_source: userRow.role === "agent" ? "agent" : "owner",
          property_details: {
            create: {
              parking_spaces: validatedPropertyDetails.parking_spaces ?? null,
              has_pool: validatedPropertyDetails.has_pool ?? null,
              has_garage: validatedPropertyDetails.has_garage ?? null,
              has_garden: validatedPropertyDetails.has_garden ?? null,
              heating_type: validatedPropertyDetails.heating_type ?? null,
              cooling_type: validatedPropertyDetails.cooling_type ?? null,
              flooring_type: validatedPropertyDetails.flooring_type ?? null,
              roof_type: validatedPropertyDetails.roof_type ?? null,
              foundation_type: validatedPropertyDetails.foundation_type ?? null,
              ...(validatedPropertyDetails.metadata
                ? { metadata: validatedPropertyDetails.metadata as Prisma.InputJsonValue }
                : {}),
              amenities: (validatedPropertyDetails.amenities as Prisma.InputJsonValue) ?? {},
              features: (validatedPropertyDetails.features as Prisma.InputJsonValue) ?? {},
            },
          },
        },
      });

      if (!isDraft) await enqueueTrustRead(property.id, user.id, tx);
      return { property, replayed: false };
    });
    const { property, replayed } = result;

    return NextResponse.json(
      {
        property,
        message: isDraft
          ? "Draft saved successfully. Add photos and documents to complete your listing."
          : replayed
            ? "Property was already accepted and queued for validation."
            : "Property created successfully and queued for ML validation before human vetting.",
      },
      { status: replayed ? 200 : 201 },
    );
  } catch (error) {
    console.error("Property creation API error:", error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: "Invalid property data", details: error.errors }, { status: 400 });
    }
    if (error instanceof ValidationSubmissionConflictError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
