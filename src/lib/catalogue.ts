import type { CatalogueMedicine } from '../types/fairmeds';

/**
 * Central Medicine Catalogue (Static Demo Reference)
 * Replacement medicines, pack metadata, and barcode product lookups are sourced
 * strictly from this verified catalogue, never invented by AI.
 */
export const CENTRAL_MEDICINE_CATALOGUE: CatalogueMedicine[] = [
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
    alternatives: ['Moxikind-CV 625', 'Clavam 625', 'Advent 625'],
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
    alternatives: ['Pantocid-D SR', 'Pansec-D', 'Razo-D'],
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
    alternatives: ['Telmikind 40', 'Tazloc 40', 'Telpres 40'],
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
    alternatives: ['Azee 500', 'Zady 500', 'Azimax 500'],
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
    alternatives: ['Montek LC', 'Telekast-L', 'Lcz-Mont'],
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
];

export function lookupCatalogueByBarcode(code: string): CatalogueMedicine | null {
  const clean = code.trim();
  return CENTRAL_MEDICINE_CATALOGUE.find((c) => c.barcode === clean) || null;
}

export function findCatalogueMatches(nameOrComposition: string): CatalogueMedicine[] {
  const raw = nameOrComposition.trim().toLowerCase();
  if (!raw) return [];
  const tokens = raw.split(/\s+/).filter((t) => t.length >= 2);
  const scored = CENTRAL_MEDICINE_CATALOGUE.map((c) => {
    const haystack = `${c.brandName} ${c.composition} ${c.strength} ${c.dosageForm}`.toLowerCase();
    let score = 0;
    if (c.brandName.toLowerCase() === raw) score += 100;
    else if (c.brandName.toLowerCase().includes(raw)) score += 50;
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
