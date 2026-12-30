import { lookupCatalogueByBarcode } from './catalogue';
import { calculateClinicAvailableQty } from './clinicUtils';
import {
  DEMO_CLINIC_IDENTITY,
  DEMO_CLINIC_STAFF,
  DEMO_CLINIC_SUPPLIER_REFS,
  DEMO_SUPPLIERS,
} from './demoEcosystem';
import { addDaysIso } from './demoStore';
import type {
  ClinicBatch,
  ClinicBatchStatus,
  ClinicFormularyStatus,
  ClinicMedicine,
  ClinicMedicineCategory,
  ClinicMember,
  ClinicProfile,
  ClinicRequirement,
  ClinicStockLog,
  ClinicStorageCondition,
  ClinicSupplierOrder,
  ClinicSupplierOrderLineItem,
  ClinicSupplierReference,
  ClinicUnit,
} from '../types/clinic';

export interface DemoClinicState {
  profile: ClinicProfile;
  members: ClinicMember[];
  medicines: ClinicMedicine[];
  batches: ClinicBatch[];
  stockLogs: ClinicStockLog[];
  requirements: ClinicRequirement[];
  supplierOrders: ClinicSupplierOrder[];
  orderLineItems: Record<string, ClinicSupplierOrderLineItem[]>;
  suppliers: ClinicSupplierReference[];
}

export const DEMO_CLINIC_ID = DEMO_CLINIC_IDENTITY.id;
export const DEMO_CLINIC_OWNER_UID = DEMO_CLINIC_IDENTITY.ownerId;

interface ClinicMedSpec {
  id: string;
  barcode?: string;
  fallback?: {
    brandName: string;
    composition: string;
    strength: string;
    dosageForm: string;
    manufacturer: string;
    referenceMrp: number;
  };
  packSize: string;
  unit: ClinicUnit;
  category: ClinicMedicineCategory;
  formularyStatus: ClinicFormularyStatus;
  storageCondition: ClinicStorageCondition;
  rackLocation: string;
  minParLevel: number;
  verifiedDaysAgo: number;
  verifiedTime: string;
}

const CLINIC_MED_SPECS: readonly ClinicMedSpec[] = [
  // 21 formulations linked to CENTRAL_MEDICINE_CATALOGUE barcodes
  {
    id: 'cmed_crocin500',
    barcode: '8901234560104',
    packSize: '15 tablets/strip',
    unit: 'strip',
    category: 'essential',
    formularyStatus: 'preferred',
    storageCondition: 'room_temp',
    rackLocation: 'A-1',
    minParLevel: 30,
    verifiedDaysAgo: 0,
    verifiedTime: '09:30',
  },
  {
    id: 'cmed_dolo650',
    barcode: '8901234560012',
    packSize: '15 tablets/strip',
    unit: 'strip',
    category: 'essential',
    formularyStatus: 'preferred',
    storageCondition: 'room_temp',
    rackLocation: 'A-2',
    minParLevel: 25,
    verifiedDaysAgo: 0,
    verifiedTime: '09:40',
  },
  {
    id: 'cmed_aug625',
    barcode: '8901234560029',
    packSize: '10 tablets/strip',
    unit: 'strip',
    category: 'opd',
    formularyStatus: 'preferred',
    storageCondition: 'cool_dry',
    rackLocation: 'A-3',
    minParLevel: 20,
    verifiedDaysAgo: 1,
    verifiedTime: '15:10',
  },
  {
    id: 'cmed_azithral',
    barcode: '8901234560067',
    packSize: '5 tablets/strip',
    unit: 'strip',
    category: 'opd',
    formularyStatus: 'preferred',
    storageCondition: 'cool_dry',
    rackLocation: 'A-4',
    minParLevel: 15,
    verifiedDaysAgo: 0,
    verifiedTime: '10:05',
  },
  {
    id: 'cmed_pand',
    barcode: '8901234560036',
    packSize: '15 capsules/strip',
    unit: 'strip',
    category: 'opd',
    formularyStatus: 'preferred',
    storageCondition: 'room_temp',
    rackLocation: 'B-1',
    minParLevel: 18,
    verifiedDaysAgo: 1,
    verifiedTime: '14:20',
  },
  {
    id: 'cmed_pantocid40',
    barcode: '8901234560180',
    packSize: '15 tablets/strip',
    unit: 'strip',
    category: 'opd',
    formularyStatus: 'preferred',
    storageCondition: 'room_temp',
    rackLocation: 'B-2',
    minParLevel: 20,
    verifiedDaysAgo: 2,
    verifiedTime: '11:30',
  },
  {
    id: 'cmed_metrogyl',
    barcode: '8901234560210',
    packSize: '15 tablets/strip',
    unit: 'strip',
    category: 'opd',
    formularyStatus: 'preferred',
    storageCondition: 'room_temp',
    rackLocation: 'B-3',
    minParLevel: 20,
    verifiedDaysAgo: 1,
    verifiedTime: '12:00',
  },
  {
    id: 'cmed_combiflam',
    barcode: '8901234560302',
    packSize: '20 tablets/strip',
    unit: 'strip',
    category: 'opd',
    formularyStatus: 'preferred',
    storageCondition: 'room_temp',
    rackLocation: 'B-4',
    minParLevel: 22,
    verifiedDaysAgo: 0,
    verifiedTime: '10:15',
  },
  {
    id: 'cmed_okacet',
    barcode: '8901234560166',
    packSize: '10 tablets/strip',
    unit: 'strip',
    category: 'opd',
    formularyStatus: 'preferred',
    storageCondition: 'cool_dry',
    rackLocation: 'B-5',
    minParLevel: 18,
    verifiedDaysAgo: 2,
    verifiedTime: '16:10',
  },
  {
    id: 'cmed_montair',
    barcode: '8901234560074',
    packSize: '15 tablets/strip',
    unit: 'strip',
    category: 'opd',
    formularyStatus: 'preferred',
    storageCondition: 'cool_dry',
    rackLocation: 'B-6',
    minParLevel: 12,
    verifiedDaysAgo: 1,
    verifiedTime: '13:45',
  },
  {
    id: 'cmed_ondem4',
    barcode: '8901234560357',
    packSize: '10 tablets/strip',
    unit: 'strip',
    category: 'emergency',
    formularyStatus: 'preferred',
    storageCondition: 'room_temp',
    rackLocation: 'E-1',
    minParLevel: 15,
    verifiedDaysAgo: 0,
    verifiedTime: '09:50',
  },
  {
    id: 'cmed_ors',
    barcode: '8901234560364',
    packSize: '1 sachet',
    unit: 'sachet',
    category: 'essential',
    formularyStatus: 'preferred',
    storageCondition: 'cool_dry',
    rackLocation: 'C-1',
    minParLevel: 40,
    verifiedDaysAgo: 0,
    verifiedTime: '09:35',
  },
  {
    id: 'cmed_met500',
    barcode: '8901234560289',
    packSize: '15 tablets/strip',
    unit: 'strip',
    category: 'opd',
    formularyStatus: 'preferred',
    storageCondition: 'room_temp',
    rackLocation: 'C-2',
    minParLevel: 25,
    verifiedDaysAgo: 0,
    verifiedTime: '10:20',
  },
  {
    id: 'cmed_telma40',
    barcode: '8901234560043',
    packSize: '15 tablets/strip',
    unit: 'strip',
    category: 'opd',
    formularyStatus: 'preferred',
    storageCondition: 'room_temp',
    rackLocation: 'C-3',
    minParLevel: 20,
    verifiedDaysAgo: 1,
    verifiedTime: '11:45',
  },
  {
    id: 'cmed_amlokind5',
    barcode: '8901234560258',
    packSize: '15 tablets/strip',
    unit: 'strip',
    category: 'essential',
    formularyStatus: 'preferred',
    storageCondition: 'room_temp',
    rackLocation: 'C-4',
    minParLevel: 20,
    verifiedDaysAgo: 1,
    verifiedTime: '12:15',
  },
  {
    id: 'cmed_atorva10',
    barcode: '8901234560234',
    packSize: '15 tablets/strip',
    unit: 'strip',
    category: 'opd',
    formularyStatus: 'preferred',
    storageCondition: 'cool_dry',
    rackLocation: 'C-5',
    minParLevel: 15,
    verifiedDaysAgo: 2,
    verifiedTime: '14:30',
  },
  {
    id: 'cmed_shelcal',
    barcode: '8901234560081',
    packSize: '15 tablets/strip',
    unit: 'strip',
    category: 'essential',
    formularyStatus: 'preferred',
    storageCondition: 'room_temp',
    rackLocation: 'C-6',
    minParLevel: 20,
    verifiedDaysAgo: 0,
    verifiedTime: '10:30',
  },
  {
    id: 'cmed_ascoril',
    barcode: '8901234560098',
    packSize: '100 ml bottle',
    unit: 'bottle',
    category: 'opd',
    formularyStatus: 'preferred',
    storageCondition: 'cool_dry',
    rackLocation: 'D-1',
    minParLevel: 12,
    verifiedDaysAgo: 1,
    verifiedTime: '16:25',
  },
  {
    id: 'cmed_betadine',
    barcode: '8901234560401',
    packSize: '100 ml bottle',
    unit: 'bottle',
    category: 'consumable',
    formularyStatus: 'preferred',
    storageCondition: 'room_temp',
    rackLocation: 'D-2',
    minParLevel: 8,
    verifiedDaysAgo: 1,
    verifiedTime: '15:00',
  },
  {
    id: 'cmed_asthalin',
    barcode: '8901234560432',
    packSize: '1 MDI canister (200 doses)',
    unit: 'unit',
    category: 'emergency',
    formularyStatus: 'preferred',
    storageCondition: 'cool_dry',
    rackLocation: 'E-2',
    minParLevel: 6,
    verifiedDaysAgo: 1,
    verifiedTime: '11:20',
  },
  {
    id: 'cmed_monocef',
    barcode: '8901234560449',
    packSize: '1 vial + diluent',
    unit: 'vial',
    category: 'injectable',
    formularyStatus: 'restricted',
    storageCondition: 'cool_dry',
    rackLocation: 'E-3',
    minParLevel: 10,
    verifiedDaysAgo: 2,
    verifiedTime: '10:40',
  },
  // 7 clinic-specific vaccines, injectables, emergency amps, and dispensary supplies
  {
    id: 'cmed_tt',
    fallback: {
      brandName: 'Tetanus Toxoid Vaccine',
      composition: 'Tetanus Toxoid (Adsorbed)',
      strength: '0.5 ml',
      dosageForm: 'Injection',
      manufacturer: 'Biological E (Demo)',
      referenceMrp: 16,
    },
    packSize: '1 ampoule',
    unit: 'ampoule',
    category: 'vaccine',
    formularyStatus: 'preferred',
    storageCondition: 'refrigerated',
    rackLocation: 'Fridge-1',
    minParLevel: 15,
    verifiedDaysAgo: 1,
    verifiedTime: '08:45',
  },
  {
    id: 'cmed_hepb',
    fallback: {
      brandName: 'Hepatitis B Vaccine Adult',
      composition: 'Recombinant HBsAg Protein',
      strength: '1 ml / 20 mcg',
      dosageForm: 'Injection',
      manufacturer: 'Serum Institute (Demo)',
      referenceMrp: 92,
    },
    packSize: '1 single-dose vial',
    unit: 'vial',
    category: 'vaccine',
    formularyStatus: 'restricted',
    storageCondition: 'refrigerated',
    rackLocation: 'Fridge-2',
    minParLevel: 10,
    verifiedDaysAgo: 2,
    verifiedTime: '09:00',
  },
  {
    id: 'cmed_ns500',
    fallback: {
      brandName: 'Normal Saline 0.9% IV',
      composition: 'Sodium Chloride IP 0.9% w/v',
      strength: '500 ml',
      dosageForm: 'IV Infusion',
      manufacturer: 'Otsuka Pharma (Demo)',
      referenceMrp: 38,
    },
    packSize: '500 ml bottle',
    unit: 'bottle',
    category: 'injectable',
    formularyStatus: 'preferred',
    storageCondition: 'room_temp',
    rackLocation: 'IV-1',
    minParLevel: 24,
    verifiedDaysAgo: 0,
    verifiedTime: '09:15',
  },
  {
    id: 'cmed_adren',
    fallback: {
      brandName: 'Adrenaline 1 mg/ml Injection',
      composition: 'Epinephrine Bitartrate IP',
      strength: '1 mg/ml',
      dosageForm: 'Injection',
      manufacturer: 'Haffkine Bio (Demo)',
      referenceMrp: 14,
    },
    packSize: '1 ml ampoule',
    unit: 'ampoule',
    category: 'emergency',
    formularyStatus: 'restricted',
    storageCondition: 'controlled',
    rackLocation: 'Crash-1',
    minParLevel: 8,
    verifiedDaysAgo: 1,
    verifiedTime: '08:30',
  },
  {
    id: 'cmed_gloves',
    fallback: {
      brandName: 'Nitrile Examination Gloves',
      composition: 'Powder-free Nitrile (Dispensary Supply)',
      strength: 'Medium',
      dosageForm: 'Consumable',
      manufacturer: 'SurgiSafe Medical (Demo)',
      referenceMrp: 320,
    },
    packSize: '100 gloves/box',
    unit: 'box',
    category: 'consumable',
    formularyStatus: 'preferred',
    storageCondition: 'cool_dry',
    rackLocation: 'S-1',
    minParLevel: 6,
    verifiedDaysAgo: 1,
    verifiedTime: '17:00',
  },
  {
    id: 'cmed_syringe',
    fallback: {
      brandName: 'Disposable Syringe 5 ml w/ Needle',
      composition: 'Sterile Polypropylene Syringe (24G)',
      strength: '5 ml',
      dosageForm: 'Consumable',
      manufacturer: 'Dispovan (Demo)',
      referenceMrp: 240,
    },
    packSize: '50 syringes/pack',
    unit: 'pack',
    category: 'consumable',
    formularyStatus: 'preferred',
    storageCondition: 'cool_dry',
    rackLocation: 'S-2',
    minParLevel: 8,
    verifiedDaysAgo: 1,
    verifiedTime: '17:10',
  },
  {
    id: 'cmed_gauze',
    fallback: {
      brandName: 'Sterile Absorbent Gauze Roll',
      composition: 'Cotton Gauze IP (Sterile Wrap)',
      strength: '10 cm x 3 m',
      dosageForm: 'Dressing',
      manufacturer: 'MedCare Linen (Demo)',
      referenceMrp: 45,
    },
    packSize: '1 roll/pack',
    unit: 'unit',
    category: 'other',
    formularyStatus: 'non_formulary',
    storageCondition: 'cool_dry',
    rackLocation: 'S-3',
    minParLevel: 15,
    verifiedDaysAgo: 3,
    verifiedTime: '16:40',
  },
];

interface ClinicBatchSpec {
  id: string;
  medicineId: string;
  batchNumber: string;
  expiryDays: number;
  quantity: number;
  costFactor: number;
  supplierIndex: 0 | 1 | 2;
  orderId?: string;
  receivedDaysAgo: number;
  department: string;
  status: ClinicBatchStatus;
  notes?: string;
  updatedDaysAgo: number;
}

/**
 * 40 Clinic batches covering all 6 ClinicBatchStatus values:
 * active, near_expiry, quarantined, expired, depleted, returned.
 * Historical expired/quarantined batches retain recorded quantity for expiry-risk
 * reporting while remaining excluded from `medicine.currentQty` via `calculateClinicAvailableQty`.
 */
const CLINIC_BATCH_SPECS: readonly ClinicBatchSpec[] = [
  // Multi-batch active + near_expiry
  { id: 'cbat_cro_1', medicineId: 'cmed_crocin500', batchNumber: 'KCR2511A', expiryDays: 240, quantity: 60, costFactor: 0.67, supplierIndex: 0, orderId: 'cord_1', receivedDaysAgo: 2, department: 'Central Dispensary', status: 'active', updatedDaysAgo: 0 },
  { id: 'cbat_cro_2', medicineId: 'cmed_crocin500', batchNumber: 'KCR2409B', expiryDays: 28, quantity: 18, costFactor: 0.65, supplierIndex: 2, receivedDaysAgo: 118, department: 'OPD', status: 'near_expiry', updatedDaysAgo: 1 },
  { id: 'cbat_dolo_1', medicineId: 'cmed_dolo650', batchNumber: 'KDL2601A', expiryDays: 310, quantity: 54, costFactor: 0.68, supplierIndex: 0, receivedDaysAgo: 14, department: 'Central Dispensary', status: 'active', updatedDaysAgo: 0 },
  { id: 'cbat_dolo_2', medicineId: 'cmed_dolo650', batchNumber: 'KDL2508C', expiryDays: 140, quantity: 26, costFactor: 0.66, supplierIndex: 2, receivedDaysAgo: 45, department: 'General OPD', status: 'active', updatedDaysAgo: 2 },
  // Antibiotics
  { id: 'cbat_aug_1', medicineId: 'cmed_aug625', batchNumber: 'KAG2504C', expiryDays: 42, quantity: 12, costFactor: 0.69, supplierIndex: 0, receivedDaysAgo: 58, department: 'Central Dispensary', status: 'near_expiry', updatedDaysAgo: 1 },
  { id: 'cbat_aug_2', medicineId: 'cmed_aug625', batchNumber: 'KAG2311D', expiryDays: -34, quantity: 0, costFactor: 0.68, supplierIndex: 0, receivedDaysAgo: 240, department: 'Central Dispensary', status: 'depleted', notes: 'Fully dispensed prior to expiry.', updatedDaysAgo: 35 },
  { id: 'cbat_azi_1', medicineId: 'cmed_azithral', batchNumber: 'KAZ2512R', expiryDays: 195, quantity: 26, costFactor: 0.68, supplierIndex: 1, orderId: 'cord_4', receivedDaysAgo: 9, department: 'Central Dispensary', status: 'active', updatedDaysAgo: 0 },
  // Gastro
  { id: 'cbat_pand_1', medicineId: 'cmed_pand', batchNumber: 'KPD2410B', expiryDays: 52, quantity: 10, costFactor: 0.69, supplierIndex: 2, receivedDaysAgo: 42, department: 'General OPD', status: 'near_expiry', updatedDaysAgo: 1 },
  { id: 'cbat_pand_ret', medicineId: 'cmed_pand', batchNumber: 'KPD2301R', expiryDays: -22, quantity: 0, costFactor: 0.68, supplierIndex: 2, receivedDaysAgo: 230, department: 'Central Dispensary', status: 'returned', notes: 'Returned to Suraj Generic Co-operative (Demo) against credit note.', updatedDaysAgo: 6 },
  { id: 'cbat_ptc_1', medicineId: 'cmed_pantocid40', batchNumber: 'KPT2510A', expiryDays: 265, quantity: 34, costFactor: 0.67, supplierIndex: 1, receivedDaysAgo: 16, department: 'Central Dispensary', status: 'active', updatedDaysAgo: 2 },
  { id: 'cbat_ptc_exp', medicineId: 'cmed_pantocid40', batchNumber: 'KPT2401E', expiryDays: -12, quantity: 5, costFactor: 0.66, supplierIndex: 1, receivedDaysAgo: 198, department: 'Central Dispensary', status: 'expired', notes: 'Segregated pending return/write-off review.', updatedDaysAgo: 2 },
  { id: 'cbat_metr_1', medicineId: 'cmed_metrogyl', batchNumber: 'KMT2508K', expiryDays: 225, quantity: 36, costFactor: 0.64, supplierIndex: 2, receivedDaysAgo: 20, department: 'General OPD', status: 'active', updatedDaysAgo: 1 },
  // Analgesic & allergy
  { id: 'cbat_cmb_1', medicineId: 'cmed_combiflam', batchNumber: 'KCM2506L', expiryDays: 190, quantity: 40, costFactor: 0.66, supplierIndex: 0, receivedDaysAgo: 18, department: 'Central Dispensary', status: 'active', updatedDaysAgo: 0 },
  { id: 'cbat_okc_1', medicineId: 'cmed_okacet', batchNumber: 'KOK2505N', expiryDays: 275, quantity: 30, costFactor: 0.65, supplierIndex: 1, receivedDaysAgo: 25, department: 'General OPD', status: 'active', updatedDaysAgo: 2 },
  { id: 'cbat_mnt_exp', medicineId: 'cmed_montair', batchNumber: 'KML2402X', expiryDays: -6, quantity: 8, costFactor: 0.69, supplierIndex: 0, receivedDaysAgo: 184, department: 'General OPD', status: 'expired', notes: 'Expired batch flagged for quarantine/return; excluded from available stock.', updatedDaysAgo: 1 },
  // Emergency & ORS
  { id: 'cbat_ond_1', medicineId: 'cmed_ondem4', batchNumber: 'KON2511P', expiryDays: 290, quantity: 24, costFactor: 0.68, supplierIndex: 1, receivedDaysAgo: 11, department: 'Emergency', status: 'active', updatedDaysAgo: 0 },
  { id: 'cbat_ors_1', medicineId: 'cmed_ors', batchNumber: 'KOR2507D', expiryDays: 315, quantity: 60, costFactor: 0.61, supplierIndex: 2, orderId: 'cord_2', receivedDaysAgo: 14, department: 'Paediatrics', status: 'active', updatedDaysAgo: 0 },
  { id: 'cbat_ors_2', medicineId: 'cmed_ors', batchNumber: 'KOR2411Q', expiryDays: 36, quantity: 14, costFactor: 0.6, supplierIndex: 2, receivedDaysAgo: 90, department: 'Central Dispensary', status: 'near_expiry', updatedDaysAgo: 3 },
  // Chronic care
  { id: 'cbat_met_1', medicineId: 'cmed_met500', batchNumber: 'KMS2509K', expiryDays: 270, quantity: 42, costFactor: 0.63, supplierIndex: 0, receivedDaysAgo: 18, department: 'Chronic Care', status: 'active', updatedDaysAgo: 0 },
  { id: 'cbat_met_2', medicineId: 'cmed_met500', batchNumber: 'KMS2502M', expiryDays: 110, quantity: 16, costFactor: 0.62, supplierIndex: 2, receivedDaysAgo: 62, department: 'Chronic Care', status: 'active', updatedDaysAgo: 4 },
  { id: 'cbat_tel_1', medicineId: 'cmed_telma40', batchNumber: 'KTL2508A', expiryDays: 255, quantity: 32, costFactor: 0.69, supplierIndex: 0, orderId: 'cord_7', receivedDaysAgo: 28, department: 'Chronic Care', status: 'active', updatedDaysAgo: 1 },
  { id: 'cbat_aml_1', medicineId: 'cmed_amlokind5', batchNumber: 'KAM2510B', expiryDays: 295, quantity: 38, costFactor: 0.62, supplierIndex: 2, receivedDaysAgo: 15, department: 'Chronic Care', status: 'active', updatedDaysAgo: 1 },
  { id: 'cbat_ato_1', medicineId: 'cmed_atorva10', batchNumber: 'KAT2509C', expiryDays: 16, quantity: 11, costFactor: 0.66, supplierIndex: 0, receivedDaysAgo: 112, department: 'Chronic Care', status: 'near_expiry', updatedDaysAgo: 2 },
  { id: 'cbat_shl_1', medicineId: 'cmed_shelcal', batchNumber: 'KSH2510M', expiryDays: 330, quantity: 35, costFactor: 0.68, supplierIndex: 1, receivedDaysAgo: 12, department: 'Maternal Care', status: 'active', updatedDaysAgo: 0 },
  { id: 'cbat_shl_2', medicineId: 'cmed_shelcal', batchNumber: 'KSH2406S', expiryDays: 70, quantity: 10, costFactor: 0.67, supplierIndex: 2, receivedDaysAgo: 80, department: 'Central Dispensary', status: 'near_expiry', updatedDaysAgo: 5 },
  // Syrup, antiseptic, inhaler, injectable
  { id: 'cbat_asc_1', medicineId: 'cmed_ascoril', batchNumber: 'KAS2506E', expiryDays: 175, quantity: 18, costFactor: 0.68, supplierIndex: 1, receivedDaysAgo: 22, department: 'General OPD', status: 'active', updatedDaysAgo: 1 },
  { id: 'cbat_bet_1', medicineId: 'cmed_betadine', batchNumber: 'KBT2507F', expiryDays: 340, quantity: 14, costFactor: 0.66, supplierIndex: 0, receivedDaysAgo: 19, department: 'Dressing Room', status: 'active', updatedDaysAgo: 1 },
  { id: 'cbat_ast_1', medicineId: 'cmed_asthalin', batchNumber: 'KAH2509G', expiryDays: 215, quantity: 5, costFactor: 0.72, supplierIndex: 1, receivedDaysAgo: 31, department: 'Emergency', status: 'active', updatedDaysAgo: 1 }, // low stock (< 6)
  { id: 'cbat_mon_dep', medicineId: 'cmed_monocef', batchNumber: 'KMC2408H', expiryDays: 60, quantity: 0, costFactor: 0.7, supplierIndex: 0, receivedDaysAgo: 95, department: 'Emergency', status: 'depleted', notes: 'Last vial issued to Minor OT; urgent reorder submitted.', updatedDaysAgo: 3 }, // OOS
  // Vaccines (refrigerated)
  { id: 'cbat_tt_1', medicineId: 'cmed_tt', batchNumber: 'KTT2501E', expiryDays: 19, quantity: 9, costFactor: 0.66, supplierIndex: 1, receivedDaysAgo: 45, department: 'Immunisation', status: 'near_expiry', updatedDaysAgo: 1 }, // low stock (< 15)
  { id: 'cbat_tt_q', medicineId: 'cmed_tt', batchNumber: 'KTT2304Z', expiryDays: -8, quantity: 3, costFactor: 0.63, supplierIndex: 2, receivedDaysAgo: 210, department: 'Immunisation', status: 'quarantined', notes: 'Quarantined in Fridge-1 top tray pending formal write-off.', updatedDaysAgo: 2 },
  { id: 'cbat_hpb_1', medicineId: 'cmed_hepb', batchNumber: 'KHB2510J', expiryDays: 250, quantity: 16, costFactor: 0.71, supplierIndex: 0, receivedDaysAgo: 21, department: 'Immunisation', status: 'active', updatedDaysAgo: 2 },
  { id: 'cbat_hpb_q', medicineId: 'cmed_hepb', batchNumber: 'KHB2411Q', expiryDays: 40, quantity: 2, costFactor: 0.7, supplierIndex: 0, receivedDaysAgo: 88, department: 'Immunisation', status: 'quarantined', notes: 'Cold-chain excursion noted; awaiting QA review (Demo).', updatedDaysAgo: 3 },
  // IV Fluids & Crash Cart
  { id: 'cbat_ns_1', medicineId: 'cmed_ns500', batchNumber: 'KNS2511V', expiryDays: 390, quantity: 40, costFactor: 0.62, supplierIndex: 2, orderId: 'cord_7', receivedDaysAgo: 28, department: 'Minor OT', status: 'active', updatedDaysAgo: 0 },
  { id: 'cbat_ns_2', medicineId: 'cmed_ns500', batchNumber: 'KNS2503W', expiryDays: 150, quantity: 12, costFactor: 0.6, supplierIndex: 0, receivedDaysAgo: 70, department: 'Emergency', status: 'active', updatedDaysAgo: 4 },
  { id: 'cbat_adr_1', medicineId: 'cmed_adren', batchNumber: 'KAD2505U', expiryDays: 165, quantity: 14, costFactor: 0.64, supplierIndex: 0, receivedDaysAgo: 30, department: 'Emergency', status: 'active', updatedDaysAgo: 1 },
  // Consumables & Supplies
  { id: 'cbat_glv_1', medicineId: 'cmed_gloves', batchNumber: 'KGL2508B', expiryDays: 520, quantity: 12, costFactor: 0.68, supplierIndex: 2, receivedDaysAgo: 17, department: 'Dressing Room', status: 'active', updatedDaysAgo: 1 },
  { id: 'cbat_syr_1', medicineId: 'cmed_syringe', batchNumber: 'KSY2507C', expiryDays: 610, quantity: 15, costFactor: 0.65, supplierIndex: 0, receivedDaysAgo: 17, department: 'Immunisation', status: 'active', updatedDaysAgo: 1 },
  { id: 'cbat_syr_ret', medicineId: 'cmed_syringe', batchNumber: 'KSY2401R', expiryDays: 120, quantity: 0, costFactor: 0.65, supplierIndex: 0, receivedDaysAgo: 140, department: 'Central Dispensary', status: 'returned', notes: 'Damaged outer carton returned to Rathore Meditech (Demo).', updatedDaysAgo: 18 },
  { id: 'cbat_gz_1', medicineId: 'cmed_gauze', batchNumber: 'KGZ2504G', expiryDays: 420, quantity: 8, costFactor: 0.67, supplierIndex: 1, receivedDaysAgo: 35, department: 'Dressing Room', status: 'active', updatedDaysAgo: 3 }, // low stock (< 15)
];

/**
 * Isolated Clinic Demo dataset for the shared Kesariyapur (Demo), Rajasthan ecosystem.
 * Contains ZERO Firebase imports, ZERO Firestore writes, and ZERO patient records.
 */
export function createInitialDemoClinicState(): DemoClinicState {
  const owner = DEMO_CLINIC_STAFF[0];
  const pharmacist = DEMO_CLINIC_STAFF[1];
  const nurse = DEMO_CLINIC_STAFF[2];
  const doctor = DEMO_CLINIC_STAFF[3];

  const rathore = DEMO_SUPPLIERS[0];
  const mewar = DEMO_SUPPLIERS[1];
  const suraj = DEMO_SUPPLIERS[2];

  const stamp = (daysAgo: number, time = '09:30') => `${addDaysIso(-daysAgo)} ${time}`;

  const profile: ClinicProfile = {
    id: DEMO_CLINIC_ID,
    ownerId: DEMO_CLINIC_OWNER_UID,
    name: DEMO_CLINIC_IDENTITY.name,
    clinicType: DEMO_CLINIC_IDENTITY.clinicType,
    specialty: DEMO_CLINIC_IDENTITY.specialty,
    registrationNo: DEMO_CLINIC_IDENTITY.registrationNo,
    gstExempt: DEMO_CLINIC_IDENTITY.gstExempt,
    address: `${DEMO_CLINIC_IDENTITY.address}, ${DEMO_CLINIC_IDENTITY.locality}`,
    city: DEMO_CLINIC_IDENTITY.city,
    state: DEMO_CLINIC_IDENTITY.state,
    pinCode: DEMO_CLINIC_IDENTITY.pinCode,
    phone: DEMO_CLINIC_IDENTITY.phone,
    email: DEMO_CLINIC_IDENTITY.email,
    language: 'en',
    notificationsEnabled: true,
    expiryAlertDays: 90,
    lowStockDefault: 12,
    registrationStatus: DEMO_CLINIC_IDENTITY.registrationStatus,
    createdAt: stamp(150, '10:00'),
    updatedAt: stamp(0, '09:30'),
  };

  // All 5 shared Clinic staff members (includes inactive `staff` Deepak Sen)
  const members: ClinicMember[] = DEMO_CLINIC_STAFF.map((m, idx) => ({
    ...m,
    permissions: [...m.permissions],
    createdAt: stamp(150 - idx * 20, '09:30'),
    updatedAt: stamp(idx + 1, '14:00'),
  }));

  // Resolve master data from CENTRAL_MEDICINE_CATALOGUE wherever barcodes match
  const resolvedMeta = new Map<
    string,
    {
      brandName: string;
      composition: string;
      strength: string;
      dosageForm: string;
      manufacturer: string;
      barcode?: string;
      referenceMrp: number;
    }
  >();

  for (const spec of CLINIC_MED_SPECS) {
    if (spec.barcode) {
      const cat = lookupCatalogueByBarcode(spec.barcode);
      if (!cat) {
        throw new Error(`Missing catalogue barcode in demoClinicData: ${spec.barcode}`);
      }
      resolvedMeta.set(spec.id, {
        brandName: cat.brandName,
        composition: cat.composition,
        strength: cat.strength,
        dosageForm: cat.dosageForm,
        manufacturer: cat.manufacturer,
        barcode: cat.barcode,
        referenceMrp: cat.mrp,
      });
    } else if (spec.fallback) {
      resolvedMeta.set(spec.id, { ...spec.fallback });
    } else {
      throw new Error(`Clinic medicine spec missing barcode and fallback: ${spec.id}`);
    }
  }

  const batches: ClinicBatch[] = CLINIC_BATCH_SPECS.map((spec) => {
    const meta = resolvedMeta.get(spec.medicineId)!;
    const sup = DEMO_SUPPLIERS[spec.supplierIndex];
    return {
      id: spec.id,
      clinicId: DEMO_CLINIC_ID,
      ownerId: DEMO_CLINIC_OWNER_UID,
      medicineId: spec.medicineId,
      brandName: meta.brandName,
      batchNumber: spec.batchNumber,
      expiryDate: addDaysIso(spec.expiryDays),
      quantity: spec.quantity,
      unitCost: Math.round(meta.referenceMrp * spec.costFactor * 100) / 100,
      mrp: meta.referenceMrp,
      supplierId: sup.id,
      supplierName: sup.name,
      ...(spec.orderId ? { orderId: spec.orderId } : {}),
      receivedDate: addDaysIso(-spec.receivedDaysAgo),
      department: spec.department,
      status: spec.status,
      ...(spec.notes ? { notes: spec.notes } : {}),
      createdAt: stamp(spec.receivedDaysAgo, '11:00'),
      updatedAt: stamp(spec.updatedDaysAgo, '15:30'),
    };
  });

  // Authoritative available stock calculation excludes expired, quarantined, depleted, returned.
  const medicines: ClinicMedicine[] = CLINIC_MED_SPECS.map((spec) => {
    const meta = resolvedMeta.get(spec.id)!;
    const verifiedAt = stamp(spec.verifiedDaysAgo, spec.verifiedTime);
    return {
      id: spec.id,
      clinicId: DEMO_CLINIC_ID,
      ownerId: DEMO_CLINIC_OWNER_UID,
      brandName: meta.brandName,
      composition: meta.composition,
      strength: meta.strength,
      dosageForm: meta.dosageForm,
      packSize: spec.packSize,
      manufacturer: meta.manufacturer,
      ...(meta.barcode ? { barcode: meta.barcode } : {}),
      unit: spec.unit,
      category: spec.category,
      formularyStatus: spec.formularyStatus,
      storageCondition: spec.storageCondition,
      rackLocation: spec.rackLocation,
      minParLevel: spec.minParLevel,
      currentQty: calculateClinicAvailableQty(batches, spec.id),
      referenceMrp: meta.referenceMrp,
      lastVerifiedAt: verifiedAt,
      createdAt: stamp(30, '10:00'),
      updatedAt: verifiedAt,
    };
  });

  const medById = new Map(medicines.map((m) => [m.id, m]));
  const batchById = new Map(batches.map((b) => [b.id, b]));

  const makeLog = (
    id: string,
    medicineId: string,
    batchId: string,
    actionType: ClinicStockLog['actionType'],
    deltaQty: number,
    quantityAfter: number,
    department: string,
    reason: string,
    actor: ClinicMember,
    createdAt: string,
    refs?: { referenceOrderId?: string; referenceRequirementId?: string }
  ): ClinicStockLog => {
    const med = medById.get(medicineId)!;
    const bat = batchById.get(batchId)!;
    return {
      id,
      clinicId: DEMO_CLINIC_ID,
      ownerId: DEMO_CLINIC_OWNER_UID,
      medicineId,
      batchId,
      brandName: med.brandName,
      batchNumber: bat.batchNumber,
      actionType,
      deltaQty,
      quantityAfter,
      department,
      ...(refs?.referenceOrderId ? { referenceOrderId: refs.referenceOrderId } : {}),
      ...(refs?.referenceRequirementId ? { referenceRequirementId: refs.referenceRequirementId } : {}),
      reason,
      performedByUid: actor.uid,
      performedByName: actor.name,
      createdAt,
    };
  };

  // 24 append-only audit logs covering all 8 ClinicStockActionType values
  const stockLogs: ClinicStockLog[] = [
    makeLog('clog_1', 'cmed_crocin500', 'cbat_cro_1', 'receive', 60, 78, 'Central Dispensary', 'Received against PO-KSR-102 (Demo)', pharmacist, stamp(2, '11:15'), { referenceOrderId: 'cord_1' }),
    makeLog('clog_2', 'cmed_dolo650', 'cbat_dolo_1', 'receive', 54, 80, 'Central Dispensary', 'Routine replenishment from Rathore Meditech (Demo)', pharmacist, stamp(14, '10:30')),
    makeLog('clog_3', 'cmed_ors', 'cbat_ors_1', 'receive', 60, 74, 'Paediatrics', 'Received full order PO-KSR-098 (Demo)', pharmacist, stamp(14, '14:20'), { referenceOrderId: 'cord_2', referenceRequirementId: 'creq_4' }),
    makeLog('clog_4', 'cmed_azithral', 'cbat_azi_1', 'receive', 26, 26, 'Central Dispensary', 'Partial receipt on PO-KSR-099; 4 strips short (Demo)', pharmacist, stamp(9, '12:40'), { referenceOrderId: 'cord_4' }),
    makeLog('clog_5', 'cmed_telma40', 'cbat_tel_1', 'receive', 32, 32, 'Chronic Care', 'Received against PO-KSR-094 (Demo)', pharmacist, stamp(28, '11:00'), { referenceOrderId: 'cord_7', referenceRequirementId: 'creq_9' }),
    makeLog('clog_6', 'cmed_ns500', 'cbat_ns_1', 'receive', 40, 52, 'Minor OT', 'Received against PO-KSR-094 (Demo)', pharmacist, stamp(28, '11:05'), { referenceOrderId: 'cord_7' }),
    makeLog('clog_7', 'cmed_aug625', 'cbat_aug_1', 'dispense', -6, 12, 'General OPD', 'Issued for routine OPD dispensary tray', nurse, stamp(1, '13:10')),
    makeLog('clog_8', 'cmed_ors', 'cbat_ors_1', 'dispense', -8, 66, 'Paediatrics', 'Paediatric hydration station issue', nurse, stamp(0, '09:45')),
    makeLog('clog_9', 'cmed_combiflam', 'cbat_cmb_1', 'dispense', -5, 40, 'General OPD', 'Morning OPD dispensary consumption', nurse, stamp(0, '10:20')),
    makeLog('clog_10', 'cmed_monocef', 'cbat_mon_dep', 'dispense', -3, 0, 'Minor OT', 'Last vials issued to Minor OT procedure tray', doctor, stamp(3, '16:15')),
    makeLog('clog_11', 'cmed_met500', 'cbat_met_1', 'dispense', -4, 58, 'Chronic Care', 'Weekly chronic care clinic issue', nurse, stamp(2, '12:30')),
    makeLog('clog_12', 'cmed_crocin500', 'cbat_cro_2', 'transfer_in', 10, 78, 'Central Dispensary', 'Consolidated from Sub-Centre outreach kit (Demo)', pharmacist, stamp(4, '15:00')),
    makeLog('clog_13', 'cmed_shelcal', 'cbat_shl_1', 'transfer_out', -5, 45, 'Maternal Care', 'Transferred to mobile antenatal outreach kit (Demo)', nurse, stamp(1, '14:40')),
    makeLog('clog_14', 'cmed_betadine', 'cbat_bet_1', 'transfer_out', -2, 14, 'Dressing Room', 'Issued to Dressing Room trolley', nurse, stamp(2, '09:50')),
    makeLog('clog_15', 'cmed_gloves', 'cbat_glv_1', 'transfer_in', 3, 12, 'Dressing Room', 'Returned unopened boxes from outreach camp (Demo)', pharmacist, stamp(5, '16:20')),
    makeLog('clog_16', 'cmed_pand', 'cbat_pand_ret', 'return', -12, 10, 'Central Dispensary', 'Expired strips returned to Suraj Generic Co-operative (Demo)', pharmacist, stamp(6, '11:50')),
    makeLog('clog_17', 'cmed_syringe', 'cbat_syr_ret', 'return', -4, 15, 'Central Dispensary', 'Damaged outer carton returned to Rathore Meditech (Demo)', pharmacist, stamp(18, '15:30')),
    makeLog('clog_18', 'cmed_ascoril', 'cbat_asc_1', 'damage', -2, 18, 'General OPD', '2 syrup bottles cracked during shelf restocking', pharmacist, stamp(3, '17:10')),
    makeLog('clog_19', 'cmed_gauze', 'cbat_gz_1', 'damage', -1, 8, 'Dressing Room', 'Outer sterile wrap torn during inspection', nurse, stamp(4, '10:05')),
    makeLog('clog_20', 'cmed_tt', 'cbat_tt_q', 'expiry_writeoff', -2, 9, 'Immunisation', 'Partial ampoule write-off; 3 remaining quarantined in Fridge-1', owner, stamp(2, '15:40')),
    makeLog('clog_21', 'cmed_pantocid40', 'cbat_ptc_exp', 'expiry_writeoff', -1, 34, 'Central Dispensary', '1 strip logged as expired loss; 5 remaining segregated', owner, stamp(2, '15:55')),
    makeLog('clog_22', 'cmed_azithral', 'cbat_azi_1', 'correction', -2, 26, 'Central Dispensary', 'Physical shelf cycle-count reconciliation', pharmacist, stamp(5, '17:30')),
    makeLog('clog_23', 'cmed_atorva10', 'cbat_ato_1', 'correction', 1, 11, 'Chronic Care', 'Cycle-count adjustment after unopened strip found', pharmacist, stamp(2, '16:45')),
    makeLog('clog_24', 'cmed_adren', 'cbat_adr_1', 'dispense', -1, 14, 'Emergency', 'Crash-cart stock replacement check', doctor, stamp(1, '08:40')),
  ];

  // 9 internal department requisitions (NO patient records or prescriptions)
  // Covers all 6 ClinicRequirementStatus values: draft, submitted, approved, ordered (incl. partial fulfilment), fulfilled, cancelled.
  const requirements: ClinicRequirement[] = [
    {
      id: 'creq_1',
      clinicId: DEMO_CLINIC_ID,
      ownerId: DEMO_CLINIC_OWNER_UID,
      medicineId: 'cmed_monocef',
      medicineName: medById.get('cmed_monocef')!.brandName,
      composition: medById.get('cmed_monocef')!.composition,
      strength: medById.get('cmed_monocef')!.strength,
      unit: 'vial',
      department: 'Emergency',
      requestedQty: 25,
      urgency: 'urgent',
      requiredByDate: addDaysIso(2),
      status: 'submitted',
      requestedByUid: nurse.uid,
      requestedByName: nurse.name,
      notes: 'Emergency injectable tray depleted after Minor OT consumption.',
      createdAt: stamp(1, '10:00'),
      updatedAt: stamp(1, '10:00'),
    },
    {
      id: 'creq_2',
      clinicId: DEMO_CLINIC_ID,
      ownerId: DEMO_CLINIC_OWNER_UID,
      medicineId: 'cmed_tt',
      medicineName: medById.get('cmed_tt')!.brandName,
      composition: medById.get('cmed_tt')!.composition,
      strength: medById.get('cmed_tt')!.strength,
      unit: 'ampoule',
      department: 'Immunisation',
      requestedQty: 30,
      approvedQty: 30,
      urgency: 'priority',
      requiredByDate: addDaysIso(4),
      status: 'approved',
      requestedByUid: nurse.uid,
      requestedByName: nurse.name,
      approvedByUid: owner.uid,
      notes: 'Cold-chain transport box required at delivery.',
      createdAt: stamp(2, '09:15'),
      updatedAt: stamp(1, '11:20'),
    },
    {
      id: 'creq_3',
      clinicId: DEMO_CLINIC_ID,
      ownerId: DEMO_CLINIC_OWNER_UID,
      medicineId: 'cmed_aug625',
      medicineName: medById.get('cmed_aug625')!.brandName,
      composition: medById.get('cmed_aug625')!.composition,
      strength: medById.get('cmed_aug625')!.strength,
      unit: 'strip',
      department: 'General OPD',
      requestedQty: 40,
      approvedQty: 40,
      fulfilledQty: 12,
      urgency: 'routine',
      requiredByDate: addDaysIso(6),
      status: 'ordered',
      requestedByUid: pharmacist.uid,
      requestedByName: pharmacist.name,
      approvedByUid: owner.uid,
      linkedOrderId: 'cord_1',
      notes: 'Partially fulfilled (12/40 received); balance on PO-KSR-102.',
      createdAt: stamp(5, '10:00'),
      updatedAt: stamp(2, '11:30'),
    },
    {
      id: 'creq_4',
      clinicId: DEMO_CLINIC_ID,
      ownerId: DEMO_CLINIC_OWNER_UID,
      medicineId: 'cmed_ors',
      medicineName: medById.get('cmed_ors')!.brandName,
      composition: medById.get('cmed_ors')!.composition,
      strength: medById.get('cmed_ors')!.strength,
      unit: 'sachet',
      department: 'Paediatrics',
      requestedQty: 60,
      approvedQty: 60,
      fulfilledQty: 60,
      urgency: 'routine',
      requiredByDate: addDaysIso(-12),
      status: 'fulfilled',
      requestedByUid: doctor.uid,
      requestedByName: doctor.name,
      approvedByUid: owner.uid,
      linkedOrderId: 'cord_2',
      notes: 'Fulfilled in full via PO-KSR-098.',
      createdAt: stamp(19, '10:00'),
      updatedAt: stamp(14, '14:20'),
    },
    {
      id: 'creq_5',
      clinicId: DEMO_CLINIC_ID,
      ownerId: DEMO_CLINIC_OWNER_UID,
      medicineId: 'cmed_montair',
      medicineName: medById.get('cmed_montair')!.brandName,
      composition: medById.get('cmed_montair')!.composition,
      strength: medById.get('cmed_montair')!.strength,
      unit: 'strip',
      department: 'General OPD',
      requestedQty: 20,
      urgency: 'priority',
      requiredByDate: addDaysIso(5),
      status: 'draft',
      requestedByUid: pharmacist.uid,
      requestedByName: pharmacist.name,
      notes: 'Replacement indent for expired batch KML2402X.',
      createdAt: stamp(0, '09:55'),
      updatedAt: stamp(0, '09:55'),
    },
    {
      id: 'creq_6',
      clinicId: DEMO_CLINIC_ID,
      ownerId: DEMO_CLINIC_OWNER_UID,
      medicineId: 'cmed_asthalin',
      medicineName: medById.get('cmed_asthalin')!.brandName,
      composition: medById.get('cmed_asthalin')!.composition,
      strength: medById.get('cmed_asthalin')!.strength,
      unit: 'unit',
      department: 'Emergency',
      requestedQty: 10,
      approvedQty: 10,
      urgency: 'priority',
      requiredByDate: addDaysIso(3),
      status: 'approved',
      requestedByUid: doctor.uid,
      requestedByName: doctor.name,
      approvedByUid: owner.uid,
      notes: 'Below par level (5/6). Ready to attach to next PO.',
      createdAt: stamp(3, '12:00'),
      updatedAt: stamp(2, '14:00'),
    },
    {
      id: 'creq_7',
      clinicId: DEMO_CLINIC_ID,
      ownerId: DEMO_CLINIC_OWNER_UID,
      medicineId: 'cmed_gauze',
      medicineName: medById.get('cmed_gauze')!.brandName,
      composition: medById.get('cmed_gauze')!.composition,
      strength: medById.get('cmed_gauze')!.strength,
      unit: 'unit',
      department: 'Dressing Room',
      requestedQty: 30,
      urgency: 'routine',
      requiredByDate: addDaysIso(10),
      status: 'draft',
      requestedByUid: nurse.uid,
      requestedByName: nurse.name,
      notes: 'Monthly dressing-room restock draft.',
      createdAt: stamp(1, '16:00'),
      updatedAt: stamp(1, '16:00'),
    },
    {
      id: 'creq_8',
      clinicId: DEMO_CLINIC_ID,
      ownerId: DEMO_CLINIC_OWNER_UID,
      medicineId: 'cmed_hepb',
      medicineName: medById.get('cmed_hepb')!.brandName,
      composition: medById.get('cmed_hepb')!.composition,
      strength: medById.get('cmed_hepb')!.strength,
      unit: 'vial',
      department: 'Immunisation',
      requestedQty: 12,
      urgency: 'routine',
      requiredByDate: addDaysIso(-5),
      status: 'cancelled',
      requestedByUid: nurse.uid,
      requestedByName: nurse.name,
      notes: 'Cancelled — existing batch KHB2510J sufficient for current schedule.',
      createdAt: stamp(12, '10:30'),
      updatedAt: stamp(8, '11:45'),
    },
    {
      id: 'creq_9',
      clinicId: DEMO_CLINIC_ID,
      ownerId: DEMO_CLINIC_OWNER_UID,
      medicineId: 'cmed_telma40',
      medicineName: medById.get('cmed_telma40')!.brandName,
      composition: medById.get('cmed_telma40')!.composition,
      strength: medById.get('cmed_telma40')!.strength,
      unit: 'strip',
      department: 'Chronic Care',
      requestedQty: 32,
      approvedQty: 32,
      fulfilledQty: 32,
      urgency: 'routine',
      requiredByDate: addDaysIso(-26),
      status: 'fulfilled',
      requestedByUid: doctor.uid,
      requestedByName: doctor.name,
      approvedByUid: owner.uid,
      linkedOrderId: 'cord_7',
      notes: 'Delivered in full on PO-KSR-094.',
      createdAt: stamp(34, '09:30'),
      updatedAt: stamp(28, '11:00'),
    },
  ];

  // 15 purchase order line items across 7 orders (only the 3 shared DEMO_SUPPLIERS)
  const makeLine = (
    id: string,
    orderId: string,
    medicineId: string,
    orderedQty: number,
    receivedQty: number,
    unitCost: number,
    createdAt: string,
    updatedAt: string
  ): ClinicSupplierOrderLineItem => {
    const med = medById.get(medicineId)!;
    return {
      id,
      clinicId: DEMO_CLINIC_ID,
      ownerId: DEMO_CLINIC_OWNER_UID,
      orderId,
      medicineId,
      medicineName: med.brandName,
      strength: med.strength,
      unit: med.unit,
      orderedQty,
      receivedQty,
      unitCost,
      createdAt,
      updatedAt,
    };
  };

  const orderLineItems: Record<string, ClinicSupplierOrderLineItem[]> = {
    cord_1: [
      makeLine('cline_1', 'cord_1', 'cmed_crocin500', 60, 60, 13.74, stamp(5, '11:00'), stamp(2, '11:15')),
      makeLine('cline_2', 'cord_1', 'cmed_aug625', 40, 12, 139.18, stamp(5, '11:00'), stamp(2, '11:15')),
      makeLine('cline_3', 'cord_1', 'cmed_combiflam', 25, 0, 30.36, stamp(5, '11:00'), stamp(2, '11:15')),
    ],
    cord_2: [
      makeLine('cline_4', 'cord_2', 'cmed_ors', 60, 60, 13.42, stamp(18, '10:30'), stamp(14, '14:20')),
      makeLine('cline_5', 'cord_2', 'cmed_metrogyl', 20, 20, 15.68, stamp(18, '10:30'), stamp(14, '14:20')),
    ],
    cord_3: [
      makeLine('cline_6', 'cord_3', 'cmed_pand', 20, 0, 144.9, stamp(1, '12:00'), stamp(1, '12:00')),
      makeLine('cline_7', 'cord_3', 'cmed_shelcal', 24, 0, 98.12, stamp(1, '12:00'), stamp(1, '12:00')),
    ],
    cord_4: [
      makeLine('cline_8', 'cord_4', 'cmed_azithral', 30, 26, 89.69, stamp(11, '09:45'), stamp(9, '12:40')),
      makeLine('cline_9', 'cord_4', 'cmed_okacet', 20, 20, 13.65, stamp(11, '09:45'), stamp(9, '12:40')),
    ],
    cord_5: [
      makeLine('cline_10', 'cord_5', 'cmed_monocef', 25, 0, 47.6, stamp(0, '10:10'), stamp(0, '10:10')),
      makeLine('cline_11', 'cord_5', 'cmed_adren', 12, 0, 8.96, stamp(0, '10:10'), stamp(0, '10:10')),
    ],
    cord_6: [
      makeLine('cline_12', 'cord_6', 'cmed_gloves', 6, 0, 217.6, stamp(16, '14:00'), stamp(13, '11:20')),
      makeLine('cline_13', 'cord_6', 'cmed_syringe', 8, 0, 156.0, stamp(16, '14:00'), stamp(13, '11:20')),
    ],
    cord_7: [
      makeLine('cline_14', 'cord_7', 'cmed_telma40', 32, 32, 135.59, stamp(33, '10:00'), stamp(28, '11:00')),
      makeLine('cline_15', 'cord_7', 'cmed_ns500', 40, 40, 23.56, stamp(33, '10:00'), stamp(28, '11:00')),
    ],
  };

  const buildOrderTotals = (orderId: string) => {
    const lines = orderLineItems[orderId];
    return {
      lineItemCount: lines.length,
      totalOrderedQty: lines.reduce((acc, li) => acc + li.orderedQty, 0),
      totalReceivedQty: lines.reduce((acc, li) => acc + li.receivedQty, 0),
      totalAmount:
        Math.round(lines.reduce((acc, li) => acc + li.orderedQty * (li.unitCost ?? 0), 0) * 100) /
        100,
      itemsSummary: lines.map((li) => `${li.medicineName} (${li.orderedQty} ${li.unit})`).join(', '),
    };
  };

  // 7 POs covering all 6 ClinicSupplierOrderStatus values:
  // partially_received, delivered (x2), ordered, disputed, draft, cancelled.
  const supplierOrders: ClinicSupplierOrder[] = [
    {
      id: 'cord_1',
      clinicId: DEMO_CLINIC_ID,
      ownerId: DEMO_CLINIC_OWNER_UID,
      supplierId: rathore.id,
      supplierName: rathore.name,
      orderNumber: 'PO-KSR-102',
      ...buildOrderTotals('cord_1'),
      requirementIds: ['creq_3'],
      expectedDeliveryDate: addDaysIso(2),
      invoiceNumber: 'DEMO-RTH-881',
      status: 'partially_received',
      disputeStatus: 'none',
      createdByUid: pharmacist.uid,
      receivedByUid: pharmacist.uid,
      notes: 'Crocin received in full; Augmentin 12/40 received; Combiflam balance in next dispatch.',
      createdAt: stamp(5, '11:00'),
      updatedAt: stamp(2, '11:15'),
    },
    {
      id: 'cord_2',
      clinicId: DEMO_CLINIC_ID,
      ownerId: DEMO_CLINIC_OWNER_UID,
      supplierId: suraj.id,
      supplierName: suraj.name,
      orderNumber: 'PO-KSR-098',
      ...buildOrderTotals('cord_2'),
      requirementIds: ['creq_4'],
      expectedDeliveryDate: addDaysIso(-14),
      deliveredAt: stamp(14, '14:20'),
      invoiceNumber: 'DEMO-SRJ-842',
      status: 'delivered',
      disputeStatus: 'none',
      createdByUid: owner.uid,
      receivedByUid: pharmacist.uid,
      createdAt: stamp(18, '10:30'),
      updatedAt: stamp(14, '14:20'),
    },
    {
      id: 'cord_3',
      clinicId: DEMO_CLINIC_ID,
      ownerId: DEMO_CLINIC_OWNER_UID,
      supplierId: suraj.id,
      supplierName: suraj.name,
      orderNumber: 'PO-KSR-105',
      ...buildOrderTotals('cord_3'),
      requirementIds: [],
      expectedDeliveryDate: addDaysIso(3),
      status: 'ordered',
      disputeStatus: 'none',
      createdByUid: pharmacist.uid,
      notes: 'Awaiting dispatch confirmation (Demo).',
      createdAt: stamp(1, '12:00'),
      updatedAt: stamp(1, '12:00'),
    },
    {
      id: 'cord_4',
      clinicId: DEMO_CLINIC_ID,
      ownerId: DEMO_CLINIC_OWNER_UID,
      supplierId: mewar.id,
      supplierName: mewar.name,
      orderNumber: 'PO-KSR-099',
      ...buildOrderTotals('cord_4'),
      requirementIds: [],
      expectedDeliveryDate: addDaysIso(-8),
      invoiceNumber: 'DEMO-MWR-856',
      status: 'disputed',
      disputeStatus: 'open',
      disputeReason: '4 strips of Azithral 500 missing from sealed outer carton on delivery (Demo).',
      disputeNotes: 'Short-supply note logged with Mewar Micro Pharma Supply (Demo).',
      createdByUid: pharmacist.uid,
      receivedByUid: pharmacist.uid,
      createdAt: stamp(11, '09:45'),
      updatedAt: stamp(9, '12:40'),
    },
    {
      id: 'cord_5',
      clinicId: DEMO_CLINIC_ID,
      ownerId: DEMO_CLINIC_OWNER_UID,
      supplierId: rathore.id,
      supplierName: rathore.name,
      orderNumber: 'PO-KSR-106',
      ...buildOrderTotals('cord_5'),
      requirementIds: [],
      expectedDeliveryDate: addDaysIso(4),
      status: 'draft',
      disputeStatus: 'none',
      createdByUid: pharmacist.uid,
      notes: 'Draft order pending owner sign-off; can be edited or deleted as draft.',
      createdAt: stamp(0, '10:10'),
      updatedAt: stamp(0, '10:10'),
    },
    {
      id: 'cord_6',
      clinicId: DEMO_CLINIC_ID,
      ownerId: DEMO_CLINIC_OWNER_UID,
      supplierId: mewar.id,
      supplierName: mewar.name,
      orderNumber: 'PO-KSR-096',
      ...buildOrderTotals('cord_6'),
      requirementIds: [],
      expectedDeliveryDate: addDaysIso(-12),
      status: 'cancelled',
      disputeStatus: 'none',
      createdByUid: owner.uid,
      notes: 'Cancelled prior to dispatch — consumables re-sourced from central stock.',
      createdAt: stamp(16, '14:00'),
      updatedAt: stamp(13, '11:20'),
    },
    {
      id: 'cord_7',
      clinicId: DEMO_CLINIC_ID,
      ownerId: DEMO_CLINIC_OWNER_UID,
      supplierId: rathore.id,
      supplierName: rathore.name,
      orderNumber: 'PO-KSR-094',
      ...buildOrderTotals('cord_7'),
      requirementIds: ['creq_9'],
      expectedDeliveryDate: addDaysIso(-28),
      deliveredAt: stamp(28, '11:00'),
      invoiceNumber: 'DEMO-RTH-799',
      status: 'delivered',
      disputeStatus: 'none',
      createdByUid: owner.uid,
      receivedByUid: pharmacist.uid,
      createdAt: stamp(33, '10:00'),
      updatedAt: stamp(28, '11:00'),
    },
  ];

  const suppliers: ClinicSupplierReference[] = DEMO_CLINIC_SUPPLIER_REFS.map((s) => ({ ...s }));

  return {
    profile,
    members,
    medicines,
    batches,
    stockLogs,
    requirements,
    supplierOrders,
    orderLineItems,
    suppliers,
  };
}
