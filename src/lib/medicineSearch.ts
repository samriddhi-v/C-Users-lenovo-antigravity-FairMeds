import { CENTRAL_MEDICINE_CATALOGUE } from './catalogue.js';
import { getVerificationFreshness } from './demoStore.js';
import type {
  CatalogueMedicine,
  Language,
  PublicAvailabilityItem,
} from '../types/fairmeds';

/**
 * Honest availability state for a medicine suggestion.
 * - `available`: At least one matching pharmacy listing is currently marked in stock
 *   with non-stale verification (verified today or within recent days).
 * - `unavailable`: Matching pharmacy listings exist and establish that none currently
 *   have the medicine in stock.
 * - `unknown`: Insufficient data (no matching listings at all, listings still loading,
 *   or only stale/unverified timestamps exist). Missing records are NEVER treated as
 *   confirmed unavailability.
 * - `unchecked`: Externally discovered suggestion (e.g., Google Search) whose FairMeds
 *   pharmacy availability has not yet been checked.
 */
export type MedicineAvailabilityState =
  | 'available'
  | 'unavailable'
  | 'unknown'
  | 'unchecked';

export type MedicineSuggestionSource = 'catalogue' | 'google';

export interface MedicineSourceCitation {
  url: string;
  title?: string;
}

export interface ExternalMedicineDiscoveryItem {
  name: string;
  genericName?: string;
  strength?: string;
  dosageForm?: string;
  manufacturer?: string;
  citations?: MedicineSourceCitation[];
}

export interface MedicineAvailabilitySummary {
  state: MedicineAvailabilityState;
  inStockPharmacies: number;
  outOfStockListings: number;
  staleInStockListings: number;
  totalMatchingListings: number;
  latestVerifiedAt?: string;
  reasonEn: string;
  reasonHi: string;
}

export interface UnifiedMedicineSuggestion {
  id: string;
  dedupeKey: string;
  displayName: string;
  searchQuery: string;
  genericComposition?: string;
  strength?: string;
  dosageForm?: string;
  packSize?: string;
  manufacturer?: string;
  mrp?: number;
  source: MedicineSuggestionSource;
  matchKind: 'exact' | 'prefix' | 'contains' | 'composition' | 'fuzzy' | 'external';
  availability: MedicineAvailabilitySummary;
  catalogueItem?: CatalogueMedicine;
  citations?: MedicineSourceCitation[];
}

const NOISE_WORDS = new Set([
  'tab',
  'tabs',
  'tablet',
  'tablets',
  'cap',
  'caps',
  'capsule',
  'capsules',
  'syp',
  'syrup',
  'inj',
  'injection',
  'drop',
  'drops',
  'gel',
  'cream',
  'ointment',
  'susp',
  'suspension',
  'pr',
  'sr',
  'xr',
  'er',
  'ip',
  'mg',
  'ml',
  'mcg',
  'iu',
]);

/** Normalize a medicine name or query into lowercase alphanumeric tokens. */
export function normalizeSearchText(value: string): string {
  return (value || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s./-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Canonical deduplication key across FairMeds catalogue and Google discovery.
 * Example: "Dolo 650 Tablet" and "Dolo 650" both map to "dolo 650".
 */
export function buildMedicineDedupeKey(name: string, strength?: string): string {
  const combined = `${name || ''} ${strength || ''}`.toLowerCase();
  const cleaned = combined.replace(/[^a-z0-9\s]/g, ' ');
  const tokens = cleaned
    .split(/\s+/)
    .filter((t) => t.length > 0 && !NOISE_WORDS.has(t));
  // Deduplicate identical tokens (e.g. "650" appearing in both brand and strength)
  const unique = Array.from(new Set(tokens));
  return unique.sort().join(' ') || normalizeSearchText(name);
}

/** Levenshtein edit distance with early exit cap for short medicine tokens. */
export function editDistance(a: string, b: string, maxDist = 2): number {
  if (a === b) return 0;
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > maxDist) return maxDist + 1;
  if (la === 0) return lb;
  if (lb === 0) return la;

  const prev = new Array<number>(lb + 1);
  const curr = new Array<number>(lb + 1);
  for (let j = 0; j <= lb; j++) prev[j] = j;

  for (let i = 1; i <= la; i++) {
    curr[0] = i;
    let rowMin = curr[0];
    for (let j = 1; j <= lb; j++) {
      const cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
      const val = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      curr[j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return maxDist + 1;
    for (let j = 0; j <= lb; j++) prev[j] = curr[j];
  }
  return prev[lb];
}

function getCoreBrandToken(brandName: string): string {
  const norm = brandName.toLowerCase().replace(/[^a-z0-9\s]/g, ' ');
  const parts = norm.split(/\s+/).filter((t) => t.length >= 2 && !NOISE_WORDS.has(t));
  return parts[0] || '';
}

function isDosageOrUnitToken(token: string): boolean {
  return /^\d+(?:mg|ml|mcg|gm|g|iu|%)?$/i.test(token);
}

function isTokenFuzzyMatch(queryToken: string, candidateTokens: string[]): boolean {
  if (queryToken.length < 4) return false;
  // Numeric strengths/dosages (e.g. "650", "1mg", "500mg") should NOT fuzzy-match each other.
  if (isDosageOrUnitToken(queryToken)) return false;
  const maxAllowed = queryToken.length >= 7 ? 2 : 1;
  for (const cand of candidateTokens) {
    if (cand.length < 4 || isDosageOrUnitToken(cand)) continue;
    if (editDistance(queryToken, cand, maxAllowed) <= maxAllowed) {
      return true;
    }
  }
  return false;
}

export function isSafeHttpUrl(url: string | undefined): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Evaluate honest 3-state availability for a catalogue medicine strictly from
 * FairMeds public pharmacy listing records.
 */
export function evaluateMedicineAvailability(
  target: { brandName: string; composition?: string; strength?: string },
  listings: readonly PublicAvailabilityItem[],
  options: { listingsLoaded?: boolean; lang?: Language } = {}
): MedicineAvailabilitySummary {
  const { listingsLoaded = true } = options;
  const targetBrandCore = getCoreBrandToken(target.brandName);
  const targetStrengthNum = (target.strength || target.brandName).match(/\b\d{2,4}\b/)?.[0] || '';
  const targetBrandNorm = normalizeSearchText(target.brandName);
  const targetCompNorm = normalizeSearchText(target.composition || '');

  if (!listingsLoaded) {
    return {
      state: 'unknown',
      inStockPharmacies: 0,
      outOfStockListings: 0,
      staleInStockListings: 0,
      totalMatchingListings: 0,
      reasonEn: 'Checking pharmacy records…',
      reasonHi: 'फार्मेसी रिकॉर्ड लोड हो रहे हैं…',
    };
  }

  if (!listings || listings.length === 0) {
    return {
      state: 'unknown',
      inStockPharmacies: 0,
      outOfStockListings: 0,
      staleInStockListings: 0,
      totalMatchingListings: 0,
      reasonEn: 'No pharmacy records loaded yet',
      reasonHi: 'अभी कोई फार्मेसी रिकॉर्ड उपलब्ध नहीं',
    };
  }

  const matched = listings.filter((item) => {
    const itemBrandNorm = normalizeSearchText(item.brandName);
    const itemCompNorm = normalizeSearchText(item.composition);
    const itemBrandCore = getCoreBrandToken(item.brandName);

    // Exact or strong brand substring match
    if (targetBrandNorm && itemBrandNorm.includes(targetBrandNorm)) return true;
    if (itemBrandNorm && targetBrandNorm.includes(itemBrandNorm)) return true;

    // Core brand + matching numeric strength (if both specify one)
    if (targetBrandCore && targetBrandCore === itemBrandCore) {
      const itemStrengthNum = (item.strength || item.brandName).match(/\b\d{2,4}\b/)?.[0] || '';
      if (!targetStrengthNum || !itemStrengthNum || targetStrengthNum === itemStrengthNum) {
        return true;
      }
    }

    // Exact generic composition + same strength (only when medicine name itself is a generic search)
    if (
      targetCompNorm &&
      targetCompNorm.length >= 6 &&
      itemCompNorm === targetCompNorm
    ) {
      const itemStrengthNum = (item.strength || item.brandName).match(/\b\d{2,4}\b/)?.[0] || '';
      if (targetStrengthNum && itemStrengthNum && targetStrengthNum === itemStrengthNum) {
        return true;
      }
    }

    return false;
  });

  if (matched.length === 0) {
    return {
      state: 'unknown',
      inStockPharmacies: 0,
      outOfStockListings: 0,
      staleInStockListings: 0,
      totalMatchingListings: 0,
      reasonEn: 'Not listed by current pharmacies — call to confirm',
      reasonHi: 'वर्तमान सूचियों में दर्ज नहीं — कॉल कर पुष्टि करें',
    };
  }

  const freshOrAgingInStock = new Set<string>();
  const staleInStock = new Set<string>();
  let outOfStockCount = 0;
  let latestTs = 0;
  let latestStr: string | undefined;

  for (const item of matched) {
    const storeKey = `${item.pharmacyId || ''}|${item.storeName}`.toLowerCase();
    const parsedTs = Date.parse((item.lastVerifiedAt || '').replace(' ', 'T'));
    const hasValidTs = !Number.isNaN(parsedTs);
    if (hasValidTs && parsedTs > latestTs) {
      latestTs = parsedTs;
      latestStr = item.lastVerifiedAt;
    }

    const freshness = getVerificationFreshness(item.lastVerifiedAt || '', 'en');
    if (item.inStock) {
      if (hasValidTs && freshness.tone !== 'stale') {
        freshOrAgingInStock.add(storeKey);
      } else {
        staleInStock.add(storeKey);
      }
    } else {
      outOfStockCount += 1;
    }
  }

  if (freshOrAgingInStock.size > 0) {
    const n = freshOrAgingInStock.size;
    return {
      state: 'available',
      inStockPharmacies: n,
      outOfStockListings: outOfStockCount,
      staleInStockListings: staleInStock.size,
      totalMatchingListings: matched.length,
      latestVerifiedAt: latestStr,
      reasonEn: `${n} verified ${n === 1 ? 'pharmacy lists' : 'pharmacies list'} it in stock`,
      reasonHi: `${n} सत्यापित फार्मेसी में स्टॉक उपलब्ध`,
    };
  }

  if (staleInStock.size > 0) {
    const n = staleInStock.size;
    return {
      state: 'unknown',
      inStockPharmacies: 0,
      outOfStockListings: outOfStockCount,
      staleInStockListings: n,
      totalMatchingListings: matched.length,
      latestVerifiedAt: latestStr,
      reasonEn: `Outdated verification at ${n} ${n === 1 ? 'store' : 'stores'} — call to confirm`,
      reasonHi: `${n} स्टोर का डेटा पुराना — कॉल कर पुष्टि करें`,
    };
  }

  // Only reached when matched listings explicitly establish out-of-stock status.
  return {
    state: 'unavailable',
    inStockPharmacies: 0,
    outOfStockListings: outOfStockCount,
    staleInStockListings: 0,
    totalMatchingListings: matched.length,
    latestVerifiedAt: latestStr,
    reasonEn: `Listed out of stock across ${matched.length} matching ${matched.length === 1 ? 'record' : 'records'}`,
    reasonHi: `${matched.length} मिलान करने वाली सूचियों में स्टॉक समाप्त`,
  };
}

/**
 * Search the FairMeds central catalogue with exact, partial, brand/generic,
 * strength, and reasonable spelling-variation (fuzzy) matching.
 * Also attaches honest 3-state availability from public listings.
 */
export function searchCatalogueSuggestions(
  query: string,
  listings: readonly PublicAvailabilityItem[],
  options: {
    listingsLoaded?: boolean;
    limit?: number;
    catalogue?: readonly CatalogueMedicine[];
  } = {}
): UnifiedMedicineSuggestion[] {
  const {
    listingsLoaded = true,
    limit = 6,
    catalogue = CENTRAL_MEDICINE_CATALOGUE,
  } = options;

  const rawNorm = normalizeSearchText(query);
  if (!rawNorm) return [];

  const queryTokens = rawNorm.split(/\s+/).filter((t) => t.length >= 2);
  if (queryTokens.length === 0) return [];

  const scored: Array<{ item: CatalogueMedicine; score: number; matchKind: UnifiedMedicineSuggestion['matchKind'] }> = [];

  for (const med of catalogue) {
    const brandNorm = normalizeSearchText(med.brandName);
    const compNorm = normalizeSearchText(med.composition);
    const strengthNorm = normalizeSearchText(med.strength);
    const formNorm = normalizeSearchText(med.dosageForm);
    const altNorm = (med.alternatives || []).map((a) => normalizeSearchText(a)).join(' ');
    const fullHaystack = `${brandNorm} ${compNorm} ${strengthNorm} ${formNorm} ${altNorm}`;
    const candidateTokens = fullHaystack
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 2);

    let score = 0;
    let matchKind: UnifiedMedicineSuggestion['matchKind'] = 'contains';

    if (brandNorm === rawNorm) {
      score += 140;
      matchKind = 'exact';
    } else if (brandNorm.startsWith(rawNorm)) {
      score += 105;
      matchKind = 'prefix';
    } else if (brandNorm.includes(rawNorm)) {
      score += 80;
      matchKind = 'contains';
    } else if (compNorm.includes(rawNorm)) {
      score += 70;
      matchKind = 'composition';
    } else if (altNorm.includes(rawNorm)) {
      // Surface the matching catalogue brand as a transparent name match without recommending substitution.
      score += 35;
      matchKind = 'contains';
    }

    const substantiveQueryTokens = queryTokens.filter(
      (t) => !isDosageOrUnitToken(t) && !NOISE_WORDS.has(t)
    );
    let tokenHits = 0;
    let fuzzyHits = 0;
    let substantiveHits = 0;
    for (const qt of queryTokens) {
      const isSubstantive = !isDosageOrUnitToken(qt) && !NOISE_WORDS.has(qt);
      if (brandNorm.includes(qt)) {
        score += 24;
        tokenHits += 1;
        if (isSubstantive) substantiveHits += 1;
      } else if (compNorm.includes(qt)) {
        score += 18;
        tokenHits += 1;
        if (isSubstantive) substantiveHits += 1;
      } else if (strengthNorm.includes(qt) || formNorm.includes(qt)) {
        score += 10;
        tokenHits += 1;
      } else if (altNorm.includes(qt)) {
        score += 8;
        tokenHits += 1;
        if (isSubstantive) substantiveHits += 1;
      } else if (isTokenFuzzyMatch(qt, candidateTokens)) {
        score += 14;
        fuzzyHits += 1;
        if (isSubstantive) substantiveHits += 1;
      }
    }

    const meetsSubstantiveRequirement =
      substantiveQueryTokens.length === 0 || substantiveHits > 0 || score >= 35;

    if (score > 0 && (tokenHits > 0 || fuzzyHits > 0) && meetsSubstantiveRequirement) {
      if (tokenHits === 0 && fuzzyHits > 0) {
        matchKind = 'fuzzy';
      }
      scored.push({ item: med, score, matchKind });
    }
  }

  scored.sort((a, b) => b.score - a.score);

  const seenKeys = new Set<string>();
  const results: UnifiedMedicineSuggestion[] = [];
  for (const entry of scored) {
    const key = buildMedicineDedupeKey(entry.item.brandName, entry.item.strength);
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);

    results.push({
      id: `cat:${entry.item.barcode}`,
      dedupeKey: key,
      displayName: entry.item.brandName,
      searchQuery: entry.item.brandName.split(' ').slice(0, 2).join(' '),
      genericComposition: entry.item.composition,
      strength: entry.item.strength,
      dosageForm: entry.item.dosageForm,
      packSize: entry.item.packSize,
      manufacturer: entry.item.manufacturer,
      mrp: entry.item.mrp,
      source: 'catalogue',
      matchKind: entry.matchKind,
      availability: evaluateMedicineAvailability(entry.item, listings, { listingsLoaded }),
      catalogueItem: entry.item,
    });
    if (results.length >= limit) break;
  }

  return results;
}

/**
 * Merge FairMeds catalogue suggestions with externally discovered Google Search
 * suggestions, strictly deduplicating across sources and keeping external items
 * explicitly marked `unchecked` (never inferred as Available or Unavailable).
 */
export function mergeMedicineSuggestions(
  catalogueSuggestions: readonly UnifiedMedicineSuggestion[],
  externalItems: readonly ExternalMedicineDiscoveryItem[],
  options: { maxExternal?: number } = {}
): UnifiedMedicineSuggestion[] {
  const { maxExternal = 5 } = options;
  const merged: UnifiedMedicineSuggestion[] = [...catalogueSuggestions];
  const seenKeys = new Set<string>(catalogueSuggestions.map((s) => s.dedupeKey));
  const seenNormalizedNames = new Set<string>(
    catalogueSuggestions.map((s) => normalizeSearchText(s.displayName))
  );

  let addedExternal = 0;
  for (const ext of externalItems) {
    if (addedExternal >= maxExternal) break;
    const rawName = (ext.name || '').trim();
    if (rawName.length < 2) continue;

    const normName = normalizeSearchText(rawName);
    const dedupeKey = buildMedicineDedupeKey(rawName, ext.strength);

    // Check exact or canonical dedupe collision with catalogue OR earlier external items
    if (seenNormalizedNames.has(normName) || seenKeys.has(dedupeKey)) {
      continue;
    }

    // Also avoid near-exact duplicates (e.g. "Dolo 650" vs "Dolo-650 Tablet")
    const overlapsExisting = Array.from(seenKeys).some((existingKey) => {
      if (!existingKey || !dedupeKey) return false;
      return existingKey === dedupeKey;
    });
    if (overlapsExisting) continue;

    seenKeys.add(dedupeKey);
    seenNormalizedNames.add(normName);

    const safeCitations = (ext.citations || []).filter((c) => isSafeHttpUrl(c.url));

    merged.push({
      id: `ext:${dedupeKey}:${addedExternal}`,
      dedupeKey,
      displayName: rawName,
      searchQuery: rawName,
      genericComposition: ext.genericName?.trim() || undefined,
      strength: ext.strength?.trim() || undefined,
      dosageForm: ext.dosageForm?.trim() || undefined,
      manufacturer: ext.manufacturer?.trim() || undefined,
      source: 'google',
      matchKind: 'external',
      availability: {
        state: 'unchecked',
        inStockPharmacies: 0,
        outOfStockListings: 0,
        staleInStockListings: 0,
        totalMatchingListings: 0,
        reasonEn: 'Availability not checked yet — select to search FairMeds',
        reasonHi: 'उपलब्धता अभी जाँची नहीं गई — FairMeds में खोजने हेतु चुनें',
      },
      citations: safeCitations.length > 0 ? safeCitations : undefined,
    });
    addedExternal += 1;
  }

  return merged;
}

/** Match a public pharmacy listing against a search query (brand, composition, or fuzzy token). */
export function listingMatchesMedicineQuery(
  item: Pick<PublicAvailabilityItem, 'brandName' | 'composition' | 'strength'>,
  query: string
): boolean {
  const qNorm = normalizeSearchText(query);
  if (!qNorm) return true;
  const hay = normalizeSearchText(`${item.brandName} ${item.composition} ${item.strength}`);
  if (hay.includes(qNorm)) return true;
  const qCompact = qNorm.replace(/\s+/g, '');
  if (qCompact.length >= 3 && hay.replace(/\s+/g, '').includes(qCompact)) return true;

  const qTokens = qNorm
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !NOISE_WORDS.has(t));
  if (qTokens.length === 0) return true;

  const hayTokens = hay.replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);
  return qTokens.every((qt) => hay.includes(qt) || isTokenFuzzyMatch(qt, hayTokens));
}
