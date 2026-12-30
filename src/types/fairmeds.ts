import type { Timestamp } from 'firebase/firestore';

export type Language = 'en' | 'hi';

export type WorkspaceSection =
  | 'home'
  | 'my_stock'
  | 'stock_management'
  | 'find_medicines'
  | 'suppliers_orders'
  | 'reports';

export interface PharmacyProfile {
  id: string;
  ownerId: string;
  name: string;
  drugLicenceNo: string;
  gstin: string;
  address: string;
  city: string;
  phone: string;
  language: Language;
  notificationsEnabled: boolean;
  expiryAlertDays: number;
  lowStockDefault: number;
  createdAt?: Timestamp | Date | string;
  updatedAt?: Timestamp | Date | string;
}

export interface MedicineItem {
  id: string;
  pharmacyId: string;
  ownerId: string;
  brandName: string;
  composition: string;
  strength: string;
  dosageForm: string;
  manufacturer: string;
  mrp: number;
  reorderThreshold: number;
  totalQty: number;
  patientVisible: boolean;
  fastSlowClass: 'fast' | 'moderate' | 'slow';
  lastVerifiedAt: string; // YYYY-MM-DD HH:mm
  updatedAtLabel?: string;
}

export interface MedicineBatch {
  id: string;
  pharmacyId: string;
  ownerId: string;
  medicineId: string;
  brandName: string;
  batchNumber: string;
  expiryDate: string; // YYYY-MM-DD
  quantity: number;
  purchasePrice: number;
  mrp: number;
  supplierName: string;
  status: 'active' | 'near_expiry' | 'returned' | 'rescued' | 'expired';
  lastUpdated: string;
}

export interface StockLogEntry {
  id: string;
  pharmacyId: string;
  ownerId: string;
  medicineId: string;
  brandName: string;
  batchNumber: string;
  actionType: 'add' | 'sale' | 'return' | 'damage' | 'correction' | 'invoice' | 'rescue' | 'edit';
  deltaQty: number;
  reason: string;
  performedBy: string;
  timestampLabel: string;
}

export interface InvoiceRecord {
  id: string;
  pharmacyId: string;
  ownerId: string;
  invoiceNumber: string;
  supplierName: string;
  invoiceDate: string;
  totalAmount: number;
  status: 'pending_verification' | 'verified' | 'approved';
  sourceType: 'image' | 'pdf' | 'spreadsheet' | 'voice' | 'manual';
  itemCount: number;
  notes: string;
}

export interface RescueCase {
  id: string;
  pharmacyId: string;
  ownerId: string;
  batchId: string;
  medicineId: string;
  brandName: string;
  batchNumber: string;
  expiryDate: string;
  quantity: number;
  valueAtRisk: number;
  recoveredAmount: number;
  actionType: 'supplier_return' | 'inter_pharmacy_transfer' | 'discount_clearance' | 'write_off';
  status: 'open' | 'in_progress' | 'resolved';
  notes: string;
}

export interface SupplierOrder {
  id: string;
  pharmacyId: string;
  ownerId: string;
  supplierId: string;
  supplierName: string;
  itemsSummary: string;
  totalAmount: number;
  status: 'ordered' | 'delivered' | 'disputed';
  disputeReason: string;
  dateLabel: string;
}

export interface PoolRequest {
  id: string;
  pharmacyId: string;
  ownerId: string;
  poolId: string;
  medicineName: string;
  composition: string;
  quantity: number;
  maxUnitPrice: number;
  status: 'queued_private' | 'aggregated_rfq' | 'approved' | 'declined' | 'delivered';
}

export const DELIVERY_FEEDBACK_NOTE_MAX_LENGTH = 300;
export const DELIVERY_FEEDBACK_REVIEW_REASON_MAX_LENGTH = 300;
export const DELIVERY_FEEDBACK_MAX_ISSUES = 6;

export type DeliveryFeedbackOutcome =
  | 'on_time'
  | 'late'
  | 'received_with_issues'
  | 'not_yet_received';

export type DeliveryFeedbackIssueCategory =
  | 'late_delivery'
  | 'missing_items'
  | 'damaged_packaging'
  | 'incorrect_products'
  | 'quality_concern'
  | 'other';

export type DeliveryFeedbackReviewStatus =
  | 'pending'
  | 'confirmed'
  | 'rejected'
  | 'resolved';

export interface DeliveryFeedbackRecord {
  id: string;
  pharmacyId: string;
  supplierId: string;
  orderId: string;
  submitterId: string;
  submittedAt: string; // YYYY-MM-DD HH:mm
  outcome: DeliveryFeedbackOutcome;
  issueCategories: DeliveryFeedbackIssueCategory[];
  note?: string;
  reviewStatus: DeliveryFeedbackReviewStatus;
  reviewerId?: string;
  reviewedAt?: string;
  reviewReason?: string;
  isDemo?: boolean;
}

export interface PublicAvailabilityItem {
  id: string;
  pharmacyId: string;
  ownerId: string;
  storeName: string;
  locality: string;
  city: string;
  timings: string;
  // Optional forward-compatible public location/contact fields.
  // Note: firestore.rules `isValidPublicAvailability` currently allows only the core required keys above
  // (contactPhone, address, pinCode, latitude, longitude are not yet permitted in live Firestore writes).
  contactPhone?: string;
  address?: string;
  pinCode?: string;
  latitude?: number;
  longitude?: number;
  brandName: string;
  composition: string;
  strength: string;
  dosageForm: string;
  mrp: number;
  inStock: boolean;
  alternatives: string[];
  lastVerifiedAt: string; // YYYY-MM-DD HH:mm
  isPublic: boolean;
}

export interface SupplierProfile {
  id: string;
  name: string;
  city: string;
  distanceKm: number;
  drugLicenceStatus: 'verified' | 'pending';
  gstStatus: 'verified' | 'pending';
  confirmedOrdersCount: number;
  onTimeRate: number;
  accuracyRate: number;
  isNewSmallSupplier: boolean;
  specialties: string[];
  catalogSummary: string[];
  businessContact: string;
  locality: string;
  isPublic: boolean;
  ownerId: string;
}

export interface ProcurementPoolItem {
  id: string;
  medicineName: string;
  composition: string;
  strength: string;
  participatingCount: number;
  thresholdCount: number;
  totalAggregatedQty: number;
  status: 'collecting' | 'rfq_open' | 'quotes_ready' | 'approved' | 'dispatched';
  baselineUnitPrice: number;
  bestQuotePrice: number;
  bestSupplierName: string;
  quotesSummary: string[];
  rfqDraftText?: string;
  isPublic: boolean;
  ownerId: string;
}

export interface ExtractedInvoiceItem {
  brandName: string;
  composition: string;
  strength: string;
  dosageForm: string;
  packSize?: string;
  unit?: string;
  manufacturer: string;
  printedBarcode?: string;
  catalogueId?: string;
  batchNumber: string;
  expiryDate: string;
  quantity: number;
  freeQuantity?: number;
  purchasePrice: number;
  mrp: number;
  discountPercent?: number;
  gstPercent?: number;
  lineTotal?: number;
  confidenceNote?: string;
  uncertainFields?: string[];
}

export interface ExtractedInvoicePayload {
  invoiceNumber: string;
  supplierName: string;
  invoiceDate: string;
  totalAmount: number;
  notes: string;
  isDemoExtraction?: boolean;
  items: ExtractedInvoiceItem[];
}

export interface CatalogueMedicine {
  barcode: string;
  brandName: string;
  composition: string;
  strength: string;
  dosageForm: string;
  packSize: string;
  manufacturer: string;
  mrp: number;
  alternatives: string[];
}

export interface MedicineIdentificationResult {
  brandName: string;
  genericComposition: string;
  strength: string;
  dosageForm: string;
  packSize: string;
  manufacturer: string;
  batchNumber: string;
  expiryDate: string;
  mrp: number | null;
  uncertainFields: string[];
  authenticityNotice: string;
  catalogueMatches: CatalogueMedicine[];
}

export interface VoiceStockInterpretation {
  transcript: string;
  intent: 'add_stock' | 'record_sale' | 'update_expiry' | 'check_stock' | 'unclear';
  brandName: string;
  composition: string;
  strength: string;
  dosageForm: string;
  packSize: string;
  batchNumber: string;
  expiryDate: string;
  quantity: number | null;
  mrp: number | null;
  purchasePrice: number | null;
  supplierName: string;
  needsClarification: boolean;
  clarificationPrompt: string;
  confirmationEn: string;
  confirmationHi: string;
}

export interface AssistantDraftAction {
  type: 'navigate' | 'prefill_add_stock' | 'prefill_pool_demand';
  section?: WorkspaceSection;
  filter?: 'all' | 'low' | 'expiring' | 'out';
  subAction?: 'add' | 'invoice' | 'barcode' | 'edit' | 'activity';
  stockDraft?: {
    brandName: string;
    composition?: string;
    strength?: string;
    dosageForm?: string;
    batchNumber?: string;
    expiryDate?: string;
    quantity?: number;
    mrp?: number;
    purchasePrice?: number;
  };
  poolDraft?: {
    medicineName: string;
    composition?: string;
    strength?: string;
    dosageForm?: string;
    packSize?: string;
    quantity: number;
    maxUnitPrice?: number;
    requiredByDate?: string;
  };
}

