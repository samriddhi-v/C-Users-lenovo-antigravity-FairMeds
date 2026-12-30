import type { WorkspaceState } from './demoStore';
import type { DemoClinicState } from './demoClinicData';
import type { PharmacySortMode } from './location';
import { isValidDeliveryFeedbackRecord } from './deliveryFeedback';

/**
 * Browser-local persistence layer strictly for FairMeds Demo Preview mode.
 *
 * Guarantees:
 * - Contains ZERO Firebase imports and NEVER reads or writes Firestore.
 * - Uses separate, clearly namespaced keys for Pharmacy, Patient, and Clinic.
 * - Wraps every record in a schema-versioned envelope for safe upgrades.
 * - Validates loaded records and recovers gracefully from malformed/corrupted
 *   or incompatible storage without crashing the workspace.
 * - Fails safely when localStorage is unavailable (e.g., private browsing/quota).
 * - Supports cross-tab synchronization via the browser `storage` event.
 *
 * Limitation: localStorage is browser-local and does not sync across devices or
 * different browsers.
 */

export const PHARMACY_DEMO_STORAGE_KEY = 'fairmeds_demo_pharmacy_v1';
export const LEGACY_PHARMACY_DEMO_STORAGE_KEY = 'fairmeds_demo_state_v2';
export const PATIENT_DEMO_STORAGE_KEY = 'fairmeds_demo_patient_v1';
export const CLINIC_DEMO_STORAGE_KEY = 'fairmeds_demo_clinic_v1';

export const PHARMACY_DEMO_SCHEMA_VERSION = 4;
export const PATIENT_DEMO_SCHEMA_VERSION = 2;
export const CLINIC_DEMO_SCHEMA_VERSION = 2;

/**
 * Unified demo dataset version status:
 * - Phase 6C (active): `fairmeds_demo_pharmacy_v1` (3 -> 4), `fairmeds_demo_patient_v1` (1 -> 2),
 *                      and isolated demo account reset for `fairmeds_account_ext_v1_demo`.
 * - Phase 6D (active): `fairmeds_demo_clinic_v1` (1 -> 2).
 *                      Existing browser-local pre-v2 Bengaluru Clinic demo edits cleanly
 *                      re-seed once to `kesariyapur-demo-v1`.
 *
 * Live Firebase / Firestore accounts and data are NEVER affected by these versions.
 */
export const PLANNED_UNIFIED_DEMO_SCHEMA_VERSIONS = {
  pharmacy: 4,
  patient: 2,
  clinic: 2,
} as const;

export interface DemoStorageEnvelope<T> {
  schemaVersion: number;
  /** Optional dataset tag (e.g. `'kesariyapur-demo-v1'`) introduced for safe future upgrades. */
  ecosystemId?: string;
  updatedAt: string;
  data: T;
}

export interface DemoLoadResult<T> {
  state: T;
  recovered: boolean;
  migrated: boolean;
  notice?: string;
}

/**
 * Non-destructive helper used by future Phase 6C/6D loaders to inspect whether a
 * stored envelope predates the target unified demo ecosystem ID.
 */
export function needsEcosystemUpgrade(
  storedEcosystemId: string | undefined,
  targetEcosystemId: string
): boolean {
  return storedEcosystemId !== targetEcosystemId;
}

export interface PatientDemoPrefs {
  queryText: string;
  localityFilter: string;
  statusFilter: 'all' | 'in_stock' | 'verified_recent' | 'stale' | 'unavailable';
  sortMode: PharmacySortMode;
  selectedLocalityId?: string;
  maxDistanceKm?: number | null;
}

export const DEFAULT_PATIENT_DEMO_PREFS: PatientDemoPrefs = {
  queryText: '',
  localityFilter: '',
  statusFilter: 'in_stock',
  sortMode: 'distance',
  selectedLocalityId: 'indiranagar',
  maxDistanceKm: null,
};

function canUseLocalStorage(): boolean {
  try {
    return typeof window !== 'undefined' && Boolean(window.localStorage);
  } catch {
    return false;
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isArray(value: unknown): value is unknown[] {
  return Array.isArray(value);
}

/** Validate core Pharmacy WorkspaceState structure to reject malformed/corrupted payloads. */
export function isValidPharmacyDemoState(value: unknown): value is WorkspaceState {
  if (!isPlainObject(value)) return false;
  const pharmacy = value.pharmacy;
  if (!isPlainObject(pharmacy) || typeof pharmacy.id !== 'string' || typeof pharmacy.name !== 'string') {
    return false;
  }
  const requiredArrays = [
    'medicines',
    'batches',
    'stockLogs',
    'invoices',
    'rescueCases',
    'supplierOrders',
    'poolRequests',
    'suppliers',
    'pools',
    'publicAvailability',
  ] as const;
  if (!requiredArrays.every((k) => isArray(value[k]))) return false;
  if (value.deliveryFeedback !== undefined) {
    if (
      !isArray(value.deliveryFeedback) ||
      !value.deliveryFeedback.every((entry) => isValidDeliveryFeedbackRecord(entry))
    ) {
      return false;
    }
  }
  return true;
}

/** Validate core DemoClinicState structure to reject malformed/corrupted payloads. */
export function isValidClinicDemoState(value: unknown): value is DemoClinicState {
  if (!isPlainObject(value)) return false;
  const profile = value.profile;
  if (!isPlainObject(profile) || typeof profile.id !== 'string' || typeof profile.name !== 'string') {
    return false;
  }
  const requiredArrays = [
    'members',
    'medicines',
    'batches',
    'stockLogs',
    'requirements',
    'supplierOrders',
    'suppliers',
  ] as const;
  if (!requiredArrays.every((k) => isArray(value[k]))) return false;
  return isPlainObject(value.orderLineItems);
}

/** Validate Patient Demo search/filter preferences (never stores GPS coordinates). */
export function isValidPatientDemoPrefs(value: unknown): value is PatientDemoPrefs {
  if (!isPlainObject(value)) return false;
  const validStatuses = new Set(['all', 'in_stock', 'verified_recent', 'stale', 'unavailable']);
  const validSorts = new Set(['distance', 'freshness', 'availability']);
  const localityIdOk =
    value.selectedLocalityId === undefined || typeof value.selectedLocalityId === 'string';
  const maxDistanceOk =
    value.maxDistanceKm === undefined ||
    value.maxDistanceKm === null ||
    (typeof value.maxDistanceKm === 'number' &&
      Number.isFinite(value.maxDistanceKm) &&
      value.maxDistanceKm > 0);
  return (
    typeof value.queryText === 'string' &&
    typeof value.localityFilter === 'string' &&
    typeof value.statusFilter === 'string' &&
    validStatuses.has(value.statusFilter) &&
    typeof value.sortMode === 'string' &&
    validSorts.has(value.sortMode) &&
    localityIdOk &&
    maxDistanceOk
  );
}

export function saveDemoEnvelope<T>(
  key: string,
  schemaVersion: number,
  data: T,
  ecosystemId?: string
): boolean {
  if (!canUseLocalStorage()) return false;
  try {
    const envelope: DemoStorageEnvelope<T> = {
      schemaVersion,
      ...(ecosystemId ? { ecosystemId } : {}),
      updatedAt: new Date().toISOString(),
      data,
    };
    window.localStorage.setItem(key, JSON.stringify(envelope));
    return true;
  } catch {
    // Gracefully handle quota exceeded or restricted browsing contexts.
    return false;
  }
}

export function removeDemoKey(key: string): void {
  if (!canUseLocalStorage()) return;
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore storage removal errors.
  }
}

export function loadDemoEnvelope<T>(options: {
  key: string;
  schemaVersion: number;
  ecosystemId?: string;
  createDefault: () => T;
  validate: (value: unknown) => value is T;
  migrateLegacy?: (rawLegacy: unknown) => T | null;
  legacyKey?: string;
  workspaceLabel: string;
  /** When false (e.g. non-preview routes), avoids mutating localStorage. */
  allowWrite?: boolean;
}): DemoLoadResult<T> {
  const {
    key,
    schemaVersion,
    ecosystemId,
    createDefault,
    validate,
    migrateLegacy,
    legacyKey,
    workspaceLabel,
    allowWrite = true,
  } = options;

  if (!canUseLocalStorage()) {
    return { state: createDefault(), recovered: false, migrated: false };
  }

  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(key);
  } catch {
    return { state: createDefault(), recovered: false, migrated: false };
  }

  if (raw !== null) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (isPlainObject(parsed) && typeof parsed.schemaVersion === 'number' && 'data' in parsed) {
        const storedEco =
          typeof parsed.ecosystemId === 'string' ? parsed.ecosystemId : undefined;
        const ecoMatches = !ecosystemId || !needsEcosystemUpgrade(storedEco, ecosystemId);

        if (parsed.schemaVersion === schemaVersion && ecoMatches && validate(parsed.data)) {
          return { state: parsed.data, recovered: false, migrated: false };
        }
        // Attempt migration from an older compatible schema version or ecosystem tag.
        if (
          (parsed.schemaVersion < schemaVersion || !ecoMatches) &&
          migrateLegacy
        ) {
          const migrated = migrateLegacy(parsed.data);
          if (migrated && validate(migrated)) {
            if (allowWrite) {
              saveDemoEnvelope(key, schemaVersion, migrated, ecosystemId);
            }
            return {
              state: migrated,
              recovered: false,
              migrated: true,
              notice: `${workspaceLabel} demo data was updated to the latest format while preserving your saved entries.`,
            };
          }
        }
        // Incompatible or superseded demo seed — cleanly restore current defaults.
        const fresh = createDefault();
        if (allowWrite) {
          saveDemoEnvelope(key, schemaVersion, fresh, ecosystemId);
        }
        return {
          state: fresh,
          recovered: true,
          migrated: false,
          notice: !ecoMatches || parsed.schemaVersion < schemaVersion
            ? `${workspaceLabel} demo data was upgraded to the latest unified Kesariyapur (Demo) dataset.`
            : `Saved ${workspaceLabel} demo data used an incompatible format and was cleanly restored to defaults.`,
        };
      }

      // Raw JSON existed without a valid versioned envelope — restore clean defaults.
      const fresh = createDefault();
      if (allowWrite) {
        saveDemoEnvelope(key, schemaVersion, fresh, ecosystemId);
      }
      return {
        state: fresh,
        recovered: true,
        migrated: false,
        notice: `Saved ${workspaceLabel} demo data could not be verified and was restored to defaults.`,
      };
    } catch {
      const fresh = createDefault();
      if (allowWrite) {
        saveDemoEnvelope(key, schemaVersion, fresh, ecosystemId);
      }
      return {
        state: fresh,
        recovered: true,
        migrated: false,
        notice: `Corrupted ${workspaceLabel} demo storage was detected and restored to defaults.`,
      };
    }
  }

  // Optional one-time migration from a legacy unversioned storage key (e.g. Pharmacy v2).
  if (legacyKey && migrateLegacy) {
    try {
      const legacyRaw = window.localStorage.getItem(legacyKey);
      if (legacyRaw) {
        const parsedLegacy: unknown = JSON.parse(legacyRaw);
        const migrated = migrateLegacy(parsedLegacy);
        if (migrated && validate(migrated)) {
          if (allowWrite) {
            saveDemoEnvelope(key, schemaVersion, migrated, ecosystemId);
          }
          return {
            state: migrated,
            recovered: false,
            migrated: true,
            notice: `${workspaceLabel} demo entries were upgraded to the latest versioned storage format.`,
          };
        }
      }
    } catch {
      // Fall through to clean defaults without crashing.
    }
  }

  const fresh = createDefault();
  if (allowWrite) {
    saveDemoEnvelope(key, schemaVersion, fresh, ecosystemId);
  }
  return { state: fresh, recovered: false, migrated: false };
}

/**
 * Subscribe to cross-tab `localStorage` changes for a specific demo storage key.
 * Keeps multiple open tabs of the same demo workspace consistent.
 */
export function subscribeDemoStorageEvent<T>(
  key: string,
  schemaVersion: number,
  validate: (value: unknown) => value is T,
  onSync: (nextState: T) => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const listener = (event: StorageEvent) => {
    if (event.key !== key || !event.newValue) return;
    try {
      const parsed: unknown = JSON.parse(event.newValue);
      if (
        isPlainObject(parsed) &&
        parsed.schemaVersion === schemaVersion &&
        validate(parsed.data)
      ) {
        onSync(parsed.data);
      }
    } catch {
      // Ignore malformed cross-tab updates.
    }
  };
  window.addEventListener('storage', listener);
  return () => window.removeEventListener('storage', listener);
}
