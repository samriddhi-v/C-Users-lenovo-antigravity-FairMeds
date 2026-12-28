import type { ReleaseProfile } from './catalogue';
import type { BarcodeValidationResult } from './barcode';

export type ExtractionConfidenceLevel = 'high' | 'medium' | 'low' | 'unknown';

export interface ExtractionConfidence {
  level: ExtractionConfidenceLevel;
  /** Optional 0..1 advisory score reported by the extraction stage (never a clinical guarantee). */
  score: number | null;
  note?: string;
}

export type ExtractionWarningSeverity = 'error' | 'warning' | 'info';

export interface ExtractionWarning {
  code: string;
  severity: ExtractionWarningSeverity;
  field?: string;
  message: string;
}

export type CatalogueMatchStatus =
  | 'exact_match'
  | 'probable_match'
  | 'ambiguous'
  | 'unmatched'
  | 'needs_review'
  | 'confirmed';

export type CatalogueMatchMethod =
  | 'barcode'
  | 'barcode_and_name'
  | 'brand'
  | 'formulation'
  | 'text_similarity'
  | 'manual'
  | 'none';

export interface CatalogueMatchCandidate {
  /** Verified barcode key from CENTRAL_MEDICINE_CATALOGUE only (never model-invented). */
  catalogueId: string;
  brandName: string;
  composition: string;
  strength: string;
  dosageForm: string;
  packSize: string;
  manufacturer: string;
  mrp: number;
  releaseProfile: ReleaseProfile;
  score: number;
  matchReason: string;
}

export interface CatalogueMatchResult {
  status: CatalogueMatchStatus;
  method: CatalogueMatchMethod;
  /** Verified catalogue ID (`barcode` in CENTRAL_MEDICINE_CATALOGUE). Null when unmatched/ambiguous. */
  catalogueId: string | null;
  matchedEntry: CatalogueMatchCandidate | null;
  candidates: CatalogueMatchCandidate[];
  barcodeValidation: BarcodeValidationResult | null;
  barcodeAiConflict: boolean;
  releaseProfileMismatch: boolean;
  note?: string;
}

export interface InvoiceHeader {
  supplierName: string | null;
  supplierGstin: string | null;
  supplierDrugLicence: string | null;
  invoiceNumber: string | null;
  invoiceDate: string | null;
  poReference: string | null;
  subtotal: number | null;
  taxableValue: number | null;
  cgst: number | null;
  sgst: number | null;
  igst: number | null;
  totalAmount: number | null;
}

export interface InvoiceLineItem {
  lineId: string;
  /** Raw text exactly as printed/read from the invoice document. */
  rawPrintedName: string;
  /** Normalized editable medicine/brand name. */
  brandName: string;
  genericComposition: string | null;
  strength: string | null;
  dosageForm: string | null;
  packSize: string | null;
  /** Preserved unit label (e.g. "Strip", "Bottle", "Box", "Vial"). Never assume units = tablets. */
  unit: string | null;
  manufacturer: string | null;
  printedBarcode: string | null;
  batchNumber: string | null;
  expiryDate: string | null;
  quantity: number | null;
  freeQuantity: number | null;
  purchasePrice: number | null;
  mrp: number | null;
  discountPercent: number | null;
  gstPercent: number | null;
  lineTotal: number | null;
  uncertainFields: string[];
  confidence: ExtractionConfidence;
  catalogueMatch: CatalogueMatchResult;
  warnings: ExtractionWarning[];
  status: CatalogueMatchStatus;
  /** Client-only review flag allowing pharmacists to exclude invalid rows while keeping valid ones. */
  excluded?: boolean;
}

export type ExtractionSourceKind = 'image' | 'pdf' | 'text' | 'demo';

export interface InvoiceExtractionResult {
  extractionId: string;
  sourceKind: ExtractionSourceKind;
  isDemoExtraction: boolean;
  modelUsed: string | null;
  extractedAt: string;
  header: InvoiceHeader;
  items: InvoiceLineItem[];
  warnings: ExtractionWarning[];
  computedItemsSum: number | null;
  computedTaxSum: number | null;
  invoiceTotalMismatch: boolean;
  notes: string;
  /** Raw concise OCR/model note kept separate from verified catalogue records. */
  rawDocumentNote: string | null;
  confidence: ExtractionConfidence;
}

export interface PrescriptionMedicine {
  lineId: string;
  /** Raw written/printed line as read from the prescription. */
  rawText: string;
  /** Editable recognized medicine/brand name. */
  brandName: string;
  genericComposition: string | null;
  strength: string | null;
  dosageForm: string | null;
  releaseProfile: ReleaseProfile | null;
  /** Explicitly null when not clearly legible — never inferred. */
  dosageInstructions: string | null;
  /** Explicitly null when not clearly legible — never inferred. */
  frequency: string | null;
  /** Explicitly null when not clearly legible — never inferred. */
  duration: string | null;
  otherInstructions: string | null;
  uncertainFields: string[];
  confidence: ExtractionConfidence;
  catalogueMatch: CatalogueMatchResult;
  warnings: ExtractionWarning[];
  status: CatalogueMatchStatus;
  searchKeyword: string;
  /** Pharmacist/patient review confirmation required before searching. */
  confirmed?: boolean;
}

export interface PrescriptionUncertainItem {
  lineId: string;
  rawSnippet: string;
  reason: string;
  confidence: ExtractionConfidence;
}

export interface PrescriptionExtractionResult {
  extractionId: string;
  sourceKind: ExtractionSourceKind;
  isDemoExtraction: boolean;
  modelUsed: string | null;
  extractedAt: string;
  detectedTextSummary: string;
  medicines: PrescriptionMedicine[];
  uncertainItems: PrescriptionUncertainItem[];
  warnings: ExtractionWarning[];
  confidence: ExtractionConfidence;
  safetyDisclaimer: string;
}

export type DocumentValidationResult =
  | {
      ok: true;
      kind: 'image' | 'pdf' | 'text';
      mimeType: string | null;
      base64Data: string | null;
      decodedBytes: number;
      textContent: string | null;
      safeFilename: string;
    }
  | {
      ok: false;
      status: 400 | 413 | 415;
      error: string;
    };

export interface BatchConflictInfo {
  lineIndex: number;
  batchNumber: string;
  reason: 'existing_batch_conflict' | 'existing_batch_duplicate' | 'intra_invoice_duplicate';
  message: string;
  severity: 'error' | 'warning';
}
