const RAW_API_BASE = (import.meta.env.VITE_API_BASE || '').trim();
const CONFIGURED_API_BASE = RAW_API_BASE.replace(/\/+$/, '');

function getEffectiveApiBase(): string {
  if (!CONFIGURED_API_BASE) return '';
  if (typeof window === 'undefined') return CONFIGURED_API_BASE;

  try {
    const parsed = new URL(CONFIGURED_API_BASE);
    const host = window.location.hostname.toLowerCase();
    // Same-origin API is built into local dev, AI Studio preview/shared hosts, Cloudflare Workers, and the target domain itself.
    if (
      parsed.origin === window.location.origin ||
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host.endsWith('.run.app') ||
      host.endsWith('.workers.dev')
    ) {
      return '';
    }
    return parsed.origin;
  } catch {
    return '';
  }
}

export function apiUrl(path: string): string {
  const base = getEffectiveApiBase();
  if (!path.startsWith('/')) {
    return base ? `${base}/${path}` : `/${path}`;
  }
  return base ? `${base}${path}` : path;
}

export function resolveIconUrl(src: string | null | undefined): string | null {
  if (!src) return null;
  if (src.startsWith('/api/')) {
    return apiUrl(src);
  }
  return src;
}
