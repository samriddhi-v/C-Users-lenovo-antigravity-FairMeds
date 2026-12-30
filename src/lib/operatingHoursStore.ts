import { DEMO_ECOSYSTEM_ID, normalizePrimaryDemoPharmacyName } from './demoEcosystem';
import {
  loadDemoEnvelope,
  saveDemoEnvelope,
  subscribeDemoStorageEvent,
  type DemoLoadResult,
} from './demoPersistence';
import {
  createDefaultDemoOperatingHoursMap,
  DEFAULT_DEMO_TIMEZONE,
  isValidOperatingHoursMap,
  isValidTimezone,
  normalizeOverrideExpiry,
  validateWeeklySchedule,
} from './operatingHours';
import type {
  ManualOverrideMode,
  ManualStatusOverride,
  OperatingHoursMap,
  PharmacyOperatingConfig,
  WeeklySchedule,
} from '../types/operatingHours';

/**
 * Separately versioned browser-local persistence module for pharmacy operating hours
 * and temporary manual overrides.
 *
 * Isolation & compatibility:
 * - Uses its own storage key (`fairmeds_demo_operating_hours_v1`) so existing
 *   Pharmacy (v4), Patient (v2), and Clinic (v2) demo schema versions stay unchanged.
 * - Zero Firebase imports. Designed behind a minimal repository boundary so a future
 *   Firestore/API-backed implementation can replace it without touching UI logic.
 * - Limitation: localStorage is browser-local and does not sync across different devices.
 */

export const OPERATING_HOURS_DEMO_STORAGE_KEY = 'fairmeds_demo_operating_hours_v1';
export const OPERATING_HOURS_DEMO_SCHEMA_VERSION = 2;
const OPERATING_HOURS_UPDATED_EVENT = 'fairmeds:operating-hours-updated';

export interface OperatingHoursRepository {
  loadAll(): DemoLoadResult<OperatingHoursMap>;
  getByPharmacyId(pharmacyId: string): PharmacyOperatingConfig | null;
  saveSchedule(params: {
    pharmacyId: string;
    weeklySchedule: WeeklySchedule;
    timezone?: string;
    updatedBy?: string;
  }): { ok: boolean; error?: string; config?: PharmacyOperatingConfig };
  setOverride(params: {
    pharmacyId: string;
    mode: ManualOverrideMode;
    expiresAt: string;
    reason?: string;
    updatedBy?: string;
    nowMs?: number;
  }): { ok: boolean; error?: string; config?: PharmacyOperatingConfig };
  clearOverride(params: {
    pharmacyId: string;
    updatedBy?: string;
  }): { ok: boolean; error?: string; config?: PharmacyOperatingConfig };
  resetPharmacy(pharmacyId: string): OperatingHoursMap;
  resetAll(): OperatingHoursMap;
  subscribe(listener: (nextMap: OperatingHoursMap) => void): () => void;
}

function emitOperatingHoursUpdated(nextMap: OperatingHoursMap): void {
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent<OperatingHoursMap>(OPERATING_HOURS_UPDATED_EVENT, { detail: nextMap })
      );
    }
  } catch {
    // Ignore event dispatch errors in restricted contexts.
  }
}

function persistMap(nextMap: OperatingHoursMap): void {
  saveDemoEnvelope<OperatingHoursMap>(
    OPERATING_HOURS_DEMO_STORAGE_KEY,
    OPERATING_HOURS_DEMO_SCHEMA_VERSION,
    nextMap,
    DEMO_ECOSYSTEM_ID
  );
  emitOperatingHoursUpdated(nextMap);
}

/**
 * Safely normalizes legacy primary demo pharmacy display names inside `updatedBy`
 * fields without modifying schedules, overrides, timestamps, or schema version.
 */
export function normalizeDemoOperatingHoursNames(map: OperatingHoursMap): {
  map: OperatingHoursMap;
  changed: boolean;
} {
  const primary = map.demo_pharmacy;
  if (!primary) return { map, changed: false };

  const nextUpdatedBy =
    typeof primary.updatedBy === 'string'
      ? normalizePrimaryDemoPharmacyName(primary.updatedBy)
      : primary.updatedBy;
  const nextOverrideUpdatedBy =
    primary.override && typeof primary.override.updatedBy === 'string'
      ? normalizePrimaryDemoPharmacyName(primary.override.updatedBy)
      : primary.override?.updatedBy;

  const updatedByChanged = nextUpdatedBy !== primary.updatedBy;
  const overrideChanged =
    Boolean(primary.override) && nextOverrideUpdatedBy !== primary.override?.updatedBy;

  if (!updatedByChanged && !overrideChanged) {
    return { map, changed: false };
  }

  return {
    changed: true,
    map: {
      ...map,
      demo_pharmacy: {
        ...primary,
        ...(updatedByChanged ? { updatedBy: nextUpdatedBy } : {}),
        ...(overrideChanged && primary.override
          ? { override: { ...primary.override, updatedBy: nextOverrideUpdatedBy } }
          : {}),
      },
    },
  };
}

/**
 * Loads operating-hours map safely without overwriting malformed entries silently;
 * corrupted storage recovers cleanly to default Kesariyapur schedules.
 */
export function loadDemoOperatingHours(allowWrite = true): DemoLoadResult<OperatingHoursMap> {
  const loaded = loadDemoEnvelope<OperatingHoursMap>({
    key: OPERATING_HOURS_DEMO_STORAGE_KEY,
    schemaVersion: OPERATING_HOURS_DEMO_SCHEMA_VERSION,
    ecosystemId: DEMO_ECOSYSTEM_ID,
    createDefault: createDefaultDemoOperatingHoursMap,
    validate: isValidOperatingHoursMap,
    workspaceLabel: 'Pharmacy Operating Hours',
    allowWrite,
  });
  const normalized = normalizeDemoOperatingHoursNames(loaded.state);
  if (normalized.changed && allowWrite) {
    saveDemoEnvelope<OperatingHoursMap>(
      OPERATING_HOURS_DEMO_STORAGE_KEY,
      OPERATING_HOURS_DEMO_SCHEMA_VERSION,
      normalized.map,
      DEMO_ECOSYSTEM_ID
    );
  }
  return normalized.changed ? { ...loaded, state: normalized.map } : loaded;
}

export function createLocalDemoOperatingHoursRepository(): OperatingHoursRepository {
  return {
    loadAll() {
      return loadDemoOperatingHours(true);
    },

    getByPharmacyId(pharmacyId: string) {
      if (!pharmacyId.trim()) return null;
      const map = loadDemoOperatingHours(false).state;
      return map[pharmacyId] ?? null;
    },

    saveSchedule({ pharmacyId, weeklySchedule, timezone, updatedBy }) {
      const id = pharmacyId.trim();
      if (!id) {
        return { ok: false, error: 'Pharmacy ID is required.' };
      }

      const scheduleCheck = validateWeeklySchedule(weeklySchedule);
      if (!scheduleCheck.valid) {
        return { ok: false, error: scheduleCheck.errors[0] || 'Invalid weekly schedule.' };
      }

      const loaded = loadDemoOperatingHours(true).state;
      const existing = loaded[id];
      const nextTimezone = timezone ?? existing?.timezone ?? DEFAULT_DEMO_TIMEZONE;
      if (!isValidTimezone(nextTimezone)) {
        return { ok: false, error: 'Please specify a valid IANA timezone.' };
      }

      const nextConfig: PharmacyOperatingConfig = {
        pharmacyId: id,
        timezone: nextTimezone,
        weeklySchedule,
        override: existing?.override ?? null,
        updatedAt: new Date().toISOString(),
        updatedBy: updatedBy?.trim() || existing?.updatedBy,
      };

      const nextMap: OperatingHoursMap = { ...loaded, [id]: nextConfig };
      persistMap(nextMap);
      return { ok: true, config: nextConfig };
    },

    setOverride({ pharmacyId, mode, expiresAt, reason, updatedBy, nowMs = Date.now() }) {
      const id = pharmacyId.trim();
      if (!id) {
        return { ok: false, error: 'Pharmacy ID is required.' };
      }

      const expiryCheck = normalizeOverrideExpiry(expiresAt, nowMs);
      if (!expiryCheck.valid || !expiryCheck.expiresAt) {
        return { ok: false, error: expiryCheck.error || 'Invalid expiry time.' };
      }

      const loaded = loadDemoOperatingHours(true).state;
      const existing = loaded[id];
      if (!existing) {
        return {
          ok: false,
          error: 'Operating schedule not found for this pharmacy. Configure weekly hours first.',
        };
      }

      const override: ManualStatusOverride = {
        mode,
        createdAt: new Date(nowMs).toISOString(),
        expiresAt: expiryCheck.expiresAt,
        ...(reason && reason.trim() ? { reason: reason.trim().slice(0, 140) } : {}),
        ...(updatedBy && updatedBy.trim() ? { updatedBy: updatedBy.trim() } : {}),
      };

      const nextConfig: PharmacyOperatingConfig = {
        ...existing,
        override,
        updatedAt: new Date(nowMs).toISOString(),
        updatedBy: updatedBy?.trim() || existing.updatedBy,
      };

      const nextMap: OperatingHoursMap = { ...loaded, [id]: nextConfig };
      persistMap(nextMap);
      return { ok: true, config: nextConfig };
    },

    clearOverride({ pharmacyId, updatedBy }) {
      const id = pharmacyId.trim();
      if (!id) {
        return { ok: false, error: 'Pharmacy ID is required.' };
      }

      const loaded = loadDemoOperatingHours(true).state;
      const existing = loaded[id];
      if (!existing) {
        return { ok: false, error: 'Operating schedule not found for this pharmacy.' };
      }

      const nextConfig: PharmacyOperatingConfig = {
        ...existing,
        override: null,
        updatedAt: new Date().toISOString(),
        updatedBy: updatedBy?.trim() || existing.updatedBy,
      };

      const nextMap: OperatingHoursMap = { ...loaded, [id]: nextConfig };
      persistMap(nextMap);
      return { ok: true, config: nextConfig };
    },

    resetPharmacy(pharmacyId: string) {
      const defaults = createDefaultDemoOperatingHoursMap();
      const loaded = loadDemoOperatingHours(true).state;
      const nextMap: OperatingHoursMap = { ...loaded };
      if (defaults[pharmacyId]) {
        nextMap[pharmacyId] = defaults[pharmacyId];
      } else {
        delete nextMap[pharmacyId];
      }
      persistMap(nextMap);
      return nextMap;
    },

    resetAll() {
      const defaults = createDefaultDemoOperatingHoursMap();
      persistMap(defaults);
      return defaults;
    },

    subscribe(listener) {
      const emitNormalized = (nextMap: OperatingHoursMap) => {
        listener(normalizeDemoOperatingHoursNames(nextMap).map);
      };
      const unsubStorage = subscribeDemoStorageEvent<OperatingHoursMap>(
        OPERATING_HOURS_DEMO_STORAGE_KEY,
        OPERATING_HOURS_DEMO_SCHEMA_VERSION,
        isValidOperatingHoursMap,
        emitNormalized
      );
      if (typeof window === 'undefined') return unsubStorage;

      const onSameTab = (event: Event) => {
        const custom = event as CustomEvent<OperatingHoursMap>;
        if (custom.detail && isValidOperatingHoursMap(custom.detail)) {
          emitNormalized(custom.detail);
        }
      };
      window.addEventListener(OPERATING_HOURS_UPDATED_EVENT, onSameTab);
      return () => {
        unsubStorage();
        window.removeEventListener(OPERATING_HOURS_UPDATED_EVENT, onSameTab);
      };
    },
  };
}

/** Shared browser-local repository instance for FairMeds Demo Preview mode. */
export const demoOperatingHoursRepo: OperatingHoursRepository =
  createLocalDemoOperatingHoursRepository();

/** Scoped reset helper called by Pharmacy demo reset without affecting other pharmacies. */
export function resetDemoPharmacyOperatingHours(pharmacyId: string): void {
  demoOperatingHoursRepo.resetPharmacy(pharmacyId);
}
