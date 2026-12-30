import { useEffect, useState } from 'react';
import type { FontScale, ThemeMode } from '../types/account';

const THEME_STORAGE_KEY = 'fairmeds_theme_mode';
const FONT_SCALE_STORAGE_KEY = 'fairmeds_font_scale';

export const FONT_SCALE_ORDER: FontScale[] = ['xs', 'sm', 'md', 'lg', 'xl'];

export const FONT_SCALE_PX: Record<FontScale, number> = {
  xs: 14,
  sm: 15,
  md: 16,
  lg: 18,
  xl: 20,
};

export const FONT_SCALE_LABELS: Record<FontScale, { en: string; hi: string; px: number }> = {
  xs: { en: 'Compact', hi: 'संक्षिप्त', px: 14 },
  sm: { en: 'Small', hi: 'छोटा', px: 15 },
  md: { en: 'Default', hi: 'डिफ़ॉल्ट', px: 16 },
  lg: { en: 'Large', hi: 'बड़ा', px: 18 },
  xl: { en: 'Extra large', hi: 'अतिरिक्त बड़ा', px: 20 },
};

export function normalizeFontScale(raw: string | null | undefined, legacyLargeText?: boolean): FontScale {
  if (raw === 'xs' || raw === 'sm' || raw === 'md' || raw === 'lg' || raw === 'xl') {
    return raw;
  }
  // Safe migration from previous 3-level keys
  if (raw === 'smaller') return 'sm';
  if (raw === 'default') return 'md';
  if (raw === 'larger') return 'lg';
  return legacyLargeText ? 'lg' : 'md';
}

export function loadStoredFontScale(legacyLargeText?: boolean): FontScale {
  try {
    const saved = window.localStorage.getItem(FONT_SCALE_STORAGE_KEY);
    return normalizeFontScale(saved, legacyLargeText);
  } catch {
    return legacyLargeText ? 'lg' : 'md';
  }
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

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== FONT_SCALE_STORAGE_KEY) return;
      if (e.newValue) {
        setFontScale(normalizeFontScale(e.newValue));
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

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

export function applyRootTheme(resolved: 'light' | 'dark') {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.setAttribute('data-theme', resolved);
  root.classList.toggle('dark', resolved === 'dark');
  root.style.colorScheme = resolved;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', resolved === 'dark' ? '#071318' : '#ede9de');
  }
}

export function useTheme(initialMode?: ThemeMode) {
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => initialMode || loadStoredThemeMode());
  const [systemDark, setSystemDark] = useState<boolean>(() => getSystemPrefersDark());

  useEffect(() => {
    if (!window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    setSystemDark(mq.matches);
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    const legacy = mq as MediaQueryList & {
      addListener?: (cb: (e: MediaQueryListEvent) => void) => void;
      removeListener?: (cb: (e: MediaQueryListEvent) => void) => void;
    };
    legacy.addListener?.(onChange);
    return () => legacy.removeListener?.(onChange);
  }, []);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== THEME_STORAGE_KEY) return;
      if (e.newValue === 'light' || e.newValue === 'dark' || e.newValue === 'system') {
        setThemeMode(e.newValue);
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const resolvedTheme: 'light' | 'dark' =
    themeMode === 'system' ? (systemDark ? 'dark' : 'light') : themeMode;

  useEffect(() => {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, themeMode);
    } catch {
      // ignore storage errors
    }
    applyRootTheme(resolvedTheme);
  }, [themeMode, resolvedTheme]);

  return {
    themeMode,
    resolvedTheme,
    setThemeMode,
  };
}
