import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { draftPropertyStorageKey } from "../lib/listings/draft-property-storage";
import { canManagePropertyDocuments } from "../lib/listings/document-access";
import {
  PROPERTY_DOCUMENT_TYPES,
  persistPropertyDocument,
  propertyDocumentUploadIssue,
} from "../lib/listings/property-documents";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const spec = JSON.parse(
  readFileSync(join(ROOT, "evals", "property-documents.cases.json"), "utf8"),
) as { threshold: number; cases: Array<{ id: string; check: string }> };

const listingId = "11111111-1111-4111-8111-111111111111";
const paper = {
  file: { name: "survey-plan.pdf", size: 8192 },
  publicUrl: "https://storage.example/survey-plan.pdf",
};

const checks: Record<string, () => boolean | Promise<boolean>> = {
  listing_id_and_type_persisted: async () => {
    const requestCapture: { url: string; body?: Record<string, unknown> } = { url: "" };
    const fetcher: typeof fetch = async (input, init) => {
      requestCapture.url = String(input);
      requestCapture.body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return new Response(JSON.stringify({ document: { id: "doc-1" } }), { status: 201 });
    };
    await persistPropertyDocument(listingId, paper, "survey_plan", fetcher);
    return requestCapture.url === `/api/properties/${listingId}/documents` &&
      requestCapture.body?.property_id === undefined && requestCapture.body?.document_type === "survey_plan";
  },
  listing_access_is_role_scoped: () =>
    canManagePropertyDocuments({ role: "owner", propertyOwnerId: "owner-1", propertyAgentId: "agent-1", userOwnerId: "owner-1", userAgentId: null }) &&
    canManagePropertyDocuments({ role: "agent", propertyOwnerId: "owner-1", propertyAgentId: "agent-1", userOwnerId: null, userAgentId: "agent-1" }) &&
    canManagePropertyDocuments({ role: "admin", propertyOwnerId: "owner-1", propertyAgentId: "agent-1", userOwnerId: null, userAgentId: null }) &&
    !canManagePropertyDocuments({ role: "agent", propertyOwnerId: "owner-1", propertyAgentId: "agent-1", userOwnerId: null, userAgentId: "agent-2" }),
  api_error_surfaces: async () => {
    const fetcher: typeof fetch = async () =>
      new Response(JSON.stringify({ error: "Document record unavailable" }), { status: 500 });
    try {
      await persistPropertyDocument(listingId, paper, "survey_plan", fetcher);
      return false;
    } catch (error) {
      return error instanceof Error && error.message === "Document record unavailable";
    }
  },
  upload_preflight_blocks: () => {
    const issue = propertyDocumentUploadIssue({
      uploads: [{ file: { name: "survey-plan.pdf" }, publicUrl: "", error: "Upload failed" }],
      isUploading: false,
      errors: [],
      documentTypeFor: () => "survey_plan",
    });
    return issue?.includes("Upload failed") ?? false;
  },
  license_is_separate: () => {
    const values = PROPERTY_DOCUMENT_TYPES.map(({ value }) => value);
    return values.includes("title_deed") && !values.includes("agent_license" as never);
  },
  draft_recovery_scoped_and_transient_errors_preserved: () => {
    const form = readFileSync(join(ROOT, "components", "patterns", "forms", "PropertyListingForm.tsx"), "utf8");
    return draftPropertyStorageKey("user-a") === "draftPropertyId_user-a" &&
      draftPropertyStorageKey("user-a") !== draftPropertyStorageKey("user-b") &&
      form.includes("draftPropertyStorageKey(authUser.id)") &&
      form.includes("response.status === 401 || response.status === 403 || response.status === 404") &&
      form.includes("Unable to restore your draft. Try refreshing the page.");
  },
  openapi_matches_upload_permissions: () => {
    const route = readFileSync(join(ROOT, "app", "api", "properties", "[id]", "documents", "route.ts"), "utf8");
    const generated = readFileSync(join(ROOT, "lib", "openapi", "generated.json"), "utf8");
    return route.includes("The listing owner, assigned agent, or admin can upload.") &&
      generated.includes("The listing owner, assigned agent, or admin can upload.");
  },
  form_saves_before_submit: () => {
    const form = readFileSync(join(ROOT, "components", "patterns", "forms", "PropertyListingForm.tsx"), "utf8");
    return form.includes("await persistListingDocuments(savedDraftId)") &&
      form.includes("propertyDocumentUploadIssue(") &&
      form.indexOf("await persistListingDocuments(savedDraftId)") < form.indexOf("const propertyResponse = await fetch");
  },
  draft_document_metadata_restores: () => {
    const draftPersistence = readFileSync(join(ROOT, "lib", "listings", "draft-persistence.ts"), "utf8");
    return draftPersistence.includes("documentType: document.document_type") &&
      draftPersistence.includes("fileSize: document.file_size");
  },
};

async function main() {
  const results = await Promise.all(spec.cases.map(async ({ id, check }) => {
    const passed = await (checks[check]?.() ?? false);
    console.log(`${passed ? "pass" : "FAIL"} ${id}`);
    return passed;
  }));
  const passed = results.filter(Boolean).length;
  const score = results.length === 0 ? 0 : passed / results.length;
  console.log(`${passed}/${results.length} passed; score ${score} threshold ${spec.threshold}`);
  if (score < spec.threshold) process.exit(1);
}

void main();
