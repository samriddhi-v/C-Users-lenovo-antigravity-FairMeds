import { CENTRAL_MEDICINE_CATALOGUE, lookupCatalogueByBarcode } from './catalogue.js';
import {
  DEMO_PHARMACIES,
  DEMO_PHARMACY_STAFF,
  DEMO_SUPPLIERS,
  getDemoPharmacyById,
} from './demoEcosystem.js';
import { calculateSellableStockQty } from './pharmacyMetrics.js';
import type {
  CatalogueMedicine,
  DeliveryFeedbackRecord,
  InvoiceRecord,
  Language,
  MedicineBatch,
  MedicineItem,
  PharmacyProfile,
  PoolRequest,
  ProcurementPoolItem,
  PublicAvailabilityItem,
  RescueCase,
  StockLogEntry,
  SupplierOrder,
  SupplierProfile,
} from '../types/fairmeds';

export interface WorkspaceState {
  pharmacy: PharmacyProfile;
  medicines: MedicineItem[];
  batches: MedicineBatch[];
  stockLogs: StockLogEntry[];
  invoices: InvoiceRecord[];
  rescueCases: RescueCase[];
  supplierOrders: SupplierOrder[];
  deliveryFeedback?: DeliveryFeedbackRecord[];
  poolRequests: PoolRequest[];
  suppliers: SupplierProfile[];
  pools: ProcurementPoolItem[];
  publicAvailability: PublicAvailabilityItem[];
}

export function addDaysIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export function daysUntil(dateStr: string): number {
  const target = new Date(dateStr).getTime();
  if (Number.isNaN(target)) return 999;
  return Math.ceil((target - Date.now()) / (1000 * 60 * 60 * 24));
}

export function getVerificationFreshness(
  verifiedStr: string,
  lang: Language
): { label: string; tone: 'fresh' | 'aging' | 'stale' } {
  const parsed = new Date(verifiedStr.replace(' ', 'T')).getTime();
  if (Number.isNaN(parsed)) {
    return {
      label: lang === 'hi' ? 'हाल ही में सत्यापित नहीं' : 'Not recently verified',
      tone: 'stale',
    };
  }
  const diffDays = Math.floor((Date.now() - parsed) / (1000 * 60 * 60 * 24));
  if (diffDays <= 0) {
    return {
      label: lang === 'hi' ? 'आज सत्यापित' : 'Verified today',
      tone: 'fresh',
    };
  }
  if (diffDays === 1) {
    return {
      label: lang === 'hi' ? '1 दिन पहले सत्यापित' : 'Verified 1 day ago',
      tone: 'aging',
    };
  }
  if (diffDays <= 4) {
    return {
      label: lang === 'hi' ? `${diffDays} दिन पहले सत्यापित` : `Verified ${diffDays} days ago`,
      tone: 'aging',
    };
  }
  return {
    label: lang === 'hi' ? 'हाल ही में सत्यापित नहीं' : 'Not recently verified',
    tone: 'stale',
  };
}

function requireCatalogue(barcode: string): CatalogueMedicine {
  const hit = lookupCatalogueByBarcode(barcode);
  if (!hit) {
    throw new Error(`Missing catalogue reference for barcode ${barcode}`);
  }
  return hit;
}

interface PartnerListingSpec {
  pharmacyId: string;
  barcode: string;
  inStock: boolean;
  daysAgo: number;
  mrpOverride?: number;
  timeLabel?: string;
}

interface PrimaryMedSpec {
  id: string;
  barcode: string;
  reorderThreshold: number;
  fastSlowClass: MedicineItem['fastSlowClass'];
  daysAgo: number;
  timeLabel: string;
  updatedDaysAgo: number;
}

interface BatchSpec {
  id: string;
  medicineId: string;
  batchNumber: string;
  expiryDays: number;
  quantity: number;
  costFactor: number;
  supplierIndex: 0 | 1 | 2;
  status: MedicineBatch['status'];
  updatedDaysAgo: number;
}

/**
 * Compact partner pharmacy listing specifications across the 5 non-primary
 * Kesariyapur (Demo) pharmacies (15 listings each = 75 partner + 20 primary = 95 total).
 *
 * Covers all 10 Patient QA scenarios & all 6 exact comparable formulation pairs:
 * - Fresh multi-pharmacy search: Dolo 650, Telma 40, Pan-D
 * - Single-pharmacy availability: Thyronorm 50 mcg (demo_store_2 only)
 * - Stale-only availability: Ascoril LS Syrup (OOS at primary, stale 8d at demo_store_3)
 * - Exact OOS -> fresh comparable alternative pairs:
 *   1. Montair LC (OOS at primary/store_2) -> Montek LC (fresh at store_4/store_5)
 *   2. Cetzine 10 (OOS at primary/store_6) -> Okacet 10 (fresh at store_2/store_4)
 *   3. Calpol 650 (OOS at store_6)         -> Dolo 650 (fresh at primary/store_2/store_4/store_5)
 *   4. Moxikind-CV 625 (OOS at store_3/4)  -> Augmentin 625 Duo (fresh at primary/store_2)
 *   5. Tazloc 40 (OOS at store_5)          -> Telma 40 (fresh at primary/store_2/store_6)
 *   6. Azee 500 (OOS at store_4)           -> Azithral 500 (fresh at primary/store_3/store_5)
 * - Price spread across stores: Dolo 650, Pan-D, Telma 40, Combiflam
 * - Nearest vs Freshest difference: Glycomet-GP 1 (0 km stale 7d vs 3.3 km fresh today)
 * - No available listing: Soframycin Skin Cream (not listed anywhere) & Monocef 1 g (OOS at store_5)
 */
const PARTNER_LISTING_SPECS: readonly PartnerListingSpec[] = [
  // --- demo_store_2: Kaveri Care Pharmacy (Koramangala, Bengaluru · 560034) — 15 listings ---
  { pharmacyId: 'demo_store_2', barcode: '8901234560012', inStock: true, daysAgo: 0, mrpOverride: 34.5 }, // Dolo 650
  { pharmacyId: 'demo_store_2', barcode: '8901234560029', inStock: true, daysAgo: 0 }, // Augmentin 625 Duo (fresh alt for Moxikind-CV)
  { pharmacyId: 'demo_store_2', barcode: '8901234560043', inStock: true, daysAgo: 1, mrpOverride: 192.0 }, // Telma 40 (price spread)
  { pharmacyId: 'demo_store_2', barcode: '8901234560074', inStock: false, daysAgo: 0 }, // Montair LC (OOS)
  { pharmacyId: 'demo_store_2', barcode: '8901234560166', inStock: true, daysAgo: 0 }, // Okacet 10 (fresh alt for Cetzine 10)
  { pharmacyId: 'demo_store_2', barcode: '8901234560272', inStock: true, daysAgo: 0 }, // Thyronorm 50 mcg (ONLY store!)
  { pharmacyId: 'demo_store_2', barcode: '8901234560234', inStock: true, daysAgo: 1 }, // Atorva 10
  { pharmacyId: 'demo_store_2', barcode: '8901234560241', inStock: true, daysAgo: 2 }, // Rosuvas 10
  { pharmacyId: 'demo_store_2', barcode: '8901234560258', inStock: true, daysAgo: 0 }, // Amlokind 5
  { pharmacyId: 'demo_store_2', barcode: '8901234560265', inStock: true, daysAgo: 1 }, // Met XL 25
  { pharmacyId: 'demo_store_2', barcode: '8901234560296', inStock: true, daysAgo: 0 }, // Zita 20
  { pharmacyId: 'demo_store_2', barcode: '8901234560227', inStock: true, daysAgo: 1 }, // Ecosprin 75
  { pharmacyId: 'demo_store_2', barcode: '8901234560180', inStock: true, daysAgo: 2 }, // Pantocid 40
  { pharmacyId: 'demo_store_2', barcode: '8901234560197', inStock: true, daysAgo: 1 }, // Omez 20
  { pharmacyId: 'demo_store_2', barcode: '8901234560388', inStock: true, daysAgo: 3 }, // Neurobion Forte

  // --- demo_store_3: Lalbagh Medico (Jayanagar, Bengaluru · 560011) — 15 listings ---
  { pharmacyId: 'demo_store_3', barcode: '8901234560098', inStock: true, daysAgo: 8 }, // Ascoril LS Syrup (stale-only!)
  { pharmacyId: 'demo_store_3', barcode: '8901234560081', inStock: true, daysAgo: 0 }, // Shelcal 500
  { pharmacyId: 'demo_store_3', barcode: '8901234560067', inStock: true, daysAgo: 0 }, // Azithral 500 (fresh alt for Azee 500)
  { pharmacyId: 'demo_store_3', barcode: '8901234560128', inStock: false, daysAgo: 1 }, // Moxikind-CV 625 (OOS)
  { pharmacyId: 'demo_store_3', barcode: '8901234560050', inStock: true, daysAgo: 3 }, // Glycomet-GP 1 (aging)
  { pharmacyId: 'demo_store_3', barcode: '8901234560036', inStock: true, daysAgo: 2, mrpOverride: 204.0 }, // Pan-D PR
  { pharmacyId: 'demo_store_3', barcode: '8901234560173', inStock: true, daysAgo: 1 }, // Pantocid D SR (distinct SR label)
  { pharmacyId: 'demo_store_3', barcode: '8901234560210', inStock: true, daysAgo: 0 }, // Metrogyl 400
  { pharmacyId: 'demo_store_3', barcode: '8901234560302', inStock: true, daysAgo: 2, mrpOverride: 44.0 }, // Combiflam (price spread)
  { pharmacyId: 'demo_store_3', barcode: '8901234560319', inStock: true, daysAgo: 1 }, // Zerodol-P
  { pharmacyId: 'demo_store_3', barcode: '8901234560326', inStock: true, daysAgo: 0 }, // Meftal-Spas
  { pharmacyId: 'demo_store_3', barcode: '8901234560340', inStock: true, daysAgo: 9 }, // Allegra 120 (stale)
  { pharmacyId: 'demo_store_3', barcode: '8901234560357', inStock: true, daysAgo: 1 }, // Ondem 4
  { pharmacyId: 'demo_store_3', barcode: '8901234560364', inStock: true, daysAgo: 0 }, // Electral ORS
  { pharmacyId: 'demo_store_3', barcode: '8901234560395', inStock: true, daysAgo: 7 }, // Limcee 500 (stale)

  // --- demo_store_4: Sampige Janata Chemist (Malleshwaram, Bengaluru · 560003) — 15 listings ---
  { pharmacyId: 'demo_store_4', barcode: '8901234560012', inStock: true, daysAgo: 1, mrpOverride: 30.5 }, // Dolo 650 (lowest MRP)
  { pharmacyId: 'demo_store_4', barcode: '8901234560036', inStock: true, daysAgo: 0, mrpOverride: 198.0 }, // Pan-D PR (lowest MRP)
  { pharmacyId: 'demo_store_4', barcode: '8901234560159', inStock: true, daysAgo: 0 }, // Montek LC (fresh alt for Montair LC)
  { pharmacyId: 'demo_store_4', barcode: '8901234560166', inStock: true, daysAgo: 0 }, // Okacet 10 (fresh alt for Cetzine 10)
  { pharmacyId: 'demo_store_4', barcode: '8901234560128', inStock: false, daysAgo: 2 }, // Moxikind-CV 625 (OOS)
  { pharmacyId: 'demo_store_4', barcode: '8901234560142', inStock: false, daysAgo: 1 }, // Azee 500 (OOS)
  { pharmacyId: 'demo_store_4', barcode: '8901234560104', inStock: true, daysAgo: 0 }, // Crocin Advance 500
  { pharmacyId: 'demo_store_4', barcode: '8901234560111', inStock: true, daysAgo: 1 }, // Calpol 650
  { pharmacyId: 'demo_store_4', barcode: '8901234560135', inStock: true, daysAgo: 0 }, // Tazloc 40
  { pharmacyId: 'demo_store_4', barcode: '8901234560289', inStock: true, daysAgo: 1 }, // Glycomet 500 SR
  { pharmacyId: 'demo_store_4', barcode: '8901234560203', inStock: true, daysAgo: 2 }, // Razo 20
  { pharmacyId: 'demo_store_4', barcode: '8901234560371', inStock: true, daysAgo: 0 }, // Becosules
  { pharmacyId: 'demo_store_4', barcode: '8901234560364', inStock: true, daysAgo: 0, mrpOverride: 20.5 }, // Electral ORS
  { pharmacyId: 'demo_store_4', barcode: '8901234560401', inStock: true, daysAgo: 1 }, // Betadine 10%
  { pharmacyId: 'demo_store_4', barcode: '8901234560302', inStock: true, daysAgo: 0, mrpOverride: 42.5 }, // Combiflam (lowest)

  // --- demo_store_5: Agara Health Pharmacy (HSR Layout, Bengaluru · 560102) — 15 listings ---
  { pharmacyId: 'demo_store_5', barcode: '8901234560012', inStock: true, daysAgo: 0 }, // Dolo 650
  { pharmacyId: 'demo_store_5', barcode: '8901234560159', inStock: true, daysAgo: 0 }, // Montek LC (fresh alt for Montair LC)
  { pharmacyId: 'demo_store_5', barcode: '8901234560067', inStock: true, daysAgo: 0 }, // Azithral 500 (fresh alt for Azee 500)
  { pharmacyId: 'demo_store_5', barcode: '8901234560135', inStock: false, daysAgo: 0 }, // Tazloc 40 (OOS -> Telma 40)
  { pharmacyId: 'demo_store_5', barcode: '8901234560432', inStock: true, daysAgo: 0 }, // Asthalin Inhaler
  { pharmacyId: 'demo_store_5', barcode: '8901234560449', inStock: false, daysAgo: 2 }, // Monocef 1 g (OOS)
  { pharmacyId: 'demo_store_5', barcode: '8901234560104', inStock: true, daysAgo: 1 }, // Crocin Advance 500
  { pharmacyId: 'demo_store_5', barcode: '8901234560319', inStock: true, daysAgo: 0 }, // Zerodol-P
  { pharmacyId: 'demo_store_5', barcode: '8901234560326', inStock: true, daysAgo: 1 }, // Meftal-Spas
  { pharmacyId: 'demo_store_5', barcode: '8901234560357', inStock: true, daysAgo: 0 }, // Ondem 4
  { pharmacyId: 'demo_store_5', barcode: '8901234560418', inStock: true, daysAgo: 0 }, // Volini Gel
  { pharmacyId: 'demo_store_5', barcode: '8901234560401', inStock: true, daysAgo: 2 }, // Betadine 10%
  { pharmacyId: 'demo_store_5', barcode: '8901234560364', inStock: true, daysAgo: 0 }, // Electral ORS
  { pharmacyId: 'demo_store_5', barcode: '8901234560081', inStock: true, daysAgo: 1 }, // Shelcal 500
  { pharmacyId: 'demo_store_5', barcode: '8901234560180', inStock: true, daysAgo: 0 }, // Pantocid 40

  // --- demo_store_6: Varthur Road Medical (Whitefield, Bengaluru · 560066) — 15 listings ---
  { pharmacyId: 'demo_store_6', barcode: '8901234560050', inStock: true, daysAgo: 0 }, // Glycomet-GP 1 (FRESHEST vs primary stale 7d!)
  { pharmacyId: 'demo_store_6', barcode: '8901234560043', inStock: true, daysAgo: 0, mrpOverride: 202.0 }, // Telma 40 (highest MRP)
  { pharmacyId: 'demo_store_6', barcode: '8901234560036', inStock: true, daysAgo: 0, mrpOverride: 218.0 }, // Pan-D PR (highest MRP)
  { pharmacyId: 'demo_store_6', barcode: '8901234560111', inStock: false, daysAgo: 1 }, // Calpol 650 (OOS -> Dolo 650)
  { pharmacyId: 'demo_store_6', barcode: '8901234560333', inStock: false, daysAgo: 0 }, // Cetzine 10 (OOS -> Okacet 10)
  { pharmacyId: 'demo_store_6', barcode: '8901234560432', inStock: false, daysAgo: 3 }, // Asthalin Inhaler (OOS)
  { pharmacyId: 'demo_store_6', barcode: '8901234560173', inStock: true, daysAgo: 2 }, // Pantocid D SR
  { pharmacyId: 'demo_store_6', barcode: '8901234560203', inStock: true, daysAgo: 1 }, // Razo 20
  { pharmacyId: 'demo_store_6', barcode: '8901234560234', inStock: true, daysAgo: 0 }, // Atorva 10
  { pharmacyId: 'demo_store_6', barcode: '8901234560241', inStock: true, daysAgo: 0 }, // Rosuvas 10
  { pharmacyId: 'demo_store_6', barcode: '8901234560258', inStock: true, daysAgo: 1 }, // Amlokind 5
  { pharmacyId: 'demo_store_6', barcode: '8901234560265', inStock: true, daysAgo: 8 }, // Met XL 25 (stale)
  { pharmacyId: 'demo_store_6', barcode: '8901234560289', inStock: true, daysAgo: 0 }, // Glycomet 500 SR
  { pharmacyId: 'demo_store_6', barcode: '8901234560296', inStock: true, daysAgo: 1 }, // Zita 20
  { pharmacyId: 'demo_store_6', barcode: '8901234560371', inStock: true, daysAgo: 10 }, // Becosules (stale 10d)
];

const PRIMARY_MED_SPECS: readonly PrimaryMedSpec[] = [
  { id: 'med_dolo650', barcode: '8901234560012', reorderThreshold: 25, fastSlowClass: 'fast', daysAgo: 0, timeLabel: '09:40', updatedDaysAgo: 0 },
  { id: 'med_augmentin625', barcode: '8901234560029', reorderThreshold: 15, fastSlowClass: 'fast', daysAgo: 0, timeLabel: '09:50', updatedDaysAgo: 1 },
  { id: 'med_pand', barcode: '8901234560036', reorderThreshold: 20, fastSlowClass: 'fast', daysAgo: 2, timeLabel: '11:20', updatedDaysAgo: 2 },
  { id: 'med_telma40', barcode: '8901234560043', reorderThreshold: 18, fastSlowClass: 'fast', daysAgo: 2, timeLabel: '12:05', updatedDaysAgo: 2 },
  { id: 'med_glycometgp1', barcode: '8901234560050', reorderThreshold: 15, fastSlowClass: 'moderate', daysAgo: 7, timeLabel: '18:10', updatedDaysAgo: 5 },
  { id: 'med_azithral500', barcode: '8901234560067', reorderThreshold: 12, fastSlowClass: 'moderate', daysAgo: 0, timeLabel: '10:15', updatedDaysAgo: 0 },
  { id: 'med_montairlc', barcode: '8901234560074', reorderThreshold: 12, fastSlowClass: 'moderate', daysAgo: 1, timeLabel: '16:45', updatedDaysAgo: 1 }, // OOS -> Montek LC
  { id: 'med_shelcal500', barcode: '8901234560081', reorderThreshold: 15, fastSlowClass: 'fast', daysAgo: 0, timeLabel: '09:20', updatedDaysAgo: 0 },
  { id: 'med_ascorills', barcode: '8901234560098', reorderThreshold: 10, fastSlowClass: 'slow', daysAgo: 0, timeLabel: '09:10', updatedDaysAgo: 1 }, // OOS -> stale at store_3
  { id: 'med_crocin500', barcode: '8901234560104', reorderThreshold: 25, fastSlowClass: 'fast', daysAgo: 0, timeLabel: '10:00', updatedDaysAgo: 0 },
  { id: 'med_cetzine10', barcode: '8901234560333', reorderThreshold: 15, fastSlowClass: 'fast', daysAgo: 0, timeLabel: '09:30', updatedDaysAgo: 1 }, // OOS -> Okacet 10
  { id: 'med_pantocid40', barcode: '8901234560180', reorderThreshold: 15, fastSlowClass: 'fast', daysAgo: 1, timeLabel: '14:10', updatedDaysAgo: 1 },
  { id: 'med_omez20', barcode: '8901234560197', reorderThreshold: 14, fastSlowClass: 'moderate', daysAgo: 2, timeLabel: '11:45', updatedDaysAgo: 2 },
  { id: 'med_ecosprin75', barcode: '8901234560227', reorderThreshold: 20, fastSlowClass: 'fast', daysAgo: 0, timeLabel: '10:30', updatedDaysAgo: 0 },
  { id: 'med_atorva10', barcode: '8901234560234', reorderThreshold: 15, fastSlowClass: 'moderate', daysAgo: 1, timeLabel: '15:20', updatedDaysAgo: 1 },
  { id: 'med_amlokind5', barcode: '8901234560258', reorderThreshold: 15, fastSlowClass: 'fast', daysAgo: 0, timeLabel: '09:45', updatedDaysAgo: 0 },
  { id: 'med_glycomet500sr', barcode: '8901234560289', reorderThreshold: 18, fastSlowClass: 'fast', daysAgo: 8, timeLabel: '17:30', updatedDaysAgo: 6 },
  { id: 'med_combiflam', barcode: '8901234560302', reorderThreshold: 18, fastSlowClass: 'fast', daysAgo: 0, timeLabel: '10:05', updatedDaysAgo: 1 },
  { id: 'med_electral', barcode: '8901234560364', reorderThreshold: 20, fastSlowClass: 'fast', daysAgo: 0, timeLabel: '09:15', updatedDaysAgo: 0 },
  { id: 'med_ondem4', barcode: '8901234560357', reorderThreshold: 12, fastSlowClass: 'moderate', daysAgo: 1, timeLabel: '13:10', updatedDaysAgo: 1 },
];

// 48 physical/historical batches referencing valid medicines and DEMO_SUPPLIERS.
// Sellable `medicine.totalQty` sums ONLY `active` and `near_expiry` batches.
// Returned/rescued historical rows use quantity: 0 so store mutations stay aligned.
// Expired batches remain > 0 so pharmacyMetrics.ts flags expired alerts & value at risk.
const BATCH_SPECS: readonly BatchSpec[] = [
  // Dolo 650 (3 active/near_expiry)
  { id: 'bat_dolo_1', medicineId: 'med_dolo650', batchNumber: 'DL2509A', expiryDays: 320, quantity: 48, costFactor: 0.72, supplierIndex: 0, status: 'active', updatedDaysAgo: 2 },
  { id: 'bat_dolo_2', medicineId: 'med_dolo650', batchNumber: 'DL2412C', expiryDays: 74, quantity: 20, costFactor: 0.7, supplierIndex: 1, status: 'near_expiry', updatedDaysAgo: 10 },
  { id: 'bat_dolo_3', medicineId: 'med_dolo650', batchNumber: 'DL2601R', expiryDays: 440, quantity: 30, costFactor: 0.71, supplierIndex: 2, status: 'active', updatedDaysAgo: 0 },
  // Augmentin 625 (2: low sellable + near_expiry)
  { id: 'bat_aug_1', medicineId: 'med_augmentin625', batchNumber: 'AG9921C', expiryDays: 12, quantity: 11, costFactor: 0.75, supplierIndex: 0, status: 'near_expiry', updatedDaysAgo: 1 },
  { id: 'bat_aug_ret', medicineId: 'med_augmentin625', batchNumber: 'AG8810R', expiryDays: -18, quantity: 0, costFactor: 0.75, supplierIndex: 0, status: 'returned', updatedDaysAgo: 16 },
  // Pan-D PR (3: active + near_expiry + historical returned bat_pand_old fixing rc_1!)
  { id: 'bat_pand_1', medicineId: 'med_pand', batchNumber: 'PD4012B', expiryDays: 26, quantity: 22, costFactor: 0.7, supplierIndex: 1, status: 'near_expiry', updatedDaysAgo: 2 },
  { id: 'bat_pand_2', medicineId: 'med_pand', batchNumber: 'PD8840K', expiryDays: 410, quantity: 20, costFactor: 0.69, supplierIndex: 0, status: 'active', updatedDaysAgo: 2 },
  { id: 'bat_pand_old', medicineId: 'med_pand', batchNumber: 'PD3801A', expiryDays: -12, quantity: 0, costFactor: 0.7, supplierIndex: 2, status: 'returned', updatedDaysAgo: 12 },
  // Telma 40 (2)
  { id: 'bat_telma_1', medicineId: 'med_telma40', batchNumber: 'TL3102X', expiryDays: 54, quantity: 14, costFactor: 0.72, supplierIndex: 0, status: 'near_expiry', updatedDaysAgo: 4 },
  { id: 'bat_telma_2', medicineId: 'med_telma40', batchNumber: 'TL4420M', expiryDays: 360, quantity: 20, costFactor: 0.71, supplierIndex: 0, status: 'active', updatedDaysAgo: 2 },
  // Glycomet-GP 1 (2: low stock)
  { id: 'bat_gly_1', medicineId: 'med_glycometgp1', batchNumber: 'GL7719M', expiryDays: 290, quantity: 9, costFactor: 0.73, supplierIndex: 0, status: 'active', updatedDaysAgo: 5 },
  { id: 'bat_gly_ret', medicineId: 'med_glycometgp1', batchNumber: 'GL6104P', expiryDays: -24, quantity: 0, costFactor: 0.72, supplierIndex: 2, status: 'rescued', updatedDaysAgo: 20 },
  // Azithral 500 (3: active + expired awaiting quarantine + active)
  { id: 'bat_azi_1', medicineId: 'med_azithral500', batchNumber: 'AZ5108R', expiryDays: 195, quantity: 20, costFactor: 0.7, supplierIndex: 1, status: 'active', updatedDaysAgo: 0 },
  { id: 'bat_azi_2', medicineId: 'med_azithral500', batchNumber: 'AZ5390Q', expiryDays: 380, quantity: 6, costFactor: 0.7, supplierIndex: 0, status: 'active', updatedDaysAgo: 1 },
  { id: 'bat_azi_exp', medicineId: 'med_azithral500', batchNumber: 'AZ4802E', expiryDays: -9, quantity: 4, costFactor: 0.68, supplierIndex: 2, status: 'expired', updatedDaysAgo: 9 },
  // Montair LC (2: OOS!)
  { id: 'bat_mont_old', medicineId: 'med_montairlc', batchNumber: 'ML5012H', expiryDays: 160, quantity: 0, costFactor: 0.69, supplierIndex: 1, status: 'rescued', updatedDaysAgo: 7 },
  { id: 'bat_mont_1', medicineId: 'med_montairlc', batchNumber: 'ML6041P', expiryDays: 210, quantity: 0, costFactor: 0.69, supplierIndex: 0, status: 'active', updatedDaysAgo: 1 },
  // Shelcal 500 (3)
  { id: 'bat_shel_1', medicineId: 'med_shelcal500', batchNumber: 'SH2094V', expiryDays: 340, quantity: 24, costFactor: 0.68, supplierIndex: 1, status: 'active', updatedDaysAgo: 3 },
  { id: 'bat_shel_2', medicineId: 'med_shelcal500', batchNumber: 'SH1882T', expiryDays: 44, quantity: 14, costFactor: 0.67, supplierIndex: 2, status: 'near_expiry', updatedDaysAgo: 6 },
  { id: 'bat_shel_3', medicineId: 'med_shelcal500', batchNumber: 'SH2240K', expiryDays: 420, quantity: 12, costFactor: 0.68, supplierIndex: 2, status: 'active', updatedDaysAgo: 1 },
  // Ascoril LS (2: OOS!)
  { id: 'bat_asc_1', medicineId: 'med_ascorills', batchNumber: 'AS1102D', expiryDays: 120, quantity: 0, costFactor: 0.72, supplierIndex: 1, status: 'active', updatedDaysAgo: 1 },
  { id: 'bat_asc_exp', medicineId: 'med_ascorills', batchNumber: 'AS0901E', expiryDays: -15, quantity: 0, costFactor: 0.72, supplierIndex: 1, status: 'returned', updatedDaysAgo: 14 },
  // Crocin Advance 500 (3)
  { id: 'bat_croc_1', medicineId: 'med_crocin500', batchNumber: 'CR7712N', expiryDays: 420, quantity: 35, costFactor: 0.69, supplierIndex: 2, status: 'active', updatedDaysAgo: 1 },
  { id: 'bat_croc_2', medicineId: 'med_crocin500', batchNumber: 'CR7904P', expiryDays: 300, quantity: 20, costFactor: 0.69, supplierIndex: 2, status: 'active', updatedDaysAgo: 4 },
  { id: 'bat_croc_3', medicineId: 'med_crocin500', batchNumber: 'CR7110A', expiryDays: 68, quantity: 10, costFactor: 0.68, supplierIndex: 0, status: 'near_expiry', updatedDaysAgo: 7 },
  // Cetzine 10 (2: OOS -> Okacet 10 nearby)
  { id: 'bat_cet_1', medicineId: 'med_cetzine10', batchNumber: 'CZ2210F', expiryDays: 200, quantity: 0, costFactor: 0.66, supplierIndex: 2, status: 'active', updatedDaysAgo: 1 },
  { id: 'bat_cet_old', medicineId: 'med_cetzine10', batchNumber: 'CZ1840E', expiryDays: -6, quantity: 0, costFactor: 0.66, supplierIndex: 2, status: 'returned', updatedDaysAgo: 6 },
  // Pantocid 40 (3: includes expired write-off alert)
  { id: 'bat_ptc_1', medicineId: 'med_pantocid40', batchNumber: 'PT4410B', expiryDays: 280, quantity: 22, costFactor: 0.7, supplierIndex: 1, status: 'active', updatedDaysAgo: 2 },
  { id: 'bat_ptc_2', medicineId: 'med_pantocid40', batchNumber: 'PT4620D', expiryDays: 390, quantity: 16, costFactor: 0.7, supplierIndex: 0, status: 'active', updatedDaysAgo: 5 },
  { id: 'bat_ptc_exp', medicineId: 'med_pantocid40', batchNumber: 'PT3201E', expiryDays: -5, quantity: 3, costFactor: 0.69, supplierIndex: 1, status: 'expired', updatedDaysAgo: 5 },
  // Omez 20 (2: low stock)
  { id: 'bat_omz_1', medicineId: 'med_omez20', batchNumber: 'OM1122K', expiryDays: 245, quantity: 8, costFactor: 0.67, supplierIndex: 1, status: 'active', updatedDaysAgo: 3 },
  { id: 'bat_omz_2', medicineId: 'med_omez20', batchNumber: 'OM0988J', expiryDays: 50, quantity: 4, costFactor: 0.67, supplierIndex: 2, status: 'near_expiry', updatedDaysAgo: 8 },
  // Ecosprin 75 (2)
  { id: 'bat_eco_1', medicineId: 'med_ecosprin75', batchNumber: 'EC3010A', expiryDays: 365, quantity: 40, costFactor: 0.72, supplierIndex: 0, status: 'active', updatedDaysAgo: 1 },
  { id: 'bat_eco_2', medicineId: 'med_ecosprin75', batchNumber: 'EC3190B', expiryDays: 450, quantity: 25, costFactor: 0.72, supplierIndex: 2, status: 'active', updatedDaysAgo: 3 },
  // Atorva 10 (2)
  { id: 'bat_atr_1', medicineId: 'med_atorva10', batchNumber: 'AT5020C', expiryDays: 270, quantity: 18, costFactor: 0.71, supplierIndex: 0, status: 'active', updatedDaysAgo: 2 },
  { id: 'bat_atr_2', medicineId: 'med_atorva10', batchNumber: 'AT4890D', expiryDays: 62, quantity: 8, costFactor: 0.7, supplierIndex: 0, status: 'near_expiry', updatedDaysAgo: 9 },
  // Amlokind 5 (2)
  { id: 'bat_aml_1', medicineId: 'med_amlokind5', batchNumber: 'AM6102G', expiryDays: 340, quantity: 30, costFactor: 0.68, supplierIndex: 0, status: 'active', updatedDaysAgo: 1 },
  { id: 'bat_aml_2', medicineId: 'med_amlokind5', batchNumber: 'AM6331H', expiryDays: 420, quantity: 20, costFactor: 0.68, supplierIndex: 2, status: 'active', updatedDaysAgo: 4 },
  // Glycomet 500 SR (2: stale 8d)
  { id: 'bat_g500_1', medicineId: 'med_glycomet500sr', batchNumber: 'GS2010L', expiryDays: 310, quantity: 26, costFactor: 0.71, supplierIndex: 2, status: 'active', updatedDaysAgo: 8 },
  { id: 'bat_g500_2', medicineId: 'med_glycomet500sr', batchNumber: 'GS1940M', expiryDays: 80, quantity: 10, costFactor: 0.7, supplierIndex: 0, status: 'near_expiry', updatedDaysAgo: 12 },
  // Combiflam (2: low stock + near_expiry)
  { id: 'bat_cmb_1', medicineId: 'med_combiflam', batchNumber: 'CF7010P', expiryDays: 38, quantity: 10, costFactor: 0.71, supplierIndex: 0, status: 'near_expiry', updatedDaysAgo: 2 },
  { id: 'bat_cmb_2', medicineId: 'med_combiflam', batchNumber: 'CF7290Q', expiryDays: 220, quantity: 6, costFactor: 0.71, supplierIndex: 2, status: 'active', updatedDaysAgo: 1 },
  // Electral ORS (3)
  { id: 'bat_elc_1', medicineId: 'med_electral', batchNumber: 'EL8820S', expiryDays: 300, quantity: 32, costFactor: 0.72, supplierIndex: 2, status: 'active', updatedDaysAgo: 0 },
  { id: 'bat_elc_2', medicineId: 'med_electral', batchNumber: 'EL8901T', expiryDays: 410, quantity: 24, costFactor: 0.72, supplierIndex: 2, status: 'active', updatedDaysAgo: 2 },
  { id: 'bat_elc_3', medicineId: 'med_electral', batchNumber: 'EL8100U', expiryDays: 65, quantity: 12, costFactor: 0.71, supplierIndex: 1, status: 'near_expiry', updatedDaysAgo: 5 },
  // Ondem 4 (3: includes rescued batch)
  { id: 'bat_ond_1', medicineId: 'med_ondem4', batchNumber: 'ON3012V', expiryDays: 295, quantity: 18, costFactor: 0.69, supplierIndex: 1, status: 'active', updatedDaysAgo: 1 },
  { id: 'bat_ond_2', medicineId: 'med_ondem4', batchNumber: 'ON3190W', expiryDays: 400, quantity: 10, costFactor: 0.69, supplierIndex: 0, status: 'active', updatedDaysAgo: 4 },
  { id: 'bat_ond_rsc', medicineId: 'med_ondem4', batchNumber: 'ON2204X', expiryDays: 22, quantity: 0, costFactor: 0.68, supplierIndex: 1, status: 'rescued', updatedDaysAgo: 10 },
];

export function createInitialDemoState(): WorkspaceState {
  const primaryStore = DEMO_PHARMACIES[0];
  const demoUid = primaryStore.id;
  const ownerName = DEMO_PHARMACY_STAFF[0].name;
  const pharmName = DEMO_PHARMACY_STAFF[1].name;
  const invName = DEMO_PHARMACY_STAFF[2].name;

  const rathore = DEMO_SUPPLIERS[0];
  const mewar = DEMO_SUPPLIERS[1];
  const suraj = DEMO_SUPPLIERS[2];

  const pharmacy: PharmacyProfile = {
    id: demoUid,
    ownerId: demoUid,
    name: primaryStore.name,
    drugLicenceNo: primaryStore.drugLicenceNo,
    gstin: primaryStore.gstin,
    address: `${primaryStore.locality}, ${primaryStore.city}`,
    city: primaryStore.city,
    phone: primaryStore.phone,
    language: 'en',
    notificationsEnabled: true,
    expiryAlertDays: 90,
    lowStockDefault: 15,
  };

  // Build medicines from CENTRAL_MEDICINE_CATALOGUE without duplicating metadata strings.
  const catByMedId = new Map<string, CatalogueMedicine>();
  const medMetaMap = new Map<string, PrimaryMedSpec>();
  for (const spec of PRIMARY_MED_SPECS) {
    catByMedId.set(spec.id, requireCatalogue(spec.barcode));
    medMetaMap.set(spec.id, spec);
  }

  const batches: MedicineBatch[] = BATCH_SPECS.map((spec) => {
    const cat = catByMedId.get(spec.medicineId)!;
    const sup = DEMO_SUPPLIERS[spec.supplierIndex];
    return {
      id: spec.id,
      pharmacyId: demoUid,
      ownerId: demoUid,
      medicineId: spec.medicineId,
      brandName: cat.brandName,
      batchNumber: spec.batchNumber,
      expiryDate: addDaysIso(spec.expiryDays),
      quantity: spec.quantity,
      purchasePrice: Math.round(cat.mrp * spec.costFactor * 100) / 100,
      mrp: cat.mrp,
      supplierName: sup.name,
      status: spec.status,
      lastUpdated: addDaysIso(-spec.updatedDaysAgo),
    };
  });

  const medicines: MedicineItem[] = PRIMARY_MED_SPECS.map((spec) => {
    const cat = catByMedId.get(spec.id)!;
    const ts = `${addDaysIso(-spec.daysAgo)} ${spec.timeLabel}`;
    return {
      id: spec.id,
      pharmacyId: demoUid,
      ownerId: demoUid,
      brandName: cat.brandName,
      composition: cat.composition,
      strength: cat.strength,
      dosageForm: cat.dosageForm,
      manufacturer: cat.manufacturer,
      mrp: cat.mrp,
      reorderThreshold: spec.reorderThreshold,
      totalQty: calculateSellableStockQty(batches, spec.id),
      patientVisible: true,
      fastSlowClass: spec.fastSlowClass,
      lastVerifiedAt: ts,
      updatedAtLabel: addDaysIso(-spec.updatedDaysAgo),
    };
  });

  // 28 stock logs covering all 8 actionTypes: add, sale, return, damage, correction, invoice, rescue, edit
  const stockLogs: StockLogEntry[] = [
    { id: 'log_1', pharmacyId: demoUid, ownerId: demoUid, medicineId: 'med_dolo650', brandName: 'Dolo 650 Tablet', batchNumber: 'DL2509A', actionType: 'invoice', deltaQty: 48, reason: 'Approved Invoice #RTH-3041 (Demo)', performedBy: ownerName, timestampLabel: `${addDaysIso(-2)} 10:15` },
    { id: 'log_2', pharmacyId: demoUid, ownerId: demoUid, medicineId: 'med_dolo650', brandName: 'Dolo 650 Tablet', batchNumber: 'DL2601R', actionType: 'add', deltaQty: 30, reason: 'Manual receipt from Suraj Generic Co-operative (Demo)', performedBy: invName, timestampLabel: `${addDaysIso(0)} 09:25` },
    { id: 'log_3', pharmacyId: demoUid, ownerId: demoUid, medicineId: 'med_augmentin625', brandName: 'Augmentin 625 Duo', batchNumber: 'AG9921C', actionType: 'sale', deltaQty: -4, reason: 'Counter dispensing', performedBy: pharmName, timestampLabel: `${addDaysIso(-1)} 17:40` },
    { id: 'log_4', pharmacyId: demoUid, ownerId: demoUid, medicineId: 'med_augmentin625', brandName: 'Augmentin 625 Duo', batchNumber: 'AG8810R', actionType: 'return', deltaQty: -6, reason: 'Expired strip returned to Rathore Meditech (Demo)', performedBy: ownerName, timestampLabel: `${addDaysIso(-16)} 15:10` },
    { id: 'log_5', pharmacyId: demoUid, ownerId: demoUid, medicineId: 'med_ascorills', brandName: 'Ascoril LS Syrup', batchNumber: 'AS1102D', actionType: 'sale', deltaQty: -3, reason: 'Last bottles sold at counter', performedBy: pharmName, timestampLabel: `${addDaysIso(-1)} 19:20` },
    { id: 'log_6', pharmacyId: demoUid, ownerId: demoUid, medicineId: 'med_ascorills', brandName: 'Ascoril LS Syrup', batchNumber: 'AS0901E', actionType: 'return', deltaQty: -5, reason: 'Expired bottle credit return to Mewar Micro Pharma (Demo)', performedBy: ownerName, timestampLabel: `${addDaysIso(-14)} 12:15` },
    { id: 'log_7', pharmacyId: demoUid, ownerId: demoUid, medicineId: 'med_shelcal500', brandName: 'Shelcal 500 Tablet', batchNumber: 'SH2094V', actionType: 'add', deltaQty: 24, reason: 'Received via Mewar Micro Pharma Supply (Demo)', performedBy: invName, timestampLabel: `${addDaysIso(-3)} 14:05` },
    { id: 'log_8', pharmacyId: demoUid, ownerId: demoUid, medicineId: 'med_pand', brandName: 'Pan-D Capsule PR', batchNumber: 'PD3801A', actionType: 'rescue', deltaQty: -18, reason: 'Supplier credit return settled (Demo)', performedBy: ownerName, timestampLabel: `${addDaysIso(-12)} 12:30` },
    { id: 'log_9', pharmacyId: demoUid, ownerId: demoUid, medicineId: 'med_crocin500', brandName: 'Crocin Advance 500', batchNumber: 'CR7712N', actionType: 'invoice', deltaQty: 35, reason: 'Approved Invoice #SRJ-042 (Demo)', performedBy: ownerName, timestampLabel: `${addDaysIso(-4)} 11:45` },
    { id: 'log_10', pharmacyId: demoUid, ownerId: demoUid, medicineId: 'med_montairlc', brandName: 'Montair LC Tablet', batchNumber: 'ML5012H', actionType: 'rescue', deltaQty: -9, reason: 'Transferred near-expiry strips to partner store (Demo)', performedBy: ownerName, timestampLabel: `${addDaysIso(-7)} 16:00` },
    { id: 'log_11', pharmacyId: demoUid, ownerId: demoUid, medicineId: 'med_montairlc', brandName: 'Montair LC Tablet', batchNumber: 'ML6041P', actionType: 'sale', deltaQty: -6, reason: 'Sold out at counter — awaiting restock', performedBy: pharmName, timestampLabel: `${addDaysIso(-1)} 18:10` },
    { id: 'log_12', pharmacyId: demoUid, ownerId: demoUid, medicineId: 'med_azithral500', brandName: 'Azithral 500 Tablet', batchNumber: 'AZ4802E', actionType: 'damage', deltaQty: -1, reason: 'Torn blister strip removed during expiry audit', performedBy: ownerName, timestampLabel: `${addDaysIso(-9)} 16:10` },
    { id: 'log_13', pharmacyId: demoUid, ownerId: demoUid, medicineId: 'med_azithral500', brandName: 'Azithral 500 Tablet', batchNumber: 'AZ5108R', actionType: 'add', deltaQty: 20, reason: 'Voice-captured stock entry confirmed (Demo)', performedBy: invName, timestampLabel: `${addDaysIso(0)} 10:05` },
    { id: 'log_14', pharmacyId: demoUid, ownerId: demoUid, medicineId: 'med_cetzine10', brandName: 'Cetzine 10 Tablet', batchNumber: 'CZ1840E', actionType: 'return', deltaQty: -10, reason: 'Expired strip return to Suraj Generic Co-operative (Demo)', performedBy: ownerName, timestampLabel: `${addDaysIso(-6)} 13:30` },
    { id: 'log_15', pharmacyId: demoUid, ownerId: demoUid, medicineId: 'med_cetzine10', brandName: 'Cetzine 10 Tablet', batchNumber: 'CZ2210F', actionType: 'sale', deltaQty: -8, reason: 'Final strips dispensed', performedBy: pharmName, timestampLabel: `${addDaysIso(-1)} 15:00` },
    { id: 'log_16', pharmacyId: demoUid, ownerId: demoUid, medicineId: 'med_pantocid40', brandName: 'Pantocid 40 Tablet', batchNumber: 'PT4410B', actionType: 'invoice', deltaQty: 22, reason: 'Approved Invoice #MWR-118 (Demo)', performedBy: invName, timestampLabel: `${addDaysIso(-2)} 11:20` },
    { id: 'log_17', pharmacyId: demoUid, ownerId: demoUid, medicineId: 'med_pantocid40', brandName: 'Pantocid 40 Tablet', batchNumber: 'PT3201E', actionType: 'damage', deltaQty: -2, reason: 'Moisture-damaged strips flagged for write-off', performedBy: pharmName, timestampLabel: `${addDaysIso(-5)} 17:15` },
    { id: 'log_18', pharmacyId: demoUid, ownerId: demoUid, medicineId: 'med_omez20', brandName: 'Omez 20 Capsule', batchNumber: 'OM1122K', actionType: 'correction', deltaQty: -2, reason: 'Physical shelf reconciliation count', performedBy: invName, timestampLabel: `${addDaysIso(-3)} 09:40` },
    { id: 'log_19', pharmacyId: demoUid, ownerId: demoUid, medicineId: 'med_ecosprin75', brandName: 'Ecosprin 75 Tablet', batchNumber: 'EC3010A', actionType: 'add', deltaQty: 40, reason: 'Voice-captured chronic stock refill (Demo)', performedBy: invName, timestampLabel: `${addDaysIso(-1)} 10:15` },
    { id: 'log_20', pharmacyId: demoUid, ownerId: demoUid, medicineId: 'med_atorva10', brandName: 'Atorva 10 Tablet', batchNumber: 'AT5020C', actionType: 'edit', deltaQty: 0, reason: 'Updated batch expiry and verified printed MRP', performedBy: ownerName, timestampLabel: `${addDaysIso(-2)} 14:40` },
    { id: 'log_21', pharmacyId: demoUid, ownerId: demoUid, medicineId: 'med_amlokind5', brandName: 'Amlokind 5 Tablet', batchNumber: 'AM6102G', actionType: 'invoice', deltaQty: 30, reason: 'Approved Invoice #RTH-3077 (Demo)', performedBy: ownerName, timestampLabel: `${addDaysIso(-1)} 12:00` },
    { id: 'log_22', pharmacyId: demoUid, ownerId: demoUid, medicineId: 'med_glycomet500sr', brandName: 'Glycomet 500 SR Tablet', batchNumber: 'GS2010L', actionType: 'correction', deltaQty: 1, reason: 'Found extra strip in back drawer', performedBy: pharmName, timestampLabel: `${addDaysIso(-8)} 17:10` },
    { id: 'log_23', pharmacyId: demoUid, ownerId: demoUid, medicineId: 'med_combiflam', brandName: 'Combiflam Tablet', batchNumber: 'CF7010P', actionType: 'sale', deltaQty: -5, reason: 'Evening OTC dispensing', performedBy: pharmName, timestampLabel: `${addDaysIso(-2)} 18:45` },
    { id: 'log_24', pharmacyId: demoUid, ownerId: demoUid, medicineId: 'med_combiflam', brandName: 'Combiflam Tablet', batchNumber: 'CF7290Q', actionType: 'edit', deltaQty: 0, reason: 'Corrected supplier invoice reference note', performedBy: invName, timestampLabel: `${addDaysIso(-1)} 11:05` },
    { id: 'log_25', pharmacyId: demoUid, ownerId: demoUid, medicineId: 'med_electral', brandName: 'Electral ORS Powder', batchNumber: 'EL8820S', actionType: 'invoice', deltaQty: 32, reason: 'Approved Invoice #SRJ-051 (Demo)', performedBy: invName, timestampLabel: `${addDaysIso(0)} 09:05` },
    { id: 'log_26', pharmacyId: demoUid, ownerId: demoUid, medicineId: 'med_ondem4', brandName: 'Ondem 4 Tablet', batchNumber: 'ON2204X', actionType: 'rescue', deltaQty: -12, reason: 'Discount clearance completed before expiry (Demo)', performedBy: ownerName, timestampLabel: `${addDaysIso(-10)} 16:30` },
    { id: 'log_27', pharmacyId: demoUid, ownerId: demoUid, medicineId: 'med_telma40', brandName: 'Telma 40 Tablet', batchNumber: 'TL4420M', actionType: 'add', deltaQty: 20, reason: 'Manual refill from Rathore Meditech Wholesale (Demo)', performedBy: invName, timestampLabel: `${addDaysIso(-2)} 12:00` },
    { id: 'log_28', pharmacyId: demoUid, ownerId: demoUid, medicineId: 'med_glycometgp1', brandName: 'Glycomet-GP 1', batchNumber: 'GL6104P', actionType: 'rescue', deltaQty: -7, reason: 'Near-expiry stock rescued via transfer (Demo)', performedBy: ownerName, timestampLabel: `${addDaysIso(-20)} 15:25` },
  ];

  // 6 invoices covering approved, verified, pending_verification and all 5 source types.
  const invoices: InvoiceRecord[] = [
    {
      id: 'inv_1',
      pharmacyId: demoUid,
      ownerId: demoUid,
      invoiceNumber: 'RTH-3041',
      supplierName: rathore.name,
      invoiceDate: addDaysIso(-2),
      totalAmount: 4820,
      status: 'approved',
      sourceType: 'image',
      itemCount: 4,
      notes: 'Clean refill invoice approved and posted. (Demo duplicate-check reference: RTH-3041)',
    },
    {
      id: 'inv_2',
      pharmacyId: demoUid,
      ownerId: demoUid,
      invoiceNumber: 'MWR-118',
      supplierName: mewar.name,
      invoiceDate: addDaysIso(-1),
      totalAmount: 2940,
      status: 'pending_verification',
      sourceType: 'pdf',
      itemCount: 2,
      notes: 'Pending pharmacist check: 2 strips short-supplied against challan note (Demo).',
    },
    {
      id: 'inv_3',
      pharmacyId: demoUid,
      ownerId: demoUid,
      invoiceNumber: 'SRJ-042',
      supplierName: suraj.name,
      invoiceDate: addDaysIso(-4),
      totalAmount: 2132,
      status: 'approved',
      sourceType: 'spreadsheet',
      itemCount: 2,
      notes: 'Crocin Advance 500 and Shelcal 500 stock posted from CSV sheet (Demo).',
    },
    {
      id: 'inv_4',
      pharmacyId: demoUid,
      ownerId: demoUid,
      invoiceNumber: 'RTH-3077',
      supplierName: rathore.name,
      invoiceDate: addDaysIso(-6),
      totalAmount: 3610,
      status: 'verified',
      sourceType: 'image',
      itemCount: 3,
      notes: 'MRP mismatch flagged on 1 line item; verified against catalogue before approval (Demo).',
    },
    {
      id: 'inv_5',
      pharmacyId: demoUid,
      ownerId: demoUid,
      invoiceNumber: 'SRJ-051',
      supplierName: suraj.name,
      invoiceDate: addDaysIso(0),
      totalAmount: 1488,
      status: 'approved',
      sourceType: 'voice',
      itemCount: 2,
      notes: 'Voice-logged receipt confirmed by owner for Electral ORS & Ecosprin 75 (Demo).',
    },
    {
      id: 'inv_6',
      pharmacyId: demoUid,
      ownerId: demoUid,
      invoiceNumber: 'MWR-109',
      supplierName: mewar.name,
      invoiceDate: addDaysIso(-11),
      totalAmount: 1925,
      status: 'pending_verification',
      sourceType: 'manual',
      itemCount: 2,
      notes: 'Manual credit-return adjustment invoice awaiting final reconciliation (Demo).',
    },
  ];

  // 6 rescue cases — EVERY batchId resolves to an existing batch row in `batches` (fixes rc_1!).
  const rescueCases: RescueCase[] = [
    {
      id: 'rc_1',
      pharmacyId: demoUid,
      ownerId: demoUid,
      batchId: 'bat_pand_old',
      medicineId: 'med_pand',
      brandName: 'Pan-D Capsule PR',
      batchNumber: 'PD3801A',
      expiryDate: addDaysIso(-12),
      quantity: 18,
      valueAtRisk: 2646,
      recoveredAmount: 2380,
      actionType: 'supplier_return',
      status: 'resolved',
      notes: `Credit note settled by ${suraj.name}.`,
    },
    {
      id: 'rc_2',
      pharmacyId: demoUid,
      ownerId: demoUid,
      batchId: 'bat_aug_1',
      medicineId: 'med_augmentin625',
      brandName: 'Augmentin 625 Duo',
      batchNumber: 'AG9921C',
      expiryDate: addDaysIso(12),
      quantity: 11,
      valueAtRisk: 1664,
      recoveredAmount: 0,
      actionType: 'supplier_return',
      status: 'open',
      notes: 'Eligible for supplier credit return before expiry window closes (Demo).',
    },
    {
      id: 'rc_3',
      pharmacyId: demoUid,
      ownerId: demoUid,
      batchId: 'bat_pand_1',
      medicineId: 'med_pand',
      brandName: 'Pan-D Capsule PR',
      batchNumber: 'PD4012B',
      expiryDate: addDaysIso(26),
      quantity: 22,
      valueAtRisk: 3234,
      recoveredAmount: 1480,
      actionType: 'discount_clearance',
      status: 'in_progress',
      notes: '10 strips cleared via counter discount; 12 strips remaining (Demo).',
    },
    {
      id: 'rc_4',
      pharmacyId: demoUid,
      ownerId: demoUid,
      batchId: 'bat_shel_2',
      medicineId: 'med_shelcal500',
      brandName: 'Shelcal 500 Tablet',
      batchNumber: 'SH1882T',
      expiryDate: addDaysIso(44),
      quantity: 14,
      valueAtRisk: 1354,
      recoveredAmount: 0,
      actionType: 'inter_pharmacy_transfer',
      status: 'open',
      notes: 'Interest received from Kaveri Care Pharmacy (Demo) in Koramangala, Bengaluru.',
    },
    {
      id: 'rc_5',
      pharmacyId: demoUid,
      ownerId: demoUid,
      batchId: 'bat_ptc_exp',
      medicineId: 'med_pantocid40',
      brandName: 'Pantocid 40 Tablet',
      batchNumber: 'PT3201E',
      expiryDate: addDaysIso(-5),
      quantity: 3,
      valueAtRisk: 327,
      recoveredAmount: 0,
      actionType: 'write_off',
      status: 'in_progress',
      notes: 'Expired strips quarantined for documented write-off disposal (Demo).',
    },
    {
      id: 'rc_6',
      pharmacyId: demoUid,
      ownerId: demoUid,
      batchId: 'bat_ond_rsc',
      medicineId: 'med_ondem4',
      brandName: 'Ondem 4 Tablet',
      batchNumber: 'ON2204X',
      expiryDate: addDaysIso(22),
      quantity: 12,
      valueAtRisk: 457,
      recoveredAmount: 420,
      actionType: 'discount_clearance',
      status: 'resolved',
      notes: 'Cleared via local clinic & counter discount before expiry (Demo).',
    },
  ];

  // Shared 3 suppliers directly from demoEcosystem.ts (never duplicated or renamed).
  const suppliers: SupplierProfile[] = DEMO_SUPPLIERS.map((s) => ({
    ...s,
    specialties: [...s.specialties],
    catalogSummary: [...s.catalogSummary],
    ownerId: demoUid,
  }));

  // 4 purchase orders covering delivered, ordered, and disputed.
  const supplierOrders: SupplierOrder[] = [
    {
      id: 'so_1',
      pharmacyId: demoUid,
      ownerId: demoUid,
      supplierId: mewar.id,
      supplierName: mewar.name,
      itemsSummary: 'Azithral 500 (20 strips), Shelcal 500 (24 strips) · Demo',
      totalAmount: 4200,
      status: 'delivered',
      disputeReason: '',
      dateLabel: addDaysIso(-1),
    },
    {
      id: 'so_2',
      pharmacyId: demoUid,
      ownerId: demoUid,
      supplierId: rathore.id,
      supplierName: rathore.name,
      itemsSummary: 'Ascoril LS Syrup (20 bottles), Montair LC (15 strips) · Demo',
      totalAmount: 5040,
      status: 'ordered',
      disputeReason: '',
      dateLabel: addDaysIso(0),
    },
    {
      id: 'so_3',
      pharmacyId: demoUid,
      ownerId: demoUid,
      supplierId: rathore.id,
      supplierName: rathore.name,
      itemsSummary: 'Augmentin 625 Duo (15 strips) · Short supply flagged (Demo)',
      totalAmount: 2265,
      status: 'disputed',
      disputeReason: '3 strips arrived with damaged outer cartons (Demo).',
      dateLabel: addDaysIso(-5),
    },
    {
      id: 'so_4',
      pharmacyId: demoUid,
      ownerId: demoUid,
      supplierId: suraj.id,
      supplierName: suraj.name,
      itemsSummary: 'Crocin Advance 500 (35 strips), Electral ORS (32 sachets) · Demo',
      totalAmount: 1002,
      status: 'delivered',
      disputeReason: '',
      dateLabel: addDaysIso(-4),
    },
  ];

  // 4 collective pools covering quotes_ready, rfq_open, collecting, and approved.
  const pools: ProcurementPoolItem[] = [
    {
      id: 'pool_dolo_650',
      medicineName: 'Dolo 650 Tablet',
      composition: 'Paracetamol IP',
      strength: '650 mg',
      participatingCount: 7,
      thresholdCount: 5,
      totalAggregatedQty: 950,
      status: 'quotes_ready',
      baselineUnitPrice: 24.8,
      bestQuotePrice: 21.9,
      bestSupplierName: suraj.name,
      quotesSummary: [
        `${suraj.name} · ₹21.90/strip · 24h delivery`,
        `${rathore.name} · ₹22.40/strip · Same day`,
      ],
      isPublic: true,
      ownerId: demoUid,
    },
    {
      id: 'pool_pan_d',
      medicineName: 'Pan-D Capsule PR',
      composition: 'Pantoprazole 40mg + Domperidone 30mg',
      strength: '40mg / 30mg',
      participatingCount: 5,
      thresholdCount: 5,
      totalAggregatedQty: 600,
      status: 'rfq_open',
      baselineUnitPrice: 149.0,
      bestQuotePrice: 136.5,
      bestSupplierName: mewar.name,
      quotesSummary: [],
      isPublic: true,
      ownerId: demoUid,
    },
    {
      id: 'pool_telma_40',
      medicineName: 'Telma 40 Tablet',
      composition: 'Telmisartan IP',
      strength: '40 mg',
      participatingCount: 3,
      thresholdCount: 5,
      totalAggregatedQty: 0, // Privacy threshold not yet reached
      status: 'collecting',
      baselineUnitPrice: 142.0,
      bestQuotePrice: 142.0,
      bestSupplierName: 'Waiting for 5 pharmacies',
      quotesSummary: [],
      isPublic: true,
      ownerId: demoUid,
    },
    {
      id: 'pool_azithral_500',
      medicineName: 'Azithral 500 Tablet',
      composition: 'Azithromycin IP',
      strength: '500 mg',
      participatingCount: 6,
      thresholdCount: 5,
      totalAggregatedQty: 480,
      status: 'approved',
      baselineUnitPrice: 92.0,
      bestQuotePrice: 82.5,
      bestSupplierName: mewar.name,
      quotesSummary: [
        `${mewar.name} · ₹82.50/strip · Approved (Demo)`,
      ],
      isPublic: true,
      ownerId: demoUid,
    },
  ];

  // 5 pool requests covering all supported statuses: queued_private, aggregated_rfq, approved, declined, delivered.
  const poolRequests: PoolRequest[] = [
    {
      id: 'pr_1',
      pharmacyId: demoUid,
      ownerId: demoUid,
      poolId: 'pool_dolo_650',
      medicineName: 'Dolo 650 Tablet',
      composition: 'Paracetamol IP 650mg',
      quantity: 120,
      maxUnitPrice: 23.5,
      status: 'aggregated_rfq',
    },
    {
      id: 'pr_2',
      pharmacyId: demoUid,
      ownerId: demoUid,
      poolId: 'pool_pan_d',
      medicineName: 'Pan-D Capsule PR',
      composition: 'Pantoprazole 40mg + Domperidone 30mg',
      quantity: 45,
      maxUnitPrice: 142.0,
      status: 'queued_private',
    },
    {
      id: 'pr_3',
      pharmacyId: demoUid,
      ownerId: demoUid,
      poolId: 'pool_azithral_500',
      medicineName: 'Azithral 500 Tablet',
      composition: 'Azithromycin IP 500mg',
      quantity: 60,
      maxUnitPrice: 86.0,
      status: 'approved',
    },
    {
      id: 'pr_4',
      pharmacyId: demoUid,
      ownerId: demoUid,
      poolId: 'pool_telma_40',
      medicineName: 'Telma 40 Tablet',
      composition: 'Telmisartan IP 40mg',
      quantity: 40,
      maxUnitPrice: 125.0,
      status: 'declined',
    },
    {
      id: 'pr_5',
      pharmacyId: demoUid,
      ownerId: demoUid,
      poolId: 'pool_dolo_650',
      medicineName: 'Dolo 650 Tablet',
      composition: 'Paracetamol IP 650mg',
      quantity: 80,
      maxUnitPrice: 22.8,
      status: 'delivered',
    },
  ];

  // Expand 20 primary listings directly from `medicines` + 75 compact partner listings = 95 total (< 120 live cap).
  const ownPublicListings: PublicAvailabilityItem[] = medicines
    .filter((m) => m.patientVisible)
    .map((m) => ({
      id: `pub_own_${m.id}`,
      pharmacyId: primaryStore.id,
      ownerId: primaryStore.ownerId,
      storeName: primaryStore.name,
      locality: primaryStore.locality,
      city: primaryStore.city,
      address: `${primaryStore.locality}, ${primaryStore.city}`,
      pinCode: primaryStore.pinCode,
      latitude: primaryStore.latitude,
      longitude: primaryStore.longitude,
      timings: primaryStore.timings,
      contactPhone: primaryStore.phone,
      brandName: m.brandName,
      composition: m.composition,
      strength: m.strength,
      dosageForm: m.dosageForm,
      mrp: m.mrp,
      inStock: m.totalQty > 0,
      alternatives: [],
      lastVerifiedAt: m.lastVerifiedAt,
      isPublic: true,
    }));

  const partnerPublicListings: PublicAvailabilityItem[] = PARTNER_LISTING_SPECS.map((spec, idx) => {
    const store = getDemoPharmacyById(spec.pharmacyId);
    if (!store) {
      throw new Error(`Unknown demo pharmacy ID: ${spec.pharmacyId}`);
    }
    const cat = requireCatalogue(spec.barcode);
    const stamp = `${addDaysIso(-spec.daysAgo)} ${spec.timeLabel || (spec.daysAgo === 0 ? '10:30' : '16:15')}`;
    return {
      id: `pub_partner_${idx + 1}`,
      pharmacyId: store.id,
      ownerId: store.ownerId,
      storeName: store.name,
      locality: store.locality,
      city: store.city,
      address: `${store.locality}, ${store.city}`,
      pinCode: store.pinCode,
      latitude: store.latitude,
      longitude: store.longitude,
      timings: store.timings,
      contactPhone: store.phone,
      brandName: cat.brandName,
      composition: cat.composition,
      strength: cat.strength,
      dosageForm: cat.dosageForm,
      mrp: spec.mrpOverride ?? cat.mrp,
      inStock: spec.inStock,
      alternatives: [],
      lastVerifiedAt: stamp,
      isPublic: true,
    };
  });

  // Sanity reference to keep catalogue import visibly bound (all 20 primary meds exist in CENTRAL_MEDICINE_CATALOGUE)
  void CENTRAL_MEDICINE_CATALOGUE.length;
  void medMetaMap.size;

  const publicAvailability: PublicAvailabilityItem[] = [
    ...ownPublicListings,
    ...partnerPublicListings,
  ];

  const deliveryFeedback: DeliveryFeedbackRecord[] = [
    {
      id: `${demoUid}__so_1`,
      pharmacyId: demoUid,
      supplierId: mewar.id,
      orderId: 'so_1',
      submitterId: demoUid,
      submittedAt: `${addDaysIso(-1)} 16:40`,
      outcome: 'on_time',
      issueCategories: [],
      note: 'All strips sealed with clear batch expiry (Demo).',
      reviewStatus: 'confirmed',
      reviewerId: 'demo_reviewer',
      reviewedAt: `${addDaysIso(-1)} 18:05`,
      reviewReason: 'Matched against dispatch slip (Demo only).',
      isDemo: true,
    },
    {
      id: `${demoUid}__so_3`,
      pharmacyId: demoUid,
      supplierId: rathore.id,
      orderId: 'so_3',
      submitterId: demoUid,
      submittedAt: `${addDaysIso(-5)} 14:20`,
      outcome: 'received_with_issues',
      issueCategories: ['damaged_packaging'],
      note: '3 strips arrived with damaged outer cartons (Demo).',
      reviewStatus: 'pending',
      isDemo: true,
    },
    {
      id: `${demoUid}__so_4`,
      pharmacyId: demoUid,
      supplierId: suraj.id,
      orderId: 'so_4',
      submitterId: demoUid,
      submittedAt: `${addDaysIso(-4)} 11:15`,
      outcome: 'on_time',
      issueCategories: [],
      note: 'Delivered on schedule with accurate quantities (Demo).',
      reviewStatus: 'confirmed',
      reviewerId: 'demo_reviewer',
      reviewedAt: `${addDaysIso(-4)} 13:30`,
      reviewReason: 'Confirmed on-time receipt (Demo only).',
      isDemo: true,
    },
  ];
  return {
    pharmacy,
    medicines,
    batches,
    stockLogs,
    invoices,
    rescueCases,
    supplierOrders,
    deliveryFeedback,
    poolRequests,
    suppliers,
    pools,
    publicAvailability,
  };
}
