"use client";

import { useEffect, useRef, useState } from "react";
import {
  hasConfirmedListingPin,
  hasValidListingPin,
  type ListingPin,
} from "@/lib/listings/location-pin";

type GeocodeResponse = {
  latitude: number;
  longitude: number;
  address: string;
};

type ListingLocationPinControlProps = {
  query: string;
  addressKey: string;
  confirmedPin: ListingPin | null;
  onConfirm: (pin: ListingPin) => void;
};

export function ListingLocationPinControl({
  query,
  addressKey,
  confirmedPin,
  onConfirm,
}: ListingLocationPinControlProps) {
  const [candidate, setCandidate] = useState<(GeocodeResponse & { addressKey: string }) | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const latestAddressKey = useRef(addressKey);

  useEffect(() => {
    latestAddressKey.current = addressKey;
    setCandidate(null);
    setError(null);
  }, [addressKey]);

  async function findPin() {
    if (query.trim().length < 5) {
      setError("Enter the property address, city, and state before finding its pin.");
      setCandidate(null);
      return;
    }

    const requestAddressKey = addressKey;
    setLoading(true);
    setError(null);
    setCandidate(null);
    try {
      const response = await fetch("/api/geocode", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ address: query, country: "Nigeria" }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(typeof body.error === "string" ? body.error : "Could not find this location.");
      }

      const result = body as GeocodeResponse;
      if (
        typeof result.latitude !== "number" ||
        typeof result.longitude !== "number" ||
        !hasValidListingPin(result.latitude, result.longitude) ||
        typeof result.address !== "string"
      ) {
        throw new Error("The geocoder returned an invalid location. Edit the address and try again.");
      }
      if (latestAddressKey.current !== requestAddressKey) return;
      setCandidate({ ...result, addressKey: requestAddressKey });
    } catch (lookupError) {
      if (latestAddressKey.current === requestAddressKey) {
        setError(lookupError instanceof Error ? lookupError.message : "Could not find this location.");
      }
    } finally {
      setLoading(false);
    }
  }

  const pinIsCurrent = hasConfirmedListingPin(confirmedPin, addressKey);
  const candidateIsCurrent = candidate?.addressKey === addressKey;

  return (
    <section className="space-y-3 rounded-lg border border-border p-4" aria-label="Property location pin">
      <div>
        <h3 className="text-sm font-semibold">Property location pin <span className="text-destructive">*</span></h3>
        <p className="mt-1 text-sm text-muted-foreground">
          Geocode this address and confirm the returned pin before submitting. Save drafts without a pin if needed.
        </p>
      </div>

      <button
        type="button"
        onClick={findPin}
        disabled={loading}
        className="rounded-md border border-input px-3 py-2 text-sm font-medium disabled:opacity-50"
      >
        {loading ? "Finding location…" : "Find location pin"}
      </button>

      {candidateIsCurrent && candidate && (
        <div className="space-y-2 rounded-md bg-muted/40 p-3" aria-live="polite">
          <p className="text-sm">{candidate.address}</p>
          <p className="text-xs text-muted-foreground">
            Pin: {candidate.latitude.toFixed(6)}, {candidate.longitude.toFixed(6)}
          </p>
          <button
            type="button"
            onClick={() => onConfirm({
              latitude: candidate.latitude,
              longitude: candidate.longitude,
              addressKey,
              placeName: candidate.address,
            })}
            className="rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground"
          >
            Confirm this pin
          </button>
        </div>
      )}

      {pinIsCurrent && confirmedPin && (
        <p className="text-sm text-green-700 dark:text-green-400" aria-live="polite">
          Pin confirmed: {confirmedPin.placeName} ({confirmedPin.latitude.toFixed(6)}, {confirmedPin.longitude.toFixed(6)})
        </p>
      )}
      {!pinIsCurrent && confirmedPin && (
        <p className="text-sm text-amber-700 dark:text-amber-400">The address changed. Find and confirm a new pin.</p>
      )}
      {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
    </section>
  );
}
