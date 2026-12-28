import {
  CATALOGUE_FORMULATION_META,
  CENTRAL_MEDICINE_CATALOGUE,
  type ReleaseProfile,
} from './catalogue.js';
import { lookupAndValidateCatalogueBarcode } from './barcode.js';
import type { CatalogueMedicine, MedicineBatch } from '../types/fairmeds';
import type {
  BatchConflictInfo,
  CatalogueMatchCandidate,
  CatalogueMatchResult,
  DocumentValidationResult,
  ExtractionConfidence,
  ExtractionConfidenceLevel,
  ExtractionSourceKind,
  ExtractionWarning,
  InvoiceExtractionResult,
  InvoiceHeader,
  InvoiceLineItem,
  PrescriptionExtractionResult,
  PrescriptionMedicine,
  PrescriptionUncertainItem,
} from './extractionTypes';

export const ALLOWED_DOCUMENT_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
] as const;

export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024; // 10 MB decoded binary limit
export const MAX_TEXT_CONTENT_CHARS = 200_000;
export const MAX_INVOICE_TOTAL_TOLERANCE_INR = 2.0;
export const MAX_INVOICE_TOTAL_TOLERANCE_PCT = 0.01; // 1%
export const MAX_MRP_DIFF_TOLERANCE_INR = 2.0;

export const PRESCRIPTION_SAFETY_DISCLAIMER =
  'For medicine availability lookup only. This tool does not diagnose, prescribe, verify dosage, or recommend substitutions. Missing or unclear instructions are intentionally left blank — never guessed. Always confirm with a doctor or licensed pharmacist before purchasing or taking any medicine.';

const CATALOGUE_BY_ID = new Map<string, CatalogueMedicine>(
  CENTRAL_MEDICINE_CATALOGUE.map((entry) => [entry.barcode, entry])
);

const RELEASE_PROFILES = new Set<ReleaseProfile>([
  'immediate',
  'fast_release',
  'enteric_coated',
  'sustained_release',
  'prolonged_release',
  'dual_ec_pr',
  'dual_ec_sr',
  'oral_powder',
  'oral_liquid',
  'topical',
  'inhaled',
  'parenteral',
]);

function normalizeText(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

function compactKey(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, '');
}

function toNullableString(value: unknown, maxLen = 240): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  if (lower === 'null' || lower === 'n/a' || lower === 'na' || lower === 'none' || lower === 'unknown' || lower === 'unreadable') {
    return null;
  }
  return trimmed.slice(0, maxLen);
}

function toNullableNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === 'string') {
    const cleaned = value.replace(/[₹$,\s]/g, '').replace(/%$/, '');
    if (!cleaned) return null;
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function toStringArray(value: unknown, maxItems = 20): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const entry of value.slice(0, maxItems)) {
    const s = toNullableString(entry, 80);
    if (s && !out.includes(s)) out.push(s);
  }
  return out;
}

export function normalizeConfidence(raw: unknown, fallbackLevel: ExtractionConfidenceLevel = 'unknown'): ExtractionConfidence {
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    const rawLevel = typeof obj.level === 'string' ? obj.level.trim().toLowerCase() : '';
    const scoreRaw = toNullableNumber(obj.score);
    const score = scoreRaw !== null ? Math.max(0, Math.min(1, Number(scoreRaw.toFixed(2)))) : null;
    let level: ExtractionConfidenceLevel = fallbackLevel;
    if (rawLevel === 'high' || rawLevel === 'medium' || rawLevel === 'low' || rawLevel === 'unknown') {
      level = rawLevel;
    } else if (score !== null) {
      level = score >= 0.8 ? 'high' : score >= 0.5 ? 'medium' : 'low';
    }
    const note = toNullableString(obj.note, 200) || undefined;
    return { level, score, note };
  }
  if (typeof raw === 'string') {
    const lower = raw.trim().toLowerCase();
    if (lower === 'high' || lower === 'medium' || lower === 'low' || lower === 'unknown') {
      return { level: lower, score: lower === 'high' ? 0.9 : lower === 'medium' ? 0.65 : lower === 'low' ? 0.35 : null };
    }
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const score = Math.max(0, Math.min(1, Number(raw.toFixed(2))));
    return { level: score >= 0.8 ? 'high' : score >= 0.5 ? 'medium' : 'low', score };
  }
  return { level: fallbackLevel, score: null };
}

/**
 * Normalizes an ISO date or common DD/MM/YYYY / MM/YY expiry string safely.
 * Returns null if unreadable or clearly invalid (never invents dates).
 */
export function normalizeInvoiceDate(raw: unknown): string | null {
  const s = toNullableString(raw, 40);
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const d = new Date(`${s}T00:00:00Z`);
    return Number.isNaN(d.getTime()) ? null : s;
  }
  const dmy = s.match(/^(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{4})$/);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    const year = Number(dmy[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31 && year >= 2000 && year <= 2100) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }
  const my = s.match(/^(\d{1,2})[\/\-](\d{2}|\d{4})$/);
  if (my) {
    const month = Number(my[1]);
    const yearRaw = Number(my[2]);
    const year = my[2].length === 2 ? 2000 + yearRaw : yearRaw;
    if (month >= 1 && month <= 12 && year >= 2000 && year <= 2100) {
      const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
      return `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
    }
  }
  return s;
}

export function sanitizeFilename(raw: unknown, fallback = 'document'): string {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (!s) return fallback;
  const cleaned = s.replace(/[\/\\<>:"|?*\u0000-\u001F]/g, '_').replace(/\s+/g, ' ').slice(0, 100);
  return cleaned || fallback;
}

/**
 * Validates MIME type, base64 structure, decoded binary size, and text length
 * before any document reaches the Gemini API.
 */
export function validateDocumentInput(input: {
  fileBase64?: unknown;
  mimeType?: unknown;
  textContent?: unknown;
  filename?: unknown;
}): DocumentValidationResult {
  const safeFilename = sanitizeFilename(input.filename, 'document');
  const rawText = typeof input.textContent === 'string' ? input.textContent.trim() : '';
  const rawBase64 = typeof input.fileBase64 === 'string' ? input.fileBase64.trim() : '';
  const rawMime = typeof input.mimeType === 'string' ? input.mimeType.trim().toLowerCase() : '';

  if (rawBase64) {
    let base64Body = rawBase64;
    let detectedMime = rawMime;

    if (rawBase64.startsWith('data:')) {
      const match = rawBase64.match(/^data:([a-z0-9.+-]+\/[a-z0-9.+-]+);base64,([\s\S]+)$/i);
      if (!match) {
        return {
          ok: false,
          status: 400,
          error: 'Malformed data URL supplied. Please re-upload a valid JPEG, PNG, WebP, or PDF file.',
        };
      }
      detectedMime = match[1].toLowerCase();
      base64Body = match[2].trim();
    }

    if (!detectedMime) {
      return {
        ok: false,
        status: 415,
        error: 'Missing file MIME type. Supported formats: JPEG, PNG, WebP, and PDF.',
      };
    }

    if (!(ALLOWED_DOCUMENT_MIME_TYPES as readonly string[]).includes(detectedMime)) {
      return {
        ok: false,
        status: 415,
        error: `Unsupported file format "${detectedMime}". Allowed formats: JPEG, PNG, WebP, and PDF.`,
      };
    }

    const stripped = base64Body.replace(/\s+/g, '');
    if (!stripped || stripped.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(stripped)) {
      return {
        ok: false,
        status: 400,
        error: 'Invalid base64 document payload. Please retake or re-upload the file.',
      };
    }

    const padding = stripped.endsWith('==') ? 2 : stripped.endsWith('=') ? 1 : 0;
    const decodedBytes = Math.floor((stripped.length * 3) / 4) - padding;

    if (decodedBytes <= 0) {
      return {
        ok: false,
        status: 400,
        error: 'Uploaded document is empty. Please select a valid image or PDF.',
      };
    }

    if (decodedBytes > MAX_DOCUMENT_BYTES) {
      const mb = (decodedBytes / (1024 * 1024)).toFixed(1);
      return {
        ok: false,
        status: 413,
        error: `File size (${mb} MB) exceeds the 10 MB limit. Please upload a smaller image or PDF.`,
      };
    }

    return {
      ok: true,
      kind: detectedMime === 'application/pdf' ? 'pdf' : 'image',
      mimeType: detectedMime,
      base64Data: stripped,
      decodedBytes,
      textContent: rawText ? rawText.slice(0, MAX_TEXT_CONTENT_CHARS) : null,
      safeFilename,
    };
  }

  if (rawText) {
    if (rawText.length > MAX_TEXT_CONTENT_CHARS) {
      return {
        ok: false,
        status: 413,
        error: `Text input exceeds the ${MAX_TEXT_CONTENT_CHARS.toLocaleString('en-IN')} character limit.`,
      };
    }
    return {
      ok: true,
      kind: 'text',
      mimeType: null,
      base64Data: null,
      decodedBytes: 0,
      textContent: rawText,
      safeFilename,
    };
  }

  return {
    ok: false,
    status: 400,
    error: 'Please upload or capture an image/PDF or paste text before running extraction.',
  };
}

/**
 * Verifies a catalogue ID strictly against the static 44-entry CENTRAL_MEDICINE_CATALOGUE.
 * Never accepts arbitrary model-generated catalogue IDs.
 */
export function getVerifiedCatalogueEntry(catalogueId: string | null | undefined): CatalogueMedicine | null {
  if (!catalogueId) return null;
  return CATALOGUE_BY_ID.get(catalogueId.trim()) || null;
}

function toCandidate(entry: CatalogueMedicine, score: number, matchReason: string): CatalogueMatchCandidate {
  const meta = CATALOGUE_FORMULATION_META[entry.barcode];
  return {
    catalogueId: entry.barcode,
    brandName: entry.brandName,
    composition: entry.composition,
    strength: entry.strength,
    dosageForm: entry.dosageForm,
    packSize: entry.packSize,
    manufacturer: entry.manufacturer,
    mrp: entry.mrp,
    releaseProfile: meta?.releaseProfile || 'immediate',
    score,
    matchReason,
  };
}

/**
 * Infers an explicit release profile label ONLY when clearly stated in the text/label.
 * Returns null if the release profile cannot be determined safely.
 */
export function inferReleaseProfileFromText(text: string): ReleaseProfile | null {
  const s = ` ${normalizeText(text)} `;
  const hasEC = /\b(ec|enteric[- ]coated|delayed[- ]release|gastro[- ]resistant|dr)\b/.test(s);
  const hasPR = /\b(pr|prolonged[- ]release|extended[- ]release|er|xr|xl|cr)\b/.test(s);
  const hasSR = /\b(sr|sustained[- ]release|mr|modified[- ]release)\b/.test(s);
  const hasFast = /\b(fast[- ]release|rapid[- ]release|advance|optizorb)\b/.test(s);

  if (hasEC && hasPR) return 'dual_ec_pr';
  if (hasEC && hasSR) return 'dual_ec_sr';
  if (hasEC) return 'enteric_coated';
  if (hasPR) return 'prolonged_release';
  if (hasSR) return 'sustained_release';
  if (hasFast) return 'fast_release';
  if (/\b(sachet|oral powder|powder for oral)\b/.test(s)) return 'oral_powder';
  if (/\b(syrup|suspension|oral liquid|oral solution|drops)\b/.test(s)) return 'oral_liquid';
  if (/\b(cream|gel|ointment|lotion|topical)\b/.test(s)) return 'topical';
  if (/\b(inhaler|rotacap|respules|mdi)\b/.test(s)) return 'inhaled';
  if (/\b(injection|inj|vial|ampoule|parenteral)\b/.test(s)) return 'parenteral';
  if (/\b(immediate[- ]release|\bir\b)\b/.test(s)) return 'immediate';
  return null;
}

function normalizeReleaseProfileInput(raw: unknown, combinedText: string): ReleaseProfile | null {
  if (typeof raw === 'string') {
    const k = raw.trim().toLowerCase().replace(/[\s-]+/g, '_') as ReleaseProfile;
    if (RELEASE_PROFILES.has(k)) return k;
    const fromRaw = inferReleaseProfileFromText(raw);
    if (fromRaw) return fromRaw;
  }
  return inferReleaseProfileFromText(combinedText);
}

function extractStrengthTokens(text: string): string[] {
  const matches = normalizeText(text).match(/\b\d+(?:\.\d+)?\s*(?:mg|mcg|g|gm|ml|iu|%)\b/g);
  if (!matches) return [];
  return Array.from(new Set(matches.map((m) => m.replace(/\s+/g, '').replace('gm', 'g'))));
}

function normalizeDosageFormToken(text: string): string | null {
  const s = normalizeText(text);
  if (!s) return null;
  if (/\b(tablet|tab|tabs)\b/.test(s)) return 'tablet';
  if (/\b(capsule|cap|caps)\b/.test(s)) return 'capsule';
  if (/\b(syrup|syp|suspension|susp)\b/.test(s)) return 'syrup';
  if (/\b(sachet|powder)\b/.test(s)) return 'sachet';
  if (/\b(cream|ointment|gel|lotion)\b/.test(s)) return 'topical';
  if (/\b(inhaler|respule|rotacap)\b/.test(s)) return 'inhaler';
  if (/\b(injection|inj|vial|ampoule)\b/.test(s)) return 'injection';
  if (/\b(drops|drop)\b/.test(s)) return 'drops';
  return null;
}

function scoreCatalogueCandidates(input: {
  brandName?: string | null;
  composition?: string | null;
  strength?: string | null;
  dosageForm?: string | null;
  releaseProfile?: ReleaseProfile | null;
  requireReleaseCheck: boolean;
}): { candidates: CatalogueMatchCandidate[]; releaseProfileConflict: boolean } {
  const brandNorm = normalizeText(input.brandName || '');
  const brandCompact = compactKey(input.brandName || '');
  const compNorm = normalizeText(input.composition || '');
  const strengthText = `${input.strength || ''} ${input.brandName || ''} ${input.composition || ''}`;
  const inputStrengths = extractStrengthTokens(strengthText);
  const inputForm = normalizeDosageFormToken(`${input.dosageForm || ''} ${input.brandName || ''}`);
  const explicitRelease = input.releaseProfile || inferReleaseProfileFromText(`${input.brandName || ''} ${input.composition || ''}`);

  let releaseProfileConflict = false;
  const scored: CatalogueMatchCandidate[] = [];

  for (const entry of CENTRAL_MEDICINE_CATALOGUE) {
    const meta = CATALOGUE_FORMULATION_META[entry.barcode];
    const entryRelease: ReleaseProfile = meta?.releaseProfile || 'immediate';
    const entryBrandNorm = normalizeText(entry.brandName);
    const entryBrandCompact = compactKey(entry.brandName);
    const entryCompNorm = normalizeText(entry.composition);
    const entryStrengths = extractStrengthTokens(`${entry.strength} ${entry.composition}`);
    const entryForm = normalizeDosageFormToken(`${entry.dosageForm} ${entry.brandName}`);
    const brandCoreCompact = compactKey(
      entry.brandName.replace(/\b(tablet|capsule|syrup|suspension|gel|cream|ointment|inhaler|sachet|pr|sr|er|xr|ec|ip)\b/gi, '')
    );

    let score = 0;
    const reasons: string[] = [];

    if (brandNorm && entryBrandNorm === brandNorm) {
      score += 100;
      reasons.push('exact brand');
    } else if (brandCompact.length >= 4 && entryBrandCompact === brandCompact) {
      score += 98;
      reasons.push('exact brand');
    } else if (brandCoreCompact.length >= 4 && brandCompact === brandCoreCompact) {
      score += 88;
      reasons.push('brand core match');
    } else if (
      brandCompact.length >= 4 &&
      (entryBrandCompact.includes(brandCompact) || brandCompact.includes(brandCoreCompact))
    ) {
      score += 62;
      reasons.push('partial brand');
    } else if (entry.alternatives.some((alt) => compactKey(alt) === brandCompact && brandCompact.length >= 4)) {
      score += 42;
      reasons.push('listed brand alternative');
    }

    // Ingredient overlap
    if (compNorm) {
      const compWords = compNorm
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 4 && !['with', 'plus', 'acid', 'sodium', 'tablets', 'capsules', 'calcium', 'vitamin'].includes(w));
      const matchedWords = compWords.filter((w) => entryCompNorm.includes(w));
      if (compNorm === entryCompNorm) {
        score += 55;
        reasons.push('exact composition');
      } else if (matchedWords.length > 0) {
        const ratio = matchedWords.length / Math.max(1, compWords.length);
        score += Math.round(ratio * 42);
        reasons.push('shared composition');
      }
    }

    if (score === 0) continue;

    // Strength check
    if (inputStrengths.length > 0 && entryStrengths.length > 0) {
      const allMatched = inputStrengths.every((st) => entryStrengths.includes(st));
      const anyMatched = inputStrengths.some((st) => entryStrengths.includes(st));
      if (allMatched) {
        score += 22;
        reasons.push('matching strength');
      } else if (!anyMatched) {
        score -= 35;
        reasons.push('strength mismatch');
      }
    }

    // Dosage form check
    if (inputForm && entryForm) {
      if (inputForm === entryForm) {
        score += 14;
        reasons.push('matching dosage form');
      } else {
        score -= 28;
        reasons.push('dosage form mismatch');
      }
    }

    // Release profile check (strict for prescriptions; never equate IR vs PR/SR/EC/fast_release)
    if (explicitRelease) {
      if (entryRelease === explicitRelease) {
        score += 16;
        reasons.push(`release profile ${entryRelease}`);
      } else {
        if (input.requireReleaseCheck && score >= 50) {
          releaseProfileConflict = true;
        }
        score -= input.requireReleaseCheck ? 45 : 22;
        reasons.push(`release profile differs (${explicitRelease} vs ${entryRelease})`);
      }
    }

    if (score >= 28) {
      scored.push(toCandidate(entry, score, reasons.join(', ')));
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return { candidates: scored.slice(0, 4), releaseProfileConflict };
}

/**
 * Matches an extracted invoice line item against CENTRAL_MEDICINE_CATALOGUE.
 * Validates any printed barcode via src/lib/barcode.ts (preserving demo_catalogue_format)
 * and flags conflicts when barcode lookup and AI-extracted name disagree.
 */
export function matchInvoiceItemToCatalogue(input: {
  brandName: string;
  composition?: string | null;
  strength?: string | null;
  dosageForm?: string | null;
  printedBarcode?: string | null;
}): CatalogueMatchResult {
  const barcodeClean = (input.printedBarcode || '').trim();
  const barcodeLookup = barcodeClean ? lookupAndValidateCatalogueBarcode(barcodeClean) : null;
  const barcodeEntry = barcodeLookup?.match || null;
  const barcodeValidation = barcodeLookup?.validation || null;

  const { candidates, releaseProfileConflict } = scoreCatalogueCandidates({
    brandName: input.brandName,
    composition: input.composition,
    strength: input.strength,
    dosageForm: input.dosageForm,
    requireReleaseCheck: true,
  });

  const top = candidates[0] || null;
  const second = candidates[1] || null;

  if (barcodeEntry) {
    const bcCandidate = toCandidate(
      barcodeEntry,
      150,
      barcodeValidation?.checksumStatus === 'demo_catalogue_format'
        ? 'barcode (demo_catalogue_format)'
        : 'barcode'
    );
    const nameLooksProvided = input.brandName.trim().length >= 3;
    const textDisagrees =
      nameLooksProvided &&
      top !== null &&
      top.catalogueId !== barcodeEntry.barcode &&
      top.score >= 60;

    if (textDisagrees) {
      return {
        status: 'needs_review',
        method: 'barcode',
        catalogueId: null,
        matchedEntry: bcCandidate,
        candidates: [bcCandidate, ...candidates.filter((c) => c.catalogueId !== bcCandidate.catalogueId)].slice(0, 4),
        barcodeValidation,
        barcodeAiConflict: true,
        releaseProfileMismatch: releaseProfileConflict,
        note: `Printed barcode ${barcodeClean} maps to "${barcodeEntry.brandName}", which conflicts with AI-extracted text "${input.brandName}". Pharmacist must verify.`,
      };
    }

    const demoNote =
      barcodeValidation?.checksumStatus === 'demo_catalogue_format'
        ? 'Matched using demo_catalogue_format placeholder barcode (not a live GS1 registry check).'
        : undefined;

    return {
      status: top && top.catalogueId === barcodeEntry.barcode ? 'exact_match' : 'probable_match',
      method: top && top.catalogueId === barcodeEntry.barcode ? 'barcode_and_name' : 'barcode',
      catalogueId: barcodeEntry.barcode,
      matchedEntry: bcCandidate,
      candidates: [bcCandidate, ...candidates.filter((c) => c.catalogueId !== bcCandidate.catalogueId)].slice(0, 4),
      barcodeValidation,
      barcodeAiConflict: false,
      releaseProfileMismatch: releaseProfileConflict,
      note: demoNote,
    };
  }

  if (!top) {
    return {
      status: 'unmatched',
      method: 'none',
      catalogueId: null,
      matchedEntry: null,
      candidates: [],
      barcodeValidation,
      barcodeAiConflict: false,
      releaseProfileMismatch: releaseProfileConflict,
      note: barcodeClean && barcodeValidation && !barcodeValidation.isValidForLookup
        ? barcodeValidation.message
        : 'No matching entry found in the 44-medicine FairMeds reference catalogue.',
    };
  }

  // Exact match only when strong brand/formulation agreement and no competing tie
  const clearLead = !second || top.score - second.score >= 15;
  if (top.score >= 100 && clearLead && !releaseProfileConflict) {
    return {
      status: 'exact_match',
      method: top.matchReason.includes('exact brand') ? 'brand' : 'formulation',
      catalogueId: top.catalogueId,
      matchedEntry: top,
      candidates,
      barcodeValidation,
      barcodeAiConflict: false,
      releaseProfileMismatch: false,
    };
  }

  if (second && top.score - second.score < 15 && top.score >= 55) {
    return {
      status: 'ambiguous',
      method: 'text_similarity',
      catalogueId: null,
      matchedEntry: null,
      candidates,
      barcodeValidation,
      barcodeAiConflict: false,
      releaseProfileMismatch: releaseProfileConflict,
      note: 'Multiple catalogue formulations match closely. Pharmacist must pick the exact SKU.',
    };
  }

  if (releaseProfileConflict) {
    return {
      status: 'needs_review',
      method: 'text_similarity',
      catalogueId: null,
      matchedEntry: null,
      candidates,
      barcodeValidation,
      barcodeAiConflict: false,
      releaseProfileMismatch: true,
      note: 'Release profile (e.g. IR / PR / SR / EC / fast-release) differs from catalogue candidates. Review required.',
    };
  }

  return {
    status: 'probable_match',
    method: 'text_similarity',
    catalogueId: top.catalogueId,
    matchedEntry: top,
    candidates,
    barcodeValidation,
    barcodeAiConflict: false,
    releaseProfileMismatch: false,
    note: 'Probable catalogue match — please verify strength, form, and pack size before saving.',
  };
}

/**
 * Matches a recognized prescription medicine against CENTRAL_MEDICINE_CATALOGUE.
 * Strictly considers brand, composition, strength, dosage form, AND release profile.
 * Never treats shared active ingredient as clinically interchangeable.
 */
export function matchPrescriptionMedicineToCatalogue(input: {
  brandName: string;
  genericComposition?: string | null;
  strength?: string | null;
  dosageForm?: string | null;
  releaseProfile?: ReleaseProfile | null;
}): CatalogueMatchResult {
  const { candidates, releaseProfileConflict } = scoreCatalogueCandidates({
    brandName: input.brandName,
    composition: input.genericComposition,
    strength: input.strength,
    dosageForm: input.dosageForm,
    releaseProfile: input.releaseProfile,
    requireReleaseCheck: true,
  });

  const top = candidates[0] || null;
  const second = candidates[1] || null;

  if (!top) {
    return {
      status: releaseProfileConflict ? 'needs_review' : 'unmatched',
      method: 'none',
      catalogueId: null,
      matchedEntry: null,
      candidates: [],
      barcodeValidation: null,
      barcodeAiConflict: false,
      releaseProfileMismatch: releaseProfileConflict,
      note: releaseProfileConflict
        ? 'Detected release profile (e.g. PR vs SR vs IR) does not match any entry in the 44-medicine reference catalogue.'
        : 'Not listed in the 44-medicine FairMeds reference catalogue. You can still confirm the name and search stores.',
    };
  }

  if (releaseProfileConflict && top.score < 95) {
    return {
      status: 'needs_review',
      method: 'text_similarity',
      catalogueId: null,
      matchedEntry: null,
      candidates,
      barcodeValidation: null,
      barcodeAiConflict: false,
      releaseProfileMismatch: true,
      note: 'Release profile differs from reference catalogue entries. Do not treat IR, PR, SR, EC, or fast-release as equivalent.',
    };
  }

  const clearLead = !second || top.score - second.score >= 15;
  if (top.score >= 100 && clearLead && !top.matchReason.includes('mismatch') && !top.matchReason.includes('differs')) {
    return {
      status: 'exact_match',
      method: top.matchReason.includes('exact brand') ? 'brand' : 'formulation',
      catalogueId: top.catalogueId,
      matchedEntry: top,
      candidates,
      barcodeValidation: null,
      barcodeAiConflict: false,
      releaseProfileMismatch: false,
    };
  }

  if (second && top.score - second.score < 15 && top.score >= 45) {
    return {
      status: 'ambiguous',
      method: 'text_similarity',
      catalogueId: null,
      matchedEntry: null,
      candidates,
      barcodeValidation: null,
      barcodeAiConflict: false,
      releaseProfileMismatch: releaseProfileConflict,
      note: 'Multiple formulations share similar details. Please confirm the exact prescribed medicine with your doctor or pharmacist.',
    };
  }

  if (top.score >= 58 && !top.matchReason.includes('mismatch') && !top.matchReason.includes('differs')) {
    return {
      status: 'probable_match',
      method: 'text_similarity',
      catalogueId: top.catalogueId,
      matchedEntry: top,
      candidates,
      barcodeValidation: null,
      barcodeAiConflict: false,
      releaseProfileMismatch: false,
      note: 'Probable match only — confirm exact strength, dosage form, and release profile against the prescription.',
    };
  }

  return {
    status: 'needs_review',
    method: 'text_similarity',
    catalogueId: null,
    matchedEntry: null,
    candidates,
    barcodeValidation: null,
    barcodeAiConflict: false,
    releaseProfileMismatch: releaseProfileConflict || top.matchReason.includes('differs'),
    note: 'Partial reference match only; verify strength, dosage form, and release profile directly on the prescription.',
  };
}

function makeExtractionId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Checks whether an invoice batch conflicts with existing pharmacy inventory
 * or appears duplicated within the same invoice draft.
 */
export function checkDuplicateBatches(
  items: Array<{ brandName: string; batchNumber: string | null; expiryDate: string | null; excluded?: boolean }>,
  existingBatches: MedicineBatch[]
): BatchConflictInfo[] {
  const conflicts: BatchConflictInfo[] = [];
  const seenInInvoice = new Map<string, number>();

  items.forEach((item, idx) => {
    if (item.excluded) return;
    const batchKey = (item.batchNumber || '').trim().toLowerCase();
    if (!batchKey) return;

    const prevIdx = seenInInvoice.get(batchKey);
    if (prevIdx !== undefined) {
      conflicts.push({
        lineIndex: idx,
        batchNumber: item.batchNumber!.trim(),
        reason: 'intra_invoice_duplicate',
        severity: 'warning',
        message: `Batch "${item.batchNumber!.trim()}" appears more than once in this invoice (lines ${prevIdx + 1} and ${idx + 1}).`,
      });
    } else {
      seenInInvoice.set(batchKey, idx);
    }

    const existing = existingBatches.find((b) => b.batchNumber.trim().toLowerCase() === batchKey);
    if (existing) {
      const sameBrand =
        normalizeText(existing.brandName) === normalizeText(item.brandName);
      const sameExpiry =
        !item.expiryDate || existing.expiryDate === item.expiryDate;
      if (!sameBrand || !sameExpiry) {
        conflicts.push({
          lineIndex: idx,
          batchNumber: item.batchNumber!.trim(),
          reason: 'existing_batch_conflict',
          severity: 'error',
          message: `Batch "${existing.batchNumber}" already exists in stock as ${existing.brandName} (exp ${existing.expiryDate}). Verify before approving.`,
        });
      } else {
        conflicts.push({
          lineIndex: idx,
          batchNumber: item.batchNumber!.trim(),
          reason: 'existing_batch_duplicate',
          severity: 'warning',
          message: `Batch "${existing.batchNumber}" is already stocked (${existing.quantity} units). Approving will add quantity to inventory.`,
        });
      }
    }
  });

  return conflicts;
}

/**
 * Runtime-validates and normalizes raw Gemini invoice output into an InvoiceExtractionResult.
 * Strips untrusted model catalogue IDs, preserves nulls for absent fields, computes total mismatches,
 * and attaches deterministic catalogue matches and barcode conflict checks.
 */
export function validateAndNormalizeInvoiceResult(
  raw: unknown,
  meta: {
    sourceKind: ExtractionSourceKind;
    isDemoExtraction?: boolean;
    modelUsed?: string | null;
    todayIso?: string;
  }
): InvoiceExtractionResult {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const rawHeader = obj.header && typeof obj.header === 'object' ? (obj.header as Record<string, unknown>) : obj;

  const header: InvoiceHeader = {
    supplierName: toNullableString(rawHeader.supplierName, 160),
    supplierGstin: toNullableString(rawHeader.supplierGstin, 32),
    supplierDrugLicence: toNullableString(rawHeader.supplierDrugLicence, 64),
    invoiceNumber: toNullableString(rawHeader.invoiceNumber, 80),
    invoiceDate: normalizeInvoiceDate(rawHeader.invoiceDate),
    poReference: toNullableString(rawHeader.poReference, 80),
    subtotal: toNullableNumber(rawHeader.subtotal),
    taxableValue: toNullableNumber(rawHeader.taxableValue),
    cgst: toNullableNumber(rawHeader.cgst),
    sgst: toNullableNumber(rawHeader.sgst),
    igst: toNullableNumber(rawHeader.igst),
    totalAmount: toNullableNumber(rawHeader.totalAmount),
  };

  const docWarnings: ExtractionWarning[] = [];
  if (!header.invoiceNumber) {
    docWarnings.push({
      code: 'missing_invoice_number',
      severity: 'warning',
      field: 'invoiceNumber',
      message: 'Invoice number was not clearly readable on the document. Enter it before saving.',
    });
  }
  if (!header.supplierName) {
    docWarnings.push({
      code: 'missing_supplier_name',
      severity: 'warning',
      field: 'supplierName',
      message: 'Supplier name was not clearly readable. Confirm or enter the distributor name.',
    });
  }

  const today = meta.todayIso ? new Date(`${meta.todayIso}T00:00:00Z`) : new Date();
  const rawItems = Array.isArray(obj.items) ? obj.items.slice(0, 120) : [];

  const items: InvoiceLineItem[] = rawItems.map((entry, idx) => {
    const it = entry && typeof entry === 'object' ? (entry as Record<string, unknown>) : {};
    const rawPrintedName =
      toNullableString(it.rawPrintedName, 160) ||
      toNullableString(it.brandName, 160) ||
      '';
    const brandName = toNullableString(it.brandName, 160) || rawPrintedName;
    const genericComposition =
      toNullableString(it.genericComposition, 200) ||
      toNullableString(it.composition, 200);
    const strength = toNullableString(it.strength, 80);
    const dosageForm = toNullableString(it.dosageForm, 60);
    const packSize = toNullableString(it.packSize, 80);
    const unit = toNullableString(it.unit, 40);
    const manufacturer = toNullableString(it.manufacturer, 120);
    const printedBarcode = toNullableString(it.printedBarcode ?? it.barcode, 32);
    const batchNumber = toNullableString(it.batchNumber, 64);
    const expiryDate = normalizeInvoiceDate(it.expiryDate);
    const quantity = toNullableNumber(it.quantity);
    const freeQuantity = toNullableNumber(it.freeQuantity);
    const purchasePrice = toNullableNumber(it.purchasePrice);
    const mrp = toNullableNumber(it.mrp);
    const discountPercent = toNullableNumber(it.discountPercent);
    const gstPercent = toNullableNumber(it.gstPercent);
    const lineTotal = toNullableNumber(it.lineTotal);
    const uncertainFields = toStringArray(it.uncertainFields);
    const confidence = normalizeConfidence(it.confidence, uncertainFields.length > 0 ? 'low' : 'medium');

    // Note: Intentionally ignore any raw model-supplied catalogueId/barcodeId to prevent hallucinated IDs.
    const catalogueMatch = matchInvoiceItemToCatalogue({
      brandName,
      composition: genericComposition,
      strength,
      dosageForm,
      printedBarcode,
    });

    const warnings: ExtractionWarning[] = [];

    if (!brandName) {
      warnings.push({
        code: 'missing_brand_name',
        severity: 'error',
        field: 'brandName',
        message: 'Medicine name could not be read clearly.',
      });
    }
    if (!batchNumber) {
      warnings.push({
        code: 'missing_batch',
        severity: 'error',
        field: 'batchNumber',
        message: 'Batch number is missing or unreadable.',
      });
    }
    if (!expiryDate) {
      warnings.push({
        code: 'missing_expiry',
        severity: 'error',
        field: 'expiryDate',
        message: 'Expiry date is missing or unreadable.',
      });
    } else if (/^\d{4}-\d{2}-\d{2}$/.test(expiryDate)) {
      const expTime = new Date(`${expiryDate}T00:00:00Z`).getTime();
      const diffDays = Math.ceil((expTime - today.getTime()) / (1000 * 60 * 60 * 24));
      if (diffDays < 0) {
        warnings.push({
          code: 'expired_batch',
          severity: 'error',
          field: 'expiryDate',
          message: `Expiry date ${expiryDate} appears to be in the past.`,
        });
      } else if (diffDays <= 90) {
        warnings.push({
          code: 'near_expiry_batch',
          severity: 'warning',
          field: 'expiryDate',
          message: `Short-expiry batch (${diffDays} days remaining).`,
        });
      }
    }
    if (quantity === null || quantity <= 0) {
      warnings.push({
        code: 'invalid_quantity',
        severity: 'error',
        field: 'quantity',
        message: 'Quantity is missing or must be greater than zero.',
      });
    }
    if (freeQuantity !== null && freeQuantity < 0) {
      warnings.push({
        code: 'invalid_free_quantity',
        severity: 'warning',
        field: 'freeQuantity',
        message: 'Free quantity cannot be negative.',
      });
    }
    if (purchasePrice === null || purchasePrice <= 0) {
      warnings.push({
        code: 'invalid_purchase_rate',
        severity: 'error',
        field: 'purchasePrice',
        message: 'Purchase rate is missing or must be greater than zero.',
      });
    }
    if (mrp !== null && purchasePrice !== null && mrp > 0 && purchasePrice > mrp) {
      warnings.push({
        code: 'rate_exceeds_mrp',
        severity: 'warning',
        field: 'purchasePrice',
        message: `Purchase rate (₹${purchasePrice}) exceeds printed MRP (₹${mrp}).`,
      });
    }
    if (catalogueMatch.barcodeAiConflict) {
      warnings.push({
        code: 'barcode_ai_conflict',
        severity: 'error',
        field: 'printedBarcode',
        message: catalogueMatch.note || 'Printed barcode conflicts with AI-extracted medicine name.',
      });
    } else if (printedBarcode && catalogueMatch.barcodeValidation && !catalogueMatch.barcodeValidation.isValidForLookup) {
      warnings.push({
        code: 'invalid_barcode_format',
        severity: 'warning',
        field: 'printedBarcode',
        message: catalogueMatch.barcodeValidation.message,
      });
    } else if (catalogueMatch.barcodeValidation?.checksumStatus === 'demo_catalogue_format') {
      warnings.push({
        code: 'demo_catalogue_barcode',
        severity: 'info',
        field: 'printedBarcode',
        message: 'Matched demo_catalogue_format placeholder barcode (not a GS1 registry lookup).',
      });
    }

    if (catalogueMatch.status === 'unmatched') {
      warnings.push({
        code: 'unmatched_catalogue',
        severity: 'warning',
        field: 'brandName',
        message: 'Medicine not found in the 44-entry reference catalogue. Verify details manually.',
      });
    } else if (catalogueMatch.status === 'ambiguous') {
      warnings.push({
        code: 'ambiguous_catalogue',
        severity: 'warning',
        field: 'brandName',
        message: 'Multiple catalogue entries match closely. Choose the correct SKU.',
      });
    }

    if (catalogueMatch.matchedEntry && mrp !== null && mrp > 0) {
      const diff = Math.abs(catalogueMatch.matchedEntry.mrp - mrp);
      if (diff > MAX_MRP_DIFF_TOLERANCE_INR) {
        warnings.push({
          code: 'mrp_mismatch',
          severity: 'warning',
          field: 'mrp',
          message: `Extracted MRP (₹${mrp}) differs from reference catalogue MRP (₹${catalogueMatch.matchedEntry.mrp}).`,
        });
      }
    }

    if (confidence.level === 'low') {
      warnings.push({
        code: 'low_confidence',
        severity: 'warning',
        message: 'Low extraction confidence on this line. Inspect the invoice image carefully.',
      });
    }

    if (uncertainFields.length > 0) {
      warnings.push({
        code: 'uncertain_fields',
        severity: 'warning',
        message: `Uncertain fields flagged: ${uncertainFields.join(', ')}.`,
      });
    }

    const hasError = warnings.some((w) => w.severity === 'error');
    const rowStatus = hasError
      ? 'needs_review'
      : catalogueMatch.status;

    return {
      lineId: `inv_line_${idx + 1}`,
      rawPrintedName,
      brandName,
      genericComposition,
      strength,
      dosageForm,
      packSize,
      unit,
      manufacturer,
      printedBarcode,
      batchNumber,
      expiryDate,
      quantity,
      freeQuantity,
      purchasePrice,
      mrp,
      discountPercent,
      gstPercent,
      lineTotal,
      uncertainFields,
      confidence,
      catalogueMatch,
      warnings,
      status: rowStatus,
      excluded: false,
    };
  });

  // Compute sum of line totals (prefer explicit lineTotal, fallback to qty * purchasePrice)
  let hasAnyAmount = false;
  const computedItemsSumRaw = items.reduce((acc, it) => {
    if (it.lineTotal !== null && it.lineTotal >= 0) {
      hasAnyAmount = true;
      return acc + it.lineTotal;
    }
    if (it.quantity !== null && it.purchasePrice !== null && it.quantity > 0 && it.purchasePrice > 0) {
      hasAnyAmount = true;
      return acc + it.quantity * it.purchasePrice;
    }
    return acc;
  }, 0);
  const computedItemsSum = hasAnyAmount ? Number(computedItemsSumRaw.toFixed(2)) : null;

  const taxParts = [header.cgst, header.sgst, header.igst].filter((v): v is number => v !== null && v >= 0);
  const computedTaxSum = taxParts.length > 0 ? Number(taxParts.reduce((a, b) => a + b, 0).toFixed(2)) : null;

  let invoiceTotalMismatch = false;
  if (header.totalAmount !== null && header.totalAmount > 0 && computedItemsSum !== null) {
    const compareTarget =
      computedTaxSum !== null && Math.abs(computedItemsSum + computedTaxSum - header.totalAmount) < Math.abs(computedItemsSum - header.totalAmount)
        ? computedItemsSum + computedTaxSum
        : computedItemsSum;
    const diff = Math.abs(compareTarget - header.totalAmount);
    const tol = Math.max(MAX_INVOICE_TOTAL_TOLERANCE_INR, header.totalAmount * MAX_INVOICE_TOTAL_TOLERANCE_PCT);
    if (diff > tol) {
      invoiceTotalMismatch = true;
      docWarnings.push({
        code: 'invoice_total_mismatch',
        severity: 'warning',
        field: 'totalAmount',
        message: `Invoice header total (₹${header.totalAmount.toFixed(2)}) differs from calculated line total sum (₹${compareTarget.toFixed(2)}) by ₹${diff.toFixed(2)}.`,
      });
    }
  }

  // Flag intra-invoice duplicate batch numbers right away
  const intraDupes = checkDuplicateBatches(items, []);
  for (const dup of intraDupes) {
    items[dup.lineIndex]?.warnings.push({
      code: dup.reason,
      severity: dup.severity,
      field: 'batchNumber',
      message: dup.message,
    });
  }

  const anyLow = items.some((it) => it.confidence.level === 'low');
  const overallConfidence: ExtractionConfidence =
    items.length === 0
      ? { level: 'unknown', score: null, note: 'No line items extracted.' }
      : anyLow
      ? { level: 'low', score: null, note: 'One or more line items need careful verification.' }
      : normalizeConfidence(obj.confidence, 'medium');

  return {
    extractionId: makeExtractionId('invext'),
    sourceKind: meta.sourceKind,
    isDemoExtraction: Boolean(meta.isDemoExtraction),
    modelUsed: meta.modelUsed ?? null,
    extractedAt: new Date().toISOString(),
    header,
    items,
    warnings: docWarnings,
    computedItemsSum,
    computedTaxSum,
    invoiceTotalMismatch,
    notes:
      toNullableString(obj.notes, 400) ||
      'Review every extracted header, barcode, batch, expiry, and price before approving into stock.',
    rawDocumentNote: toNullableString(obj.rawDocumentNote, 500),
    confidence: overallConfidence,
  };
}

/**
 * Runtime-validates and normalizes raw Gemini prescription output into a PrescriptionExtractionResult.
 * Never infers missing dosage instructions, never trusts model-generated catalogue IDs,
 * and moves illegible/unclear items into uncertainItems for patient/pharmacist review.
 */
export function validateAndNormalizePrescriptionResult(
  raw: unknown,
  meta: {
    sourceKind: ExtractionSourceKind;
    isDemoExtraction?: boolean;
    modelUsed?: string | null;
  }
): PrescriptionExtractionResult {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const warnings: ExtractionWarning[] = [];

  const rawMedicines = Array.isArray(obj.medicines)
    ? obj.medicines
    : Array.isArray(obj.extractedMedicines)
    ? obj.extractedMedicines
    : [];
  const rawUncertain = Array.isArray(obj.uncertainItems) ? obj.uncertainItems : [];

  const medicines: PrescriptionMedicine[] = [];
  const uncertainItems: PrescriptionUncertainItem[] = [];

  rawUncertain.slice(0, 40).forEach((entry, idx) => {
    const u = entry && typeof entry === 'object' ? (entry as Record<string, unknown>) : {};
    const snippet = toNullableString(u.rawSnippet ?? u.rawText, 180);
    if (!snippet) return;
    uncertainItems.push({
      lineId: `rx_unc_${idx + 1}`,
      rawSnippet: snippet,
      reason: toNullableString(u.reason, 220) || 'Handwriting or text could not be read reliably.',
      confidence: normalizeConfidence(u.confidence, 'low'),
    });
  });

  rawMedicines.slice(0, 40).forEach((entry, idx) => {
    const m = entry && typeof entry === 'object' ? (entry as Record<string, unknown>) : {};
    const rawText =
      toNullableString(m.rawText, 200) ||
      toNullableString(m.rawWrittenName, 200) ||
      toNullableString(m.brandName, 160) ||
      '';
    const brandName = toNullableString(m.brandName, 160) || rawText;
    const genericComposition = toNullableString(m.genericComposition ?? m.composition, 200);
    const strength = toNullableString(m.strength, 80);
    const dosageForm = toNullableString(m.dosageForm, 60);
    const releaseProfile = normalizeReleaseProfileInput(
      m.releaseProfile,
      `${rawText} ${brandName} ${genericComposition || ''}`
    );

    // Strictly preserve null when instructions are absent or marked unclear — NEVER infer!
    const dosageInstructions = toNullableString(m.dosageInstructions, 200);
    const frequency = toNullableString(m.frequency, 120);
    const duration = toNullableString(m.duration, 120);
    const otherInstructions = toNullableString(m.otherInstructions, 220);

    const uncertainFields = toStringArray(m.uncertainFields);
    const confidence = normalizeConfidence(m.confidence, uncertainFields.length > 0 ? 'low' : 'medium');
    const isIllegible = Boolean(m.isIllegible) || !brandName || brandName.toLowerCase().includes('illegible');

    if (isIllegible) {
      uncertainItems.push({
        lineId: `rx_unc_auto_${idx + 1}`,
        rawSnippet: rawText || '(Unreadable line)',
        reason: 'Medicine name was not clearly readable on the prescription.',
        confidence: { level: 'low', score: null },
      });
      return;
    }

    // Intentionally ignore any raw model-supplied catalogueId — match deterministically server-side.
    const catalogueMatch = matchPrescriptionMedicineToCatalogue({
      brandName,
      genericComposition,
      strength,
      dosageForm,
      releaseProfile,
    });

    const itemWarnings: ExtractionWarning[] = [];
    if (catalogueMatch.releaseProfileMismatch) {
      itemWarnings.push({
        code: 'release_profile_mismatch',
        severity: 'warning',
        field: 'releaseProfile',
        message: 'Release profile (e.g. PR, SR, EC, IR, fast-release) does not match catalogue candidates.',
      });
    }
    if (catalogueMatch.status === 'ambiguous') {
      itemWarnings.push({
        code: 'ambiguous_catalogue',
        severity: 'warning',
        field: 'brandName',
        message: 'Multiple catalogue entries match closely. Verify the exact prescribed medicine.',
      });
    } else if (catalogueMatch.status === 'unmatched') {
      itemWarnings.push({
        code: 'unmatched_catalogue',
        severity: 'info',
        field: 'brandName',
        message: 'Not found in the 44-medicine demo catalogue. You can still confirm and search stores.',
      });
    }
    if (!dosageInstructions && !frequency && !duration) {
      itemWarnings.push({
        code: 'instructions_not_legible',
        severity: 'info',
        field: 'dosageInstructions',
        message: 'Dosage instructions were not clearly readable and were intentionally left blank.',
      });
    }
    if (confidence.level === 'low' || uncertainFields.length > 0) {
      itemWarnings.push({
        code: 'uncertain_handwriting',
        severity: 'warning',
        message:
          uncertainFields.length > 0
            ? `Check these fields on the original prescription: ${uncertainFields.join(', ')}.`
            : 'Low confidence reading — please compare closely with the original prescription.',
      });
    }

    const searchKeyword =
      toNullableString(m.searchKeyword, 120) ||
      brandName;

    medicines.push({
      lineId: `rx_med_${idx + 1}`,
      rawText,
      brandName,
      genericComposition,
      strength,
      dosageForm,
      releaseProfile,
      dosageInstructions,
      frequency,
      duration,
      otherInstructions,
      uncertainFields,
      confidence,
      catalogueMatch,
      warnings: itemWarnings,
      status:
        confidence.level === 'low' || uncertainFields.length > 0 || catalogueMatch.releaseProfileMismatch
          ? 'needs_review'
          : catalogueMatch.status,
      searchKeyword,
      confirmed: false,
    });
  });

  if (uncertainItems.length > 0) {
    warnings.push({
      code: 'uncertain_lines_present',
      severity: 'warning',
      message: `${uncertainItems.length} line(s) could not be read reliably and require manual verification.`,
    });
  }
  if (medicines.length === 0 && uncertainItems.length === 0) {
    warnings.push({
      code: 'no_medicines_detected',
      severity: 'warning',
      message: 'No readable medicines were found. Try a clearer photo or type the medicine name directly.',
    });
  }

  const anyLow = medicines.some((m) => m.confidence.level === 'low') || uncertainItems.length > 0;
  const overallConfidence: ExtractionConfidence =
    medicines.length === 0
      ? { level: 'unknown', score: null, note: 'No confirmed medicine readings.' }
      : anyLow
      ? { level: 'low', score: null, note: 'Review every line against the original prescription.' }
      : normalizeConfidence(obj.confidence, 'medium');

  return {
    extractionId: makeExtractionId('rxext'),
    sourceKind: meta.sourceKind,
    isDemoExtraction: Boolean(meta.isDemoExtraction),
    modelUsed: meta.modelUsed ?? null,
    extractedAt: new Date().toISOString(),
    detectedTextSummary:
      toNullableString(obj.detectedTextSummary, 500) ||
      (medicines.length > 0
        ? `Recognized ${medicines.length} medicine line(s) for review.`
        : 'Could not read medicine names reliably from this document.'),
    medicines,
    uncertainItems,
    warnings,
    confidence: overallConfidence,
    safetyDisclaimer: PRESCRIPTION_SAFETY_DISCLAIMER,
  };
}
