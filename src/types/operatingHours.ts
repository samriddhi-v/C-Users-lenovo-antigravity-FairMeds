/**
 * Pure domain types for FairMeds pharmacy operating hours and temporary manual overrides.
 *
 * Design notes:
 * - No permanently stored `isOpen` boolean — status is always derived from
 *   `weeklySchedule`, `timezone`, optional active `override`, and current time.
 * - Backend-agnostic shape ready for future Firestore persistence.
 */

export type DayKey = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';

export const DAY_KEYS: readonly DayKey[] = [
  'mon',
  'tue',
  'wed',
  'thu',
  'fri',
  'sat',
  'sun',
] as const;

export interface TimeInterval {
  /** 24-hour `HH:mm` format (`00:00` – `23:59`). */
  open: string;
  /** 24-hour `HH:mm` format (`00:00` – `23:59`, or `24:00` for end-of-day / 24h). */
  close: string;
}

export interface DaySchedule {
  closed: boolean;
  intervals: TimeInterval[];
}

export type WeeklySchedule = Record<DayKey, DaySchedule>;

export type ManualOverrideMode = 'temp_closed' | 'temp_open';

export interface ManualStatusOverride {
  mode: ManualOverrideMode;
  /** ISO-8601 UTC timestamp when the override was created. */
  createdAt: string;
  /** ISO-8601 UTC timestamp when the override automatically expires (required, never indefinite). */
  expiresAt: string;
  /** Optional short note (e.g. "Lunch break", "Emergency refill desk"). */
  reason?: string;
  /** Actor identifier / display name for audit trail. */
  updatedBy?: string;
}

export interface PharmacyOperatingConfig {
  pharmacyId: string;
  /** Valid IANA timezone identifier (e.g. `'Asia/Kolkata'`). */
  timezone: string;
  weeklySchedule: WeeklySchedule;
  /** Active or expired manual override; expired overrides are automatically ignored. */
  override: ManualStatusOverride | null;
  /** ISO-8601 UTC timestamp of last update. */
  updatedAt: string;
  updatedBy?: string;
}

export type OperatingHoursMap = Record<string, PharmacyOperatingConfig>;

export type OperatingStatusSource = 'schedule' | 'manual_override' | 'unavailable';

export type OperatingStatusReason =
  | 'open_scheduled'
  | 'closed_scheduled'
  | 'closed_today'
  | 'manual_temp_closed'
  | 'manual_temp_open'
  | 'missing_schedule'
  | 'invalid_schedule';

export interface ScheduleTransition {
  kind: 'open' | 'close';
  dayKey: DayKey;
  /** Local `HH:mm` time in the pharmacy's timezone. */
  time: string;
  /** Absolute ISO-8601 UTC timestamp if resolved. */
  atIso: string | null;
  isToday: boolean;
  isTomorrow: boolean;
}

export interface EvaluatedOperatingStatus {
  pharmacyId: string;
  isOpen: boolean;
  statusSource: OperatingStatusSource;
  reason: OperatingStatusReason;
  timezone: string;
  localDayKey: DayKey | null;
  localMinutes: number | null;
  todayClosed: boolean;
  todayIntervals: TimeInterval[];
  /** Non-null ONLY when a valid, unexpired manual override is actively governing status. */
  activeOverride: ManualStatusOverride | null;
  /** True when a stored override existed but has passed its expiry time and is ignored. */
  overrideExpired: boolean;
  /** Next transition according to the automatic weekly schedule. */
  nextScheduledTransition: ScheduleTransition | null;
  /** Optional validation error detail when schedule is malformed/missing. */
  error?: string;
}

export interface OperatingHoursValidationResult {
  valid: boolean;
  errors: string[];
}
