import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { draftPropertyStorageKey } from "@/lib/listings/draft-property-storage";
import { canManagePropertyDocuments } from "@/lib/listings/document-access";
import {
  PROPERTY_DOCUMENT_TYPES,
  persistPropertyDocument,
  propertyDocumentPayload,
  propertyDocumentUploadIssue,
  type PropertyDocumentType,
} from "@/lib/listings/property-documents";

const listingId = "11111111-1111-4111-8111-111111111111";
const upload = {
  file: { name: "title-deed.pdf", size: 4096 },
  publicUrl: "https://storage.example/title-deed.pdf",
};

test("property paper metadata uses the saved listing ID and selected type", () => {
  assert.deepEqual(propertyDocumentPayload(listingId, upload, "title_deed"), {
    document_type: "title_deed",
    document_url: upload.publicUrl,
    file_name: upload.file.name,
    file_size: upload.file.size,
  });
});

test("listing papers allow the owner, assigned agent, and admin only", () => {
  const property = { propertyOwnerId: "owner-1", propertyAgentId: "agent-1" };
  assert.equal(canManagePropertyDocuments({ ...property, role: "owner", userOwnerId: "owner-1", userAgentId: null }), true);
  assert.equal(canManagePropertyDocuments({ ...property, role: "agent", userOwnerId: null, userAgentId: "agent-1" }), true);
  assert.equal(canManagePropertyDocuments({ ...property, role: "admin", userOwnerId: null, userAgentId: null }), true);
  assert.equal(canManagePropertyDocuments({ ...property, role: "agent", userOwnerId: null, userAgentId: "agent-2" }), false);
  assert.equal(canManagePropertyDocuments({ ...property, role: "seeker", userOwnerId: "owner-1", userAgentId: null }), false);
});

test("metadata is posted to the ID-scoped properties route", async () => {
  const requestCapture: { url: string; body?: Record<string, unknown> } = { url: "" };
  const request: typeof fetch = async (input, init) => {
    requestCapture.url = String(input);
    requestCapture.body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    return new Response(JSON.stringify({ document: { id: "doc-1" } }), { status: 201 });
  };

  await persistPropertyDocument(listingId, upload, "survey_plan", request);

  assert.equal(requestCapture.url, `/api/properties/${listingId}/documents`);
  assert.equal(requestCapture.body?.property_id, undefined);
  assert.equal(requestCapture.body?.document_type, "survey_plan");
});

test("the API writes the listing ID from the route into the property document row", () => {
  const route = readFileSync("app/api/properties/[id]/documents/route.ts", "utf8");
  const createStart = route.indexOf("tx.property_documents.create(");
  assert.notEqual(createStart, -1);
  assert.match(route.slice(createStart, createStart + 400), /property_id:\s*propertyId/);
  assert.match(route, /propertyDocumentSchema\.parse\(\{ \.\.\.body, property_id: propertyId \}\)/);
  assert.match(route, /canManagePropertyDocuments\(/);
  assert.match(route, /lockedProperty\.status !== "draft"/);
  assert.match(route, /file_size:\s*validatedData\.file_size/);
  assert.match(route, /findFirst\(\{\s*where:\s*\{ property_id: propertyId, document_url: validatedData\.document_url \}/);
});

test("failed uploads and missing property paper types block submission", () => {
  const file = { name: "ownership.pdf" };
  const failedUpload = propertyDocumentUploadIssue({
    uploads: [{ file, publicUrl: "", error: "Storage rejected the file" }],
    isUploading: false,
    errors: [],
    documentTypeFor: () => "title_deed" as PropertyDocumentType,
  });
  const missingType = propertyDocumentUploadIssue({
    uploads: [{ file, publicUrl: "https://storage.example/ownership.pdf" }],
    isUploading: false,
    errors: [],
    documentTypeFor: () => "",
  });

  assert.match(failedUpload ?? "", /Storage rejected the file/);
  assert.match(missingType ?? "", /Choose a document type/);
});

test("document API errors propagate to the form instead of resolving as success", async () => {
  const request: typeof fetch = async () =>
    new Response(JSON.stringify({ error: "Property document insert failed" }), { status: 500 });

  await assert.rejects(
    persistPropertyDocument(listingId, upload, "title_deed", request),
    /Property document insert failed/,
  );
});

test("property paper categories remain separate from agent license data", () => {
  const values = PROPERTY_DOCUMENT_TYPES.map(({ value }) => value);
  assert.ok(values.includes("title_deed"));
  assert.ok(values.includes("certificate_of_occupancy"));
  assert.ok(!values.includes("agent_license" as PropertyDocumentType));
});

test("the canonical form blocks unpersisted document success and uses the saved ID", () => {
  const form = readFileSync("components/patterns/forms/PropertyListingForm.tsx", "utf8");
  assert.match(form, /propertyDocumentUploadIssue\(/);
  assert.match(form, /persistPropertyDocument\(/);
  assert.match(form, /documentTypes\.get\(item\.url\)/);
  assert.match(form, /disabled=\{!draftPropertyId \|\| documentUpload\.isUploading\}/);
  assert.match(form, /await persistListingDocuments\(savedDraftId\)/);
  assert.match(form, /fileSize: upload\.file\.size/);
  assert.ok(form.indexOf("await persistListingDocuments(savedDraftId)") < form.indexOf("const propertyResponse = await fetch"));
});


test("draft recovery IDs are namespaced by authenticated user", () => {
  assert.equal(draftPropertyStorageKey("user-a"), "draftPropertyId_user-a");
  assert.notEqual(draftPropertyStorageKey("user-a"), draftPropertyStorageKey("user-b"));

  const form = readFileSync("components/patterns/forms/PropertyListingForm.tsx", "utf8");
  assert.match(form, /useAuth\(\)/);
  assert.match(form, /draftPropertyStorageKey\(authUser\.id\)/);
  assert.doesNotMatch(form, /localStorage\.(?:getItem|setItem|removeItem)\(['"]draftPropertyId['"]\)/);
  assert.match(form, /response\.status === 401 \|\| response\.status === 403 \|\| response\.status === 404/);
  assert.match(form, /Unable to restore your draft\. Try refreshing the page\./);
});


test("OpenAPI describes owner, assigned-agent, and admin document uploads", () => {
  const route = readFileSync("app/api/properties/[id]/documents/route.ts", "utf8");
  const generated = readFileSync("lib/openapi/generated.json", "utf8");
  const expected = "The listing owner, assigned agent, or admin can upload.";
  assert.ok(route.includes(expected));
  assert.ok(generated.includes(expected));
  assert.ok(route.includes("file_size: { type: \"integer\", minimum: 1 }"));
  assert.ok(generated.includes("file_size"));
});

test("draft restoration keeps document type and byte size", () => {
  const source = readFileSync("lib/listings/draft-persistence.ts", "utf8");
  assert.match(source, /documentType: document\.document_type/);
  assert.match(source, /fileSize: document\.file_size/);
});
