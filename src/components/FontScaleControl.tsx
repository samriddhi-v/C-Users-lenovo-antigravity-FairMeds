import React from 'react';
import type { FontScale } from '../types/account';
import type { Language } from '../types/fairmeds';

interface FontScaleControlProps {
  fontScale: FontScale;
  onChange: (next: FontScale) => void;
  lang: Language;
}

export const FontScaleControl: React.FC<FontScaleControlProps> = ({
  fontScale,
  onChange,
  lang,
}) => {
  const hi = lang === 'hi';
  const options: Array<{ id: FontScale; label: string; hint: string }> = [
    { id: 'smaller', label: hi ? 'छोटा' : 'Smaller', hint: '16px' },
    { id: 'default', label: hi ? 'डिफ़ॉल्ट' : 'Default', hint: '18px' },
    { id: 'larger', label: hi ? 'बड़ा' : 'Larger', hint: '20px' },
  ];

  return (
    <div
      role="group"
      aria-label={hi ? 'फ़ॉन्ट आकार' : 'Font size'}
      className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg border border-[var(--fm-border-strong)] bg-[var(--fm-surface-alt)]"
    >
      {options.map((opt) => {
        const active = fontScale === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => onChange(opt.id)}
            aria-pressed={active}
            className={`fm-focus min-h-[36px] px-3 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              active
                ? 'bg-[var(--fm-primary-bg)] text-[var(--fm-primary-fg)] shadow-xs'
                : 'text-[var(--fm-text)] hover:bg-[var(--fm-hover)]'
            }`}
          >
            <span>{opt.label}</span>
            <span
              className={`font-mono text-[0.6875rem] ${
                active ? 'text-[#F5DFB0]' : 'text-[var(--fm-muted)]'
              }`}
            >
              {opt.hint}
            </span>
          </button>
        );
      })}
    </div>
  );
};
