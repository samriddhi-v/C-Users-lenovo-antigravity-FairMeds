import type { Timestamp } from 'firebase/firestore';
import type { Language, SupplierProfile } from './fairmeds';

/** Timestamp value accepted in client state and Firestore documents. */
export type ClinicTimestamp = Timestamp | Date | string;

/** Lightweight supplier reference reused from the shared SupplierProfile type. */
export type ClinicSupplierReference = Pick<
  SupplierProfile,
  | 'id'
  | 'name'
  | 'city'
  | 'drugLicenceStatus'
  | 'gstStatus'
  | 'onTimeRate'
  | 'accuracyRate'
  | 'businessContact'
>;

export type ClinicType =
  | 'general'
  | 'specialty'
  | 'polyclinic'
  | 'nursing_home'
  | 'community_health';

export type ClinicRegistrationStatus = 'draft' | 'submitted' | 'verified';

export type ClinicSection =
  | 'dashboard'
  | 'inventory'
  | 'expiry'
  | 'requirements'
  | 'orders'
  | 'reports'
  | 'mitra'
  | 'profile'
  | 'staff'
  | 'settings'
  | 'help';

export type ClinicMemberRole =
  | 'owner'
  | 'doctor'
  | 'nurse'
  | 'pharmacist'
  | 'staff';

export type ClinicPermission =
  | 'manage_clinic'
  | 'manage_members'
  | 'view_inventory'
  | 'manage_inventory'
  | 'dispense_stock'
  | 'manage_requirements'
  | 'approve_requirements'
  | 'manage_orders'
  | 'view_logs'
  | 'export_reports';

export type ClinicUnit =
  | 'strip'
  | 'bottle'
  | 'vial'
  | 'ampoule'
  | 'sachet'
  | 'box'
  | 'pack'
  | 'unit';

export type ClinicMedicineCategory =
  | 'essential'
  | 'opd'
  | 'emergency'
  | 'injectable'
  | 'consumable'
  | 'vaccine'
  | 'other';

export type ClinicFormularyStatus =
  | 'preferred'
  | 'restricted'
  | 'non_formulary'
  | 'discontinued';

export type ClinicStorageCondition =
  | 'room_temp'
  | 'cool_dry'
  | 'refrigerated'
  | 'controlled';

export type ClinicBatchStatus =
  | 'active'
  | 'near_expiry'
  | 'quarantined'
  | 'expired'
  | 'depleted'
  | 'returned';

export type ClinicStockActionType =
  | 'receive'
  | 'dispense'
  | 'transfer_in'
  | 'transfer_out'
  | 'return'
  | 'damage'
  | 'expiry_writeoff'
  | 'correction';

export type ClinicRequirementUrgency = 'routine' | 'priority' | 'urgent';

export type ClinicRequirementStatus =
  | 'draft'
  | 'submitted'
  | 'approved'
  | 'ordered'
  | 'fulfilled'
  | 'cancelled';

export type ClinicSupplierOrderStatus =
  | 'draft'
  | 'ordered'
  | 'partially_received'
  | 'delivered'
  | 'disputed'
  | 'cancelled';

export type ClinicDisputeStatus =
  | 'none'
  | 'open'
  | 'under_review'
  | 'resolved';

/**
 * Clinic tenant profile and registration record.
 * Collection path: /clinics/{clinicId}
 */
export interface ClinicProfile {
  id: string;
  ownerId: string;
  name: string;
  clinicType: ClinicType;
  specialty?: string;
  registrationNo: string;
  gstin?: string;
  gstExempt: boolean;
  address: string;
  city: string;
  state?: string;
  pinCode?: string;
  phone: string;
  email?: string;
  language: Language;
  notificationsEnabled: boolean;
  expiryAlertDays: number;
  lowStockDefault: number;
  registrationStatus: ClinicRegistrationStatus;
  createdAt?: ClinicTimestamp;
  updatedAt?: ClinicTimestamp;
}

/**
 * Clinic staff/member record keyed strictly by Firebase Auth UID.
 * Collection path: /clinics/{clinicId}/members/{memberUid}
 */
export interface ClinicMember {
  /** Must equal `uid` and the Firestore document ID (`memberUid`). */
  id: string;
  clinicId: string;
  uid: string;
  ownerId: string;
  name: string;
  email: string;
  phone?: string;
  department?: string;
  role: ClinicMemberRole;
  permissions: ClinicPermission[];
  active: boolean;
  invitedByUid?: string;
  createdAt?: ClinicTimestamp;
  updatedAt?: ClinicTimestamp;
}

/**
 * Internal dispensary medicine master item (non-retail; no mandatory MRP or patient visibility).
 * Collection path: /clinics/{clinicId}/medicines/{medicineId}
 */
export interface ClinicMedicine {
  id: string;
  clinicId: string;
  ownerId: string;
  brandName: string;
  composition: string;
  strength: string;
  dosageForm: string;
  packSize?: string;
  manufacturer?: string;
  barcode?: string;
  unit: ClinicUnit;
  category: ClinicMedicineCategory;
  formularyStatus: ClinicFormularyStatus;
  storageCondition?: ClinicStorageCondition;
  rackLocation?: string;
  minParLevel: number;
  currentQty: number;
  referenceMrp?: number;
  lastVerifiedAt: string; // YYYY-MM-DD HH:mm
  createdAt?: ClinicTimestamp;
  updatedAt?: ClinicTimestamp;
}

/**
 * Physical batch tracked inside a clinic dispensary.
 * Collection path: /clinics/{clinicId}/batches/{batchId}
 */
export interface ClinicBatch {
  id: string;
  clinicId: string;
  ownerId: string;
  medicineId: string;
  brandName: string;
  batchNumber: string;
  expiryDate: string; // YYYY-MM-DD
  quantity: number;
  unitCost?: number;
  mrp?: number;
  supplierId?: string;
  supplierName?: string;
  orderId?: string;
  receivedDate?: string; // YYYY-MM-DD
  department?: string;
  status: ClinicBatchStatus;
  notes?: string;
  createdAt?: ClinicTimestamp;
  updatedAt?: ClinicTimestamp;
}

/**
 * Immutable append-only clinic stock movement audit log.
 * Collection path: /clinics/{clinicId}/stockLogs/{logId}
 */
export interface ClinicStockLog {
  id: string;
  clinicId: string;
  ownerId: string;
  medicineId: string;
  batchId?: string;
  brandName: string;
  batchNumber: string;
  actionType: ClinicStockActionType;
  deltaQty: number;
  quantityAfter?: number;
  department?: string;
  referenceOrderId?: string;
  referenceRequirementId?: string;
  reason: string;
  performedByUid: string;
  performedByName: string;
  createdAt?: ClinicTimestamp;
}

/**
 * Internal department medicine requisition / indent request.
 * Collection path: /clinics/{clinicId}/requirements/{requirementId}
 */
export interface ClinicRequirement {
  id: string;
  clinicId: string;
  ownerId: string;
  medicineId?: string;
  medicineName: string;
  composition?: string;
  strength?: string;
  unit: ClinicUnit;
  department: string;
  requestedQty: number;
  approvedQty?: number;
  fulfilledQty?: number;
  urgency: ClinicRequirementUrgency;
  requiredByDate?: string; // YYYY-MM-DD
  status: ClinicRequirementStatus;
  requestedByUid: string;
  requestedByName: string;
  approvedByUid?: string;
  linkedOrderId?: string;
  notes?: string;
  createdAt?: ClinicTimestamp;
  updatedAt?: ClinicTimestamp;
}

/**
 * Purchase order line item stored as a dedicated subcollection document.
 * Collection path: /clinics/{clinicId}/supplierOrders/{orderId}/lineItems/{lineItemId}
 */
export interface ClinicSupplierOrderLineItem {
  /** Must strictly match the Firestore document ID (`lineItemId`). */
  id: string;
  clinicId: string;
  ownerId: string;
  /** Must strictly match the parent order document ID (`orderId`). */
  orderId: string;
  /** Optional reference to /clinics/{clinicId}/medicines/{medicineId}. */
  medicineId?: string;
  medicineName: string;
  strength?: string;
  unit: ClinicUnit;
  orderedQty: number;
  receivedQty: number;
  unitCost?: number;
  createdAt?: ClinicTimestamp;
  updatedAt?: ClinicTimestamp;
}

/**
 * Supplier purchase order supporting partial receipt, delivery confirmation, and disputes.
 * Line items live in /clinics/{clinicId}/supplierOrders/{orderId}/lineItems/{lineItemId}.
 * Collection path: /clinics/{clinicId}/supplierOrders/{orderId}
 */
export interface ClinicSupplierOrder {
  id: string;
  clinicId: string;
  ownerId: string;
  supplierId: string;
  supplierName: string;
  orderNumber: string;
  itemsSummary: string;
  /** Count of child line-item documents in the /lineItems subcollection (0..500). */
  lineItemCount: number;
  /** Bounded to <= 20 unique linked requirement IDs (all elements validated). */
  requirementIds: string[];
  totalOrderedQty: number;
  totalReceivedQty: number;
  totalAmount?: number;
  expectedDeliveryDate?: string; // YYYY-MM-DD (validated calendar date)
  deliveredAt?: ClinicTimestamp;
  invoiceNumber?: string;
  status: ClinicSupplierOrderStatus;
  disputeStatus?: ClinicDisputeStatus;
  disputeReason?: string;
  disputeNotes?: string;
  createdByUid: string;
  receivedByUid?: string;
  notes?: string;
  createdAt?: ClinicTimestamp;
  updatedAt?: ClinicTimestamp;
}
