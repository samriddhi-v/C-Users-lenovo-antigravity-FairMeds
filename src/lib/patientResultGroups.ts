import {
  CATALOGUE_FORMULATION_META,
  findCatalogueMatches,
  type ReleaseProfile,
} from './catalogue';
import { getVerificationFreshness } from './demoStore';
import {
  buildDirectionsUrl,
  calculateDistanceKm,
  extractPublicPhone,
  extractValidCoordinates,
  getListingPinCode,
  type GeoCoordinates,
  type PharmacySortMode,
} from './location';
import { normalizeSearchText } from './medicineSearch';
import type { CatalogueMedicine, Language, PublicAvailabilityItem } from '../types/fairmeds';

export type MedicineFreshnessTone = 'fresh' | 'aging' | 'stale' | 'unverified';

export interface MedicinePharmacyEntry {
  pharmacyKey: string;
  pharmacyId: string;
  storeName: string;
  locality: string;
  city: string;
  address: string;
  pinCode: string | null;
  timings: string;
  phone: string | null;
  mrp: number;
  inStock: boolean;
  lastVerifiedAt: string;
  freshnessTone: MedicineFreshnessTone;
  freshnessLabel: string;
  distanceKm: number | null;
  directionsUrl: string | null;
  listing: PublicAvailabilityItem;
}

export interface MedicineResultGroup {
  groupKey: string;
  brandName: string;
  composition: string;
  strength: string;
  dosageForm: string;
  releaseProfile: ReleaseProfile | null;
  releaseProfileLabel: string | null;
  packSize: string | null;
  manufacturer: string | null;
  catalogueMrp: number | null;
  minListedMrp: number | null;
  maxListedMrp: number | null;
  matchScore: number;
  availablePharmacies: MedicinePharmacyEntry[];
  unavailablePharmacies: MedicinePharmacyEntry[];
}

const FRESHNESS_RANK: Record<MedicineFreshnessTone, number> = {
  fresh: 0,
  aging: 1,
  stale: 2,
  unverified: 3,
};

export function formatReleaseProfileLabel(
  profile: ReleaseProfile | null | undefined,
  lang: Language
): string | null {
  if (!profile) return null;
  const hi = lang === 'hi';
  switch (profile) {
    case 'immediate':
      return hi ? 'इमीडिएट रिलीज़' : 'Immediate release';
    case 'fast_release':
      return hi ? 'फ़ास्ट रिलीज़' : 'Fast release';
    case 'enteric_coated':
      return hi ? 'एंटेरिक कोटेड (EC)' : 'Enteric coated (EC)';
    case 'sustained_release':
      return hi ? 'सस्टेन्ड रिलीज़ (SR)' : 'Sustained release (SR)';
    case 'prolonged_release':
      return hi ? 'प्रोलॉन्ग्ड रिलीज़ (PR/ER)' : 'Prolonged release (PR/ER)';
    case 'dual_ec_pr':
      return hi ? 'EC + प्रोलॉन्ग्ड रिलीज़ (PR)' : 'Dual EC + prolonged release (PR)';
    case 'dual_ec_sr':
      return hi ? 'EC + सस्टेन्ड रिलीज़ (SR)' : 'Dual EC + sustained release (SR)';
    case 'oral_powder':
      return hi ? 'ओरल पाउडर' : 'Oral powder';
    case 'oral_liquid':
      return hi ? 'ओरल लिक्विड' : 'Oral liquid';
    case 'topical':
      return hi ? 'टॉपिकल' : 'Topical';
    case 'inhaled':
      return hi ? 'इनहेलर' : 'Inhaled';
    case 'parenteral':
      return hi ? 'इंजेक्शन' : 'Parenteral';
    default:
      return null;
  }
}

export function getListingFreshness(
  verifiedStr: string,
  lang: Language
): { label: string; tone: MedicineFreshnessTone } {
  const hi = lang === 'hi';
  if (!verifiedStr || !verifiedStr.trim()) {
    return {
      label: hi ? 'असत्यापित' : 'Unverified',
      tone: 'unverified',
    };
  }
  const parsed = new Date(verifiedStr.replace(' ', 'T')).getTime();
  if (Number.isNaN(parsed)) {
    return {
      label: hi ? 'असत्यापित' : 'Unverified',
      tone: 'unverified',
    };
  }
  return getVerificationFreshness(verifiedStr, lang);
}

function normalizeKey(raw: string | undefined | null): string {
  return (raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function buildMedicineGroupKey(item: {
  brandName: string;
  strength?: string;
  dosageForm?: string;
}): string {
  const brand = normalizeKey(item.brandName);
  const strength = normalizeKey(item.strength);
  const form = normalizeKey(item.dosageForm);
  // Avoid duplicating strength/form tokens that already appear inside brandName
  const parts = [brand];
  if (strength && !brand.includes(strength)) parts.push(strength);
  if (form && !brand.includes(form)) parts.push(form);
  return parts.filter(Boolean).join('|');
}

function resolveCatalogueEntry(
  brandName: string,
  strength?: string,
  composition?: string
): CatalogueMedicine | null {
  const matches = findCatalogueMatches(brandName);
  if (matches.length === 0) return null;
  const normBrand = normalizeKey(brandName);
  const normStrength = normalizeKey(strength);
  const normComp = normalizeKey(composition);

  const exactBrandAndStrength = matches.find(
    (c) =>
      normalizeKey(c.brandName) === normBrand &&
      (!normStrength || normalizeKey(c.strength) === normStrength)
  );
  if (exactBrandAndStrength) return exactBrandAndStrength;

  const exactBrand = matches.find((c) => normalizeKey(c.brandName) === normBrand);
  if (exactBrand) return exactBrand;

  if (normComp && normStrength) {
    const compStrength = matches.find(
      (c) =>
        normalizeKey(c.composition) === normComp &&
        normalizeKey(c.strength) === normStrength
    );
    if (compStrength) return compStrength;
  }

  return null;
}

function scoreMedicineGroupMatch(
  query: string,
  brandName: string,
  composition: string,
  strength: string,
  dosageForm: string
): number {
  const qNorm = normalizeSearchText(query);
  if (!qNorm) return 0;
  const brandNorm = normalizeSearchText(brandName);
  const compNorm = normalizeSearchText(composition);
  const strengthNorm = normalizeSearchText(strength);
  const formNorm = normalizeSearchText(dosageForm);
  const brandCompact = brandNorm.replace(/\s+/g, '');
  const qCompact = qNorm.replace(/\s+/g, '');

  if (brandNorm === qNorm || brandCompact === qCompact) return 1000;
  if (brandNorm.startsWith(qNorm) || brandCompact.startsWith(qCompact)) return 750;
  if (brandNorm.includes(qNorm) || brandCompact.includes(qCompact)) return 550;

  const tokens = qNorm.split(/\s+/).filter((t) => t.length >= 2);
  let score = 0;
  for (const t of tokens) {
    if (brandNorm.includes(t)) score += 120;
    else if (compNorm.includes(t)) score += 60;
    else if (strengthNorm.includes(t) || formNorm.includes(t)) score += 25;
  }
  if (compNorm.includes(qNorm)) score += 180;
  return score;
}

function comparePharmacyEntries(
  a: MedicinePharmacyEntry,
  b: MedicinePharmacyEntry,
  sortMode: PharmacySortMode
): number {
  if (a.inStock !== b.inStock) return a.inStock ? -1 : 1;

  if (sortMode === 'distance') {
    if (a.distanceKm !== null && b.distanceKm !== null && a.distanceKm !== b.distanceKm) {
      return a.distanceKm - b.distanceKm;
    }
    if ((a.distanceKm !== null) !== (b.distanceKm !== null)) {
      return a.distanceKm !== null ? -1 : 1;
    }
  }

  if (sortMode === 'freshness' || sortMode === 'availability') {
    const rankDiff = FRESHNESS_RANK[a.freshnessTone] - FRESHNESS_RANK[b.freshnessTone];
    if (rankDiff !== 0) return rankDiff;
    const tA = new Date((a.lastVerifiedAt || '').replace(' ', 'T')).getTime() || 0;
    const tB = new Date((b.lastVerifiedAt || '').replace(' ', 'T')).getTime() || 0;
    if (tA !== tB) return tB - tA;
    if (a.distanceKm !== null && b.distanceKm !== null && a.distanceKm !== b.distanceKm) {
      return a.distanceKm - b.distanceKm;
    }
  }

  const rankDiff = FRESHNESS_RANK[a.freshnessTone] - FRESHNESS_RANK[b.freshnessTone];
  if (rankDiff !== 0) return rankDiff;
  return a.storeName.localeCompare(b.storeName);
}

function shouldReplaceDuplicatePharmacy(
  existing: MedicinePharmacyEntry,
  candidate: MedicinePharmacyEntry
): boolean {
  if (candidate.inStock !== existing.inStock) {
    return candidate.inStock;
  }
  const existingRank = FRESHNESS_RANK[existing.freshnessTone];
  const candidateRank = FRESHNESS_RANK[candidate.freshnessTone];
  if (candidateRank !== existingRank) {
    return candidateRank < existingRank;
  }
  const existingTime = new Date((existing.lastVerifiedAt || '').replace(' ', 'T')).getTime() || 0;
  const candidateTime = new Date((candidate.lastVerifiedAt || '').replace(' ', 'T')).getTime() || 0;
  return candidateTime > existingTime;
}

export interface GroupByMedicineOptions {
  query: string;
  userLocation: GeoCoordinates | null;
  lang: Language;
  sortMode: PharmacySortMode;
  includeDirections?: boolean;
}

/**
 * Consolidates flat pharmacy-medicine listings into one unified hierarchy:
 * **MEDICINE GROUP → MATCHING PHARMACIES**.
 *
 * Guarantees:
 * - Never duplicates the same pharmacy inside a medicine group.
 * - Never mixes unavailable pharmacies into `availablePharmacies`.
 * - Exact medicine matches always rank above partial or composition matches.
 * - Verified catalogue metadata (release profile, pack size, manufacturer, MRP) is attached
 *   only when present in the reference catalogue.
 */
export function groupListingsByMedicine(
  listings: readonly PublicAvailabilityItem[],
  options: GroupByMedicineOptions
): MedicineResultGroup[] {
  const { query, userLocation, lang, sortMode, includeDirections = false } = options;

  interface MutableGroup {
    groupKey: string;
    brandName: string;
    composition: string;
    strength: string;
    dosageForm: string;
    pharmaciesByKey: Map<string, MedicinePharmacyEntry>;
  }

  const groups = new Map<string, MutableGroup>();

  for (const item of listings) {
    const groupKey = buildMedicineGroupKey(item);
    const pharmacyKey =
      (item.pharmacyId || '').trim().toLowerCase() ||
      `${normalizeKey(item.storeName)}|${normalizeKey(item.locality)}|${normalizeKey(item.city)}`;

    const freshness = getListingFreshness(item.lastVerifiedAt, lang);
    const itemCoords = extractValidCoordinates(item.latitude, item.longitude);
    const distanceKm = calculateDistanceKm(userLocation, itemCoords);
    const pinCode = getListingPinCode(item);
    const phone = extractPublicPhone(item);
    const directionsUrl = includeDirections
      ? buildDirectionsUrl({
          destinationName: item.storeName,
          address: item.address,
          locality: item.locality,
          city: item.city,
          pinCode,
          latitude: itemCoords?.latitude ?? null,
          longitude: itemCoords?.longitude ?? null,
          origin: userLocation,
        })
      : null;

    const entry: MedicinePharmacyEntry = {
      pharmacyKey,
      pharmacyId: item.pharmacyId,
      storeName: item.storeName,
      locality: item.locality,
      city: item.city,
      address: item.address || '',
      pinCode,
      timings: item.timings,
      phone,
      mrp: item.mrp,
      inStock: item.inStock,
      lastVerifiedAt: item.lastVerifiedAt,
      freshnessTone: freshness.tone,
      freshnessLabel: freshness.label,
      distanceKm,
      directionsUrl,
      listing: item,
    };

    let group = groups.get(groupKey);
    if (!group) {
      group = {
        groupKey,
        brandName: item.brandName,
        composition: item.composition,
        strength: item.strength,
        dosageForm: item.dosageForm,
        pharmaciesByKey: new Map<string, MedicinePharmacyEntry>(),
      };
      groups.set(groupKey, group);
    }

    const existing = group.pharmaciesByKey.get(pharmacyKey);
    if (!existing || shouldReplaceDuplicatePharmacy(existing, entry)) {
      group.pharmaciesByKey.set(pharmacyKey, entry);
    }
  }

  const result: MedicineResultGroup[] = [];
  for (const group of groups.values()) {
    const catalogueEntry = resolveCatalogueEntry(
      group.brandName,
      group.strength,
      group.composition
    );
    const meta = catalogueEntry
      ? CATALOGUE_FORMULATION_META[catalogueEntry.barcode]
      : undefined;

    const allPharmacies = Array.from(group.pharmaciesByKey.values());
    const availablePharmacies = allPharmacies
      .filter((p) => p.inStock)
      .sort((a, b) => comparePharmacyEntries(a, b, sortMode));
    const unavailablePharmacies = allPharmacies
      .filter((p) => !p.inStock)
      .sort((a, b) => comparePharmacyEntries(a, b, sortMode));

    const mrpValues = availablePharmacies
      .map((p) => p.mrp)
      .filter((n) => typeof n === 'number' && Number.isFinite(n) && n > 0);
    const minListedMrp = mrpValues.length > 0 ? Math.min(...mrpValues) : null;
    const maxListedMrp = mrpValues.length > 0 ? Math.max(...mrpValues) : null;

    result.push({
      groupKey: group.groupKey,
      brandName: catalogueEntry?.brandName || group.brandName,
      composition: group.composition || catalogueEntry?.composition || '',
      strength: group.strength || catalogueEntry?.strength || '',
      dosageForm: group.dosageForm || catalogueEntry?.dosageForm || '',
      releaseProfile: meta?.releaseProfile ?? null,
      releaseProfileLabel: formatReleaseProfileLabel(meta?.releaseProfile ?? null, lang),
      packSize: catalogueEntry?.packSize ?? null,
      manufacturer: catalogueEntry?.manufacturer ?? null,
      catalogueMrp:
        typeof catalogueEntry?.mrp === 'number' && catalogueEntry.mrp > 0
          ? catalogueEntry.mrp
          : null,
      minListedMrp,
      maxListedMrp,
      matchScore: scoreMedicineGroupMatch(
        query,
        catalogueEntry?.brandName || group.brandName,
        group.composition || catalogueEntry?.composition || '',
        group.strength || catalogueEntry?.strength || '',
        group.dosageForm || catalogueEntry?.dosageForm || ''
      ),
      availablePharmacies,
      unavailablePharmacies,
    });
  }

  return result.sort((a, b) => {
    if (a.matchScore !== b.matchScore) return b.matchScore - a.matchScore;
    if ((a.availablePharmacies.length > 0) !== (b.availablePharmacies.length > 0)) {
      return a.availablePharmacies.length > 0 ? -1 : 1;
    }
    return a.brandName.localeCompare(b.brandName);
  });
}

export interface BuildAlternativeGroupsOptions {
  targetBrandName: string;
  targetComposition: string;
  targetStrength: string;
  targetDosageForm: string;
  targetCatalogueEntry?: CatalogueMedicine | null;
  openInStockListings: readonly PublicAvailabilityItem[];
  userLocation: GeoCoordinates | null;
  lang: Language;
  sortMode: PharmacySortMode;
  includeDirections?: boolean;
}

/**
 * Builds clearly separate MedicineResultGroup entries for comparable alternatives.
 * Enforces:
 * - Exact composition, strength, dosage form match.
 * - Release-profile & comparableGroupId match when catalogue metadata exists
 *   (prevents equating Pan-D PR with Pantocid D SR or fast-release with standard IR).
 * - Only currently open pharmacies with valid sellable stock (`inStock === true`).
 */
export function buildAlternativeMedicineGroups(
  options: BuildAlternativeGroupsOptions
): MedicineResultGroup[] {
  const {
    targetBrandName,
    targetComposition,
    targetStrength,
    targetDosageForm,
    targetCatalogueEntry,
    openInStockListings,
    userLocation,
    lang,
    sortMode,
    includeDirections = false,
  } = options;

  const targetCompKey = normalizeKey(targetComposition);
  const targetStrKey = normalizeKey(targetStrength);
  const targetFormKey = normalizeKey(targetDosageForm);
  const targetBrandKey = normalizeKey(targetBrandName);
  if (!targetCompKey) return [];

  const targetRefMeta = targetCatalogueEntry
    ? CATALOGUE_FORMULATION_META[targetCatalogueEntry.barcode]
    : undefined;

  const matchingAltListings = openInStockListings.filter((item) => {
    if (!item.inStock) return false;
    if (normalizeKey(item.composition) !== targetCompKey) return false;
    if (normalizeKey(item.strength) !== targetStrKey) return false;
    if (targetFormKey && normalizeKey(item.dosageForm) !== targetFormKey) return false;
    if (normalizeKey(item.brandName) === targetBrandKey) return false;

    if (targetRefMeta) {
      const candRef = resolveCatalogueEntry(item.brandName, item.strength, item.composition);
      const candMeta = candRef ? CATALOGUE_FORMULATION_META[candRef.barcode] : undefined;
      if (
        !targetRefMeta.comparableGroupId ||
        !candMeta?.comparableGroupId ||
        candMeta.comparableGroupId !== targetRefMeta.comparableGroupId ||
        candMeta.releaseProfile !== targetRefMeta.releaseProfile
      ) {
        return false;
      }
    }

    return true;
  });

  if (matchingAltListings.length === 0) return [];

  return groupListingsByMedicine(matchingAltListings, {
    query: targetComposition,
    userLocation,
    lang,
    sortMode,
    includeDirections,
  }).filter((group) => group.availablePharmacies.length > 0);
}
