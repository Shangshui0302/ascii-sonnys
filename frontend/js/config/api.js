const API_BASE_KEY = 'ascii-sonnys-api-base-v1';

function normalizeBase(raw) {
  return String(raw || '').trim().replace(/\/+$/, '');
}

export function getApiBase() {
  if (typeof window === 'undefined') return '';
  const queryApi = new URLSearchParams(window.location.search).get('api');
  if (queryApi !== null) {
    const cleaned = normalizeBase(queryApi);
    if (cleaned) localStorage.setItem(API_BASE_KEY, cleaned);
    else localStorage.removeItem(API_BASE_KEY);
    return cleaned;
  }
  if (window.__ASCII_SONNYS_API__) {
    return normalizeBase(window.__ASCII_SONNYS_API__);
  }
  return normalizeBase(localStorage.getItem(API_BASE_KEY) || '');
}

export function apiUrl(pathname) {
  if (!pathname) return getApiBase();
  if (/^https?:\/\//i.test(pathname)) return pathname;
  const base = getApiBase();
  const normalizedPath = pathname.startsWith('/') ? pathname : `/${pathname}`;
  return base ? `${base}${normalizedPath}` : normalizedPath;
}
