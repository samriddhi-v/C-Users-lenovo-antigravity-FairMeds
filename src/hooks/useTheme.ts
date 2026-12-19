import { useEffect, useState } from 'react';
import type { FontScale, ThemeMode } from '../types/account';

const THEME_STORAGE_KEY = 'fairmeds_theme_mode';
const FONT_SCALE_STORAGE_KEY = 'fairmeds_font_scale';

export const FONT_SCALE_PX: Record<FontScale, number> = {
  smaller: 14,
  default: 16,
  larger: 18,
};

export function loadStoredFontScale(legacyLargeText?: boolean): FontScale {
  try {
    const saved = window.localStorage.getItem(FONT_SCALE_STORAGE_KEY);
    if (saved === 'smaller' || saved === 'default' || saved === 'larger') {
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  return legacyLargeText ? 'larger' : 'default';
}

export function applyRootFontScale(scale: FontScale) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.setAttribute('data-font-scale', scale);
  root.style.fontSize = `${FONT_SCALE_PX[scale]}px`;
}

export function useFontScale(legacyLargeText?: boolean) {
  const [fontScale, setFontScale] = useState<FontScale>(() => {
    const initial = loadStoredFontScale(legacyLargeText);
    applyRootFontScale(initial);
    return initial;
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(FONT_SCALE_STORAGE_KEY, fontScale);
    } catch {
      // ignore storage errors
    }
    applyRootFontScale(fontScale);
  }, [fontScale]);

  return {
    fontScale,
    fontSizePx: FONT_SCALE_PX[fontScale],
    setFontScale,
  };
}

function getSystemPrefersDark(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function loadStoredThemeMode(): ThemeMode {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark' || saved === 'system') {
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  return 'system';
}

export function useTheme(initialMode?: ThemeMode) {
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => initialMode || loadStoredThemeMode());
  const [systemDark, setSystemDark] = useState<boolean>(() => getSystemPrefersDark());

  useEffect(() => {
    if (!window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    setSystemDark(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const resolvedTheme: 'light' | 'dark' =
    themeMode === 'system' ? (systemDark ? 'dark' : 'light') : themeMode;

  useEffect(() => {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, themeMode);
    } catch {
      // ignore storage errors
    }
    const root = document.documentElement;
    root.setAttribute('data-theme', resolvedTheme);
    root.style.colorScheme = resolvedTheme;
  }, [themeMode, resolvedTheme]);

  return {
    themeMode,
    resolvedTheme,
    setThemeMode,
  };
}
