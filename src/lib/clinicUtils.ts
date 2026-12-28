import type {
  ClinicBatch,
  ClinicBatchStatus,
  ClinicFormularyStatus,
  ClinicMedicine,
  ClinicMedicineCategory,
  ClinicMemberRole,
  ClinicPermission,
  ClinicRequirement,
  ClinicRequirementStatus,
  ClinicRequirementUrgency,
  ClinicStockActionType,
  ClinicStorageCondition,
  ClinicSupplierOrder,
  ClinicSupplierOrderStatus,
  ClinicSupplierReference,
  ClinicType,
  ClinicUnit,
} from '../types/clinic';
import type { Language } from '../types/fairmeds';

// ---------------------------------------------------------------------------
// Date & formatting helpers
// ---------------------------------------------------------------------------

/** Returns today's local date as YYYY-MM-DD. */
export function todayIsoDate(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Returns local timestamp string in YYYY-MM-DD HH:mm format (required by ClinicMedicine.lastVerifiedAt). */
export function formatIsoNowMinute(now: Date = new Date()): string {
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `${todayIsoDate(now)} ${hh}:${mm}`;
}

/** Integer calendar day difference from today to a YYYY-MM-DD date string. */
export function daysUntilDate(isoDate: string, now: Date = new Date()): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((isoDate || '').trim());
  if (!match) return 0;
  const target = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export function formatShortTimestamp(value: unknown, lang: Language = 'en'): string {
  if (!value) return lang === 'hi' ? '—' : '—';
  let date: Date | null = null;
  if (typeof value === 'string') {
    const parsed = Date.parse(value.replace(' ', 'T'));
    if (!Number.isNaN(parsed)) date = new Date(parsed);
    else return value;
  } else if (value instanceof Date) {
    date = value;
  } else if (typeof value === 'object') {
    const maybeTs = value as { toDate?: () => Date; toMillis?: () => number };
    if (typeof maybeTs.toDate === 'function') date = maybeTs.toDate();
    else if (typeof maybeTs.toMillis === 'function') date = new Date(maybeTs.toMillis());
  }
  if (!date || Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatInr(amount: number | undefined | null): string {
  if (typeof amount !== 'number' || !Number.isFinite(amount)) return '—';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: amount % 1 === 0 ? 0 : 2,
  }).format(amount);
}

// ---------------------------------------------------------------------------
// Expiry & stock classification helpers
// ---------------------------------------------------------------------------

export type BatchExpiryBucket =
  | 'expired'
  | 'expiring_soon'
  | 'safe'
  | 'quarantined'
  | 'depleted'
  | 'returned';

export function classifyBatchExpiry(
  batch: Pick<ClinicBatch, 'expiryDate' | 'quantity' | 'status'>,
  expiryAlertDays: number = 90,
  now: Date = new Date()
): BatchExpiryBucket {
  if (batch.status === 'returned') return 'returned';
  if (batch.status === 'depleted' || batch.quantity <= 0) return 'depleted';
  if (batch.status === 'quarantined') return 'quarantined';
  if (batch.status === 'expired') return 'expired';
  const days = daysUntilDate(batch.expiryDate, now);
  if (days < 0) return 'expired';
  if (days <= expiryAlertDays) return 'expiring_soon';
  return 'safe';
}

/**
 * Strict allow-list of Clinic batch statuses eligible to count as available dispensary stock.
 * Excludes expired, quarantined, depleted, returned, and any future non-available statuses
 * without altering the existing Firestore schema.
 */
const CLINIC_AVAILABLE_BATCH_STATUSES = new Set<string>(['active', 'near_expiry']);

export function isClinicBatchAvailable(
  batch: Pick<ClinicBatch, 'expiryDate' | 'quantity' | 'status'>,
  now: Date = new Date()
): boolean {
  if (batch.quantity <= 0) return false;
  if (!CLINIC_AVAILABLE_BATCH_STATUSES.has(batch.status)) return false;
  // Mirrors classifyBatchExpiry(): days < 0 is expired and must not count as available stock.
  return daysUntilDate(batch.expiryDate, now) >= 0;
}

export function calculateClinicAvailableQty(
  batches: readonly Pick<ClinicBatch, 'medicineId' | 'expiryDate' | 'quantity' | 'status'>[],
  medicineId?: string,
  now: Date = new Date()
): number {
  return batches.reduce((sum, batch) => {
    if (medicineId !== undefined && batch.medicineId !== medicineId) return sum;
    return isClinicBatchAvailable(batch, now) ? sum + batch.quantity : sum;
  }, 0);
}

export function isMedicineOutOfStock(med: Pick<ClinicMedicine, 'currentQty'>): boolean {
  return med.currentQty <= 0;
}

export function isMedicineLowStock(
  med: Pick<ClinicMedicine, 'currentQty' | 'minParLevel'>,
  fallbackThreshold: number = 10
): boolean {
  const threshold = med.minParLevel > 0 ? med.minParLevel : fallbackThreshold;
  return med.currentQty > 0 && med.currentQty <= threshold;
}

export function estimateBatchValue(batch: Pick<ClinicBatch, 'quantity' | 'unitCost' | 'mrp'>): number {
  const price =
    typeof batch.unitCost === 'number' && Number.isFinite(batch.unitCost)
      ? batch.unitCost
      : typeof batch.mrp === 'number' && Number.isFinite(batch.mrp)
      ? batch.mrp
      : 0;
  return Math.max(0, batch.quantity) * Math.max(0, price);
}

// ---------------------------------------------------------------------------
// CSV Export Helpers
// ---------------------------------------------------------------------------

export function csvEscape(value: unknown): string {
  const str = value === undefined || value === null ? '' : String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function downloadCsv(
  filename: string,
  headers: ReadonlyArray<string>,
  rows: ReadonlyArray<ReadonlyArray<unknown>>
): void {
  const lines = [
    headers.map(csvEscape).join(','),
    ...rows.map((row) => row.map(csvEscape).join(',')),
  ];
  const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---------------------------------------------------------------------------
// Bilingual Labels
// ---------------------------------------------------------------------------

export const CLINIC_TYPE_LABELS: Record<ClinicType, { en: string; hi: string }> = {
  general: { en: 'General Clinic', hi: 'सामान्य क्लिनिक' },
  specialty: { en: 'Specialty Clinic', hi: 'विशेषज्ञ क्लिनिक' },
  polyclinic: { en: 'Polyclinic', hi: 'पॉलीक्लिनिक' },
  nursing_home: { en: 'Nursing Home', hi: 'नर्सिंग होम' },
  community_health: { en: 'Community Health Centre', hi: 'सामुदायिक स्वास्थ्य केंद्र' },
};

export const CLINIC_UNIT_LABELS: Record<ClinicUnit, { en: string; hi: string }> = {
  strip: { en: 'Strip', hi: 'पत्ता' },
  bottle: { en: 'Bottle', hi: 'बोतल' },
  vial: { en: 'Vial', hi: 'वायल' },
  ampoule: { en: 'Ampoule', hi: 'एम्प्यूल' },
  sachet: { en: 'Sachet', hi: 'सैशे' },
  box: { en: 'Box', hi: 'डिब्बा' },
  pack: { en: 'Pack', hi: 'पैक' },
  unit: { en: 'Unit', hi: 'यूनिट' },
};

export const CLINIC_CATEGORY_LABELS: Record<ClinicMedicineCategory, { en: string; hi: string }> = {
  essential: { en: 'Essential', hi: 'आवश्यक' },
  opd: { en: 'OPD', hi: 'ओपीडी' },
  emergency: { en: 'Emergency', hi: 'आपातकालीन' },
  injectable: { en: 'Injectable', hi: 'इंजेक्शन' },
  consumable: { en: 'Consumable', hi: 'उपभोग्य' },
  vaccine: { en: 'Vaccine', hi: 'टीका' },
  other: { en: 'Other', hi: 'अन्य' },
};

export const CLINIC_FORMULARY_LABELS: Record<ClinicFormularyStatus, { en: string; hi: string }> = {
  preferred: { en: 'Preferred', hi: 'प्राथमिक' },
  restricted: { en: 'Restricted', hi: 'प्रतिबंधित' },
  non_formulary: { en: 'Non-formulary', hi: 'गैर-फॉर्मुलरी' },
  discontinued: { en: 'Discontinued', hi: 'बंद' },
};

export const CLINIC_STORAGE_LABELS: Record<ClinicStorageCondition, { en: string; hi: string }> = {
  room_temp: { en: 'Room temperature', hi: 'सामान्य तापमान' },
  cool_dry: { en: 'Cool & dry', hi: 'ठंडा व सूखा' },
  refrigerated: { en: 'Refrigerated (2–8°C)', hi: 'फ्रिज (2–8°C)' },
  controlled: { en: 'Controlled', hi: 'नियंत्रित' },
};

export const CLINIC_BATCH_STATUS_LABELS: Record<ClinicBatchStatus, { en: string; hi: string }> = {
  active: { en: 'Active', hi: 'सक्रिय' },
  near_expiry: { en: 'Expiring soon', hi: 'जल्द समाप्त' },
  quarantined: { en: 'Quarantined', hi: 'पृथक' },
  expired: { en: 'Expired', hi: 'समाप्त' },
  depleted: { en: 'Depleted', hi: 'खाली' },
  returned: { en: 'Returned', hi: 'लौटाया गया' },
};

export const CLINIC_STOCK_ACTION_LABELS: Record<ClinicStockActionType, { en: string; hi: string }> = {
  receive: { en: 'Stock In', hi: 'स्टॉक प्राप्त' },
  dispense: { en: 'Dispense', hi: 'वितरण' },
  transfer_in: { en: 'Transfer In', hi: 'स्थानांतरण (आगत)' },
  transfer_out: { en: 'Transfer Out', hi: 'स्थानांतरण (निर्गत)' },
  return: { en: 'Return', hi: 'वापसी' },
  damage: { en: 'Damage', hi: 'क्षति' },
  expiry_writeoff: { en: 'Expiry write-off', hi: 'एक्सपायरी राइट-ऑफ' },
  correction: { en: 'Correction', hi: 'संशोधन' },
};

export const CLINIC_ROLE_LABELS: Record<ClinicMemberRole, { en: string; hi: string }> = {
  owner: { en: 'Owner', hi: 'स्वामी' },
  pharmacist: { en: 'Pharmacist', hi: 'फार्मासिस्ट' },
  doctor: { en: 'Doctor', hi: 'चिकित्सक' },
  nurse: { en: 'Nurse', hi: 'नर्स' },
  staff: { en: 'Staff', hi: 'स्टाफ' },
};

export const CLINIC_PERMISSION_LABELS: Record<ClinicPermission, { en: string; hi: string }> = {
  manage_clinic: { en: 'Manage clinic profile', hi: 'क्लिनिक प्रोफ़ाइल प्रबंधित करें' },
  manage_members: { en: 'Manage team access', hi: 'टीम एक्सेस प्रबंधित करें' },
  view_inventory: { en: 'View inventory', hi: 'इन्वेंटरी देखें' },
  manage_inventory: { en: 'Manage inventory & batches', hi: 'इन्वेंटरी व बैच प्रबंधित करें' },
  dispense_stock: { en: 'Dispense stock', hi: 'स्टॉक वितरित करें' },
  manage_requirements: { en: 'Create & edit requirements', hi: 'माँग बनाएँ व संपादित करें' },
  approve_requirements: { en: 'Approve requirements', hi: 'माँग स्वीकृत करें' },
  manage_orders: { en: 'Manage supplier orders', hi: 'आपूर्तिकर्ता ऑर्डर प्रबंधित करें' },
  view_logs: { en: 'View stock logs', hi: 'स्टॉक लॉग देखें' },
  export_reports: { en: 'Export reports', hi: 'रिपोर्ट निर्यात करें' },
};

export const CLINIC_REQ_STATUS_LABELS: Record<ClinicRequirementStatus, { en: string; hi: string }> = {
  draft: { en: 'Draft', hi: 'ड्राफ्ट' },
  submitted: { en: 'Submitted', hi: 'प्रस्तुत' },
  approved: { en: 'Approved', hi: 'स्वीकृत' },
  ordered: { en: 'Ordered', hi: 'ऑर्डर किया गया' },
  fulfilled: { en: 'Fulfilled', hi: 'पूर्ण' },
  cancelled: { en: 'Cancelled', hi: 'रद्द' },
};

export const CLINIC_REQ_URGENCY_LABELS: Record<ClinicRequirementUrgency, { en: string; hi: string }> = {
  routine: { en: 'Routine', hi: 'सामान्य' },
  priority: { en: 'Priority', hi: 'प्राथमिक' },
  urgent: { en: 'Urgent', hi: 'तत्काल' },
};

export const CLINIC_ORDER_STATUS_LABELS: Record<ClinicSupplierOrderStatus, { en: string; hi: string }> = {
  draft: { en: 'Draft', hi: 'ड्राफ्ट' },
  ordered: { en: 'Ordered', hi: 'ऑर्डर किया गया' },
  partially_received: { en: 'Partially received', hi: 'आंशिक प्राप्त' },
  delivered: { en: 'Delivered', hi: 'प्राप्त' },
  disputed: { en: 'Disputed', hi: 'विवादित' },
  cancelled: { en: 'Cancelled', hi: 'रद्द' },
};

// ---------------------------------------------------------------------------
// Mitra Snapshot Builder (Real Data Only — Zero Fabricated Numbers)
// ---------------------------------------------------------------------------

export function buildClinicMitraSnapshot(params: {
  clinicName: string;
  medicines: ClinicMedicine[];
  batches: ClinicBatch[];
  requirements: ClinicRequirement[];
  supplierOrders: ClinicSupplierOrder[];
  suppliers: readonly ClinicSupplierReference[];
  expiryAlertDays: number;
  lowStockDefault: number;
}) {
  const {
    clinicName,
    medicines,
    batches,
    requirements,
    supplierOrders,
    suppliers,
    expiryAlertDays,
    lowStockDefault,
  } = params;

  const medSnapshots = medicines.slice(0, 60).map((m) => ({
    id: m.id,
    brandName: m.brandName,
    composition: m.composition,
    strength: m.strength,
    totalQty: m.currentQty,
    reorderThreshold: m.minParLevel > 0 ? m.minParLevel : lowStockDefault,
    category: m.category,
    formularyStatus: m.formularyStatus,
    unit: m.unit,
  }));

  const batchSnapshots = batches
    .filter((b) => b.quantity > 0)
    .slice(0, 60)
    .map((b) => ({
      id: b.id,
      brandName: b.brandName,
      batchNumber: b.batchNumber,
      expiryDate: b.expiryDate,
      quantity: b.quantity,
      status: classifyBatchExpiry(b, expiryAlertDays),
      daysLeft: daysUntilDate(b.expiryDate),
    }));

  const reqSnapshots = requirements.slice(0, 30).map((r) => ({
    id: r.id,
    medicineName: r.medicineName,
    department: r.department,
    requestedQty: r.requestedQty,
    approvedQty: r.approvedQty,
    fulfilledQty: r.fulfilledQty,
    urgency: r.urgency,
    status: r.status,
  }));

  const rankedSuppliers = suppliers.slice(0, 20).map((s) => ({
    id: s.id,
    name: s.name,
    city: s.city,
    drugLicenceStatus: s.drugLicenceStatus,
    gstStatus: s.gstStatus,
    onTimeRate: s.onTimeRate,
    accuracyRate: s.accuracyRate,
  }));

  const expiredCount = batches.filter((b) => classifyBatchExpiry(b, expiryAlertDays) === 'expired').length;
  const expiringCount = batches.filter((b) => classifyBatchExpiry(b, expiryAlertDays) === 'expiring_soon').length;
  const lowStockCount = medicines.filter((m) => isMedicineLowStock(m, lowStockDefault)).length;
  const outOfStockCount = medicines.filter((m) => isMedicineOutOfStock(m)).length;
  const openOrdersCount = supplierOrders.filter((o) =>
    ['ordered', 'partially_received', 'disputed'].includes(o.status)
  ).length;

  return {
    clinicName,
    medicines: medSnapshots,
    batches: batchSnapshots,
    requirements: reqSnapshots,
    rankedSuppliers,
    invoices: [],
    reportsSummary: {
      totalMedicines: medicines.length,
      totalUnits: medicines.reduce((sum, m) => sum + Math.max(0, m.currentQty), 0),
      lowStockCount,
      outOfStockCount,
      expiredBatchCount: expiredCount,
      expiringSoonBatchCount: expiringCount,
      expiryAlertWindowDays: expiryAlertDays,
      openRequirementsCount: requirements.filter((r) =>
        ['draft', 'submitted', 'approved', 'ordered'].includes(r.status)
      ).length,
      openSupplierOrdersCount: openOrdersCount,
      verifiedSuppliersAvailable: suppliers.length,
    },
  };
}
