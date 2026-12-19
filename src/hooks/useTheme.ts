import { useEffect, useState } from 'react';
import type { FontScale, ThemeMode } from '../types/account';

const THEME_STORAGE_KEY = 'fairmeds_theme_mode';
const FONT_SCALE_STORAGE_KEY = 'fairmeds_font_scale';

export const FONT_SCALE_PX: Record<FontScale, number> = {
  smaller: 16,
  default: 18,
  larger: 20,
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

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== FONT_SCALE_STORAGE_KEY) return;
      if (e.newValue === 'smaller' || e.newValue === 'default' || e.newValue === 'larger') {
        setFontScale(e.newValue);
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
  root.style.colorScheme = resolved;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', resolved === 'dark' ? '#121915' : '#F3EDE2');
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
