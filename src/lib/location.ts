import { getVerificationFreshness } from './demoStore';
import type { Language, PublicAvailabilityItem } from '../types/fairmeds';

export interface GeoCoordinates {
  latitude: number;
  longitude: number;
  accuracyMeters?: number;
}

export type GeolocationStatus =
  | 'idle'
  | 'requesting'
  | 'granted'
  | 'denied'
  | 'unavailable'
  | 'timeout'
  | 'error';

export type PharmacySortMode = 'distance' | 'freshness' | 'availability';

export type FreshnessTone = 'fresh' | 'aging' | 'stale';

export type VerificationBucket = 'verified_recent' | 'aging' | 'stale' | 'unverified';

export interface NearbyPharmacySummary {
  storeKey: string;
  pharmacyId: string;
  storeName: string;
  locality: string;
  city: string;
  address: string | null;
  pinCode: string | null;
  timings: string;
  contactPhone: string | null;
  coordinates: GeoCoordinates | null;
  distanceKm: number | null;
  totalListings: number;
  inStockCount: number;
  freshCount: number;
  agingCount: number;
  staleCount: number;
  unavailableCount: number;
  latestVerifiedAt: string;
  freshnessTone: FreshnessTone;
  freshnessLabel: string;
  verificationBucket: VerificationBucket;
  matchedListings: PublicAvailabilityItem[];
  directionsUrl: string | null;
}

const EARTH_RADIUS_KM = 6371;
const PIN_CODE_REGEX = /\b([1-9]\d{5})\b/;
const PHONE_REGEX = /\+?\d[\d\s-]{7,15}/;

export function isValidCoordinates(
  latitude: unknown,
  longitude: unknown
): latitude is number {
  return (
    typeof latitude === 'number' &&
    typeof longitude === 'number' &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180
  );
}

export function extractValidCoordinates(
  latitude: unknown,
  longitude: unknown
): GeoCoordinates | null {
  if (
    typeof latitude !== 'number' ||
    typeof longitude !== 'number' ||
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    return null;
  }
  return { latitude, longitude };
}

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/**
 * Computes great-circle distance in kilometers using the Haversine formula.
 * Returns null if either coordinate pair is missing or invalid (never fabricates a distance).
 */
export function calculateDistanceKm(
  from: GeoCoordinates | null | undefined,
  to: GeoCoordinates | null | undefined
): number | null {
  if (!from || !to) return null;
  const validFrom = extractValidCoordinates(from.latitude, from.longitude);
  const validTo = extractValidCoordinates(to.latitude, to.longitude);
  if (!validFrom || !validTo) return null;

  const dLat = toRadians(validTo.latitude - validFrom.latitude);
  const dLon = toRadians(validTo.longitude - validFrom.longitude);
  const lat1 = toRadians(validFrom.latitude);
  const lat2 = toRadians(validTo.latitude);

  const sinHalfLat = Math.sin(dLat / 2);
  const sinHalfLon = Math.sin(dLon / 2);
  const a =
    sinHalfLat * sinHalfLat +
    Math.cos(lat1) * Math.cos(lat2) * sinHalfLon * sinHalfLon;
  const clamped = Math.min(1, Math.max(0, a));
  const c = 2 * Math.atan2(Math.sqrt(clamped), Math.sqrt(1 - clamped));
  return EARTH_RADIUS_KM * c;
}

export const DISTANCE_DISCLAIMER = {
  en: 'Approximate straight-line distance from locality reference coordinates — not road distance or ETA.',
  hi: 'इलाके के संदर्भ निर्देशांकों से अनुमानित सीधी दूरी — सड़क दूरी या यात्रा समय (ETA) नहीं।',
} as const;

export function matchesMaxDistanceKm(
  distanceKm: number | null,
  maxDistanceKm: number | null
): boolean {
  if (maxDistanceKm === null || !Number.isFinite(maxDistanceKm) || maxDistanceKm <= 0) {
    return true;
  }
  if (distanceKm === null || !Number.isFinite(distanceKm) || distanceKm < 0) {
    return false;
  }
  return distanceKm <= maxDistanceKm;
}

export function formatDistance(
  distanceKm: number | null,
  lang: Language,
  options?: { includeApproxLabel?: boolean }
): string {
  const hi = lang === 'hi';
  if (distanceKm === null || !Number.isFinite(distanceKm) || distanceKm < 0) {
    return hi ? 'दूरी उपलब्ध नहीं' : 'Distance unavailable';
  }
  const rounded = distanceKm.toFixed(1);
  if (options?.includeApproxLabel === false) {
    return hi ? `~${rounded} किमी` : `~${rounded} km`;
  }
  return hi ? `~${rounded} किमी (अनुमानित)` : `~${rounded} km approx.`;
}

export function normalizePinCode(value: string): string {
  return value.replace(/\D/g, '').slice(0, 6);
}

export function isValidPinCode(value: string): boolean {
  return /^[1-9]\d{5}$/.test(value.trim());
}

export function extractPinCode(text: string | undefined | null): string | null {
  if (!text) return null;
  const match = text.match(PIN_CODE_REGEX);
  return match ? match[1] : null;
}

export function getListingPinCode(item: PublicAvailabilityItem): string | null {
  if (typeof item.pinCode === 'string' && isValidPinCode(item.pinCode)) {
    return item.pinCode.trim();
  }
  return extractPinCode(item.address) ?? extractPinCode(item.locality);
}

export function extractPublicPhone(item: PublicAvailabilityItem): string | null {
  if (item.contactPhone && item.contactPhone.trim()) {
    return item.contactPhone.trim();
  }
  const match = item.timings.match(PHONE_REGEX);
  return match ? match[0].trim() : null;
}

export function matchesLocationQuery(
  item: PublicAvailabilityItem,
  rawQuery: string
): boolean {
  const trimmed = rawQuery.trim().toLowerCase();
  if (!trimmed) return true;

  const pinQuery = normalizePinCode(trimmed);
  const listingPin = getListingPinCode(item);
  if (pinQuery.length === 6 && isValidPinCode(pinQuery)) {
    if (listingPin === pinQuery) return true;
  }

  return (
    item.locality.toLowerCase().includes(trimmed) ||
    item.city.toLowerCase().includes(trimmed) ||
    item.storeName.toLowerCase().includes(trimmed) ||
    (item.address ? item.address.toLowerCase().includes(trimmed) : false) ||
    (listingPin ? listingPin.includes(trimmed) : false)
  );
}

export interface DirectionsUrlOptions {
  destinationName: string;
  locality?: string;
  city?: string;
  address?: string | null;
  pinCode?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  origin?: GeoCoordinates | null;
}

/**
 * Builds a keyless external Google Maps directions URL.
 * Uses validated coordinates when present, otherwise falls back to the published store address/locality.
 * Returns null if neither valid coordinates nor any destination text is available.
 */
export function buildDirectionsUrl(options: DirectionsUrlOptions): string | null {
  const destCoords = extractValidCoordinates(options.latitude, options.longitude);

  let destinationParam: string | null = null;
  if (destCoords) {
    destinationParam = `${destCoords.latitude},${destCoords.longitude}`;
  } else {
    const parts = [
      options.destinationName?.trim(),
      options.address?.trim(),
      options.locality?.trim(),
      options.city?.trim(),
      options.pinCode?.trim(),
    ].filter((part): part is string => Boolean(part && part.length > 0));
    if (parts.length > 0) {
      destinationParam = parts.join(', ');
    }
  }

  if (!destinationParam) return null;

  const params: string[] = [
    'api=1',
    `destination=${encodeURIComponent(destinationParam)}`,
  ];

  const validOrigin = options.origin
    ? extractValidCoordinates(options.origin.latitude, options.origin.longitude)
    : null;
  if (validOrigin) {
    params.push(`origin=${encodeURIComponent(`${validOrigin.latitude},${validOrigin.longitude}`)}`);
  }

  return `https://www.google.com/maps/dir/?${params.join('&')}`;
}

export function getGeolocationErrorState(
  error: { code?: number } | null | undefined,
  lang: Language
): { status: Exclude<GeolocationStatus, 'idle' | 'requesting' | 'granted'>; message: string } {
  const hi = lang === 'hi';
  switch (error?.code) {
    case 1: // PERMISSION_DENIED
      return {
        status: 'denied',
        message: hi
          ? 'लोकेशन अनुमति अस्वीकार की गई। आप नीचे शहर, इलाका या पिन कोड से आसानी से खोज सकते हैं।'
          : 'Location permission was denied. You can still search manually by city, locality, or PIN code.',
      };
    case 2: // POSITION_UNAVAILABLE
      return {
        status: 'unavailable',
        message: hi
          ? 'अभी आपकी लोकेशन उपलब्ध नहीं हो सकी। कृपया शहर, इलाका या पिन कोड दर्ज करें।'
          : 'Your device location is currently unavailable. Please enter a city, locality, or PIN code instead.',
      };
    case 3: // TIMEOUT
      return {
        status: 'timeout',
        message: hi
          ? 'लोकेशन प्राप्त करने में समय समाप्त हो गया। दोबारा प्रयास करें या शहर/पिन कोड लिखें।'
          : 'Location request timed out. You can try again or search by city, locality, or PIN code.',
      };
    default:
      return {
        status: 'error',
        message: hi
          ? 'लोकेशन प्राप्त नहीं हो सकी। कृपया शहर, इलाका या पिन कोड से खोजें।'
          : 'Could not read your location. Please search manually by city, locality, or PIN code.',
      };
  }
}

function parseVerificationTimestamp(verifiedStr: string): number {
  const parsed = new Date(verifiedStr.replace(' ', 'T')).getTime();
  return Number.isNaN(parsed) ? 0 : parsed;
}

const FRESHNESS_RANK: Record<FreshnessTone, number> = {
  fresh: 0,
  aging: 1,
  stale: 2,
};

export function sortNearbyPharmacies(
  pharmacies: NearbyPharmacySummary[],
  sortMode: PharmacySortMode
): NearbyPharmacySummary[] {
  return [...pharmacies].sort((a, b) => {
    if (sortMode === 'distance') {
      const aHasDist = a.distanceKm !== null;
      const bHasDist = b.distanceKm !== null;
      if (aHasDist && bHasDist) {
        if (a.distanceKm! !== b.distanceKm!) {
          return a.distanceKm! - b.distanceKm!;
        }
      } else if (aHasDist !== bHasDist) {
        return aHasDist ? -1 : 1;
      }
      // Tie-breaker when coordinates are missing: fresher verification, then more in-stock items
      const rankDiff = FRESHNESS_RANK[a.freshnessTone] - FRESHNESS_RANK[b.freshnessTone];
      if (rankDiff !== 0) return rankDiff;
      if (a.inStockCount !== b.inStockCount) return b.inStockCount - a.inStockCount;
      return a.storeName.localeCompare(b.storeName);
    }

    if (sortMode === 'availability') {
      if (a.inStockCount !== b.inStockCount) return b.inStockCount - a.inStockCount;
      const rankDiff = FRESHNESS_RANK[a.freshnessTone] - FRESHNESS_RANK[b.freshnessTone];
      if (rankDiff !== 0) return rankDiff;
      if (a.distanceKm !== null && b.distanceKm !== null && a.distanceKm !== b.distanceKm) {
        return a.distanceKm - b.distanceKm;
      }
      return a.storeName.localeCompare(b.storeName);
    }

    // Default: 'freshness'
    const rankDiff = FRESHNESS_RANK[a.freshnessTone] - FRESHNESS_RANK[b.freshnessTone];
    if (rankDiff !== 0) return rankDiff;
    const tsDiff =
      parseVerificationTimestamp(b.latestVerifiedAt) -
      parseVerificationTimestamp(a.latestVerifiedAt);
    if (tsDiff !== 0) return tsDiff;
    if (a.inStockCount !== b.inStockCount) return b.inStockCount - a.inStockCount;
    return a.storeName.localeCompare(b.storeName);
  });
}

export function groupNearbyPharmacies(
  listings: PublicAvailabilityItem[],
  options: {
    userLocation: GeoCoordinates | null;
    lang: Language;
    sortMode: PharmacySortMode;
  }
): NearbyPharmacySummary[] {
  const { userLocation, lang, sortMode } = options;
  const groups = new Map<string, PublicAvailabilityItem[]>();

  for (const item of listings) {
    const key =
      item.pharmacyId && item.pharmacyId.trim()
        ? item.pharmacyId.trim()
        : `${item.storeName.trim().toLowerCase()}__${item.locality.trim().toLowerCase()}`;
    const existing = groups.get(key);
    if (existing) {
      existing.push(item);
    } else {
      groups.set(key, [item]);
    }
  }

  const summaries: NearbyPharmacySummary[] = [];

  for (const [storeKey, items] of groups.entries()) {
    const first = items[0];
    let contactPhone: string | null = null;
    let address: string | null = null;
    let pinCode: string | null = null;
    let coordinates: GeoCoordinates | null = null;
    let latestVerifiedAt = first.lastVerifiedAt;
    let latestTimestamp = parseVerificationTimestamp(first.lastVerifiedAt);

    let inStockCount = 0;
    let freshCount = 0;
    let agingCount = 0;
    let staleCount = 0;
    let unavailableCount = 0;

    for (const item of items) {
      if (!contactPhone) contactPhone = extractPublicPhone(item);
      if (!address && item.address && item.address.trim()) address = item.address.trim();
      if (!pinCode) pinCode = getListingPinCode(item);
      if (!coordinates) coordinates = extractValidCoordinates(item.latitude, item.longitude);

      const ts = parseVerificationTimestamp(item.lastVerifiedAt);
      if (ts > latestTimestamp) {
        latestTimestamp = ts;
        latestVerifiedAt = item.lastVerifiedAt;
      }

      if (!item.inStock) {
        unavailableCount += 1;
      } else {
        inStockCount += 1;
        const tone = getVerificationFreshness(item.lastVerifiedAt, lang).tone;
        if (tone === 'fresh') freshCount += 1;
        else if (tone === 'aging') agingCount += 1;
        else staleCount += 1;
      }
    }

    const latestFreshness = getVerificationFreshness(latestVerifiedAt, lang);
    const hasValidTimestamp = latestTimestamp > 0;

    let verificationBucket: VerificationBucket = 'unverified';
    if (!hasValidTimestamp) {
      verificationBucket = 'unverified';
    } else if (freshCount > 0 || (inStockCount === 0 && latestFreshness.tone === 'fresh')) {
      verificationBucket = 'verified_recent';
    } else if (agingCount > 0 || (inStockCount === 0 && latestFreshness.tone === 'aging')) {
      verificationBucket = 'aging';
    } else {
      verificationBucket = 'stale';
    }

    const distanceKm = calculateDistanceKm(userLocation, coordinates);
    const directionsUrl = buildDirectionsUrl({
      destinationName: first.storeName,
      address,
      locality: first.locality,
      city: first.city,
      pinCode,
      latitude: coordinates?.latitude ?? null,
      longitude: coordinates?.longitude ?? null,
      origin: userLocation,
    });

    summaries.push({
      storeKey,
      pharmacyId: first.pharmacyId,
      storeName: first.storeName,
      locality: first.locality,
      city: first.city,
      address,
      pinCode,
      timings: first.timings,
      contactPhone,
      coordinates,
      distanceKm,
      totalListings: items.length,
      inStockCount,
      freshCount,
      agingCount,
      staleCount,
      unavailableCount,
      latestVerifiedAt,
      freshnessTone: latestFreshness.tone,
      freshnessLabel: latestFreshness.label,
      verificationBucket,
      matchedListings: items,
      directionsUrl,
    });
  }

  return sortNearbyPharmacies(summaries, sortMode);
}
