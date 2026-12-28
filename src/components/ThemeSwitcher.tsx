import React from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';
import type { ThemeMode } from '../types/account';
import type { Language } from '../types/fairmeds';

interface ThemeSwitcherProps {
  themeMode: ThemeMode;
  onChange: (next: ThemeMode) => void;
  lang: Language;
  compact?: boolean;
  tone?: 'light' | 'dark';
  /** Render a single-button Light/Dark quick toggle (ideal for top bars). */
  quickToggle?: boolean;
  resolvedTheme?: 'light' | 'dark';
}

export const ThemeSwitcher: React.FC<ThemeSwitcherProps> = ({
  themeMode,
  onChange,
  lang,
  compact = false,
  tone = 'light',
  quickToggle = false,
  resolvedTheme,
}) => {
  const hi = lang === 'hi';
  const isDarkTone = tone === 'dark';

  if (quickToggle) {
    const effectiveDark =
      resolvedTheme === 'dark' ||
      (resolvedTheme === undefined &&
        (themeMode === 'dark' ||
          (themeMode === 'system' &&
            typeof window !== 'undefined' &&
            Boolean(window.matchMedia?.('(prefers-color-scheme: dark)').matches))));
    const nextMode: ThemeMode = effectiveDark ? 'light' : 'dark';
    const label = effectiveDark
      ? hi
        ? 'लाइट थीम पर बदलें'
        : 'Switch to light theme'
      : hi
      ? 'डार्क थीम पर बदलें'
      : 'Switch to dark theme';

    return (
      <button
        type="button"
        onClick={() => onChange(nextMode)}
        title={label}
        aria-label={label}
        className={`fm-focus min-h-[38px] min-w-[38px] px-2 rounded-lg border inline-flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
          isDarkTone
            ? 'border-[#A3E4E8]/22 bg-white/8 hover:bg-[#A3E4E8]/16 text-[#F0F7F8]'
            : 'border-[var(--fm-border-strong)] bg-[var(--fm-surface-2)] hover:bg-[var(--fm-hover)] text-[var(--fm-heading)]'
        }`}
      >
        {effectiveDark ? (
          <Sun className={`w-4 h-4 ${isDarkTone ? 'text-[#E7CFA0]' : 'text-[var(--fm-warn-fg)]'}`} />
        ) : (
          <Moon className={`w-4 h-4 ${isDarkTone ? 'text-[#A3E4E8]' : 'text-[var(--fm-blue)]'}`} />
        )}
      </button>
    );
  }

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
      className={`inline-flex items-center p-0.5 rounded-lg border ${
        isDarkTone
          ? 'border-[#A3E4E8]/22 bg-[#061218]/45'
          : 'border-[var(--fm-border-strong)] bg-[var(--fm-surface-alt)]'
      }`}
    >
      {options.map(({ id, label, icon: Icon }) => {
        const active = themeMode === id;
        return (
          <button
            key={id}
            type="button"
            onClick={() => onChange(id)}
            title={label}
            aria-label={label}
            aria-pressed={active}
            className={`fm-focus min-h-[32px] ${
              compact ? 'px-2' : 'px-3'
            } py-1 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
              isDarkTone
                ? active
                  ? 'bg-[#EEF6F7] text-[#0D2B33] shadow-xs'
                  : 'text-[#CEE2E6] hover:text-white hover:bg-[#A3E4E8]/14'
                : active
                ? 'bg-[var(--fm-surface-elevated)] text-[var(--fm-heading)] shadow-xs'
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
