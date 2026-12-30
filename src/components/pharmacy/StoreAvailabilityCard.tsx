import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Clock,
  MapPin,
  PauseCircle,
  PlayCircle,
  Plus,
  RotateCcw,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  DAY_LABELS,
  DEFAULT_DEMO_TIMEZONE,
  evaluateOperatingStatus,
  formatIntervalsLabel,
  formatLocalTimeNow,
  formatOverrideExpiry,
  formatTransitionLabel,
  getEndOfLocalDayIso,
  isOvernightInterval,
  makeEmptyDaySchedule,
  validateWeeklySchedule,
} from '../../lib/operatingHours';
import {
  DAY_KEYS,
  type DayKey,
  type EvaluatedOperatingStatus,
  type ManualOverrideMode,
  type PharmacyOperatingConfig,
  type TimeInterval,
  type WeeklySchedule,
} from '../../types/operatingHours';
import type { Language } from '../../types/fairmeds';

interface StoreAvailabilityCardProps {
  lang: Language;
  pharmacyId: string;
  pharmacyName: string;
  locationLabel?: string;
  isPreviewMode: boolean;
  canManage: boolean;
  actorLabel?: string;
  config: PharmacyOperatingConfig | null;
  status: EvaluatedOperatingStatus;
  onSaveSchedule: (params: {
    pharmacyId: string;
    weeklySchedule: WeeklySchedule;
    timezone?: string;
    updatedBy?: string;
  }) => { ok: boolean; error?: string };
  onSetOverride: (params: {
    pharmacyId: string;
    mode: ManualOverrideMode;
    expiresAt: string;
    reason?: string;
    updatedBy?: string;
  }) => { ok: boolean; error?: string };
  onClearOverride: (params: {
    pharmacyId: string;
    updatedBy?: string;
  }) => { ok: boolean; error?: string };
}

function cloneSchedule(schedule: WeeklySchedule): WeeklySchedule {
  const next = {} as WeeklySchedule;
  for (const day of DAY_KEYS) {
    const src = schedule[day];
    next[day] = {
      closed: Boolean(src?.closed),
      intervals: Array.isArray(src?.intervals)
        ? src.intervals.map((iv) => ({ open: iv.open, close: iv.close }))
        : [],
    };
  }
  return next;
}

function toDatetimeLocalValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

type DurationPreset = '30m' | '1h' | '2h' | '4h' | 'eod' | 'custom';

function computePresetExpiryIso(
  preset: DurationPreset,
  customValue: string,
  timezone: string,
  nowMs: number
): string {
  switch (preset) {
    case '30m':
      return new Date(nowMs + 30 * 60_000).toISOString();
    case '1h':
      return new Date(nowMs + 60 * 60_000).toISOString();
    case '2h':
      return new Date(nowMs + 2 * 60 * 60_000).toISOString();
    case '4h':
      return new Date(nowMs + 4 * 60 * 60_000).toISOString();
    case 'eod':
      return getEndOfLocalDayIso(timezone, new Date(nowMs));
    case 'custom': {
      const parsed = Date.parse(customValue);
      return Number.isNaN(parsed) ? '' : new Date(parsed).toISOString();
    }
  }
}

export const StoreAvailabilityCard: React.FC<StoreAvailabilityCardProps> = ({
  lang,
  pharmacyId,
  pharmacyName,
  locationLabel,
  isPreviewMode,
  canManage,
  actorLabel,
  config,
  status,
  onSaveSchedule,
  onSetOverride,
  onClearOverride,
}) => {
  const hi = lang === 'hi';
  const timezone = status.timezone || config?.timezone || DEFAULT_DEMO_TIMEZONE;

  const [overrideModalMode, setOverrideModalMode] = useState<ManualOverrideMode | null>(null);
  const [preset, setPreset] = useState<DurationPreset>('1h');
  const [customExpiry, setCustomExpiry] = useState(() =>
    toDatetimeLocalValue(new Date(Date.now() + 2 * 60 * 60_000))
  );
  const [overrideReason, setOverrideReason] = useState('');
  const [overrideError, setOverrideError] = useState<string | null>(null);

  const [hoursModalOpen, setHoursModalOpen] = useState(false);
  const [draftSchedule, setDraftSchedule] = useState<WeeklySchedule | null>(null);
  const [hoursError, setHoursError] = useState<string | null>(null);

  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!feedback) return;
    const id = window.setTimeout(() => setFeedback(null), 4000);
    return () => window.clearTimeout(id);
  }, [feedback]);

  useEffect(() => {
    if (!overrideModalMode && !hoursModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOverrideModalMode(null);
        setHoursModalOpen(false);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [overrideModalMode, hoursModalOpen]);

  // Preview what automatic schedule status would be if manual override were cancelled right now.
  const automaticPreview = useMemo(() => {
    if (!config) return null;
    return evaluateOperatingStatus({ ...config, override: null }, new Date(), pharmacyId);
  }, [config, pharmacyId]);

  const controlsEnabled = isPreviewMode && canManage && Boolean(config);

  const openOverrideDialog = (mode: ManualOverrideMode) => {
    setOverrideError(null);
    setOverrideReason('');
    setPreset(mode === 'temp_closed' ? '1h' : '2h');
    setCustomExpiry(toDatetimeLocalValue(new Date(Date.now() + 2 * 60 * 60_000)));
    setOverrideModalMode(mode);
  };

  const openWeeklyHoursDialog = () => {
    if (!config) return;
    setDraftSchedule(cloneSchedule(config.weeklySchedule));
    setHoursError(null);
    setHoursModalOpen(true);
  };

  const handleConfirmOverride = () => {
    if (!overrideModalMode) return;
    const nowMs = Date.now();
    const expiresAt = computePresetExpiryIso(preset, customExpiry, timezone, nowMs);
    if (!expiresAt) {
      setOverrideError(
        hi
          ? 'कृपया एक मान्य समाप्ति तिथि और समय चुनें।'
          : 'Please choose a valid expiry date and time.'
      );
      return;
    }
    const res = onSetOverride({
      pharmacyId,
      mode: overrideModalMode,
      expiresAt,
      reason: overrideReason,
      updatedBy: actorLabel || pharmacyName,
    });
    if (!res.ok) {
      setOverrideError(res.error || (hi ? 'अस्थायी स्थिति सहेजी नहीं जा सकी।' : 'Could not apply override.'));
      return;
    }
    setOverrideModalMode(null);
    setFeedback(
      overrideModalMode === 'temp_closed'
        ? hi
          ? 'फ़ार्मेसी अस्थायी रूप से बंद कर दी गई है और मरीज़ खोज से छिपा दी गई है।'
          : 'Store temporarily closed and excluded from Patient default search results.'
        : hi
        ? 'फ़ार्मेसी निर्धारित समय से बाहर अस्थायी रूप से खोल दी गई है।'
        : 'Store temporarily opened until the selected expiry time.'
    );
  };

  const handleReopenOrCancelOverride = () => {
    const res = onClearOverride({
      pharmacyId,
      updatedBy: actorLabel || pharmacyName,
    });
    if (!res.ok) {
      setFeedback(res.error || null);
      return;
    }
    const willBeOpen = automaticPreview?.isOpen ?? false;
    setFeedback(
      willBeOpen
        ? hi
          ? 'मैनुअल ओवरराइड हटा दिया गया — साप्ताहिक समय के अनुसार फ़ार्मेसी अब खुली है।'
          : 'Manual override cleared — store is now Open under your automatic schedule.'
        : hi
        ? 'मैनुअल ओवरराइड हटा दिया गया — निर्धारित समय समाप्त होने से फ़ार्मेसी बंद रहेगी।'
        : 'Manual override cleared — automatic schedule restored (currently Closed).'
    );
  };

  const handleToggleDayClosed = (dayKey: DayKey) => {
    if (!draftSchedule) return;
    const current = draftSchedule[dayKey];
    const nextClosed = !current.closed;
    setDraftSchedule({
      ...draftSchedule,
      [dayKey]: nextClosed
        ? { closed: true, intervals: [] }
        : {
            closed: false,
            intervals:
              current.intervals.length > 0
                ? current.intervals
                : makeEmptyDaySchedule(false).intervals,
          },
    });
    setHoursError(null);
  };

  const handleUpdateInterval = (
    dayKey: DayKey,
    idx: number,
    field: keyof TimeInterval,
    value: string
  ) => {
    if (!draftSchedule) return;
    const nextIntervals = draftSchedule[dayKey].intervals.map((iv, i) =>
      i === idx ? { ...iv, [field]: value } : iv
    );
    setDraftSchedule({
      ...draftSchedule,
      [dayKey]: { ...draftSchedule[dayKey], intervals: nextIntervals },
    });
    setHoursError(null);
  };

  const handleAddInterval = (dayKey: DayKey) => {
    if (!draftSchedule) return;
    const existing = draftSchedule[dayKey].intervals;
    const nextIv: TimeInterval =
      existing.length === 0
        ? { open: '09:00', close: '21:00' }
        : { open: '16:30', close: '21:30' };
    setDraftSchedule({
      ...draftSchedule,
      [dayKey]: {
        closed: false,
        intervals: [...existing, nextIv],
      },
    });
    setHoursError(null);
  };

  const handleRemoveInterval = (dayKey: DayKey, idx: number) => {
    if (!draftSchedule) return;
    const nextIntervals = draftSchedule[dayKey].intervals.filter((_, i) => i !== idx);
    setDraftSchedule({
      ...draftSchedule,
      [dayKey]: {
        closed: nextIntervals.length === 0,
        intervals: nextIntervals,
      },
    });
    setHoursError(null);
  };

  const handleSaveWeeklyHours = () => {
    if (!draftSchedule) return;
    const check = validateWeeklySchedule(draftSchedule);
    if (!check.valid) {
      setHoursError(check.errors[0] || (hi ? 'अमान्य समय अनुसूची।' : 'Invalid schedule.'));
      return;
    }
    const res = onSaveSchedule({
      pharmacyId,
      weeklySchedule: draftSchedule,
      timezone,
      updatedBy: actorLabel || pharmacyName,
    });
    if (!res.ok) {
      setHoursError(res.error || (hi ? 'समय सहेजा नहीं जा सका।' : 'Could not save hours.'));
      return;
    }
    setHoursModalOpen(false);
    setFeedback(
      hi
        ? 'साप्ताहिक खुलने का समय अपडेट कर दिया गया है।'
        : 'Weekly operating hours updated.'
    );
  };

  const todaySummary =
    status.statusSource === 'unavailable'
      ? hi
        ? 'समय अनुसूची कॉन्फ़िगर नहीं है'
        : 'Schedule unavailable'
      : formatIntervalsLabel(status.todayIntervals, status.todayClosed, lang);

  const nextTransitionText = formatTransitionLabel(status.nextScheduledTransition, lang);
  const localTimeLabel = formatLocalTimeNow(timezone, lang);
  const isManual = status.statusSource === 'manual_override';
  const isManualClosed = status.reason === 'manual_temp_closed';
  const isManualOpen = status.reason === 'manual_temp_open';

  const badgeClasses = status.isOpen
    ? 'bg-[var(--fm-success-bg)] border-[var(--fm-success-border)] text-[var(--fm-success-fg)]'
    : 'bg-[var(--fm-danger-bg)] border-[var(--fm-danger-border)] text-[var(--fm-danger-fg)]';

  return (
    <section
      aria-label={hi ? 'दुकान उपलब्धता और खुलने का समय' : 'Store Availability & Operating Hours'}
      className="fm-card rounded-2xl overflow-hidden"
    >
      <div className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        {/* Left: Status, source, today's hours & next transition */}
        <div className="min-w-0 space-y-2.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border text-xs font-semibold ${badgeClasses}`}
            >
              {status.isOpen ? (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <XCircle className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>
                {status.isOpen
                  ? hi
                    ? 'अभी खुला है'
                    : 'Open Now'
                  : hi
                  ? 'अभी बंद है'
                  : 'Closed Now'}
              </span>
            </span>

            <span className="text-xs font-medium text-[var(--fm-text-soft)]">
              {status.statusSource === 'manual_override'
                ? isManualClosed
                  ? hi
                    ? 'मैनुअल ओवरराइड · अस्थायी रूप से बंद'
                    : 'Manual override · Temporarily closed'
                  : hi
                  ? 'मैनुअल ओवरराइड · अस्थायी रूप से खुला'
                  : 'Manual override · Temporarily open'
                : status.statusSource === 'unavailable'
                ? hi
                  ? 'अनुसूची उपलब्ध नहीं — सुरक्षित रूप से बंद'
                  : 'No valid schedule — safely marked closed'
                : hi
                ? 'स्वचालित साप्ताहिक समय के अनुसार'
                : 'Automatic schedule'}
            </span>

            {status.overrideExpired && (
              <span className="text-[11px] font-medium text-[var(--fm-muted)]">
                ({hi ? 'पिछला ओवरराइड समाप्त' : 'Previous override expired'})
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--fm-text-soft)]">
            {locationLabel && (
              <span className="inline-flex items-center gap-1.5 text-[var(--fm-text-soft)]">
                <MapPin className="w-3.5 h-3.5 text-[var(--fm-accent)] shrink-0" />
                <span>{locationLabel}</span>
                <span className="text-[var(--fm-muted)]">·</span>
              </span>
            )}

            <span className="inline-flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-[var(--fm-accent)] shrink-0" />
              <span>
                <strong className="text-[var(--fm-heading)] font-medium">
                  {hi ? 'आज:' : 'Today:'}
                </strong>{' '}
                <span className="tabular-nums">{todaySummary}</span>
              </span>
            </span>

            {nextTransitionText && (
              <span className="inline-flex items-center gap-1.5 text-[var(--fm-muted)]">
                <span>·</span>
                <span className="tabular-nums">{nextTransitionText}</span>
              </span>
            )}

            <span className="inline-flex items-center gap-1.5 text-[var(--fm-muted)] font-mono text-[11px] tabular-nums">
              <span>·</span>
              <span>
                {localTimeLabel} ({timezone})
              </span>
            </span>
          </div>

          {/* Active Override Banner */}
          {isManual && status.activeOverride && (
            <div
              className={`rounded-xl border px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2 ${
                isManualClosed
                  ? 'bg-[var(--fm-danger-bg)]/60 border-[var(--fm-danger-border)] text-[var(--fm-danger-fg)]'
                  : 'bg-[var(--fm-warn-bg)]/70 border-[var(--fm-warn-border)] text-[var(--fm-warn-fg)]'
              }`}
            >
              <div className="min-w-0 space-y-0.5">
                <p className="font-semibold">
                  {isManualClosed
                    ? hi
                      ? 'मैनुअल अस्थायी बंदी सक्रिय — मरीज़ खोज से छिपा है'
                      : 'Manual temporary closure active — hidden from Patient default results'
                    : hi
                    ? 'मैनुअल अस्थायी खुलापन सक्रिय'
                    : 'Manual temporary open active'}
                </p>
                <p className="text-[11px] opacity-90 tabular-nums">
                  {hi ? 'समाप्ति:' : 'Expires:'}{' '}
                  {formatOverrideExpiry(status.activeOverride.expiresAt, timezone, lang)}
                  {status.activeOverride.reason ? ` · ${status.activeOverride.reason}` : ''}
                </p>
              </div>
              {controlsEnabled && (
                <button
                  type="button"
                  onClick={handleReopenOrCancelOverride}
                  className="fm-focus min-h-[34px] px-3 py-1 rounded-lg border border-current/25 bg-[var(--fm-surface)] text-[var(--fm-text)] font-semibold whitespace-nowrap cursor-pointer hover:bg-[var(--fm-hover)] transition-colors"
                >
                  {isManualClosed
                    ? hi
                      ? 'पुनः खोलें'
                      : 'Reopen'
                    : hi
                    ? 'ओवरराइड रद्द करें'
                    : 'Cancel override'}
                </button>
              )}
            </div>
          )}

          {!isPreviewMode && (
            <p className="text-[11px] text-[var(--fm-muted)] flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-[var(--fm-warn-fg)]" />
              <span>
                {hi
                  ? 'लाइव क्लाउड फ़ार्मेसी के लिए संचालन समय बैकएंड अभी कॉन्फ़िगर नहीं है; डेमो प्रीव्यू में स्थानीय नियंत्रण सक्रिय हैं।'
                  : 'Operating hours backend sync is not yet configured for live cloud stores. Controls run locally in Demo Preview only.'}
              </span>
            </p>
          )}

          {isPreviewMode && !canManage && (
            <p className="text-[11px] text-[var(--fm-muted)]">
              {hi
                ? 'खुलने का समय और अस्थायी बंदी केवल अधिकृत मालिक/फ़ार्मासिस्ट/इन्वेंटरी मैनेजर बदल सकते हैं।'
                : 'Only authorised owners, pharmacists, or inventory managers can change operating hours.'}
            </p>
          )}

          {feedback && (
            <p role="status" className="text-xs font-medium text-[var(--fm-success-fg)]">
              {feedback}
            </p>
          )}
        </div>

        {/* Right: Scoped Owner / Staff Controls */}
        {controlsEnabled && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isManualClosed ? (
              <button
                type="button"
                onClick={handleReopenOrCancelOverride}
                className="fm-focus min-h-[40px] px-3.5 py-2 rounded-xl bg-[var(--fm-primary-bg)] hover:bg-[var(--fm-primary-hover)] text-[var(--fm-primary-fg)] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{hi ? 'पुनः खोलें (स्वचालित)' : 'Reopen'}</span>
              </button>
            ) : status.isOpen ? (
              <button
                type="button"
                onClick={() => openOverrideDialog('temp_closed')}
                className="fm-focus min-h-[40px] px-3.5 py-2 rounded-xl border border-[var(--fm-danger-border)] bg-[var(--fm-danger-bg)] hover:brightness-95 text-[var(--fm-danger-fg)] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
              >
                <PauseCircle className="w-3.5 h-3.5" />
                <span>{hi ? 'अस्थायी रूप से बंद करें' : 'Temporarily Close'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => openOverrideDialog('temp_open')}
                className="fm-focus min-h-[40px] px-3.5 py-2 rounded-xl border border-[var(--fm-success-border)] bg-[var(--fm-success-bg)] hover:brightness-95 text-[var(--fm-success-fg)] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
              >
                <PlayCircle className="w-3.5 h-3.5" />
                <span>{hi ? 'अस्थायी रूप से खोलें' : 'Temporarily Open'}</span>
              </button>
            )}

            {isManualOpen && (
              <button
                type="button"
                onClick={() => openOverrideDialog('temp_closed')}
                className="fm-focus min-h-[40px] px-3.5 py-2 rounded-xl border border-[var(--fm-danger-border)] bg-[var(--fm-surface)] hover:bg-[var(--fm-danger-bg)] text-[var(--fm-danger-fg)] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
              >
                <PauseCircle className="w-3.5 h-3.5" />
                <span>{hi ? 'बंद करें' : 'Close Now'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={openWeeklyHoursDialog}
              className="fm-focus min-h-[40px] px-3.5 py-2 rounded-xl border border-[var(--fm-border-strong)] bg-[var(--fm-surface)] hover:bg-[var(--fm-hover)] text-[var(--fm-text)] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
            >
              <CalendarClock className="w-3.5 h-3.5 text-[var(--fm-accent)]" />
              <span>{hi ? 'साप्ताहिक समय प्रबंधित करें' : 'Manage Hours'}</span>
            </button>
          </div>
        )}
      </div>

      {/* Temporary Close / Temporary Open Modal */}
      {overrideModalMode && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={
            overrideModalMode === 'temp_closed'
              ? hi
                ? 'अस्थायी रूप से बंद करें'
                : 'Temporarily close pharmacy'
              : hi
              ? 'अस्थायी रूप से खोलें'
              : 'Temporarily open pharmacy'
          }
          className="fixed inset-0 z-[60] bg-[var(--fm-overlay)] flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setOverrideModalMode(null);
          }}
        >
          <div
            style={{ boxShadow: 'var(--fm-shadow-modal)' }}
            className="w-full max-w-md rounded-2xl border border-[var(--fm-border-strong)] bg-[var(--fm-surface-elevated)] p-6 space-y-4 fm-modal-in"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold font-display text-[var(--fm-heading)]">
                  {overrideModalMode === 'temp_closed'
                    ? hi
                      ? 'अस्थायी रूप से बंद करें'
                      : 'Temporarily close store'
                    : hi
                    ? 'अस्थायी रूप से खोलें'
                    : 'Temporarily open store'}
                </h2>
                <p className="text-xs text-[var(--fm-muted)] mt-1 leading-relaxed">
                  {overrideModalMode === 'temp_closed'
                    ? hi
                      ? `${pharmacyName} मरीज़ों के डिफ़ॉल्ट खोज परिणामों से तुरंत हट जाएगा। अवधि समाप्त होते ही स्वचालित समय वापस लागू हो जाएगा।`
                      : `${pharmacyName} will immediately be excluded from Patient default results. Your automatic schedule resumes automatically when this expires.`
                    : hi
                    ? `सामान्य समय से बाहर ${pharmacyName} को अस्थायी रूप से खुला दिखाएँ। अवधि समाप्त होते ही स्वचालित समय लागू होगा।`
                    : `Show ${pharmacyName} as Open outside regular hours until the chosen expiry time, then return to automatic scheduling.`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOverrideModalMode(null)}
                aria-label={hi ? 'बंद करें' : 'Close dialog'}
                className="fm-focus min-h-[36px] min-w-[36px] rounded-lg border border-[var(--fm-border-strong)] bg-[var(--fm-surface-2)] text-[var(--fm-heading)] flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-[var(--fm-heading)]">
                {hi ? 'अवधि चुनें (समाप्ति अनिवार्य)' : 'Duration (automatic expiry required)'}
              </p>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    ['30m', hi ? '30 मिनट' : '30 mins'],
                    ['1h', hi ? '1 घंटा' : '1 hour'],
                    ['2h', hi ? '2 घंटे' : '2 hours'],
                    ['4h', hi ? '4 घंटे' : '4 hours'],
                    ['eod', hi ? 'आज रात तक' : 'End of day'],
                    ['custom', hi ? 'कस्टम समय' : 'Custom'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setPreset(key);
                      setOverrideError(null);
                    }}
                    className={`fm-focus min-h-[38px] px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                      preset === key
                        ? 'bg-[var(--fm-primary-bg)] border-[var(--fm-primary-bg)] text-[var(--fm-primary-fg)]'
                        : 'bg-[var(--fm-surface)] border-[var(--fm-border-strong)] text-[var(--fm-text)] hover:bg-[var(--fm-hover)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {preset === 'custom' && (
              <div className="space-y-1">
                <label
                  htmlFor="override-custom-expiry"
                  className="text-xs font-medium text-[var(--fm-text-soft)]"
                >
                  {hi ? 'समाप्ति तिथि व समय' : 'Expires at (local browser time)'}
                </label>
                <input
                  id="override-custom-expiry"
                  type="datetime-local"
                  value={customExpiry}
                  onChange={(e) => {
                    setCustomExpiry(e.target.value);
                    setOverrideError(null);
                  }}
                  className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-[var(--fm-border-strong)] bg-[var(--fm-input-bg)] text-sm text-[var(--fm-text)]"
                />
              </div>
            )}

            <div className="space-y-1">
              <label
                htmlFor="override-reason"
                className="text-xs font-medium text-[var(--fm-text-soft)]"
              >
                {hi ? 'वैकल्पिक कारण' : 'Optional note'}
              </label>
              <input
                id="override-reason"
                type="text"
                maxLength={140}
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                placeholder={
                  overrideModalMode === 'temp_closed'
                    ? hi
                      ? 'जैसे: दोपहर का अवकाश / स्टॉक जाँच'
                      : 'e.g. Lunch break, stock audit'
                    : hi
                    ? 'जैसे: आपातकालीन रात्रि सेवा'
                    : 'e.g. Late emergency refill counter'
                }
                className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-[var(--fm-border-strong)] bg-[var(--fm-input-bg)] text-sm text-[var(--fm-text)]"
              />
            </div>

            {overrideError && (
              <p className="text-xs font-medium text-[var(--fm-danger-fg)] bg-[var(--fm-danger-bg)] border border-[var(--fm-danger-border)] rounded-lg px-3 py-2">
                {overrideError}
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setOverrideModalMode(null)}
                className="fm-focus min-h-[40px] px-4 py-2 rounded-xl border border-[var(--fm-border-strong)] bg-[var(--fm-surface)] text-xs font-medium text-[var(--fm-text)] cursor-pointer hover:bg-[var(--fm-hover)]"
              >
                {hi ? 'रद्द करें' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={handleConfirmOverride}
                className={`fm-focus min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer transition-opacity hover:opacity-90 ${
                  overrideModalMode === 'temp_closed'
                    ? 'bg-[var(--fm-danger-fg)] text-[var(--fm-surface-elevated)]'
                    : 'bg-[var(--fm-primary-bg)] text-[var(--fm-primary-fg)]'
                }`}
              >
                {overrideModalMode === 'temp_closed'
                  ? hi
                    ? 'अस्थायी बंद लागू करें'
                    : 'Apply temporary close'
                  : hi
                  ? 'अस्थायी खुला लागू करें'
                  : 'Apply temporary open'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Weekly Hours Editor Modal */}
      {hoursModalOpen && draftSchedule && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={hi ? 'साप्ताहिक खुलने का समय संपादित करें' : 'Manage weekly operating hours'}
          className="fixed inset-0 z-[60] bg-[var(--fm-overlay)] flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setHoursModalOpen(false);
          }}
        >
          <div
            style={{ boxShadow: 'var(--fm-shadow-modal)' }}
            className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-2xl border border-[var(--fm-border-strong)] bg-[var(--fm-surface-elevated)] overflow-hidden fm-modal-in"
          >
            <div className="px-5 py-4 border-b border-[var(--fm-border)] flex items-start justify-between gap-3 shrink-0">
              <div>
                <h2 className="text-lg font-semibold font-display text-[var(--fm-heading)]">
                  {hi ? 'साप्ताहिक खुलने का समय' : 'Weekly operating hours'}
                </h2>
                <p className="text-xs text-[var(--fm-muted)] mt-0.5">
                  {pharmacyName} · {timezone}{' '}
                  {hi
                    ? '· विभाजित शिफ्ट और रात्रि समय (जैसे 20:00–02:00) समर्थित'
                    : '· Split shifts and overnight hours (e.g. 20:00–02:00) supported'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHoursModalOpen(false)}
                aria-label={hi ? 'बंद करें' : 'Close hours editor'}
                className="fm-focus min-h-[36px] min-w-[36px] rounded-lg border border-[var(--fm-border-strong)] bg-[var(--fm-surface-2)] text-[var(--fm-heading)] flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              {DAY_KEYS.map((dayKey) => {
                const day = draftSchedule[dayKey];
                return (
                  <div
                    key={dayKey}
                    className="rounded-xl border border-[var(--fm-border)] bg-[var(--fm-surface)] p-3.5 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[var(--fm-heading)] min-w-[96px]">
                        {hi ? DAY_LABELS[dayKey].hi : DAY_LABELS[dayKey].en}
                      </span>

                      <div className="flex items-center gap-3">
                        <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--fm-text-soft)] cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={day.closed}
                            onChange={() => handleToggleDayClosed(dayKey)}
                            className="w-4 h-4 rounded accent-[var(--fm-accent)] cursor-pointer"
                          />
                          <span>{hi ? 'बंद' : 'Closed'}</span>
                        </label>

                        {!day.closed && (
                          <button
                            type="button"
                            onClick={() => handleAddInterval(dayKey)}
                            className="fm-focus min-h-[30px] px-2.5 py-1 rounded-lg border border-[var(--fm-border-strong)] bg-[var(--fm-surface-alt)] hover:bg-[var(--fm-hover)] text-[11px] font-medium text-[var(--fm-text)] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                            <span>{hi ? 'शिफ्ट जोड़ें' : 'Add shift'}</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {!day.closed && (
                      <div className="space-y-2">
                        {day.intervals.map((iv, idx) => (
                          <div key={idx} className="flex flex-wrap items-center gap-2">
                            <input
                              type="time"
                              aria-label={`${DAY_LABELS[dayKey].en} shift ${idx + 1} open`}
                              value={iv.open}
                              onChange={(e) =>
                                handleUpdateInterval(dayKey, idx, 'open', e.target.value)
                              }
                              className="min-h-[36px] px-2.5 py-1 rounded-lg border border-[var(--fm-border-strong)] bg-[var(--fm-input-bg)] text-xs font-mono text-[var(--fm-text)]"
                            />
                            <span className="text-xs text-[var(--fm-muted)]">–</span>
                            <input
                              type="time"
                              aria-label={`${DAY_LABELS[dayKey].en} shift ${idx + 1} close`}
                              value={iv.close === '24:00' ? '23:59' : iv.close}
                              onChange={(e) =>
                                handleUpdateInterval(dayKey, idx, 'close', e.target.value)
                              }
                              className="min-h-[36px] px-2.5 py-1 rounded-lg border border-[var(--fm-border-strong)] bg-[var(--fm-input-bg)] text-xs font-mono text-[var(--fm-text)]"
                            />
                            {isOvernightInterval(iv) && (
                              <span className="text-[11px] font-medium text-[var(--fm-accent)]">
                                {hi ? '(अगले दिन तक)' : '(overnight +1d)'}
                              </span>
                            )}
                            {day.intervals.length > 1 && (
                              <button
                                type="button"
                                onClick={() => handleRemoveInterval(dayKey, idx)}
                                aria-label={hi ? 'शिफ्ट हटाएँ' : 'Remove shift'}
                                className="fm-focus min-h-[32px] min-w-[32px] rounded-lg border border-[var(--fm-border)] text-[var(--fm-muted)] hover:text-[var(--fm-danger-fg)] hover:border-[var(--fm-danger-border)] flex items-center justify-center cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}

              {hoursError && (
                <p className="text-xs font-medium text-[var(--fm-danger-fg)] bg-[var(--fm-danger-bg)] border border-[var(--fm-danger-border)] rounded-lg px-3.5 py-2.5">
                  {hoursError}
                </p>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-[var(--fm-border)] bg-[var(--fm-surface-alt)] flex flex-wrap items-center justify-between gap-2 shrink-0">
              <p className="text-[11px] text-[var(--fm-muted)]">
                {hi
                  ? 'बदलाव केवल इस ब्राउज़र के डेमो स्टोरेज में सहेजे जाते हैं।'
                  : 'Demo preview saves locally in this browser and does not sync across devices.'}
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setHoursModalOpen(false)}
                  className="fm-focus min-h-[38px] px-4 py-1.5 rounded-xl border border-[var(--fm-border-strong)] bg-[var(--fm-surface)] text-xs font-medium text-[var(--fm-text)] cursor-pointer hover:bg-[var(--fm-hover)]"
                >
                  {hi ? 'रद्द करें' : 'Cancel'}
                </button>
                <button
                  type="button"
                  onClick={handleSaveWeeklyHours}
                  className="fm-focus min-h-[38px] px-4 py-1.5 rounded-xl bg-[var(--fm-primary-bg)] hover:bg-[var(--fm-primary-hover)] text-[var(--fm-primary-fg)] text-xs font-semibold cursor-pointer"
                >
                  {hi ? 'समय सहेजें' : 'Save hours'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
