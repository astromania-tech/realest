import { readFileSync } from "node:fs";
import { canManageListing, canManageListingForRole } from "../../lib/listings/property-access";
import { propertyForViewer } from "../../lib/listings/public-listing";
import { draftPropertyStorageKey } from "../../lib/listings/draft-property-storage";
import {
  propertyDetailsSchema,
  propertyDraftSchema,
  propertyDraftUpdateSchema,
  propertyListingUpdateSchema,
} from "../../lib/validations/property";
import {
  listingDraftPayloadFromFormData,
  listingFormDataFromDraft,
  listingWizardMetadataFromFormData,
  listingWizardStepFromDraft,
} from "../../lib/listings/draft-persistence";

const read = (path: string) => readFileSync(path, "utf8");
const spec = JSON.parse(read("evals/canonical-listing-flow/cases.json")) as {
  threshold: number;
  cases: Array<{ id: string; check: string }>;
};
const listing = { owner_id: "owner-1", agent_id: "agent-1" };
const sampleDraftForm = {
  title: "Lekki apartment",
  description: "A bright apartment close to the Lekki waterfront and local shops.",
  propertyType: "Apartment",
  purpose: "shortlet",
  state: "Lagos",
  lga: "Eti-Osa",
  area: "Lekki Phase 1",
  address: "12 Admiralty Way",
  coordinates: { lat: "0", lng: "3.47" },
  bedrooms: "3",
  bathrooms: "2",
  size: "1400",
  yearBuilt: "2022",
  price: "850000",
  amenities: ["Swimming Pool"],
  infrastructure: ["Solar Panels"],
  security: ["Gated Community"],
  images: ["https://media.example.test/front.webp"],
  documents: [{ url: "https://media.example.test/title.pdf", name: "title.pdf" }],
  hasBQ: false,
  hasNEPA: true,
  nepaStatus: "intermittent",
  waterSource: "borehole",
} as any;

const checks: Record<string, () => boolean> = {
  owner_access: () => canManageListing(listing, { ownerId: "owner-1", agentId: null }),
  agent_access: () => canManageListing(listing, { ownerId: null, agentId: "agent-1" }),
  other_agent_denied: () => !canManageListing(listing, { ownerId: null, agentId: "agent-2" }),
  assigned_agent_get_put_scoped: () => {
    const route = read("app/api/properties/[id]/route.ts");
    const assigned = canManageListingForRole(listing, {
      role: "agent",
      ownerId: null,
      agentId: "agent-1",
    });
    const unrelated = canManageListingForRole(listing, {
      role: "agent",
      ownerId: null,
      agentId: "agent-2",
    });
    const wrongRole = canManageListingForRole(listing, {
      role: "owner",
      ownerId: null,
      agentId: "agent-1",
    });
    return assigned && !unrelated && !wrongRole &&
      route.includes('userRow?.role === "agent"') &&
      route.includes("where: { id: propertyId, agent_id: agentRecordPut.id }") &&
      route.includes("...(isAgent && agentRecord ? { agent_id: agentRecord.id } : {})") &&
      route.includes('const isAdmin = userRow?.role === "admin"');
  },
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
      form.includes("draftPropertyStorageKey(authUser.id)") &&
      draftPropertyStorageKey("user-a") !== draftPropertyStorageKey("user-b") &&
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
      route.includes("where id = ${propertyId}::uuid for update") &&
      /tx\.properties\.update\(\{\s*where: \{ id: propertyId,?\s*\}\s*,?\s*data:/.test(route) &&
      !/tx\.properties\.update\(\{\s*where: \{ id \}/.test(route)
    );
  },
  agent_resources: () => {
    const update = read("app/api/properties/[id]/route.ts");
    const media = read("app/api/properties/[id]/media/route.ts");
    const documents = read("app/api/properties/[id]/documents/route.ts");
    return media.includes("canManageListing(property") &&
      documents.includes("canManagePropertyDocuments(") &&
      update.includes("canManageListingForRole(property") &&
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
  draft_payload_persists_listing_fields: () => {
    const payload = listingDraftPayloadFromFormData(sampleDraftForm, 4);
    const property = propertyDraftSchema.safeParse(payload);
    const details = propertyDetailsSchema.safeParse(payload);
    return property.success && details.success &&
      payload.listing_type === "short_let" && payload.city === "Eti-Osa" &&
      payload.state === "Lagos" && payload.latitude === 0 &&
      details.data.metadata?.listing_wizard !== undefined;
  },
  refresh_restores_saved_form_and_step: () => {
    const property = {
      id: "draft-1",
      status: "draft",
      property_details: [{ metadata: listingWizardMetadataFromFormData(sampleDraftForm, 6) }],
      property_media: [{ media_url: "https://media.example.test/front.webp" }],
      property_documents: [{
        document_url: "https://media.example.test/title.pdf",
        file_name: "title.pdf",
      }],
    };
    const snapshotFormData = property.property_details[0].metadata.listing_wizard.form_data;
    const restored = listingFormDataFromDraft(propertyForViewer(property, "agent"));
    return !("images" in snapshotFormData) && !("documents" in snapshotFormData) &&
      listingWizardStepFromDraft(property) === 6 &&
      restored.purpose === "shortlet" && restored.state === "Lagos" &&
      restored.lga === "Eti-Osa" && restored.hasBQ === false &&
      restored.images?.[0] === "https://media.example.test/front.webp" &&
      restored.documents?.[0]?.url === "https://media.example.test/title.pdf";
  },
  public_detail_strips_wizard_snapshot: () => {
    const route = read("app/api/properties/[id]/route.ts");
    const secretUrl = "https://private.example.test/title-deed.pdf";
    const viewed = propertyForViewer({
      property_details: [{ metadata: {
        road: { condition: "paved" },
        bq: { has_bq: true },
        listing_wizard: { form_data: { documents: [{ url: secretUrl }] } },
      } }],
      property_documents: [{ document_url: secretUrl }],
    }, "public");
    const response = JSON.stringify(viewed);
    return !response.includes("listing_wizard") && !response.includes(secretUrl) &&
      response.includes('"road"') && response.includes('"bq"') &&
      route.includes("property: propertyForViewer(");
  },
  public_collection_strips_wizard_snapshot: () => {
    const route = read("app/api/properties/route.ts");
    const viewed = propertyForViewer({
      property_details: [{ metadata: {
        listing_wizard: { form_data: { documents: [{ url: "https://private.example.test/title.pdf" }] } },
        road: { condition: "paved" },
      } }],
    }, "public");
    return route.includes('properties: properties.map((property) => propertyForViewer(property, "public"))') &&
      !JSON.stringify(viewed).includes("listing_wizard") &&
      !JSON.stringify(viewed).includes("private.example.test");
  },
  details_only_update_returns_full_property: () => {
    const route = read("app/api/properties/[id]/route.ts");
    const readIndex = route.indexOf("const responseProperty = await tx.properties.findUnique({ where: { id: propertyId } });");
    const responseIndex = route.indexOf("property: result.property");
    return readIndex !== -1 && responseIndex > readIndex;
  },
  property_type_labels_round_trip: () => {
    const pairs = [["Semi-detached", "semi_detached_house"], ["Detached", "detached_house"]] as const;
    return pairs.every(([label, apiValue]) => {
      const payload = listingDraftPayloadFromFormData({ ...sampleDraftForm, propertyType: label }, 1);
      return payload.property_type === apiValue &&
        listingFormDataFromDraft({ property_type: apiValue }).propertyType === label;
    });
  },
  agent_wizard_snapshot_policy: () => {
    const pending = {
      status: "pending_ml_validation",
      property_details: [{ metadata: { listing_wizard: { form_data: { note: "private" } } } }],
      property_documents: [{ document_url: "https://private.example.test/title.pdf" }],
    };
    const draft = { ...pending, status: "draft" };
    const agentPending = propertyForViewer(pending, "agent");
    const agentDraft = propertyForViewer(draft, "agent");
    return !JSON.stringify(agentPending).includes("listing_wizard") &&
      agentPending.property_documents === pending.property_documents &&
      JSON.stringify(agentDraft).includes("listing_wizard");
  },
  review_uses_server_saved_draft: () => {
    const form = read("components/patterns/forms/PropertyListingForm.tsx");
    const review = form.slice(form.indexOf("case 7:"), form.indexOf("default:", form.indexOf("case 7:")));
    return review.includes("listingFormDataFromDraft(serverDraft)") &&
      form.includes("setServerDraft(savedProperty)") &&
      form.includes("setCurrentStep(listingWizardStepFromDraft(property, totalSteps))");
  },
  canonical_flow_uses_no_mock_save: () => {
    const form = read("components/patterns/forms/PropertyListingForm.tsx");
    const route = read("app/(dashboard)/listings/new/page.tsx");
    return route.includes("<PropertyListingForm role={role} />") &&
      !route.includes("onSaveDraft") && !route.includes("onSubmit") &&
      form.includes("const isCanonicalDraftFlow = !propertyId && !onSubmit && !onSaveDraft") &&
      form.includes("fetch(existingId ? `/api/properties/${existingId}` : \"/api/properties\"");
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
