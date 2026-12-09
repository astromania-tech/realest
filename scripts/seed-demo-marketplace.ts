/**
 * Add deterministic, development-only marketplace accounts and listings.
 *
 * Run explicitly with:
 *   DEMO_SEED_TARGET=development npm run db:seed:demo
 *   DEMO_SEED_TARGET=development npm run db:seed:demo -- --dry-run
 *
 * This script is pinned to the RealEST development Supabase project and never
 * deletes rows. Synthetic listings are live/verified for development visibility;
 * metadata explicitly records that they were not physically inspected.
 */
import { createClient } from "@supabase/supabase-js";
import { loadCliEnv } from "./lib/load-cli-env.ts";

loadCliEnv();

const DEMO_PASSWORD = "password";
const EXPECTED_SUPABASE_HOST = "bpzxlooxiqqclwppurfc.supabase.co";
const EXPECTED_DATABASE_HOST = "aws-1-eu-west-1.pooler.supabase.com";
const DRY_RUN = process.argv.includes("--dry-run");
const PUBLISH_ONLY = process.argv.includes("--publish-only");
const DEMO_DESCRIPTION_PREFIX = "DEMO DATA — synthetic development fixture";
const IMAGE_BASE = "/demo-property-media";

type Person = {
  name: string;
  email: string;
  phone: string;
  city: string;
  state: string;
  area: string;
  lat: number;
  lng: number;
  years: number;
  bio: string;
  business: string;
  specialties: string[];
};

const owners: Person[] = [
  { name: "Amara Okafor", email: "demo.owner01@example.com", phone: "+234 800 000 1001", city: "Lekki", state: "Lagos", area: "Lekki Phase 1", lat: 6.4698, lng: 3.5852, years: 9, business: "Amara Homes & Assets", specialties: ["Houses", "Apartments", "Short lets"], bio: "Lagos-based property owner focused on well-maintained family homes and serviced apartments. I value clear documentation, responsive communication and straightforward viewings." },
  { name: "Tunde Adebayo", email: "demo.owner02@example.com", phone: "+234 800 000 1002", city: "Ikeja", state: "Lagos", area: "Alausa", lat: 6.6018, lng: 3.3515, years: 12, business: "Adebayo Property Portfolio", specialties: ["Apartments", "Terraces", "Commercial"], bio: "I manage a small portfolio of residential and mixed-use properties around Ikeja and the Lagos mainland, with an emphasis on dependable upkeep." },
  { name: "Chinwe Nwosu", email: "demo.owner03@example.com", phone: "+234 800 000 1003", city: "Victoria Island", state: "Lagos", area: "Victoria Island", lat: 6.4281, lng: 3.4219, years: 7, business: "Harbour View Property Co.", specialties: ["Apartments", "Serviced homes", "Offices"], bio: "Property owner with a mix of city apartments and serviced accommodation. I provide practical details up front so prospective tenants can make informed decisions." },
  { name: "Ibrahim Musa", email: "demo.owner04@example.com", phone: "+234 800 000 1004", city: "Abuja", state: "Federal Capital Territory", area: "Gwarinpa", lat: 9.0765, lng: 7.3986, years: 11, business: "Musa Living Properties", specialties: ["Detached homes", "Terraces", "Land"], bio: "Abuja property owner with experience in residential lettings and family homes. I work with local professionals to keep properties ready for inspection." },
  { name: "Ngozi Eze", email: "demo.owner05@example.com", phone: "+234 800 000 1005", city: "Port Harcourt", state: "Rivers", area: "GRA Phase 2", lat: 4.8156, lng: 7.0498, years: 8, business: "Riverside Keys", specialties: ["Bungalows", "Family homes", "Apartments"], bio: "I oversee a carefully maintained residential portfolio in Port Harcourt, including homes suited to families and professionals relocating for work." },
  { name: "Oluwaseun Balogun", email: "demo.owner06@example.com", phone: "+234 800 000 1006", city: "Ibadan", state: "Oyo", area: "Jericho", lat: 7.3775, lng: 3.9470, years: 14, business: "Balogun Residential Holdings", specialties: ["Family homes", "Duplexes", "Land"], bio: "Ibadan-based owner with long-term experience managing family housing and residential land. I prioritise accurate descriptions and a smooth handover." },
  { name: "Adaeze Okeke", email: "demo.owner07@example.com", phone: "+234 800 000 1007", city: "Enugu", state: "Enugu", area: "Independence Layout", lat: 6.4584, lng: 7.5464, years: 6, business: "Coal City Homes", specialties: ["Apartments", "Duplexes", "Short lets"], bio: "I manage a small collection of homes in Enugu for residents, returning families and visitors seeking a comfortable, well-presented place to stay." },
  { name: "Osagie Igbinedion", email: "demo.owner08@example.com", phone: "+234 800 000 1008", city: "Benin City", state: "Edo", area: "GRA", lat: 6.3350, lng: 5.6037, years: 10, business: "Edo Heritage Properties", specialties: ["Detached homes", "Apartments", "Commercial"], bio: "Benin City property owner with experience in residential and small commercial premises. I focus on clear ownership records and consistent maintenance." },
  { name: "Kemi Ojo", email: "demo.owner09@example.com", phone: "+234 800 000 1009", city: "Abeokuta", state: "Ogun", area: "Ibara", lat: 7.1475, lng: 3.3619, years: 5, business: "Ojo Homes", specialties: ["Townhouses", "Family homes", "Land"], bio: "I offer a modest portfolio of residential properties in Abeokuta, with straightforward viewing arrangements and responsive local support." },
  { name: "Emeka Ekwueme", email: "demo.owner10@example.com", phone: "+234 800 000 1010", city: "Abuja", state: "Federal Capital Territory", area: "Wuse 2", lat: 9.0579, lng: 7.4951, years: 13, business: "Capital District Estates", specialties: ["Apartments", "Serviced residences", "Offices"], bio: "Abuja owner and asset manager specialising in centrally located apartments and practical accommodation for professionals and visiting teams." },
];

const agents: Person[] = [
  { name: "Bola Adeyemi", email: "demo.agent01@example.com", phone: "+234 800 000 2001", city: "Lekki", state: "Lagos", area: "Chevron Drive", lat: 6.4698, lng: 3.5852, years: 8, business: "Northstar Realty Lagos", specialties: ["Residential sales", "Luxury homes", "Relocation"], bio: "Licensed-style demo profile representing a Lagos residential adviser. I help buyers compare neighbourhoods, arrange viewings and understand the next steps in a transaction." },
  { name: "Chidi Ezeani", email: "demo.agent02@example.com", phone: "+234 800 000 2002", city: "Ikeja", state: "Lagos", area: "Opebi", lat: 6.6018, lng: 3.3515, years: 6, business: "Mainland Property Partners", specialties: ["Apartments", "Residential lettings", "Investment"], bio: "Mainland Lagos agent focused on apartments and family rentals. I aim to give clients realistic area guidance and timely updates throughout a search." },
  { name: "Fatima Bello", email: "demo.agent03@example.com", phone: "+234 800 000 2003", city: "Abuja", state: "Federal Capital Territory", area: "Jabi", lat: 9.0765, lng: 7.3986, years: 9, business: "Savannah Gate Realty", specialties: ["New homes", "Terraces", "Residential sales"], bio: "Abuja property adviser with experience across established and developing districts. I support clients with property comparisons, inspections and offer coordination." },
  { name: "Tari Ebiye", email: "demo.agent04@example.com", phone: "+234 800 000 2004", city: "Port Harcourt", state: "Rivers", area: "Peter Odili Road", lat: 4.8156, lng: 7.0498, years: 7, business: "Creekside Realty", specialties: ["Family homes", "Executive rentals", "Property sourcing"], bio: "Port Harcourt agent serving professionals and families. My work centres on clear property information, practical viewing schedules and attentive follow-up." },
  { name: "Yetunde Fashola", email: "demo.agent05@example.com", phone: "+234 800 000 2005", city: "Ibadan", state: "Oyo", area: "Bodija", lat: 7.3775, lng: 3.9470, years: 5, business: "Oluyole Realty Network", specialties: ["Residential sales", "Rentals", "Land"], bio: "Ibadan-based agent helping residents and returning families find suitable homes. I know the local districts and keep each search organised and transparent." },
  { name: "Nkem Udeh", email: "demo.agent06@example.com", phone: "+234 800 000 2006", city: "Enugu", state: "Enugu", area: "New Haven", lat: 6.4584, lng: 7.5464, years: 10, business: "Eastern Reach Properties", specialties: ["Apartments", "Family homes", "Short lets"], bio: "Property consultant in Enugu with a broad residential focus. I help clients shortlist homes based on location, commute, layout and budget." },
  { name: "Osahon Aigbe", email: "demo.agent07@example.com", phone: "+234 800 000 2007", city: "Benin City", state: "Edo", area: "Ugbowo", lat: 6.3350, lng: 5.6037, years: 6, business: "Edo Key Realty", specialties: ["Residential lettings", "Family homes", "Commercial"], bio: "Benin City agent supporting local residents, university staff and relocating professionals. I value accurate listings and respectful client communication." },
  { name: "Damilola Akinyemi", email: "demo.agent08@example.com", phone: "+234 800 000 2008", city: "Abeokuta", state: "Ogun", area: "Laderin", lat: 7.1475, lng: 3.3619, years: 4, business: "Gateway Homes Advisory", specialties: ["Townhouses", "Residential sales", "Land"], bio: "Abeokuta property adviser focused on practical homes and emerging neighbourhoods. I guide clients through research and viewing without pressure." },
  { name: "Zainab Sani", email: "demo.agent09@example.com", phone: "+234 800 000 2009", city: "Abuja", state: "Federal Capital Territory", area: "Gwarinpa", lat: 9.0765, lng: 7.3986, years: 11, business: "Cedar & Stone Realty", specialties: ["Executive homes", "Residential lettings", "Relocation"], bio: "Abuja agent with a focus on executive rentals and family homes. I coordinate viewings carefully and help clients assess access, amenities and fit." },
  { name: "Ifeoma Nnamdi", email: "demo.agent10@example.com", phone: "+234 800 000 2010", city: "Victoria Island", state: "Lagos", area: "Oniru", lat: 6.4281, lng: 3.4219, years: 7, business: "Atlantic Shore Realty", specialties: ["Serviced apartments", "Short lets", "Investment"], bio: "Lagos Island adviser working across serviced apartments and residential investment. I help clients understand location, facilities and the practical details of each option." },
];

const templates = [
  { title: "Four-bedroom detached duplex with staff quarters", type: "house", listing: "for_sale", price: 285_000_000, frequency: "sale", beds: 4, baths: 5, area: 3100, image: "lagos-modern-duplex.jpg", street: "Palm Crest Avenue", amenities: ["Gated estate", "En-suite bedrooms", "Water storage", "Fitted kitchen"] },
  { title: "Three-bedroom terrace in a gated community", type: "townhouse", listing: "for_rent", price: 7_200_000, frequency: "annual", beds: 3, baths: 3, area: 2050, image: "port-harcourt-bungalow.jpg", street: "Garden Court Road", amenities: ["24-hour security", "Parking", "Children's play area", "Water storage"] },
  { title: "Two-bedroom furnished city apartment", type: "apartment", listing: "short_let", price: 145_000, frequency: "nightly", beds: 2, baths: 2, area: 1280, image: "lagos-apartment-interior.jpg", street: "Marina View Close", amenities: ["Furnished", "Backup power", "Lift access", "24-hour security"] },
  { title: "Three-bedroom family home with private garden", type: "house", listing: "for_sale", price: 198_000_000, frequency: "sale", beds: 3, baths: 4, area: 2450, image: "port-harcourt-bungalow.jpg", street: "Iroko Grove", amenities: ["Private garden", "Parking", "Fitted wardrobes", "Water storage"] },
  { title: "One-bedroom serviced apartment", type: "apartment", listing: "for_rent", price: 4_800_000, frequency: "annual", beds: 1, baths: 1, area: 790, image: "lagos-apartment-interior.jpg", street: "Palm Court Drive", amenities: ["Furnished", "Gym access", "Backup power", "Waterfront access"] },
  { title: "Five-bedroom family duplex with two living rooms", type: "house", listing: "for_sale", price: 365_000_000, frequency: "sale", beds: 5, baths: 6, area: 3900, image: "lagos-modern-duplex.jpg", street: "Oak Residence Way", amenities: ["Boys' quarters", "Garage", "Garden", "Gated estate"] },
  { title: "Modern two-bedroom apartment near local amenities", type: "apartment", listing: "for_rent", price: 5_600_000, frequency: "annual", beds: 2, baths: 2, area: 1160, image: "lagos-apartment-interior.jpg", street: "Cedar Lane", amenities: ["Fitted kitchen", "Parking", "Secure access", "Water storage"] },
  { title: "Four-bedroom bungalow on a quiet residential street", type: "house", listing: "for_sale", price: 172_000_000, frequency: "sale", beds: 4, baths: 4, area: 2800, image: "port-harcourt-bungalow.jpg", street: "Unity Crescent", amenities: ["Veranda", "Garden", "Parking", "Water storage"] },
];

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing ${name}; load the development .env first.`);
  return value;
}

function assertDevelopmentTarget(): { supabaseUrl: string; databaseUrl: string } {
  if (process.env.DEMO_SEED_TARGET !== "development") {
    throw new Error("Refusing to seed without DEMO_SEED_TARGET=development.");
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("Refusing to seed when NODE_ENV=production.");
  }

  const supabaseUrl = requiredEnv("NEXT_PUBLIC_SUPABASE_URL");
  const databaseUrl = requiredEnv("DATABASE_URL");
  const supabaseHost = new URL(supabaseUrl).hostname.toLowerCase();
  const databaseHost = new URL(databaseUrl).hostname.toLowerCase();
  if (supabaseHost !== EXPECTED_SUPABASE_HOST || databaseHost !== EXPECTED_DATABASE_HOST) {
    throw new Error(
      `Refusing unexpected target (Supabase host: ${supabaseHost}; database host: ${databaseHost}). ` +
        "This seed is pinned to the configured RealEST development project.",
    );
  }
  return { supabaseUrl: supabaseUrl.replace(/\/$/, ""), databaseUrl };
}

async function listAllAuthUsers(admin: ReturnType<typeof createClient<any>>) {
  const users = [];
  for (let page = 1; ; page += 1) {
    const result = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (result.error) throw new Error(`Could not inspect Auth users: ${result.error.message}`);
    users.push(...result.data.users);
    if (result.data.users.length < 1000) return users;
  }
}

async function main() {
  const { supabaseUrl } = assertDevelopmentTarget();
  const serviceKey = requiredEnv("SUPABASE_SERVICE_ROLE_KEY");
  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const people = [...owners, ...agents];
  const authUsers = await listAllAuthUsers(admin);
  const authByEmail = new Map(
    authUsers.map((user) => [(user.email || "").toLowerCase(), user]),
  );
  const conflicts = people.filter((person) => {
    const existing = authByEmail.get(person.email.toLowerCase());
    return existing && existing.user_metadata?.realest_demo_seed !== true;
  });
  if (conflicts.length) {
    throw new Error(
      `Refusing to modify existing non-demo Auth account(s): ${conflicts.map((p) => p.email).join(", ")}`,
    );
  }

  const { prisma } = await import("../lib/prisma.ts");
  if (PUBLISH_ONLY) {
    const demoWhere = {
      description: { startsWith: DEMO_DESCRIPTION_PREFIX },
      OR: [
        { title: { contains: "— Demo Owner " } },
        { title: { contains: "— Demo Agent " } },
      ],
    };
    const demoListings = await prisma.properties.findMany({
      where: demoWhere,
      select: { id: true },
    });
    if (demoListings.length !== 80) {
      throw new Error(`Expected 80 tagged demo listings, found ${demoListings.length}; refusing partial publish.`);
    }
    const ids = demoListings.map((listing) => listing.id);
    const updated = await prisma.properties.updateMany({
      where: { id: { in: ids } },
      data: { status: "live", verification_status: "verified" },
    });
    await prisma.property_details.updateMany({
      where: { property_id: { in: ids } },
      data: {
        metadata: {
          seed_tag: "realest-demo-seed",
          synthetic: true,
          physically_verified: false,
          seeded_for: "development",
          verification_visibility_override: "development-demo-only",
        },
      },
    });
    console.log(`Updated ${updated.count} demo listings to live + verified for development visibility.`);
    console.log("No unrelated listings were changed or deleted; physical inspection remains marked false in metadata.");
    await prisma.$disconnect();
    return;
  }

  const existingSeedUsers = await prisma.users.count({
    where: { email: { in: people.map((person) => person.email) } },
  });
  console.log(`Target: ${new URL(supabaseUrl).hostname}`);
  console.log(`Mode: ${DRY_RUN ? "dry run (no writes)" : "seed"}`);
  console.log(`Demo accounts: ${people.length} (${owners.length} owners, ${agents.length} agents)`);
  console.log(`Existing matching public.users rows: ${existingSeedUsers}`);
  console.log(`Listings planned: ${people.length * 4}`);
  if (DRY_RUN) {
    await prisma.$disconnect();
    return;
  }

  let createdAuth = 0;
  let updatedAuth = 0;
  const profileIds = new Map<string, string>();
  for (const person of people) {
    const role = owners.includes(person) ? "owner" : "agent";
    const existing = authByEmail.get(person.email.toLowerCase());
    let userId: string;
    if (existing) {
      const updated = await admin.auth.admin.updateUserById(existing.id, {
        password: DEMO_PASSWORD,
        email_confirm: true,
        user_metadata: {
          ...(existing.user_metadata || {}),
          full_name: person.name,
          user_type: role,
          realest_demo_seed: true,
        },
      });
      if (updated.error) throw new Error(`Could not update ${person.email}: ${updated.error.message}`);
      userId = existing.id;
      updatedAuth += 1;
    } else {
      const created = await admin.auth.admin.createUser({
        email: person.email,
        password: DEMO_PASSWORD,
        email_confirm: true,
        user_metadata: {
          full_name: person.name,
          user_type: role,
          realest_demo_seed: true,
        },
      });
      if (created.error) throw new Error(`Could not create ${person.email}: ${created.error.message}`);
      if (!created.data.user?.id) throw new Error(`Auth returned no user id for ${person.email}`);
      userId = created.data.user.id;
      createdAuth += 1;
    }
    profileIds.set(person.email, userId);

    await prisma.users.upsert({
      where: { id: userId },
      create: {
        id: userId,
        email: person.email,
        phone: person.phone,
        full_name: person.name,
        avatar_url: "/placeholder-user.jpg",
        role,
        is_active: true,
        metadata: { realest_demo_seed: true },
      },
      update: {
        email: person.email,
        phone: person.phone,
        full_name: person.name,
        avatar_url: "/placeholder-user.jpg",
        role,
        is_active: true,
        deleted_at: null,
        metadata: { realest_demo_seed: true },
      },
    });
    await prisma.profiles.upsert({
      where: { id: userId },
      create: {
        id: userId,
        email: person.email,
        full_name: person.name,
        phone: person.phone,
        bio: person.bio,
        avatar_url: "/placeholder-user.jpg",
      },
      update: {
        email: person.email,
        full_name: person.name,
        phone: person.phone,
        bio: person.bio,
        avatar_url: "/placeholder-user.jpg",
      },
    });

    if (role === "owner") {
      await prisma.owners.upsert({
        where: { profile_id: userId },
        create: {
          profile_id: userId,
          business_name: person.business,
          property_types: person.specialties,
          phone: person.phone,
          whatsapp: person.phone,
          verified: false,
          years_experience: person.years,
          bio: person.bio,
          photo_url: "/placeholder-user.jpg",
          total_properties: 4,
        },
        update: {
          business_name: person.business,
          property_types: person.specialties,
          phone: person.phone,
          whatsapp: person.phone,
          verified: false,
          verification_date: null,
          years_experience: person.years,
          bio: person.bio,
          photo_url: "/placeholder-user.jpg",
          total_properties: 4,
        },
      });
    } else {
      const agentNumber = Number(person.email.match(/agent(\d+)/)?.[1] || "0");
      await prisma.agents.upsert({
        where: { profile_id: userId },
        create: {
          profile_id: userId,
          license_number: `DEMO-RE-${String(agentNumber).padStart(3, "0")}`,
          agency_name: person.business,
          specialization: person.specialties,
          phone: person.phone,
          whatsapp: person.phone,
          verified: false,
          years_experience: person.years,
          bio: person.bio,
          photo_url: "/placeholder-user.jpg",
          total_listings: 4,
        },
        update: {
          agency_name: person.business,
          specialization: person.specialties,
          phone: person.phone,
          whatsapp: person.phone,
          verified: false,
          verification_date: null,
          years_experience: person.years,
          bio: person.bio,
          photo_url: "/placeholder-user.jpg",
          total_listings: 4,
        },
      });
    }
  }

  let createdListings = 0;
  let updatedListings = 0;
  for (let personIndex = 0; personIndex < people.length; personIndex += 1) {
    const person = people[personIndex];
    const isOwner = personIndex < owners.length;
    const profileId = profileIds.get(person.email);
    if (!profileId) throw new Error(`Missing profile id for ${person.email}`);
    const owner = isOwner ? await prisma.owners.findUnique({ where: { profile_id: profileId } }) : null;
    const agent = isOwner ? null : await prisma.agents.findUnique({ where: { profile_id: profileId } });
    if (isOwner && !owner) throw new Error(`Owner record missing for ${person.email}`);
    if (!isOwner && !agent) throw new Error(`Agent record missing for ${person.email}`);

    const selectedTemplates = Array.from({ length: 4 }, (_, offset) =>
      templates[(personIndex + offset * 2) % templates.length],
    );
    for (let listingIndex = 0; listingIndex < selectedTemplates.length; listingIndex += 1) {
      const template = selectedTemplates[listingIndex];
      const suffix = String(listingIndex + 1).padStart(2, "0");
      const title = `${template.title} — Demo ${isOwner ? "Owner" : "Agent"} ${String(personIndex % 10 + 1).padStart(2, "0")}-${suffix}`;
      const cityFactor = person.state === "Lagos" ? 1.25 : person.state === "Federal Capital Territory" ? 1.12 : person.state === "Rivers" ? 1 : 0.76;
      const price = Math.round((template.price * cityFactor) / 100_000) * 100_000;
      const details = {
        parking_spaces: template.beds >= 4 ? 2 : 1,
        has_pool: template.listing === "short_let" && personIndex % 2 === 0,
        has_garage: template.beds >= 4,
        has_garden: template.type === "house" && listingIndex % 2 === 0,
        cooling_type: "Split-unit air conditioning",
        flooring_type: "Porcelain tile",
        amenities: template.amenities,
        features: ["Water storage", "Treated access road", "Secure entry"],
        metadata: {
          seed_tag: "realest-demo-seed",
          synthetic: true,
          physically_verified: false,
          seeded_for: "development",
          verification_visibility_override: "development-demo-only",
        },
      };
      const propertyData = {
        owner_id: owner?.id ?? null,
        agent_id: agent?.id ?? null,
        title,
        description:
          `DEMO DATA — synthetic development fixture, not a real property and not physically inspected. ` +
          `${template.title} in ${person.area}, ${person.city}. The home is presented with ${template.beds} ` +
          `bedrooms, ${template.baths} bathrooms and approximately ${template.area.toLocaleString("en-NG")} sq ft. ` +
          `Nearby conveniences, access and exact availability are illustrative only; confirm all details during product testing.`,
        price,
        property_type: template.type,
        listing_type: template.listing,
        address: `Plot ${20 + personIndex * 4 + listingIndex}, ${template.street}, ${person.area}`,
        city: person.city,
        state: person.state,
        postal_code: "100001",
        country: "NG",
        latitude: person.lat + (listingIndex * 0.0021),
        longitude: person.lng + (listingIndex * 0.0017),
        bedrooms: template.beds,
        bathrooms: template.baths,
        square_feet: template.area,
        year_built: 2016 + ((personIndex + listingIndex) % 9),
        status: "live",
        verification_status: "verified",
        listing_source: isOwner ? "owner" : "agent",
        price_frequency: template.frequency,
      };

      const ownerWhere = owner ? { owner_id: owner.id } : { owner_id: null };
      const agentWhere = agent ? { agent_id: agent.id } : { agent_id: null };
      const existing = await prisma.properties.findFirst({
        where: { ...ownerWhere, ...agentWhere, title },
        select: { id: true },
      });
      const property = existing
        ? await prisma.properties.update({ where: { id: existing.id }, data: propertyData })
        : await prisma.properties.create({ data: propertyData });
      if (existing) updatedListings += 1;
      else createdListings += 1;

      const existingDetails = await prisma.property_details.findFirst({
        where: { property_id: property.id },
        select: { id: true },
      });
      if (existingDetails) {
        await prisma.property_details.update({ where: { id: existingDetails.id }, data: details });
      } else {
        await prisma.property_details.create({ data: { property_id: property.id, ...details } });
      }

      const fileName = `demo-${isOwner ? "owner" : "agent"}-${String(personIndex % 10 + 1).padStart(2, "0")}-${suffix}.jpg`;
      const mediaUrl = `${IMAGE_BASE}/${template.image}`;
      const existingMedia = await prisma.property_media.findFirst({
        where: { property_id: property.id, file_name: fileName },
        select: { id: true },
      });
      if (existingMedia) {
        await prisma.property_media.update({
          where: { id: existingMedia.id },
          data: { media_type: "image", media_url: mediaUrl, display_order: 0, is_featured: true },
        });
      } else {
        await prisma.property_media.create({
          data: {
            property_id: property.id,
            media_type: "image",
            media_url: mediaUrl,
            file_name: fileName,
            display_order: 0,
            is_featured: true,
          },
        });
      }
    }
  }

  const seededUsers = await prisma.users.count({
    where: { email: { in: people.map((person) => person.email) }, metadata: { path: ["realest_demo_seed"], equals: true } },
  });
  const seededProperties = await prisma.properties.count({
    where: { description: { startsWith: DEMO_DESCRIPTION_PREFIX } },
  });
  const listingMedia = await prisma.property_media.count({
    where: { file_name: { startsWith: "demo-" } },
  });
  console.log(`Auth users created: ${createdAuth}; demo Auth users refreshed: ${updatedAuth}`);
  console.log(`Demo users verified: ${seededUsers}/${people.length}`);
  console.log(`Listings created: ${createdListings}; listings updated: ${updatedListings}`);
  console.log(`Tagged listings in database: ${seededProperties}; demo media rows: ${listingMedia}`);
  console.log("Demo listings are live + verified for dev visibility; metadata marks them synthetic and not physically inspected.");
  await prisma.$disconnect();
}

main().catch(async (error: unknown) => {
  console.error(`Demo marketplace seed failed: ${error instanceof Error ? error.message : String(error)}`);
  try {
    const { prisma } = await import("../lib/prisma.ts");
    await prisma.$disconnect();
  } catch {
    // The Prisma client may not have been constructed if target validation failed.
  }
  process.exitCode = 1;
});
