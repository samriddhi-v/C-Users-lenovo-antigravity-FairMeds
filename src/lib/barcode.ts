import { lookupCatalogueByBarcode } from './catalogue.js';
import type { CatalogueMedicine } from '../types/fairmeds';

export type BarcodeFormatKind = 'EAN-13' | 'EAN-8' | 'UPC-A' | 'CODE-128' | 'UNKNOWN';

export type BarcodeChecksumStatus =
  | 'valid_gs1'
  | 'demo_catalogue_format'
  | 'invalid_checksum'
  | 'not_applicable'
  | 'invalid_format';

export interface BarcodeValidationResult {
  raw: string;
  normalized: string;
  format: BarcodeFormatKind;
  isValidForLookup: boolean;
  checksumStatus: BarcodeChecksumStatus;
  /** Concise human-readable status message explaining validation outcome. */
  message: string;
}

export interface BarcodeLookupResult {
  validation: BarcodeValidationResult;
  match: CatalogueMedicine | null;
}

/** Strips surrounding whitespace and common visual separator dashes/spaces. */
export function normalizeBarcodeInput(raw: string): string {
  return raw.trim().replace(/[\s-]+/g, '');
}

function computeMod10CheckDigit(digits: string, weightsFromRight: readonly number[]): number {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    const digit = digits.charCodeAt(digits.length - 1 - i) - 48;
    const weight = weightsFromRight[i % weightsFromRight.length];
    sum += digit * weight;
  }
  return (10 - (sum % 10)) % 10;
}

/** Standard GS1 Modulo-10 check digit for a 12-digit EAN-13 payload. */
export function computeEan13CheckDigit(digits12: string): number {
  if (!/^\d{12}$/.test(digits12)) {
    throw new Error('EAN-13 payload must contain exactly 12 digits.');
  }
  return computeMod10CheckDigit(digits12, [3, 1]);
}

/** Standard GS1 Modulo-10 check digit for a 7-digit EAN-8 payload. */
export function computeEan8CheckDigit(digits7: string): number {
  if (!/^\d{7}$/.test(digits7)) {
    throw new Error('EAN-8 payload must contain exactly 7 digits.');
  }
  return computeMod10CheckDigit(digits7, [3, 1]);
}

/** Standard GS1 Modulo-10 check digit for an 11-digit UPC-A payload. */
export function computeUpcACheckDigit(digits11: string): number {
  if (!/^\d{11}$/.test(digits11)) {
    throw new Error('UPC-A payload must contain exactly 11 digits.');
  }
  return computeMod10CheckDigit(digits11, [3, 1]);
}

export function hasValidGs1CheckDigit(code: string): boolean {
  if (/^\d{13}$/.test(code)) {
    return computeEan13CheckDigit(code.slice(0, 12)) === Number(code[12]);
  }
  if (/^\d{8}$/.test(code)) {
    return computeEan8CheckDigit(code.slice(0, 7)) === Number(code[7]);
  }
  if (/^\d{12}$/.test(code)) {
    return computeUpcACheckDigit(code.slice(0, 11)) === Number(code[11]);
  }
  return false;
}

/**
 * Validates a scanned or manually entered medicine barcode.
 *
 * Rules:
 * - Numeric 13-digit codes (EAN-13, preferred), 8-digit (EAN-8), and 12-digit (UPC-A)
 *   are checked against the real GS1 modulo-10 check digit.
 * - Existing FairMeds demo reference catalogue codes use 13-digit placeholder strings
 *   (`8901234560012`..`8901234560449`) whose final digits are non-GS1. Those are
 *   accepted specifically for catalogue lookup and honestly labelled as
 *   `demo_catalogue_format` instead of falsely passing GS1 validation.
 * - Non-matching numeric codes with bad check digits or invalid lengths are rejected
 *   with actionable feedback.
 * - Printable ASCII Code-128 strings (4–32 chars, containing letters) are permitted
 *   for lookup with `not_applicable` checksum status.
 */
export function validateBarcode(raw: string): BarcodeValidationResult {
  const normalized = normalizeBarcodeInput(raw);

  if (!normalized) {
    return {
      raw,
      normalized,
      format: 'UNKNOWN',
      isValidForLookup: false,
      checksumStatus: 'invalid_format',
      message: 'Enter or scan a product barcode (EAN-13 preferred, 13 digits).',
    };
  }

  const isDigitsOnly = /^\d+$/.test(normalized);

  if (isDigitsOnly) {
    if (normalized.length === 13) {
      if (hasValidGs1CheckDigit(normalized)) {
        return {
          raw,
          normalized,
          format: 'EAN-13',
          isValidForLookup: true,
          checksumStatus: 'valid_gs1',
          message: 'Valid EAN-13 barcode (GS1 check digit verified).',
        };
      }
      if (lookupCatalogueByBarcode(normalized)) {
        return {
          raw,
          normalized,
          format: 'EAN-13',
          isValidForLookup: true,
          checksumStatus: 'demo_catalogue_format',
          message: 'Matched FairMeds reference catalogue ID (demo format, non-GS1 check digit).',
        };
      }
      const expected = computeEan13CheckDigit(normalized.slice(0, 12));
      return {
        raw,
        normalized,
        format: 'EAN-13',
        isValidForLookup: false,
        checksumStatus: 'invalid_checksum',
        message: `Invalid EAN-13 check digit (expected ${expected}, got ${normalized[12]}). Check for a typo or re-scan.`,
      };
    }

    if (normalized.length === 8) {
      if (hasValidGs1CheckDigit(normalized)) {
        return {
          raw,
          normalized,
          format: 'EAN-8',
          isValidForLookup: true,
          checksumStatus: 'valid_gs1',
          message: 'Valid EAN-8 barcode (GS1 check digit verified).',
        };
      }
      const expected = computeEan8CheckDigit(normalized.slice(0, 7));
      return {
        raw,
        normalized,
        format: 'EAN-8',
        isValidForLookup: false,
        checksumStatus: 'invalid_checksum',
        message: `Invalid EAN-8 check digit (expected ${expected}, got ${normalized[7]}). Re-scan or verify digits.`,
      };
    }

    if (normalized.length === 12) {
      if (hasValidGs1CheckDigit(normalized)) {
        return {
          raw,
          normalized,
          format: 'UPC-A',
          isValidForLookup: true,
          checksumStatus: 'valid_gs1',
          message: 'Valid UPC-A barcode (GS1 check digit verified).',
        };
      }
      const expected = computeUpcACheckDigit(normalized.slice(0, 11));
      return {
        raw,
        normalized,
        format: 'UPC-A',
        isValidForLookup: false,
        checksumStatus: 'invalid_checksum',
        message: `Invalid UPC-A check digit (expected ${expected}, got ${normalized[11]}). Re-scan or verify digits.`,
      };
    }

    return {
      raw,
      normalized,
      format: 'UNKNOWN',
      isValidForLookup: false,
      checksumStatus: 'invalid_format',
      message: `Numeric barcode has ${normalized.length} digits. Supported lengths are 13 (EAN-13), 12 (UPC-A), or 8 (EAN-8).`,
    };
  }

  // Printable alphanumeric Code-128 style labels (no control characters)
  if (/^[A-Za-z0-9._/]{4,32}$/.test(normalized)) {
    return {
      raw,
      normalized,
      format: 'CODE-128',
      isValidForLookup: true,
      checksumStatus: 'not_applicable',
      message: 'Code-128 / alphanumeric barcode decoded. Ready for catalogue lookup.',
    };
  }

  return {
    raw,
    normalized,
    format: 'UNKNOWN',
    isValidForLookup: false,
    checksumStatus: 'invalid_format',
    message: 'Unsupported barcode format. Use an EAN-13 (preferred), EAN-8, UPC-A, or Code-128 barcode.',
  };
}

/**
 * Validates the barcode first, then performs an exact lookup against the structured
 * medicine catalogue. Never invents or guesses medicine records.
 */
export function lookupAndValidateCatalogueBarcode(raw: string): BarcodeLookupResult {
  const validation = validateBarcode(raw);
  if (!validation.isValidForLookup) {
    return { validation, match: null };
  }
  const match = lookupCatalogueByBarcode(validation.normalized);
  return { validation, match };
}
