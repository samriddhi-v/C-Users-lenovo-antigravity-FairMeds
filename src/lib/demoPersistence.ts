import type { WorkspaceState } from './demoStore';
import type { DemoClinicState } from './demoClinicData';
import type { PharmacySortMode } from './location';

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

export const PHARMACY_DEMO_SCHEMA_VERSION = 3;
export const PATIENT_DEMO_SCHEMA_VERSION = 1;
export const CLINIC_DEMO_SCHEMA_VERSION = 1;

export interface DemoStorageEnvelope<T> {
  schemaVersion: number;
  updatedAt: string;
  data: T;
}

export interface DemoLoadResult<T> {
  state: T;
  recovered: boolean;
  migrated: boolean;
  notice?: string;
}

export interface PatientDemoPrefs {
  queryText: string;
  localityFilter: string;
  statusFilter: 'all' | 'in_stock' | 'verified_recent' | 'stale' | 'unavailable';
  sortMode: PharmacySortMode;
}

export const DEFAULT_PATIENT_DEMO_PREFS: PatientDemoPrefs = {
  queryText: '',
  localityFilter: '',
  statusFilter: 'all',
  sortMode: 'freshness',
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
  return requiredArrays.every((k) => isArray(value[k]));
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
  return (
    typeof value.queryText === 'string' &&
    typeof value.localityFilter === 'string' &&
    typeof value.statusFilter === 'string' &&
    validStatuses.has(value.statusFilter) &&
    typeof value.sortMode === 'string' &&
    validSorts.has(value.sortMode)
  );
}

export function saveDemoEnvelope<T>(key: string, schemaVersion: number, data: T): boolean {
  if (!canUseLocalStorage()) return false;
  try {
    const envelope: DemoStorageEnvelope<T> = {
      schemaVersion,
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
        if (parsed.schemaVersion === schemaVersion && validate(parsed.data)) {
          return { state: parsed.data, recovered: false, migrated: false };
        }
        // Attempt migration from an older compatible schema version.
        if (parsed.schemaVersion < schemaVersion && migrateLegacy) {
          const migrated = migrateLegacy(parsed.data);
          if (migrated && validate(migrated)) {
            if (allowWrite) {
              saveDemoEnvelope(key, schemaVersion, migrated);
            }
            return {
              state: migrated,
              recovered: false,
              migrated: true,
              notice: `${workspaceLabel} demo data was updated to the latest format while preserving your saved entries.`,
            };
          }
        }
        // Incompatible or invalid stored envelope — restore clean defaults.
        const fresh = createDefault();
        if (allowWrite) {
          saveDemoEnvelope(key, schemaVersion, fresh);
        }
        return {
          state: fresh,
          recovered: true,
          migrated: false,
          notice: `Saved ${workspaceLabel} demo data used an incompatible format and was cleanly restored to defaults.`,
        };
      }

      // Raw JSON existed without a valid versioned envelope — restore clean defaults.
      const fresh = createDefault();
      if (allowWrite) {
        saveDemoEnvelope(key, schemaVersion, fresh);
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
        saveDemoEnvelope(key, schemaVersion, fresh);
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
            saveDemoEnvelope(key, schemaVersion, migrated);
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
    saveDemoEnvelope(key, schemaVersion, fresh);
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
