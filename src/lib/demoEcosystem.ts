import type { StaffMember } from '../types/account';
import type { ClinicMember, ClinicMemberRole, ClinicPermission, ClinicSupplierReference, ClinicType } from '../types/clinic';
import type { SupplierProfile } from '../types/fairmeds';

/**
 * Shared fictional demo ecosystem registry for FairMeds Demo Preview mode.
 *
 * Guarantees:
 * - Zero Firebase, Firestore, network, or runtime store imports (type-only imports).
 * - Single source of truth for fictional Kesariyapur (Demo), Rajasthan identities.
 * - All names, addresses, coordinates, emails, phones, and registration identifiers
 *   are 100% synthetic and labelled `(Demo)` so they can never be mistaken for real
 *   regulatory verification or active phone lines.
 * - Does not introduce patient records into the Clinic workspace.
 */

export const DEMO_ECOSYSTEM_ID = 'kesariyapur-demo-v1' as const;

export const DEMO_VERIFICATION_NOTICE = {
  en: 'Demo preview only — any "verified" badge shown here uses synthetic sample data and does not represent real regulatory verification by FairMeds.',
  hi: 'केवल डेमो पूर्वावलोकन — यहाँ दिखाया गया कोई भी "सत्यापित" बैज काल्पनिक नमूना डेटा पर आधारित है और यह वास्तविक नियामक सत्यापन नहीं है।',
} as const;

export const DEMO_CONTACT_NOTICE = {
  en: 'Demo contact — real calling is disabled for synthetic preview numbers.',
  hi: 'डेमो संपर्क — काल्पनिक पूर्वावलोकन नंबरों पर वास्तविक कॉलिंग बंद है।',
} as const;

export interface DemoRegionMeta {
  id: typeof DEMO_ECOSYSTEM_ID;
  city: string;
  displayLabel: string;
  state: string;
  pinCodes: readonly string[];
  localities: readonly string[];
  centerLat: number;
  centerLng: number;
  isDemo: true;
}

export const DEMO_REGION: DemoRegionMeta = {
  id: DEMO_ECOSYSTEM_ID,
  city: 'Kesariyapur (Demo)',
  displayLabel: 'Kesariyapur (Demo), Rajasthan',
  state: 'Rajasthan',
  pinCodes: ['311901', '311902', '311903', '311904'],
  localities: [
    'Suraj Chowk',
    'Neem Bazaar',
    'Station Link Road',
    'Old Mandi Gate',
    'Shastri Circle',
    'Civil Lines',
  ],
  centerLat: 25.18,
  centerLng: 74.63,
  isDemo: true,
};

export interface DemoPharmacyNetworkMeta {
  city: string;
  state: string;
  country: string;
  displayLabel: string;
  timezone: 'Asia/Kolkata';
  isDemo: true;
  locationDisclaimer: string;
}

export const DEMO_PHARMACY_NETWORK_META: DemoPharmacyNetworkMeta = {
  city: 'Bengaluru',
  state: 'Karnataka',
  country: 'India',
  displayLabel: 'Bengaluru, Karnataka, India',
  timezone: 'Asia/Kolkata',
  isDemo: true,
  locationDisclaimer:
    'Simulated demo pharmacy locations using approximate Bengaluru locality reference coordinates — not exact shop addresses.',
};

export interface DemoPharmacyLocation {
  pharmacyId: string;
  locality: string;
  city: string;
  state: string;
  country: string;
  latitude: number;
  longitude: number;
  displayLabel: string;
  isDemo: true;
  locationType: 'approximate_locality_reference';
}

export interface DemoLocalityOption {
  id: string;
  name: string;
  city: string;
  state: string;
  country: string;
  latitude: number;
  longitude: number;
  aliases: readonly string[];
  isPharmacyLocality: boolean;
  isDemo: true;
}

/**
 * Curated Bengaluru localities for offline/local Patient Demo search.
 * Approximate locality reference coordinates only — NO GPS or external geocoding.
 */
export const DEMO_BENGALURU_LOCALITIES: readonly DemoLocalityOption[] = [
  {
    id: 'indiranagar',
    name: 'Indiranagar',
    city: 'Bengaluru',
    state: 'Karnataka',
    country: 'India',
    latitude: 12.9699,
    longitude: 77.6499,
    aliases: ['indira nagar', 'indiranagar bengaluru', 'indiranagar bangalore'],
    isPharmacyLocality: true,
    isDemo: true,
  },
  {
    id: 'koramangala',
    name: 'Koramangala',
    city: 'Bengaluru',
    state: 'Karnataka',
    country: 'India',
    latitude: 12.9259,
    longitude: 77.6229,
    aliases: ['kormangala', 'koramangala bengaluru', 'koramangala bangalore'],
    isPharmacyLocality: true,
    isDemo: true,
  },
  {
    id: 'jayanagar',
    name: 'Jayanagar',
    city: 'Bengaluru',
    state: 'Karnataka',
    country: 'India',
    latitude: 12.925,
    longitude: 77.595,
    aliases: ['jaya nagar', 'jayanagar bengaluru', 'jayanagar bangalore'],
    isPharmacyLocality: true,
    isDemo: true,
  },
  {
    id: 'malleshwaram',
    name: 'Malleshwaram',
    city: 'Bengaluru',
    state: 'Karnataka',
    country: 'India',
    latitude: 13.0031,
    longitude: 77.5643,
    aliases: ['malleswaram', 'malleshwaram bengaluru', 'malleshwaram bangalore'],
    isPharmacyLocality: true,
    isDemo: true,
  },
  {
    id: 'hsr_layout',
    name: 'HSR Layout',
    city: 'Bengaluru',
    state: 'Karnataka',
    country: 'India',
    latitude: 12.9116,
    longitude: 77.6389,
    aliases: ['hsr', 'hsr layout bengaluru', 'hsr layout bangalore'],
    isPharmacyLocality: true,
    isDemo: true,
  },
  {
    id: 'whitefield',
    name: 'Whitefield',
    city: 'Bengaluru',
    state: 'Karnataka',
    country: 'India',
    latitude: 12.97,
    longitude: 77.715,
    aliases: ['white field', 'whitefield bengaluru', 'whitefield bangalore'],
    isPharmacyLocality: true,
    isDemo: true,
  },
  {
    id: 'mg_road',
    name: 'MG Road',
    city: 'Bengaluru',
    state: 'Karnataka',
    country: 'India',
    latitude: 12.9756,
    longitude: 77.6066,
    aliases: ['mahatma gandhi road', 'mg rd', 'm g road'],
    isPharmacyLocality: false,
    isDemo: true,
  },
  {
    id: 'btm_layout',
    name: 'BTM Layout',
    city: 'Bengaluru',
    state: 'Karnataka',
    country: 'India',
    latitude: 12.9166,
    longitude: 77.6101,
    aliases: ['btm'],
    isPharmacyLocality: false,
    isDemo: true,
  },
  {
    id: 'jp_nagar',
    name: 'JP Nagar',
    city: 'Bengaluru',
    state: 'Karnataka',
    country: 'India',
    latitude: 12.9063,
    longitude: 77.5857,
    aliases: ['j p nagar', 'jayaprakash nagar'],
    isPharmacyLocality: false,
    isDemo: true,
  },
  {
    id: 'ulsoor',
    name: 'Ulsoor',
    city: 'Bengaluru',
    state: 'Karnataka',
    country: 'India',
    latitude: 12.9817,
    longitude: 77.628,
    aliases: ['halasuru'],
    isPharmacyLocality: false,
    isDemo: true,
  },
  {
    id: 'rajajinagar',
    name: 'Rajajinagar',
    city: 'Bengaluru',
    state: 'Karnataka',
    country: 'India',
    latitude: 12.9982,
    longitude: 77.553,
    aliases: ['rajaji nagar'],
    isPharmacyLocality: false,
    isDemo: true,
  },
  {
    id: 'marathahalli',
    name: 'Marathahalli',
    city: 'Bengaluru',
    state: 'Karnataka',
    country: 'India',
    latitude: 12.9591,
    longitude: 77.6974,
    aliases: ['marathalli'],
    isPharmacyLocality: false,
    isDemo: true,
  },
  {
    id: 'basavanagudi',
    name: 'Basavanagudi',
    city: 'Bengaluru',
    state: 'Karnataka',
    country: 'India',
    latitude: 12.9406,
    longitude: 77.5738,
    aliases: ['basavangudi'],
    isPharmacyLocality: false,
    isDemo: true,
  },
  {
    id: 'hebbal',
    name: 'Hebbal',
    city: 'Bengaluru',
    state: 'Karnataka',
    country: 'India',
    latitude: 13.0358,
    longitude: 77.597,
    aliases: [],
    isPharmacyLocality: false,
    isDemo: true,
  },
  {
    id: 'electronic_city',
    name: 'Electronic City',
    city: 'Bengaluru',
    state: 'Karnataka',
    country: 'India',
    latitude: 12.8456,
    longitude: 77.6603,
    aliases: ['e city', 'ecity'],
    isPharmacyLocality: false,
    isDemo: true,
  },
] as const;

export const DEFAULT_DEMO_SEARCH_LOCALITY_ID = 'indiranagar' as const;

function normalizeLocalityToken(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/,\s*(bengaluru|bangalore|karnataka|india)\b/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Resolves a user-entered locality name strictly against the curated Bengaluru demo dataset.
 * Returns null if unsupported — NEVER silently falls back to city centre.
 */
export function resolveDemoLocality(query: string): DemoLocalityOption | null {
  const normalized = normalizeLocalityToken(query);
  if (!normalized) return null;
  for (const loc of DEMO_BENGALURU_LOCALITIES) {
    if (loc.id === normalized.replace(/\s+/g, '_')) return loc;
    if (normalizeLocalityToken(loc.name) === normalized) return loc;
    if (loc.aliases.some((alias) => normalizeLocalityToken(alias) === normalized)) return loc;
  }
  return null;
}

export function getDemoLocalityById(id: string | undefined | null): DemoLocalityOption | null {
  if (!id) return null;
  return DEMO_BENGALURU_LOCALITIES.find((loc) => loc.id === id) ?? null;
}

export function searchDemoLocalities(query: string): readonly DemoLocalityOption[] {
  const normalized = normalizeLocalityToken(query);
  if (!normalized) return DEMO_BENGALURU_LOCALITIES;
  return DEMO_BENGALURU_LOCALITIES.filter((loc) => {
    if (normalizeLocalityToken(loc.name).includes(normalized)) return true;
    return loc.aliases.some((alias) => normalizeLocalityToken(alias).includes(normalized));
  });
}

/**
 * Centralized fixed demo location registry for all six FairMeds demo pharmacies.
 * Approximate Bengaluru locality reference coordinates — NOT exact street addresses.
 */
export const DEMO_PHARMACY_LOCATIONS: Readonly<Record<string, DemoPharmacyLocation>> = {
  demo_pharmacy: {
    pharmacyId: 'demo_pharmacy',
    locality: 'Indiranagar',
    city: 'Bengaluru',
    state: 'Karnataka',
    country: 'India',
    latitude: 12.9699,
    longitude: 77.6499,
    displayLabel: 'Indiranagar, Bengaluru',
    isDemo: true,
    locationType: 'approximate_locality_reference',
  },
  demo_store_2: {
    pharmacyId: 'demo_store_2',
    locality: 'Koramangala',
    city: 'Bengaluru',
    state: 'Karnataka',
    country: 'India',
    latitude: 12.9259,
    longitude: 77.6229,
    displayLabel: 'Koramangala, Bengaluru',
    isDemo: true,
    locationType: 'approximate_locality_reference',
  },
  demo_store_3: {
    pharmacyId: 'demo_store_3',
    locality: 'Jayanagar',
    city: 'Bengaluru',
    state: 'Karnataka',
    country: 'India',
    latitude: 12.925,
    longitude: 77.595,
    displayLabel: 'Jayanagar, Bengaluru',
    isDemo: true,
    locationType: 'approximate_locality_reference',
  },
  demo_store_4: {
    pharmacyId: 'demo_store_4',
    locality: 'Malleshwaram',
    city: 'Bengaluru',
    state: 'Karnataka',
    country: 'India',
    latitude: 13.0031,
    longitude: 77.5643,
    displayLabel: 'Malleshwaram, Bengaluru',
    isDemo: true,
    locationType: 'approximate_locality_reference',
  },
  demo_store_5: {
    pharmacyId: 'demo_store_5',
    locality: 'HSR Layout',
    city: 'Bengaluru',
    state: 'Karnataka',
    country: 'India',
    latitude: 12.9116,
    longitude: 77.6389,
    displayLabel: 'HSR Layout, Bengaluru',
    isDemo: true,
    locationType: 'approximate_locality_reference',
  },
  demo_store_6: {
    pharmacyId: 'demo_store_6',
    locality: 'Whitefield',
    city: 'Bengaluru',
    state: 'Karnataka',
    country: 'India',
    latitude: 12.97,
    longitude: 77.715,
    displayLabel: 'Whitefield, Bengaluru',
    isDemo: true,
    locationType: 'approximate_locality_reference',
  },
};

export function getDemoPharmacyLocation(pharmacyId: string): DemoPharmacyLocation | null {
  return DEMO_PHARMACY_LOCATIONS[pharmacyId] ?? null;
}

export interface DemoPharmacyIdentity {
  id: string;
  ownerId: string;
  name: string;
  locality: string;
  address: string;
  city: string;
  state: string;
  country: string;
  pinCode: string;
  latitude: number;
  longitude: number;
  timings: string;
  phone: string;
  email: string;
  drugLicenceNo: string;
  gstin: string;
  isPrimaryWorkspace: boolean;
  isDemo: true;
  locationType: 'approximate_locality_reference';
}

/**
 * Six fictional independent pharmacies assigned to approximate Bengaluru locality
 * reference coordinates so Haversine distance sorting and filtering behave realistically.
 * All existing IDs, names, contacts, and licences are preserved.
 */
export const DEMO_PHARMACIES: readonly DemoPharmacyIdentity[] = [
  {
    id: 'demo_pharmacy',
    ownerId: 'demo_pharmacy',
    name: 'Swastika Pharmacy (Demo)',
    locality: DEMO_PHARMACY_LOCATIONS.demo_pharmacy.locality,
    address: 'Indiranagar, Bengaluru (Demo Location)',
    city: DEMO_PHARMACY_LOCATIONS.demo_pharmacy.city,
    state: DEMO_PHARMACY_LOCATIONS.demo_pharmacy.state,
    country: DEMO_PHARMACY_LOCATIONS.demo_pharmacy.country,
    pinCode: '560038',
    latitude: DEMO_PHARMACY_LOCATIONS.demo_pharmacy.latitude,
    longitude: DEMO_PHARMACY_LOCATIONS.demo_pharmacy.longitude,
    timings: 'Daily 8:00 AM – 10:00 PM (Demo)',
    phone: '+91 90000 00101',
    email: 'swastika.demo@kesariyapur-demo.invalid',
    drugLicenceNo: 'DEMO-DL-RJ-001',
    gstin: 'DEMO-GST-001',
    isPrimaryWorkspace: true,
    isDemo: true,
    locationType: 'approximate_locality_reference',
  },
  {
    id: 'demo_store_2',
    ownerId: 'demo_store_2',
    name: 'Kaveri Care Pharmacy (Demo)',
    locality: DEMO_PHARMACY_LOCATIONS.demo_store_2.locality,
    address: 'Koramangala, Bengaluru (Demo Location)',
    city: DEMO_PHARMACY_LOCATIONS.demo_store_2.city,
    state: DEMO_PHARMACY_LOCATIONS.demo_store_2.state,
    country: DEMO_PHARMACY_LOCATIONS.demo_store_2.country,
    pinCode: '560034',
    latitude: DEMO_PHARMACY_LOCATIONS.demo_store_2.latitude,
    longitude: DEMO_PHARMACY_LOCATIONS.demo_store_2.longitude,
    timings: 'Daily 9:00 AM – 11:00 PM (Demo)',
    phone: '+91 90000 00102',
    email: 'marwar.demo@kesariyapur-demo.invalid',
    drugLicenceNo: 'DEMO-DL-RJ-002',
    gstin: 'DEMO-GST-002',
    isPrimaryWorkspace: false,
    isDemo: true,
    locationType: 'approximate_locality_reference',
  },
  {
    id: 'demo_store_3',
    ownerId: 'demo_store_3',
    name: 'Lalbagh Medico (Demo)',
    locality: DEMO_PHARMACY_LOCATIONS.demo_store_3.locality,
    address: 'Jayanagar, Bengaluru (Demo Location)',
    city: DEMO_PHARMACY_LOCATIONS.demo_store_3.city,
    state: DEMO_PHARMACY_LOCATIONS.demo_store_3.state,
    country: DEMO_PHARMACY_LOCATIONS.demo_store_3.country,
    pinCode: '560011',
    latitude: DEMO_PHARMACY_LOCATIONS.demo_store_3.latitude,
    longitude: DEMO_PHARMACY_LOCATIONS.demo_store_3.longitude,
    timings: 'Daily 8:30 AM – 9:30 PM (Demo)',
    phone: '+91 90000 00103',
    email: 'bawdi.demo@kesariyapur-demo.invalid',
    drugLicenceNo: 'DEMO-DL-RJ-003',
    gstin: 'DEMO-GST-003',
    isPrimaryWorkspace: false,
    isDemo: true,
    locationType: 'approximate_locality_reference',
  },
  {
    id: 'demo_store_4',
    ownerId: 'demo_store_4',
    name: 'Sampige Janata Chemist (Demo)',
    locality: DEMO_PHARMACY_LOCATIONS.demo_store_4.locality,
    address: 'Malleshwaram, Bengaluru (Demo Location)',
    city: DEMO_PHARMACY_LOCATIONS.demo_store_4.city,
    state: DEMO_PHARMACY_LOCATIONS.demo_store_4.state,
    country: DEMO_PHARMACY_LOCATIONS.demo_store_4.country,
    pinCode: '560003',
    latitude: DEMO_PHARMACY_LOCATIONS.demo_store_4.latitude,
    longitude: DEMO_PHARMACY_LOCATIONS.demo_store_4.longitude,
    timings: 'Mon–Sat 9:00 AM – 9:00 PM · Sun 10:00 AM – 6:00 PM (Demo)',
    phone: '+91 90000 00104',
    email: 'janata.demo@kesariyapur-demo.invalid',
    drugLicenceNo: 'DEMO-DL-RJ-004',
    gstin: 'DEMO-GST-004',
    isPrimaryWorkspace: false,
    isDemo: true,
    locationType: 'approximate_locality_reference',
  },
  {
    id: 'demo_store_5',
    ownerId: 'demo_store_5',
    name: 'Agara Health Pharmacy (Demo)',
    locality: DEMO_PHARMACY_LOCATIONS.demo_store_5.locality,
    address: 'HSR Layout, Bengaluru (Demo Location)',
    city: DEMO_PHARMACY_LOCATIONS.demo_store_5.city,
    state: DEMO_PHARMACY_LOCATIONS.demo_store_5.state,
    country: DEMO_PHARMACY_LOCATIONS.demo_store_5.country,
    pinCode: '560102',
    latitude: DEMO_PHARMACY_LOCATIONS.demo_store_5.latitude,
    longitude: DEMO_PHARMACY_LOCATIONS.demo_store_5.longitude,
    timings: 'Daily 7:00 AM – 11:00 PM (Demo)',
    phone: '+91 90000 00105',
    email: 'aravalli.demo@kesariyapur-demo.invalid',
    drugLicenceNo: 'DEMO-DL-RJ-005',
    gstin: 'DEMO-GST-005',
    isPrimaryWorkspace: false,
    isDemo: true,
    locationType: 'approximate_locality_reference',
  },
  {
    id: 'demo_store_6',
    ownerId: 'demo_store_6',
    name: 'Varthur Road Medical (Demo)',
    locality: DEMO_PHARMACY_LOCATIONS.demo_store_6.locality,
    address: 'Whitefield, Bengaluru (Demo Location)',
    city: DEMO_PHARMACY_LOCATIONS.demo_store_6.city,
    state: DEMO_PHARMACY_LOCATIONS.demo_store_6.state,
    country: DEMO_PHARMACY_LOCATIONS.demo_store_6.country,
    pinCode: '560066',
    latitude: DEMO_PHARMACY_LOCATIONS.demo_store_6.latitude,
    longitude: DEMO_PHARMACY_LOCATIONS.demo_store_6.longitude,
    timings: 'Daily 8:00 AM – 10:00 PM (Demo)',
    phone: '+91 90000 00106',
    email: 'jodhpurgate.demo@kesariyapur-demo.invalid',
    drugLicenceNo: 'DEMO-DL-RJ-006',
    gstin: 'DEMO-GST-006',
    isPrimaryWorkspace: false,
    isDemo: true,
    locationType: 'approximate_locality_reference',
  },
] as const;

/**
 * Overlays the centralized Bengaluru demo pharmacy locations onto any demo listing
 * array so cached browser-local envelopes never show stale localities or coordinates.
 */
export function applyDemoPharmacyLocations<
  T extends {
    pharmacyId: string;
    storeName?: string;
    locality: string;
    city: string;
    address?: string;
    pinCode?: string;
    latitude?: number;
    longitude?: number;
    timings: string;
  }
>(listings: T[]): T[] {
  return listings.map((item) => {
    const identity = getDemoPharmacyById(item.pharmacyId);
    if (!identity) return item;
    return {
      ...item,
      ...(typeof item.storeName === 'string' ? { storeName: identity.name } : {}),
      locality: identity.locality,
      city: identity.city,
      address: `${identity.locality}, ${identity.city}`,
      pinCode: identity.pinCode,
      latitude: identity.latitude,
      longitude: identity.longitude,
      timings: identity.timings,
    };
  });
}

const LEGACY_PRIMARY_DEMO_NAME_PATTERN =
  /^chandra\s+(?:medical\s+store|pharmacy|chemist|medico)(?:\s*\(\s*demo\s*\))?$/i;

/**
 * Safely normalizes legacy primary demo pharmacy display names (`Chandra ...`)
 * to the canonical source-of-truth name (`Swastika Pharmacy (Demo)`), without
 * altering unrelated custom names or resetting any demo records.
 */
export function normalizePrimaryDemoPharmacyName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return DEMO_PHARMACIES[0].name;
  if (LEGACY_PRIMARY_DEMO_NAME_PATTERN.test(trimmed)) {
    return DEMO_PHARMACIES[0].name;
  }
  return name;
}

/**
 * Safely normalizes legacy primary demo pharmacy document filenames persisted
 * in browser-local demo account storage without touching live account records.
 */
export function normalizePrimaryDemoFileName(fileName: string): string {
  if (!fileName) return fileName;
  return fileName.replace(/Chandra(?:MedicalStore|Pharmacy)/gi, 'SwastikaPharmacy');
}

export interface DemoClinicIdentity {
  id: string;
  ownerId: string;
  name: string;
  clinicType: ClinicType;
  specialty: string;
  registrationNo: string;
  gstExempt: true;
  registrationStatus: 'verified';
  locality: string;
  address: string;
  city: string;
  state: string;
  pinCode: string;
  latitude: number;
  longitude: number;
  phone: string;
  email: string;
  isDemo: true;
}

/**
 * Single fictional internal dispensary identity for Clinic Demo Preview.
 * Strictly for inventory, expiry, department indents, and procurement — no patient records.
 */
export const DEMO_CLINIC_IDENTITY: DemoClinicIdentity = {
  id: 'demo_clinic',
  ownerId: 'demo_clinic_owner',
  name: 'Seva Primary Health Dispensary (Demo)',
  clinicType: 'community_health',
  specialty: 'General OPD & Dispensary',
  registrationNo: 'DEMO-CLINIC-RJ-001',
  gstExempt: true,
  registrationStatus: 'verified',
  locality: 'Shastri Circle',
  address: '5, Shastri Circle Health Lane (Demo Address)',
  city: DEMO_REGION.city,
  state: DEMO_REGION.state,
  pinCode: '311904',
  latitude: 25.1632,
  longitude: 74.618,
  phone: '+91 90000 00201',
  email: 'dispensary.demo@kesariyapur-demo.invalid',
  isDemo: true,
};

/**
 * Three shared supplier identities reused with identical IDs across Pharmacy and Clinic.
 * Ranking inputs conform directly to the existing FairReach Bayesian smoothing engine.
 */
export const DEMO_SUPPLIERS: readonly SupplierProfile[] = [
  {
    id: 'sup_demo_rathore',
    name: 'Rathore Meditech Wholesale (Demo)',
    city: DEMO_REGION.city,
    locality: 'Old Mandi Gate',
    distanceKm: 2.0,
    drugLicenceStatus: 'verified',
    gstStatus: 'verified',
    confirmedOrdersCount: 248,
    onTimeRate: 94,
    accuracyRate: 97,
    isNewSmallSupplier: false,
    specialties: ['General OPD', 'Chronic Care', 'Antibiotics'],
    catalogSummary: ['Paracetamol 650 mg', 'Amoxycillin + Clavulanic Acid', 'Telmisartan 40 mg'],
    businessContact: '+91 90000 00301',
    isPublic: true,
    ownerId: 'demo_pharmacy',
  },
  {
    id: 'sup_demo_mewar',
    name: 'Mewar Micro Pharma Supply (Demo)',
    city: DEMO_REGION.city,
    locality: 'Station Link Road',
    distanceKm: 1.8,
    drugLicenceStatus: 'verified',
    gstStatus: 'verified',
    confirmedOrdersCount: 4,
    onTimeRate: 100,
    accuracyRate: 100,
    isNewSmallSupplier: true,
    specialties: ['Gastro', 'Respiratory', 'Essential Generics'],
    catalogSummary: ['Pantoprazole 40 mg', 'Montelukast + Levocetirizine', 'Cetirizine 10 mg'],
    businessContact: '+91 90000 00302',
    isPublic: true,
    ownerId: 'demo_pharmacy',
  },
  {
    id: 'sup_demo_suraj',
    name: 'Suraj Generic Co-operative (Demo)',
    city: DEMO_REGION.city,
    locality: 'Neem Bazaar',
    distanceKm: 1.3,
    drugLicenceStatus: 'verified',
    gstStatus: 'pending',
    confirmedOrdersCount: 2,
    onTimeRate: 100,
    accuracyRate: 100,
    isNewSmallSupplier: true,
    specialties: ['Affordable Generics', 'Supplements', 'Dispensary Staples'],
    catalogSummary: ['ORS WHO Formula', 'Metformin 500 mg SR', 'Azithromycin 500 mg'],
    businessContact: '+91 90000 00303',
    isPublic: true,
    ownerId: 'demo_pharmacy',
  },
] as const;

export const DEMO_CLINIC_SUPPLIER_REFS: readonly ClinicSupplierReference[] = DEMO_SUPPLIERS.map(
  ({
    id,
    name,
    city,
    drugLicenceStatus,
    gstStatus,
    onTimeRate,
    accuracyRate,
    businessContact,
  }) => ({
    id,
    name,
    city,
    drugLicenceStatus,
    gstStatus,
    onTimeRate,
    accuracyRate,
    businessContact,
  })
);

/**
 * Shared Pharmacy demo staff identities compatible with StaffMember in src/types/account.ts.
 */
export const DEMO_PHARMACY_STAFF: readonly StaffMember[] = [
  {
    id: 'staff-demo-owner',
    name: 'Ananya Rathore (Demo)',
    phone: '+91 90000 00101',
    email: 'ananya.demo@kesariyapur-demo.invalid',
    role: 'owner',
    active: true,
    addedAt: '2025-01-12',
  },
  {
    id: 'staff-demo-pharm-1',
    name: 'Vikram Joshi (Demo)',
    phone: '+91 90000 00111',
    email: 'vikram.demo@kesariyapur-demo.invalid',
    role: 'pharmacist',
    active: true,
    addedAt: '2025-03-04',
  },
  {
    id: 'staff-demo-inv-1',
    name: 'Kavita Solanki (Demo)',
    phone: '+91 90000 00112',
    email: 'kavita.demo@kesariyapur-demo.invalid',
    role: 'inventory_manager',
    active: true,
    addedAt: '2025-06-18',
  },
] as const;

/**
 * Exact default permission matrix copied from DEFAULT_CLINIC_ROLE_PERMISSIONS in clinicStore.ts
 * (kept local to avoid importing Firestore/store modules into demoEcosystem.ts).
 */
const CLINIC_ROLE_PERMISSION_MATRIX: Record<ClinicMemberRole, readonly ClinicPermission[]> = {
  owner: [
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
  ],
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

/**
 * Shared Clinic demo staff identities preserving existing role & permission semantics.
 * Includes an inactive `staff` account to demonstrate member deactivation without extra rights.
 */
export const DEMO_CLINIC_STAFF: readonly Omit<ClinicMember, 'createdAt' | 'updatedAt'>[] = [
  {
    id: DEMO_CLINIC_IDENTITY.ownerId,
    clinicId: DEMO_CLINIC_IDENTITY.id,
    uid: DEMO_CLINIC_IDENTITY.ownerId,
    ownerId: DEMO_CLINIC_IDENTITY.ownerId,
    name: 'Dr. Meera Gehlot (Demo)',
    email: 'meera.demo@kesariyapur-demo.invalid',
    phone: '+91 90000 00201',
    department: 'Administration',
    role: 'owner',
    permissions: [...CLINIC_ROLE_PERMISSION_MATRIX.owner],
    active: true,
  },
  {
    id: 'demo_clinic_pharmacist',
    clinicId: DEMO_CLINIC_IDENTITY.id,
    uid: 'demo_clinic_pharmacist',
    ownerId: DEMO_CLINIC_IDENTITY.ownerId,
    name: 'Ramesh Pareek (Demo)',
    email: 'ramesh.demo@kesariyapur-demo.invalid',
    phone: '+91 90000 00202',
    department: 'Central Dispensary',
    role: 'pharmacist',
    permissions: [...CLINIC_ROLE_PERMISSION_MATRIX.pharmacist],
    active: true,
    invitedByUid: DEMO_CLINIC_IDENTITY.ownerId,
  },
  {
    id: 'demo_clinic_nurse',
    clinicId: DEMO_CLINIC_IDENTITY.id,
    uid: 'demo_clinic_nurse',
    ownerId: DEMO_CLINIC_IDENTITY.ownerId,
    name: 'Sunita Verma (Demo)',
    email: 'sunita.demo@kesariyapur-demo.invalid',
    phone: '+91 90000 00203',
    department: 'OPD Nursing',
    role: 'nurse',
    permissions: [...CLINIC_ROLE_PERMISSION_MATRIX.nurse],
    active: true,
    invitedByUid: DEMO_CLINIC_IDENTITY.ownerId,
  },
  {
    id: 'demo_clinic_doctor',
    clinicId: DEMO_CLINIC_IDENTITY.id,
    uid: 'demo_clinic_doctor',
    ownerId: DEMO_CLINIC_IDENTITY.ownerId,
    name: 'Dr. Arjun Bhati (Demo)',
    email: 'arjun.demo@kesariyapur-demo.invalid',
    phone: '+91 90000 00204',
    department: 'General OPD',
    role: 'doctor',
    permissions: [...CLINIC_ROLE_PERMISSION_MATRIX.doctor],
    active: true,
    invitedByUid: DEMO_CLINIC_IDENTITY.ownerId,
  },
  {
    id: 'demo_clinic_staff_inactive',
    clinicId: DEMO_CLINIC_IDENTITY.id,
    uid: 'demo_clinic_staff_inactive',
    ownerId: DEMO_CLINIC_IDENTITY.ownerId,
    name: 'Deepak Sen (Demo)',
    email: 'deepak.demo@kesariyapur-demo.invalid',
    phone: '+91 90000 00205',
    department: 'Store Support',
    role: 'staff',
    permissions: [...CLINIC_ROLE_PERMISSION_MATRIX.staff],
    active: false,
    invitedByUid: DEMO_CLINIC_IDENTITY.ownerId,
  },
] as const;

/**
 * Helper to look up a fictional demo pharmacy by ID.
 */
export function getDemoPharmacyById(id: string): DemoPharmacyIdentity | undefined {
  return DEMO_PHARMACIES.find((p) => p.id === id);
}

/**
 * Helper to look up a shared demo supplier by ID.
 */
export function getDemoSupplierById(id: string): SupplierProfile | undefined {
  return DEMO_SUPPLIERS.find((s) => s.id === id);
}

/**
 * Detects synthetic FairMeds demo phone numbers so UI components never initiate
 * real `tel:` calls for fictional preview records.
 */
export function isSyntheticDemoPhone(phone: string | null | undefined): boolean {
  if (!phone) return false;
  const trimmed = phone.trim();
  if (/\(demo\)/i.test(trimmed) || /^DEMO-/i.test(trimmed)) return true;
  const digits = trimmed.replace(/\D/g, '');
  // Reserved fictional Kesariyapur demo range: +91 90000 00100 .. +91 90000 00399
  if (/^919000000[1-3]\d{2}$/.test(digits)) return true;
  if (/^9000000[1-3]\d{2}$/.test(digits)) return true;
  return false;
}

/**
 * Detects clearly synthetic `DEMO-...` registration identifiers.
 */
export function isSyntheticDemoIdentifier(value: string | null | undefined): boolean {
  if (!value) return false;
  return /^DEMO-/i.test(value.trim()) || /\(demo\)/i.test(value);
}
