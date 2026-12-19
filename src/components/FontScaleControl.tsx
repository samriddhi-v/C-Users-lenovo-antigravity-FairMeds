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
    { id: 'smaller', label: hi ? 'छोटा' : 'Smaller', hint: '14px' },
    { id: 'default', label: hi ? 'डिफ़ॉल्ट' : 'Default', hint: '16px' },
    { id: 'larger', label: hi ? 'बड़ा' : 'Larger', hint: '18px' },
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
                ? 'bg-[#315B4B] text-[#FFFCF6] shadow-xs'
                : 'text-[#30342F] hover:bg-[#EAE3D7]'
            }`}
          >
            <span>{opt.label}</span>
            <span className={`font-mono text-[0.6875rem] ${active ? 'text-[#F5DFB0]' : 'text-[#5A6056]'}`}>
              {opt.hint}
            </span>
          </button>
        );
      })}
    </div>
  );
};
