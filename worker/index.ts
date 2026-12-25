interface AssetsBinding {
  fetch(request: Request): Promise<Response>;
}

interface Env {
  ASSETS: AssetsBinding;
  ALLOWED_ORIGIN?: string;
}

const CFX_CODE_REGEX = /^[a-z0-9]{4,12}$/i;
const ICON_VERSION_REGEX = /^-?\d{1,20}$/;
const HOSTNAME_REGEX = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
const USER_AGENT = 'Mozilla/5.0 (compatible; fx-resolver/1.0)';
const MASTER_USER_AGENT = 'CitizenFX/1';

const MAX_JSON_BYTES = 4 * 1024 * 1024;
const MAX_ICON_BYTES = 1 * 1024 * 1024;
const MAX_MASTER_BYTES = 36 * 1024 * 1024;
const MASTER_CACHE_TTL_MS = 2 * 60 * 1000;

const UTF8 = new TextDecoder('utf-8', { fatal: false });
const REGION_DISPLAY = new Intl.DisplayNames(['en'], { type: 'region' });

const PROXY_KEYWORDS = [
  'cloudflare', 'ddos-guard', 'stormwall', 'path.net', 'tcpshield', 'lectron',
  'tebex', 'zap-hosting', 'cfx', 'cosmic', 'spectra', 'x4b', 'voxility',
  'ovh', 'hetzner', 'fastly', 'akamai', 'bunny', 'proxy', 'shield', 'guard',
];

const IGNORE_TAGS = new Set([
  'rp', 'roleplay', 'fivem', 'redm', 'gta', 'gta5', 'custom',
  'server', 'default', 'cars', 'jobs', 'pvp', 'new', 'free',
]);

interface MasterServerEntry {
  code: string;
  hostname: string;
  hostnameLower: string;
  projectName: string | null;
  game: 'FiveM' | 'RedM';
  clients: number;
  maxClients: number;
  upvotePower: number;
  peakPlayers: number | null;
  endpoint: string | null;
  locale: string | null;
  countryCode: string | null;
  countryName: string | null;
  gameBuild: string | null;
  tags: string[];
  tagsLower: string;
  iconUrl: string | null;
  framework: string;
}

interface CountryStat {
  iso2: string;
  name: string;
  players: number;
  servers: number;
  topServer: MasterServerEntry | null;
}

interface MasterSnapshot {
  servers: MasterServerEntry[];
  totalPlayers: number;
  totalServers: number;
  fivemCount: number;
  redmCount: number;
  countriesCount: number;
  topServers: MasterServerEntry[];
  busiestServer: MasterServerEntry | null;
  topCountries: CountryStat[];
  allCountries: { iso2: string; name: string; players: number; servers: number }[];
  frameworkStats: { name: string; count: number }[];
  tagStats: { name: string; count: number }[];
  updatedAt: string;
  expiresAt: number;
}

let masterSnapshot: MasterSnapshot | null = null;

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}
const resolveCache = new Map<string, CacheEntry<Record<string, unknown>>>();
const geoCache = new Map<string, CacheEntry<Record<string, unknown>>>();

function getCorsOrigin(request: Request, env: Env): string | null {
  const rawOrigin = request.headers.get('Origin');
  if (!rawOrigin) return null;
  const normalized = rawOrigin.trim().replace(/\/+$/, '');
  const allowed = (env.ALLOWED_ORIGIN || '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  if (allowed.length === 0) return null;
  return allowed.includes(normalized) ? normalized : null;
}

function withCorsHeaders(headers: Headers, corsOrigin: string | null): Headers {
  if (corsOrigin) {
    headers.set('Access-Control-Allow-Origin', corsOrigin);
    headers.set('Vary', 'Origin');
    headers.set('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    headers.set('Access-Control-Allow-Headers', 'Content-Type');
  }
  return headers;
}

function jsonResponse(body: unknown, status = 200, cacheControl = 'no-store'): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Cache-Control': cacheControl,
    },
  });
}

function stripFiveMColors(input: string): string {
  return input.replace(/\^[0-9a-zA-Z=*_~]/g, '').replace(/\s+/g, ' ').trim();
}

function safeHttpUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function isIpv4(ip: string): boolean {
  const parts = ip.split('.');
  if (parts.length !== 4) return false;
  return parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) >= 0 && Number(p) <= 255);
}

function isIpv6(ip: string): boolean {
  return ip.includes(':') && /^[0-9a-fA-F:]+$/.test(ip);
}

function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split('.').map((n) => Number.parseInt(n, 10));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b, c] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true;
  if (a === 192 && b === 168) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a === 198 && b === 51 && c === 100) return true;
  if (a === 203 && b === 0 && c === 113) return true;
  if (a >= 224) return true;
  return false;
}

function isPrivateOrReservedIp(ip: string): boolean {
  if (isIpv4(ip)) return isPrivateOrReservedIpv4(ip);
  if (isIpv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === '::' || lower === '::1') return true;
    if (lower.startsWith('::ffff:')) {
      const mapped = lower.slice(7);
      if (isIpv4(mapped)) return isPrivateOrReservedIpv4(mapped);
    }
    if (lower.startsWith('fc') || lower.startsWith('fd')) return true;
    if (lower.startsWith('fe8') || lower.startsWith('fe9') || lower.startsWith('fea') || lower.startsWith('feb')) return true;
    if (lower.startsWith('ff') || lower.startsWith('2001:db8:')) return true;
    return false;
  }
  return true;
}

function localeToCountry(locale: string | null): { code: string | null; name: string | null } {
  if (!locale) return { code: null, name: null };
  const parts = locale.trim().split(/[-_]/);
  if (parts.length < 2) return { code: null, name: null };
  const cc = parts[1].toUpperCase();
  if (!/^[A-Z]{2}$/.test(cc) || cc === 'ZZ') return { code: null, name: null };
  try {
    const label = REGION_DISPLAY.of(cc);
    if (!label || label.length > 40) return { code: cc, name: cc };
    return { code: cc, name: label };
  } catch {
    return { code: cc, name: cc };
  }
}

function detectMasterFramework(
  game: 'FiveM' | 'RedM',
  tagsLower: string,
  hostnameLower: string,
  descLower: string
): string {
  const hay = `${tagsLower} ${hostnameLower} ${descLower}`;
  if (game === 'RedM') {
    if (/\bvorp\b/.test(hay)) return 'VORP';
    if (/\brsg\b|rsgcore/.test(hay)) return 'RSG Core';
    if (/\bredem\b/.test(hay)) return 'RedEM';
    return 'Standalone';
  }
  if (/qbox|\bqbx\b/.test(hay)) return 'Qbox';
  if (/qbcore|qb-core|\bqb\b/.test(hay)) return 'QBCore';
  if (/\besx\b|es_extended/.test(hay)) return 'ESX';
  if (/\bvrp\b|vrpex|creative/.test(hay)) return 'vRP';
  if (/ndcore|nd_core/.test(hay)) return 'ND Core';
  return 'Standalone';
}

function readVarint(buf: Uint8Array, startPos: number, end: number): [number, number] {
  let result = 0;
  let shift = 0;
  let pos = startPos;
  while (pos < end && shift <= 56) {
    const byte = buf[pos++];
    result += (byte & 0x7f) * 2 ** shift;
    if ((byte & 0x80) === 0) return [result, pos];
    shift += 7;
  }
  return [result, pos];
}

function parseVarEntry(buf: Uint8Array, start: number, end: number): [string, string] {
  let pos = start;
  let key = '';
  let val = '';
  while (pos < end) {
    const [tag, p1] = readVarint(buf, pos, end);
    pos = p1;
    const field = tag >>> 3;
    const wt = tag & 7;
    if (wt === 2) {
      const [len, p2] = readVarint(buf, pos, end);
      const next = Math.min(end, p2 + len);
      const str = UTF8.decode(buf.subarray(p2, next));
      pos = next;
      if (field === 1) key = str;
      else if (field === 2) val = str;
    } else if (wt === 0) {
      const [, p2] = readVarint(buf, pos, end);
      pos = p2;
    } else if (wt === 5) {
      pos += 4;
    } else if (wt === 1) {
      pos += 8;
    } else {
      break;
    }
  }
  return [key, val];
}

function parseMasterFrame(buf: Uint8Array, start: number, end: number): MasterServerEntry | null {
  let pos = start;
  let code = '';
  let maxClients = 0;
  let clients = 0;
  let upvotePower = 0;
  let hostnameRaw = '';
  let endpoint: string | null = null;
  let iconVersion: number | null = null;
  let gameName = '';
  let locale: string | null = null;
  let projectNameRaw = '';
  let projectDescRaw = '';
  let tagsRaw = '';
  let gameBuild: string | null = null;
  let iconUrlDirect: string | null = null;
  let peakPlayers: number | null = null;

  while (pos < end) {
    const [tag, p1] = readVarint(buf, pos, end);
    pos = p1;
    const field = tag >>> 3;
    const wt = tag & 7;

    if (wt === 2) {
      const [len, p2] = readVarint(buf, pos, end);
      const next = Math.min(end, p2 + len);
      if (field === 1) {
        code = UTF8.decode(buf.subarray(p2, next));
      } else if (field === 2) {
        let sp = p2;
        while (sp < next) {
          const [stag, sp1] = readVarint(buf, sp, next);
          sp = sp1;
          const sf = stag >>> 3;
          const swt = stag & 7;
          if (swt === 0) {
            const [val, sp2] = readVarint(buf, sp, next);
            sp = sp2;
            if (sf === 1) maxClients = val;
            else if (sf === 2) clients = val;
            else if (sf === 11) iconVersion = val;
            else if (sf === 17) upvotePower = val;
          } else if (swt === 2) {
            const [slen, sp2] = readVarint(buf, sp, next);
            const snext = Math.min(next, sp2 + slen);
            if (sf === 4) {
              hostnameRaw = UTF8.decode(buf.subarray(sp2, snext));
            } else if (sf === 18 && !endpoint) {
              endpoint = UTF8.decode(buf.subarray(sp2, snext));
            } else if (sf === 12) {
              const [k, v] = parseVarEntry(buf, sp2, snext);
              if (k === 'gamename') gameName = v;
              else if (k === 'locale') locale = v;
              else if (k === 'sv_projectName') projectNameRaw = v;
              else if (k === 'sv_projectDesc') projectDescRaw = v;
              else if (k === 'tags') tagsRaw = v;
              else if (k === 'sv_enforceGameBuild') gameBuild = v;
              else if (k === 'icon_url') iconUrlDirect = v;
              else if (k === 'peak_players') {
                const n = Number.parseInt(v, 10);
                if (Number.isFinite(n) && n > 0) peakPlayers = n;
              }
            }
            sp = snext;
          } else if (swt === 5) {
            sp += 4;
          } else if (swt === 1) {
            sp += 8;
          } else {
            break;
          }
        }
      }
      pos = next;
    } else if (wt === 0) {
      const [, p2] = readVarint(buf, pos, end);
      pos = p2;
    } else if (wt === 5) {
      pos += 4;
    } else if (wt === 1) {
      pos += 8;
    } else {
      break;
    }
  }

  if (!code || !CFX_CODE_REGEX.test(code)) return null;

  const cleanCode = code.toLowerCase();
  const hostname = stripFiveMColors(hostnameRaw || projectNameRaw || cleanCode).slice(0, 140);
  const projectName = projectNameRaw ? stripFiveMColors(projectNameRaw).slice(0, 120) : null;
  const game: 'FiveM' | 'RedM' = gameName.toLowerCase() === 'rdr3' ? 'RedM' : 'FiveM';
  const tags = tagsRaw
    ? tagsRaw
        .split(',')
        .map((t) => stripFiveMColors(t).trim().toLowerCase())
        .filter((t) => t.length > 0 && t.length <= 28)
        .slice(0, 12)
    : [];
  const tagsLower = tags.join(' ');
  const hostnameLower = `${hostname} ${projectName || ''}`.toLowerCase();
  const framework = detectMasterFramework(game, tagsLower, hostnameLower, projectDescRaw.toLowerCase());
  const { code: countryCode, name: countryName } = localeToCountry(locale);

  const safeDirectIcon = safeHttpUrl(iconUrlDirect);
  const iconUrl =
    safeDirectIcon ||
    (iconVersion !== null && ICON_VERSION_REGEX.test(String(iconVersion))
      ? `/api/icon/${encodeURIComponent(cleanCode)}/${encodeURIComponent(String(iconVersion))}`
      : null);

  return {
    code: cleanCode,
    hostname,
    hostnameLower,
    projectName,
    game,
    clients: Math.max(0, clients),
    maxClients: Math.max(0, maxClients),
    upvotePower: Math.max(0, upvotePower),
    peakPlayers,
    endpoint,
    locale,
    countryCode,
    countryName,
    gameBuild,
    tags,
    tagsLower,
    iconUrl,
    framework,
  };
}

const workerHistoryMap = new Map<string, { t: number; c: number }[]>();
const MAX_WORKER_HISTORY = 12;
const MAX_WORKER_HISTORY_SERVERS = 6000;

function enrichWorkerHistory(entry: MasterServerEntry) {
  const samples = workerHistoryMap.get(entry.code) || [];
  if (samples.length < 2) {
    return {
      ...entry,
      previousClients: null,
      deltaPlayers: null,
      deltaPct: null,
      history: samples.map((s) => s.c),
      snapshotSince: null,
    };
  }
  const baseline = samples[0];
  const delta = entry.clients - baseline.c;
  const pct = baseline.c > 0 ? Math.round((delta / baseline.c) * 100) : null;
  return {
    ...entry,
    previousClients: baseline.c,
    deltaPlayers: delta,
    deltaPct: pct,
    history: samples.map((s) => s.c),
    snapshotSince: new Date(baseline.t).toISOString(),
  };
}

const MASTER_STREAM_URLS = [
  'https://frontend.cfx-services.net/api/servers/streamRedir/',
  'https://servers-frontend.fivem.net/api/servers/streamRedir/',
];

// Streaming protobuf frame parser to keep Worker memory minimal
async function fetchMasterSnapshot(): Promise<MasterSnapshot> {
  let res: Response | null = null;
  let lastError: unknown = null;
  for (const url of MASTER_STREAM_URLS) {
    try {
      const candidate = await fetch(url, {
        headers: { 'User-Agent': MASTER_USER_AGENT },
        signal: AbortSignal.timeout(18000),
      });
      if (candidate.ok && candidate.body) {
        res = candidate;
        break;
      }
      lastError = new Error(`Master list stream returned HTTP ${candidate.status}`);
    } catch (err) {
      lastError = err;
    }
  }

  if (!res || !res.body) {
    throw lastError instanceof Error ? lastError : new Error('Unable to reach the live Cfx.re master server list right now.');
  }
  const reader = res.body.getReader();

  const servers: MasterServerEntry[] = [];
  const countryMap = new Map<string, CountryStat>();
  const frameworkCounts = new Map<string, number>();
  const tagCounts = new Map<string, number>();

  let totalPlayers = 0;
  let fivemCount = 0;
  let redmCount = 0;
  let totalBytes = 0;

  let pending: Uint8Array = new Uint8Array(0);
  const appendChunk = (chunk: Uint8Array) => {
    if (pending.length === 0) {
      pending = chunk;
      return;
    }
    const merged = new Uint8Array(pending.length + chunk.length);
    merged.set(pending, 0);
    merged.set(chunk, pending.length);
    pending = merged;
  };

  let stop = false;
  while (!stop) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value || value.byteLength === 0) continue;

    totalBytes += value.byteLength;
    if (totalBytes > MAX_MASTER_BYTES) {
      await reader.cancel();
      break;
    }

    appendChunk(value);
    let pos = 0;
    while (pos + 4 <= pending.length) {
      const len =
        (pending[pos] |
          (pending[pos + 1] << 8) |
          (pending[pos + 2] << 16) |
          (pending[pos + 3] << 24)) >>>
        0;
      if (len === 0 || len > 512 * 1024) {
        stop = true;
        await reader.cancel();
        break;
      }
      if (pos + 4 + len > pending.length) break;

      const entry = parseMasterFrame(pending, pos + 4, pos + 4 + len);
      pos += 4 + len;
      if (!entry || entry.game !== 'FiveM') continue;

      servers.push(entry);
      totalPlayers += entry.clients;
      fivemCount += 1;

      if (entry.framework !== 'Standalone') {
        frameworkCounts.set(entry.framework, (frameworkCounts.get(entry.framework) || 0) + 1);
      }

      if (entry.tags.length > 0) {
        const seen = new Set<string>();
        for (const tag of entry.tags) {
          if (tag.length < 2 || seen.has(tag)) continue;
          seen.add(tag);
          tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1);
        }
      }

      if (entry.countryCode) {
        const existing = countryMap.get(entry.countryCode);
        if (existing) {
          existing.players += entry.clients;
          existing.servers += 1;
          if (!existing.topServer || entry.clients > existing.topServer.clients) {
            existing.topServer = entry;
          }
        } else {
          countryMap.set(entry.countryCode, {
            iso2: entry.countryCode,
            name: entry.countryName || entry.countryCode,
            players: entry.clients,
            servers: 1,
            topServer: entry,
          });
        }
      }
    }
    pending = pos >= pending.length ? new Uint8Array(0) : pos > 0 ? pending.slice(pos) : pending;
  }

  const sampleNow = Date.now();
  for (const srv of servers) {
    if (srv.clients < 20 && !workerHistoryMap.has(srv.code)) continue;
    let list = workerHistoryMap.get(srv.code);
    if (!list) {
      if (workerHistoryMap.size >= MAX_WORKER_HISTORY_SERVERS) continue;
      list = [];
      workerHistoryMap.set(srv.code, list);
    }
    const last = list[list.length - 1];
    if (!last || sampleNow - last.t >= 45_000) {
      list.push({ t: sampleNow, c: srv.clients });
      if (list.length > MAX_WORKER_HISTORY) list.shift();
    } else {
      last.c = srv.clients;
    }
  }

  const byPlayers = [...servers].sort((a, b) => b.clients - a.clients);
  servers.sort((a, b) => b.upvotePower - a.upvotePower || b.clients - a.clients);

  const busiestServer =
    byPlayers
      .filter((s) => s.maxClients >= 100 && s.clients >= 50)
      .sort((a, b) => b.clients / b.maxClients - a.clients / a.maxClients)[0] ||
    byPlayers[0] ||
    null;

  const sortedCountries = Array.from(countryMap.values()).sort(
    (a, b) => b.players - a.players || b.servers - a.servers
  );

  const frameworkStats = Array.from(frameworkCounts.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  const tagStats = Array.from(tagCounts.entries())
    .filter(([name]) => !IGNORE_TAGS.has(name) && /^[a-z0-9_-]{3,20}$/i.test(name))
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);

  return {
    servers,
    totalPlayers,
    totalServers: servers.length,
    fivemCount,
    redmCount,
    countriesCount: countryMap.size,
    topServers: byPlayers.slice(0, 6),
    busiestServer,
    topCountries: sortedCountries.slice(0, 14),
    allCountries: sortedCountries.map((c) => ({
      iso2: c.iso2,
      name: c.name,
      players: c.players,
      servers: c.servers,
    })),
    frameworkStats,
    tagStats,
    updatedAt: new Date().toISOString(),
    expiresAt: Date.now() + MASTER_CACHE_TTL_MS,
  };
}

async function getMasterSnapshot(): Promise<MasterSnapshot> {
  if (masterSnapshot && masterSnapshot.expiresAt > Date.now()) {
    return masterSnapshot;
  }
  try {
    const snap = await fetchMasterSnapshot();
    masterSnapshot = snap;
    return snap;
  } catch (err) {
    // Serve the last completed plain-data snapshot if available rather than sharing promises across requests
    if (masterSnapshot) {
      return masterSnapshot;
    }
    throw err;
  }
}

async function readBoundedText(res: Response, maxBytes: number): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) return await res.text();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error('Response exceeded size limit');
      }
      chunks.push(value);
    }
  }
  const merged = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    merged.set(c, off);
    off += c.byteLength;
  }
  return UTF8.decode(merged);
}

function splitEndpoint(endpoint: string): { host: string; port: number } | null {
  const trimmed = endpoint.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('[')) {
    const closeIdx = trimmed.indexOf(']');
    if (closeIdx === -1) return null;
    const host = trimmed.slice(1, closeIdx);
    const rest = trimmed.slice(closeIdx + 1);
    const port = rest.startsWith(':') ? Number.parseInt(rest.slice(1), 10) : 30120;
    if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
    return { host, port };
  }
  const parts = trimmed.split(':');
  if (parts.length === 1) return { host: parts[0], port: 30120 };
  if (parts.length === 2) {
    const port = Number.parseInt(parts[1], 10);
    if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
    return { host: parts[0], port };
  }
  return null;
}

type ParsedTarget =
  | { type: 'cfx'; code: string }
  | { type: 'direct'; host: string; port: number; rawEndpoint: string }
  | { type: 'invalid'; reason: string };

function parseTargetInput(raw: string): ParsedTarget {
  const cleaned = raw.trim().replace(/^connect\s+/i, '').trim();
  if (!cleaned) return { type: 'invalid', reason: 'Enter a cfx.re join link, server code, or public ip:port.' };
  if (cleaned.length > 200) return { type: 'invalid', reason: 'Input is too long.' };

  const cfxLinkMatch = cleaned.match(/(?:https?:\/\/)?(?:cfx\.re\/join|servers\.fivem\.net\/servers\/detail)\/([a-z0-9]{4,12})(?:[/?#]|$)/i);
  if (cfxLinkMatch) return { type: 'cfx', code: cfxLinkMatch[1].toLowerCase() };

  if (CFX_CODE_REGEX.test(cleaned)) return { type: 'cfx', code: cleaned.toLowerCase() };

  const withoutProto = cleaned.replace(/^https?:\/\//i, '').split('/')[0];
  const ep = splitEndpoint(withoutProto);
  if (!ep) return { type: 'invalid', reason: 'Invalid format. Use a cfx.re link, 6-character code, or ip:port.' };

  const { host, port } = ep;
  if (isIpv4(host) || isIpv6(host)) {
    if (isPrivateOrReservedIp(host)) {
      return { type: 'invalid', reason: 'Private, loopback, and reserved IP addresses are not allowed.' };
    }
    return { type: 'direct', host, port, rawEndpoint: `${isIpv6(host) ? `[${host}]` : host}:${port}` };
  }

  if (HOSTNAME_REGEX.test(host) && !host.toLowerCase().endsWith('.local') && !host.toLowerCase().endsWith('.internal')) {
    return { type: 'direct', host: host.toLowerCase(), port, rawEndpoint: `${host.toLowerCase()}:${port}` };
  }

  return { type: 'invalid', reason: 'Enter a valid cfx.re join code, link, or public server ip:port.' };
}

async function dohResolvePublicIp(host: string): Promise<string | null> {
  if (isIpv4(host) || isIpv6(host)) {
    return isPrivateOrReservedIp(host) ? null : host;
  }
  try {
    const res = await fetch(
      `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(host)}&type=A`,
      { headers: { Accept: 'application/dns-json' }, signal: AbortSignal.timeout(4000) }
    );
    if (!res.ok) return null;
    const json = (await res.json()) as { Answer?: { type: number; data: string }[] };
    const ips = (json.Answer || []).filter((a) => a.type === 1 && isIpv4(a.data)).map((a) => a.data);
    if (ips.length === 0) return null;
    if (ips.some((ip) => isPrivateOrReservedIp(ip))) return null;
    return ips[0];
  } catch {
    return null;
  }
}

async function dohReverseDns(ip: string): Promise<string | null> {
  if (!isIpv4(ip)) return null;
  const ptr = `${ip.split('.').reverse().join('.')}.in-addr.arpa`;
  try {
    const res = await fetch(
      `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(ptr)}&type=PTR`,
      { headers: { Accept: 'application/dns-json' }, signal: AbortSignal.timeout(3500) }
    );
    if (!res.ok) return null;
    const json = (await res.json()) as { Answer?: { type: number; data: string }[] };
    const ans = (json.Answer || []).find((a) => a.type === 12);
    return ans?.data ? ans.data.replace(/\.$/, '') : null;
  } catch {
    return null;
  }
}

async function fetchNetworkIntel(rawEndpoint: string): Promise<Record<string, unknown> | null> {
  const ep = splitEndpoint(rawEndpoint);
  if (!ep) return null;
  const { host, port } = ep;
  const isDomain = !isIpv4(host) && !isIpv6(host);
  const resolvedIp = await dohResolvePublicIp(host);

  const info: Record<string, unknown> = {
    endpoint: rawEndpoint,
    host,
    port,
    resolvedIp,
    reverseDns: null,
    country: null,
    countryCode: null,
    region: null,
    city: null,
    isp: null,
    org: null,
    asn: null,
    timezone: null,
    isDomain,
    isProxySuspected: isDomain || PROXY_KEYWORDS.some((kw) => rawEndpoint.toLowerCase().includes(kw)),
  };

  if (!resolvedIp || isPrivateOrReservedIp(resolvedIp)) return info;

  const cached = geoCache.get(resolvedIp);
  if (cached && cached.expiresAt > Date.now()) {
    return { ...info, ...cached.data };
  }

  const [rdnsRes, geoRes] = await Promise.allSettled([
    dohReverseDns(resolvedIp),
    fetch(`https://ipwho.is/${encodeURIComponent(resolvedIp)}`, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      signal: AbortSignal.timeout(4500),
    }).then(async (r) => {
      if (!r.ok) return null;
      const text = await readBoundedText(r, 128 * 1024);
      const data = JSON.parse(text) as Record<string, unknown>;
      return data.success === false ? null : data;
    }),
  ]);

  const reverseDns = rdnsRes.status === 'fulfilled' ? rdnsRes.value : null;
  const geo = geoRes.status === 'fulfilled' ? geoRes.value : null;
  const conn = geo?.connection && typeof geo.connection === 'object' ? (geo.connection as Record<string, unknown>) : null;
  const tz = geo?.timezone && typeof geo.timezone === 'object' ? (geo.timezone as Record<string, unknown>) : null;

  const isp = typeof conn?.isp === 'string' ? conn.isp : null;
  const org = typeof conn?.org === 'string' ? conn.org : null;
  const asn = typeof conn?.asn === 'number' || typeof conn?.asn === 'string' ? `AS${conn.asn}` : null;
  const combined = `${rawEndpoint} ${reverseDns || ''} ${isp || ''} ${org || ''}`.toLowerCase();

  const enriched = {
    reverseDns,
    country: typeof geo?.country === 'string' ? geo.country : null,
    countryCode: typeof geo?.country_code === 'string' ? geo.country_code.toUpperCase() : null,
    region: typeof geo?.region === 'string' ? geo.region : null,
    city: typeof geo?.city === 'string' ? geo.city : null,
    isp,
    org,
    asn,
    timezone: typeof tz?.id === 'string' ? tz.id : null,
    isProxySuspected: isDomain || PROXY_KEYWORDS.some((kw) => combined.includes(kw)),
  };

  if (geoCache.size > 500) {
    const first = geoCache.keys().next().value;
    if (first) geoCache.delete(first);
  }
  geoCache.set(resolvedIp, { data: enriched, expiresAt: Date.now() + 30 * 60 * 1000 });
  return { ...info, ...enriched };
}

function normalizeServerPayload(
  source: 'cfx' | 'direct',
  code: string,
  data: Record<string, unknown>,
  rawResponse: Record<string, unknown>,
  network: Record<string, unknown> | null,
  directEndpoints: string[]
) {
  const varsRaw = data.vars && typeof data.vars === 'object' ? (data.vars as Record<string, unknown>) : {};
  const vars: Record<string, string> = {};
  for (const [k, v] of Object.entries(varsRaw)) {
    if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
      vars[k] = String(v);
    }
  }

  const rawHostname = (typeof data.hostname === 'string' && data.hostname) || vars.sv_projectName || code;
  const resources = Array.isArray(data.resources)
    ? data.resources.filter((r): r is string => typeof r === 'string').sort((a, b) => a.localeCompare(b))
    : [];

  const playersRaw = Array.isArray(data.players) ? data.players : [];
  const players = playersRaw
    .filter((p): p is Record<string, unknown> => Boolean(p) && typeof p === 'object')
    .map((p, idx) => ({
      id: typeof p.id === 'number' ? p.id : idx + 1,
      name: typeof p.name === 'string' ? p.name : 'Unknown Player',
      ping: typeof p.ping === 'number' ? p.ping : 0,
      identifiersCount: Array.isArray(p.identifiers) ? p.identifiers.length : 0,
      identifierTypes: Array.isArray(p.identifiers)
        ? Array.from(
            new Set(
              p.identifiers
                .filter((id): id is string => typeof id === 'string')
                .map((id) => id.split(':')[0])
                .filter((t) => Boolean(t) && t.length < 16)
            )
          )
        : [],
    }));

  const tags = vars.tags
    ? Array.from(new Set(vars.tags.split(',').map((t) => stripFiveMColors(t).trim()).filter(Boolean))).slice(0, 40)
    : [];

  const iconVersion =
    typeof data.iconVersion === 'number' || typeof data.iconVersion === 'string'
      ? String(data.iconVersion)
      : null;

  const iconUrl =
    safeHttpUrl(vars.icon_url) ||
    (source === 'cfx' && iconVersion && ICON_VERSION_REGEX.test(iconVersion)
      ? `/api/icon/${encodeURIComponent(code)}/${encodeURIComponent(iconVersion)}`
      : null);

  const clients =
    typeof data.clients === 'number'
      ? data.clients
      : typeof data.selfReportedClients === 'number'
        ? data.selfReportedClients
        : players.length;

  const maxClients =
    typeof data.sv_maxclients === 'number'
      ? data.sv_maxclients
      : Number.parseInt(vars.sv_maxClients || vars.sv_maxclients || '0', 10) || 0;

  const gameName = (vars.gamename || (typeof data.gamename === 'string' ? data.gamename : '')).toLowerCase();
  const isRedM = gameName === 'rdr3' || resources.some((r) => /vorp|rsg-core|redem_roleplay/i.test(r));

  return {
    source,
    code,
    joinUrl: source === 'cfx' ? `https://cfx.re/join/${code}` : null,
    f8Connect:
      source === 'cfx'
        ? `connect cfx.re/join/${code}`
        : directEndpoints[0]
          ? `connect ${directEndpoints[0]}`
          : '',
    hostnameRaw: rawHostname,
    hostnameClean: stripFiveMColors(rawHostname),
    projectName: vars.sv_projectName ? stripFiveMColors(vars.sv_projectName) : null,
    projectDesc: vars.sv_projectDesc ? stripFiveMColors(vars.sv_projectDesc) : null,
    game: isRedM ? 'RedM' : 'FiveM',
    gameType: typeof data.gametype === 'string' ? data.gametype : null,
    mapName: typeof data.mapname === 'string' ? data.mapname : null,
    clients,
    maxClients,
    upvotePower: typeof data.upvotePower === 'number' ? data.upvotePower : null,
    burstPower: typeof data.burstPower === 'number' ? data.burstPower : null,
    serverVersion: typeof data.server === 'string' ? data.server : null,
    enhancedHostSupport: Boolean(data.enhancedHostSupport),
    requestSteamTicket: typeof data.requestSteamTicket === 'string' ? data.requestSteamTicket : null,
    locale: vars.locale || null,
    gameBuild: vars.sv_enforceGameBuild || null,
    oneSync: vars.onesync_enabled === 'true' || vars.onesync === 'on' || vars.onesync === 'legacy',
    scriptHookAllowed: vars.sv_scriptHookAllowed === 'true',
    isPrivate: Boolean(data.private),
    lastSeen: typeof data.lastSeen === 'string' ? data.lastSeen : new Date().toISOString(),
    ownerName: typeof data.ownerName === 'string' ? data.ownerName : null,
    ownerId: typeof data.ownerID === 'number' ? data.ownerID : null,
    ownerProfile: safeHttpUrl(data.ownerProfile),
    ownerAvatar: safeHttpUrl(data.ownerAvatar),
    iconUrl,
    bannerDetail: safeHttpUrl(vars.banner_detail),
    bannerConnecting: safeHttpUrl(vars.banner_connecting),
    supportStatus: typeof data.support_status === 'string' ? data.support_status : null,
    endpoints: directEndpoints,
    network,
    tags,
    resources,
    players,
    vars,
    resolvedAt: new Date().toISOString(),
    raw: rawResponse,
  };
}

async function fetchCfxServer(code: string) {
  const endpoints = [
    `https://frontend.cfx-services.net/api/servers/single/${encodeURIComponent(code)}`,
    `https://servers-frontend.fivem.net/api/servers/single/${encodeURIComponent(code)}`,
  ];

  let lastStatus = 502;
  let lastError = 'Could not reach the Cfx.re server API.';

  for (const url of endpoints) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
        signal: AbortSignal.timeout(8000),
      });
      if (res.status === 404) {
        lastStatus = 404;
        lastError = `Server code "${code}" was not found or is currently offline / unlisted.`;
        continue;
      }
      if (res.status === 429) {
        return { status: 429, error: 'Cfx.re API rate limit reached. Wait a few seconds and retry.' };
      }
      if (!res.ok) {
        lastStatus = 502;
        lastError = `Upstream Cfx.re API returned HTTP ${res.status}.`;
        continue;
      }
      const text = await readBoundedText(res, MAX_JSON_BYTES);
      const json = JSON.parse(text) as Record<string, unknown>;
      const data = json.Data && typeof json.Data === 'object' ? (json.Data as Record<string, unknown>) : null;
      if (!data) {
        lastStatus = 404;
        lastError = `Server "${code}" returned an empty record.`;
        continue;
      }
      const directEndpoints = Array.isArray(data.connectEndPoints)
        ? data.connectEndPoints.filter((e): e is string => typeof e === 'string' && e.trim().length > 0)
        : [];
      const network = directEndpoints.length > 0 ? await fetchNetworkIntel(directEndpoints[0]) : null;
      return { status: 200, payload: normalizeServerPayload('cfx', code, data, json, network, directEndpoints) };
    } catch {
      lastStatus = 502;
      lastError = 'Unable to connect to the Cfx.re server API right now.';
    }
  }
  return { status: lastStatus, error: lastError };
}

async function fetchDirectServer(host: string, port: number, rawEndpoint: string) {
  const resolvedIp = await dohResolvePublicIp(host);
  if (!resolvedIp) {
    return {
      status: 400,
      error: 'Direct endpoint must resolve to a valid public IP address.',
    };
  }
  const targetHost = isIpv6(resolvedIp) ? `[${resolvedIp}]` : resolvedIp;
  const baseUrl = `http://${targetHost}:${port}`;
  const fetchJson = async (pathname: string) => {
    const res = await fetch(`${baseUrl}${pathname}`, {
      headers: { 'User-Agent': USER_AGENT, Host: rawEndpoint, Accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(5500),
    });
    if (!res.ok) return null;
    const text = await readBoundedText(res, MAX_JSON_BYTES);
    return JSON.parse(text) as unknown;
  };

  try {
    const [infoRes, dynRes, playersRes] = await Promise.allSettled([
      fetchJson('/info.json'),
      fetchJson('/dynamic.json'),
      fetchJson('/players.json'),
    ]);
    const info = infoRes.status === 'fulfilled' && infoRes.value && typeof infoRes.value === 'object' ? (infoRes.value as Record<string, unknown>) : null;
    const dyn = dynRes.status === 'fulfilled' && dynRes.value && typeof dynRes.value === 'object' ? (dynRes.value as Record<string, unknown>) : null;
    const players = playersRes.status === 'fulfilled' && Array.isArray(playersRes.value) ? playersRes.value : [];
    if (!info && !dyn) {
      return { status: 502, error: `Endpoint ${rawEndpoint} did not expose FiveM HTTP info endpoints.` };
    }
    const mergedData: Record<string, unknown> = {
      hostname: (typeof dyn?.hostname === 'string' && dyn.hostname) || rawEndpoint,
      gametype: typeof dyn?.gametype === 'string' ? dyn.gametype : null,
      mapname: typeof dyn?.mapname === 'string' ? dyn.mapname : null,
      clients: typeof dyn?.clients === 'number' ? dyn.clients : players.length,
      sv_maxclients: typeof dyn?.sv_maxclients === 'string' || typeof dyn?.sv_maxclients === 'number' ? Number.parseInt(String(dyn.sv_maxclients), 10) : 0,
      resources: Array.isArray(info?.resources) ? info.resources : [],
      vars: info?.vars && typeof info.vars === 'object' ? info.vars : {},
      server: typeof info?.server === 'string' ? info.server : null,
      enhancedHostSupport: Boolean(info?.enhancedHostSupport),
      requestSteamTicket: typeof info?.requestSteamTicket === 'string' ? info.requestSteamTicket : null,
      players,
    };
    const network = await fetchNetworkIntel(rawEndpoint);
    return {
      status: 200,
      payload: normalizeServerPayload('direct', rawEndpoint, mergedData, { info, dynamic: dyn, players }, network, [rawEndpoint]),
    };
  } catch {
    return { status: 502, error: `Failed to query direct endpoint ${rawEndpoint}.` };
  }
}

interface ResolveResult {
  status: number;
  payload?: Record<string, unknown>;
  error?: string;
}

async function resolveInput(raw: string, bypassCache = false): Promise<ResolveResult> {
  const parsed = parseTargetInput(raw);
  if (parsed.type === 'invalid') return { status: 400, error: parsed.reason };
  const cacheKey = parsed.type === 'cfx' ? `cfx:${parsed.code}` : `direct:${parsed.rawEndpoint.toLowerCase()}`;
  if (!bypassCache) {
    const cached = resolveCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) return { status: 200, payload: cached.data };
  }
  const result =
    parsed.type === 'cfx'
      ? await fetchCfxServer(parsed.code)
      : await fetchDirectServer(parsed.host, parsed.port, parsed.rawEndpoint);
  if (result.status === 200 && result.payload) {
    if (resolveCache.size > 150) {
      const oldest = resolveCache.keys().next().value;
      if (oldest) resolveCache.delete(oldest);
    }
    resolveCache.set(cacheKey, { data: result.payload, expiresAt: Date.now() + 60 * 1000 });
  }
  return result;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const { pathname, searchParams } = url;

    if (!pathname.startsWith('/api/')) {
      return env.ASSETS.fetch(request);
    }

    const corsOrigin = getCorsOrigin(request, env);

    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: withCorsHeaders(new Headers(), corsOrigin),
      });
    }

    const reply = (res: Response): Response => {
      if (!corsOrigin) return res;
      const headers = withCorsHeaders(new Headers(res.headers), corsOrigin);
      return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
    };

    const handleApi = async (): Promise<Response> => {
    if (pathname === '/api/health') {
      return jsonResponse({ ok: true });
    }

    if (pathname === '/api/overview') {
      try {
        const snap = await getMasterSnapshot();
        return jsonResponse(
          {
            totalPlayers: snap.totalPlayers,
            totalServers: snap.totalServers,
            fivemCount: snap.fivemCount,
            redmCount: snap.redmCount,
            countriesCount: snap.countriesCount,
            topServers: snap.topServers,
            busiestServer: snap.busiestServer,
            topCountries: snap.topCountries,
            allCountries: snap.allCountries,
            frameworkStats: snap.frameworkStats,
            tagStats: snap.tagStats,
            updatedAt: snap.updatedAt,
          },
          200,
          'public, max-age=60'
        );
      } catch (err) {
        return jsonResponse(
          { error: err instanceof Error ? err.message : 'Unable to reach the live Cfx.re master server list right now.' },
          502
        );
      }
    }

    if (pathname === '/api/servers') {
      try {
        const snap = await getMasterSnapshot();
        const q = (searchParams.get('q') || '').trim().toLowerCase();
        const country = (searchParams.get('country') || 'ALL').trim().toUpperCase();
        const game = (searchParams.get('game') || 'all').trim().toLowerCase();
        const framework = (searchParams.get('framework') || 'all').trim().toLowerCase();
        const sort = (searchParams.get('sort') || 'cfx').trim().toLowerCase();
        const limit = Math.min(100, Math.max(10, Number.parseInt(searchParams.get('limit') || '40', 10) || 40));
        const pageReq = Math.max(1, Number.parseInt(searchParams.get('page') || '1', 10) || 1);

        const linkMatch = q.match(/cfx\.re\/join\/([a-z0-9]{4,12})/i);
        const searchTerm = linkMatch ? linkMatch[1].toLowerCase() : q;

        let filtered = snap.servers;
        if (game === 'fivem') filtered = filtered.filter((s) => s.game === 'FiveM');
        else if (game === 'redm') filtered = filtered.filter((s) => s.game === 'RedM');
        if (country && country !== 'ALL') filtered = filtered.filter((s) => s.countryCode === country);
        if (framework && framework !== 'all') filtered = filtered.filter((s) => s.framework.toLowerCase() === framework);
        if (searchTerm) {
          filtered = filtered.filter(
            (s) =>
              s.code === searchTerm ||
              s.hostnameLower.includes(searchTerm) ||
              s.tagsLower.includes(searchTerm) ||
              (s.endpoint !== null && s.endpoint.toLowerCase().includes(searchTerm)) ||
              (s.countryName !== null && s.countryName.toLowerCase().includes(searchTerm))
          );
        }

        let ordered = filtered;
        if (sort === 'players') ordered = [...filtered].sort((a, b) => b.clients - a.clients || b.upvotePower - a.upvotePower);
        else if (sort === 'upvotes') ordered = [...filtered].sort((a, b) => b.upvotePower - a.upvotePower || b.clients - a.clients);
        else if (sort === 'rising') {
          let positiveDeltas = 0;
          for (const s of filtered) {
            const list = workerHistoryMap.get(s.code);
            if (list && list.length >= 2 && s.clients - list[0].c > 0) positiveDeltas += 1;
            if (positiveDeltas >= 10) break;
          }
          if (positiveDeltas >= 10) {
            const deltaOf = (s: (typeof filtered)[number]) => {
              const list = workerHistoryMap.get(s.code);
              return list && list.length >= 2 ? s.clients - list[0].c : -999999;
            };
            ordered = [...filtered].sort((a, b) => deltaOf(b) - deltaOf(a) || b.clients - a.clients);
          } else {
            const risingScore = (s: (typeof filtered)[number]) => {
              if (s.clients < 10) return -1;
              const fill = s.maxClients > 0 ? Math.min(1, s.clients / s.maxClients) : 0.3;
              return (s.clients * (fill + 0.35)) / Math.log10(Math.max(0, s.upvotePower) + 25);
            };
            ordered = [...filtered].sort((a, b) => risingScore(b) - risingScore(a) || b.clients - a.clients);
          }
        } else if (sort === 'fill') {
          const fillScore = (s: (typeof filtered)[number]) => {
            if (s.clients < 20 || s.maxClients <= 0) return -1;
            return s.clients / s.maxClients;
          };
          ordered = [...filtered].sort((a, b) => fillScore(b) - fillScore(a) || b.clients - a.clients);
        } else if (sort === 'name') ordered = [...filtered].sort((a, b) => a.hostname.localeCompare(b.hostname));

        const total = ordered.length;
        const totalPages = Math.max(1, Math.ceil(total / limit));
        const page = Math.min(pageReq, totalPages);
        const start = (page - 1) * limit;

        return jsonResponse(
          {
            total,
            page,
            totalPages,
            limit,
            updatedAt: snap.updatedAt,
            items: ordered.slice(start, start + limit).map(enrichWorkerHistory),
          },
          200,
          'public, max-age=30'
        );
      } catch {
        return jsonResponse({ error: 'Unable to query the live Cfx.re master server list right now.' }, 502);
      }
    }

    if (pathname === '/api/resolve') {
      const input = searchParams.get('input') || '';
      const refresh = searchParams.get('refresh') === '1' || searchParams.get('refresh') === 'true';
      const result = await resolveInput(input, refresh);
      if (result.status !== 200 || !result.payload) {
        return jsonResponse({ error: result.error || 'Failed to resolve server.' }, result.status);
      }
      return jsonResponse(result.payload);
    }

    if (pathname === '/api/batch' && request.method === 'POST') {
      try {
        const body = (await request.json()) as { inputs?: unknown };
        if (!Array.isArray(body?.inputs) || body.inputs.length === 0) {
          return jsonResponse({ error: 'Provide an array of up to 10 CFX codes, links, or endpoints.' }, 400);
        }
        const uniqueInputs = Array.from(
          new Set(
            body.inputs
              .filter((v): v is string => typeof v === 'string')
              .map((v) => v.trim())
              .filter(Boolean)
          )
        ).slice(0, 10);
        if (uniqueInputs.length === 0) {
          return jsonResponse({ error: 'No valid server inputs were provided.' }, 400);
        }
        const results = await Promise.all(
          uniqueInputs.map(async (input) => {
            const r = await resolveInput(input, false);
            if (r.status === 200 && r.payload) return { input, ok: true, server: r.payload };
            return { input, ok: false, error: r.error || 'Lookup failed' };
          })
        );
        return jsonResponse({ results });
      } catch {
        return jsonResponse({ error: 'Invalid JSON body.' }, 400);
      }
    }

    const iconMatch = pathname.match(/^\/api\/icon\/([^/]+)\/([^/]+)$/);
    if (iconMatch) {
      const code = decodeURIComponent(iconMatch[1]);
      const version = decodeURIComponent(iconMatch[2]);
      if (!CFX_CODE_REGEX.test(code) || !ICON_VERSION_REGEX.test(version)) {
        return new Response(null, { status: 400 });
      }
      const candidates = [
        `https://frontend.cfx-services.net/api/servers/icon/${encodeURIComponent(code)}/${encodeURIComponent(version)}.png`,
        `https://servers-frontend.fivem.net/api/servers/icon/${encodeURIComponent(code)}/${encodeURIComponent(version)}.png`,
      ];
      for (const target of candidates) {
        try {
          const upstream = await fetch(target, {
            headers: { 'User-Agent': USER_AGENT },
            signal: AbortSignal.timeout(4500),
          });
          if (!upstream.ok) continue;
          const ct = upstream.headers.get('content-type') || '';
          if (!ct.startsWith('image/')) continue;
          const buf = await upstream.arrayBuffer();
          if (buf.byteLength === 0 || buf.byteLength > MAX_ICON_BYTES) continue;
          return new Response(buf, {
            status: 200,
            headers: {
              'Content-Type': ct,
              'Cache-Control': 'public, max-age=3600',
              'X-Content-Type-Options': 'nosniff',
            },
          });
        } catch {
          continue;
        }
      }
      return new Response(null, { status: 404 });
    }

    return jsonResponse({ error: 'API route not found' }, 404);
    };

    return reply(await handleApi());
  },
};
