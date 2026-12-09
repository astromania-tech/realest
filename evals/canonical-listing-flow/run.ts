import { readFileSync } from "node:fs";
import { canManageListing } from "../../lib/listings/property-access";
import { propertyDraftUpdateSchema, propertyListingUpdateSchema } from "../../lib/validations/property";

const read = (path: string) => readFileSync(path, "utf8");
const spec = JSON.parse(read("evals/canonical-listing-flow/cases.json")) as {
  threshold: number;
  cases: Array<{ id: string; check: string }>;
};
const listing = { owner_id: "owner-1", agent_id: "agent-1" };

const checks: Record<string, () => boolean> = {
  owner_access: () => canManageListing(listing, { ownerId: "owner-1", agentId: null }),
  agent_access: () => canManageListing(listing, { ownerId: null, agentId: "agent-1" }),
  other_agent_denied: () => !canManageListing(listing, { ownerId: null, agentId: "agent-2" }),
  owner_redirect: () =>
    read("app/(dashboard)/owner/listings/new/layout.tsx").includes('redirect("/listings/new")') &&
    read("app/(dashboard)/owner/list-property/page.tsx").includes('redirect("/listings/new")'),
  agent_redirect: () =>
    read("app/(dashboard)/agent/properties/new/page.tsx").includes('redirect("/listings/new")'),
  shared_api: () => {
    const form = read("components/patterns/forms/PropertyListingForm.tsx");
    const route = read("app/(dashboard)/listings/new/page.tsx");
    return form.includes("/api/properties") && route.includes("<PropertyListingForm role={role}");
  },
  draft_storage_is_user_scoped: () => {
    const form = read("components/patterns/forms/PropertyListingForm.tsx");
    return (
      form.includes("useAuth()") &&
      /draftPropertyId_\$\{authUser\.id\}/.test(form) &&
      /localStorage\.getItem\(draftStorageKey\)/.test(form) &&
      /localStorage\.setItem\(draftStorageKey/.test(form) &&
      /localStorage\.removeItem\(draftStorageKey\)/.test(form) &&
      !/localStorage\.(?:getItem|setItem|removeItem)\(["']draftPropertyId["']\)/.test(form)
    );
  },
  update_uses_validated_property_id: () => {
    const route = read("app/api/properties/[id]/route.ts");
    return (
      route.includes("const propertyId = propertyIdResult.data") &&
      /prisma\.properties\.update\(\{\s*where: \{ id: propertyId \}[\s\S]{0,140}data:/.test(route) &&
      !/prisma\.properties\.update\(\{\s*where: \{ id \}/.test(route)
    );
  },
  agent_resources: () => {
    const update = read("app/api/properties/[id]/route.ts");
    const media = read("app/api/properties/[id]/media/route.ts");
    const documents = read("app/api/properties/[id]/documents/route.ts");
    return [update, media, documents].every((source) => source.includes("canManageListing(property")) &&
      update.includes("const canViewListing = isOwner || isAgent || isAdmin") &&
      update.includes("const privateViewer = isOwner || isAdmin");
  },
  canonical_shortcut: () => {
    const manifest = JSON.parse(read("public/manifest.json")) as {
      shortcuts?: Array<{ url: string }>;
    };
    return manifest.shortcuts?.some((shortcut) => shortcut.url === "/listings/new") ?? false;
  },
  verification_server_owned: () => {
    const listingUpdate = propertyListingUpdateSchema.parse({ verification_status: "verified" });
    const draftUpdate = propertyDraftUpdateSchema.parse({
      title: "Draft listing",
      property_type: "apartment",
      listing_type: "for_rent",
      price: 0,
      address: "Draft address",
      city: "Lagos",
      verification_status: "verified",
    });
    return !("verification_status" in listingUpdate) && !("verification_status" in draftUpdate);
  },
};

const results = spec.cases.map(({ id, check }) => {
  const passed = checks[check]?.() ?? false;
  console.log(`${passed ? "pass" : "FAIL"} ${id}`);
  return passed;
});
const passed = results.filter(Boolean).length;
const score = results.length === 0 ? 0 : passed / results.length;
console.log(`${passed}/${results.length} passed; score ${score} threshold ${spec.threshold}`);
if (score < spec.threshold) process.exit(1);
