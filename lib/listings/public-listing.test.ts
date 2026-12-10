import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { isPublicListing, propertyForViewer, publicListingPath, publicPersonCard } from "@/lib/listings/public-listing";

test("an agent listing links to /listing and an owner listing links to /property", () => {
  assert.equal(publicListingPath("p1", "agent"), "/listing/p1");
  assert.equal(publicListingPath("p1", "owner"), "/property/p1");
  assert.equal(publicListingPath("p1", null), "/property/p1");
});

test("public detail loader rejects non-UUID ids before Prisma", () => {
  const loader = readFileSync("lib/listings/load-public-property.ts", "utf8");
  assert.match(loader, /PROPERTY_ID_UUID/);
  assert.match(loader, /PROPERTY_ID_UUID\.test\(propertyId\)/);
  assert.match(loader, /return null/);
});

test("a public listing is live and verified", () => {
  assert.equal(isPublicListing({ status: "live", verification_status: "verified" }), true);
  assert.equal(isPublicListing({ status: "live", verification_status: "pending" }), false);
  assert.equal(isPublicListing({ status: "draft", verification_status: "verified" }), false);
});

test("a public viewer does not receive documents, inquiries, email, or phone", () => {
  const viewed = propertyForViewer(
    {
      id: "p1",
      property_documents: [{ id: "d1" }],
      inquiries: [{ message: "private" }],
      owners: { profiles: { id: "u1", full_name: "Ada", avatar_url: null, phone: "0803", email: "ada@example.com" } },
    },
    "public",
  );
  assert.equal("property_documents" in viewed, false);
  assert.equal("inquiries" in viewed, false);
  assert.equal(viewed.owners?.profiles?.phone, undefined);
  assert.equal(viewed.owners?.profiles?.email, undefined);
  assert.equal(viewed.owners?.profiles?.full_name, "Ada");
  assert.deepEqual(publicPersonCard({ id: "u1", full_name: "Ada", avatar_url: null }), {
    id: "u1",
    full_name: "Ada",
    avatar_url: null,
  });
});

test("public property details strip the wizard snapshot and document URLs but retain road and BQ metadata", () => {
  const secretDocumentUrl = "https://private.example.test/title-deed.pdf";
  const detailRoute = readFileSync("app/api/properties/[id]/route.ts", "utf8");
  const viewed = propertyForViewer(
    {
      id: "public-live-listing",
      property_details: [{
        metadata: {
          road: { condition: "paved" },
          bq: { has_bq: true },
          listing_wizard: {
            current_step: 7,
            form_data: { documents: [{ url: secretDocumentUrl }] },
          },
        },
      }],
      property_documents: [{ document_url: secretDocumentUrl }],
    },
    "public",
  );

  const responseBody = JSON.stringify(viewed);
  assert.doesNotMatch(responseBody, /listing_wizard/);
  assert.doesNotMatch(responseBody, /private\.example\.test|title-deed\.pdf/);
  assert.deepEqual(viewed.property_details?.[0]?.metadata, {
    road: { condition: "paved" },
    bq: { has_bq: true },
  });
  assert.match(detailRoute, /property: propertyForViewer\(/);
  assert.match(detailRoute, /privateViewer \? "private" : isAgent \? "agent" : "public"/);
});

test("assigned agents retain authorized draft documents while public viewers do not", () => {
  const detailRoute = readFileSync("app/api/properties/[id]/route.ts", "utf8");
  assert.match(detailRoute, /\.\.\.\(canViewListing\s*\?\s*\{\s*property_documents:/);
  assert.match(detailRoute, /const isAgent = userRow\?\.role === "agent"/);
  assert.match(detailRoute, /where: \{\s*id: propertyId,\s*\.\.\.\(isAgent && agentRecord \? \{ agent_id: agentRecord\.id \}/);
});

test("public routes share the live and verified rule", () => {
  const list = readFileSync("app/api/properties/route.ts", "utf8");
  const detail = readFileSync("app/api/properties/[id]/route.ts", "utf8");
  const pub = readFileSync("app/api/properties/[id]/public/route.ts", "utf8");
  const guest = readFileSync("app/api/inquiries/guest/route.ts", "utf8");
  const search = readFileSync("app/api/search/properties/route.ts", "utf8");
  const loader = readFileSync("lib/listings/load-public-property.ts", "utf8");
  for (const source of [list, detail, guest, search, loader]) {
    assert.match(source, /publicListingWhere|isPublicListing/);
  }
  // Public detail API delegates the live+verified rule to loadPublicPropertyDetail.
  assert.match(pub, /loadPublicPropertyDetail/);
  assert.equal(pub.includes("email: property.owners"), false);
  assert.equal(list.includes("phone: true"), false);
  assert.equal(search.includes("phone: true"), false);
  assert.doesNotMatch(search, /phone:\s*p\.owners/);
});

test("public agent APIs do not select or return email or phone", () => {
  const list = readFileSync("app/api/agents/route.ts", "utf8");
  const detail = readFileSync("app/api/agents/[id]/route.ts", "utf8");
  for (const source of [list, detail]) {
    assert.match(source, /publicPersonCard/);
    assert.doesNotMatch(source, /email:\s*true/);
    assert.doesNotMatch(source, /phone:\s*true/);
  }
  assert.doesNotMatch(detail, /email:\s*agentRow\.profiles\.email/);
  assert.doesNotMatch(detail, /phone:\s*agentRow\.profiles\.phone/);
});

test("public property collection strips the saved wizard snapshot", () => {
  const route = readFileSync("app/api/properties/route.ts", "utf8");
  const viewed = propertyForViewer({
    property_details: [{ metadata: {
      road: { condition: "paved" },
      listing_wizard: { form_data: { documents: [{ url: "https://private.example.test/title.pdf" }] } },
    } }],
  }, "public");
  assert.doesNotMatch(JSON.stringify(viewed), /listing_wizard|private\.example\.test/);
  assert.match(route, /properties:\s*properties\.map\(\(property\) => propertyForViewer\(property, "public"\)\)/);
});

test("details-only property updates re-read the full property for their response", () => {
  const route = readFileSync("app/api/properties/[id]/route.ts", "utf8");
  const responseRead = route.indexOf("const responseProperty = await prisma.properties.findUnique({ where: { id: propertyId } });");
  const responseWrite = route.indexOf('return NextResponse.json({ property: responseProperty, message: "Property updated successfully" });');
  assert.ok(responseRead !== -1 && responseWrite > responseRead);
});


test("assigned-agent responses hide wizard data except when restoring an authorized draft", () => {
  const pending = {
    status: "pending_ml_validation",
    property_details: [{ metadata: {
      road: { condition: "paved" },
      listing_wizard: { form_data: { ownerNotes: "private draft notes" } },
    } }],
    property_documents: [{ document_url: "https://private.example.test/title.pdf" }],
    inquiries: [{ message: "not for an assigned agent detail view" }],
    owners: { profiles: { full_name: "Ada", email: "ada@example.com", phone: "0803" } },
  };
  const agentView = propertyForViewer(pending, "agent");
  assert.doesNotMatch(JSON.stringify(agentView), /listing_wizard|private draft notes/);
  assert.deepEqual(agentView.property_details?.[0]?.metadata, { road: { condition: "paved" } });
  assert.deepEqual(agentView.property_documents, pending.property_documents);
  assert.equal("inquiries" in agentView, false);
  assert.equal(agentView.owners?.profiles?.email, undefined);
  assert.equal(agentView.owners?.profiles?.phone, undefined);

  const draftView = propertyForViewer({ ...pending, status: "draft" }, "agent");
  assert.match(JSON.stringify(draftView), /listing_wizard|private draft notes/);
});
