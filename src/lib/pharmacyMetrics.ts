import type {
  InvoiceRecord,
  MedicineBatch,
  MedicineItem,
  PoolRequest,
  ProcurementPoolItem,
  SupplierOrder,
} from '../types/fairmeds';

export type MedicineStockBucket = 'out' | 'low' | 'healthy';

export type BatchExpiryBucket =
  | 'inactive'
  | 'expired'
  | 'expiring_30'
  | 'expiring_90'
  | 'safe';

export interface BatchExpiryClassification {
  bucket: BatchExpiryBucket;
  daysLeft: number;
  isActive: boolean;
  /** True when active and already expired or expiring within 90 days (matches 90d KPI & filter). */
  isAtRisk: boolean;
  /** True when active and expiring in 1..90 days (excludes already-expired batches). */
  isUpcomingExpiry: boolean;
}

const MS_PER_DAY = 1000 * 60 * 60 * 24;

export function getBatchDaysUntil(dateStr: string, nowMs: number = Date.now()): number {
  const target = new Date(dateStr).getTime();
  if (Number.isNaN(target)) return 999;
  return Math.ceil((target - nowMs) / MS_PER_DAY);
}

export function isBatchActiveForExpiry(batch: MedicineBatch): boolean {
  return batch.quantity > 0 && batch.status !== 'rescued' && batch.status !== 'returned';
}

/**
 * Strict allow-list of batch statuses eligible to count as sellable inventory.
 * Excludes expired, returned, rescued, and any future non-sellable statuses
 * (e.g. quarantined or written-off) without changing the existing Firestore schema.
 */
const SELLABLE_BATCH_STATUSES = new Set<string>(['active', 'near_expiry']);

export function isBatchSellable(
  batch: Pick<MedicineBatch, 'quantity' | 'status' | 'expiryDate'>,
  nowMs: number = Date.now()
): boolean {
  if (batch.quantity <= 0) return false;
  if (!SELLABLE_BATCH_STATUSES.has(batch.status)) return false;
  // Matches classifyBatchExpiry(): daysLeft <= 0 is expired and must not count as sellable.
  return getBatchDaysUntil(batch.expiryDate, nowMs) > 0;
}

export function calculateSellableStockQty(
  batches: readonly Pick<MedicineBatch, 'medicineId' | 'quantity' | 'status' | 'expiryDate'>[],
  medicineId?: string,
  nowMs: number = Date.now()
): number {
  return batches.reduce((sum, batch) => {
    if (medicineId !== undefined && batch.medicineId !== medicineId) return sum;
    return isBatchSellable(batch, nowMs) ? sum + batch.quantity : sum;
  }, 0);
}

export function classifyMedicineStock(medicine: MedicineItem): MedicineStockBucket {
  if (medicine.totalQty <= 0) return 'out';
  if (medicine.totalQty <= medicine.reorderThreshold) return 'low';
  return 'healthy';
}

export function classifyBatchExpiry(
  batch: MedicineBatch,
  nowMs: number = Date.now()
): BatchExpiryClassification {
  const daysLeft = getBatchDaysUntil(batch.expiryDate, nowMs);
  const isActive = isBatchActiveForExpiry(batch);

  if (!isActive) {
    return {
      bucket: 'inactive',
      daysLeft,
      isActive: false,
      isAtRisk: false,
      isUpcomingExpiry: false,
    };
  }

  if (daysLeft <= 0) {
    return {
      bucket: 'expired',
      daysLeft,
      isActive: true,
      isAtRisk: true,
      isUpcomingExpiry: false,
    };
  }

  if (daysLeft <= 30) {
    return {
      bucket: 'expiring_30',
      daysLeft,
      isActive: true,
      isAtRisk: true,
      isUpcomingExpiry: true,
    };
  }

  if (daysLeft <= 90) {
    return {
      bucket: 'expiring_90',
      daysLeft,
      isActive: true,
      isAtRisk: true,
      isUpcomingExpiry: true,
    };
  }

  return {
    bucket: 'safe',
    daysLeft,
    isActive: true,
    isAtRisk: false,
    isUpcomingExpiry: false,
  };
}

export function getMedicineEarliestActiveBatch(
  batches: MedicineBatch[],
  nowMs: number = Date.now()
): { batch: MedicineBatch | null; classification: BatchExpiryClassification | null } {
  const active = batches
    .filter((b) => isBatchActiveForExpiry(b))
    .sort((a, b) => getBatchDaysUntil(a.expiryDate, nowMs) - getBatchDaysUntil(b.expiryDate, nowMs));

  if (active.length === 0) return { batch: null, classification: null };
  return { batch: active[0], classification: classifyBatchExpiry(active[0], nowMs) };
}

export interface PharmacyInventorySummary {
  inStockCount: number;
  outOfStockMeds: MedicineItem[];
  lowStockMeds: MedicineItem[];
  healthyMeds: MedicineItem[];
  activeBatchesCount: number;
  expiredBatches: MedicineBatch[];
  expiring30Batches: MedicineBatch[];
  expiring31To90Batches: MedicineBatch[];
  upcomingExpiringBatches: MedicineBatch[];
  atRiskBatches: MedicineBatch[];
  valueAtRisk: number;
}

export function summarizePharmacyInventory(
  medicines: MedicineItem[],
  batches: MedicineBatch[],
  nowMs: number = Date.now()
): PharmacyInventorySummary {
  const outOfStockMeds: MedicineItem[] = [];
  const lowStockMeds: MedicineItem[] = [];
  const healthyMeds: MedicineItem[] = [];

  for (const med of medicines) {
    const bucket = classifyMedicineStock(med);
    if (bucket === 'out') outOfStockMeds.push(med);
    else if (bucket === 'low') lowStockMeds.push(med);
    else healthyMeds.push(med);
  }

  const expiredBatches: MedicineBatch[] = [];
  const expiring30Batches: MedicineBatch[] = [];
  const expiring31To90Batches: MedicineBatch[] = [];
  let activeBatchesCount = 0;

  for (const batch of batches) {
    const cls = classifyBatchExpiry(batch, nowMs);
    if (!cls.isActive) continue;
    activeBatchesCount += 1;
    if (cls.bucket === 'expired') expiredBatches.push(batch);
    else if (cls.bucket === 'expiring_30') expiring30Batches.push(batch);
    else if (cls.bucket === 'expiring_90') expiring31To90Batches.push(batch);
  }

  const byExpiryAsc = (a: MedicineBatch, b: MedicineBatch) =>
    getBatchDaysUntil(a.expiryDate, nowMs) - getBatchDaysUntil(b.expiryDate, nowMs);

  expiredBatches.sort(byExpiryAsc);
  expiring30Batches.sort(byExpiryAsc);
  expiring31To90Batches.sort(byExpiryAsc);

  const upcomingExpiringBatches = [...expiring30Batches, ...expiring31To90Batches].sort(byExpiryAsc);
  const atRiskBatches = [...expiredBatches, ...upcomingExpiringBatches].sort(byExpiryAsc);
  const valueAtRisk = atRiskBatches.reduce((acc, b) => acc + b.purchasePrice * b.quantity, 0);

  return {
    inStockCount: healthyMeds.length + lowStockMeds.length,
    outOfStockMeds,
    lowStockMeds,
    healthyMeds,
    activeBatchesCount,
    expiredBatches,
    expiring30Batches,
    expiring31To90Batches,
    upcomingExpiringBatches,
    atRiskBatches,
    valueAtRisk,
  };
}

export interface ProcurementSummary {
  activeOrders: SupplierOrder[];
  deliveredOrders: SupplierOrder[];
  disputedOrders: SupplierOrder[];
  pendingInvoices: InvoiceRecord[];
  openPools: ProcurementPoolItem[];
  readyQuotePools: ProcurementPoolItem[];
  activePoolRequests: PoolRequest[];
  totalOrderValue: number;
}

export function summarizeProcurement(
  supplierOrders: SupplierOrder[],
  invoices: InvoiceRecord[],
  pools: ProcurementPoolItem[],
  poolRequests: PoolRequest[]
): ProcurementSummary {
  const activeOrders = supplierOrders.filter((o) => o.status === 'ordered');
  const deliveredOrders = supplierOrders.filter((o) => o.status === 'delivered');
  const disputedOrders = supplierOrders.filter((o) => o.status === 'disputed');
  const pendingInvoices = invoices.filter((i) => i.status === 'pending_verification');
  const readyQuotePools = pools.filter(
    (p) => p.participatingCount >= p.thresholdCount && p.status === 'quotes_ready'
  );
  const openPools = pools.filter((p) => p.status !== 'dispatched');
  const activePoolRequests = poolRequests.filter(
    (r) => r.status !== 'delivered' && r.status !== 'declined'
  );
  const totalOrderValue = supplierOrders.reduce((acc, o) => acc + o.totalAmount, 0);

  return {
    activeOrders,
    deliveredOrders,
    disputedOrders,
    pendingInvoices,
    openPools,
    readyQuotePools,
    activePoolRequests,
    totalOrderValue,
  };
}
