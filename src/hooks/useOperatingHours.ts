import { useCallback, useEffect, useState } from 'react';
import {
  evaluateOperatingStatus,
  isOverrideActive,
} from '../lib/operatingHours';
import {
  demoOperatingHoursRepo,
  loadDemoOperatingHours,
} from '../lib/operatingHoursStore';
import type {
  EvaluatedOperatingStatus,
  ManualOverrideMode,
  OperatingHoursMap,
  PharmacyOperatingConfig,
  WeeklySchedule,
} from '../types/operatingHours';

const POLL_INTERVAL_MS = 30_000;

export interface UseOperatingHoursOptions {
  /**
   * When true, uses the isolated browser-local demo operating-hours store.
   * When false (live mode without backend schedule collection yet), returns an empty map
   * so unconfigured pharmacies fail safely as unavailable without leaking demo data.
   */
  isPreviewMode: boolean;
}

export function useOperatingHours({ isPreviewMode }: UseOperatingHoursOptions) {
  const [configs, setConfigs] = useState<OperatingHoursMap>(() =>
    isPreviewMode ? loadDemoOperatingHours(true).state : {}
  );
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // Re-sync when switching between Demo Preview and Live modes.
  useEffect(() => {
    if (isPreviewMode) {
      setConfigs(loadDemoOperatingHours(true).state);
    } else {
      setConfigs({});
    }
    setNowMs(Date.now());
  }, [isPreviewMode]);

  // Subscribe to same-tab updates and cross-tab localStorage updates in Preview mode.
  useEffect(() => {
    if (!isPreviewMode) return;
    return demoOperatingHoursRepo.subscribe((nextMap) => {
      setConfigs(nextMap);
      setNowMs(Date.now());
    });
  }, [isPreviewMode]);

  // Keep clock advancing smoothly AND fire right when the soonest active override expires.
  useEffect(() => {
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, POLL_INTERVAL_MS);

    let soonestExpiry = Infinity;
    for (const cfg of Object.values(configs)) {
      if (isOverrideActive(cfg.override, nowMs)) {
        const exp = Date.parse(cfg.override!.expiresAt);
        if (exp > nowMs && exp < soonestExpiry) {
          soonestExpiry = exp;
        }
      }
    }

    let expiryTimer: number | undefined;
    if (Number.isFinite(soonestExpiry)) {
      const waitMs = Math.min(Math.max(soonestExpiry - nowMs + 50, 250), 2_147_000_000);
      expiryTimer = window.setTimeout(() => {
        setNowMs(Date.now());
      }, waitMs);
    }

    return () => {
      window.clearInterval(interval);
      if (expiryTimer !== undefined) window.clearTimeout(expiryTimer);
    };
  }, [configs, nowMs]);

  const getConfig = useCallback(
    (pharmacyId: string): PharmacyOperatingConfig | null => {
      if (!pharmacyId) return null;
      return configs[pharmacyId] ?? null;
    },
    [configs]
  );

  const getStatus = useCallback(
    (pharmacyId: string): EvaluatedOperatingStatus => {
      const cfg = pharmacyId ? configs[pharmacyId] ?? null : null;
      return evaluateOperatingStatus(cfg, new Date(nowMs), pharmacyId);
    },
    [configs, nowMs]
  );

  const isOpen = useCallback(
    (pharmacyId: string): boolean => getStatus(pharmacyId).isOpen,
    [getStatus]
  );

  const updateSchedule = useCallback(
    (params: {
      pharmacyId: string;
      weeklySchedule: WeeklySchedule;
      timezone?: string;
      updatedBy?: string;
    }) => {
      if (!isPreviewMode) {
        return {
          ok: false,
          error: 'Live operating-hours backend sync is not yet configured for cloud pharmacies.',
        };
      }
      return demoOperatingHoursRepo.saveSchedule(params);
    },
    [isPreviewMode]
  );

  const setManualOverride = useCallback(
    (params: {
      pharmacyId: string;
      mode: ManualOverrideMode;
      expiresAt: string;
      reason?: string;
      updatedBy?: string;
    }) => {
      if (!isPreviewMode) {
        return {
          ok: false,
          error: 'Live operating-hours backend sync is not yet configured for cloud pharmacies.',
        };
      }
      return demoOperatingHoursRepo.setOverride(params);
    },
    [isPreviewMode]
  );

  const clearManualOverride = useCallback(
    (params: { pharmacyId: string; updatedBy?: string }) => {
      if (!isPreviewMode) {
        return {
          ok: false,
          error: 'Live operating-hours backend sync is not yet configured for cloud pharmacies.',
        };
      }
      return demoOperatingHoursRepo.clearOverride(params);
    },
    [isPreviewMode]
  );

  const resetPharmacyConfig = useCallback(
    (pharmacyId: string) => {
      if (!isPreviewMode) return;
      demoOperatingHoursRepo.resetPharmacy(pharmacyId);
    },
    [isPreviewMode]
  );

  return {
    configs,
    nowMs,
    getConfig,
    getStatus,
    isOpen,
    updateSchedule,
    setManualOverride,
    clearManualOverride,
    resetPharmacyConfig,
  };
}
