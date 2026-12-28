import React from 'react';
import { FONT_SCALE_LABELS, FONT_SCALE_ORDER, FONT_SCALE_PX } from '../hooks/useTheme';
import type { FontScale } from '../types/account';
import type { Language } from '../types/fairmeds';

interface FontScaleControlProps {
  fontScale: FontScale;
  onChange: (next: FontScale) => void;
  lang: Language;
  showPreview?: boolean;
}

export const FontScaleControl: React.FC<FontScaleControlProps> = ({
  fontScale,
  onChange,
  lang,
  showPreview = true,
}) => {
  const hi = lang === 'hi';
  const currentIndex = Math.max(0, FONT_SCALE_ORDER.indexOf(fontScale));
  const currentMeta = FONT_SCALE_LABELS[fontScale] || FONT_SCALE_LABELS.md;
  const fillPercent = (currentIndex / (FONT_SCALE_ORDER.length - 1)) * 100;

  return (
    <div className="w-full space-y-3">
      {/* Selected size header readout */}
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-medium text-[var(--fm-text-soft)]">
          {hi ? 'चयनित आकार' : 'Selected size'}
        </span>
        <span className="font-mono font-semibold text-[var(--fm-heading)] tabular-nums">
          {hi ? currentMeta.hi : currentMeta.en} · {currentMeta.px}px
        </span>
      </div>

      {/* Draggable 5-point slider */}
      <div className="space-y-2">
        <div className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className="text-[12px] font-semibold text-[var(--fm-muted)] select-none shrink-0"
          >
            A
          </span>
          <input
            type="range"
            min={0}
            max={FONT_SCALE_ORDER.length - 1}
            step={1}
            value={currentIndex}
            onChange={(e) => {
              const idx = Number(e.target.value);
              const next = FONT_SCALE_ORDER[idx];
              if (next) onChange(next);
            }}
            aria-label={hi ? 'फ़ॉन्ट आकार स्लाइडर (14 से 20 पिक्सेल)' : 'Font size slider (14px to 20px)'}
            aria-valuemin={FONT_SCALE_PX.xs}
            aria-valuemax={FONT_SCALE_PX.xl}
            aria-valuenow={currentMeta.px}
            aria-valuetext={`${hi ? currentMeta.hi : currentMeta.en}, ${currentMeta.px} pixels`}
            className="fm-range-slider flex-1"
            style={{
              background: `linear-gradient(to right, var(--fm-primary-bg) 0%, var(--fm-cyan) ${fillPercent}%, var(--fm-border-strong) ${fillPercent}%, var(--fm-border-strong) 100%)`,
            }}
          />
          <span
            aria-hidden="true"
            className="text-[20px] font-semibold text-[var(--fm-heading)] select-none shrink-0"
          >
            A
          </span>
        </div>

        {/* Five clickable step ticks */}
        <div
          role="group"
          aria-label={hi ? 'फ़ॉन्ट आकार विकल्प' : 'Font size stops'}
          className="grid grid-cols-5 gap-1"
        >
          {FONT_SCALE_ORDER.map((scale) => {
            const meta = FONT_SCALE_LABELS[scale];
            const active = scale === fontScale;
            return (
              <button
                key={scale}
                type="button"
                onClick={() => onChange(scale)}
                aria-pressed={active}
                className={`fm-focus min-h-[34px] px-1 py-1 rounded-md text-center transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--fm-primary-bg)] text-[var(--fm-primary-fg)] font-semibold'
                    : 'text-[var(--fm-muted)] hover:bg-[var(--fm-hover)] hover:text-[var(--fm-text)]'
                }`}
              >
                <span className="block font-mono text-[11px] leading-tight tabular-nums">
                  {meta.px}px
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Live text preview */}
      {showPreview && (
        <div className="rounded-lg border border-[var(--fm-border)] bg-[var(--fm-surface-alt)] px-3.5 py-2.5">
          <p className="text-[11px] font-medium text-[var(--fm-muted)] mb-1">
            {hi ? 'लाइव पूर्वावलोकन' : 'Live preview'}
          </p>
          <p
            style={{ fontSize: `${currentMeta.px}px` }}
            className="text-[var(--fm-text)] leading-snug"
          >
            {hi
              ? 'दवाइयों की उपलब्धता, बैच और अलर्ट अब और स्पष्ट दिखेंगे।'
              : 'FairMeds keeps medicine stock, expiry alerts, and labels easy to read.'}
          </p>
        </div>
      )}
    </div>
  );
};
