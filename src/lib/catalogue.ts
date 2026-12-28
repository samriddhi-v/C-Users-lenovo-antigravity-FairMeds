import type { CatalogueMedicine } from '../types/fairmeds';

export type ReleaseProfile =
  | 'immediate'
  | 'fast_release'
  | 'enteric_coated'
  | 'sustained_release'
  | 'prolonged_release'
  | 'dual_ec_pr'
  | 'dual_ec_sr'
  | 'oral_powder'
  | 'oral_liquid'
  | 'topical'
  | 'inhaled'
  | 'parenteral';

export interface CatalogueFormulationMeta {
  /** Exact release characteristic used to avoid equating IR with PR/SR/EC variants. */
  releaseProfile: ReleaseProfile;
  /**
   * Shared key assigned ONLY when composition, strength, dosage form, and release
   * profile genuinely match. Never implies clinical interchangeability.
   */
  comparableGroupId?: string;
  /** Factual formulation note (no dosage or treatment recommendations). */
  note?: string;
}

export const COMPARABLE_FORMULATION_DISCLAIMER = {
  en: 'Matching composition, strength, dosage form, and release profile in this reference catalogue is informational only and does not imply clinical interchangeability. Always consult a doctor or pharmacist.',
  hi: 'इस संदर्भ कैटलॉग में समान संयोजन, मात्रा, खुराक रूप और रिलीज़ प्रोफ़ाइल का मिलान केवल सूचनात्मक है और यह नैदानिक अदला-बदली की पुष्टि नहीं करता। हमेशा डॉक्टर या फ़ार्मासिस्ट से सलाह लें।',
} as const;

/**
 * Central Medicine Catalogue (Static Reference — 44 genuine Indian formulations)
 * Pack metadata, barcodes, and formulation comparisons are sourced strictly from
 * this reference catalogue, never invented by AI.
 *
 * Original 10 barcodes (8901234560012..8901234560104) are preserved verbatim.
 */
export const CENTRAL_MEDICINE_CATALOGUE: CatalogueMedicine[] = [
  // --- Original 10 preserved entries ---
  {
    barcode: '8901234560012',
    brandName: 'Dolo 650 Tablet',
    composition: 'Paracetamol IP',
    strength: '650 mg',
    dosageForm: 'Tablet',
    packSize: '15 Tablets / Strip',
    manufacturer: 'Micro Labs Ltd',
    mrp: 33.76,
    alternatives: ['Calpol 650 Tablet', 'P-650 Tablet', 'Pacimol 650'],
  },
  {
    barcode: '8901234560029',
    brandName: 'Augmentin 625 Duo',
    composition: 'Amoxycillin 500mg + Clavulanic Acid 125mg',
    strength: '625 mg',
    dosageForm: 'Tablet',
    packSize: '10 Tablets / Strip',
    manufacturer: 'GlaxoSmithKline',
    mrp: 201.71,
    alternatives: ['Moxikind-CV 625 Tablet', 'Clavam 625', 'Advent 625'],
  },
  {
    barcode: '8901234560036',
    brandName: 'Pan-D Capsule PR',
    composition: 'Pantoprazole 40mg + Domperidone 30mg',
    strength: '40mg / 30mg',
    dosageForm: 'Capsule',
    packSize: '15 Capsules / Strip',
    manufacturer: 'Alkem Laboratories',
    mrp: 210.0,
    alternatives: ['Pantocid D SR Capsule', 'Pansec-D', 'Razo-D'],
  },
  {
    barcode: '8901234560043',
    brandName: 'Telma 40 Tablet',
    composition: 'Telmisartan IP',
    strength: '40 mg',
    dosageForm: 'Tablet',
    packSize: '15 Tablets / Strip',
    manufacturer: 'Glenmark Pharma',
    mrp: 196.5,
    alternatives: ['Tazloc 40 Tablet', 'Telmikind 40', 'Telpres 40'],
  },
  {
    barcode: '8901234560050',
    brandName: 'Glycomet-GP 1',
    composition: 'Glimepiride 1mg + Metformin 500mg SR',
    strength: '1mg / 500mg',
    dosageForm: 'Tablet',
    packSize: '15 Tablets / Strip',
    manufacturer: 'USV Pvt Ltd',
    mrp: 148.0,
    alternatives: ['Glimisave M1', 'Amaryl M1', 'Gemar M1'],
  },
  {
    barcode: '8901234560067',
    brandName: 'Azithral 500 Tablet',
    composition: 'Azithromycin IP',
    strength: '500 mg',
    dosageForm: 'Tablet',
    packSize: '5 Tablets / Strip',
    manufacturer: 'Alembic Pharma',
    mrp: 131.9,
    alternatives: ['Azee 500 Tablet', 'Zady 500', 'Azimax 500'],
  },
  {
    barcode: '8901234560074',
    brandName: 'Montair LC Tablet',
    composition: 'Montelukast 10mg + Levocetirizine 5mg',
    strength: '10mg / 5mg',
    dosageForm: 'Tablet',
    packSize: '15 Tablets / Strip',
    manufacturer: 'Cipla Ltd',
    mrp: 315.0,
    alternatives: ['Montek LC Tablet', 'Telekast-L', 'Lcz-Mont'],
  },
  {
    barcode: '8901234560081',
    brandName: 'Shelcal 500 Tablet',
    composition: 'Elemental Calcium 500mg + Vitamin D3 250 IU',
    strength: '500 mg',
    dosageForm: 'Tablet',
    packSize: '15 Tablets / Strip',
    manufacturer: 'Torrent Pharma',
    mrp: 144.3,
    alternatives: ['Gemcal', 'Cipcal 500', 'Calcimax 500'],
  },
  {
    barcode: '8901234560098',
    brandName: 'Ascoril LS Syrup',
    composition: 'Levosalbutamol 1mg + Ambroxol 30mg + Guaiphenesin 50mg',
    strength: '100 ml',
    dosageForm: 'Syrup',
    packSize: '100 ml Bottle',
    manufacturer: 'Glenmark Pharma',
    mrp: 124.0,
    alternatives: ['Bro-Zedex LS', 'Grilinctus-LS', 'Asthakind-LS'],
  },
  {
    barcode: '8901234560104',
    brandName: 'Crocin Advance 500',
    composition: 'Paracetamol IP',
    strength: '500 mg',
    dosageForm: 'Tablet',
    packSize: '15 Tablets / Strip',
    manufacturer: 'Haleon / GSK',
    mrp: 20.5,
    alternatives: ['Calpol 500', 'P-500 Tablet'],
  },

  // --- Exact same-composition, strength, dosage-form & release-profile counterparts ---
  {
    barcode: '8901234560111',
    brandName: 'Calpol 650 Tablet',
    composition: 'Paracetamol IP',
    strength: '650 mg',
    dosageForm: 'Tablet',
    packSize: '15 Tablets / Strip',
    manufacturer: 'GlaxoSmithKline',
    mrp: 31.2,
    alternatives: ['Dolo 650 Tablet', 'P-650 Tablet', 'Pacimol 650'],
  },
  {
    barcode: '8901234560128',
    brandName: 'Moxikind-CV 625 Tablet',
    composition: 'Amoxycillin 500mg + Clavulanic Acid 125mg',
    strength: '625 mg',
    dosageForm: 'Tablet',
    packSize: '10 Tablets / Strip',
    manufacturer: 'Mankind Pharma',
    mrp: 185.0,
    alternatives: ['Augmentin 625 Duo', 'Clavam 625', 'Advent 625'],
  },
  {
    barcode: '8901234560135',
    brandName: 'Tazloc 40 Tablet',
    composition: 'Telmisartan IP',
    strength: '40 mg',
    dosageForm: 'Tablet',
    packSize: '15 Tablets / Strip',
    manufacturer: 'USV Pvt Ltd',
    mrp: 178.0,
    alternatives: ['Telma 40 Tablet', 'Telmikind 40', 'Telpres 40'],
  },
  {
    barcode: '8901234560142',
    brandName: 'Azee 500 Tablet',
    composition: 'Azithromycin IP',
    strength: '500 mg',
    dosageForm: 'Tablet',
    packSize: '5 Tablets / Strip',
    manufacturer: 'Cipla Ltd',
    mrp: 126.5,
    alternatives: ['Azithral 500 Tablet', 'Zady 500', 'Azimax 500'],
  },
  {
    barcode: '8901234560159',
    brandName: 'Montek LC Tablet',
    composition: 'Montelukast 10mg + Levocetirizine 5mg',
    strength: '10mg / 5mg',
    dosageForm: 'Tablet',
    packSize: '15 Tablets / Strip',
    manufacturer: 'Sun Pharma',
    mrp: 289.0,
    alternatives: ['Montair LC Tablet', 'Telekast-L', 'Lcz-Mont'],
  },
  {
    barcode: '8901234560166',
    brandName: 'Okacet 10 Tablet',
    composition: 'Cetirizine Hydrochloride IP',
    strength: '10 mg',
    dosageForm: 'Tablet',
    packSize: '10 Tablets / Strip',
    manufacturer: 'Cipla Ltd',
    mrp: 21.0,
    alternatives: ['Cetzine 10 Tablet', 'Alerid 10'],
  },

  // --- Additional GI, Chronic Care, Analgesic, Allergy, Supplement, Topical & Dispensary entries ---
  {
    barcode: '8901234560173',
    brandName: 'Pantocid D SR Capsule',
    composition: 'Pantoprazole 40mg + Domperidone 30mg',
    strength: '40mg / 30mg',
    dosageForm: 'Capsule',
    packSize: '15 Capsules / Strip',
    manufacturer: 'Sun Pharma',
    mrp: 224.0,
    alternatives: ['Pan-D Capsule PR', 'Pansec-D'],
  },
  {
    barcode: '8901234560180',
    brandName: 'Pantocid 40 Tablet',
    composition: 'Pantoprazole Sodium IP',
    strength: '40 mg',
    dosageForm: 'Tablet',
    packSize: '15 Tablets / Strip',
    manufacturer: 'Sun Pharma',
    mrp: 158.0,
    alternatives: ['Pan 40', 'Pantop 40'],
  },
  {
    barcode: '8901234560197',
    brandName: 'Omez 20 Capsule',
    composition: 'Omeprazole IP',
    strength: '20 mg',
    dosageForm: 'Capsule',
    packSize: '20 Capsules / Strip',
    manufacturer: "Dr. Reddy's Laboratories",
    mrp: 68.0,
    alternatives: ['Ocid 20', 'Lomex 20'],
  },
  {
    barcode: '8901234560203',
    brandName: 'Razo 20 Tablet',
    composition: 'Rabeprazole Sodium IP',
    strength: '20 mg',
    dosageForm: 'Tablet',
    packSize: '15 Tablets / Strip',
    manufacturer: "Dr. Reddy's Laboratories",
    mrp: 196.0,
    alternatives: ['Rabekind 20', 'Rablet 20'],
  },
  {
    barcode: '8901234560210',
    brandName: 'Metrogyl 400 Tablet',
    composition: 'Metronidazole IP',
    strength: '400 mg',
    dosageForm: 'Tablet',
    packSize: '15 Tablets / Strip',
    manufacturer: 'J B Chemicals',
    mrp: 24.5,
    alternatives: ['Flagyl 400'],
  },
  {
    barcode: '8901234560227',
    brandName: 'Ecosprin 75 Tablet',
    composition: 'Aspirin IP',
    strength: '75 mg',
    dosageForm: 'Tablet',
    packSize: '14 Tablets / Strip',
    manufacturer: 'USV Pvt Ltd',
    mrp: 5.5,
    alternatives: ['Delisprin 75'],
  },
  {
    barcode: '8901234560234',
    brandName: 'Atorva 10 Tablet',
    composition: 'Atorvastatin IP',
    strength: '10 mg',
    dosageForm: 'Tablet',
    packSize: '15 Tablets / Strip',
    manufacturer: 'Zydus Lifesciences',
    mrp: 98.0,
    alternatives: ['Lipitor 10', 'Atorlip 10'],
  },
  {
    barcode: '8901234560241',
    brandName: 'Rosuvas 10 Tablet',
    composition: 'Rosuvastatin IP',
    strength: '10 mg',
    dosageForm: 'Tablet',
    packSize: '15 Tablets / Strip',
    manufacturer: 'Sun Pharma',
    mrp: 229.0,
    alternatives: ['Rozavel 10', 'Crestor 10'],
  },
  {
    barcode: '8901234560258',
    brandName: 'Amlokind 5 Tablet',
    composition: 'Amlodipine Besilate IP',
    strength: '5 mg',
    dosageForm: 'Tablet',
    packSize: '15 Tablets / Strip',
    manufacturer: 'Mankind Pharma',
    mrp: 29.0,
    alternatives: ['Amlong 5', 'Stamlo 5'],
  },
  {
    barcode: '8901234560265',
    brandName: 'Met XL 25 Tablet',
    composition: 'Metoprolol Succinate IP',
    strength: '25 mg',
    dosageForm: 'Tablet',
    packSize: '20 Tablets / Strip',
    manufacturer: 'Ajanta Pharma',
    mrp: 118.0,
    alternatives: ['Betaloc 25', 'Prolomet XL 25'],
  },
  {
    barcode: '8901234560272',
    brandName: 'Thyronorm 50 mcg Tablet',
    composition: 'Levothyroxine Sodium IP',
    strength: '50 mcg',
    dosageForm: 'Tablet',
    packSize: '120 Tablets / Bottle',
    manufacturer: 'Abbott India',
    mrp: 168.0,
    alternatives: ['Eltroxin 50 mcg'],
  },
  {
    barcode: '8901234560289',
    brandName: 'Glycomet 500 SR Tablet',
    composition: 'Metformin Hydrochloride IP',
    strength: '500 mg',
    dosageForm: 'Tablet',
    packSize: '20 Tablets / Strip',
    manufacturer: 'USV Pvt Ltd',
    mrp: 48.0,
    alternatives: ['Obimet 500 SR', 'Gluconorm 500 SR'],
  },
  {
    barcode: '8901234560296',
    brandName: 'Zita 20 Tablet',
    composition: 'Teneligliptin Hydrobromide',
    strength: '20 mg',
    dosageForm: 'Tablet',
    packSize: '15 Tablets / Strip',
    manufacturer: 'Glenmark Pharma',
    mrp: 145.0,
    alternatives: ['Tenepride 20', 'Dynaglipt 20'],
  },
  {
    barcode: '8901234560302',
    brandName: 'Combiflam Tablet',
    composition: 'Ibuprofen 400mg + Paracetamol 325mg',
    strength: '400mg / 325mg',
    dosageForm: 'Tablet',
    packSize: '20 Tablets / Strip',
    manufacturer: 'Sanofi India',
    mrp: 46.0,
    alternatives: ['Ibugesic Plus'],
  },
  {
    barcode: '8901234560319',
    brandName: 'Zerodol-P Tablet',
    composition: 'Aceclofenac 100mg + Paracetamol 325mg',
    strength: '100mg / 325mg',
    dosageForm: 'Tablet',
    packSize: '10 Tablets / Strip',
    manufacturer: 'Ipca Laboratories',
    mrp: 66.0,
    alternatives: ['Hifenac-P', 'Aceclo Plus'],
  },
  {
    barcode: '8901234560326',
    brandName: 'Meftal-Spas Tablet',
    composition: 'Mefenamic Acid 250mg + Dicyclomine 10mg',
    strength: '250mg / 10mg',
    dosageForm: 'Tablet',
    packSize: '10 Tablets / Strip',
    manufacturer: 'Blue Cross Laboratories',
    mrp: 52.0,
    alternatives: ['Spasmindon'],
  },
  {
    barcode: '8901234560333',
    brandName: 'Cetzine 10 Tablet',
    composition: 'Cetirizine Hydrochloride IP',
    strength: '10 mg',
    dosageForm: 'Tablet',
    packSize: '15 Tablets / Strip',
    manufacturer: 'GlaxoSmithKline',
    mrp: 31.5,
    alternatives: ['Okacet 10 Tablet', 'Alerid 10'],
  },
  {
    barcode: '8901234560340',
    brandName: 'Allegra 120 Tablet',
    composition: 'Fexofenadine Hydrochloride IP',
    strength: '120 mg',
    dosageForm: 'Tablet',
    packSize: '10 Tablets / Strip',
    manufacturer: 'Sanofi India',
    mrp: 228.0,
    alternatives: ['Fexova 120', 'Histafree 120'],
  },
  {
    barcode: '8901234560357',
    brandName: 'Ondem 4 Tablet',
    composition: 'Ondansetron IP',
    strength: '4 mg',
    dosageForm: 'Tablet',
    packSize: '10 Tablets / Strip',
    manufacturer: 'Alkem Laboratories',
    mrp: 56.0,
    alternatives: ['Emeset 4'],
  },
  {
    barcode: '8901234560364',
    brandName: 'Electral ORS Powder',
    composition: 'Oral Rehydration Salts IP (WHO Formula)',
    strength: '21.8 g',
    dosageForm: 'Sachet',
    packSize: '21.8 g Sachet',
    manufacturer: 'FDC Limited',
    mrp: 22.0,
    alternatives: ['ORSL Electrolyte Powder'],
  },
  {
    barcode: '8901234560371',
    brandName: 'Becosules Capsules',
    composition: 'Vitamin B-Complex with Vitamin C',
    strength: 'Standard',
    dosageForm: 'Capsule',
    packSize: '20 Capsules / Strip',
    manufacturer: 'Pfizer India',
    mrp: 56.0,
    alternatives: ['Becadexamin'],
  },
  {
    barcode: '8901234560388',
    brandName: 'Neurobion Forte Tablet',
    composition: 'Vitamin B-Complex (B1, B2, B3, B5, B6, B12)',
    strength: 'Standard',
    dosageForm: 'Tablet',
    packSize: '30 Tablets / Strip',
    manufacturer: 'Procter & Gamble Health',
    mrp: 42.0,
    alternatives: ['Polybion Active'],
  },
  {
    barcode: '8901234560395',
    brandName: 'Limcee 500 Chewable Tablet',
    composition: 'Ascorbic Acid (Vitamin C) IP',
    strength: '500 mg',
    dosageForm: 'Chewable Tablet',
    packSize: '15 Tablets / Strip',
    manufacturer: 'Abbott India',
    mrp: 24.5,
    alternatives: ['Celin 500'],
  },
  {
    barcode: '8901234560401',
    brandName: 'Betadine 10% Solution',
    composition: 'Povidone-Iodine IP',
    strength: '10% w/v',
    dosageForm: 'Solution',
    packSize: '100 ml Bottle',
    manufacturer: 'Win-Medicare',
    mrp: 132.0,
    alternatives: ['Wokadine 10%'],
  },
  {
    barcode: '8901234560418',
    brandName: 'Volini Gel',
    composition: 'Diclofenac Diethylamine + Linseed Oil + Methyl Salicylate + Menthol',
    strength: '30 g',
    dosageForm: 'Gel',
    packSize: '30 g Tube',
    manufacturer: 'Sun Pharma',
    mrp: 125.0,
    alternatives: ['Omnigel'],
  },
  {
    barcode: '8901234560425',
    brandName: 'Soframycin Skin Cream',
    composition: 'Framycetin Sulphate IP',
    strength: '1% w/w',
    dosageForm: 'Cream',
    packSize: '30 g Tube',
    manufacturer: 'Encube Ethicals',
    mrp: 68.0,
    alternatives: [],
  },
  {
    barcode: '8901234560432',
    brandName: 'Asthalin Inhaler',
    composition: 'Salbutamol IP',
    strength: '100 mcg/puff',
    dosageForm: 'Inhaler',
    packSize: '200 Metered Doses',
    manufacturer: 'Cipla Ltd',
    mrp: 165.0,
    alternatives: ['Ventolin Inhaler'],
  },
  {
    barcode: '8901234560449',
    brandName: 'Monocef 1 g Injection',
    composition: 'Ceftriaxone Sodium IP',
    strength: '1 g',
    dosageForm: 'Injection',
    packSize: '1 Vial with WFI',
    manufacturer: 'Aristo Pharmaceuticals',
    mrp: 68.0,
    alternatives: ['Ceftrax 1 g'],
  },
];

/**
 * Side-car release and formulation comparability metadata keyed by catalogue barcode.
 * Preserves the existing CatalogueMedicine interface without modifying production types.
 *
 * Exactly 6 verified comparable groups share composition, strength, dosage form,
 * and immediate-release profile:
 * 1. grp_pcm_650_ir_tab       — Dolo 650 Tablet / Calpol 650 Tablet
 * 2. grp_amox_clav_625_ir_tab — Augmentin 625 Duo / Moxikind-CV 625 Tablet
 * 3. grp_telma_40_ir_tab      — Telma 40 Tablet / Tazloc 40 Tablet
 * 4. grp_azithro_500_ir_tab   — Azithral 500 Tablet / Azee 500 Tablet
 * 5. grp_mont_levo_10_5_ir_tab — Montair LC Tablet / Montek LC Tablet
 * 6. grp_cetirizine_10_ir_tab — Cetzine 10 Tablet / Okacet 10 Tablet
 *
 * Note: Pan-D Capsule PR (dual EC/PR) and Pantocid D SR Capsule (dual EC/SR) carry
 * distinct manufacturer release labels and are intentionally NOT grouped together.
 * Crocin Advance 500 (fast-release) is intentionally NOT grouped with standard Paracetamol.
 */
export const CATALOGUE_FORMULATION_META: Readonly<Record<string, CatalogueFormulationMeta>> = {
  '8901234560012': { releaseProfile: 'immediate', comparableGroupId: 'grp_pcm_650_ir_tab' },
  '8901234560111': { releaseProfile: 'immediate', comparableGroupId: 'grp_pcm_650_ir_tab' },
  '8901234560029': { releaseProfile: 'immediate', comparableGroupId: 'grp_amox_clav_625_ir_tab' },
  '8901234560128': { releaseProfile: 'immediate', comparableGroupId: 'grp_amox_clav_625_ir_tab' },
  '8901234560043': { releaseProfile: 'immediate', comparableGroupId: 'grp_telma_40_ir_tab' },
  '8901234560135': { releaseProfile: 'immediate', comparableGroupId: 'grp_telma_40_ir_tab' },
  '8901234560067': { releaseProfile: 'immediate', comparableGroupId: 'grp_azithro_500_ir_tab' },
  '8901234560142': { releaseProfile: 'immediate', comparableGroupId: 'grp_azithro_500_ir_tab' },
  '8901234560074': { releaseProfile: 'immediate', comparableGroupId: 'grp_mont_levo_10_5_ir_tab' },
  '8901234560159': { releaseProfile: 'immediate', comparableGroupId: 'grp_mont_levo_10_5_ir_tab' },
  '8901234560333': { releaseProfile: 'immediate', comparableGroupId: 'grp_cetirizine_10_ir_tab' },
  '8901234560166': { releaseProfile: 'immediate', comparableGroupId: 'grp_cetirizine_10_ir_tab' },

  '8901234560036': {
    releaseProfile: 'dual_ec_pr',
    note: 'Pantoprazole 40 mg enteric-coated + Domperidone 30 mg prolonged-release pellets.',
  },
  '8901234560173': {
    releaseProfile: 'dual_ec_sr',
    note: 'Pantoprazole 40 mg enteric-coated + Domperidone 30 mg sustained-release; distinct release label from PR.',
  },
  '8901234560050': { releaseProfile: 'sustained_release' },
  '8901234560081': { releaseProfile: 'immediate' },
  '8901234560098': { releaseProfile: 'oral_liquid' },
  '8901234560104': {
    releaseProfile: 'fast_release',
    note: 'Fast-release Paracetamol 500 mg formulation; not grouped with standard immediate-release tablets.',
  },
  '8901234560180': { releaseProfile: 'enteric_coated' },
  '8901234560197': { releaseProfile: 'enteric_coated' },
  '8901234560203': { releaseProfile: 'enteric_coated' },
  '8901234560210': { releaseProfile: 'immediate' },
  '8901234560227': { releaseProfile: 'enteric_coated' },
  '8901234560234': { releaseProfile: 'immediate' },
  '8901234560241': { releaseProfile: 'immediate' },
  '8901234560258': { releaseProfile: 'immediate' },
  '8901234560265': { releaseProfile: 'prolonged_release', note: 'Extended-release (ER) succinate salt.' },
  '8901234560272': { releaseProfile: 'immediate' },
  '8901234560289': { releaseProfile: 'sustained_release' },
  '8901234560296': { releaseProfile: 'immediate' },
  '8901234560302': { releaseProfile: 'immediate' },
  '8901234560319': { releaseProfile: 'immediate' },
  '8901234560326': { releaseProfile: 'immediate' },
  '8901234560340': { releaseProfile: 'immediate' },
  '8901234560357': { releaseProfile: 'immediate' },
  '8901234560364': { releaseProfile: 'oral_powder' },
  '8901234560371': { releaseProfile: 'immediate' },
  '8901234560388': { releaseProfile: 'immediate' },
  '8901234560395': { releaseProfile: 'immediate' },
  '8901234560401': { releaseProfile: 'topical' },
  '8901234560418': { releaseProfile: 'topical' },
  '8901234560425': { releaseProfile: 'topical' },
  '8901234560432': { releaseProfile: 'inhaled' },
  '8901234560449': { releaseProfile: 'parenteral' },
};

export function lookupCatalogueByBarcode(code: string): CatalogueMedicine | null {
  const clean = code.trim();
  return CENTRAL_MEDICINE_CATALOGUE.find((c) => c.barcode === clean) || null;
}

export function findCatalogueMatches(nameOrComposition: string): CatalogueMedicine[] {
  const raw = nameOrComposition.trim().toLowerCase();
  if (!raw) return [];
  const rawCompact = raw.replace(/[^a-z0-9]+/g, '');
  const tokens = raw.split(/\s+/).filter((t) => t.length >= 2);
  const scored = CENTRAL_MEDICINE_CATALOGUE.map((c) => {
    const brandLower = c.brandName.toLowerCase();
    const brandCompact = brandLower.replace(/[^a-z0-9]+/g, '');
    const haystack = `${c.brandName} ${c.composition} ${c.strength} ${c.dosageForm}`.toLowerCase();
    let score = 0;
    if (brandLower === raw || (rawCompact.length >= 3 && brandCompact === rawCompact)) score += 100;
    else if (brandLower.includes(raw) || (rawCompact.length >= 3 && brandCompact.includes(rawCompact))) score += 50;
    else if (c.composition.toLowerCase().includes(raw)) score += 40;
    for (const t of tokens) {
      if (haystack.includes(t)) score += 15;
    }
    return { item: c, score };
  }).filter((x) => x.score > 0);

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, 4).map((x) => x.item);
}

export function findCatalogueEntry(nameOrComposition: string): CatalogueMedicine | null {
  return findCatalogueMatches(nameOrComposition)[0] || null;
}

function normFormulationKey(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Returns other catalogue entries that share the exact same normalized composition,
 * strength, dosage form, release profile, AND explicit comparableGroupId.
 * Informational only — never implies clinical interchangeability.
 */
export function findComparableCatalogueEntries(entry: CatalogueMedicine): CatalogueMedicine[] {
  const meta = CATALOGUE_FORMULATION_META[entry.barcode];
  if (!meta?.comparableGroupId) return [];
  const compKey = normFormulationKey(entry.composition);
  const strKey = normFormulationKey(entry.strength);
  const formKey = normFormulationKey(entry.dosageForm);
  return CENTRAL_MEDICINE_CATALOGUE.filter((candidate) => {
    if (candidate.barcode === entry.barcode) return false;
    const candMeta = CATALOGUE_FORMULATION_META[candidate.barcode];
    return (
      candMeta?.comparableGroupId === meta.comparableGroupId &&
      candMeta.releaseProfile === meta.releaseProfile &&
      normFormulationKey(candidate.composition) === compKey &&
      normFormulationKey(candidate.strength) === strKey &&
      normFormulationKey(candidate.dosageForm) === formKey
    );
  });
}
