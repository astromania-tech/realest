import { createClient } from '@/lib/supabase/server'
import { prisma } from '@/lib/prisma'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { propertyDraftSchema } from '@/lib/validations/property'
import { hasValidOptionalListingPin } from '@/lib/listings/location-pin'
import { assertListingKyc } from '@/lib/kyc/store'
import type { OpenApiMetadata } from '@/lib/openapi/route-metadata'
import { parseClientListingWriteState, resolveListingSource } from '@/lib/listings/write-status'

const querySchema = z.object({
  page: z.string().optional().transform(val => val ? parseInt(val) : 1),
  limit: z.string().optional().transform(val => val ? parseInt(val) : 10),
  status: z.enum(['draft', 'pending_ml_validation', 'pending_vetting', 'live', 'rejected', 'unlisted']).optional(),
  sort: z.enum(['newest', 'oldest', 'price_high', 'price_low', 'views']).optional().default('newest')
})

export const openApiGET: OpenApiMetadata = {
  method: 'get',
  summary: 'List dashboard properties',
  description: 'Return the authenticated owner or admin properties with pagination, status filtering, and sorting.',
  tags: ['Dashboard'],
  security: [{ bearerAuth: [] }],
  parameters: [
    { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
    { name: 'limit', in: 'query', schema: { type: 'integer', default: 10 } },
    { name: 'status', in: 'query', schema: { type: 'string' } },
    { name: 'sort', in: 'query', schema: { type: 'string', enum: ['newest', 'oldest', 'price_high', 'price_low', 'views'] } },
  ],
  responses: {
    '200': { description: 'Paginated property list' },
    '400': { description: 'Invalid query parameters' },
    '401': { description: 'Unauthorized' },
    '403': { description: 'Forbidden - Property owners only' },
  },
}

export const openApiPOST: OpenApiMetadata = {
  method: 'post',
  summary: 'Create dashboard property',
  description: 'Create a draft property listing from the dashboard. An owner or agent must already have Youverify identity approval. Listing and verification outcomes are server-managed.',
  tags: ['Dashboard'],
  security: [{ bearerAuth: [] }],
  requestBody: {
    required: true,
    content: {
      'application/json': {
        schema: { $ref: '#/components/schemas/PropertyListing' },
      },
    },
  },
  responses: {
    '201': { description: 'Property created successfully' },
    '400': { description: 'Invalid property data' },
    '401': { description: 'Unauthorized' },
    '403': { description: 'Forbidden. Property owners and agents need an approved Youverify identity before a draft is saved.' },
  },
}

export async function GET(request: Request) {
  try {
    const supabase = await createClient()

    // Verify authentication
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      )
    }

    // Verify user is property owner or admin
    const userRow = await prisma.users.findUnique({
      where: { id: user.id },
      select: { role: true },
    })

    if (!userRow || !['owner', 'admin'].includes(userRow.role)) {
      return NextResponse.json(
        { error: 'Forbidden - Property owners only' },
        { status: 403 }
      )
    }

    // Parse query parameters
    const { searchParams } = new URL(request.url)
    const queryResult = querySchema.safeParse({
      page: searchParams.get('page'),
      limit: searchParams.get('limit'),
      status: searchParams.get('status'),
      sort: searchParams.get('sort')
    })

    if (!queryResult.success) {
      return NextResponse.json(
        { error: 'Invalid query parameters', details: queryResult.error.issues },
        { status: 400 }
      )
    }

    const { page, status, sort } = queryResult.data
    const limit = Math.min(50, Math.max(1, queryResult.data.limit || 10))
    const skip = (page - 1) * limit

    const where: Record<string, unknown> = {}
    if (userRow.role === 'owner') {
      const ownerRecord = await prisma.owners.findUnique({
        where: { profile_id: user.id },
        select: { id: true },
      })
      if (!ownerRecord) {
        return NextResponse.json({ data: [], pagination: { page, limit, total: 0, total_pages: 0, has_next: false, has_prev: false } })
      }
      where.owner_id = ownerRecord.id
    }
    if (status) where.status = status

    type SortOrder = { [key: string]: 'asc' | 'desc' }
    const sortMap: Record<string, SortOrder> = {
      newest:     { created_at: 'desc' },
      oldest:     { created_at: 'asc' },
      price_high: { price: 'desc' },
      price_low:  { price: 'asc' },
      views:      { created_at: 'desc' }, // fallback: no views_count column
    }
    const orderBy = sortMap[sort] ?? { created_at: 'desc' }

    const [properties, total] = await Promise.all([
      prisma.properties.findMany({
        where,
        select: {
          id: true,
          title: true,
          price: true,
          status: true,
          verification_status: true,
          property_type: true,
          listing_type: true,
          city: true,
          state: true,
          bedrooms: true,
          bathrooms: true,
          created_at: true,
          updated_at: true,
          property_media: {
            select: {
              id: true,
              media_url: true,
              is_featured: true,
              display_order: true,
            },
            orderBy: { display_order: 'asc' },
            take: 1,
          },
          _count: { select: { inquiries: true } },
        },
        orderBy,
        skip,
        take: limit,
      }),
      prisma.properties.count({ where }),
    ])

    const totalPages = Math.ceil(total / limit)

    return NextResponse.json({
      data: properties.map((p) => ({
        ...p,
        inquiry_count: p._count.inquiries,
      })),
      pagination: {
        page,
        limit,
        total,
        total_pages: totalPages,
        has_next: page < totalPages,
        has_prev: page > 1
      }
    })

  } catch (error) {
    console.error('Unexpected error:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}

export async function POST(request: Request) {
  try {
    const supabase = await createClient()

    // Verify authentication
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      )
    }

    // Verify user is property owner or admin (POST)
    const userRowPost = await prisma.users.findUnique({
      where: { id: user.id },
      select: { role: true },
    })

    if (!userRowPost || !['owner', 'admin', 'agent'].includes(userRowPost.role)) {
      return NextResponse.json(
        { error: 'Forbidden' },
        { status: 403 }
      )
    }

    const kyc = await assertListingKyc(user.id, userRowPost.role)
    if (!kyc.ok) {
      return NextResponse.json({ error: kyc.error }, { status: kyc.status })
    }

    // Parse and validate request body
    const body = await request.json()
    const writeState = parseClientListingWriteState(body)
    if (!writeState.ok) {
      return NextResponse.json({ error: writeState.error }, { status: 400 })
    }
    if (writeState.status !== undefined && writeState.status !== "draft") {
      return NextResponse.json(
        { error: "New dashboard listings must be created as drafts" },
        { status: 400 },
      )
    }
    if (!hasValidOptionalListingPin(body.latitude, body.longitude)) {
      return NextResponse.json(
        { error: 'Provide a complete, valid location pin or omit coordinates while saving a draft.', code: 'listing_pin_invalid' },
        { status: 422 }
      )
    }
    const validationResult = propertyDraftSchema.safeParse(body)

    if (!validationResult.success) {
      return NextResponse.json(
        {
          error: 'Invalid property data',
          details: validationResult.error.issues
        },
        { status: 400 }
      )
    }

    const propertyData = validationResult.data

    // Check for potential duplicates
    const existingProperties = await prisma.properties.findMany({
      where: {
        address: propertyData.address,
        state: propertyData.state,
        NOT: { status: 'rejected' },
      },
      select: { id: true, title: true, address: true },
    })

    const isDuplicate = existingProperties.length > 0

    let ownerId: string | null = null;
    let agentId: string | null = null;
    let includeData: any = {};

    if (userRowPost.role === 'owner') {
      const ownerRec = await prisma.owners.upsert({
        where: { profile_id: user.id },
        create: { profile_id: user.id },
        update: {},
        select: { id: true },
      })
      ownerId = ownerRec.id;
      includeData = { owners: { include: { profiles: { select: { full_name: true, email: true } } } } };
    } else if (userRowPost.role === 'agent') {
      // Agents should already be created, but we upsert to be safe
      const agentRec = await prisma.agents.upsert({
        where: { profile_id: user.id },
        create: { profile_id: user.id, license_number: 'PENDING', agency_name: 'Independent', specialization: [], verified: false },
        update: {},
        select: { id: true },
      })
      agentId = agentRec.id;
      includeData = { agent: { include: { profiles: { select: { full_name: true, email: true } } } } };
    }

    // Create property (only pass schema-valid fields)
    const { images: _images, documents: _documents, verification_status: _vs, toilets: _toilets, ...validPropertyData } = propertyData as any
    const property = await prisma.properties.create({
      data: {
        ...validPropertyData,
        listing_source: resolveListingSource(userRowPost.role, validPropertyData.listing_source),
        description: propertyData.description ?? '',
        state: propertyData.state ?? '',
        owner_id: ownerId,
        agent_id: agentId,
        status: 'draft',
        created_at: new Date(),
        updated_at: new Date(),
      },
      include: includeData,
    })

    if (isDuplicate) {
      console.log('Property flagged as potential duplicate:', property.id)
    }

    const launchRewardRedemption = {
      redeemed: false,
      reason: 'Listing fee is not charged yet.',
    }

    return NextResponse.json({
      data: property,
      message: 'Property listing created successfully. It will be reviewed by our team before going live.',
      launchRewardRedemption,
    }, { status: 201 })

  } catch (error) {
    console.error('Unexpected error:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}
