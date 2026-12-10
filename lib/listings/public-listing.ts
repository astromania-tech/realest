export const publicListingWhere = {
  status: "live",
  verification_status: "verified",
} as const;

export function publicListingPath(id: string, listingSource: string | null | undefined): string {
  return listingSource === "agent" ? `/listing/${id}` : `/property/${id}`;
}

export function isPublicListing(row: {
  status?: string | null;
  verification_status?: string | null;
}): boolean {
  return row.status === "live" && row.verification_status === "verified";
}

export function publicPersonCard(person: {
  id: string;
  full_name: string | null;
  avatar_url?: string | null;
} | null): { id: string; full_name: string | null; avatar_url: string | null } | null {
  if (!person) return null;
  return {
    id: person.id,
    full_name: person.full_name,
    avatar_url: person.avatar_url ?? null,
  };
}

type ProfileShape = { phone?: unknown; email?: unknown; [key: string]: unknown };

function stripProfile<T extends { profiles?: ProfileShape | null }>(party: T | null | undefined): T | null | undefined {
  if (!party?.profiles) return party;
  const { phone: _phone, email: _email, ...rest } = party.profiles;
  return { ...party, profiles: rest };
}

function stripListingWizardSnapshot(propertyDetails: unknown): unknown {
  if (!Array.isArray(propertyDetails)) return propertyDetails;
  return propertyDetails.map((value) => {
    if (value === null || typeof value !== "object" || Array.isArray(value)) return value;
    const detail = value as Record<string, unknown>;
    const metadata = detail.metadata;
    if (metadata === null || typeof metadata !== "object" || Array.isArray(metadata)) return value;
    const { listing_wizard: _listingWizard, ...publicMetadata } = metadata as Record<string, unknown>;
    return { ...detail, metadata: publicMetadata };
  });
}

export function propertyForViewer<T extends {
  property_documents?: unknown;
  inquiries?: unknown;
  property_details?: unknown;
  owners?: { profiles?: ProfileShape | null } | null;
  agents?: { profiles?: ProfileShape | null } | null;
  status?: string | null;
}>(property: T, viewer: "public" | "agent" | "private"): T {
  if (viewer === "private") return property;
  const next = { ...property };
  // Assigned agents need the snapshot to resume an authorized draft. Hide it for
  // public and non-draft agent views, where it may contain unreviewed private data.
  if (viewer === "public" || property.status !== "draft") {
    next.property_details = stripListingWizardSnapshot(property.property_details);
  }
  delete next.inquiries;
  if (viewer === "public") delete next.property_documents;
  next.owners = stripProfile(property.owners) ?? null;
  if ("agents" in property) {
    next.agents = stripProfile(property.agents) ?? null;
  }
  return next;
}
