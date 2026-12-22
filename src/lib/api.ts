const RAW_API_BASE = (import.meta.env.VITE_API_BASE || '').trim();
const API_BASE = RAW_API_BASE.replace(/\/+$/, '');

export function apiUrl(path: string): string {
  if (!path.startsWith('/')) {
    return API_BASE ? `${API_BASE}/${path}` : `/${path}`;
  }
  return API_BASE ? `${API_BASE}${path}` : path;
}

export function resolveIconUrl(src: string | null | undefined): string | null {
  if (!src) return null;
  if (src.startsWith('/api/')) {
    return apiUrl(src);
  }
  return src;
}
