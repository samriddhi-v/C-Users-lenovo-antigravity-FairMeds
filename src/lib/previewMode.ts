/**
 * Explicit, isolated Demo/Preview mode helpers for FairMeds.
 *
 * Strictly separated from Firebase Authentication and Firestore:
 * - Never touches Firebase Auth state or creates/modifies Firestore documents.
 * - Controlled only via explicit user action or `?preview=demo` URL parameter.
 * - Persists only in `sessionStorage` for the current browser tab so reloading
 *   keeps the developer inside the preview without affecting other tabs or production sessions.
 */

export const PREVIEW_MODE_QUERY_PARAM = 'preview';
export const PREVIEW_MODE_QUERY_VALUE = 'demo';
export const PREVIEW_MODE_STORAGE_KEY = 'fairmeds_preview_mode_v1';

export function hasPreviewQueryParam(search: string = typeof window !== 'undefined' ? window.location.search : ''): boolean {
  try {
    const params = new URLSearchParams(search);
    return params.get(PREVIEW_MODE_QUERY_PARAM) === PREVIEW_MODE_QUERY_VALUE;
  } catch {
    return false;
  }
}

export function readStoredPreviewMode(): boolean {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return false;
    return window.sessionStorage.getItem(PREVIEW_MODE_STORAGE_KEY) === PREVIEW_MODE_QUERY_VALUE;
  } catch {
    return false;
  }
}

export function readInitialPreviewMode(): boolean {
  if (typeof window === 'undefined') return false;
  if (hasPreviewQueryParam(window.location.search)) return true;
  return readStoredPreviewMode();
}

export function persistPreviewMode(enabled: boolean): void {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return;
    if (enabled) {
      window.sessionStorage.setItem(PREVIEW_MODE_STORAGE_KEY, PREVIEW_MODE_QUERY_VALUE);
    } else {
      window.sessionStorage.removeItem(PREVIEW_MODE_STORAGE_KEY);
    }
  } catch {
    // Ignore storage access errors in restricted browsing contexts.
  }
}

export function buildUrlWithPreviewMode(
  pathname: string,
  search: string,
  enabled: boolean
): string {
  const params = new URLSearchParams(search);
  if (enabled) {
    params.set(PREVIEW_MODE_QUERY_PARAM, PREVIEW_MODE_QUERY_VALUE);
  } else if (params.get(PREVIEW_MODE_QUERY_PARAM) === PREVIEW_MODE_QUERY_VALUE) {
    params.delete(PREVIEW_MODE_QUERY_PARAM);
  }
  const qs = params.toString();
  return qs ? `${pathname}?${qs}` : pathname;
}

export function setPreviewQueryInUrl(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  const next = buildUrlWithPreviewMode(window.location.pathname, window.location.search, enabled);
  const current = `${window.location.pathname}${window.location.search}`;
  if (next !== current) {
    window.history.replaceState(null, '', next);
  }
}
