import type { PropertyDocumentValues } from "@/lib/validations/property";

export type PropertyDocumentType = PropertyDocumentValues["document_type"];
export type PropertyDocumentActorRole = "owner" | "agent" | "admin" | string;

export function canUploadPropertyDocuments(input: {
  role: PropertyDocumentActorRole;
  ownsListing: boolean;
  assignedToListing: boolean;
}): boolean {
  if (input.role === "admin") return true;
  if (input.role === "owner") return input.ownsListing;
  if (input.role === "agent") return input.assignedToListing;
  return false;
}

export const PROPERTY_DOCUMENT_TYPES = [
  { value: "title_deed", label: "Title deed" },
  { value: "certificate_of_occupancy", label: "Certificate of Occupancy" },
  { value: "deed_of_assignment", label: "Deed of assignment" },
  { value: "survey", label: "Survey" },
  { value: "survey_plan", label: "Survey plan" },
  { value: "lease_agreement", label: "Lease agreement" },
  { value: "power_of_attorney", label: "Power of attorney" },
  { value: "building_permit", label: "Building permit" },
  { value: "energy_certificate", label: "Energy certificate" },
  { value: "inspection_report", label: "Inspection report" },
  { value: "allocation_letter", label: "Allocation letter" },
  { value: "proof_of_payment", label: "Proof of payment" },
  { value: "other", label: "Other property paper" },
] as const satisfies ReadonlyArray<{ value: PropertyDocumentType; label: string }>;

export type PropertyDocumentUploadState<TFile extends { name: string }> = {
  file: TFile;
  publicUrl?: string;
  isUploading?: boolean;
  error?: string;
};

export function propertyDocumentUploadIssue<TFile extends { name: string }>(input: {
  uploads: readonly PropertyDocumentUploadState<TFile>[];
  isUploading: boolean;
  errors: readonly string[];
  documentTypeFor: (file: TFile) => PropertyDocumentType | "" | undefined;
}): string | null {
  if (input.isUploading || input.uploads.some((upload) => upload.isUploading)) {
    return "Wait for all property paper uploads to finish before submitting.";
  }

  const failedUpload = input.uploads.find((upload) => upload.error);
  if (failedUpload?.error) {
    return `${failedUpload.file.name}: ${failedUpload.error}`;
  }

  if (input.errors.length > 0) {
    return `Fix the property paper upload errors before submitting: ${input.errors.join("; ")}`;
  }

  const missingUpload = input.uploads.find((upload) => !upload.publicUrl);
  if (missingUpload) {
    return `Upload ${missingUpload.file.name} again before submitting.`;
  }

  const missingType = input.uploads.find((upload) => !input.documentTypeFor(upload.file));
  if (missingType) {
    return `Choose a document type for ${missingType.file.name}.`;
  }

  return null;
}

export interface PropertyDocumentUpload {
  file: { name: string; size: number };
  publicUrl: string;
}

export function propertyDocumentPayload(
  propertyId: string,
  upload: PropertyDocumentUpload,
  documentType: PropertyDocumentType,
) {
  if (!propertyId) {
    throw new Error("A saved listing ID is required to attach property papers.");
  }

  return {
    property_id: propertyId,
    document_type: documentType,
    document_url: upload.publicUrl,
    file_name: upload.file.name,
    file_size: upload.file.size,
  } satisfies Pick<
    PropertyDocumentValues,
    "property_id" | "document_type" | "document_url" | "file_name" | "file_size"
  >;
}

export async function persistPropertyDocument(
  propertyId: string,
  upload: PropertyDocumentUpload,
  documentType: PropertyDocumentType,
  fetcher: typeof fetch = fetch,
): Promise<void> {
  const response = await fetcher(
    `/api/properties/${encodeURIComponent(propertyId)}/documents`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(propertyDocumentPayload(propertyId, upload, documentType)),
    },
  );

  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      body && typeof body === "object" && "error" in body && typeof body.error === "string"
        ? body.error
        : `Failed to save ${upload.file.name} to this listing.`;
    throw new Error(message);
  }
}
