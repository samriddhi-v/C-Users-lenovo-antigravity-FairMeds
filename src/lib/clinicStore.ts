import {
  collection,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  where,
  type DocumentData,
  type FieldValue,
  type QueryConstraint,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import {
  CENTRAL_MEDICINE_CATALOGUE,
  findCatalogueEntry,
  findCatalogueMatches,
  lookupCatalogueByBarcode,
} from './catalogue';
import type {
  ClinicBatch,
  ClinicBatchStatus,
  ClinicDisputeStatus,
  ClinicFormularyStatus,
  ClinicMedicine,
  ClinicMedicineCategory,
  ClinicMember,
  ClinicMemberRole,
  ClinicPermission,
  ClinicProfile,
  ClinicRegistrationStatus,
  ClinicRequirement,
  ClinicRequirementStatus,
  ClinicRequirementUrgency,
  ClinicStockActionType,
  ClinicStockLog,
  ClinicStorageCondition,
  ClinicSupplierOrder,
  ClinicSupplierOrderLineItem,
  ClinicSupplierOrderStatus,
  ClinicSupplierReference,
  ClinicType,
  ClinicUnit,
} from '../types/clinic';
import type { Language, SupplierProfile } from '../types/fairmeds';
import { formatIsoNowMinute } from './clinicUtils';

/**
 * Re-export read-only central medicine catalogue utilities for future Clinic formulary lookup.
 * Clinic inventory documents remain completely separate from Pharmacy inventory.
 */
export {
  CENTRAL_MEDICINE_CATALOGUE,
  findCatalogueEntry,
  findCatalogueMatches,
  lookupCatalogueByBarcode,
};

// ---------------------------------------------------------------------------
// Constants aligned verbatim with firebase-blueprint.json & firestore.rules
// ---------------------------------------------------------------------------

const ID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;
const PIN_PATTERN = /^\d{6}$/;
const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

const CLINIC_TYPES: readonly ClinicType[] = [
  'general',
  'specialty',
  'polyclinic',
  'nursing_home',
  'community_health',
];

const LANGUAGES: readonly Language[] = ['en', 'hi'];

const NON_OWNER_ROLES: readonly Exclude<ClinicMemberRole, 'owner'>[] = [
  'doctor',
  'nurse',
  'pharmacist',
  'staff',
];

export const ALL_CLINIC_PERMISSIONS: readonly ClinicPermission[] = [
  'manage_clinic',
  'manage_members',
  'view_inventory',
  'manage_inventory',
  'dispense_stock',
  'manage_requirements',
  'approve_requirements',
  'manage_orders',
  'view_logs',
  'export_reports',
] as const;

const PERMISSION_SET: ReadonlySet<string> = new Set(ALL_CLINIC_PERMISSIONS);

export const DEFAULT_CLINIC_ROLE_PERMISSIONS: Record<
  Exclude<ClinicMemberRole, 'owner'>,
  ClinicPermission[]
> = {
  pharmacist: [
    'view_inventory',
    'manage_inventory',
    'dispense_stock',
    'manage_requirements',
    'approve_requirements',
    'manage_orders',
    'view_logs',
  ],
  doctor: [
    'view_inventory',
    'dispense_stock',
    'manage_requirements',
    'approve_requirements',
    'view_logs',
  ],
  nurse: ['view_inventory', 'dispense_stock', 'manage_requirements'],
  staff: ['view_inventory', 'manage_requirements'],
};

const CLINIC_UNITS: readonly ClinicUnit[] = [
  'strip',
  'bottle',
  'vial',
  'ampoule',
  'sachet',
  'box',
  'pack',
  'unit',
];

export const CLINIC_COLLECTION_LIMITS = {
  members: 50,
  medicines: 150,
  batches: 200,
  stockLogs: 150,
  requirements: 150,
  supplierOrders: 150,
  orderLineItems: 500,
  suppliers: 50,
} as const;

const FORBIDDEN_PROFILE_UPDATE_KEYS = new Set([
  'id',
  'clinicId',
  'ownerId',
  'createdAt',
  'updatedAt',
]);

const ALLOWED_PROFILE_UPDATE_KEYS = new Set([
  'name',
  'clinicType',
  'specialty',
  'registrationNo',
  'gstin',
  'gstExempt',
  'address',
  'city',
  'state',
  'pinCode',
  'phone',
  'email',
  'language',
  'notificationsEnabled',
  'expiryAlertDays',
  'lowStockDefault',
  'registrationStatus',
]);

const FORBIDDEN_MEMBER_UPDATE_KEYS = new Set([
  'id',
  'clinicId',
  'uid',
  'ownerId',
  'email',
  'invitedByUid',
  'createdAt',
  'updatedAt',
]);

const ALLOWED_MEMBER_UPDATE_KEYS = new Set([
  'name',
  'phone',
  'department',
  'role',
  'permissions',
  'active',
]);

// ---------------------------------------------------------------------------
// Error type & DTOs
// ---------------------------------------------------------------------------

export type ClinicStoreErrorCode =
  | 'CLINIC_AUTH_REQUIRED'
  | 'CLINIC_EMAIL_UNVERIFIED'
  | 'CLINIC_VALIDATION_ERROR'
  | 'CLINIC_FORBIDDEN'
  | 'CLINIC_CONFLICT'
  | 'CLINIC_NOT_FOUND';

export class ClinicStoreError extends Error {
  public readonly code: ClinicStoreErrorCode;

  constructor(code: ClinicStoreErrorCode, message: string) {
    super(message);
    this.name = 'ClinicStoreError';
    this.code = code;
  }
}

export interface CreateClinicInput {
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
  language?: Language;
  notificationsEnabled?: boolean;
  expiryAlertDays?: number;
  lowStockDefault?: number;
  registrationStatus?: Extract<ClinicRegistrationStatus, 'draft' | 'submitted'>;
  ownerName?: string;
  ownerPhone?: string;
  ownerDepartment?: string;
}

export interface UpdateClinicProfileInput {
  name?: string;
  clinicType?: ClinicType;
  specialty?: string | null;
  registrationNo?: string;
  gstin?: string | null;
  gstExempt?: boolean;
  address?: string;
  city?: string;
  state?: string | null;
  pinCode?: string | null;
  phone?: string;
  email?: string | null;
  language?: Language;
  notificationsEnabled?: boolean;
  expiryAlertDays?: number;
  lowStockDefault?: number;
  registrationStatus?: Extract<ClinicRegistrationStatus, 'draft' | 'submitted'>;
}

export interface AddClinicMemberInput {
  uid: string;
  name: string;
  email: string;
  phone?: string;
  department?: string;
  role: Exclude<ClinicMemberRole, 'owner'>;
  permissions?: ClinicPermission[];
}

export interface UpdateClinicMemberInput {
  name?: string;
  phone?: string | null;
  department?: string | null;
  role?: ClinicMemberRole;
  permissions?: ClinicPermission[];
  active?: boolean;
}

export interface ClinicListOptions {
  maxResults?: number;
}

export interface ClinicBatchReadOptions extends ClinicListOptions {
  medicineId?: string;
}

export interface ClinicStockLogReadOptions extends ClinicListOptions {
  medicineId?: string;
}

export interface ClinicRequirementReadOptions extends ClinicListOptions {
  /** Scope query to current user's own requisitions (for members without broad view perms). */
  onlyMine?: boolean;
}

export interface ClinicSupplierOrderReadOptions extends ClinicListOptions {
  supplierId?: string;
}

// ---------------------------------------------------------------------------
// Auth & validation helpers
// ---------------------------------------------------------------------------

function requireSignedInUser() {
  const user = auth.currentUser;
  if (!user) {
    throw new ClinicStoreError(
      'CLINIC_AUTH_REQUIRED',
      'You must be signed in to access Clinic data.'
    );
  }
  return user;
}

function requireVerifiedUser() {
  const user = requireSignedInUser();
  if (!user.emailVerified) {
    throw new ClinicStoreError(
      'CLINIC_EMAIL_UNVERIFIED',
      'Please verify your email address before modifying Clinic records.'
    );
  }
  return user;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function clampLimit(requested: number | undefined, fallback: number): number {
  if (typeof requested !== 'number' || !Number.isFinite(requested)) return fallback;
  return Math.max(1, Math.min(Math.floor(requested), fallback));
}

function assertStringRange(
  value: unknown,
  field: string,
  minLen: number,
  maxLen: number
): string {
  if (typeof value !== 'string') {
    throw new ClinicStoreError('CLINIC_VALIDATION_ERROR', `${field} must be a string.`);
  }
  const trimmed = value.trim();
  if (trimmed.length < minLen || trimmed.length > maxLen) {
    throw new ClinicStoreError(
      'CLINIC_VALIDATION_ERROR',
      `${field} must be between ${minLen} and ${maxLen} characters.`
    );
  }
  return trimmed;
}

function assertNumberRange(
  value: unknown,
  field: string,
  minVal: number,
  maxVal: number
): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new ClinicStoreError('CLINIC_VALIDATION_ERROR', `${field} must be a valid number.`);
  }
  if (value < minVal || value > maxVal) {
    throw new ClinicStoreError(
      'CLINIC_VALIDATION_ERROR',
      `${field} must be between ${minVal} and ${maxVal}.`
    );
  }
  return value;
}

function assertEmail(value: unknown, field = 'email'): string {
  const email = assertStringRange(value, field, 4, 160).toLowerCase();
  if (!EMAIL_PATTERN.test(email)) {
    throw new ClinicStoreError('CLINIC_VALIDATION_ERROR', `${field} must be a valid email address.`);
  }
  return email;
}

function assertPinCode(value: unknown): string {
  const pin = assertStringRange(value, 'pinCode', 6, 6);
  if (!PIN_PATTERN.test(pin)) {
    throw new ClinicStoreError('CLINIC_VALIDATION_ERROR', 'pinCode must be a 6-digit PIN code.');
  }
  return pin;
}

export function validateClinicId(value: unknown, label = 'clinicId'): string {
  if (typeof value !== 'string' || !ID_PATTERN.test(value.trim())) {
    throw new ClinicStoreError(
      'CLINIC_VALIDATION_ERROR',
      `${label} must be 1–128 alphanumeric, underscore, or hyphen characters.`
    );
  }
  return value.trim();
}

export function validatePermissionsList(value: unknown): ClinicPermission[] {
  if (!Array.isArray(value)) {
    throw new ClinicStoreError(
      'CLINIC_VALIDATION_ERROR',
      'permissions must be an array of valid Clinic permissions.'
    );
  }
  const unique: ClinicPermission[] = [];
  for (const item of value) {
    if (typeof item !== 'string' || !PERMISSION_SET.has(item)) {
      throw new ClinicStoreError(
        'CLINIC_VALIDATION_ERROR',
        `Invalid Clinic permission: ${String(item)}.`
      );
    }
    const perm = item as ClinicPermission;
    if (!unique.includes(perm)) {
      unique.push(perm);
    }
  }
  if (unique.length > ALL_CLINIC_PERMISSIONS.length) {
    throw new ClinicStoreError(
      'CLINIC_VALIDATION_ERROR',
      `permissions cannot exceed ${ALL_CLINIC_PERMISSIONS.length} entries.`
    );
  }
  return unique;
}

function cleanOptionalString(
  raw: unknown,
  field: string,
  minLen: number,
  maxLen: number
): string | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== 'string') {
    throw new ClinicStoreError('CLINIC_VALIDATION_ERROR', `${field} must be a string.`);
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) return undefined;
  if (trimmed.length < minLen || trimmed.length > maxLen) {
    throw new ClinicStoreError(
      'CLINIC_VALIDATION_ERROR',
      `${field} must be between ${minLen} and ${maxLen} characters.`
    );
  }
  return trimmed;
}

function toTimestampMs(val: unknown): number {
  if (!val) return 0;
  if (typeof val === 'string') {
    const parsed = Date.parse(val);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  if (val instanceof Date) return val.getTime();
  if (typeof val === 'object') {
    const maybeTs = val as { toMillis?: () => number; toDate?: () => Date };
    if (typeof maybeTs.toMillis === 'function') return maybeTs.toMillis();
    if (typeof maybeTs.toDate === 'function') return maybeTs.toDate().getTime();
  }
  return 0;
}

function reportSnapshotError(
  error: unknown,
  operationType: OperationType,
  path: string,
  onError?: (err: Error) => void
): void {
  try {
    handleFirestoreError(error, operationType, path);
  } catch (structuredErr) {
    const err = structuredErr instanceof Error ? structuredErr : new Error(String(structuredErr));
    if (onError) {
      onError(err);
      return;
    }
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Exported pure validators (aligned with firebase-blueprint.json & rules)
// ---------------------------------------------------------------------------

export interface SanitizedCreateClinicPayload {
  profile: Omit<ClinicProfile, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>;
  ownerName?: string;
  ownerPhone?: string;
  ownerDepartment?: string;
}

export function validateCreateClinicInput(input: CreateClinicInput): SanitizedCreateClinicPayload {
  if (!isRecord(input)) {
    throw new ClinicStoreError('CLINIC_VALIDATION_ERROR', 'Clinic registration input is required.');
  }

  const name = assertStringRange(input.name, 'name', 2, 140);
  if (!CLINIC_TYPES.includes(input.clinicType)) {
    throw new ClinicStoreError('CLINIC_VALIDATION_ERROR', 'Invalid clinicType.');
  }

  const registrationNo = assertStringRange(input.registrationNo, 'registrationNo', 3, 60);
  if (typeof input.gstExempt !== 'boolean') {
    throw new ClinicStoreError('CLINIC_VALIDATION_ERROR', 'gstExempt must be a boolean.');
  }

  const address = assertStringRange(input.address, 'address', 3, 240);
  const city = assertStringRange(input.city, 'city', 2, 80);
  const phone = assertStringRange(input.phone, 'phone', 6, 24);

  const language: Language = input.language ?? 'en';
  if (!LANGUAGES.includes(language)) {
    throw new ClinicStoreError('CLINIC_VALIDATION_ERROR', 'Invalid language.');
  }

  const notificationsEnabled = input.notificationsEnabled ?? true;
  if (typeof notificationsEnabled !== 'boolean') {
    throw new ClinicStoreError(
      'CLINIC_VALIDATION_ERROR',
      'notificationsEnabled must be a boolean.'
    );
  }

  const expiryAlertDays = assertNumberRange(input.expiryAlertDays ?? 90, 'expiryAlertDays', 1, 365);
  const lowStockDefault = assertNumberRange(input.lowStockDefault ?? 10, 'lowStockDefault', 0, 10000);

  const rawStatus = input.registrationStatus ?? 'submitted';
  if (rawStatus !== 'draft' && rawStatus !== 'submitted') {
    throw new ClinicStoreError(
      'CLINIC_VALIDATION_ERROR',
      'New clinics can only be created with registrationStatus "draft" or "submitted".'
    );
  }

  const profile: Omit<ClinicProfile, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> = {
    name,
    clinicType: input.clinicType,
    registrationNo,
    gstExempt: input.gstExempt,
    address,
    city,
    phone,
    language,
    notificationsEnabled,
    expiryAlertDays,
    lowStockDefault,
    registrationStatus: rawStatus,
  };

  if (input.specialty !== undefined) {
    profile.specialty = assertStringRange(input.specialty, 'specialty', 0, 100);
  }
  const gstin = cleanOptionalString(input.gstin, 'gstin', 5, 20);
  if (gstin) profile.gstin = gstin;

  const state = cleanOptionalString(input.state, 'state', 2, 80);
  if (state) profile.state = state;

  if (input.pinCode !== undefined && input.pinCode.trim().length > 0) {
    profile.pinCode = assertPinCode(input.pinCode);
  }

  if (input.email !== undefined && input.email.trim().length > 0) {
    profile.email = assertEmail(input.email, 'email');
  }

  const ownerName = cleanOptionalString(input.ownerName, 'ownerName', 2, 100);
  const ownerPhone = cleanOptionalString(input.ownerPhone, 'ownerPhone', 6, 24);
  const ownerDepartment = cleanOptionalString(input.ownerDepartment, 'ownerDepartment', 1, 80);

  return { profile, ownerName, ownerPhone, ownerDepartment };
}

export function validateUpdateClinicProfileInput(
  patch: UpdateClinicProfileInput
): Record<string, unknown> {
  if (typeof patch !== 'object' || patch === null || Array.isArray(patch)) {
    throw new ClinicStoreError('CLINIC_VALIDATION_ERROR', 'Profile update payload is required.');
  }

  const sanitized: Record<string, unknown> = {};
  for (const key of Object.keys(patch)) {
    if (FORBIDDEN_PROFILE_UPDATE_KEYS.has(key)) {
      throw new ClinicStoreError(
        'CLINIC_VALIDATION_ERROR',
        `Field "${key}" is immutable or server-managed and cannot be updated.`
      );
    }
    if (!ALLOWED_PROFILE_UPDATE_KEYS.has(key)) {
      throw new ClinicStoreError(
        'CLINIC_VALIDATION_ERROR',
        `Unknown or disallowed Clinic profile field "${key}".`
      );
    }
  }

  if (patch.name !== undefined) {
    sanitized.name = assertStringRange(patch.name, 'name', 2, 140);
  }
  if (patch.clinicType !== undefined) {
    if (!CLINIC_TYPES.includes(patch.clinicType)) {
      throw new ClinicStoreError('CLINIC_VALIDATION_ERROR', 'Invalid clinicType.');
    }
    sanitized.clinicType = patch.clinicType;
  }
  if (patch.specialty !== undefined) {
    sanitized.specialty =
      patch.specialty === null
        ? ''
        : assertStringRange(patch.specialty, 'specialty', 0, 100);
  }
  if (patch.registrationNo !== undefined) {
    sanitized.registrationNo = assertStringRange(patch.registrationNo, 'registrationNo', 3, 60);
  }
  if (patch.gstin !== undefined) {
    const cleaned = cleanOptionalString(patch.gstin, 'gstin', 5, 20);
    sanitized.gstin = cleaned ?? deleteField();
  }
  if (patch.gstExempt !== undefined) {
    if (typeof patch.gstExempt !== 'boolean') {
      throw new ClinicStoreError('CLINIC_VALIDATION_ERROR', 'gstExempt must be a boolean.');
    }
    sanitized.gstExempt = patch.gstExempt;
  }
  if (patch.address !== undefined) {
    sanitized.address = assertStringRange(patch.address, 'address', 3, 240);
  }
  if (patch.city !== undefined) {
    sanitized.city = assertStringRange(patch.city, 'city', 2, 80);
  }
  if (patch.state !== undefined) {
    const cleaned = cleanOptionalString(patch.state, 'state', 2, 80);
    sanitized.state = cleaned ?? deleteField();
  }
  if (patch.pinCode !== undefined) {
    if (patch.pinCode === null || patch.pinCode.trim().length === 0) {
      sanitized.pinCode = deleteField();
    } else {
      sanitized.pinCode = assertPinCode(patch.pinCode);
    }
  }
  if (patch.phone !== undefined) {
    sanitized.phone = assertStringRange(patch.phone, 'phone', 6, 24);
  }
  if (patch.email !== undefined) {
    if (patch.email === null || patch.email.trim().length === 0) {
      sanitized.email = deleteField();
    } else {
      sanitized.email = assertEmail(patch.email, 'email');
    }
  }
  if (patch.language !== undefined) {
    if (!LANGUAGES.includes(patch.language)) {
      throw new ClinicStoreError('CLINIC_VALIDATION_ERROR', 'Invalid language.');
    }
    sanitized.language = patch.language;
  }
  if (patch.notificationsEnabled !== undefined) {
    if (typeof patch.notificationsEnabled !== 'boolean') {
      throw new ClinicStoreError(
        'CLINIC_VALIDATION_ERROR',
        'notificationsEnabled must be a boolean.'
      );
    }
    sanitized.notificationsEnabled = patch.notificationsEnabled;
  }
  if (patch.expiryAlertDays !== undefined) {
    sanitized.expiryAlertDays = assertNumberRange(patch.expiryAlertDays, 'expiryAlertDays', 1, 365);
  }
  if (patch.lowStockDefault !== undefined) {
    sanitized.lowStockDefault = assertNumberRange(
      patch.lowStockDefault,
      'lowStockDefault',
      0,
      10000
    );
  }
  if (patch.registrationStatus !== undefined) {
    if (patch.registrationStatus !== 'draft' && patch.registrationStatus !== 'submitted') {
      throw new ClinicStoreError(
        'CLINIC_FORBIDDEN',
        'Clinics cannot self-verify. Only platform administrators may set status to "verified".'
      );
    }
    sanitized.registrationStatus = patch.registrationStatus;
  }

  if (Object.keys(sanitized).length === 0) {
    throw new ClinicStoreError(
      'CLINIC_VALIDATION_ERROR',
      'At least one updatable Clinic profile field is required.'
    );
  }

  return sanitized;
}

export interface SanitizedAddMemberPayload {
  uid: string;
  name: string;
  email: string;
  phone?: string;
  department?: string;
  role: Exclude<ClinicMemberRole, 'owner'>;
  permissions: ClinicPermission[];
}

export function validateAddClinicMemberInput(input: AddClinicMemberInput): SanitizedAddMemberPayload {
  if (!isRecord(input)) {
    throw new ClinicStoreError('CLINIC_VALIDATION_ERROR', 'Member input is required.');
  }

  const uid = validateClinicId(input.uid, 'memberUid');
  const name = assertStringRange(input.name, 'name', 2, 100);
  const email = assertEmail(input.email, 'email');

  if (!NON_OWNER_ROLES.includes(input.role)) {
    throw new ClinicStoreError(
      'CLINIC_FORBIDDEN',
      'New members cannot be assigned the "owner" role. Use one of: doctor, nurse, pharmacist, staff.'
    );
  }

  const permissions =
    input.permissions !== undefined
      ? validatePermissionsList(input.permissions)
      : [...DEFAULT_CLINIC_ROLE_PERMISSIONS[input.role]];

  const phone = cleanOptionalString(input.phone, 'phone', 6, 24);
  const department = cleanOptionalString(input.department, 'department', 1, 80);

  return {
    uid,
    name,
    email,
    ...(phone ? { phone } : {}),
    ...(department ? { department } : {}),
    role: input.role,
    permissions,
  };
}

export function validateUpdateClinicMemberInput(
  patch: UpdateClinicMemberInput
): Record<string, unknown> {
  if (typeof patch !== 'object' || patch === null || Array.isArray(patch)) {
    throw new ClinicStoreError('CLINIC_VALIDATION_ERROR', 'Member update payload is required.');
  }

  for (const key of Object.keys(patch)) {
    if (FORBIDDEN_MEMBER_UPDATE_KEYS.has(key)) {
      throw new ClinicStoreError(
        'CLINIC_VALIDATION_ERROR',
        `Field "${key}" is immutable or server-managed on Clinic members.`
      );
    }
    if (!ALLOWED_MEMBER_UPDATE_KEYS.has(key)) {
      throw new ClinicStoreError(
        'CLINIC_VALIDATION_ERROR',
        `Unknown or disallowed Clinic member field "${key}".`
      );
    }
  }

  const sanitized: Record<string, unknown> = {};
  if (patch.name !== undefined) {
    sanitized.name = assertStringRange(patch.name, 'name', 2, 100);
  }
  if (patch.phone !== undefined) {
    const cleaned = cleanOptionalString(patch.phone, 'phone', 6, 24);
    sanitized.phone = cleaned ?? deleteField();
  }
  if (patch.department !== undefined) {
    const cleaned = cleanOptionalString(patch.department, 'department', 1, 80);
    sanitized.department = cleaned ?? deleteField();
  }
  if (patch.role !== undefined) {
    const validRoles: readonly ClinicMemberRole[] = ['owner', ...NON_OWNER_ROLES];
    if (!validRoles.includes(patch.role)) {
      throw new ClinicStoreError('CLINIC_VALIDATION_ERROR', 'Invalid Clinic member role.');
    }
    sanitized.role = patch.role;
  }
  if (patch.permissions !== undefined) {
    sanitized.permissions = validatePermissionsList(patch.permissions);
  }
  if (patch.active !== undefined) {
    if (typeof patch.active !== 'boolean') {
      throw new ClinicStoreError('CLINIC_VALIDATION_ERROR', 'active must be a boolean.');
    }
    sanitized.active = patch.active;
  }

  if (Object.keys(sanitized).length === 0) {
    throw new ClinicStoreError(
      'CLINIC_VALIDATION_ERROR',
      'At least one updatable Clinic member field is required.'
    );
  }

  return sanitized;
}

export function mapSupplierToClinicReference(supplier: SupplierProfile): ClinicSupplierReference {
  return {
    id: supplier.id,
    name: supplier.name,
    city: supplier.city,
    drugLicenceStatus: supplier.drugLicenceStatus,
    gstStatus: supplier.gstStatus,
    onTimeRate: supplier.onTimeRate,
    accuracyRate: supplier.accuracyRate,
    businessContact: supplier.businessContact,
  };
}

// ---------------------------------------------------------------------------
// Core Clinic Profile & Membership Persistence Operations
// ---------------------------------------------------------------------------

/**
 * Explicitly registers a new Clinic for the authenticated, email-verified user.
 * Enforces clinicId === ownerId === auth.currentUser.uid and atomically creates
 * both /clinics/{uid} and /clinics/{uid}/members/{uid} in a single transaction.
 * Never called automatically on sign-in.
 */
export async function createClinic(
  input: CreateClinicInput
): Promise<{ clinic: ClinicProfile; ownerMember: ClinicMember }> {
  const user = requireVerifiedUser();
  const uid = validateClinicId(user.uid, 'ownerUid');
  const validated = validateCreateClinicInput(input);

  const ownerEmail = assertEmail(
    user.email ?? validated.profile.email,
    'ownerEmail'
  );
  const ownerName =
    validated.ownerName ??
    cleanOptionalString(user.displayName ?? undefined, 'ownerName', 2, 100) ??
    'Clinic Owner';

  const clinicPath = `clinics/${uid}`;
  const memberPath = `clinics/${uid}/members/${uid}`;
  const clinicRef = doc(db, 'clinics', uid);
  const memberRef = doc(db, 'clinics', uid, 'members', uid);

  const clinicDocData: DocumentData = {
    ...validated.profile,
    ownerId: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const ownerMemberDocData: DocumentData = {
    clinicId: uid,
    uid,
    ownerId: uid,
    name: ownerName,
    email: ownerEmail,
    ...(validated.ownerPhone ? { phone: validated.ownerPhone } : {}),
    ...(validated.ownerDepartment ? { department: validated.ownerDepartment } : {}),
    role: 'owner' as const,
    permissions: [...ALL_CLINIC_PERMISSIONS],
    active: true,
    invitedByUid: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await runTransaction(db, async (tx) => {
      const existingClinic = await tx.get(clinicRef);
      if (existingClinic.exists()) {
        throw new ClinicStoreError(
          'CLINIC_CONFLICT',
          'A Clinic profile already exists for this account.'
        );
      }
      const existingMember = await tx.get(memberRef);
      if (existingMember.exists()) {
        throw new ClinicStoreError(
          'CLINIC_CONFLICT',
          'An owner membership record already exists for this Clinic.'
        );
      }

      tx.set(clinicRef, clinicDocData);
      tx.set(memberRef, ownerMemberDocData);
    });
  } catch (err) {
    if (err instanceof ClinicStoreError) throw err;
    handleFirestoreError(err, OperationType.CREATE, `${clinicPath} + ${memberPath}`);
  }

  const nowIso = new Date().toISOString();
  const clinic: ClinicProfile = {
    id: uid,
    ownerId: uid,
    ...validated.profile,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  const ownerMember: ClinicMember = {
    id: uid,
    clinicId: uid,
    uid,
    ownerId: uid,
    name: ownerName,
    email: ownerEmail,
    ...(validated.ownerPhone ? { phone: validated.ownerPhone } : {}),
    ...(validated.ownerDepartment ? { department: validated.ownerDepartment } : {}),
    role: 'owner',
    permissions: [...ALL_CLINIC_PERMISSIONS],
    active: true,
    invitedByUid: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  return { clinic, ownerMember };
}

/**
 * Reads a Clinic profile by ID (defaults to the signed-in user's UID).
 * Returns null if no Clinic has been registered yet.
 */
export async function getClinicProfile(clinicId?: string): Promise<ClinicProfile | null> {
  const user = requireSignedInUser();
  const targetClinicId = validateClinicId(clinicId ?? user.uid, 'clinicId');
  const path = `clinics/${targetClinicId}`;

  try {
    const snap = await getDoc(doc(db, 'clinics', targetClinicId));
    if (!snap.exists()) return null;
    return {
      id: snap.id,
      ...(snap.data() as Omit<ClinicProfile, 'id'>),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

/**
 * Updates editable Clinic profile fields. Enforces immutability of ownerId/createdAt,
 * prevents self-verification or downgrading a verified Clinic, and stamps updatedAt.
 */
export async function updateClinicProfile(
  clinicId: string,
  patch: UpdateClinicProfileInput
): Promise<ClinicProfile> {
  requireVerifiedUser();
  const validClinicId = validateClinicId(clinicId, 'clinicId');
  const sanitized = validateUpdateClinicProfileInput(patch);
  const path = `clinics/${validClinicId}`;
  const clinicRef = doc(db, 'clinics', validClinicId);

  let updatedProfile: ClinicProfile | null = null;

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(clinicRef);
      if (!snap.exists()) {
        throw new ClinicStoreError('CLINIC_NOT_FOUND', 'Clinic profile does not exist.');
      }
      const existing = snap.data() as Omit<ClinicProfile, 'id'>;

      if (
        existing.registrationStatus === 'verified' &&
        sanitized.registrationStatus !== undefined &&
        sanitized.registrationStatus !== 'verified'
      ) {
        throw new ClinicStoreError(
          'CLINIC_FORBIDDEN',
          'A verified Clinic registration status cannot be downgraded by client update.'
        );
      }

      const payload: Record<string, FieldValue | unknown> = {
        ...sanitized,
        updatedAt: serverTimestamp(),
      };
      tx.update(clinicRef, payload);

      const merged: ClinicProfile = {
        id: snap.id,
        ...existing,
        updatedAt: new Date().toISOString(),
      };
      for (const [key, val] of Object.entries(sanitized)) {
        if (val && typeof val === 'object' && 'isEqual' in (val as Record<string, unknown>)) {
          delete (merged as unknown as Record<string, unknown>)[key];
        } else {
          (merged as unknown as Record<string, unknown>)[key] = val;
        }
      }
      updatedProfile = merged;
    });
  } catch (err) {
    if (err instanceof ClinicStoreError) throw err;
    handleFirestoreError(err, OperationType.UPDATE, path);
  }

  return updatedProfile!;
}

/**
 * Adds a non-owner member keyed strictly by their Firebase Auth UID.
 * Only the persisted Clinic owner may add members; ownerId and invitedByUid
 * are always derived from authoritative state / auth.currentUser.uid.
 */
export async function addClinicMember(
  clinicId: string,
  input: AddClinicMemberInput
): Promise<ClinicMember> {
  const user = requireVerifiedUser();
  const validClinicId = validateClinicId(clinicId, 'clinicId');
  const validated = validateAddClinicMemberInput(input);

  if (validated.uid === user.uid) {
    throw new ClinicStoreError(
      'CLINIC_FORBIDDEN',
      'Users cannot add themselves or grant themselves permissions.'
    );
  }

  const clinicRef = doc(db, 'clinics', validClinicId);
  const memberRef = doc(db, 'clinics', validClinicId, 'members', validated.uid);
  const memberPath = `clinics/${validClinicId}/members/${validated.uid}`;

  let authoritativeOwnerId = '';

  try {
    await runTransaction(db, async (tx) => {
      const clinicSnap = await tx.get(clinicRef);
      if (!clinicSnap.exists()) {
        throw new ClinicStoreError('CLINIC_NOT_FOUND', 'Clinic profile does not exist.');
      }
      const clinicData = clinicSnap.data() as Omit<ClinicProfile, 'id'>;
      if (clinicData.ownerId !== user.uid) {
        throw new ClinicStoreError(
          'CLINIC_FORBIDDEN',
          'Only the Clinic owner can add members or assign permissions.'
        );
      }
      authoritativeOwnerId = clinicData.ownerId;

      const existingMember = await tx.get(memberRef);
      if (existingMember.exists()) {
        throw new ClinicStoreError(
          'CLINIC_CONFLICT',
          'A membership record already exists for this user UID.'
        );
      }

      const memberDocData: DocumentData = {
        clinicId: validClinicId,
        uid: validated.uid,
        ownerId: authoritativeOwnerId,
        name: validated.name,
        email: validated.email,
        ...(validated.phone ? { phone: validated.phone } : {}),
        ...(validated.department ? { department: validated.department } : {}),
        role: validated.role,
        permissions: validated.permissions,
        active: true,
        invitedByUid: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      tx.set(memberRef, memberDocData);
    });
  } catch (err) {
    if (err instanceof ClinicStoreError) throw err;
    handleFirestoreError(err, OperationType.CREATE, memberPath);
  }

  const nowIso = new Date().toISOString();
  return {
    id: validated.uid,
    clinicId: validClinicId,
    uid: validated.uid,
    ownerId: authoritativeOwnerId,
    name: validated.name,
    email: validated.email,
    ...(validated.phone ? { phone: validated.phone } : {}),
    ...(validated.department ? { department: validated.department } : {}),
    role: validated.role,
    permissions: validated.permissions,
    active: true,
    invitedByUid: user.uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

/**
 * Updates a Clinic member record. Enforces owner-only management, prevents
 * promoting non-owners to owner, and prevents owner self-lockout.
 */
export async function updateClinicMember(
  clinicId: string,
  memberUid: string,
  patch: UpdateClinicMemberInput
): Promise<ClinicMember> {
  const user = requireVerifiedUser();
  const validClinicId = validateClinicId(clinicId, 'clinicId');
  const validMemberUid = validateClinicId(memberUid, 'memberUid');
  const sanitized = validateUpdateClinicMemberInput(patch);

  const clinicRef = doc(db, 'clinics', validClinicId);
  const memberRef = doc(db, 'clinics', validClinicId, 'members', validMemberUid);
  const memberPath = `clinics/${validClinicId}/members/${validMemberUid}`;

  let updatedMember: ClinicMember | null = null;

  try {
    await runTransaction(db, async (tx) => {
      const clinicSnap = await tx.get(clinicRef);
      if (!clinicSnap.exists()) {
        throw new ClinicStoreError('CLINIC_NOT_FOUND', 'Clinic profile does not exist.');
      }
      const clinicData = clinicSnap.data() as Omit<ClinicProfile, 'id'>;
      if (clinicData.ownerId !== user.uid) {
        throw new ClinicStoreError(
          'CLINIC_FORBIDDEN',
          'Only the Clinic owner can modify member roles or permissions.'
        );
      }

      const memberSnap = await tx.get(memberRef);
      if (!memberSnap.exists()) {
        throw new ClinicStoreError('CLINIC_NOT_FOUND', 'Clinic member record not found.');
      }
      const existing = memberSnap.data() as Omit<ClinicMember, 'id'>;
      const isTargetOwner = validMemberUid === existing.ownerId;

      if (isTargetOwner) {
        if (sanitized.role !== undefined && sanitized.role !== 'owner') {
          throw new ClinicStoreError(
            'CLINIC_FORBIDDEN',
            'The Clinic owner cannot be demoted from the owner role.'
          );
        }
        if (sanitized.active === false) {
          throw new ClinicStoreError(
            'CLINIC_FORBIDDEN',
            'The Clinic owner membership cannot be deactivated.'
          );
        }
        if (Array.isArray(sanitized.permissions)) {
          const perms = sanitized.permissions as ClinicPermission[];
          if (!perms.includes('manage_clinic') || !perms.includes('manage_members')) {
            throw new ClinicStoreError(
              'CLINIC_FORBIDDEN',
              'The Clinic owner must retain manage_clinic and manage_members permissions.'
            );
          }
        }
      } else if (sanitized.role === 'owner') {
        throw new ClinicStoreError(
          'CLINIC_FORBIDDEN',
          'Cannot promote another member to the owner role.'
        );
      }

      const payload: Record<string, FieldValue | unknown> = {
        ...sanitized,
        updatedAt: serverTimestamp(),
      };
      tx.update(memberRef, payload);

      const merged: ClinicMember = {
        id: memberSnap.id,
        ...existing,
        updatedAt: new Date().toISOString(),
      };
      for (const [key, val] of Object.entries(sanitized)) {
        if (val && typeof val === 'object' && 'isEqual' in (val as Record<string, unknown>)) {
          delete (merged as unknown as Record<string, unknown>)[key];
        } else {
          (merged as unknown as Record<string, unknown>)[key] = val;
        }
      }
      updatedMember = merged;
    });
  } catch (err) {
    if (err instanceof ClinicStoreError) throw err;
    handleFirestoreError(err, OperationType.UPDATE, memberPath);
  }

  return updatedMember!;
}

/**
 * Deactivates a non-owner Clinic member, immediately revoking subcollection access
 * in Firestore security rules. Preserves audit history instead of deleting the doc.
 */
export async function deactivateClinicMember(
  clinicId: string,
  memberUid: string
): Promise<ClinicMember> {
  return updateClinicMember(clinicId, memberUid, { active: false });
}

// ---------------------------------------------------------------------------
// Live Subscriptions (bounded & gated cleanly; never write inside callbacks)
// ---------------------------------------------------------------------------

/**
 * Subscribes to changes on /clinics/{clinicId}. Passes null if the Clinic does not exist yet.
 */
export function subscribeClinicProfile(
  clinicId: string,
  onData: (profile: ClinicProfile | null) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  const validClinicId = validateClinicId(clinicId, 'clinicId');
  const path = `clinics/${validClinicId}`;
  return onSnapshot(
    doc(db, 'clinics', validClinicId),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData({
        id: snap.id,
        ...(snap.data() as Omit<ClinicProfile, 'id'>),
      });
    },
    (err) => reportSnapshotError(err, OperationType.GET, path, onError)
  );
}

/**
 * Subscribes to the signed-in user's own membership doc (/clinics/{clinicId}/members/{memberUid}).
 * Readable by both owners and non-owner members without exposing other staff PII.
 */
export function subscribeCurrentClinicMember(
  clinicId: string,
  memberUid: string,
  onData: (member: ClinicMember | null) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  const validClinicId = validateClinicId(clinicId, 'clinicId');
  const validMemberUid = validateClinicId(memberUid, 'memberUid');
  const path = `clinics/${validClinicId}/members/${validMemberUid}`;
  return onSnapshot(
    doc(db, 'clinics', validClinicId, 'members', validMemberUid),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData({
        id: snap.id,
        ...(snap.data() as Omit<ClinicMember, 'id'>),
      });
    },
    (err) => reportSnapshotError(err, OperationType.GET, path, onError)
  );
}

/**
 * Subscribes to the bounded member directory for a Clinic.
 * Note: Firestore rules restrict member list queries to the Clinic owner (or admin)
 * for PII protection.
 */
export function subscribeClinicMembers(
  clinicId: string,
  onData: (members: ClinicMember[]) => void,
  onError?: (error: Error) => void,
  maxResults: number = CLINIC_COLLECTION_LIMITS.members
): Unsubscribe {
  const validClinicId = validateClinicId(clinicId, 'clinicId');
  const path = `clinics/${validClinicId}/members`;
  const boundedQuery = query(
    collection(db, path),
    limit(clampLimit(maxResults, CLINIC_COLLECTION_LIMITS.members))
  );
  return onSnapshot(
    boundedQuery,
    (snap) => {
      onData(
        snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ClinicMember, 'id'>),
        }))
      );
    },
    (err) => reportSnapshotError(err, OperationType.LIST, path, onError)
  );
}

// ---------------------------------------------------------------------------
// Bounded One-Time Reads for Clinic Subcollections & Read-Only Suppliers
// ---------------------------------------------------------------------------

/** Reads Clinic dispensary medicines (internal, private to the Clinic). */
export async function getClinicMedicines(
  clinicId: string,
  options?: ClinicListOptions
): Promise<ClinicMedicine[]> {
  requireSignedInUser();
  const validClinicId = validateClinicId(clinicId, 'clinicId');
  const path = `clinics/${validClinicId}/medicines`;
  const maxResults = clampLimit(options?.maxResults, CLINIC_COLLECTION_LIMITS.medicines);

  try {
    const q = query(
      collection(db, path),
      where('clinicId', '==', validClinicId),
      limit(maxResults)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<ClinicMedicine, 'id'>),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

/** Reads Clinic batch-level dispensary stock (optionally filtered by medicineId). */
export async function getClinicBatches(
  clinicId: string,
  options?: ClinicBatchReadOptions
): Promise<ClinicBatch[]> {
  requireSignedInUser();
  const validClinicId = validateClinicId(clinicId, 'clinicId');
  const path = `clinics/${validClinicId}/batches`;
  const maxResults = clampLimit(options?.maxResults, CLINIC_COLLECTION_LIMITS.batches);

  try {
    const constraints: QueryConstraint[] = [where('clinicId', '==', validClinicId)];
    if (options?.medicineId) {
      const validMedId = validateClinicId(options.medicineId, 'medicineId');
      constraints.push(where('medicineId', '==', validMedId));
    }
    constraints.push(limit(maxResults));

    const snap = await getDocs(query(collection(db, path), ...constraints));
    const items = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<ClinicBatch, 'id'>),
    }));
    return items.sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
  } catch (err) {
    if (err instanceof ClinicStoreError) throw err;
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

/**
 * Reads Clinic append-only stock movement audit logs.
 * Sorted newest-first on the client to avoid requiring composite indexes prior to index setup.
 */
export async function getClinicStockLogs(
  clinicId: string,
  options?: ClinicStockLogReadOptions
): Promise<ClinicStockLog[]> {
  requireSignedInUser();
  const validClinicId = validateClinicId(clinicId, 'clinicId');
  const path = `clinics/${validClinicId}/stockLogs`;
  const maxResults = clampLimit(options?.maxResults, CLINIC_COLLECTION_LIMITS.stockLogs);

  try {
    const constraints: QueryConstraint[] = [where('clinicId', '==', validClinicId)];
    if (options?.medicineId) {
      const validMedId = validateClinicId(options.medicineId, 'medicineId');
      constraints.push(where('medicineId', '==', validMedId));
    }
    constraints.push(limit(maxResults));

    const snap = await getDocs(query(collection(db, path), ...constraints));
    const items = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<ClinicStockLog, 'id'>),
    }));
    return items.sort((a, b) => toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt));
  } catch (err) {
    if (err instanceof ClinicStoreError) throw err;
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

/** Reads Clinic internal department medicine requirements/requisitions. */
export async function getClinicRequirements(
  clinicId: string,
  options?: ClinicRequirementReadOptions
): Promise<ClinicRequirement[]> {
  const user = requireSignedInUser();
  const validClinicId = validateClinicId(clinicId, 'clinicId');
  const path = `clinics/${validClinicId}/requirements`;
  const maxResults = clampLimit(options?.maxResults, CLINIC_COLLECTION_LIMITS.requirements);

  try {
    const constraints: QueryConstraint[] = [where('clinicId', '==', validClinicId)];
    if (options?.onlyMine) {
      constraints.push(where('requestedByUid', '==', user.uid));
    }
    constraints.push(limit(maxResults));

    const snap = await getDocs(query(collection(db, path), ...constraints));
    const items = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<ClinicRequirement, 'id'>),
    }));
    return items.sort((a, b) => toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

/** Reads Clinic supplier purchase orders (optionally filtered by supplierId). */
export async function getClinicSupplierOrders(
  clinicId: string,
  options?: ClinicSupplierOrderReadOptions
): Promise<ClinicSupplierOrder[]> {
  requireSignedInUser();
  const validClinicId = validateClinicId(clinicId, 'clinicId');
  const path = `clinics/${validClinicId}/supplierOrders`;
  const maxResults = clampLimit(options?.maxResults, CLINIC_COLLECTION_LIMITS.supplierOrders);

  try {
    const constraints: QueryConstraint[] = [where('clinicId', '==', validClinicId)];
    if (options?.supplierId) {
      const validSupplierId = validateClinicId(options.supplierId, 'supplierId');
      constraints.push(where('supplierId', '==', validSupplierId));
    }
    constraints.push(limit(maxResults));

    const snap = await getDocs(query(collection(db, path), ...constraints));
    const items = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<ClinicSupplierOrder, 'id'>),
    }));
    return items.sort((a, b) => toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt));
  } catch (err) {
    if (err instanceof ClinicStoreError) throw err;
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

/**
 * Reads public suppliers from the shared /suppliers directory as read-only references.
 * Clinic persistence never mutates /suppliers documents.
 */
export async function getSharedSuppliers(
  maxResults: number = CLINIC_COLLECTION_LIMITS.suppliers
): Promise<ClinicSupplierReference[]> {
  const path = 'suppliers';
  try {
    const q = query(
      collection(db, path),
      where('isPublic', '==', true),
      limit(clampLimit(maxResults, CLINIC_COLLECTION_LIMITS.suppliers))
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) =>
      mapSupplierToClinicReference({
        id: d.id,
        ...(d.data() as Omit<SupplierProfile, 'id'>),
      })
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

// ---------------------------------------------------------------------------
// Strict Gregorian Calendar Date Validation (mirrors firestore.rules)
// ---------------------------------------------------------------------------

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Validates that a string is a real Gregorian calendar date in YYYY-MM-DD format.
 * Rejects impossible dates such as 2026-02-31, 2025-02-29, 1900-02-29, or 2026-04-31.
 */
export function isValidCalendarDate(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const match = ISO_DATE_PATTERN.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1) return false;
  const isLeap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const maxDay =
    month === 2
      ? isLeap
        ? 29
        : 28
      : month === 4 || month === 6 || month === 9 || month === 11
      ? 30
      : 31;
  return day <= maxDay;
}

export function assertCalendarDate(value: unknown, field = 'date'): string {
  if (typeof value !== 'string' || !isValidCalendarDate(value.trim())) {
    throw new ClinicStoreError(
      'CLINIC_VALIDATION_ERROR',
      `${field} must be a valid Gregorian calendar date in YYYY-MM-DD format.`
    );
  }
  return value.trim();
}

// ---------------------------------------------------------------------------
// Supplier Order Line-Item Subcollection & Aggregate Integrity Operations
// ---------------------------------------------------------------------------

export interface CreateClinicSupplierOrderLineInput {
  /** Optional explicit document ID; auto-generated when omitted. */
  id?: string;
  medicineId?: string;
  medicineName: string;
  strength?: string;
  unit: ClinicUnit;
  orderedQty: number;
  unitCost?: number;
}

export interface CreateClinicSupplierOrderInput {
  /** Optional explicit order ID; auto-generated when omitted. */
  orderId?: string;
  supplierId: string;
  supplierName: string;
  orderNumber: string;
  itemsSummary: string;
  requirementIds?: string[];
  expectedDeliveryDate?: string;
  invoiceNumber?: string;
  status?: 'draft' | 'ordered';
  notes?: string;
  lineItems: CreateClinicSupplierOrderLineInput[];
}

export interface ReceiveClinicOrderLineInput {
  lineItemId: string;
  /** Positive quantity received in this delivery (added to existing receivedQty). */
  receivedDeltaQty: number;
}

export interface ReceiveClinicSupplierOrderOptions {
  invoiceNumber?: string;
  notes?: string;
}

export interface ClinicOrderAggregates {
  lineItemCount: number;
  totalOrderedQty: number;
  totalReceivedQty: number;
  totalAmount?: number;
}

export interface SanitizedOrderLinePayload {
  id?: string;
  medicineId?: string;
  medicineName: string;
  strength?: string;
  unit: ClinicUnit;
  orderedQty: number;
  receivedQty: number;
  unitCost?: number;
}

export interface SanitizedCreateOrderPayload {
  orderId?: string;
  supplierId: string;
  supplierName: string;
  orderNumber: string;
  itemsSummary: string;
  requirementIds: string[];
  expectedDeliveryDate?: string;
  invoiceNumber?: string;
  status: 'draft' | 'ordered';
  notes?: string;
  lineItems: SanitizedOrderLinePayload[];
  aggregates: ClinicOrderAggregates;
}

export function validateClinicSupplierOrderLineInput(
  input: CreateClinicSupplierOrderLineInput
): SanitizedOrderLinePayload {
  if (!isRecord(input)) {
    throw new ClinicStoreError('CLINIC_VALIDATION_ERROR', 'Order line item must be an object.');
  }

  const id = input.id !== undefined ? validateClinicId(input.id, 'lineItemId') : undefined;
  const medicineId =
    input.medicineId !== undefined && input.medicineId.trim().length > 0
      ? validateClinicId(input.medicineId, 'medicineId')
      : undefined;
  const medicineName = assertStringRange(input.medicineName, 'medicineName', 1, 140);
  const strength = cleanOptionalString(input.strength, 'strength', 1, 60);

  if (!CLINIC_UNITS.includes(input.unit)) {
    throw new ClinicStoreError('CLINIC_VALIDATION_ERROR', `Invalid unit "${String(input.unit)}".`);
  }

  const orderedQty = assertNumberRange(input.orderedQty, 'orderedQty', 1, 1000000);
  const unitCost =
    input.unitCost !== undefined
      ? assertNumberRange(input.unitCost, 'unitCost', 0, 1000000)
      : undefined;

  return {
    ...(id ? { id } : {}),
    ...(medicineId ? { medicineId } : {}),
    medicineName,
    ...(strength ? { strength } : {}),
    unit: input.unit,
    orderedQty,
    receivedQty: 0,
    ...(unitCost !== undefined ? { unitCost } : {}),
  };
}

/**
 * Computes authoritative parent PO totals strictly from validated line items.
 * Never trusts client-supplied aggregate fields.
 */
export function computeClinicOrderAggregates(
  lines: ReadonlyArray<{ orderedQty: number; receivedQty: number; unitCost?: number }>
): ClinicOrderAggregates {
  let totalOrderedQty = 0;
  let totalReceivedQty = 0;
  let amountSum = 0;
  let hasPricedLine = false;

  for (const line of lines) {
    totalOrderedQty += line.orderedQty;
    totalReceivedQty += line.receivedQty;
    if (typeof line.unitCost === 'number' && Number.isFinite(line.unitCost)) {
      hasPricedLine = true;
      amountSum += line.orderedQty * line.unitCost;
    }
  }

  const roundedAmount = hasPricedLine ? Math.round(amountSum * 100) / 100 : undefined;

  return {
    lineItemCount: lines.length,
    totalOrderedQty,
    totalReceivedQty,
    ...(roundedAmount !== undefined ? { totalAmount: roundedAmount } : {}),
  };
}

export function validateCreateClinicSupplierOrderInput(
  input: CreateClinicSupplierOrderInput
): SanitizedCreateOrderPayload {
  if (!isRecord(input)) {
    throw new ClinicStoreError('CLINIC_VALIDATION_ERROR', 'Supplier order payload is required.');
  }

  const orderId = input.orderId !== undefined ? validateClinicId(input.orderId, 'orderId') : undefined;
  const supplierId = validateClinicId(input.supplierId, 'supplierId');
  const supplierName = assertStringRange(input.supplierName, 'supplierName', 1, 120);
  const orderNumber = assertStringRange(input.orderNumber, 'orderNumber', 2, 60);
  const itemsSummary = assertStringRange(input.itemsSummary, 'itemsSummary', 2, 240);

  const rawStatus = input.status ?? 'draft';
  if (rawStatus !== 'draft' && rawStatus !== 'ordered') {
    throw new ClinicStoreError(
      'CLINIC_VALIDATION_ERROR',
      'New supplier orders must start with status "draft" or "ordered".'
    );
  }

  const rawReqIds = input.requirementIds ?? [];
  if (!Array.isArray(rawReqIds)) {
    throw new ClinicStoreError('CLINIC_VALIDATION_ERROR', 'requirementIds must be an array.');
  }
  const requirementIds: string[] = [];
  for (const reqId of rawReqIds) {
    const validReq = validateClinicId(reqId, 'requirementId');
    if (requirementIds.includes(validReq)) {
      throw new ClinicStoreError(
        'CLINIC_VALIDATION_ERROR',
        `Duplicate requirementId "${validReq}" in supplier order.`
      );
    }
    requirementIds.push(validReq);
  }
  if (requirementIds.length > 20) {
    throw new ClinicStoreError('CLINIC_VALIDATION_ERROR', 'requirementIds cannot exceed 20 items.');
  }

  if (!Array.isArray(input.lineItems)) {
    throw new ClinicStoreError('CLINIC_VALIDATION_ERROR', 'lineItems must be an array.');
  }
  if (input.lineItems.length > CLINIC_COLLECTION_LIMITS.orderLineItems) {
    throw new ClinicStoreError(
      'CLINIC_VALIDATION_ERROR',
      `lineItems cannot exceed ${CLINIC_COLLECTION_LIMITS.orderLineItems} items per order.`
    );
  }
  if (rawStatus === 'ordered' && input.lineItems.length === 0) {
    throw new ClinicStoreError(
      'CLINIC_VALIDATION_ERROR',
      'An ordered purchase order must contain at least one line item.'
    );
  }

  const seenLineIds = new Set<string>();
  const lineItems = input.lineItems.map((line) => {
    const cleaned = validateClinicSupplierOrderLineInput(line);
    if (cleaned.id) {
      if (seenLineIds.has(cleaned.id)) {
        throw new ClinicStoreError(
          'CLINIC_VALIDATION_ERROR',
          `Duplicate lineItemId "${cleaned.id}" in supplier order.`
        );
      }
      seenLineIds.add(cleaned.id);
    }
    return cleaned;
  });

  const aggregates = computeClinicOrderAggregates(lineItems);
  if (aggregates.totalOrderedQty > 10000000) {
    throw new ClinicStoreError(
      'CLINIC_VALIDATION_ERROR',
      'totalOrderedQty cannot exceed 10,000,000 units.'
    );
  }
  if (aggregates.totalAmount !== undefined && aggregates.totalAmount > 100000000) {
    throw new ClinicStoreError(
      'CLINIC_VALIDATION_ERROR',
      'totalAmount cannot exceed 100,000,000.'
    );
  }

  const expectedDeliveryDate =
    input.expectedDeliveryDate !== undefined && input.expectedDeliveryDate.trim().length > 0
      ? assertCalendarDate(input.expectedDeliveryDate, 'expectedDeliveryDate')
      : undefined;
  const invoiceNumber = cleanOptionalString(input.invoiceNumber, 'invoiceNumber', 1, 80);
  const notes = input.notes !== undefined ? assertStringRange(input.notes, 'notes', 0, 300) : undefined;

  return {
    ...(orderId ? { orderId } : {}),
    supplierId,
    supplierName,
    orderNumber,
    itemsSummary,
    requirementIds,
    ...(expectedDeliveryDate ? { expectedDeliveryDate } : {}),
    ...(invoiceNumber ? { invoiceNumber } : {}),
    status: rawStatus,
    ...(notes !== undefined ? { notes } : {}),
    lineItems,
    aggregates,
  };
}

/** Reads line items belonging to a specific Clinic supplier purchase order. */
export async function getClinicSupplierOrderLineItems(
  clinicId: string,
  orderId: string,
  options?: ClinicListOptions
): Promise<ClinicSupplierOrderLineItem[]> {
  requireSignedInUser();
  const validClinicId = validateClinicId(clinicId, 'clinicId');
  const validOrderId = validateClinicId(orderId, 'orderId');
  const path = `clinics/${validClinicId}/supplierOrders/${validOrderId}/lineItems`;
  const maxResults = clampLimit(options?.maxResults, CLINIC_COLLECTION_LIMITS.orderLineItems);

  try {
    const q = query(
      collection(db, path),
      where('clinicId', '==', validClinicId),
      where('orderId', '==', validOrderId),
      limit(maxResults)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<ClinicSupplierOrderLineItem, 'id'>),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

/**
 * Atomically creates a Clinic supplier order and all child /lineItems documents.
 * Totals (lineItemCount, totalOrderedQty, totalReceivedQty, totalAmount) are always
 * computed inside this service from the validated line items — never trusted from callers.
 */
export async function createClinicSupplierOrder(
  clinicId: string,
  input: CreateClinicSupplierOrderInput
): Promise<{ order: ClinicSupplierOrder; lineItems: ClinicSupplierOrderLineItem[] }> {
  const user = requireVerifiedUser();
  const validClinicId = validateClinicId(clinicId, 'clinicId');
  const validated = validateCreateClinicSupplierOrderInput(input);

  const ordersCol = collection(db, `clinics/${validClinicId}/supplierOrders`);
  const orderRef = validated.orderId ? doc(ordersCol, validated.orderId) : doc(ordersCol);
  const orderId = orderRef.id;
  const orderPath = `clinics/${validClinicId}/supplierOrders/${orderId}`;
  const lineCol = collection(db, `${orderPath}/lineItems`);
  const supplierRef = doc(db, 'suppliers', validated.supplierId);

  const preparedLines = validated.lineItems.map((line) => {
    const lineRef = line.id ? doc(lineCol, line.id) : doc(lineCol);
    return { ref: lineRef, id: lineRef.id, data: line };
  });

  const uniqueMedicineIds = Array.from(
    new Set(preparedLines.map((l) => l.data.medicineId).filter((m): m is string => Boolean(m)))
  );

  try {
    await runTransaction(db, async (tx) => {
      const existingOrder = await tx.get(orderRef);
      if (existingOrder.exists()) {
        throw new ClinicStoreError(
          'CLINIC_CONFLICT',
          `Supplier order "${orderId}" already exists.`
        );
      }

      const supplierSnap = await tx.get(supplierRef);
      if (!supplierSnap.exists()) {
        throw new ClinicStoreError(
          'CLINIC_NOT_FOUND',
          `Referenced supplier "${validated.supplierId}" does not exist.`
        );
      }

      for (const medId of uniqueMedicineIds) {
        const medSnap = await tx.get(doc(db, `clinics/${validClinicId}/medicines`, medId));
        if (!medSnap.exists()) {
          throw new ClinicStoreError(
            'CLINIC_NOT_FOUND',
            `Referenced clinic medicine "${medId}" does not exist.`
          );
        }
      }

      const orderDocData: DocumentData = {
        clinicId: validClinicId,
        ownerId: validClinicId,
        supplierId: validated.supplierId,
        supplierName: validated.supplierName,
        orderNumber: validated.orderNumber,
        itemsSummary: validated.itemsSummary,
        lineItemCount: validated.aggregates.lineItemCount,
        requirementIds: validated.requirementIds,
        totalOrderedQty: validated.aggregates.totalOrderedQty,
        totalReceivedQty: 0,
        ...(validated.aggregates.totalAmount !== undefined
          ? { totalAmount: validated.aggregates.totalAmount }
          : {}),
        ...(validated.expectedDeliveryDate
          ? { expectedDeliveryDate: validated.expectedDeliveryDate }
          : {}),
        ...(validated.invoiceNumber ? { invoiceNumber: validated.invoiceNumber } : {}),
        status: validated.status,
        disputeStatus: 'none',
        createdByUid: user.uid,
        ...(validated.notes !== undefined ? { notes: validated.notes } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      tx.set(orderRef, orderDocData);

      for (const line of preparedLines) {
        const lineDocData: DocumentData = {
          id: line.id,
          clinicId: validClinicId,
          ownerId: validClinicId,
          orderId,
          ...(line.data.medicineId ? { medicineId: line.data.medicineId } : {}),
          medicineName: line.data.medicineName,
          ...(line.data.strength ? { strength: line.data.strength } : {}),
          unit: line.data.unit,
          orderedQty: line.data.orderedQty,
          receivedQty: 0,
          ...(line.data.unitCost !== undefined ? { unitCost: line.data.unitCost } : {}),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        tx.set(line.ref, lineDocData);
      }
    });
  } catch (err) {
    if (err instanceof ClinicStoreError) throw err;
    handleFirestoreError(err, OperationType.CREATE, orderPath);
  }

  const nowIso = new Date().toISOString();
  const order: ClinicSupplierOrder = {
    id: orderId,
    clinicId: validClinicId,
    ownerId: validClinicId,
    supplierId: validated.supplierId,
    supplierName: validated.supplierName,
    orderNumber: validated.orderNumber,
    itemsSummary: validated.itemsSummary,
    lineItemCount: validated.aggregates.lineItemCount,
    requirementIds: validated.requirementIds,
    totalOrderedQty: validated.aggregates.totalOrderedQty,
    totalReceivedQty: 0,
    ...(validated.aggregates.totalAmount !== undefined
      ? { totalAmount: validated.aggregates.totalAmount }
      : {}),
    ...(validated.expectedDeliveryDate
      ? { expectedDeliveryDate: validated.expectedDeliveryDate }
      : {}),
    ...(validated.invoiceNumber ? { invoiceNumber: validated.invoiceNumber } : {}),
    status: validated.status,
    disputeStatus: 'none',
    createdByUid: user.uid,
    ...(validated.notes !== undefined ? { notes: validated.notes } : {}),
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const lineItems: ClinicSupplierOrderLineItem[] = preparedLines.map((line) => ({
    id: line.id,
    clinicId: validClinicId,
    ownerId: validClinicId,
    orderId,
    ...(line.data.medicineId ? { medicineId: line.data.medicineId } : {}),
    medicineName: line.data.medicineName,
    ...(line.data.strength ? { strength: line.data.strength } : {}),
    unit: line.data.unit,
    orderedQty: line.data.orderedQty,
    receivedQty: 0,
    ...(line.data.unitCost !== undefined ? { unitCost: line.data.unitCost } : {}),
    createdAt: nowIso,
    updatedAt: nowIso,
  }));

  return { order, lineItems };
}

/**
 * Atomically records partial or full receipt quantities across one or more line items,
 * recomputes parent totals from all child line-item documents inside the transaction,
 * and transitions the parent order to "partially_received" or "delivered".
 */
export async function receiveClinicSupplierOrderLines(
  clinicId: string,
  orderId: string,
  receipts: ReceiveClinicOrderLineInput[],
  options?: ReceiveClinicSupplierOrderOptions
): Promise<{ order: ClinicSupplierOrder; lineItems: ClinicSupplierOrderLineItem[] }> {
  const user = requireVerifiedUser();
  const validClinicId = validateClinicId(clinicId, 'clinicId');
  const validOrderId = validateClinicId(orderId, 'orderId');

  if (!Array.isArray(receipts) || receipts.length === 0) {
    throw new ClinicStoreError(
      'CLINIC_VALIDATION_ERROR',
      'At least one receipt line item entry is required.'
    );
  }

  const deltaByLineId = new Map<string, number>();
  for (const r of receipts) {
    if (!isRecord(r)) {
      throw new ClinicStoreError('CLINIC_VALIDATION_ERROR', 'Receipt entry must be an object.');
    }
    const lineId = validateClinicId(r.lineItemId, 'lineItemId');
    const delta = assertNumberRange(r.receivedDeltaQty, 'receivedDeltaQty', 0, 1000000);
    if (deltaByLineId.has(lineId)) {
      throw new ClinicStoreError(
        'CLINIC_VALIDATION_ERROR',
        `Duplicate receipt entry for line item "${lineId}".`
      );
    }
    deltaByLineId.set(lineId, delta);
  }

  const invoiceNumber = cleanOptionalString(options?.invoiceNumber, 'invoiceNumber', 1, 80);
  const notes =
    options?.notes !== undefined ? assertStringRange(options.notes, 'notes', 0, 300) : undefined;

  const orderPath = `clinics/${validClinicId}/supplierOrders/${validOrderId}`;
  const orderRef = doc(db, orderPath);
  const existingLineList = await getClinicSupplierOrderLineItems(validClinicId, validOrderId);
  const lineRefs = existingLineList.map((l) => doc(db, `${orderPath}/lineItems`, l.id));

  let updatedOrder: ClinicSupplierOrder | null = null;
  let updatedLines: ClinicSupplierOrderLineItem[] = [];

  try {
    await runTransaction(db, async (tx) => {
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists()) {
        throw new ClinicStoreError('CLINIC_NOT_FOUND', 'Supplier order does not exist.');
      }
      const existingOrder = orderSnap.data() as Omit<ClinicSupplierOrder, 'id'>;
      if (!['ordered', 'partially_received', 'disputed'].includes(existingOrder.status)) {
        throw new ClinicStoreError(
          'CLINIC_FORBIDDEN',
          `Cannot receive stock for an order in status "${existingOrder.status}".`
        );
      }

      const lineSnaps = await Promise.all(lineRefs.map((ref) => tx.get(ref)));
      const liveLines = lineSnaps
        .filter((s) => s.exists())
        .map((s) => ({
          ref: s.ref,
          data: { id: s.id, ...(s.data() as Omit<ClinicSupplierOrderLineItem, 'id'>) },
        }));

      if (liveLines.length !== existingOrder.lineItemCount) {
        throw new ClinicStoreError(
          'CLINIC_CONFLICT',
          'Order line items changed concurrently. Please refresh and retry.'
        );
      }

      const lineIdSet = new Set(liveLines.map((l) => l.data.id));
      for (const lineId of deltaByLineId.keys()) {
        if (!lineIdSet.has(lineId)) {
          throw new ClinicStoreError(
            'CLINIC_NOT_FOUND',
            `Line item "${lineId}" does not belong to order "${validOrderId}".`
          );
        }
      }

      const nowIso = new Date().toISOString();
      let totalDelta = 0;
      const nextLines: ClinicSupplierOrderLineItem[] = [];

      for (const entry of liveLines) {
        const delta = deltaByLineId.get(entry.data.id) ?? 0;
        const nextReceived = entry.data.receivedQty + delta;
        if (nextReceived > entry.data.orderedQty) {
          throw new ClinicStoreError(
            'CLINIC_VALIDATION_ERROR',
            `Received quantity (${nextReceived}) exceeds ordered quantity (${entry.data.orderedQty}) for "${entry.data.medicineName}".`
          );
        }
        if (delta > 0) {
          totalDelta += delta;
          tx.update(entry.ref, {
            receivedQty: nextReceived,
            updatedAt: serverTimestamp(),
          });
          nextLines.push({ ...entry.data, receivedQty: nextReceived, updatedAt: nowIso });
        } else {
          nextLines.push(entry.data);
        }
      }

      if (totalDelta <= 0) {
        throw new ClinicStoreError(
          'CLINIC_VALIDATION_ERROR',
          'At least one line item must have receivedDeltaQty > 0.'
        );
      }

      const aggregates = computeClinicOrderAggregates(nextLines);
      const nextStatus: ClinicSupplierOrder['status'] =
        aggregates.totalReceivedQty === aggregates.totalOrderedQty
          ? 'delivered'
          : 'partially_received';

      const orderUpdatePayload: Record<string, FieldValue | unknown> = {
        totalReceivedQty: aggregates.totalReceivedQty,
        status: nextStatus,
        receivedByUid: user.uid,
        ...(nextStatus === 'delivered' ? { deliveredAt: serverTimestamp() } : {}),
        ...(invoiceNumber ? { invoiceNumber } : {}),
        ...(notes !== undefined ? { notes } : {}),
        updatedAt: serverTimestamp(),
      };

      tx.update(orderRef, orderUpdatePayload);

      updatedOrder = {
        id: orderSnap.id,
        ...existingOrder,
        totalReceivedQty: aggregates.totalReceivedQty,
        status: nextStatus,
        receivedByUid: user.uid,
        ...(nextStatus === 'delivered' ? { deliveredAt: nowIso } : {}),
        ...(invoiceNumber ? { invoiceNumber } : {}),
        ...(notes !== undefined ? { notes } : {}),
        updatedAt: nowIso,
      };
      updatedLines = nextLines;
    });
  } catch (err) {
    if (err instanceof ClinicStoreError) throw err;
    handleFirestoreError(err, OperationType.UPDATE, orderPath);
  }

  return { order: updatedOrder!, lineItems: updatedLines };
}

// ---------------------------------------------------------------------------
// Medicine Master CRUD (Section 9: /clinics/{clinicId}/medicines/{medicineId})
// ---------------------------------------------------------------------------

const MEDICINE_CATEGORIES: readonly ClinicMedicineCategory[] = [
  'essential',
  'opd',
  'emergency',
  'injectable',
  'consumable',
  'vaccine',
  'other',
];

const FORMULARY_STATUSES: readonly ClinicFormularyStatus[] = [
  'preferred',
  'restricted',
  'non_formulary',
  'discontinued',
];

const STORAGE_CONDITIONS: readonly ClinicStorageCondition[] = [
  'room_temp',
  'cool_dry',
  'refrigerated',
  'controlled',
];

const BATCH_STATUSES: readonly ClinicBatchStatus[] = [
  'active',
  'near_expiry',
  'quarantined',
  'expired',
  'depleted',
  'returned',
];

const REQ_URGENCIES: readonly ClinicRequirementUrgency[] = ['routine', 'priority', 'urgent'];

const DISPUTE_STATUSES: readonly ClinicDisputeStatus[] = [
  'none',
  'open',
  'under_review',
  'resolved',
];

function assertOneOf<T extends string>(value: unknown, allowed: readonly T[], field: string): T {
  if (typeof value !== 'string' || !allowed.includes(value as T)) {
    throw new ClinicStoreError(
      'CLINIC_VALIDATION_ERROR',
      `${field} must be one of: ${allowed.join(', ')}.`
    );
  }
  return value as T;
}

export interface CreateClinicMedicineInput {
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
  currentQty?: number;
  referenceMrp?: number;
}

export interface UpdateClinicMedicineInput {
  brandName?: string;
  composition?: string;
  strength?: string;
  dosageForm?: string;
  packSize?: string | null;
  manufacturer?: string | null;
  barcode?: string | null;
  unit?: ClinicUnit;
  category?: ClinicMedicineCategory;
  formularyStatus?: ClinicFormularyStatus;
  storageCondition?: ClinicStorageCondition | null;
  rackLocation?: string | null;
  minParLevel?: number;
  referenceMrp?: number | null;
}

export async function createClinicMedicine(
  clinicId: string,
  input: CreateClinicMedicineInput
): Promise<ClinicMedicine> {
  requireVerifiedUser();
  const validClinicId = validateClinicId(clinicId, 'clinicId');
  const brandName = assertStringRange(input.brandName, 'brandName', 1, 140);
  const composition = assertStringRange(input.composition, 'composition', 1, 200);
  const strength = assertStringRange(input.strength, 'strength', 1, 60);
  const dosageForm = assertStringRange(input.dosageForm, 'dosageForm', 1, 60);
  const packSize = cleanOptionalString(input.packSize, 'packSize', 1, 60);
  const manufacturer = cleanOptionalString(input.manufacturer, 'manufacturer', 1, 120);
  const barcode = cleanOptionalString(input.barcode, 'barcode', 4, 40);
  const unit = assertOneOf(input.unit, CLINIC_UNITS, 'unit');
  const category = assertOneOf(input.category, MEDICINE_CATEGORIES, 'category');
  const formularyStatus = assertOneOf(input.formularyStatus, FORMULARY_STATUSES, 'formularyStatus');
  const storageCondition =
    input.storageCondition !== undefined
      ? assertOneOf(input.storageCondition, STORAGE_CONDITIONS, 'storageCondition')
      : undefined;
  const rackLocation = cleanOptionalString(input.rackLocation, 'rackLocation', 1, 60);
  const minParLevel = assertNumberRange(input.minParLevel, 'minParLevel', 0, 1000000);
  const currentQty =
    input.currentQty !== undefined
      ? assertNumberRange(input.currentQty, 'currentQty', 0, 10000000)
      : 0;
  const referenceMrp =
    input.referenceMrp !== undefined
      ? assertNumberRange(input.referenceMrp, 'referenceMrp', 0, 1000000)
      : undefined;
  const lastVerifiedAt = formatIsoNowMinute();

  const medCol = collection(db, `clinics/${validClinicId}/medicines`);
  const medRef = doc(medCol);
  const path = `clinics/${validClinicId}/medicines/${medRef.id}`;

  const docData: DocumentData = {
    clinicId: validClinicId,
    ownerId: validClinicId,
    brandName,
    composition,
    strength,
    dosageForm,
    ...(packSize ? { packSize } : {}),
    ...(manufacturer ? { manufacturer } : {}),
    ...(barcode ? { barcode } : {}),
    unit,
    category,
    formularyStatus,
    ...(storageCondition ? { storageCondition } : {}),
    ...(rackLocation ? { rackLocation } : {}),
    minParLevel,
    currentQty,
    ...(referenceMrp !== undefined ? { referenceMrp } : {}),
    lastVerifiedAt,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await runTransaction(db, async (tx) => {
      tx.set(medRef, docData);
    });
  } catch (err) {
    if (err instanceof ClinicStoreError) throw err;
    handleFirestoreError(err, OperationType.CREATE, path);
  }

  const nowIso = new Date().toISOString();
  return {
    id: medRef.id,
    clinicId: validClinicId,
    ownerId: validClinicId,
    brandName,
    composition,
    strength,
    dosageForm,
    ...(packSize ? { packSize } : {}),
    ...(manufacturer ? { manufacturer } : {}),
    ...(barcode ? { barcode } : {}),
    unit,
    category,
    formularyStatus,
    ...(storageCondition ? { storageCondition } : {}),
    ...(rackLocation ? { rackLocation } : {}),
    minParLevel,
    currentQty,
    ...(referenceMrp !== undefined ? { referenceMrp } : {}),
    lastVerifiedAt,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export async function updateClinicMedicine(
  clinicId: string,
  medicineId: string,
  patch: UpdateClinicMedicineInput
): Promise<ClinicMedicine> {
  requireVerifiedUser();
  const validClinicId = validateClinicId(clinicId, 'clinicId');
  const validMedId = validateClinicId(medicineId, 'medicineId');
  const path = `clinics/${validClinicId}/medicines/${validMedId}`;
  const medRef = doc(db, path);

  const fsPatch: Record<string, FieldValue | unknown> = {
    lastVerifiedAt: formatIsoNowMinute(),
    updatedAt: serverTimestamp(),
  };
  const localPatch: Record<string, unknown> = {
    lastVerifiedAt: fsPatch.lastVerifiedAt,
    updatedAt: new Date().toISOString(),
  };

  if (patch.brandName !== undefined) {
    const v = assertStringRange(patch.brandName, 'brandName', 1, 140);
    fsPatch.brandName = v;
    localPatch.brandName = v;
  }
  if (patch.composition !== undefined) {
    const v = assertStringRange(patch.composition, 'composition', 1, 200);
    fsPatch.composition = v;
    localPatch.composition = v;
  }
  if (patch.strength !== undefined) {
    const v = assertStringRange(patch.strength, 'strength', 1, 60);
    fsPatch.strength = v;
    localPatch.strength = v;
  }
  if (patch.dosageForm !== undefined) {
    const v = assertStringRange(patch.dosageForm, 'dosageForm', 1, 60);
    fsPatch.dosageForm = v;
    localPatch.dosageForm = v;
  }
  if (patch.packSize !== undefined) {
    const v = cleanOptionalString(patch.packSize, 'packSize', 1, 60);
    fsPatch.packSize = v ?? deleteField();
    localPatch.packSize = v;
  }
  if (patch.manufacturer !== undefined) {
    const v = cleanOptionalString(patch.manufacturer, 'manufacturer', 1, 120);
    fsPatch.manufacturer = v ?? deleteField();
    localPatch.manufacturer = v;
  }
  if (patch.barcode !== undefined) {
    const v = cleanOptionalString(patch.barcode, 'barcode', 4, 40);
    fsPatch.barcode = v ?? deleteField();
    localPatch.barcode = v;
  }
  if (patch.unit !== undefined) {
    const v = assertOneOf(patch.unit, CLINIC_UNITS, 'unit');
    fsPatch.unit = v;
    localPatch.unit = v;
  }
  if (patch.category !== undefined) {
    const v = assertOneOf(patch.category, MEDICINE_CATEGORIES, 'category');
    fsPatch.category = v;
    localPatch.category = v;
  }
  if (patch.formularyStatus !== undefined) {
    const v = assertOneOf(patch.formularyStatus, FORMULARY_STATUSES, 'formularyStatus');
    fsPatch.formularyStatus = v;
    localPatch.formularyStatus = v;
  }
  if (patch.storageCondition !== undefined) {
    if (patch.storageCondition === null) {
      fsPatch.storageCondition = deleteField();
      localPatch.storageCondition = undefined;
    } else {
      const v = assertOneOf(patch.storageCondition, STORAGE_CONDITIONS, 'storageCondition');
      fsPatch.storageCondition = v;
      localPatch.storageCondition = v;
    }
  }
  if (patch.rackLocation !== undefined) {
    const v = cleanOptionalString(patch.rackLocation, 'rackLocation', 1, 60);
    fsPatch.rackLocation = v ?? deleteField();
    localPatch.rackLocation = v;
  }
  if (patch.minParLevel !== undefined) {
    const v = assertNumberRange(patch.minParLevel, 'minParLevel', 0, 1000000);
    fsPatch.minParLevel = v;
    localPatch.minParLevel = v;
  }
  if (patch.referenceMrp !== undefined) {
    if (patch.referenceMrp === null) {
      fsPatch.referenceMrp = deleteField();
      localPatch.referenceMrp = undefined;
    } else {
      const v = assertNumberRange(patch.referenceMrp, 'referenceMrp', 0, 1000000);
      fsPatch.referenceMrp = v;
      localPatch.referenceMrp = v;
    }
  }

  let updated!: ClinicMedicine;
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(medRef);
      if (!snap.exists()) {
        throw new ClinicStoreError('CLINIC_NOT_FOUND', 'Medicine record does not exist.');
      }
      tx.update(medRef, fsPatch);
      updated = {
        id: snap.id,
        ...(snap.data() as Omit<ClinicMedicine, 'id'>),
        ...(localPatch as Partial<ClinicMedicine>),
      };
    });
  } catch (err) {
    if (err instanceof ClinicStoreError) throw err;
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
  return updated;
}

export async function deleteClinicMedicine(clinicId: string, medicineId: string): Promise<void> {
  requireVerifiedUser();
  const validClinicId = validateClinicId(clinicId, 'clinicId');
  const validMedId = validateClinicId(medicineId, 'medicineId');
  const path = `clinics/${validClinicId}/medicines/${validMedId}`;
  try {
    await runTransaction(db, async (tx) => {
      const medRef = doc(db, path);
      const snap = await tx.get(medRef);
      if (!snap.exists()) {
        throw new ClinicStoreError('CLINIC_NOT_FOUND', 'Medicine record does not exist.');
      }
      tx.delete(medRef);
    });
  } catch (err) {
    if (err instanceof ClinicStoreError) throw err;
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ---------------------------------------------------------------------------
// Batch CRUD & Atomic Stock Movements (batches + medicines + stockLogs)
// ---------------------------------------------------------------------------

export interface CreateClinicBatchInput {
  medicineId: string;
  batchNumber: string;
  expiryDate: string;
  quantity: number;
  unitCost?: number;
  mrp?: number;
  supplierId?: string;
  supplierName?: string;
  orderId?: string;
  receivedDate?: string;
  department?: string;
  status?: ClinicBatchStatus;
  notes?: string;
  performedByName?: string;
  logReason?: string;
}

export interface UpdateClinicBatchInput {
  expiryDate?: string;
  unitCost?: number | null;
  mrp?: number | null;
  supplierId?: string | null;
  supplierName?: string | null;
  receivedDate?: string | null;
  department?: string | null;
  status?: ClinicBatchStatus;
  notes?: string | null;
}

export async function createClinicBatchAndReceive(
  clinicId: string,
  input: CreateClinicBatchInput
): Promise<{ batch: ClinicBatch; medicine: ClinicMedicine; log?: ClinicStockLog }> {
  const user = requireVerifiedUser();
  const validClinicId = validateClinicId(clinicId, 'clinicId');
  const medicineId = validateClinicId(input.medicineId, 'medicineId');
  const batchNumber = assertStringRange(input.batchNumber, 'batchNumber', 1, 60);
  const expiryDate = assertCalendarDate(input.expiryDate, 'expiryDate');
  const quantity = assertNumberRange(input.quantity, 'quantity', 0, 10000000);
  const unitCost =
    input.unitCost !== undefined
      ? assertNumberRange(input.unitCost, 'unitCost', 0, 1000000)
      : undefined;
  const mrp =
    input.mrp !== undefined ? assertNumberRange(input.mrp, 'mrp', 0, 1000000) : undefined;
  const supplierId = input.supplierId ? validateClinicId(input.supplierId, 'supplierId') : undefined;
  const supplierName = cleanOptionalString(input.supplierName, 'supplierName', 1, 120);
  const orderId = input.orderId ? validateClinicId(input.orderId, 'orderId') : undefined;
  const receivedDate = input.receivedDate
    ? assertCalendarDate(input.receivedDate, 'receivedDate')
    : undefined;
  if (receivedDate && expiryDate < receivedDate) {
    throw new ClinicStoreError(
      'CLINIC_VALIDATION_ERROR',
      'Expiry date cannot be earlier than the received date.'
    );
  }
  const department = cleanOptionalString(input.department, 'department', 1, 80);
  const status = input.status
    ? assertOneOf(input.status, BATCH_STATUSES, 'status')
    : quantity === 0
    ? 'depleted'
    : 'active';
  const notes = input.notes !== undefined ? assertStringRange(input.notes, 'notes', 0, 300) : undefined;
  const performedByName = assertStringRange(
    input.performedByName || user.displayName || user.email || 'Clinic User',
    'performedByName',
    1,
    100
  );
  const reason = assertStringRange(
    input.logReason || `Initial batch stock received (${batchNumber})`,
    'reason',
    1,
    240
  );

  const medRef = doc(db, `clinics/${validClinicId}/medicines`, medicineId);
  const batchRef = doc(collection(db, `clinics/${validClinicId}/batches`));
  const logRef = doc(collection(db, `clinics/${validClinicId}/stockLogs`));
  const path = `clinics/${validClinicId}/batches/${batchRef.id}`;

  let createdBatch!: ClinicBatch;
  let updatedMed!: ClinicMedicine;
  let createdLog: ClinicStockLog | undefined;
  const lastVerifiedAt = formatIsoNowMinute();

  try {
    await runTransaction(db, async (tx) => {
      const medSnap = await tx.get(medRef);
      if (!medSnap.exists()) {
        throw new ClinicStoreError('CLINIC_NOT_FOUND', 'Referenced medicine does not exist.');
      }
      const medData = medSnap.data() as Omit<ClinicMedicine, 'id'>;
      const nextMedQty = medData.currentQty + quantity;
      if (nextMedQty > 10000000) {
        throw new ClinicStoreError(
          'CLINIC_VALIDATION_ERROR',
          'Resulting medicine quantity exceeds the allowed maximum.'
        );
      }

      if (supplierId) {
        const supSnap = await tx.get(doc(db, 'suppliers', supplierId));
        if (!supSnap.exists()) {
          throw new ClinicStoreError('CLINIC_NOT_FOUND', 'Referenced supplier does not exist.');
        }
      }
      if (orderId) {
        const ordSnap = await tx.get(doc(db, `clinics/${validClinicId}/supplierOrders`, orderId));
        if (!ordSnap.exists()) {
          throw new ClinicStoreError('CLINIC_NOT_FOUND', 'Referenced order does not exist.');
        }
      }

      tx.update(medRef, {
        currentQty: nextMedQty,
        lastVerifiedAt,
        updatedAt: serverTimestamp(),
      });

      const batchDoc: DocumentData = {
        clinicId: validClinicId,
        ownerId: validClinicId,
        medicineId,
        brandName: medData.brandName,
        batchNumber,
        expiryDate,
        quantity,
        ...(unitCost !== undefined ? { unitCost } : {}),
        ...(mrp !== undefined ? { mrp } : {}),
        ...(supplierId ? { supplierId } : {}),
        ...(supplierName ? { supplierName } : {}),
        ...(orderId ? { orderId } : {}),
        ...(receivedDate ? { receivedDate } : {}),
        ...(department ? { department } : {}),
        status,
        ...(notes !== undefined ? { notes } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      tx.set(batchRef, batchDoc);

      const nowIso = new Date().toISOString();
      if (quantity > 0) {
        const logDoc: DocumentData = {
          clinicId: validClinicId,
          ownerId: validClinicId,
          medicineId,
          batchId: batchRef.id,
          brandName: medData.brandName,
          batchNumber,
          actionType: 'receive',
          deltaQty: quantity,
          quantityAfter: nextMedQty,
          ...(department ? { department } : {}),
          ...(orderId ? { referenceOrderId: orderId } : {}),
          reason,
          performedByUid: user.uid,
          performedByName,
          createdAt: serverTimestamp(),
        };
        tx.set(logRef, logDoc);
        createdLog = {
          id: logRef.id,
          clinicId: validClinicId,
          ownerId: validClinicId,
          medicineId,
          batchId: batchRef.id,
          brandName: medData.brandName,
          batchNumber,
          actionType: 'receive',
          deltaQty: quantity,
          quantityAfter: nextMedQty,
          ...(department ? { department } : {}),
          ...(orderId ? { referenceOrderId: orderId } : {}),
          reason,
          performedByUid: user.uid,
          performedByName,
          createdAt: nowIso,
        };
      }

      updatedMed = {
        id: medSnap.id,
        ...medData,
        currentQty: nextMedQty,
        lastVerifiedAt,
        updatedAt: nowIso,
      };
      createdBatch = {
        id: batchRef.id,
        clinicId: validClinicId,
        ownerId: validClinicId,
        medicineId,
        brandName: medData.brandName,
        batchNumber,
        expiryDate,
        quantity,
        ...(unitCost !== undefined ? { unitCost } : {}),
        ...(mrp !== undefined ? { mrp } : {}),
        ...(supplierId ? { supplierId } : {}),
        ...(supplierName ? { supplierName } : {}),
        ...(orderId ? { orderId } : {}),
        ...(receivedDate ? { receivedDate } : {}),
        ...(department ? { department } : {}),
        status,
        ...(notes !== undefined ? { notes } : {}),
        createdAt: nowIso,
        updatedAt: nowIso,
      };
    });
  } catch (err) {
    if (err instanceof ClinicStoreError) throw err;
    handleFirestoreError(err, OperationType.CREATE, path);
  }

  return { batch: createdBatch, medicine: updatedMed, ...(createdLog ? { log: createdLog } : {}) };
}

export async function updateClinicBatch(
  clinicId: string,
  batchId: string,
  patch: UpdateClinicBatchInput
): Promise<ClinicBatch> {
  requireVerifiedUser();
  const validClinicId = validateClinicId(clinicId, 'clinicId');
  const validBatchId = validateClinicId(batchId, 'batchId');
  const path = `clinics/${validClinicId}/batches/${validBatchId}`;
  const batchRef = doc(db, path);

  const fsPatch: Record<string, FieldValue | unknown> = { updatedAt: serverTimestamp() };
  const localPatch: Record<string, unknown> = { updatedAt: new Date().toISOString() };

  if (patch.expiryDate !== undefined) {
    const v = assertCalendarDate(patch.expiryDate, 'expiryDate');
    fsPatch.expiryDate = v;
    localPatch.expiryDate = v;
  }
  if (patch.unitCost !== undefined) {
    if (patch.unitCost === null) {
      fsPatch.unitCost = deleteField();
      localPatch.unitCost = undefined;
    } else {
      const v = assertNumberRange(patch.unitCost, 'unitCost', 0, 1000000);
      fsPatch.unitCost = v;
      localPatch.unitCost = v;
    }
  }
  if (patch.mrp !== undefined) {
    if (patch.mrp === null) {
      fsPatch.mrp = deleteField();
      localPatch.mrp = undefined;
    } else {
      const v = assertNumberRange(patch.mrp, 'mrp', 0, 1000000);
      fsPatch.mrp = v;
      localPatch.mrp = v;
    }
  }
  if (patch.supplierId !== undefined) {
    if (patch.supplierId === null || patch.supplierId.trim() === '') {
      fsPatch.supplierId = deleteField();
      localPatch.supplierId = undefined;
    } else {
      const v = validateClinicId(patch.supplierId, 'supplierId');
      fsPatch.supplierId = v;
      localPatch.supplierId = v;
    }
  }
  if (patch.supplierName !== undefined) {
    const v = cleanOptionalString(patch.supplierName, 'supplierName', 1, 120);
    fsPatch.supplierName = v ?? deleteField();
    localPatch.supplierName = v;
  }
  if (patch.receivedDate !== undefined) {
    if (patch.receivedDate === null || patch.receivedDate.trim() === '') {
      fsPatch.receivedDate = deleteField();
      localPatch.receivedDate = undefined;
    } else {
      const v = assertCalendarDate(patch.receivedDate, 'receivedDate');
      fsPatch.receivedDate = v;
      localPatch.receivedDate = v;
    }
  }
  if (patch.department !== undefined) {
    const v = cleanOptionalString(patch.department, 'department', 1, 80);
    fsPatch.department = v ?? deleteField();
    localPatch.department = v;
  }
  if (patch.status !== undefined) {
    const v = assertOneOf(patch.status, BATCH_STATUSES, 'status');
    fsPatch.status = v;
    localPatch.status = v;
  }
  if (patch.notes !== undefined) {
    if (patch.notes === null) {
      fsPatch.notes = deleteField();
      localPatch.notes = undefined;
    } else {
      const v = assertStringRange(patch.notes, 'notes', 0, 300);
      fsPatch.notes = v;
      localPatch.notes = v;
    }
  }

  let updated!: ClinicBatch;
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(batchRef);
      if (!snap.exists()) {
        throw new ClinicStoreError('CLINIC_NOT_FOUND', 'Batch record does not exist.');
      }
      const existing = snap.data() as Omit<ClinicBatch, 'id'>;
      const nextExpiry = (fsPatch.expiryDate as string | undefined) ?? existing.expiryDate;
      const nextRec =
        fsPatch.receivedDate === undefined
          ? existing.receivedDate
          : typeof fsPatch.receivedDate === 'string'
          ? fsPatch.receivedDate
          : undefined;
      if (nextRec && nextExpiry < nextRec) {
        throw new ClinicStoreError(
          'CLINIC_VALIDATION_ERROR',
          'Expiry date cannot be earlier than the received date.'
        );
      }
      tx.update(batchRef, fsPatch);
      updated = {
        id: snap.id,
        ...existing,
        ...(localPatch as Partial<ClinicBatch>),
      };
    });
  } catch (err) {
    if (err instanceof ClinicStoreError) throw err;
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
  return updated;
}

export async function deleteClinicBatchAndAdjustStock(
  clinicId: string,
  batchId: string
): Promise<{ medicine?: ClinicMedicine }> {
  requireVerifiedUser();
  const validClinicId = validateClinicId(clinicId, 'clinicId');
  const validBatchId = validateClinicId(batchId, 'batchId');
  const batchPath = `clinics/${validClinicId}/batches/${validBatchId}`;

  let updatedMed: ClinicMedicine | undefined;
  try {
    await runTransaction(db, async (tx) => {
      const batchRef = doc(db, batchPath);
      const batchSnap = await tx.get(batchRef);
      if (!batchSnap.exists()) {
        throw new ClinicStoreError('CLINIC_NOT_FOUND', 'Batch record does not exist.');
      }
      const batchData = batchSnap.data() as Omit<ClinicBatch, 'id'>;
      const medRef = doc(db, `clinics/${validClinicId}/medicines`, batchData.medicineId);
      const medSnap = await tx.get(medRef);
      if (medSnap.exists()) {
        const medData = medSnap.data() as Omit<ClinicMedicine, 'id'>;
        const nextQty = Math.max(0, medData.currentQty - Math.max(0, batchData.quantity));
        const lastVerifiedAt = formatIsoNowMinute();
        tx.update(medRef, {
          currentQty: nextQty,
          lastVerifiedAt,
          updatedAt: serverTimestamp(),
        });
        updatedMed = {
          id: medSnap.id,
          ...medData,
          currentQty: nextQty,
          lastVerifiedAt,
          updatedAt: new Date().toISOString(),
        };
      }
      tx.delete(batchRef);
    });
  } catch (err) {
    if (err instanceof ClinicStoreError) throw err;
    handleFirestoreError(err, OperationType.DELETE, batchPath);
  }

  return { medicine: updatedMed };
}

export interface RecordClinicStockMovementInput {
  medicineId: string;
  batchId: string;
  actionType: ClinicStockActionType;
  /** Always pass positive qty; store signs it automatically based on actionType (or signed delta for correction). */
  quantity: number;
  reason: string;
  department?: string;
  referenceOrderId?: string;
  referenceRequirementId?: string;
  performedByName?: string;
  /** Optional new batch status override (e.g., 'returned' or 'quarantined'). */
  nextBatchStatus?: ClinicBatchStatus;
}

export async function recordClinicStockMovement(
  clinicId: string,
  input: RecordClinicStockMovementInput
): Promise<{ medicine: ClinicMedicine; batch: ClinicBatch; log: ClinicStockLog }> {
  const user = requireVerifiedUser();
  const validClinicId = validateClinicId(clinicId, 'clinicId');
  const medicineId = validateClinicId(input.medicineId, 'medicineId');
  const batchId = validateClinicId(input.batchId, 'batchId');
  const actionType = input.actionType;
  const reason = assertStringRange(input.reason, 'reason', 1, 240);
  const department = cleanOptionalString(input.department, 'department', 1, 80);
  const referenceOrderId = input.referenceOrderId
    ? validateClinicId(input.referenceOrderId, 'referenceOrderId')
    : undefined;
  const referenceRequirementId = input.referenceRequirementId
    ? validateClinicId(input.referenceRequirementId, 'referenceRequirementId')
    : undefined;
  const performedByName = assertStringRange(
    input.performedByName || user.displayName || user.email || 'Clinic User',
    'performedByName',
    1,
    100
  );

  let deltaQty: number;
  if (actionType === 'correction') {
    if (typeof input.quantity !== 'number' || !Number.isFinite(input.quantity) || input.quantity === 0) {
      throw new ClinicStoreError(
        'CLINIC_VALIDATION_ERROR',
        'Correction delta must be a non-zero number.'
      );
    }
    if (input.quantity < -1000000 || input.quantity > 1000000) {
      throw new ClinicStoreError('CLINIC_VALIDATION_ERROR', 'Correction delta out of range.');
    }
    deltaQty = input.quantity;
  } else {
    const qty = assertNumberRange(input.quantity, 'quantity', 1, 1000000);
    if (actionType === 'receive' || actionType === 'transfer_in') {
      deltaQty = qty;
    } else if (
      actionType === 'dispense' ||
      actionType === 'transfer_out' ||
      actionType === 'damage' ||
      actionType === 'expiry_writeoff' ||
      actionType === 'return'
    ) {
      deltaQty = -qty;
    } else {
      throw new ClinicStoreError('CLINIC_VALIDATION_ERROR', `Unsupported actionType: ${String(actionType)}`);
    }
  }

  const medRef = doc(db, `clinics/${validClinicId}/medicines`, medicineId);
  const batchRef = doc(db, `clinics/${validClinicId}/batches`, batchId);
  const logRef = doc(collection(db, `clinics/${validClinicId}/stockLogs`));
  const logPath = `clinics/${validClinicId}/stockLogs/${logRef.id}`;

  let updatedMed!: ClinicMedicine;
  let updatedBatch!: ClinicBatch;
  let createdLog!: ClinicStockLog;
  const lastVerifiedAt = formatIsoNowMinute();
  const nowIso = new Date().toISOString();

  try {
    await runTransaction(db, async (tx) => {
      const [medSnap, batchSnap] = await Promise.all([tx.get(medRef), tx.get(batchRef)]);
      if (!medSnap.exists()) {
        throw new ClinicStoreError('CLINIC_NOT_FOUND', 'Medicine record does not exist.');
      }
      if (!batchSnap.exists()) {
        throw new ClinicStoreError('CLINIC_NOT_FOUND', 'Batch record does not exist.');
      }
      const medData = medSnap.data() as Omit<ClinicMedicine, 'id'>;
      const batchData = batchSnap.data() as Omit<ClinicBatch, 'id'>;

      if (batchData.medicineId !== medicineId) {
        throw new ClinicStoreError(
          'CLINIC_VALIDATION_ERROR',
          'Selected batch does not belong to the selected medicine.'
        );
      }

      const nextBatchQty = batchData.quantity + deltaQty;
      if (nextBatchQty < 0) {
        throw new ClinicStoreError(
          'CLINIC_VALIDATION_ERROR',
          `Cannot deduct ${Math.abs(deltaQty)} units — batch "${batchData.batchNumber}" only has ${batchData.quantity}.`
        );
      }
      const nextMedQty = medData.currentQty + deltaQty;
      if (nextMedQty < 0) {
        throw new ClinicStoreError(
          'CLINIC_VALIDATION_ERROR',
          `Cannot deduct ${Math.abs(deltaQty)} units — total medicine stock is ${medData.currentQty}.`
        );
      }

      let nextStatus: ClinicBatchStatus = batchData.status;
      if (input.nextBatchStatus) {
        nextStatus = assertOneOf(input.nextBatchStatus, BATCH_STATUSES, 'nextBatchStatus');
      } else if (nextBatchQty === 0) {
        nextStatus = actionType === 'return' ? 'returned' : 'depleted';
      } else if (batchData.status === 'depleted' && nextBatchQty > 0) {
        nextStatus = 'active';
      }

      // Strictly respect dispense_stock narrow field allow-list in firestore.rules
      tx.update(medRef, {
        currentQty: nextMedQty,
        lastVerifiedAt,
        updatedAt: serverTimestamp(),
      });

      tx.update(batchRef, {
        quantity: nextBatchQty,
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });

      const logDoc: DocumentData = {
        clinicId: validClinicId,
        ownerId: validClinicId,
        medicineId,
        batchId,
        brandName: medData.brandName,
        batchNumber: batchData.batchNumber,
        actionType,
        deltaQty,
        quantityAfter: nextMedQty,
        ...(department ? { department } : {}),
        ...(referenceOrderId ? { referenceOrderId } : {}),
        ...(referenceRequirementId ? { referenceRequirementId } : {}),
        reason,
        performedByUid: user.uid,
        performedByName,
        createdAt: serverTimestamp(),
      };
      tx.set(logRef, logDoc);

      updatedMed = {
        id: medSnap.id,
        ...medData,
        currentQty: nextMedQty,
        lastVerifiedAt,
        updatedAt: nowIso,
      };
      updatedBatch = {
        id: batchSnap.id,
        ...batchData,
        quantity: nextBatchQty,
        status: nextStatus,
        updatedAt: nowIso,
      };
      createdLog = {
        id: logRef.id,
        clinicId: validClinicId,
        ownerId: validClinicId,
        medicineId,
        batchId,
        brandName: medData.brandName,
        batchNumber: batchData.batchNumber,
        actionType,
        deltaQty,
        quantityAfter: nextMedQty,
        ...(department ? { department } : {}),
        ...(referenceOrderId ? { referenceOrderId } : {}),
        ...(referenceRequirementId ? { referenceRequirementId } : {}),
        reason,
        performedByUid: user.uid,
        performedByName,
        createdAt: nowIso,
      };
    });
  } catch (err) {
    if (err instanceof ClinicStoreError) throw err;
    handleFirestoreError(err, OperationType.CREATE, logPath);
  }

  return { medicine: updatedMed, batch: updatedBatch, log: createdLog };
}

// ---------------------------------------------------------------------------
// Medicine Requirements CRUD (Section 9: /clinics/{clinicId}/requirements)
// ---------------------------------------------------------------------------

export interface CreateClinicRequirementInput {
  medicineId?: string;
  medicineName: string;
  composition?: string;
  strength?: string;
  unit: ClinicUnit;
  department: string;
  requestedQty: number;
  urgency: ClinicRequirementUrgency;
  requiredByDate?: string;
  status?: Extract<ClinicRequirementStatus, 'draft' | 'submitted'>;
  requestedByName?: string;
  notes?: string;
}

export interface UpdateClinicRequirementInput {
  medicineName?: string;
  composition?: string | null;
  strength?: string | null;
  unit?: ClinicUnit;
  department?: string;
  requestedQty?: number;
  urgency?: ClinicRequirementUrgency;
  requiredByDate?: string | null;
  status?: Extract<ClinicRequirementStatus, 'draft' | 'submitted' | 'cancelled'>;
  notes?: string | null;
}

export async function createClinicRequirement(
  clinicId: string,
  input: CreateClinicRequirementInput
): Promise<ClinicRequirement> {
  const user = requireVerifiedUser();
  const validClinicId = validateClinicId(clinicId, 'clinicId');
  const medicineId = input.medicineId ? validateClinicId(input.medicineId, 'medicineId') : undefined;
  const medicineName = assertStringRange(input.medicineName, 'medicineName', 1, 140);
  const composition = cleanOptionalString(input.composition, 'composition', 1, 200);
  const strength = cleanOptionalString(input.strength, 'strength', 1, 60);
  const unit = assertOneOf(input.unit, CLINIC_UNITS, 'unit');
  const department = assertStringRange(input.department, 'department', 2, 80);
  const requestedQty = assertNumberRange(input.requestedQty, 'requestedQty', 1, 1000000);
  const urgency = assertOneOf(input.urgency, REQ_URGENCIES, 'urgency');
  const requiredByDate =
    input.requiredByDate && input.requiredByDate.trim().length > 0
      ? assertCalendarDate(input.requiredByDate, 'requiredByDate')
      : undefined;
  const status = input.status ?? 'draft';
  if (status !== 'draft' && status !== 'submitted') {
    throw new ClinicStoreError(
      'CLINIC_VALIDATION_ERROR',
      'New requirements must start as "draft" or "submitted".'
    );
  }
  const requestedByName = assertStringRange(
    input.requestedByName || user.displayName || user.email || 'Clinic User',
    'requestedByName',
    1,
    100
  );
  const notes = input.notes !== undefined ? assertStringRange(input.notes, 'notes', 0, 300) : undefined;

  const reqRef = doc(collection(db, `clinics/${validClinicId}/requirements`));
  const path = `clinics/${validClinicId}/requirements/${reqRef.id}`;

  const docData: DocumentData = {
    clinicId: validClinicId,
    ownerId: validClinicId,
    ...(medicineId ? { medicineId } : {}),
    medicineName,
    ...(composition ? { composition } : {}),
    ...(strength ? { strength } : {}),
    unit,
    department,
    requestedQty,
    urgency,
    ...(requiredByDate ? { requiredByDate } : {}),
    status,
    requestedByUid: user.uid,
    requestedByName,
    ...(notes !== undefined ? { notes } : {}),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await runTransaction(db, async (tx) => {
      tx.set(reqRef, docData);
    });
  } catch (err) {
    if (err instanceof ClinicStoreError) throw err;
    handleFirestoreError(err, OperationType.CREATE, path);
  }

  const nowIso = new Date().toISOString();
  return {
    id: reqRef.id,
    clinicId: validClinicId,
    ownerId: validClinicId,
    ...(medicineId ? { medicineId } : {}),
    medicineName,
    ...(composition ? { composition } : {}),
    ...(strength ? { strength } : {}),
    unit,
    department,
    requestedQty,
    urgency,
    ...(requiredByDate ? { requiredByDate } : {}),
    status,
    requestedByUid: user.uid,
    requestedByName,
    ...(notes !== undefined ? { notes } : {}),
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export async function updateClinicRequirement(
  clinicId: string,
  requirementId: string,
  patch: UpdateClinicRequirementInput
): Promise<ClinicRequirement> {
  requireVerifiedUser();
  const validClinicId = validateClinicId(clinicId, 'clinicId');
  const validReqId = validateClinicId(requirementId, 'requirementId');
  const path = `clinics/${validClinicId}/requirements/${validReqId}`;
  const reqRef = doc(db, path);

  const fsPatch: Record<string, FieldValue | unknown> = { updatedAt: serverTimestamp() };
  const localPatch: Record<string, unknown> = { updatedAt: new Date().toISOString() };

  if (patch.medicineName !== undefined) {
    const v = assertStringRange(patch.medicineName, 'medicineName', 1, 140);
    fsPatch.medicineName = v;
    localPatch.medicineName = v;
  }
  if (patch.composition !== undefined) {
    const v = cleanOptionalString(patch.composition, 'composition', 1, 200);
    fsPatch.composition = v ?? deleteField();
    localPatch.composition = v;
  }
  if (patch.strength !== undefined) {
    const v = cleanOptionalString(patch.strength, 'strength', 1, 60);
    fsPatch.strength = v ?? deleteField();
    localPatch.strength = v;
  }
  if (patch.unit !== undefined) {
    const v = assertOneOf(patch.unit, CLINIC_UNITS, 'unit');
    fsPatch.unit = v;
    localPatch.unit = v;
  }
  if (patch.department !== undefined) {
    const v = assertStringRange(patch.department, 'department', 2, 80);
    fsPatch.department = v;
    localPatch.department = v;
  }
  if (patch.requestedQty !== undefined) {
    const v = assertNumberRange(patch.requestedQty, 'requestedQty', 1, 1000000);
    fsPatch.requestedQty = v;
    localPatch.requestedQty = v;
  }
  if (patch.urgency !== undefined) {
    const v = assertOneOf(patch.urgency, REQ_URGENCIES, 'urgency');
    fsPatch.urgency = v;
    localPatch.urgency = v;
  }
  if (patch.requiredByDate !== undefined) {
    if (patch.requiredByDate === null || patch.requiredByDate.trim() === '') {
      fsPatch.requiredByDate = deleteField();
      localPatch.requiredByDate = undefined;
    } else {
      const v = assertCalendarDate(patch.requiredByDate, 'requiredByDate');
      fsPatch.requiredByDate = v;
      localPatch.requiredByDate = v;
    }
  }
  if (patch.status !== undefined) {
    if (!['draft', 'submitted', 'cancelled'].includes(patch.status)) {
      throw new ClinicStoreError('CLINIC_VALIDATION_ERROR', 'Invalid requirement status update.');
    }
    fsPatch.status = patch.status;
    localPatch.status = patch.status;
  }
  if (patch.notes !== undefined) {
    if (patch.notes === null) {
      fsPatch.notes = deleteField();
      localPatch.notes = undefined;
    } else {
      const v = assertStringRange(patch.notes, 'notes', 0, 300);
      fsPatch.notes = v;
      localPatch.notes = v;
    }
  }

  let updated!: ClinicRequirement;
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(reqRef);
      if (!snap.exists()) {
        throw new ClinicStoreError('CLINIC_NOT_FOUND', 'Requirement record does not exist.');
      }
      tx.update(reqRef, fsPatch);
      updated = {
        id: snap.id,
        ...(snap.data() as Omit<ClinicRequirement, 'id'>),
        ...(localPatch as Partial<ClinicRequirement>),
      };
    });
  } catch (err) {
    if (err instanceof ClinicStoreError) throw err;
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
  return updated;
}

export async function approveClinicRequirement(
  clinicId: string,
  requirementId: string,
  approvedQty: number,
  notes?: string
): Promise<ClinicRequirement> {
  const user = requireVerifiedUser();
  const validClinicId = validateClinicId(clinicId, 'clinicId');
  const validReqId = validateClinicId(requirementId, 'requirementId');
  const qty = assertNumberRange(approvedQty, 'approvedQty', 0, 1000000);
  const path = `clinics/${validClinicId}/requirements/${validReqId}`;
  const reqRef = doc(db, path);

  const fsPatch: Record<string, FieldValue | unknown> = {
    status: 'approved',
    approvedQty: qty,
    approvedByUid: user.uid,
    updatedAt: serverTimestamp(),
  };
  const localPatch: Partial<ClinicRequirement> = {
    status: 'approved',
    approvedQty: qty,
    approvedByUid: user.uid,
    updatedAt: new Date().toISOString(),
  };
  if (notes !== undefined) {
    const cleanNotes = assertStringRange(notes, 'notes', 0, 300);
    fsPatch.notes = cleanNotes;
    localPatch.notes = cleanNotes;
  }

  let updated!: ClinicRequirement;
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(reqRef);
      if (!snap.exists()) {
        throw new ClinicStoreError('CLINIC_NOT_FOUND', 'Requirement record does not exist.');
      }
      tx.update(reqRef, fsPatch);
      updated = {
        id: snap.id,
        ...(snap.data() as Omit<ClinicRequirement, 'id'>),
        ...localPatch,
      };
    });
  } catch (err) {
    if (err instanceof ClinicStoreError) throw err;
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
  return updated;
}

export async function progressClinicRequirement(
  clinicId: string,
  requirementId: string,
  input: {
    status: 'ordered' | 'fulfilled' | 'cancelled';
    fulfilledQty?: number;
    linkedOrderId?: string;
    notes?: string;
  }
): Promise<ClinicRequirement> {
  requireVerifiedUser();
  const validClinicId = validateClinicId(clinicId, 'clinicId');
  const validReqId = validateClinicId(requirementId, 'requirementId');
  const path = `clinics/${validClinicId}/requirements/${validReqId}`;
  const reqRef = doc(db, path);

  const fsPatch: Record<string, FieldValue | unknown> = {
    status: input.status,
    updatedAt: serverTimestamp(),
  };
  const localPatch: Partial<ClinicRequirement> = {
    status: input.status,
    updatedAt: new Date().toISOString(),
  };
  if (input.fulfilledQty !== undefined) {
    const v = assertNumberRange(input.fulfilledQty, 'fulfilledQty', 0, 1000000);
    fsPatch.fulfilledQty = v;
    localPatch.fulfilledQty = v;
  }
  if (input.linkedOrderId !== undefined && input.linkedOrderId.trim().length > 0) {
    const v = validateClinicId(input.linkedOrderId, 'linkedOrderId');
    fsPatch.linkedOrderId = v;
    localPatch.linkedOrderId = v;
  }
  if (input.notes !== undefined) {
    const v = assertStringRange(input.notes, 'notes', 0, 300);
    fsPatch.notes = v;
    localPatch.notes = v;
  }

  let updated!: ClinicRequirement;
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(reqRef);
      if (!snap.exists()) {
        throw new ClinicStoreError('CLINIC_NOT_FOUND', 'Requirement record does not exist.');
      }
      tx.update(reqRef, fsPatch);
      updated = {
        id: snap.id,
        ...(snap.data() as Omit<ClinicRequirement, 'id'>),
        ...localPatch,
      };
    });
  } catch (err) {
    if (err instanceof ClinicStoreError) throw err;
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
  return updated;
}

export async function deleteClinicRequirement(
  clinicId: string,
  requirementId: string
): Promise<void> {
  requireVerifiedUser();
  const validClinicId = validateClinicId(clinicId, 'clinicId');
  const validReqId = validateClinicId(requirementId, 'requirementId');
  const path = `clinics/${validClinicId}/requirements/${validReqId}`;
  try {
    await runTransaction(db, async (tx) => {
      const ref = doc(db, path);
      const snap = await tx.get(ref);
      if (!snap.exists()) {
        throw new ClinicStoreError('CLINIC_NOT_FOUND', 'Requirement record does not exist.');
      }
      tx.delete(ref);
    });
  } catch (err) {
    if (err instanceof ClinicStoreError) throw err;
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ---------------------------------------------------------------------------
// Supplier Order Lifecycle & Pre-Receipt Line Item Edits
// ---------------------------------------------------------------------------

export async function updateClinicSupplierOrderPreReceipt(
  clinicId: string,
  orderId: string,
  patch: {
    status?: Extract<ClinicSupplierOrderStatus, 'draft' | 'ordered' | 'cancelled'>;
    expectedDeliveryDate?: string | null;
    invoiceNumber?: string | null;
    notes?: string | null;
  }
): Promise<ClinicSupplierOrder> {
  requireVerifiedUser();
  const validClinicId = validateClinicId(clinicId, 'clinicId');
  const validOrderId = validateClinicId(orderId, 'orderId');
  const path = `clinics/${validClinicId}/supplierOrders/${validOrderId}`;
  const orderRef = doc(db, path);

  const fsPatch: Record<string, FieldValue | unknown> = { updatedAt: serverTimestamp() };
  const localPatch: Partial<ClinicSupplierOrder> = { updatedAt: new Date().toISOString() };

  if (patch.status !== undefined) {
    if (!['draft', 'ordered', 'cancelled'].includes(patch.status)) {
      throw new ClinicStoreError('CLINIC_VALIDATION_ERROR', 'Invalid order status transition.');
    }
    fsPatch.status = patch.status;
    localPatch.status = patch.status;
  }
  if (patch.expectedDeliveryDate !== undefined) {
    if (patch.expectedDeliveryDate === null || patch.expectedDeliveryDate.trim() === '') {
      fsPatch.expectedDeliveryDate = deleteField();
      localPatch.expectedDeliveryDate = undefined;
    } else {
      const v = assertCalendarDate(patch.expectedDeliveryDate, 'expectedDeliveryDate');
      fsPatch.expectedDeliveryDate = v;
      localPatch.expectedDeliveryDate = v;
    }
  }
  if (patch.invoiceNumber !== undefined) {
    const v = cleanOptionalString(patch.invoiceNumber, 'invoiceNumber', 1, 80);
    fsPatch.invoiceNumber = v ?? deleteField();
    localPatch.invoiceNumber = v;
  }
  if (patch.notes !== undefined) {
    if (patch.notes === null) {
      fsPatch.notes = deleteField();
      localPatch.notes = undefined;
    } else {
      const v = assertStringRange(patch.notes, 'notes', 0, 300);
      fsPatch.notes = v;
      localPatch.notes = v;
    }
  }

  let updated!: ClinicSupplierOrder;
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(orderRef);
      if (!snap.exists()) {
        throw new ClinicStoreError('CLINIC_NOT_FOUND', 'Supplier order does not exist.');
      }
      tx.update(orderRef, fsPatch);
      updated = {
        id: snap.id,
        ...(snap.data() as Omit<ClinicSupplierOrder, 'id'>),
        ...localPatch,
      };
    });
  } catch (err) {
    if (err instanceof ClinicStoreError) throw err;
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
  return updated;
}

export async function updateClinicSupplierOrderDispute(
  clinicId: string,
  orderId: string,
  input: {
    status: Extract<ClinicSupplierOrderStatus, 'disputed' | 'ordered' | 'partially_received' | 'cancelled'>;
    disputeStatus: ClinicDisputeStatus;
    disputeReason?: string;
    disputeNotes?: string;
    notes?: string;
  }
): Promise<ClinicSupplierOrder> {
  requireVerifiedUser();
  const validClinicId = validateClinicId(clinicId, 'clinicId');
  const validOrderId = validateClinicId(orderId, 'orderId');
  const disputeStatus = assertOneOf(input.disputeStatus, DISPUTE_STATUSES, 'disputeStatus');
  const path = `clinics/${validClinicId}/supplierOrders/${validOrderId}`;
  const orderRef = doc(db, path);

  const fsPatch: Record<string, FieldValue | unknown> = {
    status: input.status,
    disputeStatus,
    updatedAt: serverTimestamp(),
  };
  const localPatch: Partial<ClinicSupplierOrder> = {
    status: input.status,
    disputeStatus,
    updatedAt: new Date().toISOString(),
  };
  if (input.disputeReason !== undefined) {
    const v = assertStringRange(input.disputeReason, 'disputeReason', 0, 300);
    fsPatch.disputeReason = v;
    localPatch.disputeReason = v;
  }
  if (input.disputeNotes !== undefined) {
    const v = assertStringRange(input.disputeNotes, 'disputeNotes', 0, 300);
    fsPatch.disputeNotes = v;
    localPatch.disputeNotes = v;
  }
  if (input.notes !== undefined) {
    const v = assertStringRange(input.notes, 'notes', 0, 300);
    fsPatch.notes = v;
    localPatch.notes = v;
  }

  let updated!: ClinicSupplierOrder;
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(orderRef);
      if (!snap.exists()) {
        throw new ClinicStoreError('CLINIC_NOT_FOUND', 'Supplier order does not exist.');
      }
      tx.update(orderRef, fsPatch);
      updated = {
        id: snap.id,
        ...(snap.data() as Omit<ClinicSupplierOrder, 'id'>),
        ...localPatch,
      };
    });
  } catch (err) {
    if (err instanceof ClinicStoreError) throw err;
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
  return updated;
}

export async function updateClinicSupplierOrderLinePreReceipt(
  clinicId: string,
  orderId: string,
  lineItemId: string,
  patch: {
    medicineName?: string;
    strength?: string | null;
    unit?: ClinicUnit;
    orderedQty?: number;
    unitCost?: number | null;
  }
): Promise<{ order: ClinicSupplierOrder; lineItems: ClinicSupplierOrderLineItem[] }> {
  requireVerifiedUser();
  const validClinicId = validateClinicId(clinicId, 'clinicId');
  const validOrderId = validateClinicId(orderId, 'orderId');
  const validLineId = validateClinicId(lineItemId, 'lineItemId');
  const orderPath = `clinics/${validClinicId}/supplierOrders/${validOrderId}`;
  const orderRef = doc(db, orderPath);
  const existingLines = await getClinicSupplierOrderLineItems(validClinicId, validOrderId);
  const lineRefs = existingLines.map((l) => doc(db, `${orderPath}/lineItems`, l.id));

  let updatedOrder!: ClinicSupplierOrder;
  let updatedLines: ClinicSupplierOrderLineItem[] = [];

  try {
    await runTransaction(db, async (tx) => {
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists()) {
        throw new ClinicStoreError('CLINIC_NOT_FOUND', 'Supplier order does not exist.');
      }
      const orderData = orderSnap.data() as Omit<ClinicSupplierOrder, 'id'>;
      const lineSnaps = await Promise.all(lineRefs.map((ref) => tx.get(ref)));
      const nowIso = new Date().toISOString();

      let targetFound = false;
      const nextLines: ClinicSupplierOrderLineItem[] = [];
      for (const snap of lineSnaps) {
        if (!snap.exists()) continue;
        const data = { id: snap.id, ...(snap.data() as Omit<ClinicSupplierOrderLineItem, 'id'>) };
        if (snap.id === validLineId) {
          targetFound = true;
          if (data.receivedQty > 0) {
            throw new ClinicStoreError(
              'CLINIC_FORBIDDEN',
              'Cannot edit a line item after stock has already been received.'
            );
          }
          const lineFsPatch: Record<string, FieldValue | unknown> = {
            updatedAt: serverTimestamp(),
          };
          const lineLocal: ClinicSupplierOrderLineItem = { ...data, updatedAt: nowIso };
          if (patch.medicineName !== undefined) {
            const v = assertStringRange(patch.medicineName, 'medicineName', 1, 140);
            lineFsPatch.medicineName = v;
            lineLocal.medicineName = v;
          }
          if (patch.strength !== undefined) {
            const v = cleanOptionalString(patch.strength, 'strength', 1, 60);
            lineFsPatch.strength = v ?? deleteField();
            lineLocal.strength = v;
          }
          if (patch.unit !== undefined) {
            const v = assertOneOf(patch.unit, CLINIC_UNITS, 'unit');
            lineFsPatch.unit = v;
            lineLocal.unit = v;
          }
          if (patch.orderedQty !== undefined) {
            const v = assertNumberRange(patch.orderedQty, 'orderedQty', 1, 1000000);
            lineFsPatch.orderedQty = v;
            lineLocal.orderedQty = v;
          }
          if (patch.unitCost !== undefined) {
            if (patch.unitCost === null) {
              lineFsPatch.unitCost = deleteField();
              delete lineLocal.unitCost;
            } else {
              const v = assertNumberRange(patch.unitCost, 'unitCost', 0, 1000000);
              lineFsPatch.unitCost = v;
              lineLocal.unitCost = v;
            }
          }
          tx.update(snap.ref, lineFsPatch);
          nextLines.push(lineLocal);
        } else {
          nextLines.push(data);
        }
      }

      if (!targetFound) {
        throw new ClinicStoreError('CLINIC_NOT_FOUND', 'Order line item does not exist.');
      }

      const aggregates = computeClinicOrderAggregates(nextLines);
      const orderFsPatch: Record<string, FieldValue | unknown> = {
        totalOrderedQty: aggregates.totalOrderedQty,
        totalAmount:
          aggregates.totalAmount !== undefined ? aggregates.totalAmount : deleteField(),
        updatedAt: serverTimestamp(),
      };
      tx.update(orderRef, orderFsPatch);

      updatedOrder = {
        id: orderSnap.id,
        ...orderData,
        totalOrderedQty: aggregates.totalOrderedQty,
        ...(aggregates.totalAmount !== undefined
          ? { totalAmount: aggregates.totalAmount }
          : { totalAmount: undefined }),
        updatedAt: nowIso,
      };
      updatedLines = nextLines;
    });
  } catch (err) {
    if (err instanceof ClinicStoreError) throw err;
    handleFirestoreError(err, OperationType.UPDATE, orderPath);
  }

  return { order: updatedOrder, lineItems: updatedLines };
}

export async function deleteDraftClinicSupplierOrder(
  clinicId: string,
  orderId: string
): Promise<void> {
  requireVerifiedUser();
  const validClinicId = validateClinicId(clinicId, 'clinicId');
  const validOrderId = validateClinicId(orderId, 'orderId');
  const orderPath = `clinics/${validClinicId}/supplierOrders/${validOrderId}`;
  const orderRef = doc(db, orderPath);
  const lines = await getClinicSupplierOrderLineItems(validClinicId, validOrderId);
  const lineRefs = lines.map((l) => doc(db, `${orderPath}/lineItems`, l.id));

  try {
    await runTransaction(db, async (tx) => {
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists()) {
        throw new ClinicStoreError('CLINIC_NOT_FOUND', 'Supplier order does not exist.');
      }
      const orderData = orderSnap.data() as Omit<ClinicSupplierOrder, 'id'>;
      if (orderData.status !== 'draft') {
        throw new ClinicStoreError('CLINIC_FORBIDDEN', 'Only draft orders can be deleted.');
      }
      for (const ref of lineRefs) {
        tx.delete(ref);
      }
      tx.delete(orderRef);
    });
  } catch (err) {
    if (err instanceof ClinicStoreError) throw err;
    handleFirestoreError(err, OperationType.DELETE, orderPath);
  }
}


