import React from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';
import type { ThemeMode } from '../types/account';
import type { Language } from '../types/fairmeds';

interface ThemeSwitcherProps {
  themeMode: ThemeMode;
  onChange: (next: ThemeMode) => void;
  lang: Language;
  compact?: boolean;
}

export const ThemeSwitcher: React.FC<ThemeSwitcherProps> = ({
  themeMode,
  onChange,
  lang,
  compact = false,
}) => {
  const hi = lang === 'hi';
  const options: Array<{
    id: ThemeMode;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'light', label: hi ? 'लाइट' : 'Light', icon: Sun },
    { id: 'dark', label: hi ? 'डार्क' : 'Dark', icon: Moon },
    { id: 'system', label: hi ? 'सिस्टम' : 'System', icon: Monitor },
  ];

  return (
    <div
      role="group"
      aria-label={hi ? 'थीम चुनें' : 'Theme mode'}
      className="inline-flex items-center p-0.5 rounded-lg border border-[var(--fm-border-strong)] bg-[var(--fm-surface-alt)]"
    >
      {options.map(({ id, label, icon: Icon }) => {
        const active = themeMode === id;
        return (
          <button
            key={id}
            type="button"
            onClick={() => onChange(id)}
            title={label}
            aria-pressed={active}
            className={`fm-focus min-h-[32px] ${
              compact ? 'px-2' : 'px-2.5'
            } py-1 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              active
                ? 'bg-[var(--fm-surface)] text-[var(--fm-heading)] shadow-xs'
                : 'text-[var(--fm-muted)] hover:text-[var(--fm-text)]'
            }`}
          >
            <Icon className="w-3.5 h-3.5 shrink-0" />
            {!compact && <span>{label}</span>}
          </button>
        );
      })}
    </div>
  );
};
