import type { StaffRoleId } from '../types/account';
import {
  DAY_KEYS,
  type DayKey,
  type DaySchedule,
  type EvaluatedOperatingStatus,
  type ManualStatusOverride,
  type OperatingHoursMap,
  type OperatingHoursValidationResult,
  type PharmacyOperatingConfig,
  type ScheduleTransition,
  type TimeInterval,
  type WeeklySchedule,
} from '../types/operatingHours';
import type { Language } from '../types/fairmeds';

/**
 * Pure, timezone-aware operating-hours engine for FairMeds.
 *
 * Guarantees:
 * - Zero React, DOM, localStorage, or Firebase dependencies.
 * - Never trusts a permanently stored `isOpen` boolean.
 * - Handles split shifts (multiple intervals per day), closed days, 24-hour days,
 *   overnight shifts (e.g. 20:00 -> 02:00 or 08:30 -> 00:30), and DST-safe IANA timezones.
 * - Expired or malformed manual overrides are ignored automatically.
 * - Missing or malformed schedules fail safely as closed (`isOpen: false`).
 */

export const DEFAULT_DEMO_TIMEZONE = 'Asia/Kolkata';

const OPEN_TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const CLOSE_TIME_RE = /^(?:([01]\d|2[0-3]):([0-5]\d)|24:00)$/;
const MAX_OVERRIDE_DURATION_MS = 7 * 24 * 60 * 60 * 1000; // 7 days safety cap

const WEEKDAY_MAP: Record<string, DayKey> = {
  mon: 'mon',
  tue: 'tue',
  wed: 'wed',
  thu: 'thu',
  fri: 'fri',
  sat: 'sat',
  sun: 'sun',
};

export const DAY_LABELS: Record<DayKey, { en: string; shortEn: string; hi: string; shortHi: string }> = {
  mon: { en: 'Monday', shortEn: 'Mon', hi: 'सोमवार', shortHi: 'सोम' },
  tue: { en: 'Tuesday', shortEn: 'Tue', hi: 'मंगलवार', shortHi: 'मंगल' },
  wed: { en: 'Wednesday', shortEn: 'Wed', hi: 'बुधवार', shortHi: 'बुध' },
  thu: { en: 'Thursday', shortEn: 'Thu', hi: 'गुरुवार', shortHi: 'गुरु' },
  fri: { en: 'Friday', shortEn: 'Fri', hi: 'शुक्रवार', shortHi: 'शुक्र' },
  sat: { en: 'Saturday', shortEn: 'Sat', hi: 'शनिवार', shortHi: 'शनि' },
  sun: { en: 'Sunday', shortEn: 'Sun', hi: 'रविवार', shortHi: 'रवि' },
};

/**
 * Mirrors FairMeds' existing `STAFF_ROLE_INFO` matrix in `src/types/account.ts`:
 * owners, pharmacists, and inventory managers operate store controls;
 * `staff_member` (counter support) is read-only for store settings.
 */
export function canManageOperatingHours(role: StaffRoleId | undefined | null): boolean {
  return role === 'owner' || role === 'pharmacist' || role === 'inventory_manager';
}

export function isValidTimezone(timezone: unknown): timezone is string {
  if (typeof timezone !== 'string' || !timezone.trim()) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone }).format(new Date(0));
    return true;
  } catch {
    return false;
  }
}

export function parseOpenMinutes(hhmm: string): number | null {
  if (typeof hhmm !== 'string') return null;
  const match = OPEN_TIME_RE.exec(hhmm.trim());
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

export function parseCloseMinutes(hhmm: string): number | null {
  if (typeof hhmm !== 'string') return null;
  const trimmed = hhmm.trim();
  if (trimmed === '24:00') return 1440;
  const match = CLOSE_TIME_RE.exec(trimmed);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

export function isOvernightInterval(interval: TimeInterval): boolean {
  const open = parseOpenMinutes(interval.open);
  const close = parseCloseMinutes(interval.close);
  if (open === null || close === null) return false;
  return close < open;
}

export function isFullDayInterval(interval: TimeInterval): boolean {
  const open = parseOpenMinutes(interval.open);
  const close = parseCloseMinutes(interval.close);
  return open === 0 && close === 1440;
}

export function validateTimeInterval(interval: unknown): interval is TimeInterval {
  if (!interval || typeof interval !== 'object' || Array.isArray(interval)) return false;
  const rec = interval as Record<string, unknown>;
  if (typeof rec.open !== 'string' || typeof rec.close !== 'string') return false;
  const open = parseOpenMinutes(rec.open);
  const close = parseCloseMinutes(rec.close);
  if (open === null || close === null) return false;
  // Equal open and close (e.g. 09:00–09:00) is ambiguous/invalid; use 00:00–24:00 for 24h.
  if (open === close) return false;
  return true;
}

function intervalsOverlapOnDay(a: TimeInterval, b: TimeInterval): boolean {
  const aOpen = parseOpenMinutes(a.open)!;
  const aCloseRaw = parseCloseMinutes(a.close)!;
  const bOpen = parseOpenMinutes(b.open)!;
  const bCloseRaw = parseCloseMinutes(b.close)!;
  // Project today's slice in [0, 1440]: overnight interval covers [open, 1440] on its start day.
  const aEnd = aCloseRaw < aOpen ? 1440 : aCloseRaw;
  const bEnd = bCloseRaw < bOpen ? 1440 : bCloseRaw;
  return aOpen < bEnd && bOpen < aEnd;
}

export function validateWeeklySchedule(schedule: unknown): OperatingHoursValidationResult {
  const errors: string[] = [];
  if (!schedule || typeof schedule !== 'object' || Array.isArray(schedule)) {
    return { valid: false, errors: ['Weekly schedule is missing or invalid.'] };
  }

  const record = schedule as Record<string, unknown>;
  for (const dayKey of DAY_KEYS) {
    const rawDay = record[dayKey];
    const dayLabel = DAY_LABELS[dayKey].en;
    if (!rawDay || typeof rawDay !== 'object' || Array.isArray(rawDay)) {
      errors.push(`${dayLabel}: missing day schedule.`);
      continue;
    }
    const day = rawDay as Record<string, unknown>;
    if (typeof day.closed !== 'boolean') {
      errors.push(`${dayLabel}: closed flag must be boolean.`);
      continue;
    }
    if (!Array.isArray(day.intervals)) {
      errors.push(`${dayLabel}: intervals must be a list.`);
      continue;
    }
    if (!day.closed) {
      if (day.intervals.length === 0) {
        errors.push(`${dayLabel}: add at least one opening interval or mark the day closed.`);
        continue;
      }
      const validIntervals: TimeInterval[] = [];
      for (const iv of day.intervals) {
        if (!validateTimeInterval(iv)) {
          errors.push(`${dayLabel}: invalid interval (${JSON.stringify(iv)}).`);
        } else {
          validIntervals.push(iv);
        }
      }
      for (let i = 0; i < validIntervals.length; i += 1) {
        for (let j = i + 1; j < validIntervals.length; j += 1) {
          if (intervalsOverlapOnDay(validIntervals[i], validIntervals[j])) {
            errors.push(
              `${dayLabel}: overlapping intervals (${validIntervals[i].open}–${validIntervals[i].close} and ${validIntervals[j].open}–${validIntervals[j].close}).`
            );
          }
        }
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

export function isValidManualOverride(override: unknown): override is ManualStatusOverride {
  if (!override || typeof override !== 'object' || Array.isArray(override)) return false;
  const rec = override as Record<string, unknown>;
  if (rec.mode !== 'temp_closed' && rec.mode !== 'temp_open') return false;
  if (typeof rec.createdAt !== 'string' || Number.isNaN(Date.parse(rec.createdAt))) return false;
  if (typeof rec.expiresAt !== 'string' || Number.isNaN(Date.parse(rec.expiresAt))) return false;
  if (Date.parse(rec.expiresAt) <= Date.parse(rec.createdAt)) return false;
  return true;
}

export function isValidOperatingConfig(value: unknown): value is PharmacyOperatingConfig {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const rec = value as Record<string, unknown>;
  if (typeof rec.pharmacyId !== 'string' || !rec.pharmacyId.trim()) return false;
  if (!isValidTimezone(rec.timezone)) return false;
  if (!validateWeeklySchedule(rec.weeklySchedule).valid) return false;
  if (rec.override !== null && rec.override !== undefined && !isValidManualOverride(rec.override)) {
    return false;
  }
  if (typeof rec.updatedAt !== 'string' || Number.isNaN(Date.parse(rec.updatedAt))) return false;
  return true;
}

export function isValidOperatingHoursMap(value: unknown): value is OperatingHoursMap {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const rec = value as Record<string, unknown>;
  return Object.entries(rec).every(([key, entry]) => {
    if (!key.trim()) return false;
    return isValidOperatingConfig(entry) && entry.pharmacyId === key;
  });
}

export function isOverrideActive(
  override: ManualStatusOverride | null | undefined,
  nowMs: number
): boolean {
  if (!override || !isValidManualOverride(override)) return false;
  return Date.parse(override.expiresAt) > nowMs;
}

/** Ensures a manual override expiry timestamp is valid, in the future, and bounded. */
export function normalizeOverrideExpiry(
  expiresAtIso: string,
  nowMs: number = Date.now()
): { valid: boolean; expiresAt?: string; error?: string } {
  const parsed = Date.parse(expiresAtIso);
  if (Number.isNaN(parsed)) {
    return { valid: false, error: 'Please select a valid expiry date and time.' };
  }
  if (parsed <= nowMs) {
    return { valid: false, error: 'Expiry time must be in the future.' };
  }
  if (parsed - nowMs > MAX_OVERRIDE_DURATION_MS) {
    return { valid: false, error: 'Temporary overrides cannot last longer than 7 days.' };
  }
  return { valid: true, expiresAt: new Date(parsed).toISOString() };
}

interface LocalDateTimeParts {
  dayKey: DayKey;
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  hour: number; // 0..23
  minute: number; // 0..59
  minutesOfDay: number;
}

function getLocalParts(date: Date, timezone: string): LocalDateTimeParts {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    weekday: 'short',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = fmt.formatToParts(date);
  const pick = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value || '';
  const weekdayRaw = pick('weekday').toLowerCase().slice(0, 3);
  const dayKey = WEEKDAY_MAP[weekdayRaw] || 'mon';
  const year = Number(pick('year'));
  const month = Number(pick('month'));
  const day = Number(pick('day'));
  let hour = Number(pick('hour'));
  if (hour === 24) hour = 0; // Guard against engines formatting midnight as 24:00
  const minute = Number(pick('minute'));
  return {
    dayKey,
    year,
    month,
    day,
    hour,
    minute,
    minutesOfDay: hour * 60 + minute,
  };
}

function shiftDayKey(dayKey: DayKey, delta: number): DayKey {
  const idx = DAY_KEYS.indexOf(dayKey);
  return DAY_KEYS[((idx + delta) % 7 + 7) % 7];
}

function minutesToHHmm(totalMinutes: number): string {
  const clamped = ((totalMinutes % 1440) + 1440) % 1440;
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Converts a local calendar date + offset minutes (e.g. from today's start) inside
 * an IANA timezone to an approximate-then-exact UTC ISO timestamp (handles DST offsets cleanly).
 */
function localMinutesAheadToIso(
  nowMs: number,
  currentMinutesOfDay: number,
  daysAhead: number,
  targetMinutesOfDay: number,
  timezone: string
): string | null {
  try {
    const deltaMinutes = daysAhead * 1440 + (targetMinutesOfDay - currentMinutesOfDay);
    const guessMs = nowMs + deltaMinutes * 60_000;
    const guessDate = new Date(guessMs);
    const actual = getLocalParts(guessDate, timezone);
    const expectedMinutes = ((targetMinutesOfDay % 1440) + 1440) % 1440;
    let diff = expectedMinutes - actual.minutesOfDay;
    if (diff > 720) diff -= 1440;
    if (diff < -720) diff += 1440;
    return new Date(guessMs + diff * 60_000).toISOString();
  } catch {
    return null;
  }
}

/**
 * Computes end of the pharmacy's current local day (23:59 local time) as an ISO UTC string.
 */
export function getEndOfLocalDayIso(timezone: string, now: Date = new Date()): string {
  const tz = isValidTimezone(timezone) ? timezone : DEFAULT_DEMO_TIMEZONE;
  const parts = getLocalParts(now, tz);
  const candidate = localMinutesAheadToIso(now.getTime(), parts.minutesOfDay, 0, 23 * 60 + 59, tz);
  if (candidate && Date.parse(candidate) > now.getTime()) {
    return candidate;
  }
  return new Date(now.getTime() + 60 * 60_000).toISOString();
}

function getSortedDayIntervals(schedule: WeeklySchedule, dayKey: DayKey): TimeInterval[] {
  const day = schedule[dayKey];
  if (!day || day.closed || !Array.isArray(day.intervals)) return [];
  return [...day.intervals]
    .filter(validateTimeInterval)
    .sort((a, b) => (parseOpenMinutes(a.open) ?? 0) - (parseOpenMinutes(b.open) ?? 0));
}

interface ActiveWindowCheck {
  isOpen: boolean;
  activeCloseDaysAhead: number | null;
  activeCloseMinutes: number | null;
  activeCloseTimeLabel: string | null;
}

function checkScheduledOpenAt(
  schedule: WeeklySchedule,
  dayKey: DayKey,
  minutesOfDay: number
): ActiveWindowCheck {
  // 1. Check yesterday's overnight intervals (e.g. Sun 20:00 -> Mon 02:00)
  const prevDayKey = shiftDayKey(dayKey, -1);
  const prevIntervals = getSortedDayIntervals(schedule, prevDayKey);
  for (const iv of prevIntervals) {
    const open = parseOpenMinutes(iv.open)!;
    const close = parseCloseMinutes(iv.close)!;
    if (close < open && minutesOfDay < close) {
      return {
        isOpen: true,
        activeCloseDaysAhead: 0,
        activeCloseMinutes: close,
        activeCloseTimeLabel: iv.close,
      };
    }
  }

  // 2. Check today's intervals (normal, 24h, or starting overnight)
  const todayIntervals = getSortedDayIntervals(schedule, dayKey);
  for (const iv of todayIntervals) {
    const open = parseOpenMinutes(iv.open)!;
    const close = parseCloseMinutes(iv.close)!;
    if (open === 0 && close === 1440) {
      return {
        isOpen: true,
        activeCloseDaysAhead: 1,
        activeCloseMinutes: 0,
        activeCloseTimeLabel: '24:00',
      };
    }
    if (close > open && minutesOfDay >= open && minutesOfDay < close) {
      return {
        isOpen: true,
        activeCloseDaysAhead: close === 1440 ? 1 : 0,
        activeCloseMinutes: close,
        activeCloseTimeLabel: iv.close,
      };
    }
    if (close < open && minutesOfDay >= open) {
      return {
        isOpen: true,
        activeCloseDaysAhead: 1,
        activeCloseMinutes: close,
        activeCloseTimeLabel: iv.close,
      };
    }
  }

  return {
    isOpen: false,
    activeCloseDaysAhead: null,
    activeCloseMinutes: null,
    activeCloseTimeLabel: null,
  };
}

/**
 * Finds the next scheduled close time (if currently open by schedule) or
 * next scheduled open time (if currently closed by schedule).
 * Handles continuous back-to-back windows (e.g. 24-hour stores staying open across midnight).
 */
function findNextScheduledTransition(
  schedule: WeeklySchedule,
  local: LocalDateTimeParts,
  nowMs: number,
  timezone: string,
  currentlyScheduledOpen: boolean,
  activeCheck: ActiveWindowCheck
): ScheduleTransition | null {
  if (currentlyScheduledOpen && activeCheck.activeCloseDaysAhead !== null && activeCheck.activeCloseMinutes !== null) {
    // Check if it's effectively always open (24x7)
    const all24x7 = DAY_KEYS.every((d) => {
      const ivs = getSortedDayIntervals(schedule, d);
      return ivs.length === 1 && isFullDayInterval(ivs[0]);
    });
    if (all24x7) return null;

    let closeDayOffset = activeCheck.activeCloseDaysAhead;
    let closeMinute = activeCheck.activeCloseMinutes % 1440;
    let closeTime = activeCheck.activeCloseTimeLabel === '24:00' ? '00:00' : activeCheck.activeCloseTimeLabel!;

    // Merge contiguous midnight boundaries (e.g. 00:00–24:00 followed by 00:00–12:00 next day).
    for (let hop = 0; hop < 7; hop += 1) {
      const targetDay = shiftDayKey(local.dayKey, closeDayOffset);
      const nextIntervals = getSortedDayIntervals(schedule, targetDay);
      const cont = nextIntervals.find((iv) => parseOpenMinutes(iv.open) === closeMinute);
      if (!cont) break;
      const contOpen = parseOpenMinutes(cont.open)!;
      const contClose = parseCloseMinutes(cont.close)!;
      if (contClose === 1440 || contClose < contOpen) {
        closeDayOffset += 1;
        closeMinute = contClose % 1440;
        closeTime = contClose === 1440 ? '00:00' : cont.close;
      } else {
        closeMinute = contClose;
        closeTime = cont.close;
        break;
      }
    }

    const dayKey = shiftDayKey(local.dayKey, closeDayOffset);
    return {
      kind: 'close',
      dayKey,
      time: closeTime,
      atIso: localMinutesAheadToIso(nowMs, local.minutesOfDay, closeDayOffset, closeMinute, timezone),
      isToday: closeDayOffset === 0,
      isTomorrow: closeDayOffset === 1,
    };
  }

  // Currently closed by schedule -> find next opening interval up to 7 days ahead
  for (let offset = 0; offset <= 7; offset += 1) {
    const candidateDay = shiftDayKey(local.dayKey, offset);
    const intervals = getSortedDayIntervals(schedule, candidateDay);
    for (const iv of intervals) {
      const openMin = parseOpenMinutes(iv.open)!;
      if (offset === 0 && openMin <= local.minutesOfDay) continue;
      return {
        kind: 'open',
        dayKey: candidateDay,
        time: iv.open,
        atIso: localMinutesAheadToIso(nowMs, local.minutesOfDay, offset, openMin, timezone),
        isToday: offset === 0,
        isTomorrow: offset === 1,
      };
    }
  }

  return null;
}

function makeUnavailableStatus(
  pharmacyId: string,
  reason: 'missing_schedule' | 'invalid_schedule',
  timezone: string,
  error: string
): EvaluatedOperatingStatus {
  return {
    pharmacyId,
    isOpen: false,
    statusSource: 'unavailable',
    reason,
    timezone,
    localDayKey: null,
    localMinutes: null,
    todayClosed: true,
    todayIntervals: [],
    activeOverride: null,
    overrideExpired: false,
    nextScheduledTransition: null,
    error,
  };
}

/**
 * Primary reusable operating-status evaluator shared by Pharmacy and Patient workspaces.
 * Fails safely as `isOpen: false` if schedule or timezone is missing/malformed.
 */
export function evaluateOperatingStatus(
  config: PharmacyOperatingConfig | null | undefined,
  now: Date = new Date(),
  fallbackPharmacyId = ''
): EvaluatedOperatingStatus {
  if (!config || typeof config !== 'object') {
    return makeUnavailableStatus(
      fallbackPharmacyId,
      'missing_schedule',
      DEFAULT_DEMO_TIMEZONE,
      'Operating schedule has not been configured for this pharmacy.'
    );
  }

  const pharmacyId = config.pharmacyId || fallbackPharmacyId;
  if (!isValidTimezone(config.timezone)) {
    return makeUnavailableStatus(
      pharmacyId,
      'invalid_schedule',
      typeof config.timezone === 'string' ? config.timezone : DEFAULT_DEMO_TIMEZONE,
      'Pharmacy timezone is invalid.'
    );
  }

  const validation = validateWeeklySchedule(config.weeklySchedule);
  if (!validation.valid) {
    return makeUnavailableStatus(
      pharmacyId,
      'invalid_schedule',
      config.timezone,
      validation.errors[0] || 'Operating schedule is invalid.'
    );
  }

  const nowMs = now.getTime();
  const local = getLocalParts(now, config.timezone);
  const todaySchedule = config.weeklySchedule[local.dayKey];
  const todayIntervals = getSortedDayIntervals(config.weeklySchedule, local.dayKey);
  const todayClosed = Boolean(todaySchedule?.closed || todayIntervals.length === 0);

  const scheduleCheck = checkScheduledOpenAt(config.weeklySchedule, local.dayKey, local.minutesOfDay);
  const nextScheduledTransition = findNextScheduledTransition(
    config.weeklySchedule,
    local,
    nowMs,
    config.timezone,
    scheduleCheck.isOpen,
    scheduleCheck
  );

  // Check manual override (malformed or expired overrides are automatically ignored).
  let activeOverride: ManualStatusOverride | null = null;
  let overrideExpired = false;
  if (config.override) {
    if (isValidManualOverride(config.override)) {
      if (Date.parse(config.override.expiresAt) > nowMs) {
        activeOverride = config.override;
      } else {
        overrideExpired = true;
      }
    } else {
      overrideExpired = true;
    }
  }

  if (activeOverride) {
    const manualOpen = activeOverride.mode === 'temp_open';
    return {
      pharmacyId,
      isOpen: manualOpen,
      statusSource: 'manual_override',
      reason: manualOpen ? 'manual_temp_open' : 'manual_temp_closed',
      timezone: config.timezone,
      localDayKey: local.dayKey,
      localMinutes: local.minutesOfDay,
      todayClosed,
      todayIntervals,
      activeOverride,
      overrideExpired: false,
      nextScheduledTransition,
    };
  }

  return {
    pharmacyId,
    isOpen: scheduleCheck.isOpen,
    statusSource: 'schedule',
    reason: scheduleCheck.isOpen
      ? 'open_scheduled'
      : todayClosed
      ? 'closed_today'
      : 'closed_scheduled',
    timezone: config.timezone,
    localDayKey: local.dayKey,
    localMinutes: local.minutesOfDay,
    todayClosed,
    todayIntervals,
    activeOverride: null,
    overrideExpired,
    nextScheduledTransition,
  };
}

export function formatTime12h(hhmm: string): string {
  if (hhmm === '24:00') return '12:00 AM';
  const match = /^(\d{2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return hhmm;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (Number.isNaN(h) || Number.isNaN(m)) return hhmm;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const displayH = h % 12 === 0 ? 12 : h % 12;
  return `${displayH}:${String(m).padStart(2, '0')} ${suffix}`;
}

export function formatIntervalsLabel(
  intervals: readonly TimeInterval[],
  closed: boolean,
  lang: Language
): string {
  const hi = lang === 'hi';
  if (closed || intervals.length === 0) {
    return hi ? 'बंद' : 'Closed';
  }
  if (intervals.length === 1 && isFullDayInterval(intervals[0])) {
    return hi ? '24 घंटे खुला' : 'Open 24 hours';
  }
  return intervals
    .map((iv) => {
      const start = formatTime12h(iv.open);
      const end = formatTime12h(iv.close === '24:00' ? '00:00' : iv.close);
      const nextDay = isOvernightInterval(iv) ? (hi ? ' (अगला दिन)' : ' (+1 day)') : '';
      return `${start} – ${end}${nextDay}`;
    })
    .join(', ');
}

export function formatOverrideExpiry(
  expiresAtIso: string,
  timezone: string,
  lang: Language
): string {
  const date = new Date(expiresAtIso);
  if (Number.isNaN(date.getTime())) return expiresAtIso;
  const tz = isValidTimezone(timezone) ? timezone : DEFAULT_DEMO_TIMEZONE;
  try {
    return new Intl.DateTimeFormat(lang === 'hi' ? 'hi-IN' : 'en-IN', {
      timeZone: tz,
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(date);
  } catch {
    return date.toLocaleString();
  }
}

export function formatTransitionLabel(
  transition: ScheduleTransition | null,
  lang: Language
): string | null {
  if (!transition) return null;
  const hi = lang === 'hi';
  const timeLabel = formatTime12h(transition.time);
  const dayLabel = transition.isToday
    ? hi
      ? 'आज'
      : 'today'
    : transition.isTomorrow
    ? hi
      ? 'कल'
      : 'tomorrow'
    : hi
    ? DAY_LABELS[transition.dayKey].hi
    : DAY_LABELS[transition.dayKey].en;

  if (transition.kind === 'close') {
    return hi ? `${dayLabel} ${timeLabel} बजे बंद होगा` : `Closes ${dayLabel} at ${timeLabel}`;
  }
  return hi ? `${dayLabel} ${timeLabel} बजे खुलेगा` : `Opens ${dayLabel} at ${timeLabel}`;
}

export function formatLocalTimeNow(timezone: string, lang: Language, now: Date = new Date()): string {
  const tz = isValidTimezone(timezone) ? timezone : DEFAULT_DEMO_TIMEZONE;
  try {
    return new Intl.DateTimeFormat(lang === 'hi' ? 'hi-IN' : 'en-IN', {
      timeZone: tz,
      weekday: 'short',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(now);
  } catch {
    return now.toLocaleTimeString();
  }
}

export function makeEmptyDaySchedule(closed = false): DaySchedule {
  return {
    closed,
    intervals: closed ? [] : [{ open: '09:00', close: '21:00' }],
  };
}

export function buildUniformWeek(
  weekdayIntervals: TimeInterval[],
  options?: { saturday?: DaySchedule; sunday?: DaySchedule }
): WeeklySchedule {
  const clone = (ivs: TimeInterval[]) => ivs.map((iv) => ({ open: iv.open, close: iv.close }));
  const weekday: DaySchedule = { closed: false, intervals: clone(weekdayIntervals) };
  return {
    mon: { closed: weekday.closed, intervals: clone(weekday.intervals) },
    tue: { closed: weekday.closed, intervals: clone(weekday.intervals) },
    wed: { closed: weekday.closed, intervals: clone(weekday.intervals) },
    thu: { closed: weekday.closed, intervals: clone(weekday.intervals) },
    fri: { closed: weekday.closed, intervals: clone(weekday.intervals) },
    sat: options?.saturday
      ? { closed: options.saturday.closed, intervals: clone(options.saturday.intervals) }
      : { closed: weekday.closed, intervals: clone(weekday.intervals) },
    sun: options?.sunday
      ? { closed: options.sunday.closed, intervals: clone(options.sunday.intervals) }
      : { closed: true, intervals: [] },
  };
}

/**
 * Independent weekly schedules for all six Bengaluru demo pharmacies in `Asia/Kolkata`.
 */
export function createDefaultDemoOperatingHoursMap(
  updatedAt: string = new Date().toISOString()
): OperatingHoursMap {
  return {
    // 1. Swastika Pharmacy (Demo) — Indiranagar — Daily 08:00–22:00
    demo_pharmacy: {
      pharmacyId: 'demo_pharmacy',
      timezone: DEFAULT_DEMO_TIMEZONE,
      weeklySchedule: buildUniformWeek([{ open: '08:00', close: '22:00' }], {
        saturday: { closed: false, intervals: [{ open: '08:00', close: '22:00' }] },
        sunday: { closed: false, intervals: [{ open: '08:00', close: '22:00' }] },
      }),
      override: null,
      updatedAt,
      updatedBy: 'Swastika Pharmacy (Demo)',
    },
    // 2. Kaveri Care Pharmacy (Demo) — Koramangala — Daily 09:00–23:00
    demo_store_2: {
      pharmacyId: 'demo_store_2',
      timezone: DEFAULT_DEMO_TIMEZONE,
      weeklySchedule: buildUniformWeek([{ open: '09:00', close: '23:00' }], {
        saturday: { closed: false, intervals: [{ open: '09:00', close: '23:00' }] },
        sunday: { closed: false, intervals: [{ open: '09:00', close: '23:00' }] },
      }),
      override: null,
      updatedAt,
      updatedBy: 'Kaveri Care Pharmacy (Demo)',
    },
    // 3. Lalbagh Medico (Demo) — Jayanagar — Daily 08:30–21:30
    demo_store_3: {
      pharmacyId: 'demo_store_3',
      timezone: DEFAULT_DEMO_TIMEZONE,
      weeklySchedule: buildUniformWeek([{ open: '08:30', close: '21:30' }], {
        saturday: { closed: false, intervals: [{ open: '08:30', close: '21:30' }] },
        sunday: { closed: false, intervals: [{ open: '08:30', close: '21:30' }] },
      }),
      override: null,
      updatedAt,
      updatedBy: 'Lalbagh Medico (Demo)',
    },
    // 4. Sampige Janata Chemist (Demo) — Malleshwaram — Mon–Sat 09:00–21:00; Sun 10:00–18:00
    demo_store_4: {
      pharmacyId: 'demo_store_4',
      timezone: DEFAULT_DEMO_TIMEZONE,
      weeklySchedule: buildUniformWeek([{ open: '09:00', close: '21:00' }], {
        saturday: { closed: false, intervals: [{ open: '09:00', close: '21:00' }] },
        sunday: { closed: false, intervals: [{ open: '10:00', close: '18:00' }] },
      }),
      override: null,
      updatedAt,
      updatedBy: 'Sampige Janata Chemist (Demo)',
    },
    // 5. Agara Health Pharmacy (Demo) — HSR Layout — Daily 07:00–23:00
    demo_store_5: {
      pharmacyId: 'demo_store_5',
      timezone: DEFAULT_DEMO_TIMEZONE,
      weeklySchedule: buildUniformWeek([{ open: '07:00', close: '23:00' }], {
        saturday: { closed: false, intervals: [{ open: '07:00', close: '23:00' }] },
        sunday: { closed: false, intervals: [{ open: '07:00', close: '23:00' }] },
      }),
      override: null,
      updatedAt,
      updatedBy: 'Agara Health Pharmacy (Demo)',
    },
    // 6. Varthur Road Medical (Demo) — Whitefield — Daily 08:00–22:00
    demo_store_6: {
      pharmacyId: 'demo_store_6',
      timezone: DEFAULT_DEMO_TIMEZONE,
      weeklySchedule: buildUniformWeek([{ open: '08:00', close: '22:00' }], {
        saturday: { closed: false, intervals: [{ open: '08:00', close: '22:00' }] },
        sunday: { closed: false, intervals: [{ open: '08:00', close: '22:00' }] },
      }),
      override: null,
      updatedAt,
      updatedBy: 'Varthur Road Medical (Demo)',
    },
  };
}

export { minutesToHHmm };
