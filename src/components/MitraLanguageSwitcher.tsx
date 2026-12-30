import React from 'react';
import {
  getMitraLanguageOptions,
  type MitraResponseLanguageOption,
} from '../lib/mitraLanguage';

interface MitraLanguageSwitcherProps {
  detectedCode?: string;
  detectedLabel?: string;
  activeCode?: string;
  activeLabel?: string;
  disabled?: boolean;
  onSelect: (option: MitraResponseLanguageOption) => void;
}

/**
 * Non-intrusive inline response language switch controls rendered right beside
 * Mitra replies (reused across Pharmacy, Patient, and Clinic chatboxes).
 * - Hindi / Hinglish: हिंदी · Hinglish · English
 * - Other detected languages: Reply in [Language] · English
 */
export const MitraLanguageSwitcher: React.FC<MitraLanguageSwitcherProps> = ({
  detectedCode,
  detectedLabel,
  activeCode,
  activeLabel,
  disabled = false,
  onSelect,
}) => {
  const options = getMitraLanguageOptions(detectedCode, detectedLabel, activeCode);

  if (options.length === 0) {
    return activeLabel ? (
      <span className="text-[10px] text-[var(--fm-muted)]">{activeLabel}</span>
    ) : null;
  }

  const normalizedActive = (activeCode || detectedCode || '').toLowerCase();

  return (
    <div
      className="inline-flex flex-wrap items-center gap-1"
      role="group"
      aria-label="Response language"
    >
      {options.map((opt) => {
        const isActive = opt.code.toLowerCase() === normalizedActive;
        return (
          <button
            key={opt.code}
            type="button"
            disabled={disabled}
            aria-pressed={isActive}
            onClick={() => onSelect(opt)}
            className={`px-1.5 py-0.5 rounded border text-[10px] leading-tight transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fm-focus-ring)] ${
              isActive
                ? 'bg-[var(--fm-cyan-bg)] border-[var(--fm-cyan-border)] text-[var(--fm-accent)] font-semibold'
                : 'bg-transparent border-[var(--fm-border)] text-[var(--fm-muted)] hover:text-[var(--fm-heading)] hover:border-[var(--fm-border-strong)]'
            }`}
          >
            {opt.shortLabel || opt.label}
          </button>
        );
      })}
    </div>
  );
};
