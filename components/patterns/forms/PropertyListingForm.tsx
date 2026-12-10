"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/components/providers/AuthProvider";
import { cn } from "@/lib/utils";
import { RealEstButton } from "@/components/heroui/RealEstButton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { isListingIdentityBlock } from "@/lib/kyc/gate";
import { propertyIdFromSaveResponse } from "@/lib/listings/form-error";
import {
  listingDraftPayloadFromFormData,
  listingFormDataFromDraft,
  listingWizardMetadataFromFormData,
  listingWizardStepFromDraft,
} from "@/lib/listings/draft-persistence";
import { ListingLocationPinControl } from "@/components/listings/ListingLocationPinControl";
import {
  hasConfirmedListingPin,
  listingLocationKey,
  type ListingPin,
} from "@/lib/listings/location-pin";
import { findNipostPlace, nipostAreaLabel, nipostPlaceValue } from "@/lib/postcode/reference";
import {
  LoadingSpinner,
  ProgressRing,
} from "@/components/untitledui/StatusComponents";
import { usePropertyListingForm } from "@/lib/hooks/usePropertyListingForm";
import { useFileUpload } from "@/lib/hooks/useFileUpload";
import type { PropertyListingValues } from "@/lib/validations/property";
import { draftPropertyStorageKey } from "@/lib/listings/draft-property-storage";
import {
  PROPERTY_DOCUMENT_TYPES,
  persistPropertyDocument,
  propertyDocumentUploadIssue,
  type PropertyDocumentType,
} from "@/lib/listings/property-documents";

interface PropertyListingFormProps {
  role?: "owner" | "agent";
  onSubmit?: (data: PropertyListingValues) => Promise<void>;
  onSaveDraft?: (data: any) => Promise<void>;
  initialData?: any;
  className?: string;
  propertyId?: string;
}

type ListingFeedback = { kind: "success" | "error"; message: string };

function reviewValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "Not provided";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) return value.length ? value.map(reviewValue).join(", ") : "None";
  if (typeof value === "object") {
    return Object.entries(value as Record<string, unknown>)
      .map(([key, entry]) => `${key.replace(/_/g, " ")}: ${reviewValue(entry)}`)
      .join(" · ");
  }
  return String(value);
}

function documentFromDraft(value: unknown, index: number): {
  url: string;
  name: string;
  documentType?: PropertyDocumentType;
  fileSize?: number;
} | null {
  if (typeof value === "string") {
    return { url: value, name: value.split("/").pop() || `Property document ${index + 1}` };
  }
  if (!value || typeof value !== "object") return null;
  const row = value as {
    url?: unknown;
    publicUrl?: unknown;
    name?: unknown;
    documentType?: unknown;
    document_type?: unknown;
    fileSize?: unknown;
    file_size?: unknown;
  };
  const url = typeof row.url === "string" ? row.url : row.publicUrl;
  if (typeof url !== "string") return null;
  const candidateType = row.documentType ?? row.document_type;
  const documentType = PROPERTY_DOCUMENT_TYPES.some((option) => option.value === candidateType)
    ? candidateType as PropertyDocumentType
    : undefined;
  const candidateSize = row.fileSize ?? row.file_size;
  return {
    url,
    name: typeof row.name === "string" ? row.name : url.split("/").pop() || `Property document ${index + 1}`,
    ...(documentType ? { documentType } : {}),
    ...(typeof candidateSize === "number" && candidateSize > 0 ? { fileSize: candidateSize } : {}),
  };
}

export function PropertyListingForm({
  onSubmit,
  onSaveDraft,
  initialData,
  className,
  propertyId,
  role,
}: PropertyListingFormProps) {
  const { user: authUser, isLoading: authLoading } = useAuth();
  const draftStorageKey = authUser?.id ? draftPropertyStorageKey(authUser.id) : null;
  const isCanonicalDraftFlow = !propertyId && !onSubmit && !onSaveDraft;
  const [currentStep, setCurrentStep] = useState(1);
  const totalSteps = isCanonicalDraftFlow ? 7 : 6;
  const [draftPropertyId, setDraftPropertyId] = useState<string | undefined>(propertyId);
  const [serverDraft, setServerDraft] = useState<Record<string, unknown> | null>(null);
  const [isDraftRestoring, setIsDraftRestoring] = useState(isCanonicalDraftFlow);
  const [nipostLgas, setNipostLgas] = useState<Array<{ code: string; name: string | null }>>([]);
  const [nipostState, setNipostState] = useState<{ stateCode: string; stateName: string | null } | null>(null);
  const [identityOpen, setIdentityOpen] = useState(false);
  const [confirmedPin, setConfirmedPin] = useState<ListingPin | null>(null);
  const [locationPinError, setLocationPinError] = useState<string | null>(null);
  const [isDraftSaving, setIsDraftSaving] = useState(false);
  const [isPublished, setIsPublished] = useState(false);
  const [feedback, setFeedback] = useState<ListingFeedback | null>(null);
  const [documentTypes, setDocumentTypes] = useState<Map<string, PropertyDocumentType | "">>(() => new Map());
  const [persistedDocumentUrls, setPersistedDocumentUrls] = useState<Set<string>>(() => new Set());
  const draftSaveInFlight = React.useRef(false);
  const pathname = usePathname();
  const formRole = role ?? (pathname.startsWith("/agent") ? "agent" : "owner");
  const identityHref = formRole === "agent" ? "/agent/identity" : "/owner/identity";

  // Use custom form hook with validation
  const {
    formData,
    setFormData,
    handleInputChange,
    handleArrayToggle,
    submitForm,
    isSubmitting,
    errors,
    isValid,
  } = usePropertyListingForm(onSubmit, onSaveDraft, initialData);

  const addressKey = listingLocationKey({
    address: formData.address,
    area: formData.area,
    lga: formData.lga,
    city: formData.lga || formData.area,
    state: formData.state,
  });
  const locationQuery = [formData.address, formData.area, formData.lga, formData.state]
    .filter(Boolean)
    .join(", ");

  const clearLocationPin = () => {
    setConfirmedPin(null);
    setLocationPinError(null);
    handleInputChange("coordinates", { lat: "", lng: "" });
  };

  const handleLocationChange = (field: string, value: unknown) => {
    handleInputChange(field, value);
    clearLocationPin();
  };

  // Use file upload hook for images
  const imageUpload = useFileUpload({
    bucket: 'property-media',
    propertyId: draftPropertyId,
    maxFiles: 20,
    maxFileSize: 10 * 1024 * 1024, // 10MB
    allowedTypes: ['image/jpeg', 'image/png', 'image/webp'],
  });

  // Use file upload hook for documents
  const documentUpload = useFileUpload({
    bucket: 'property-documents',
    propertyId: draftPropertyId,
    maxFiles: 10,
    maxFileSize: 5 * 1024 * 1024, // 5MB
    allowedTypes: [
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ],
  });

  // Sync uploaded image URLs to form data
  React.useEffect(() => {
    const imageUrls = imageUpload.files
      .filter(f => !f.isUploading && !f.error && f.publicUrl)
      .map(f => f.publicUrl);
    if (imageUrls.length > 0) {
      setFormData((current) => ({
        ...current,
        images: Array.from(new Set([...current.images, ...imageUrls])),
      }));
    }
  }, [imageUpload.files, setFormData]);

  // Sync uploaded document URLs to form data
  React.useEffect(() => {
    const docUrls = documentUpload.files
      .filter(f => !f.isUploading && !f.error && f.publicUrl)
      .map(f => ({ url: f.publicUrl, name: f.file.name, fileSize: f.file.size }));
    if (docUrls.length > 0) {
      setFormData((current) => {
        const byUrl = new Map(
          current.documents
            .map((document) => documentFromDraft(document, 0))
            .filter((document): document is NonNullable<typeof document> => document !== null)
            .map((document) => [document.url, document]),
        );
        docUrls.forEach((document) => byUrl.set(document.url, document));
        return { ...current, documents: Array.from(byUrl.values()) };
      });
    }
  }, [documentUpload.files, setFormData]);

  const persistListingDocuments = async (listingId: string) => {
    const uploadedByUrl = new Map(
      documentUpload.files
        .filter((upload) => upload.publicUrl)
        .map((upload) => [upload.publicUrl, upload]),
    );
    const documentsByUrl = new Map<string, NonNullable<ReturnType<typeof documentFromDraft>>>();
    formData.documents.forEach((document, index) => {
      const parsed = documentFromDraft(document, index);
      if (parsed) documentsByUrl.set(parsed.url, parsed);
    });
    for (const upload of uploadedByUrl.values()) {
      const existing = documentsByUrl.get(upload.publicUrl);
      documentsByUrl.set(upload.publicUrl, {
        url: upload.publicUrl,
        name: upload.file.name,
        ...(existing?.documentType ? { documentType: existing.documentType } : {}),
        fileSize: upload.file.size,
      });
    }

    const documentIssue = propertyDocumentUploadIssue({
      uploads: documentUpload.files,
      isUploading: documentUpload.isUploading,
      errors: documentUpload.errors,
      documentTypeFor: (file) => {
        const upload = documentUpload.files.find((candidate) => candidate.file === file);
        const document = upload?.publicUrl ? documentsByUrl.get(upload.publicUrl) : null;
        return (upload?.publicUrl ? documentTypes.get(upload.publicUrl) : "") || document?.documentType || "";
      },
    });
    if (documentIssue) throw new Error(documentIssue);

    for (const document of documentsByUrl.values()) {
      const documentType = documentTypes.get(document.url) || document.documentType;
      if (!documentType) throw new Error(`Choose a document type for ${document.name}.`);
      const uploaded = uploadedByUrl.get(document.url);
      await persistPropertyDocument(
        listingId,
        {
          file: {
            name: document.name,
            ...(uploaded?.file.size || document.fileSize
              ? { size: uploaded?.file.size ?? document.fileSize }
              : {}),
          },
          publicUrl: document.url,
        },
        documentType,
      );
      setPersistedDocumentUrls((current) => new Set(current).add(document.url));
      setFormData((current) => ({
        ...current,
        documents: current.documents.map((saved, index) => {
          const parsed = documentFromDraft(saved, index);
          return parsed?.url === document.url
            ? { ...parsed, documentType, ...(uploaded?.file.size ? { fileSize: uploaded.file.size } : {}) }
            : saved;
        }),
      }));
    }
  };

  React.useEffect(() => {
    const state = formData.state;
    if (!state) {
      setNipostLgas([]);
      setNipostState(null);
      return;
    }
    let cancelled = false;
    fetch(`/api/postcode/lgas?state=${encodeURIComponent(state)}`)
      .then(async (response) => {
        const body = await response.json().catch(() => ({}));
        if (cancelled || !response.ok) {
          if (!cancelled) {
            setNipostLgas([]);
            setNipostState(null);
          }
          return;
        }
        setNipostState({ stateCode: body.stateCode, stateName: body.stateName });
        setNipostLgas(Array.isArray(body.lgas) ? body.lgas : []);
      })
      .catch(() => {
        if (!cancelled) {
          setNipostLgas([]);
          setNipostState(null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [formData.state]);

  const showListingSaveFailure = (status: number, message: string) => {
    if (isListingIdentityBlock(status, message)) {
      setIdentityOpen(true);
      return;
    }
    setFeedback({ kind: "error", message });
  };

  // Recover only the signed-in user's draft, then hydrate fields from the authorized API response.
  React.useEffect(() => {
    if (!isCanonicalDraftFlow) {
      setIsDraftRestoring(false);
      return;
    }
    if (authLoading) return;
    setDocumentTypes(new Map());
    setPersistedDocumentUrls(new Set());
    if (!draftStorageKey) {
      setIsDraftRestoring(false);
      return;
    }

    const savedDraftId = localStorage.getItem(draftStorageKey);
    if (!savedDraftId) {
      setIsDraftRestoring(false);
      return;
    }

    let cancelled = false;
    setIsDraftRestoring(true);
    fetch(`/api/properties/${encodeURIComponent(savedDraftId)}`)
      .then(async (response) => {
        const body = await response.json().catch(() => ({}));
        if (!response.ok) {
          if (response.status === 401 || response.status === 403 || response.status === 404) {
            localStorage.removeItem(draftStorageKey);
          } else if (!cancelled) {
            setFeedback({ kind: "error", message: "Unable to restore your draft. Try refreshing the page." });
          }
          return;
        }

        const property = body?.property as Record<string, unknown> | undefined;
        if (!property || property.id !== savedDraftId || property.status !== "draft") {
          localStorage.removeItem(draftStorageKey);
          return;
        }
        if (cancelled) return;

        const restoredFormData = listingFormDataFromDraft(property);
        setDraftPropertyId(savedDraftId);
        setServerDraft(property);
        setFormData((current) => ({
          ...current,
          ...restoredFormData,
          coordinates: { ...current.coordinates, ...restoredFormData.coordinates },
        }));
        const restoredDocuments = (restoredFormData.documents ?? [])
          .map((document, index) => documentFromDraft(document, index))
          .filter((document): document is NonNullable<ReturnType<typeof documentFromDraft>> => document !== null);
        setDocumentTypes(new Map(
          restoredDocuments.flatMap((document) => document.documentType
            ? [[document.url, document.documentType] as const]
            : []),
        ));
        setPersistedDocumentUrls(new Set(restoredDocuments.map((document) => document.url)));
        setCurrentStep(listingWizardStepFromDraft(property, totalSteps));
      })
      .catch(() => {
        if (!cancelled) {
          setFeedback({ kind: "error", message: "Unable to restore your draft. Try refreshing the page." });
        }
      })
      .finally(() => {
        if (!cancelled) setIsDraftRestoring(false);
      });

    return () => {
      cancelled = true;
    };
  }, [authLoading, draftStorageKey, isCanonicalDraftFlow, setFormData, totalSteps]);

  const saveDraftToApi = async (stepToRestore: number) => {
    if (draftSaveInFlight.current || !draftStorageKey) return null;
    draftSaveInFlight.current = true;
    setIsDraftSaving(true);
    setFeedback(null);

    try {
      const existingId = draftPropertyId;
      const response = await fetch(existingId ? `/api/properties/${existingId}` : "/api/properties", {
        method: existingId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(listingDraftPayloadFromFormData(formData, stepToRestore)),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        const message = typeof body.error === "string" ? body.error : "Failed to save property draft";
        showListingSaveFailure(response.status, message);
        if (!isListingIdentityBlock(response.status, message)) {
          setFeedback({ kind: "error", message });
        }
        return null;
      }

      const savedDraftId = propertyIdFromSaveResponse(body, existingId);
      if (!savedDraftId) throw new Error("The draft was saved without a property ID");
      setDraftPropertyId(savedDraftId);
      localStorage.setItem(draftStorageKey, savedDraftId);
      await persistListingDocuments(savedDraftId);

      const readResponse = await fetch(`/api/properties/${encodeURIComponent(savedDraftId)}`);
      const readBody = await readResponse.json().catch(() => ({}));
      if (!readResponse.ok || readBody?.property?.id !== savedDraftId || readBody.property.status !== "draft") {
        throw new Error("The saved draft could not be loaded for review");
      }
      const savedProperty = readBody.property as Record<string, unknown>;
      setServerDraft(savedProperty);
      return savedProperty;
    } catch (error) {
      setFeedback({
        kind: "error",
        message: error instanceof Error ? error.message : "Unable to save the draft. Please try again.",
      });
      return null;
    } finally {
      draftSaveInFlight.current = false;
      setIsDraftSaving(false);
    }
  };

  const nigerianStates = [
    "Abia",
    "Adamawa",
    "Akwa Ibom",
    "Anambra",
    "Bauchi",
    "Bayelsa",
    "Benue",
    "Borno",
    "Cross River",
    "Delta",
    "Ebonyi",
    "Edo",
    "Ekiti",
    "Enugu",
    "FCT",
    "Gombe",
    "Imo",
    "Jigawa",
    "Kaduna",
    "Kano",
    "Katsina",
    "Kebbi",
    "Kogi",
    "Kwara",
    "Lagos",
    "Nasarawa",
    "Niger",
    "Ogun",
    "Ondo",
    "Osun",
    "Oyo",
    "Plateau",
    "Rivers",
    "Sokoto",
    "Taraba",
    "Yobe",
    "Zamfara",
  ];

  const propertyTypes = [
    "Apartment",
    "Duplex",
    "Bungalow",
    "Boys Quarters (BQ)",
    "Self-contained",
    "Mini Flat",
    "Face-me-I-face-you",
    "Mansion",
    "Terrace",
    "Semi-detached",
    "Detached",
    "Penthouse",
  ];

  const infrastructureOptions = [
    "NEPA/Power Supply",
    "Inverter",
    "Solar Panels",
    "Borehole/Water Supply",
    "Water Tank",
    "Water Treatment System",
    "Internet Connectivity",
    "Good Road Network",
    "Road Accessibility",
    "Drainage System",
    "Street Lighting",
  ];

  const amenityOptions = [
    "Swimming Pool",
    "Gym",
    "Playground",
    "Garden",
    "Parking Spaces",
    "Generator",
    "Air Conditioning",
    "Furnished",
    "Balcony",
    "Elevator",
    "Built-in Kitchen",
    "Separate Kitchen",
  ];

  const securityOptions = [
    "Gated Community",
    "Security Post",
    "CCTV Surveillance",
    "Perimeter Fencing",
    "Security Guards",
    "Access Control",
  ];

  const bqTypes = [
    "self_contained",
    "room_and_parlor",
    "single_room",
    "multiple_rooms",
  ];

  const bqConditions = ["excellent", "good", "fair", "needs_renovation"];

  const buildingMaterials = [
    "concrete",
    "brick",
    "wood",
    "steel",
    "glass",
    "other",
  ];

  const roadAccessibilityOptions = ["all_year", "dry_season_only", "limited"];

  const kitchenTypes = ["built_in", "separate", "none"];

  const nextStep = async () => {
    if (currentStep >= totalSteps || isDraftSaving || isDraftRestoring) return;
    if (imageUpload.isUploading || documentUpload.isUploading) {
      setFeedback({ kind: "error", message: "Wait for file uploads to finish before continuing." });
      return;
    }
    const next = currentStep + 1;
    if (isCanonicalDraftFlow && !(await saveDraftToApi(next))) return;
    setCurrentStep(next);
  };

  const prevStep = async () => {
    if (currentStep <= 1 || isDraftSaving || isDraftRestoring) return;
    const previous = currentStep - 1;
    if (isCanonicalDraftFlow && !(await saveDraftToApi(previous))) return;
    setCurrentStep(previous);
  };

  const handleFormSubmit = async (isDraft = false) => {
    setFeedback(null);
    if (!isDraft && !hasConfirmedListingPin(confirmedPin, addressKey)) {
      setLocationPinError("Find and confirm a valid location pin for this address before publishing.");
      setCurrentStep(2);
      return;
    }

    if (isDraft) {
      if (isCanonicalDraftFlow) {
        const saved = await saveDraftToApi(currentStep);
        if (saved) setFeedback({ kind: "success", message: "Draft saved to your account." });
        return;
      }
      setIsDraftSaving(true);
      try {
        let listingIdForDocuments = draftPropertyId;
        if (onSaveDraft) {
          await onSaveDraft(formData);
        } else {
          const response = await fetch(
            draftPropertyId ? `/api/properties/${draftPropertyId}` : "/api/properties",
            {
              method: draftPropertyId ? "PUT" : "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(listingDraftPayloadFromFormData(formData, currentStep)),
            },
          );
          const body = await response.json().catch(() => ({}));
          if (!response.ok) {
            const message = typeof body.error === "string" ? body.error : "Failed to save property draft";
            if (isListingIdentityBlock(response.status, message)) {
              setIdentityOpen(true);
              return;
            }
            throw new Error(message);
          }

          const savedDraftId = propertyIdFromSaveResponse(body, draftPropertyId);
          if (!savedDraftId) throw new Error("The draft was saved without a property ID");
          listingIdForDocuments = savedDraftId;
          setDraftPropertyId(savedDraftId);
          if (draftStorageKey) localStorage.setItem(draftStorageKey, savedDraftId);
        }
        if (listingIdForDocuments) await persistListingDocuments(listingIdForDocuments);

        setFeedback({ kind: "success", message: "Draft saved." });
      } catch (error) {
        setFeedback({
          kind: "error",
          message: error instanceof Error ? error.message : "Unable to save the draft. Please try again.",
        });
      } finally {
        setIsDraftSaving(false);
      }
      return;
    }

    try {
      const validatedData = await submitForm(false);
      if (!validatedData) return;
      const { verification_status: _verificationStatus, ...listingData } = validatedData;
      const listingDetails = isCanonicalDraftFlow
        ? {
            metadata: listingWizardMetadataFromFormData(formData, totalSteps),
            amenities: formData.amenities,
            features: {
              infrastructure: formData.infrastructure,
              security: formData.security,
            },
          }
        : {};
      const submitPayload = {
        ...listingData,
        ...listingDetails,
        status: "pending_ml_validation",
      };

      let newPropertyId = draftPropertyId;
      if (isCanonicalDraftFlow) {
        // Persist the current step as a draft first. The validation job must start only
        // after media and document metadata have been attached to the listing.
        const savedDraft = await saveDraftToApi(currentStep);
        if (!savedDraft || typeof savedDraft.id !== "string") return;
        newPropertyId = savedDraft.id;
      } else if (!newPropertyId) {
        const draftResponse = await fetch("/api/properties", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...listingData,
            ...listingDetails,
            status: "draft",
          }),
        });
        const draftBody = await draftResponse.json().catch(() => ({}));
        if (!draftResponse.ok) {
          const message = typeof draftBody.error === "string" ? draftBody.error : "Failed to prepare listing draft";
          if (isListingIdentityBlock(draftResponse.status, message)) {
            setIdentityOpen(true);
            return;
          }
          throw new Error(message);
        }
        newPropertyId = propertyIdFromSaveResponse(draftBody, undefined) ?? undefined;
        if (newPropertyId) {
          setDraftPropertyId(newPropertyId);
          if (draftStorageKey) localStorage.setItem(draftStorageKey, newPropertyId);
        }
      }

      if (!newPropertyId) throw new Error("Save the listing draft before submitting it");

      const mediaErrors: string[] = [];
      const mediaItems = formData.images.map((url, index) => ({
        url,
        fileName:
          imageUpload.files.find((uploadedFile) => uploadedFile.publicUrl === url)?.file.name ??
          url.split("/").pop() ??
          `Property image ${index + 1}`,
      }));
      for (const [index, mediaItem] of mediaItems.entries()) {
        if (!mediaItem.url) continue;
        try {
          const mediaResponse = await fetch(`/api/properties/${newPropertyId}/media`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              media_url: mediaItem.url,
              file_name: mediaItem.fileName,
              media_type: "image",
              is_featured: index === 0,
            }),
          });
          if (!mediaResponse.ok) {
            const body = await mediaResponse.json().catch(() => ({}));
            mediaErrors.push(`${mediaItem.fileName}: ${body.error || "Failed to record media"}`);
          }
        } catch (error) {
          mediaErrors.push(`${mediaItem.fileName}: ${error instanceof Error ? error.message : "Unknown error"}`);
        }
      }

      if (!isCanonicalDraftFlow) await persistListingDocuments(newPropertyId);
      if (mediaErrors.length) throw new Error(mediaErrors.join("; "));

      const idempotencyStorageKey = draftStorageKey
        ? `${draftStorageKey}:submit:${newPropertyId}`
        : null;
      const idempotencyKey = (idempotencyStorageKey && localStorage.getItem(idempotencyStorageKey)) || crypto.randomUUID();
      if (idempotencyStorageKey) localStorage.setItem(idempotencyStorageKey, idempotencyKey);

      const propertyResponse = await fetch(`/api/properties/${newPropertyId}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify(submitPayload),
      });
      const responseBody = await propertyResponse.json().catch(() => ({}));
      if (!propertyResponse.ok) {
        const message = typeof responseBody.error === "string" ? responseBody.error : "Failed to publish property";
        if (isListingIdentityBlock(propertyResponse.status, message)) {
          setIdentityOpen(true);
          return;
        }
        throw new Error(message);
      }

      if (onSubmit) await onSubmit(validatedData);
      if (draftStorageKey) localStorage.removeItem(draftStorageKey);
      if (idempotencyStorageKey) localStorage.removeItem(idempotencyStorageKey);
      setIsPublished(true);
      setFeedback({ kind: "success", message: "Listing submitted. It is pending review before publication." });
    } catch (error) {
      console.error("Property submission error:", error);
      setFeedback({
        kind: "error",
        message: error instanceof Error ? `Failed to publish property: ${error.message}` : "Failed to publish property.",
      });
    }
  };

  const renderStepContent = () => {
    switch (currentStep) {
      case 1:
        return (
          <div className="space-y-6">
            <h3 className="text-xl font-heading font-semibold">
              Basic Property Details
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="md:col-span-2">
                <label className="block text-sm font-medium mb-2">
                  Property Title *
                </label>
                <input
                  type="text"
                  value={formData.title}
                  onChange={(e) => handleInputChange("title", e.target.value)}
                  placeholder="e.g. Modern 3BR Apartment in Lekki Phase 1"
                  className="w-full p-3 border border-input rounded-lg bg-background focus:ring-2 focus:ring-ring"
                  required
                />
                <p className="text-xs text-muted-foreground mt-1">
                  Make it descriptive and appealing
                </p>
                {errors.title && (
                  <p className="text-xs text-destructive mt-1">{errors.title}</p>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium mb-2">
                  Property Type *
                </label>
                <select
                  value={formData.propertyType}
                  onChange={(e) =>
                    handleInputChange("propertyType", e.target.value)
                  }
                  className="w-full p-3 border border-input rounded-lg bg-background"
                  required
                >
                  <option value="">Select property type</option>
                  {propertyTypes.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium mb-2">
                  Purpose *
                </label>
                <select
                  value={formData.purpose}
                  onChange={(e) => handleInputChange("purpose", e.target.value)}
                  className="w-full p-3 border border-input rounded-lg bg-background"
                  required
                >
                  <option value="rent">For Rent</option>
                  <option value="sale">For Sale</option>
                  <option value="lease">For Lease</option>
                  <option value="shortlet">Short Let</option>
                  <option value="location">Location Only</option>
                </select>
              </div>

              <div className="md:col-span-2">
                <label className="block text-sm font-medium mb-2">
                  Property Description *
                </label>
                <textarea
                  value={formData.description}
                  onChange={(e) =>
                    handleInputChange("description", e.target.value)
                  }
                  placeholder="Describe the property, neighborhood, and special features..."
                  rows={4}
                  className="w-full p-3 border border-input rounded-lg bg-background focus:ring-2 focus:ring-ring resize-none"
                  required
                />
                {errors.description && (
                  <p className="text-xs text-destructive mt-1">{errors.description}</p>
                )}
              </div>
            </div>

            {errors._form && (
              <div className="p-4 bg-destructive/10 border border-destructive rounded-lg">
                <p className="text-sm text-destructive">{errors._form}</p>
              </div>
            )}
          </div>
        );

      case 2: {
        const selectedLga = findNipostPlace(nipostLgas, formData.lga);
        return (
          <div className="space-y-6">
            <h3 className="text-xl font-heading font-semibold">
              Location Details
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label className="block text-sm font-medium mb-2">
                  State *
                </label>
                <select
                  value={formData.state}
                  onChange={(e) => {
                    handleLocationChange("state", e.target.value);
                    handleInputChange("lga", "");
                  }}
                  className="w-full p-3 border border-input rounded-lg bg-background"
                  required
                >
                  <option value="">Select state</option>
                  {nigerianStates.map((state) => (
                    <option key={state} value={state}>
                      {state}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium mb-2">LGA *</label>
                {nipostLgas.length > 0 ? (
                  <select
                    value={formData.lga}
                    onChange={(e) => handleLocationChange("lga", e.target.value)}
                    className="w-full p-3 border border-input rounded-lg bg-background"
                    required
                  >
                    <option value="">Select the local government</option>
                    {nipostLgas.map((lga) => (
                      <option key={lga.code} value={nipostPlaceValue(lga)}>
                        {nipostPlaceValue(lga)}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={formData.lga}
                    onChange={(e) => handleLocationChange("lga", e.target.value)}
                    placeholder="Local Government Area"
                    className="w-full p-3 border border-input rounded-lg bg-background focus:ring-2 focus:ring-ring"
                    required
                  />
                )}
                {nipostState && selectedLga?.code && (
                  <p className="text-xs text-muted-foreground mt-1">
                    NIPOST register: {nipostAreaLabel({ code: nipostState.stateCode, name: nipostState.stateName }, selectedLga)}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium mb-2">
                  Area/District *
                </label>
                <input
                  type="text"
                  value={formData.area}
                  onChange={(e) => handleLocationChange("area", e.target.value)}
                  placeholder="e.g. Lekki Phase 1, Victoria Island"
                  className="w-full p-3 border border-input rounded-lg bg-background focus:ring-2 focus:ring-ring"
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-2">
                  Street Address
                </label>
                <input
                  type="text"
                  value={formData.address}
                  onChange={(e) => handleLocationChange("address", e.target.value)}
                  placeholder="Street name and number"
                  className="w-full p-3 border border-input rounded-lg bg-background focus:ring-2 focus:ring-ring"
                />
              </div>

              <div className="md:col-span-2 space-y-2">
                <ListingLocationPinControl
                  query={locationQuery}
                  addressKey={addressKey}
                  confirmedPin={confirmedPin}
                  onConfirm={(pin) => {
                    setConfirmedPin(pin);
                    setLocationPinError(null);
                    handleInputChange("coordinates", {
                      lat: String(pin.latitude),
                      lng: String(pin.longitude),
                    });
                  }}
                />
                {locationPinError && <p className="text-sm text-destructive" role="alert">{locationPinError}</p>}
              </div>
            </div>
          </div>
        );
      }

      case 3:
        return (
          <div className="space-y-6">
            <h3 className="text-xl font-heading font-semibold">
              Property Specifications
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div>
                <label className="block text-sm font-medium mb-2">
                  Bedrooms
                </label>
                <select
                  value={formData.bedrooms}
                  onChange={(e) =>
                    handleInputChange("bedrooms", e.target.value)
                  }
                  className="w-full p-3 border border-input rounded-lg bg-background"
                >
                  <option value="">Select</option>
                  <option value="0">Studio</option>
                  <option value="1">1 Bedroom</option>
                  <option value="2">2 Bedrooms</option>
                  <option value="3">3 Bedrooms</option>
                  <option value="4">4 Bedrooms</option>
                  <option value="5">5+ Bedrooms</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium mb-2">
                  Bathrooms
                </label>
                <select
                  value={formData.bathrooms}
                  onChange={(e) =>
                    handleInputChange("bathrooms", e.target.value)
                  }
                  className="w-full p-3 border border-input rounded-lg bg-background"
                >
                  <option value="">Select</option>
                  <option value="1">1 Bathroom</option>
                  <option value="2">2 Bathrooms</option>
                  <option value="3">3 Bathrooms</option>
                  <option value="4">4+ Bathrooms</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium mb-2">
                  Toilets
                </label>
                <select
                  value={formData.toilets}
                  onChange={(e) => handleInputChange("toilets", e.target.value)}
                  className="w-full p-3 border border-input rounded-lg bg-background"
                >
                  <option value="">Select</option>
                  <option value="1">1 Toilet</option>
                  <option value="2">2 Toilets</option>
                  <option value="3">3 Toilets</option>
                  <option value="4">4+ Toilets</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium mb-2">
                  Property Size
                </label>
                <input
                  type="text"
                  value={formData.size}
                  onChange={(e) => handleInputChange("size", e.target.value)}
                  placeholder="e.g. 120 sqm"
                  className="w-full p-3 border border-input rounded-lg bg-background focus:ring-2 focus:ring-ring"
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-2">
                  Year Built
                </label>
                <input
                  type="number"
                  value={formData.yearBuilt}
                  onChange={(e) =>
                    handleInputChange("yearBuilt", e.target.value)
                  }
                  placeholder="e.g. 2020"
                  min="1950"
                  max={new Date().getFullYear()}
                  className="w-full p-3 border border-input rounded-lg bg-background focus:ring-2 focus:ring-ring"
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-2">
                  Number of Floors
                </label>
                <input
                  type="number"
                  value={formData.floors}
                  onChange={(e) => handleInputChange("floors", e.target.value)}
                  placeholder="e.g. 2"
                  min="1"
                  className="w-full p-3 border border-input rounded-lg bg-background focus:ring-2 focus:ring-ring"
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-2">
                  Building Material
                </label>
                <select
                  value={formData.buildingMaterial}
                  onChange={(e) =>
                    handleInputChange("buildingMaterial", e.target.value)
                  }
                  className="w-full p-3 border border-input rounded-lg bg-background"
                >
                  <option value="">Select material</option>
                  {buildingMaterials.map((material) => (
                    <option key={material} value={material}>
                      {material.charAt(0).toUpperCase() + material.slice(1)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium mb-2">
                  Year Renovated
                </label>
                <input
                  type="number"
                  value={formData.yearRenovated}
                  onChange={(e) =>
                    handleInputChange("yearRenovated", e.target.value)
                  }
                  placeholder="e.g. 2022"
                  min="1950"
                  max={new Date().getFullYear()}
                  className="w-full p-3 border border-input rounded-lg bg-background focus:ring-2 focus:ring-ring"
                />
              </div>
            </div>

            {/* Nigerian-Specific Features */}
            <div className="space-y-4">
              <h4 className="text-lg font-heading font-medium">
                Nigerian Property Features
              </h4>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={formData.hasBQ}
                    onChange={(e) =>
                      handleInputChange("hasBQ", e.target.checked)
                    }
                    className="rounded border-input"
                  />
                  <span className="text-sm">Has Boys Quarters (BQ)</span>
                </label>

                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={formData.hasNEPA}
                    onChange={(e) =>
                      handleInputChange("hasNEPA", e.target.checked)
                    }
                    className="rounded border-input"
                  />
                  <span className="text-sm">NEPA/Power Supply</span>
                </label>

                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={formData.hasInverter}
                    onChange={(e) =>
                      handleInputChange("hasInverter", e.target.checked)
                    }
                    className="rounded border-input"
                  />
                  <span className="text-sm">Inverter</span>
                </label>

                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={formData.hasSolarPanels}
                    onChange={(e) =>
                      handleInputChange("hasSolarPanels", e.target.checked)
                    }
                    className="rounded border-input"
                  />
                  <span className="text-sm">Solar Panels</span>
                </label>

                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={formData.hasWater}
                    onChange={(e) =>
                      handleInputChange("hasWater", e.target.checked)
                    }
                    className="rounded border-input"
                  />
                  <span className="text-sm">Water Supply</span>
                </label>

                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={formData.hasWaterTreatment}
                    onChange={(e) =>
                      handleInputChange("hasWaterTreatment", e.target.checked)
                    }
                    className="rounded border-input"
                  />
                  <span className="text-sm">Water Treatment</span>
                </label>

                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={formData.isGated}
                    onChange={(e) =>
                      handleInputChange("isGated", e.target.checked)
                    }
                    className="rounded border-input"
                  />
                  <span className="text-sm">Gated Community</span>
                </label>

                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={formData.hasGoodRoads}
                    onChange={(e) =>
                      handleInputChange("hasGoodRoads", e.target.checked)
                    }
                    className="rounded border-input"
                  />
                  <span className="text-sm">Good Road Network</span>
                </label>
              </div>

              {/* Boys Quarters Details */}
              {formData.hasBQ && (
                <div className="space-y-4 border-t pt-4">
                  <h5 className="text-md font-heading font-medium">
                    Boys Quarters Details
                  </h5>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-sm font-medium mb-2">
                        BQ Type
                      </label>
                      <select
                        value={formData.bqType}
                        onChange={(e) =>
                          handleInputChange("bqType", e.target.value)
                        }
                        className="w-full p-3 border border-input rounded-lg bg-background"
                      >
                        <option value="">Select type</option>
                        {bqTypes.map((type) => (
                          <option key={type} value={type}>
                            {type
                              .replace("_", " ")
                              .replace(/\b\w/g, (l) => l.toUpperCase())}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-sm font-medium mb-2">
                        BQ Bathrooms
                      </label>
                      <input
                        type="number"
                        value={formData.bqBathrooms}
                        onChange={(e) =>
                          handleInputChange("bqBathrooms", e.target.value)
                        }
                        placeholder="e.g. 1"
                        min="0"
                        className="w-full p-3 border border-input rounded-lg bg-background focus:ring-2 focus:ring-ring"
                      />
                    </div>

                    <div>
                      <label className="block text-sm font-medium mb-2">
                        BQ Condition
                      </label>
                      <select
                        value={formData.bqCondition}
                        onChange={(e) =>
                          handleInputChange("bqCondition", e.target.value)
                        }
                        className="w-full p-3 border border-input rounded-lg bg-background"
                      >
                        <option value="">Select condition</option>
                        {bqConditions.map((condition) => (
                          <option key={condition} value={condition}>
                            {condition.charAt(0).toUpperCase() +
                              condition.slice(1).replace("_", " ")}
                          </option>
                        ))}
                      </select>
                    </div>

                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={formData.bqKitchen}
                        onChange={(e) =>
                          handleInputChange("bqKitchen", e.target.checked)
                        }
                        className="rounded border-input"
                      />
                      <span className="text-sm">BQ Kitchen</span>
                    </label>

                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={formData.bqSeparateEntrance}
                        onChange={(e) =>
                          handleInputChange(
                            "bqSeparateEntrance",
                            e.target.checked,
                          )
                        }
                        className="rounded border-input"
                      />
                      <span className="text-sm">Separate Entrance</span>
                    </label>
                  </div>
                </div>
              )}

              {/* Additional Details */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-sm font-medium mb-2">
                    Water Tank Capacity (Liters)
                  </label>
                  <input
                    type="number"
                    value={formData.waterTankCapacity}
                    onChange={(e) =>
                      handleInputChange("waterTankCapacity", e.target.value)
                    }
                    placeholder="e.g. 2000"
                    min="0"
                    className="w-full p-3 border border-input rounded-lg bg-background focus:ring-2 focus:ring-ring"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium mb-2">
                    Parking Spaces
                  </label>
                  <input
                    type="number"
                    value={formData.parkingSpaces}
                    onChange={(e) =>
                      handleInputChange("parkingSpaces", e.target.value)
                    }
                    placeholder="e.g. 2"
                    min="0"
                    className="w-full p-3 border border-input rounded-lg bg-background focus:ring-2 focus:ring-ring"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium mb-2">
                    Kitchen Type
                  </label>
                  <select
                    value={formData.kitchenType}
                    onChange={(e) =>
                      handleInputChange("kitchenType", e.target.value)
                    }
                    className="w-full p-3 border border-input rounded-lg bg-background"
                  >
                    <option value="">Select type</option>
                    {kitchenTypes.map((type) => (
                      <option key={type} value={type}>
                        {type
                          .replace("_", " ")
                          .replace(/\b\w/g, (l) => l.toUpperCase())}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          </div>
        );

      case 4:
        return (
          <div className="space-y-6">
            <h3 className="text-xl font-heading font-semibold">
              Pricing Information
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label className="block text-sm font-medium mb-2">
                  {formData.purpose === "rent" ? "Annual Rent" : "Sale Price"}{" "}
                  (₦) *
                </label>
                <input
                  type="text"
                  value={formData.price}
                  onChange={(e) => handleInputChange("price", e.target.value)}
                  placeholder="e.g. 2,500,000"
                  className="w-full p-3 border border-input rounded-lg bg-background focus:ring-2 focus:ring-ring"
                  required
                />
              </div>

              {formData.purpose === "rent" && (
                <>
                  <div>
                    <label className="block text-sm font-medium mb-2">
                      Service Charge (₦/year)
                    </label>
                    <input
                      type="text"
                      value={formData.serviceCharge}
                      onChange={(e) =>
                        handleInputChange("serviceCharge", e.target.value)
                      }
                      placeholder="e.g. 300,000"
                      className="w-full p-3 border border-input rounded-lg bg-background focus:ring-2 focus:ring-ring"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium mb-2">
                      Caution Fee (₦)
                    </label>
                    <input
                      type="text"
                      value={formData.cautionFee}
                      onChange={(e) =>
                        handleInputChange("cautionFee", e.target.value)
                      }
                      placeholder="e.g. 500,000"
                      className="w-full p-3 border border-input rounded-lg bg-background focus:ring-2 focus:ring-ring"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium mb-2">
                      Legal Fee (₦)
                    </label>
                    <input
                      type="text"
                      value={formData.legalFee}
                      onChange={(e) =>
                        handleInputChange("legalFee", e.target.value)
                      }
                      placeholder="e.g. 200,000"
                      className="w-full p-3 border border-input rounded-lg bg-background focus:ring-2 focus:ring-ring"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium mb-2">
                      Agent Fee (₦)
                    </label>
                    <input
                      type="text"
                      value={formData.agentFee}
                      onChange={(e) =>
                        handleInputChange("agentFee", e.target.value)
                      }
                      placeholder="e.g. 300,000"
                      className="w-full p-3 border border-input rounded-lg bg-background focus:ring-2 focus:ring-ring"
                    />
                  </div>
                </>
              )}
            </div>

            <div className="bg-muted p-4 rounded-lg">
              <h4 className="font-medium mb-2">Total Initial Payment</h4>
              <div className="text-2xl font-bold text-brand-violet">
                ₦
                {(
                  parseInt(formData.price.replace(/,/g, "") || "0") +
                  parseInt(formData.cautionFee.replace(/,/g, "") || "0") +
                  parseInt(formData.legalFee.replace(/,/g, "") || "0") +
                  parseInt(formData.agentFee.replace(/,/g, "") || "0")
                ).toLocaleString()}
              </div>
              <p className="text-sm text-muted-foreground">
                {formData.purpose === "rent"
                  ? "First year payment"
                  : "Purchase price"}
              </p>
            </div>
          </div>
        );

      case 5:
        return (
          <div className="space-y-6">
            <h3 className="text-xl font-heading font-semibold">
              Features & Amenities
            </h3>

            <div className="space-y-6">
              <div>
                <h4 className="text-lg font-heading font-medium mb-4">
                  Infrastructure
                </h4>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                  {infrastructureOptions.map((option) => (
                    <label key={option} className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={formData.infrastructure.includes(option)}
                        onChange={() =>
                          handleArrayToggle("infrastructure", option)
                        }
                        className="rounded border-input"
                      />
                      <span className="text-sm">{option}</span>
                    </label>
                  ))}
                </div>

                {/* Road Accessibility */}
                <div className="mt-4">
                  <label className="block text-sm font-medium mb-2">
                    Road Accessibility
                  </label>
                  <select
                    value={formData.roadAccessibility}
                    onChange={(e) =>
                      handleInputChange("roadAccessibility", e.target.value)
                    }
                    className="w-full p-3 border border-input rounded-lg bg-background"
                  >
                    <option value="">Select accessibility</option>
                    {roadAccessibilityOptions.map((option) => (
                      <option key={option} value={option}>
                        {option
                          .replace("_", " ")
                          .replace(/\b\w/g, (l) => l.toUpperCase())}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <h4 className="text-lg font-heading font-medium mb-4">
                  Amenities
                </h4>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                  {amenityOptions.map((option) => (
                    <label key={option} className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={formData.amenities.includes(option)}
                        onChange={() => handleArrayToggle("amenities", option)}
                        className="rounded border-input"
                      />
                      <span className="text-sm">{option}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <h4 className="text-lg font-heading font-medium mb-4">
                  Security Features
                </h4>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                  {securityOptions.map((option) => (
                    <label key={option} className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={formData.security.includes(option)}
                        onChange={() => handleArrayToggle("security", option)}
                        className="rounded border-input"
                      />
                      <span className="text-sm">{option}</span>
                    </label>
                  ))}
                </div>

                {/* Security Details */}
                <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-sm font-medium mb-2">
                      Security Hours
                    </label>
                    <select
                      value={formData.securityHours}
                      onChange={(e) =>
                        handleInputChange("securityHours", e.target.value)
                      }
                      className="w-full p-3 border border-input rounded-lg bg-background"
                    >
                      <option value="">Select hours</option>
                      <option value="24/7">24/7</option>
                      <option value="day_only">Day Only</option>
                      <option value="night_only">Night Only</option>
                      <option value="none">None</option>
                    </select>
                  </div>

                  <label className="flex items-center gap-2 md:col-span-1">
                    <input
                      type="checkbox"
                      checked={formData.hasSecurityLevy}
                      onChange={(e) =>
                        handleInputChange("hasSecurityLevy", e.target.checked)
                      }
                      className="rounded border-input"
                    />
                    <span className="text-sm">Security Levy</span>
                  </label>

                  {formData.hasSecurityLevy && (
                    <div>
                      <label className="block text-sm font-medium mb-2">
                        Levy Amount (₦)
                      </label>
                      <input
                        type="text"
                        value={formData.securityLevyAmount}
                        onChange={(e) =>
                          handleInputChange(
                            "securityLevyAmount",
                            e.target.value,
                          )
                        }
                        placeholder="e.g. 50000"
                        className="w-full p-3 border border-input rounded-lg bg-background focus:ring-2 focus:ring-ring"
                      />
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        );

      case 6:
        return (
          <div className="space-y-6">
            <h3 className="text-xl font-heading font-semibold">
              Images & Documents
            </h3>

            <div className="space-y-6">
              <div>
                <h4 className="text-lg font-heading font-medium mb-4">
                  Property Images *
                </h4>
                <div className="border-2 border-dashed border-border rounded-lg p-8 text-center">
                  <div className="text-4xl mb-4">📸</div>
                  <p className="text-lg font-medium mb-2">
                    Upload Property Photos
                  </p>
                  <p className="text-sm text-muted-foreground mb-4">
                    Upload high-quality images of your property. First image
                    will be the cover photo.
                  </p>
                  <input
                    type="file"
                    id="image-upload"
                    multiple
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => {
                      if (e.target.files) {
                        imageUpload.uploadFiles(e.target.files);
                      }
                    }}
                    className="hidden"
                  />
                  <RealEstButton
                    variant="tertiary"
                    onClick={() => document.getElementById('image-upload')?.click()}
                    isLoading={imageUpload.isUploading}
                  >
                    {imageUpload.isUploading ? 'Uploading...' : 'Choose Files'}
                  </RealEstButton>
                  <p className="text-xs text-muted-foreground mt-2">
                    Accepted formats: JPG, PNG, WebP. Max 10MB per image.
                  </p>
                </div>

                {/* Display image URLs restored from or saved to the server draft. */}
                {formData.images.length > 0 && (
                  <div className="mt-4 grid grid-cols-3 gap-4">
                    {formData.images.map((url, index) => (
                      <div key={`${url}-${index}`} className="relative group">
                        <img
                          src={url}
                          alt={`Property image ${index + 1}`}
                          className="w-full h-32 object-cover rounded-lg"
                        />
                        <button
                          onClick={() => {
                            const uploadedIndex = imageUpload.files.findIndex((file) => file.publicUrl === url);
                            if (uploadedIndex >= 0) imageUpload.removeFile(uploadedIndex);
                            handleInputChange("images", formData.images.filter((image) => image !== url));
                          }}
                          className="absolute top-2 right-2 bg-destructive text-destructive-foreground rounded-full p-1 opacity-0 group-hover:opacity-100 transition-opacity"
                          aria-label={`Remove property image ${index + 1}`}
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {/* Display image upload errors */}
                {imageUpload.errors.length > 0 && (
                  <div className="mt-4 p-3 bg-destructive/10 border border-destructive rounded-lg">
                    {imageUpload.errors.map((error, index) => (
                      <p key={index} className="text-sm text-destructive">
                        {error}
                      </p>
                    ))}
                  </div>
                )}

                {errors.images && (
                  <p className="text-xs text-destructive mt-2">{errors.images}</p>
                )}
              </div>

              <div>
                <h4 className="text-lg font-heading font-medium mb-4">
                  Documents (Optional)
                </h4>
                <div className="border-2 border-dashed border-border rounded-lg p-8 text-center">
                  <div className="text-4xl mb-4">📄</div>
                  <p className="text-lg font-medium mb-2">
                    Upload Property Documents
                  </p>
                  <p className="text-sm text-muted-foreground mb-4">
                    Certificate of Occupancy, Survey Plan, Building Plan, etc.
                  </p>
                  <input
                    type="file"
                    id="document-upload"
                    multiple
                    accept=".pdf,.doc,.docx"
                    onChange={(e) => {
                      const files = Array.from(e.target.files ?? []);
                      void documentUpload.uploadFiles(files);
                      e.target.value = "";
                    }}
                    disabled={!draftPropertyId || documentUpload.isUploading}
                    className="hidden"
                  />
                  <RealEstButton
                    variant="tertiary"
                    onClick={() => document.getElementById('document-upload')?.click()}
                    isLoading={documentUpload.isUploading}
                    disabled={!draftPropertyId || documentUpload.isUploading}
                  >
                    {documentUpload.isUploading ? 'Uploading...' : 'Choose Documents'}
                  </RealEstButton>
                  {!draftPropertyId && (
                    <p className="mt-3 text-xs text-muted-foreground" role="status">
                      Save this listing draft before uploading property papers.
                    </p>
                  )}
                  <p className="text-xs text-muted-foreground mt-2">
                    Accepted formats: PDF, DOC, DOCX. Max 5MB per document.
                  </p>
                </div>

                {/* Draft and uploaded papers share the same listing-scoped metadata flow. */}
                {formData.documents.length > 0 && (
                  <div className="mt-4 space-y-2">
                    {formData.documents.map((document, index) => {
                      const item = documentFromDraft(document, index);
                      if (!item) return null;
                      const uploadedFile = documentUpload.files.find((file) => file.publicUrl === item.url);
                      const selectedType = documentTypes.get(item.url) ?? item.documentType ?? "";
                      return (
                        <div key={item.url} className="grid gap-3 rounded-lg bg-muted p-3 sm:grid-cols-[minmax(0,1fr)_minmax(12rem,16rem)_auto] sm:items-center">
                          <div className="min-w-0">
                            <a href={item.url} target="_blank" rel="noreferrer" className="break-all text-sm font-medium underline">
                              📄 {item.name}
                            </a>
                            {uploadedFile?.isUploading && <p className="text-xs text-muted-foreground">Uploading…</p>}
                            {item.fileSize && <p className="text-xs text-muted-foreground">{item.fileSize.toLocaleString()} bytes</p>}
                          </div>
                          <div>
                            <label className="sr-only" htmlFor={`property-document-type-${index}`}>
                              Document type for {item.name}
                            </label>
                            <select
                              id={`property-document-type-${index}`}
                              value={selectedType}
                              onChange={(event) => {
                                const value = event.target.value as PropertyDocumentType | "";
                                setDocumentTypes((current) => new Map(current).set(item.url, value));
                              }}
                              required
                              className="w-full rounded-md border border-input bg-background px-2 py-2 text-sm"
                            >
                              <option value="">Choose paper type</option>
                              {PROPERTY_DOCUMENT_TYPES.map((option) => (
                                <option key={option.value} value={option.value}>{option.label}</option>
                              ))}
                            </select>
                          </div>
                          {persistedDocumentUrls.has(item.url) ? (
                            <span className="text-xs text-muted-foreground">
                              {item.documentType === selectedType ? "Saved to listing" : "Type change saves with draft"}
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                const uploadedIndex = documentUpload.files.findIndex((file) => file.publicUrl === item.url);
                                if (uploadedIndex >= 0) documentUpload.removeFile(uploadedIndex);
                                handleInputChange("documents", formData.documents.filter((_, documentIndex) => documentIndex !== index));
                                setDocumentTypes((current) => {
                                  const next = new Map(current);
                                  next.delete(item.url);
                                  return next;
                                });
                                documentUpload.clearErrors();
                              }}
                              className="text-sm text-destructive hover:text-destructive/80"
                              aria-label={`Remove ${item.name}`}
                            >
                              Remove
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {documentUpload.files.some((file) => file.error) && (
                  <div className="mt-4 space-y-2">
                    {documentUpload.files.map((file, index) => file.error ? (
                      <div key={`${file.file.name}-${index}`} className="flex items-center justify-between rounded-lg border border-destructive p-3">
                        <p className="text-sm text-destructive">{file.file.name}: {file.error}</p>
                        <button
                          type="button"
                          className="text-sm underline"
                          onClick={() => {
                            documentUpload.removeFile(index);
                            documentUpload.clearErrors();
                          }}
                        >
                          Remove failed upload
                        </button>
                      </div>
                    ) : null)}
                  </div>
                )}

                {/* Display document upload errors */}
                {documentUpload.errors.length > 0 && (
                  <div className="mt-4 p-3 bg-destructive/10 border border-destructive rounded-lg">
                    {documentUpload.errors.map((error, index) => (
                      <p key={index} className="text-sm text-destructive">
                        {error}
                      </p>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        );

      case 7: {
        const savedFormData = serverDraft ? listingFormDataFromDraft(serverDraft) : null;
        if (!savedFormData) {
          return (
            <div role="alert" className="space-y-2">
              <h3 className="text-xl font-heading font-semibold">Review listing</h3>
              <p>The saved draft could not be loaded. Go back and save again before publishing.</p>
            </div>
          );
        }

        const sections: Array<{ title: string; rows: Array<[string, unknown]> }> = [
          {
            title: "Listing",
            rows: [
              ["Title", savedFormData.title],
              ["Property type", savedFormData.propertyType],
              ["Purpose", savedFormData.purpose],
              ["Description", savedFormData.description],
              ["Price", savedFormData.price ? `₦${savedFormData.price}` : ""],
            ],
          },
          {
            title: "Location",
            rows: [
              ["State", savedFormData.state],
              ["LGA", savedFormData.lga],
              ["Area", savedFormData.area],
              ["Address", savedFormData.address],
              ["Coordinates", savedFormData.coordinates],
            ],
          },
          {
            title: "Property details",
            rows: [
              ["Bedrooms", savedFormData.bedrooms],
              ["Bathrooms", savedFormData.bathrooms],
              ["Toilets", savedFormData.toilets],
              ["Size", savedFormData.size],
              ["Year built", savedFormData.yearBuilt],
              ["Floors", savedFormData.floors],
              ["Building material", savedFormData.buildingMaterial],
              ["Year renovated", savedFormData.yearRenovated],
              ["Service charge", savedFormData.serviceCharge],
              ["Caution fee", savedFormData.cautionFee],
              ["Legal fee", savedFormData.legalFee],
              ["Agent fee", savedFormData.agentFee],
            ],
          },
          {
            title: "Features and amenities",
            rows: [
              ["Infrastructure", savedFormData.infrastructure],
              ["Amenities", savedFormData.amenities],
              ["Security", savedFormData.security],
              ["Boys’ quarters", savedFormData.hasBQ],
              ["Power", savedFormData.nepaStatus],
              ["Water source", savedFormData.waterSource],
              ["Internet", savedFormData.internetType],
            ],
          },
        ];

        const savedImages = Array.isArray(savedFormData.images) ? savedFormData.images : [];
        const savedDocuments = Array.isArray(savedFormData.documents)
          ? savedFormData.documents
              .map((document, index) => documentFromDraft(document, index))
              .filter((document): document is { url: string; name: string } => document !== null)
          : [];

        return (
          <div className="space-y-6">
            <div>
              <h3 className="text-xl font-heading font-semibold">Review listing</h3>
              <p className="mt-1 text-sm text-muted-foreground">Review the draft saved to your account before publishing.</p>
            </div>
            {sections.map((section) => (
              <section key={section.title} className="rounded-lg border border-border p-4">
                <h4 className="mb-3 font-semibold">{section.title}</h4>
                <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {section.rows.map(([label, value]) => (
                    <div key={label}>
                      <dt className="text-xs text-muted-foreground">{label}</dt>
                      <dd className="mt-1 break-words text-sm">{reviewValue(value)}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))}
            <section className="rounded-lg border border-border p-4">
              <h4 className="mb-3 font-semibold">Images and documents</h4>
              <p className="text-sm">{savedImages.length} image{savedImages.length === 1 ? "" : "s"}</p>
              {savedImages.length > 0 && (
                <ul className="mt-2 list-inside list-disc text-sm">
                  {savedImages.map((url, index) => (
                    <li key={`${url}-${index}`}><a href={url} target="_blank" rel="noreferrer" className="underline">Image {index + 1}</a></li>
                  ))}
                </ul>
              )}
              <p className="mt-3 text-sm">{savedDocuments.length} document{savedDocuments.length === 1 ? "" : "s"}</p>
              {savedDocuments.length > 0 && (
                <ul className="mt-2 list-inside list-disc text-sm">
                  {savedDocuments.map((document) => (
                    <li key={document.url}><a href={document.url} target="_blank" rel="noreferrer" className="underline">{document.name}</a></li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        );
      }

      default:
        return null;
    }
  };

  if (isDraftRestoring) {
    return (
      <div className={cn("mx-auto max-w-4xl rounded-lg border border-border p-8 text-center", className)} role="status" aria-live="polite">
        <LoadingSpinner size="md" />
        <p className="mt-3 text-sm text-muted-foreground">Restoring your saved listing draft…</p>
      </div>
    );
  }

  return (
    <div className={cn("max-w-4xl mx-auto", className)}>
      {/* Progress Header */}
      <div className="mb-8">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-3xl font-heading font-bold">
            List Your Property
          </h2>
          <div className="flex items-center gap-2">
            <ProgressRing
              value={(currentStep / totalSteps) * 100}
              size="md"
              color="violet"
              showValue
            />
            <span className="text-sm text-muted-foreground">
              Step {currentStep} of {totalSteps}
            </span>
          </div>
        </div>

        {/* Step Indicators */}
        <div className="flex items-center gap-4 mb-6">
          {Array.from({ length: totalSteps }, (_, i) => (
            <div key={i} className="flex items-center">
              <div
                className={cn(
                  "w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold transition-all",
                  i + 1 <= currentStep
                    ? "bg-brand-violet text-white"
                    : "bg-muted text-muted-foreground",
                )}
              >
                {i + 1}
              </div>
              {i < totalSteps - 1 && (
                <div
                  className={cn(
                    "w-12 h-1 mx-2 rounded transition-all",
                    i + 1 < currentStep ? "bg-brand-violet" : "bg-muted",
                  )}
                />
              )}
            </div>
          ))}
        </div>
      </div>

      {feedback && (
        <div
          className={cn(
            "mb-6 rounded-lg border p-4 text-sm",
            feedback.kind === "success"
              ? "border-emerald-600/40 bg-emerald-600/10 text-foreground"
              : "border-destructive/40 bg-destructive/10 text-destructive",
          )}
          role={feedback.kind === "error" ? "alert" : "status"}
          aria-live={feedback.kind === "error" ? "assertive" : "polite"}
        >
          <p>{feedback.message}</p>
          {isPublished && role && (
            <Link
              className="mt-2 inline-block font-semibold underline"
              href={role === "agent" ? "/agent/properties" : "/owner/listings"}
            >
              View my listings
            </Link>
          )}
        </div>
      )}

      {/* Form Content */}
      <div className="bg-card border border-border rounded-xl p-8 mb-8">
        {renderStepContent()}
      </div>

      {/* Navigation Buttons */}
      <div className="flex items-center justify-between">
        <div>
          {currentStep > 1 && (
            <RealEstButton variant="tertiary" onClick={prevStep} disabled={isDraftSaving || isDraftRestoring}>
              ← Previous
            </RealEstButton>
          )}
        </div>

        <div className="flex items-center gap-4">
          <RealEstButton
            variant="ghost"
            onClick={() => handleFormSubmit(true)}
            isLoading={isSubmitting || isDraftSaving}
            disabled={isPublished || isDraftSaving || isDraftRestoring || imageUpload.isUploading || documentUpload.isUploading}
          >
            Save Draft
          </RealEstButton>

          {currentStep < totalSteps ? (
          <RealEstButton
            variant="neon"
            onClick={nextStep}
            isLoading={isCanonicalDraftFlow && isDraftSaving}
            disabled={isDraftSaving || isDraftRestoring || imageUpload.isUploading || documentUpload.isUploading}
          >
            {isDraftSaving ? "Saving draft..." : "Next →"}
            </RealEstButton>
          ) : (
            <RealEstButton
              variant="neon"
              onClick={() => handleFormSubmit(false)}
              isLoading={isSubmitting}
              disabled={isPublished || isDraftSaving || isDraftRestoring || (isCanonicalDraftFlow && !serverDraft) || (!isValid && !isSubmitting)}
            >
              {isSubmitting ? "Publishing..." : "Publish Listing"}
            </RealEstButton>
          )}
        </div>
      </div>

      <Dialog open={identityOpen} onOpenChange={setIdentityOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Your identity is not verified yet</DialogTitle>
            <DialogDescription>
              Youverify has to approve your identity before a listing can be saved. This form is still here. Verify your identity, then come back and continue.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <RealEstButton variant="tertiary" className="w-full sm:w-auto" onClick={() => setIdentityOpen(false)}>
              Stay on this form
            </RealEstButton>
            <Link href={identityHref} className="w-full sm:w-auto">
              <RealEstButton variant="neon" className="w-full">Verify identity</RealEstButton>
            </Link>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
