"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { Chip } from "@heroui/react";
import { Card, CardContent, Button, Spinner } from "@/components/ui";
import {
  ArrowLeft,
  Image as ImageIcon,
  Plus,
  Star,
  StarOff,
  Trash2,
  Upload,
} from "lucide-react";

interface MediaItem {
  id: string;
  media_url: string;
  file_name: string;
  media_type: "image" | "video";
  display_order: number | null;
  is_featured: boolean | null;
  created_at: string | null;
}

interface ListingSummary {
  title: string;
  status: string;
}

interface UploadProgress {
  fileNumber: number;
  totalFiles: number;
  percent: number;
}

const MAX_MEDIA_BYTES = 10 * 1024 * 1024;
const SUPPORTED_MEDIA_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "video/mp4"]);

async function responseMessage(response: Response, fallback: string): Promise<string> {
  const body = await response.json().catch(() => null);
  return typeof body?.error === "string" ? body.error : fallback;
}

function uploadMediaRequest(
  url: string,
  formData: FormData,
  onProgress: (percent: number) => void,
): Promise<{ ok: boolean; error?: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.upload.addEventListener("progress", (event) => {
      if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100));
    });
    xhr.addEventListener("load", () => {
      let body: { error?: string } = {};
      try {
        body = JSON.parse(xhr.responseText) as { error?: string };
      } catch {
        // Keep the status-specific fallback when the route returns a non-JSON error.
      }
      resolve({
        ok: xhr.status >= 200 && xhr.status < 300,
        ...(xhr.status >= 200 && xhr.status < 300 ? {} : { error: body.error ?? "Upload failed. Please try again." }),
      });
    });
    xhr.addEventListener("error", () => reject(new Error("Network error while uploading. Please retry.")));
    xhr.addEventListener("abort", () => reject(new Error("Upload cancelled. Please retry.")));
    xhr.send(formData);
  });
}

export default function ListingMediaPage() {
  const params = useParams();
  const propertyId = params.id as string;
  const [media, setMedia] = useState<MediaItem[]>([]);
  const [listing, setListing] = useState<ListingSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<UploadProgress | null>(null);
  const [busyMediaId, setBusyMediaId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const canEdit = listing?.status === "draft" || listing?.status === "pending_ml_validation";

  const loadListing = useCallback(async () => {
    const response = await fetch(`/api/dashboard/listings/${propertyId}`);
    if (!response.ok) throw new Error(await responseMessage(response, "Could not load this listing."));
    const body = await response.json();
    setListing({ title: body.data.title, status: body.data.status });
  }, [propertyId]);

  const loadMedia = useCallback(async () => {
    const response = await fetch(`/api/dashboard/listings/${propertyId}/media`);
    if (!response.ok) throw new Error(await responseMessage(response, "Could not load listing media."));
    const body = await response.json();
    setMedia(Array.isArray(body.data) ? body.data : []);
  }, [propertyId]);

  const refresh = useCallback(async () => {
    setError(null);
    await Promise.all([loadListing(), loadMedia()]);
  }, [loadListing, loadMedia]);

  useEffect(() => {
    let active = true;
    void Promise.all([loadListing(), loadMedia()])
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "Could not load listing media.");
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => { active = false; };
  }, [loadListing, loadMedia]);

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    if (files.length === 0) return;

    setError(null);
    setNotice(null);
    setIsUploading(true);
    const failures: string[] = [];
    let shouldFeatureFirstUpload = media.length === 0 && !media.some((item) => item.is_featured);

    try {
      for (const [index, file] of files.entries()) {
        if (!SUPPORTED_MEDIA_TYPES.has(file.type)) {
          failures.push(`${file.name}: use a JPG, PNG, WebP, or MP4 file.`);
          continue;
        }
        if (file.size === 0 || file.size > MAX_MEDIA_BYTES) {
          failures.push(`${file.name}: file must be between 1 byte and 10 MB.`);
          continue;
        }

        const formData = new FormData();
        formData.set("file", file);
        formData.set("media_type", file.type.startsWith("video/") ? "video" : "image");
        formData.set("is_featured", String(shouldFeatureFirstUpload));
        setUploadProgress({ fileNumber: index + 1, totalFiles: files.length, percent: 0 });
        const result = await uploadMediaRequest(
          `/api/dashboard/listings/${propertyId}/media`,
          formData,
          (percent) => setUploadProgress({ fileNumber: index + 1, totalFiles: files.length, percent }),
        );
        if (!result.ok) {
          failures.push(`${file.name}: ${result.error ?? "upload failed"}`);
          continue;
        }
        shouldFeatureFirstUpload = false;
      }

      await refresh();
      if (failures.length) {
        setError(failures.join(" "));
      } else {
        setNotice(`${files.length} file${files.length === 1 ? "" : "s"} uploaded.`);
      }
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : "Upload failed. Please try again.");
    } finally {
      setIsUploading(false);
      setUploadProgress(null);
      event.target.value = "";
    }
  };

  const handleSetFeatured = async (mediaId: string) => {
    setBusyMediaId(mediaId);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch(`/api/dashboard/listings/${propertyId}/media/${mediaId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_featured: true }),
      });
      if (!response.ok) throw new Error(await responseMessage(response, "Could not feature this media."));
      await refresh();
      setNotice("Featured media updated.");
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Could not feature this media.");
    } finally {
      setBusyMediaId(null);
    }
  };

  const handleDeleteMedia = async (item: MediaItem) => {
    if (!window.confirm(`Delete ${item.file_name}? This cannot be undone.`)) return;
    setBusyMediaId(item.id);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch(`/api/dashboard/listings/${propertyId}/media/${item.id}`, { method: "DELETE" });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(typeof body.error === "string" ? body.error : "Could not delete this media.");
      }
      await refresh();
      setNotice(typeof body.storageCleanupWarning === "string"
        ? "Media deleted. " + body.storageCleanupWarning
        : "Media deleted.");
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Could not delete this media.");
    } finally {
      setBusyMediaId(null);
    }
  };

  if (isLoading) {
    return <div className="mx-auto max-w-7xl py-12 text-center"><Spinner /></div>;
  }

  return (
    <div className="mx-auto w-full max-w-7xl py-4 sm:py-6">
      <div className="mx-auto max-w-6xl">
        <div className="mb-6 flex flex-col gap-3 sm:mb-8 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-center gap-4">
            <Link href={`/owner/listings/${propertyId}`}>
              <Button variant="ghost" size="icon-sm" aria-label="Back to listing"><ArrowLeft className="h-4 w-4" /></Button>
            </Link>
            <div>
              <h1 className="mb-2 text-3xl font-bold text-foreground">Manage Media</h1>
              <p className="text-muted-foreground">Upload and organize photos and videos for {listing?.title ?? "this listing"}.</p>
            </div>
          </div>
          <div className="flex gap-2">
            <Link href={`/owner/listings/${propertyId}`}><Button variant="ghost">Back to Edit</Button></Link>
            <Link href={`/listing/${propertyId}`}><Button variant="secondary"><ImageIcon className="mr-2 h-4 w-4" />Preview Listing</Button></Link>
          </div>
        </div>

        {error && <p role="alert" className="mb-4 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
        {notice && <p role="status" className="mb-4 rounded-lg border border-primary/30 bg-primary/10 p-3 text-sm">{notice}</p>}

        <Card className="mb-8 rounded-2xl border border-border/50 bg-surface/90 shadow-lg backdrop-blur-lg">
          <CardContent className="p-6">
            <div className="text-center">
              <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-primary/10"><Upload className="h-8 w-8 text-primary" /></div>
              <h2 className="mb-2 text-lg font-semibold">Upload Media</h2>
              <p className="mb-6 text-muted-foreground">Add clear photos and videos of your property. You can choose a featured item after upload.</p>
              <label htmlFor="media-upload">
                <Button variant="default" disabled={!canEdit || isUploading}>
                  {isUploading ? <><Spinner className="mr-2" />Uploading...</> : <><Plus className="mr-2 h-4 w-4" />Choose Files</>}
                </Button>
                <input id="media-upload" type="file" multiple accept="image/jpeg,image/png,image/webp,video/mp4" onChange={handleFileUpload} disabled={!canEdit || isUploading} className="hidden" />
              </label>
              {uploadProgress && (
                <div className="mx-auto mt-4 max-w-md text-left" aria-live="polite">
                  <div className="mb-1 flex justify-between text-xs text-muted-foreground">
                    <span>Uploading file {uploadProgress.fileNumber} of {uploadProgress.totalFiles}</span>
                    <span>{uploadProgress.percent}%</span>
                  </div>
                  <div
                    role="progressbar"
                    aria-label="File upload progress"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={uploadProgress.percent}
                    className="h-2 overflow-hidden rounded-full bg-muted"
                  >
                    <div className="h-full bg-primary transition-[width]" style={{ width: `${uploadProgress.percent}%` }} />
                  </div>
                  {uploadProgress.percent === 100 && <p className="mt-1 text-xs text-muted-foreground">Finishing the save on the server…</p>}
                </div>
              )}
              <p className="mt-4 text-xs text-muted-foreground">JPG, PNG, WebP, or MP4. Maximum 10 MB per file.</p>
              {!canEdit && <p className="mt-2 text-sm text-muted-foreground">Media can be changed while the listing is a draft or pending review. Current status: {listing?.status ?? "unavailable"}.</p>}
            </div>
          </CardContent>
        </Card>

        {media.length === 0 ? (
          <div className="py-12 text-center">
            <div className="mx-auto max-w-md rounded-2xl border border-border/50 bg-surface/90 p-8 shadow-lg">
              <ImageIcon className="mx-auto mb-4 h-12 w-12 text-primary" />
              <p className="mb-2 text-body-m text-muted-foreground">No media uploaded yet.</p>
              <p className="mb-4 text-body-s text-muted-foreground/80">Upload photos and videos to show buyers your property.</p>
              <label htmlFor="media-upload"><Button variant="default" disabled={!canEdit || isUploading}><Upload className="mr-2 h-4 w-4" />Upload First File</Button></label>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 lg:gap-6">
            {media.map((item) => (
              <Card key={item.id} className="overflow-hidden rounded-2xl border border-border/50 bg-surface/90 shadow-lg">
                <div className="relative aspect-video bg-muted">
                  {item.media_type === "image" ? <img src={item.media_url} alt={item.file_name} className="h-full w-full object-cover" /> : <video src={item.media_url} className="h-full w-full object-cover" controls />}
                  {item.is_featured && <div className="absolute left-3 top-3"><Chip variant="secondary" className="border-accent/30 bg-accent/20 text-accent"><Star className="mr-1 h-3 w-3" />Featured</Chip></div>}
                  <div className="absolute right-3 top-3 flex gap-2">
                    <Button variant="secondary" size="icon-sm" aria-label={item.is_featured ? "Featured media" : "Set as featured"} disabled={!canEdit || Boolean(item.is_featured) || busyMediaId !== null} onClick={() => void handleSetFeatured(item.id)}>
                      {busyMediaId === item.id ? <Spinner /> : item.is_featured ? <Star className="h-4 w-4" /> : <StarOff className="h-4 w-4" />}
                    </Button>
                    <Button variant="secondary" size="icon-sm" aria-label={`Delete ${item.file_name}`} disabled={!canEdit || busyMediaId !== null} onClick={() => void handleDeleteMedia(item)} className="bg-destructive/20 text-destructive hover:bg-destructive/30"><Trash2 className="h-4 w-4" /></Button>
                  </div>
                </div>
                <CardContent className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="mb-1 truncate text-sm font-medium">{item.file_name}</p>
                      {item.created_at && <p className="text-xs text-muted-foreground">Uploaded {new Date(item.created_at).toLocaleDateString()}</p>}
                    </div>
                    <Chip variant="secondary" size="sm" className="shrink-0">{item.media_type}</Chip>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        <Card className="mt-8 rounded-2xl border border-primary/20 bg-primary/5 shadow-lg">
          <CardContent className="p-6">
            <h2 className="mb-4 text-lg font-semibold">Photo Tips for Better Listings</h2>
            <div className="grid grid-cols-1 gap-4 text-sm md:grid-cols-2">
              <p><strong>High quality:</strong> Use natural lighting and clean backgrounds.</p>
              <p><strong>Show every room:</strong> Include living areas, bedrooms, bathrooms, and outdoor spaces.</p>
              <p><strong>Choose a featured item:</strong> Pick the image or video buyers should see first.</p>
              <p><strong>Keep a clear order:</strong> Start with the exterior, then show the interior.</p>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
