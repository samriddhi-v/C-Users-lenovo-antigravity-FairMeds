/**
 * Shared dual-theme Tailwind class presets for the Clinic workspace.
 * Uses FairMeds semantic CSS variables (--fm-*) defined in src/index.css
 * so both Light and Dark themes meet WCAG AA contrast automatically.
 */

export const CLINIC_CARD =
  'rounded-xl border border-[var(--fm-border)] bg-[var(--fm-surface)] text-[var(--fm-text)] shadow-[0_1px_2px_rgba(36,69,54,0.04)]';

export const CLINIC_SURFACE_SOFT =
  'rounded-lg border border-[var(--fm-border)] bg-[var(--fm-surface-2)]/65 text-[var(--fm-text)]';

export const CLINIC_INPUT =
  'w-full min-h-[42px] px-3.5 py-2 rounded-lg border border-[var(--fm-border-strong)]/70 bg-[var(--fm-input-bg)] text-[var(--fm-text)] placeholder:text-[var(--fm-muted)] text-sm outline-none focus:border-[var(--fm-accent)] focus:ring-2 focus:ring-[var(--fm-accent)]/20 transition-colors';

export const CLINIC_LABEL =
  'block text-xs font-medium text-[var(--fm-text-soft)] mb-1.5';

export const CLINIC_BTN_PRIMARY =
  'inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 rounded-lg bg-[var(--fm-primary-bg)] hover:bg-[var(--fm-primary-hover)] text-[var(--fm-primary-fg)] text-sm font-medium transition-colors disabled:opacity-55 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap';

export const CLINIC_BTN_SECONDARY =
  'inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 rounded-lg border border-[var(--fm-border-strong)]/70 bg-[var(--fm-surface)] hover:bg-[var(--fm-surface-2)] text-[var(--fm-text)] text-sm font-medium transition-colors disabled:opacity-55 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap';

export const CLINIC_BTN_DANGER =
  'inline-flex items-center justify-center gap-2 min-h-[40px] px-3.5 py-2 rounded-lg border border-[var(--fm-danger)]/40 bg-[var(--fm-danger)]/10 hover:bg-[var(--fm-danger)]/18 text-[var(--fm-danger)] text-sm font-medium transition-colors disabled:opacity-55 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap';

export const CLINIC_BTN_GHOST =
  'inline-flex items-center justify-center gap-1.5 min-h-[36px] px-2.5 py-1.5 rounded-lg hover:bg-[var(--fm-surface-2)] text-[var(--fm-text-soft)] hover:text-[var(--fm-text)] text-xs font-medium transition-colors cursor-pointer whitespace-nowrap';

export const CLINIC_SECTION_HEADING =
  'font-[Fraunces,Georgia,serif] text-xl sm:text-2xl font-semibold tracking-tight text-[var(--fm-heading)] leading-snug';

export const CLINIC_TABLE_TH =
  'py-2.5 px-3 text-left text-[11px] font-semibold uppercase tracking-wider text-[var(--fm-muted)] border-b border-[var(--fm-border)] whitespace-nowrap';

export const CLINIC_TABLE_TD =
  'py-3 px-3 text-sm text-[var(--fm-text)] border-b border-[var(--fm-border)]/70 align-middle';

export type StatusTone = 'sage' | 'amber' | 'danger' | 'neutral' | 'gold';

export function statusTextClass(tone: StatusTone): string {
  switch (tone) {
    case 'sage':
      return 'text-[var(--fm-accent)]';
    case 'amber':
      return 'text-[var(--fm-warn)]';
    case 'danger':
      return 'text-[var(--fm-danger)]';
    case 'gold':
      return 'text-[var(--fm-warn)]';
    default:
      return 'text-[var(--fm-muted)]';
  }
}

export function statusDotClass(tone: StatusTone): string {
  switch (tone) {
    case 'sage':
      return 'bg-[var(--fm-accent)]';
    case 'amber':
      return 'bg-[var(--fm-warn)]';
    case 'danger':
      return 'bg-[var(--fm-danger)]';
    case 'gold':
      return 'bg-[#D0B17B]';
    default:
      return 'bg-[var(--fm-muted)]';
  }
}

export function statusChipClass(tone: StatusTone): string {
  switch (tone) {
    case 'sage':
      return 'border border-[var(--fm-accent)]/30 bg-[var(--fm-accent)]/10 text-[var(--fm-accent)]';
    case 'amber':
      return 'border border-[var(--fm-warn)]/35 bg-[var(--fm-warn)]/12 text-[var(--fm-warn)]';
    case 'danger':
      return 'border border-[var(--fm-danger)]/35 bg-[var(--fm-danger)]/10 text-[var(--fm-danger)]';
    case 'gold':
      return 'border border-[#D0B17B]/45 bg-[#D0B17B]/15 text-[var(--fm-text)]';
    default:
      return 'border border-[var(--fm-border)] bg-[var(--fm-surface-2)] text-[var(--fm-muted)]';
  }
}
