/**
 * Shared dual-theme Tailwind class presets for the Clinic workspace.
 * Uses FairMeds semantic CSS variables (--fm-*) defined in src/index.css
 * so both Light and Dark themes meet WCAG AA contrast automatically.
 */

export const CLINIC_CARD =
  'rounded-xl border border-[var(--fm-border)] bg-[var(--fm-surface)] text-[var(--fm-text)] shadow-[var(--fm-shadow)]';

export const CLINIC_SURFACE_SOFT =
  'rounded-lg border border-[var(--fm-border)] bg-[var(--fm-surface-2)] text-[var(--fm-text)]';

export const CLINIC_INPUT =
  'w-full min-h-[42px] px-3.5 py-2 rounded-lg border border-[var(--fm-border-strong)] bg-[var(--fm-input-bg)] text-[var(--fm-text)] placeholder:text-[var(--fm-muted)] text-sm outline-none focus:border-[var(--fm-focus-ring)] focus:ring-2 focus:ring-[var(--fm-focus-ring)]/25 transition-colors';

export const CLINIC_LABEL =
  'block text-xs font-medium text-[var(--fm-text-soft)] mb-1.5';

export const CLINIC_BTN_PRIMARY =
  'fm-btn-primary inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 rounded-lg text-sm font-semibold cursor-pointer whitespace-nowrap';

export const CLINIC_BTN_SECONDARY =
  'fm-btn-secondary inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 rounded-lg text-sm font-medium cursor-pointer whitespace-nowrap';

export const CLINIC_BTN_DANGER =
  'inline-flex items-center justify-center gap-2 min-h-[40px] px-3.5 py-2 rounded-lg border border-[var(--fm-danger-border)] bg-[var(--fm-danger-bg)] hover:brightness-95 dark:hover:brightness-110 text-[var(--fm-danger-fg)] text-sm font-medium transition-all disabled:opacity-55 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap';

export const CLINIC_BTN_GHOST =
  'inline-flex items-center justify-center gap-1.5 min-h-[36px] px-2.5 py-1.5 rounded-lg hover:bg-[var(--fm-hover)] text-[var(--fm-text-soft)] hover:text-[var(--fm-heading)] text-xs font-medium transition-colors cursor-pointer whitespace-nowrap';

export const CLINIC_SECTION_HEADING =
  'font-display text-xl sm:text-2xl font-semibold tracking-tight text-[var(--fm-heading)] leading-snug';

export const CLINIC_TABLE_TH =
  'py-2.5 px-3 text-left text-[11px] font-semibold uppercase tracking-wider text-[var(--fm-text-soft)] border-b border-[var(--fm-border)] whitespace-nowrap';

export const CLINIC_TABLE_TD =
  'py-3 px-3 text-sm text-[var(--fm-text)] border-b border-[var(--fm-border-soft)] align-middle';

export type StatusTone = 'sage' | 'amber' | 'danger' | 'neutral' | 'gold';

export function statusTextClass(tone: StatusTone): string {
  switch (tone) {
    case 'sage':
      return 'text-[var(--fm-success-fg)]';
    case 'amber':
      return 'text-[var(--fm-warn-fg)]';
    case 'danger':
      return 'text-[var(--fm-danger-fg)]';
    case 'gold':
      return 'text-[var(--fm-warn-fg)]';
    default:
      return 'text-[var(--fm-muted)]';
  }
}

export function statusDotClass(tone: StatusTone): string {
  switch (tone) {
    case 'sage':
      return 'bg-[var(--fm-chart-healthy)]';
    case 'amber':
      return 'bg-[var(--fm-chart-warn)]';
    case 'danger':
      return 'bg-[var(--fm-danger-dot)]';
    case 'gold':
      return 'bg-[var(--fm-brass-bg)]';
    default:
      return 'bg-[var(--fm-muted)]';
  }
}

export function statusChipClass(tone: StatusTone): string {
  switch (tone) {
    case 'sage':
      return 'border border-[var(--fm-success-border)] bg-[var(--fm-success-bg)] text-[var(--fm-success-fg)]';
    case 'amber':
      return 'border border-[var(--fm-warn-border)] bg-[var(--fm-warn-bg)] text-[var(--fm-warn-fg)]';
    case 'danger':
      return 'border border-[var(--fm-danger-border)] bg-[var(--fm-danger-bg)] text-[var(--fm-danger-fg)]';
    case 'gold':
      return 'border border-[var(--fm-warn-border)] bg-[var(--fm-warn-bg)] text-[var(--fm-warn-fg)]';
    default:
      return 'border border-[var(--fm-border)] bg-[var(--fm-surface-alt)] text-[var(--fm-text-soft)]';
  }
}
