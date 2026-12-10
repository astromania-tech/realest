import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { propertyDraftUpdateSchema, propertyListingUpdateSchema } from "@/lib/validations/property";

const read = (path: string) => readFileSync(path, "utf8");

test("the shared listing route admits only owners and agents and passes the role to the form", () => {
  const route = read("app/(dashboard)/listings/new/page.tsx");
  assert.match(route, /getAuthUser\(\)/);
  assert.match(route, /role !== "owner" && role !== "agent"/);
  assert.match(route, /<PropertyListingForm role=\{role\}/);
});

test("legacy create entry points redirect to the shared listing route", () => {
  for (const path of [
    "app/(dashboard)/owner/listings/new/layout.tsx",
    "app/(dashboard)/owner/list-property/page.tsx",
    "app/(dashboard)/agent/properties/new/page.tsx",
  ]) {
    assert.match(read(path), /redirect\("\/listings\/new"\)/, path);
  }
});

test("the shared form saves drafts and submits through the properties API", () => {
  const form = read("components/patterns/forms/PropertyListingForm.tsx");
  assert.match(form, /listingDraftPayloadFromFormData\(formData, currentStep\)/);
  assert.match(form, /fetch\(existingId \? `\/api\/properties\/\$\{existingId\}` : "\/api\/properties"/);
  assert.match(form, /fetch\(\s*draftPropertyId \? `\/api\/properties/);
  assert.match(form, /formRole === "agent" \? "\/agent\/identity"/);
});

test("draft recovery storage is scoped to the authenticated user", () => {
  const form = read("components/patterns/forms/PropertyListingForm.tsx");
  assert.match(form, /useAuth\(\)/);
  assert.match(form, /draftPropertyId_\$\{authUser\.id\}/);
  assert.match(form, /localStorage\.getItem\(draftStorageKey\)/);
  assert.match(form, /localStorage\.setItem\(draftStorageKey/);
  assert.match(form, /localStorage\.removeItem\(draftStorageKey\)/);
  assert.doesNotMatch(form, /localStorage\.(?:getItem|setItem|removeItem)\(["']draftPropertyId["']\)/);
});

test("property updates write with the validated route UUID", () => {
  const route = read("app/api/properties/[id]/route.ts");
  assert.match(route, /const propertyId = propertyIdResult\.data/);
  assert.match(route, /updateMany\(\{\s*where: \{[\s\S]{0,100}id: propertyId,/);
  assert.match(route, /update\(\{\s*where: \{ id: propertyId \},\s*data\s*\}/);
  assert.doesNotMatch(route, /prisma\.properties\.update\(\{\s*where: \{ id \}/);
});

test("the existing owner and agent dashboard links open the shared route", () => {
  const navigation = read("lib/layout/dashboard-nav.ts");
  assert.equal((navigation.match(/href: "\/listings\/new"/g) ?? []).length, 2);
  assert.doesNotMatch(navigation, /href: "\/(?:owner\/listings\/new|agent\/properties\/new)"/);
});

test("the installed app listing shortcut opens the canonical route", () => {
  const manifest = JSON.parse(read("public/manifest.json")) as {
    shortcuts?: Array<{ url: string }>;
  };
  const listingShortcut = manifest.shortcuts?.find((shortcut) => shortcut.url.includes("listings/new"));
  assert.equal(listingShortcut?.url, "/listings/new");
});

test("client listing and draft updates cannot set verification outcomes", () => {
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

  assert.equal("verification_status" in listingUpdate, false);
  assert.equal("verification_status" in draftUpdate, false);
});

test("agent ownership is checked on draft, media, and document writes", () => {
  const update = read("app/api/properties/[id]/route.ts");
  const detail = read("app/api/properties/[id]/route.ts");
  const media = read("app/api/properties/[id]/media/route.ts");
  const documents = read("app/api/properties/[id]/documents/route.ts");
  assert.match(update, /canManageListingForRole\(property/);
  assert.match(update, /propertyDraftUpdateSchema\.parse\(body(?:ForValidation)?\)/);
  assert.match(update, /const updatePropertySchema = propertyListingUpdateSchema/);
  assert.match(detail, /const canViewListing = isOwner \|\| isAgent \|\| isAdmin/);
  assert.match(detail, /const privateViewer = isOwner \|\| isAdmin/);
  assert.match(media, /canManageListing\(property/);
  assert.match(media, /propertyMediaSchema\.parse\(\{ \.\.\.body, property_id: propertyId \}\)/);
  assert.match(documents, /canManageListing\(property/);
  assert.match(documents, /propertyDocumentSchema\.parse\(\{ \.\.\.body, property_id: propertyId \}\)/);
});

test("property GET and PUT bind agent access to the session role and assignment", () => {
  const route = read("app/api/properties/[id]/route.ts");
  assert.match(route, /userRow\?\.role === "agent"/);
  assert.match(route, /const isAgent = userRow\?\.role === "agent" && agentRecord !== null && lite\.agent_id === agentRecord\.id/);
  assert.match(route, /where: \{\s*id: propertyId,\s*\.\.\.\(isAgent && agentRecord \? \{ agent_id: agentRecord\.id \}/);
  assert.match(route, /where: \{ id: propertyId, agent_id: agentRecordPut\.id \}/);
  assert.match(route, /canManageListingForRole\(property/);
  assert.match(route, /const isOwner = ownerRecord !== null && lite\.owner_id === ownerRecord\.id/);
  assert.match(route, /const isAdmin = userRow\?\.role === "admin"/);
});
