/**
 * RealEST marketplace demo seed.
 *
 * Creates:
 *   - 5 agent users + agent records
 *   - 5 property-owner users + owner records
 *   - 10 listings per seeded user (100 listings total)
 *   - property details and local property-media records for every listing
 *
 * The script is intentionally separate from prisma/seed.ts, which contains
 * the existing Bayelsa hospitality seed.
 *
 * Usage:
 *   npm run db:seed:marketplace
 *   npm run db:seed:marketplace -- --dry-run
 *
 * To also create loginable Supabase Auth users, provide a local-only password:
 *   SEED_USER_PASSWORD='choose-a-local-password' npm run db:seed:marketplace
 *
 * If SUPABASE_SERVICE_ROLE_KEY is unavailable, the script still creates the
 * public Prisma rows for database/UI testing, but those rows cannot be used to
 * sign in until matching Supabase Auth users exist.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createServiceClient } from "../lib/supabase/service.js";
import { prisma } from "../lib/prisma.js";

const DRY_RUN = process.argv.includes("--dry-run");
const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPT_DIR, "..");
const PUBLIC_ROOT = path.join(REPO_ROOT, "public");
const SEED_TAG = "realest-marketplace-demo-v1";
const LISTINGS_PER_USER = 10;
const AVATAR_URL = "/placeholder-user.jpg";

type Role = "agent" | "owner";

type PersonSpec = {
  key: string;
  role: Role;
  fullName: string;
  email: string;
  phone: string;
  city: string;
  state: string;
  neighborhood: string;
  latitude: number;
  longitude: number;
  bio: string;
  yearsExperience: number;
  agencyName?: string;
  businessName?: string;
  specialization?: string[];
  propertyTypes?: string[];
  fallbackUserId: string;
};

type ListingBlueprint = {
  title: string;
  propertyType: string;
  listingType: "for_rent" | "for_sale" | "for_lease";
  price: number;
  priceFrequency: string;
  bedrooms: number | null;
  bathrooms: number | null;
  squareFeet: number;
  hasPool: boolean;
  hasGarden: boolean;
  hasGarage: boolean;
  parkingSpaces: number;
  furnished: boolean;
};

type LocalMedia = {
  mediaType: "image" | "video";
  mediaUrl: string;
  fileName: string;
};

type ResolvedPerson = PersonSpec & {
  userId: string;
  roleRecordId: string;
};

const people: PersonSpec[] = [
  {
    key: "agent-01",
    role: "agent",
    fullName: "Amara Okafor",
    email: "seed-agent-01@example.com",
    phone: "+2348010000101",
    city: "Lagos",
    state: "Lagos",
    neighborhood: "Lekki Phase 1",
    latitude: 6.4474,
    longitude: 3.4722,
    agencyName: "Harbour Point Realty",
    specialization: ["residential", "luxury", "lettings"],
    bio: "Demo agent profile for residential homes and carefully managed rentals across Lagos.",
    yearsExperience: 8,
    fallbackUserId: "00000000-0000-4000-8000-000000000101",
  },
  {
    key: "agent-02",
    role: "agent",
    fullName: "Tunde Adeyemi",
    email: "seed-agent-02@example.com",
    phone: "+2348010000102",
    city: "Abuja",
    state: "FCT",
    neighborhood: "Wuse 2",
    latitude: 9.0765,
    longitude: 7.3986,
    agencyName: "Capital Keys Partners",
    specialization: ["commercial", "investment", "relocation"],
    bio: "Demo agent profile focused on Abuja investment, relocation, and commercial opportunities.",
    yearsExperience: 11,
    fallbackUserId: "00000000-0000-4000-8000-000000000102",
  },
  {
    key: "agent-03",
    role: "agent",
    fullName: "Blessing Nwosu",
    email: "seed-agent-03@example.com",
    phone: "+2348010000103",
    city: "Port Harcourt",
    state: "Rivers",
    neighborhood: "GRA Phase 2",
    latitude: 4.8156,
    longitude: 7.0498,
    agencyName: "Garden City Homes",
    specialization: ["family homes", "short-let", "new developments"],
    bio: "Demo agent profile for family homes, short lets, and new developments in Rivers State.",
    yearsExperience: 6,
    fallbackUserId: "00000000-0000-4000-8000-000000000103",
  },
  {
    key: "agent-04",
    role: "agent",
    fullName: "Chinedu Eze",
    email: "seed-agent-04@example.com",
    phone: "+2348010000104",
    city: "Ibadan",
    state: "Oyo",
    neighborhood: "Jericho",
    latitude: 7.3964,
    longitude: 3.8767,
    agencyName: "Heritage Field Realty",
    specialization: ["land", "houses", "student housing"],
    bio: "Demo agent profile serving land buyers, family homes, and student communities in Ibadan.",
    yearsExperience: 9,
    fallbackUserId: "00000000-0000-4000-8000-000000000104",
  },
  {
    key: "agent-05",
    role: "agent",
    fullName: "Fatima Bello",
    email: "seed-agent-05@example.com",
    phone: "+2348010000105",
    city: "Enugu",
    state: "Enugu",
    neighborhood: "Independence Layout",
    latitude: 6.4428,
    longitude: 7.4948,
    agencyName: "Coal City Property Desk",
    specialization: ["apartments", "land", "property management"],
    bio: "Demo agent profile for apartments, land, and property management in Enugu.",
    yearsExperience: 7,
    fallbackUserId: "00000000-0000-4000-8000-000000000105",
  },
  {
    key: "owner-01",
    role: "owner",
    fullName: "Yemi Adebayo",
    email: "seed-owner-01@example.com",
    phone: "+2348020000201",
    city: "Lagos",
    state: "Lagos",
    neighborhood: "Yaba",
    latitude: 6.5158,
    longitude: 3.3899,
    businessName: "Adebayo Family Properties",
    propertyTypes: ["house", "apartment", "commercial"],
    bio: "Demo owner profile with a mixed portfolio of family homes and small commercial spaces.",
    yearsExperience: 12,
    fallbackUserId: "00000000-0000-4000-8000-000000000201",
  },
  {
    key: "owner-02",
    role: "owner",
    fullName: "Ngozi Ezeh",
    email: "seed-owner-02@example.com",
    phone: "+2348020000202",
    city: "Abuja",
    state: "FCT",
    neighborhood: "Maitama",
    latitude: 9.0836,
    longitude: 7.4951,
    businessName: "Maitama Courtyard Homes",
    propertyTypes: ["house", "apartment", "land"],
    bio: "Demo owner profile for premium residential homes, serviced apartments, and land holdings.",
    yearsExperience: 10,
    fallbackUserId: "00000000-0000-4000-8000-000000000202",
  },
  {
    key: "owner-03",
    role: "owner",
    fullName: "Ibrahim Musa",
    email: "seed-owner-03@example.com",
    phone: "+2348020000203",
    city: "Kaduna",
    state: "Kaduna",
    neighborhood: "Barnawa",
    latitude: 10.4782,
    longitude: 7.4248,
    businessName: "Northern Vista Holdings",
    propertyTypes: ["house", "land", "commercial"],
    bio: "Demo owner profile with residential, land, and small-business property examples in Kaduna.",
    yearsExperience: 14,
    fallbackUserId: "00000000-0000-4000-8000-000000000203",
  },
  {
    key: "owner-04",
    role: "owner",
    fullName: "Adaeze Okoro",
    email: "seed-owner-04@example.com",
    phone: "+2348020000204",
    city: "Owerri",
    state: "Imo",
    neighborhood: "New Owerri",
    latitude: 5.4851,
    longitude: 7.0351,
    businessName: "New Owerri Living",
    propertyTypes: ["apartment", "house", "event_center"],
    bio: "Demo owner profile for modern apartments, family houses, and event-ready spaces.",
    yearsExperience: 8,
    fallbackUserId: "00000000-0000-4000-8000-000000000204",
  },
  {
    key: "owner-05",
    role: "owner",
    fullName: "David Balogun",
    email: "seed-owner-05@example.com",
    phone: "+2348020000205",
    city: "Benin City",
    state: "Edo",
    neighborhood: "GRA",
    latitude: 6.335,
    longitude: 5.6037,
    businessName: "GRA Heritage Estates",
    propertyTypes: ["house", "apartment", "commercial"],
    bio: "Demo owner profile with a growing residential and commercial portfolio in Benin City.",
    yearsExperience: 9,
    fallbackUserId: "00000000-0000-4000-8000-000000000205",
  },
];

const listingBlueprints: ListingBlueprint[] = [
  {
    title: "Contemporary two-bedroom apartment",
    propertyType: "apartment",
    listingType: "for_rent",
    price: 4500000,
    priceFrequency: "yearly",
    bedrooms: 2,
    bathrooms: 2,
    squareFeet: 1250,
    hasPool: false,
    hasGarden: false,
    hasGarage: true,
    parkingSpaces: 2,
    furnished: false,
  },
  {
    title: "Serviced three-bedroom family home",
    propertyType: "house",
    listingType: "for_rent",
    price: 7500000,
    priceFrequency: "yearly",
    bedrooms: 3,
    bathrooms: 3,
    squareFeet: 2100,
    hasPool: false,
    hasGarden: true,
    hasGarage: true,
    parkingSpaces: 3,
    furnished: true,
  },
  {
    title: "Four-bedroom detached residence",
    propertyType: "house",
    listingType: "for_sale",
    price: 125000000,
    priceFrequency: "sale",
    bedrooms: 4,
    bathrooms: 4,
    squareFeet: 3600,
    hasPool: true,
    hasGarden: true,
    hasGarage: true,
    parkingSpaces: 4,
    furnished: false,
  },
  {
    title: "Compact one-bedroom city flat",
    propertyType: "apartment",
    listingType: "for_rent",
    price: 2800000,
    priceFrequency: "yearly",
    bedrooms: 1,
    bathrooms: 1,
    squareFeet: 720,
    hasPool: false,
    hasGarden: false,
    hasGarage: false,
    parkingSpaces: 1,
    furnished: true,
  },
  {
    title: "Residential development plot",
    propertyType: "land",
    listingType: "for_sale",
    price: 35000000,
    priceFrequency: "sale",
    bedrooms: null,
    bathrooms: null,
    squareFeet: 5400,
    hasPool: false,
    hasGarden: false,
    hasGarage: false,
    parkingSpaces: 0,
    furnished: false,
  },
  {
    title: "Neighbourhood retail and office unit",
    propertyType: "commercial",
    listingType: "for_lease",
    price: 9500000,
    priceFrequency: "yearly",
    bedrooms: null,
    bathrooms: 2,
    squareFeet: 1800,
    hasPool: false,
    hasGarden: false,
    hasGarage: true,
    parkingSpaces: 6,
    furnished: false,
  },
  {
    title: "Private event and celebration venue",
    propertyType: "event_center",
    listingType: "for_rent",
    price: 350000,
    priceFrequency: "daily",
    bedrooms: null,
    bathrooms: 3,
    squareFeet: 5200,
    hasPool: false,
    hasGarden: true,
    hasGarage: true,
    parkingSpaces: 40,
    furnished: true,
  },
  {
    title: "Modern five-bedroom duplex",
    propertyType: "house",
    listingType: "for_sale",
    price: 185000000,
    priceFrequency: "sale",
    bedrooms: 5,
    bathrooms: 5,
    squareFeet: 4600,
    hasPool: true,
    hasGarden: true,
    hasGarage: true,
    parkingSpaces: 5,
    furnished: false,
  },
  {
    title: "Furnished executive apartment",
    propertyType: "apartment",
    listingType: "for_lease",
    price: 12000000,
    priceFrequency: "yearly",
    bedrooms: 2,
    bathrooms: 2,
    squareFeet: 1450,
    hasPool: true,
    hasGarden: false,
    hasGarage: true,
    parkingSpaces: 2,
    furnished: true,
  },
  {
    title: "Warehouse and light-industrial space",
    propertyType: "commercial",
    listingType: "for_lease",
    price: 18000000,
    priceFrequency: "yearly",
    bedrooms: null,
    bathrooms: 2,
    squareFeet: 9000,
    hasPool: false,
    hasGarden: false,
    hasGarage: true,
    parkingSpaces: 12,
    furnished: false,
  },
];

const localMediaCandidates: LocalMedia[] = [
  {
    mediaType: "image",
    mediaUrl: "/assets/undraw_house-searching_g2b8.svg",
    fileName: "undraw_house-searching_g2b8.svg",
  },
  {
    mediaType: "image",
    mediaUrl: "/assets/undraw_searching-everywhere_tffi.svg",
    fileName: "undraw_searching-everywhere_tffi.svg",
  },
  {
    mediaType: "image",
    mediaUrl: "/assets/undraw_delivery-location_um5t.svg",
    fileName: "undraw_delivery-location_um5t.svg",
  },
  {
    mediaType: "image",
    mediaUrl: "/assets/undraw_document-ready_o5d5.svg",
    fileName: "undraw_document-ready_o5d5.svg",
  },
  {
    mediaType: "image",
    mediaUrl: "/placeholder.jpg",
    fileName: "placeholder.jpg",
  },
];

function localMedia(): LocalMedia[] {
  const available = localMediaCandidates.filter((media) =>
    fs.existsSync(path.join(PUBLIC_ROOT, media.mediaUrl.replace(/^\//, ""))),
  );

  const localVideoPath = path.join(PUBLIC_ROOT, "seed-media", "property-tour.mp4");
  if (fs.existsSync(localVideoPath)) {
    available.push({
      mediaType: "video",
      mediaUrl: "/seed-media/property-tour.mp4",
      fileName: "property-tour.mp4",
    });
  }

  if (available.length === 0) {
    throw new Error("No local property media was found under public/.");
  }

  return available;
}

function shortName(fullName: string): string {
  return fullName.split(" ")[0];
}

function idList(values: string[]): string[] {
  return values.filter(Boolean);
}

async function listExistingAuthUsers(emailSet: Set<string>) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY || !process.env.NEXT_PUBLIC_SUPABASE_URL) {
    return new Map<string, string>();
  }

  const supabaseAdmin = createServiceClient();
  const found = new Map<string, string>();
  let page = 1;

  while (page <= 10) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new Error(`Could not list Supabase Auth users: ${error.message}`);

    for (const user of data.users) {
      const email = user.email?.toLowerCase();
      if (email && emailSet.has(email)) found.set(email, user.id);
    }

    if (data.users.length < 1000) break;
    page += 1;
  }

  return found;
}

async function ensureAuthUser(
  person: PersonSpec,
  existingAuthId: string | undefined,
): Promise<string> {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY || !process.env.NEXT_PUBLIC_SUPABASE_URL) {
    return person.fallbackUserId;
  }

  const supabaseAdmin = createServiceClient();
  if (existingAuthId) {
    const { error } = await supabaseAdmin.auth.admin.updateUserById(existingAuthId, {
      email_confirm: true,
      user_metadata: {
        full_name: person.fullName,
        user_type: person.role,
        seed_tag: SEED_TAG,
      },
      ...(process.env.SEED_RESET_PASSWORD === "true" && process.env.SEED_USER_PASSWORD
        ? { password: process.env.SEED_USER_PASSWORD }
        : {}),
    });
    if (error) throw new Error(`Could not update Auth user ${person.email}: ${error.message}`);
    return existingAuthId;
  }

  if (!process.env.SEED_USER_PASSWORD) {
    console.warn(
      `⚠️  ${person.email} has no Auth user and SEED_USER_PASSWORD is not set; creating DB-only rows.`,
    );
    return person.fallbackUserId;
  }

  const { data, error } = await supabaseAdmin.auth.admin.createUser({
    email: person.email,
    password: process.env.SEED_USER_PASSWORD,
    email_confirm: true,
    user_metadata: {
      full_name: person.fullName,
      user_type: person.role,
      seed_tag: SEED_TAG,
    },
  });

  if (error || !data.user) {
    throw new Error(`Could not create Auth user ${person.email}: ${error?.message ?? "unknown error"}`);
  }

  return data.user.id;
}

async function removePreviousSeedRows() {
  const emails = people.map((person) => person.email);
  const oldUsers = await prisma.users.findMany({
    where: { email: { in: emails } },
    select: { id: true },
  });
  const oldProfileIds = idList(oldUsers.map((user) => user.id));

  if (oldProfileIds.length === 0) return;

  const [oldAgents, oldOwners] = await Promise.all([
    prisma.agents.findMany({ where: { profile_id: { in: oldProfileIds } }, select: { id: true } }),
    prisma.owners.findMany({ where: { profile_id: { in: oldProfileIds } }, select: { id: true } }),
  ]);

  const agentIds = oldAgents.map((agent) => agent.id);
  const ownerIds = oldOwners.map((owner) => owner.id);
  const propertyOr: Array<Record<string, { in: string[] }>> = [];
  if (agentIds.length) propertyOr.push({ agent_id: { in: agentIds } });
  if (ownerIds.length) propertyOr.push({ owner_id: { in: ownerIds } });

  if (propertyOr.length) {
    await prisma.properties.deleteMany({ where: { OR: propertyOr } });
  }
  if (agentIds.length) await prisma.agents.deleteMany({ where: { id: { in: agentIds } } });
  if (ownerIds.length) await prisma.owners.deleteMany({ where: { id: { in: ownerIds } } });
  await prisma.profiles.deleteMany({ where: { id: { in: oldProfileIds } } });
  await prisma.users.deleteMany({ where: { id: { in: oldProfileIds } } });

  console.log(`♻️  Removed previous demo rows for ${oldProfileIds.length} seeded users.`);
}

async function createUserRecords(person: PersonSpec, userId: string): Promise<ResolvedPerson> {
  await prisma.users.upsert({
    where: { id: userId },
    create: {
      id: userId,
      email: person.email,
      full_name: person.fullName,
      phone: person.phone,
      avatar_url: AVATAR_URL,
      role: person.role,
      metadata: { seeded: true, seed_tag: SEED_TAG },
    },
    update: {
      email: person.email,
      full_name: person.fullName,
      phone: person.phone,
      avatar_url: AVATAR_URL,
      role: person.role,
      metadata: { seeded: true, seed_tag: SEED_TAG },
      deleted_at: null,
    },
  });

  await prisma.profiles.upsert({
    where: { id: userId },
    create: {
      id: userId,
      email: person.email,
      full_name: person.fullName,
      avatar_url: AVATAR_URL,
      phone: person.phone,
      bio: person.bio,
      candidate_role: person.role,
      waitlist_persona: person.role === "agent" ? "agent" : "owner",
    },
    update: {
      email: person.email,
      full_name: person.fullName,
      avatar_url: AVATAR_URL,
      phone: person.phone,
      bio: person.bio,
      candidate_role: person.role,
      waitlist_persona: person.role === "agent" ? "agent" : "owner",
    },
  });

  if (person.role === "agent") {
    const record = await prisma.agents.upsert({
      where: { profile_id: userId },
      create: {
        profile_id: userId,
        license_number: `REAL-${person.key.toUpperCase()}`,
        agency_name: person.agencyName,
        specialization: person.specialization ?? [],
        phone: person.phone,
        whatsapp: person.phone,
        verified: true,
        verification_date: new Date(),
        years_experience: person.yearsExperience,
        bio: person.bio,
        photo_url: AVATAR_URL,
        rating: 4.6,
        total_sales: 0,
        total_listings: 0,
      },
      update: {
        agency_name: person.agencyName,
        specialization: person.specialization ?? [],
        phone: person.phone,
        whatsapp: person.phone,
        verified: true,
        verification_date: new Date(),
        years_experience: person.yearsExperience,
        bio: person.bio,
        photo_url: AVATAR_URL,
        rating: 4.6,
        total_sales: 0,
        total_listings: 0,
      },
    });
    return { ...person, userId, roleRecordId: record.id };
  }

  const record = await prisma.owners.upsert({
    where: { profile_id: userId },
    create: {
      profile_id: userId,
      business_name: person.businessName,
      property_types: person.propertyTypes ?? [],
      phone: person.phone,
      whatsapp: person.phone,
      verified: true,
      verification_date: new Date(),
      years_experience: person.yearsExperience,
      bio: person.bio,
      photo_url: AVATAR_URL,
      rating: 4.5,
      total_properties: 0,
    },
    update: {
      business_name: person.businessName,
      property_types: person.propertyTypes ?? [],
      phone: person.phone,
      whatsapp: person.phone,
      verified: true,
      verification_date: new Date(),
      years_experience: person.yearsExperience,
      bio: person.bio,
      photo_url: AVATAR_URL,
      rating: 4.5,
      total_properties: 0,
    },
  });
  return { ...person, userId, roleRecordId: record.id };
}

function buildListing(person: ResolvedPerson, index: number) {
  const blueprint = listingBlueprints[index];
  const locationOffset = index * 0.0011;

  return {
    title: `${blueprint.title} in ${person.neighborhood}`,
    description: `${blueprint.title} in ${person.neighborhood}, ${person.city}, ${person.state}. This is a locally seeded RealEST demo listing for testing search, detail, owner, agent, media, and dashboard experiences.`,
    price: blueprint.price,
    property_type: blueprint.propertyType,
    listing_type: blueprint.listingType,
    address: `${index + 1} ${person.neighborhood} Demo Avenue, ${person.city}`,
    city: person.city,
    state: person.state,
    postal_code: "100001",
    country: "NG",
    latitude: person.latitude + locationOffset,
    longitude: person.longitude + locationOffset,
    bedrooms: blueprint.bedrooms,
    bathrooms: blueprint.bathrooms,
    square_feet: blueprint.squareFeet,
    year_built: 2012 + (index % 12),
    status: "live",
    verification_status: "verified",
    agent_id: person.role === "agent" ? person.roleRecordId : null,
    owner_id: person.role === "owner" ? person.roleRecordId : null,
    listing_source: person.role,
    price_frequency: blueprint.priceFrequency,
    blueprint,
  };
}

function mediaForListing(media: LocalMedia[]): LocalMedia[] {
  const images = media.filter((item) => item.mediaType === "image");
  const videos = media.filter((item) => item.mediaType === "video");
  return [...images.slice(0, 2), ...videos.slice(0, 1), ...images.slice(2, 3)].slice(0, 3);
}

async function createListings(person: ResolvedPerson, media: LocalMedia[]) {
  for (let index = 0; index < LISTINGS_PER_USER; index += 1) {
    const listing = buildListing(person, index);
    const property = await prisma.properties.create({
      data: {
        owner_id: listing.owner_id,
        agent_id: listing.agent_id,
        title: listing.title,
        description: listing.description,
        price: listing.price,
        property_type: listing.property_type,
        listing_type: listing.listing_type,
        address: listing.address,
        city: listing.city,
        state: listing.state,
        postal_code: listing.postal_code,
        country: listing.country,
        latitude: listing.latitude,
        longitude: listing.longitude,
        bedrooms: listing.bedrooms,
        bathrooms: listing.bathrooms,
        square_feet: listing.square_feet,
        year_built: listing.year_built,
        status: listing.status,
        verification_status: listing.verification_status,
        listing_source: listing.listing_source,
        price_frequency: listing.price_frequency,
      },
    });

    await prisma.property_details.create({
      data: {
        property_id: property.id,
        parking_spaces: listing.blueprint.parkingSpaces,
        has_pool: listing.blueprint.hasPool,
        has_garage: listing.blueprint.hasGarage,
        has_garden: listing.blueprint.hasGarden,
        cooling_type: "Split-unit air conditioning",
        flooring_type: "Polished tile",
        roof_type: "Long-span aluminium",
        amenities: {
          power: "estate-grid-and-generator",
          water: "borehole",
          security: true,
          furnished: listing.blueprint.furnished,
          internet: true,
        },
        features: {
          gated_community: indexIsGated(index),
          serviced: listing.blueprint.furnished,
          seed_tag: SEED_TAG,
        },
        metadata: {
          seeded: true,
          seed_tag: SEED_TAG,
          owner_or_agent: person.key,
        },
      },
    });

    const mediaRows = mediaForListing(media).map((item, mediaIndex) => ({
      property_id: property.id,
      media_type: item.mediaType,
      media_url: item.mediaUrl,
      file_name: item.fileName,
      display_order: mediaIndex,
      is_featured: mediaIndex === 0,
    }));

    await prisma.property_media.createMany({ data: mediaRows });
    console.log(`  ✅ ${person.role.padEnd(5)} ${person.fullName.padEnd(18)} listing ${index + 1}/10: ${listing.title}`);
  }

  if (person.role === "agent") {
    await prisma.agents.update({ where: { id: person.roleRecordId }, data: { total_listings: LISTINGS_PER_USER } });
  } else {
    await prisma.owners.update({ where: { id: person.roleRecordId }, data: { total_properties: LISTINGS_PER_USER } });
  }
}

function indexIsGated(index: number): boolean {
  return index % 2 === 0 || index === 7;
}

async function dryRun(media: LocalMedia[]) {
  console.log("🧪 Dry run only — no database changes will be made.");
  console.log(`   People: ${people.filter((person) => person.role === "agent").length} agents + ${people.filter((person) => person.role === "owner").length} owners`);
  console.log(`   Listings: ${people.length * LISTINGS_PER_USER}`);
  const selectedMedia = mediaForListing(media);
  console.log(`   Media per listing: ${selectedMedia.length} local file(s)`);
  console.log(`   Media: ${selectedMedia.map((item) => item.mediaUrl).join(", ")}`);
  for (const person of people) {
    console.log(`   - ${person.role}: ${person.fullName} <${person.email}> → ${LISTINGS_PER_USER} listings`);
  }
}

async function main() {
  const media = localMedia();
  if (DRY_RUN) {
    await dryRun(media);
    return;
  }

  const emailSet = new Set(people.map((person) => person.email.toLowerCase()));
  const authIds = await listExistingAuthUsers(emailSet);

  if (!process.env.SUPABASE_SERVICE_ROLE_KEY || !process.env.NEXT_PUBLIC_SUPABASE_URL) {
    console.warn("⚠️  Supabase Auth admin credentials are unavailable; seeding DB-only demo users.");
  } else if (!process.env.SEED_USER_PASSWORD) {
    console.warn("⚠️  SEED_USER_PASSWORD is not set; existing Auth users will be reused, missing users will be DB-only.");
  }

  await removePreviousSeedRows();

  console.log("🌱 Seeding RealEST marketplace demo data...");
  console.log(`   Local media records: ${mediaForListing(media).length} per listing`);
  console.log(`   Total listings: ${people.length * LISTINGS_PER_USER}\n`);

  const resolvedPeople: ResolvedPerson[] = [];
  for (const person of people) {
    const userId = await ensureAuthUser(person, authIds.get(person.email.toLowerCase()));
    resolvedPeople.push(await createUserRecords(person, userId));
  }

  for (const person of resolvedPeople) {
    await createListings(person, media);
  }

  console.log("\n🎉 Marketplace demo seed complete.");
  console.log(`   Agents: ${resolvedPeople.filter((person) => person.role === "agent").length}`);
  console.log(`   Owners: ${resolvedPeople.filter((person) => person.role === "owner").length}`);
  console.log(`   Listings: ${resolvedPeople.length * LISTINGS_PER_USER}`);
  console.log(`   Seed tag: ${SEED_TAG}`);
}

main()
  .catch((error) => {
    console.error("❌ Marketplace seed failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
