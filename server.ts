import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import dns from 'node:dns/promises';
import net from 'node:net';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number.parseInt(process.env.PORT || '3000', 10);
const IS_PROD = process.env.NODE_ENV === 'production';
const TRUST_PROXY = process.env.TRUST_PROXY === '1' || process.env.TRUST_PROXY === 'true';
const ALLOWED_ORIGINS = new Set(
  (process.env.ALLOWED_ORIGIN || '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean)
);

const CFX_CODE_REGEX = /^[a-z0-9]{4,12}$/i;
const ICON_VERSION_REGEX = /^-?\d{1,20}$/;
const HOSTNAME_REGEX = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
const USER_AGENT = 'Mozilla/5.0 (compatible; cfx-resolver/1.0)';
const MASTER_USER_AGENT = 'CitizenFX/1';

const MAX_JSON_BYTES = 4 * 1024 * 1024;
const MAX_ICON_BYTES = 1 * 1024 * 1024;
const MAX_MASTER_BYTES = 48 * 1024 * 1024;
const MASTER_CACHE_TTL_MS = 2 * 60 * 1000;

interface RateEntry {
  count: number;
  resetAt: number;
}

const rateBuckets = new Map<string, RateEntry>();

function checkRateLimit(bucketKey: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const entry = rateBuckets.get(bucketKey);
  if (!entry || now >= entry.resetAt) {
    if (rateBuckets.size > 5000) {
      for (const [k, v] of rateBuckets.entries()) {
        if (now >= v.resetAt) rateBuckets.delete(k);
      }
    }
    rateBuckets.set(bucketKey, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= limit) return false;
  entry.count += 1;
  return true;
}

function getClientKey(req: Request): string {
  if (TRUST_PROXY) {
    const cfIp = req.headers['cf-connecting-ip'];
    if (typeof cfIp === 'string' && cfIp.trim()) return cfIp.trim();
    const xff = req.headers['x-forwarded-for'];
    const first = typeof xff === 'string' ? xff.split(',')[0].trim() : '';
    if (first) return first;
  }
  return req.socket.remoteAddress || 'unknown';
}

function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split('.').map((n) => Number.parseInt(n, 10));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b, c] = parts;
  if (a === 0) return true;
  if (a === 10) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 127) return true;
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
  const version = net.isIP(ip);
  if (version === 4) return isPrivateOrReservedIpv4(ip);
  if (version === 6) {
    const lower = ip.toLowerCase();
    if (lower === '::' || lower === '::1') return true;
    if (lower.startsWith('::ffff:')) {
      const mapped = lower.slice(7);
      if (net.isIP(mapped) === 4) return isPrivateOrReservedIpv4(mapped);
    }
    if (lower.startsWith('fc') || lower.startsWith('fd')) return true;
    if (lower.startsWith('fe8') || lower.startsWith('fe9') || lower.startsWith('fea') || lower.startsWith('feb')) return true;
    if (lower.startsWith('ff')) return true;
    if (lower.startsWith('2001:db8:')) return true;
    return false;
  }
  return true;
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

function stripFiveMColors(input: string): string {
  return input.replace(/\^[0-9a-zA-Z=*_~]/g, '').replace(/\s+/g, ' ').trim();
}

function splitEndpoint(endpoint: string): { host: string; port: number } | null {
  const trimmed = endpoint.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('[')) {
    const closeIdx = trimmed.indexOf(']');
    if (closeIdx === -1) return null;
    const host = trimmed.slice(1, closeIdx);
    const rest = trimmed.slice(closeIdx + 1);
    const portStr = rest.startsWith(':') ? rest.slice(1) : '30120';
    const port = Number.parseInt(portStr, 10);
    if (net.isIP(host) !== 6 || Number.isNaN(port) || port < 1 || port > 65535) return null;
    return { host, port };
  }

  const colonIdx = trimmed.lastIndexOf(':');
  const host = colonIdx === -1 ? trimmed : trimmed.slice(0, colonIdx);
  const portStr = colonIdx === -1 ? '30120' : trimmed.slice(colonIdx + 1);
  if (!/^\d{1,5}$/.test(portStr)) return null;
  const port = Number.parseInt(portStr, 10);
  if (port < 1 || port > 65535) return null;

  if (net.isIP(host) === 4 || HOSTNAME_REGEX.test(host)) {
    return { host, port };
  }
  return null;
}

type ParsedInput =
  | { type: 'cfx'; code: string }
  | { type: 'direct'; host: string; port: number; rawEndpoint: string }
  | { type: 'invalid'; reason: string };

function parseTargetInput(raw: string): ParsedInput {
  let text = raw.trim();
  if (!text || text.length > 256) {
    return { type: 'invalid', reason: 'Enter a valid cfx.re join link, server code, or public ip:port.' };
  }

  text = text.replace(/^\/?connect\s+/i, '').trim();
  text = text.replace(/^["']|["']$/g, '').trim();

  const joinMatch = text.match(/(?:https?:\/\/)?(?:www\.)?cfx\.re\/join\/([a-z0-9]{4,12})(?:[/?#].*)?$/i);
  if (joinMatch) {
    return { type: 'cfx', code: joinMatch[1].toLowerCase() };
  }

  const detailMatch = text.match(/(?:https?:\/\/)?(?:www\.)?servers\.fivem\.net\/servers\/detail\/([a-z0-9]{4,12})(?:[/?#].*)?$/i);
  if (detailMatch) {
    return { type: 'cfx', code: detailMatch[1].toLowerCase() };
  }

  if (CFX_CODE_REGEX.test(text) && !text.includes('.') && !text.includes(':')) {
    return { type: 'cfx', code: text.toLowerCase() };
  }

  const withoutScheme = text.replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
  const endpoint = splitEndpoint(withoutScheme);
  if (endpoint) {
    const formatted = net.isIP(endpoint.host) === 6
      ? `[${endpoint.host}]:${endpoint.port}`
      : `${endpoint.host}:${endpoint.port}`;
    return { type: 'direct', host: endpoint.host, port: endpoint.port, rawEndpoint: formatted };
  }

  return {
    type: 'invalid',
    reason: 'Unrecognized format. Try a code like vxz4gq, cfx.re/join/vxz4gq, or a public ip:port.',
  };
}

async function readBoundedText(res: globalThis.Response, maxBytes: number): Promise<string> {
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
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(merged);
}

// ---------- Native Zero-Dependency Protobuf Master List Indexer ----------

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
  byCode: Map<string, MasterServerEntry>;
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

const REGION_DISPLAY = new Intl.DisplayNames(['en'], { type: 'region' });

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

function readVarint(buf: Buffer, startPos: number): [number, number] {
  let result = 0;
  let shift = 0;
  let pos = startPos;
  while (pos < buf.length && shift <= 56) {
    const byte = buf[pos++];
    result += (byte & 0x7f) * 2 ** shift;
    if ((byte & 0x80) === 0) return [result, pos];
    shift += 7;
  }
  return [result, pos];
}

function parseVarEntry(buf: Buffer, start: number, end: number): [string, string] {
  let pos = start;
  let key = '';
  let val = '';
  while (pos < end) {
    const [tag, p1] = readVarint(buf, pos);
    pos = p1;
    const field = tag >>> 3;
    const wt = tag & 7;
    if (wt === 2) {
      const [len, p2] = readVarint(buf, pos);
      const next = Math.min(end, p2 + len);
      const str = buf.toString('utf8', p2, next);
      pos = next;
      if (field === 1) key = str;
      else if (field === 2) val = str;
    } else if (wt === 0) {
      const [, p2] = readVarint(buf, pos);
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

function parseMasterFrame(buf: Buffer, start: number, end: number): MasterServerEntry | null {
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
    const [tag, p1] = readVarint(buf, pos);
    pos = p1;
    const field = tag >>> 3;
    const wt = tag & 7;

    if (wt === 2) {
      const [len, p2] = readVarint(buf, pos);
      const next = Math.min(end, p2 + len);
      if (field === 1) {
        code = buf.toString('utf8', p2, next);
      } else if (field === 2) {
        // Nested ServerData message
        let sp = p2;
        while (sp < next) {
          const [stag, sp1] = readVarint(buf, sp);
          sp = sp1;
          const sf = stag >>> 3;
          const swt = stag & 7;
          if (swt === 0) {
            const [val, sp2] = readVarint(buf, sp);
            sp = sp2;
            if (sf === 1) maxClients = val;
            else if (sf === 2) clients = val;
            else if (sf === 11) iconVersion = val;
            else if (sf === 17) upvotePower = val;
          } else if (swt === 2) {
            const [slen, sp2] = readVarint(buf, sp);
            const snext = Math.min(next, sp2 + slen);
            if (sf === 4) {
              hostnameRaw = buf.toString('utf8', sp2, snext);
            } else if (sf === 18 && !endpoint) {
              endpoint = buf.toString('utf8', sp2, snext);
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
      const [, p2] = readVarint(buf, pos);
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

let masterSnapshot: MasterSnapshot | null = null;
let masterFetchInFlight: Promise<MasterSnapshot> | null = null;
const playerHistoryMap = new Map<string, { t: number; c: number }[]>();
const MAX_HISTORY_SAMPLES = 12;

function enrichWithHistory(entry: MasterServerEntry) {
  const samples = playerHistoryMap.get(entry.code) || [];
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

async function fetchMasterSnapshot(): Promise<MasterSnapshot> {
  const res = await fetch('https://frontend.cfx-services.net/api/servers/streamRedir/', {
    headers: { 'User-Agent': MASTER_USER_AGENT },
    signal: AbortSignal.timeout(15000),
  });

  if (!res.ok) {
    throw new Error(`Master list stream returned HTTP ${res.status}`);
  }

  const reader = res.body?.getReader();
  if (!reader) throw new Error('Master list stream had no body');
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > MAX_MASTER_BYTES) {
        await reader.cancel();
        throw new Error('Master list stream exceeded size limit');
      }
      chunks.push(value);
    }
  }
  const buf = Buffer.concat(chunks.map((c) => Buffer.from(c)));

  const servers: MasterServerEntry[] = [];
  const byCode = new Map<string, MasterServerEntry>();
  const countryMap = new Map<string, CountryStat>();
  const frameworkCounts = new Map<string, number>();
  const tagCounts = new Map<string, number>();

  let totalPlayers = 0;
  let fivemCount = 0;
  let redmCount = 0;

  let pos = 0;
  while (pos + 4 <= buf.length) {
    const len = buf.readUInt32LE(pos);
    pos += 4;
    if (len === 0 || pos + len > buf.length) break;
    const entry = parseMasterFrame(buf, pos, pos + len);
    pos += len;
    if (!entry || entry.game !== 'FiveM') continue;

    servers.push(entry);
    byCode.set(entry.code, entry);
    totalPlayers += entry.clients;
    fivemCount += 1;

    if (entry.framework !== 'Standalone') {
      frameworkCounts.set(entry.framework, (frameworkCounts.get(entry.framework) || 0) + 1);
    }

    const seenTags = new Set<string>();
    for (const tag of entry.tags) {
      if (tag.length < 2 || seenTags.has(tag)) continue;
      seenTags.add(tag);
      tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1);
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

  const sampleNow = Date.now();
  for (const srv of servers) {
    if (srv.clients < 5 && !playerHistoryMap.has(srv.code)) continue;
    let list = playerHistoryMap.get(srv.code);
    if (!list) {
      list = [];
      playerHistoryMap.set(srv.code, list);
    }
    const last = list[list.length - 1];
    if (!last || sampleNow - last.t >= 45_000) {
      list.push({ t: sampleNow, c: srv.clients });
      if (list.length > MAX_HISTORY_SAMPLES) list.shift();
    } else {
      last.c = srv.clients;
    }
  }

  const byPlayers = [...servers].sort((a, b) => b.clients - a.clients);
  // Default Cfx.re order sorted by upvotePower then players
  servers.sort((a, b) => b.upvotePower - a.upvotePower || b.clients - a.clients);

  // Pick a busy server with strong population (>= 100 slots) and highest fill %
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

  const IGNORE_TAGS = new Set(['rp', 'roleplay', 'fivem', 'redm', 'gta', 'gta5', 'custom', 'server', 'default', 'cars', 'jobs', 'pvp', 'new', 'free']);
  const tagStats = Array.from(tagCounts.entries())
    .filter(([name]) => !IGNORE_TAGS.has(name) && /^[a-z0-9_-]{3,20}$/i.test(name))
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);

  return {
    servers,
    byCode,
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
  if (masterFetchInFlight) {
    return masterFetchInFlight;
  }
  // If we have a stale snapshot, refresh in background while returning stale immediately?
  // First fetch blocks briefly (~400ms); subsequent refreshes stay snappy.
  const promise = fetchMasterSnapshot()
    .then((snap) => {
      masterSnapshot = snap;
      return snap;
    })
    .finally(() => {
      masterFetchInFlight = null;
    });

  masterFetchInFlight = promise;
  if (masterSnapshot) {
    void promise.catch(() => {});
    return masterSnapshot;
  }
  return promise;
}

// ---------- Single-Server Deep Resolver (DNS + GeoIP + Players + Resources) ----------

interface NetworkInfo {
  endpoint: string;
  host: string;
  port: number;
  resolvedIp: string | null;
  reverseDns: string | null;
  country: string | null;
  countryCode: string | null;
  region: string | null;
  city: string | null;
  isp: string | null;
  org: string | null;
  asn: string | null;
  timezone: string | null;
  isDomain: boolean;
  isProxySuspected: boolean;
}

const geoCache = new Map<string, { data: Omit<NetworkInfo, 'endpoint' | 'host' | 'port' | 'resolvedIp' | 'isDomain'>; expiresAt: number }>();
const resolveCache = new Map<string, { payload: Record<string, unknown>; expiresAt: number }>();

const PROXY_KEYWORDS = ['cloudflare', 'ovh', 'path', 'stormwall', 'cosmic', 'ddos', 'spectrum', 'tcpshield', 'fivemproxy', 'zap-hosting', 'lectron', 'tempest', 'voxility'];

async function lookupPublicIp(host: string): Promise<string | null> {
  if (net.isIP(host) !== 0) {
    return isPrivateOrReservedIp(host) ? null : host;
  }
  try {
    const records = await dns.lookup(host, { all: true, verbatim: true });
    if (!records.length) return null;
    for (const r of records) {
      if (isPrivateOrReservedIp(r.address)) return null;
    }
    const ipv4 = records.find((r) => r.family === 4);
    return (ipv4 || records[0]).address;
  } catch {
    return null;
  }
}

async function fetchNetworkIntel(rawEndpoint: string): Promise<NetworkInfo | null> {
  const parsed = splitEndpoint(rawEndpoint);
  if (!parsed) return null;

  const isDomain = net.isIP(parsed.host) === 0;
  const resolvedIp = await lookupPublicIp(parsed.host);

  const info: NetworkInfo = {
    endpoint: rawEndpoint,
    host: parsed.host,
    port: parsed.port,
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
    isProxySuspected: false,
  };

  if (!resolvedIp) {
    info.isProxySuspected = isDomain;
    return info;
  }

  const cached = geoCache.get(resolvedIp);
  if (cached && cached.expiresAt > Date.now()) {
    return { ...info, ...cached.data };
  }

  const [rdnsResult, geoResult] = await Promise.allSettled([
    dns.reverse(resolvedIp).then((hosts) => hosts[0] || null).catch(() => null),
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

  const reverseDns = rdnsResult.status === 'fulfilled' ? rdnsResult.value : null;
  const geo = geoResult.status === 'fulfilled' ? geoResult.value : null;
  const conn = (geo?.connection && typeof geo.connection === 'object') ? (geo.connection as Record<string, unknown>) : null;
  const tz = (geo?.timezone && typeof geo.timezone === 'object') ? (geo.timezone as Record<string, unknown>) : null;

  const isp = typeof conn?.isp === 'string' ? conn.isp : null;
  const org = typeof conn?.org === 'string' ? conn.org : null;
  const asnNum = typeof conn?.asn === 'number' || typeof conn?.asn === 'string' ? `AS${conn.asn}` : null;

  const combinedText = `${rawEndpoint} ${reverseDns || ''} ${isp || ''} ${org || ''}`.toLowerCase();
  const isProxySuspected = isDomain || PROXY_KEYWORDS.some((kw) => combinedText.includes(kw));

  const enriched = {
    reverseDns,
    country: typeof geo?.country === 'string' ? geo.country : null,
    countryCode: typeof geo?.country_code === 'string' ? geo.country_code.toUpperCase() : null,
    region: typeof geo?.region === 'string' ? geo.region : null,
    city: typeof geo?.city === 'string' ? geo.city : null,
    isp,
    org,
    asn: asnNum,
    timezone: typeof tz?.id === 'string' ? tz.id : null,
    isProxySuspected,
  };

  if (geoCache.size > 1000) {
    const firstKey = geoCache.keys().next().value;
    if (firstKey) geoCache.delete(firstKey);
  }
  geoCache.set(resolvedIp, { data: enriched, expiresAt: Date.now() + 30 * 60 * 1000 });

  return { ...info, ...enriched };
}

function normalizeServerPayload(
  source: 'cfx' | 'direct',
  code: string,
  data: Record<string, unknown>,
  rawResponse: Record<string, unknown>,
  network: NetworkInfo | null,
  directEndpoints: string[]
) {
  const varsRaw = (data.vars && typeof data.vars === 'object') ? (data.vars as Record<string, unknown>) : {};
  const vars: Record<string, string> = {};
  for (const [k, v] of Object.entries(varsRaw)) {
    if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
      vars[k] = String(v);
    }
  }

  const rawHostname =
    (typeof data.hostname === 'string' && data.hostname) ||
    vars.sv_projectName ||
    code;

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

  const tagsString = vars.tags || '';
  const tags = tagsString
    ? Array.from(
        new Set(
          tagsString
            .split(',')
            .map((t) => stripFiveMColors(t).trim())
            .filter(Boolean)
        )
      ).slice(0, 40)
    : [];

  const iconVersion =
    typeof data.iconVersion === 'number' || typeof data.iconVersion === 'string'
      ? String(data.iconVersion)
      : null;

  const directIcon = safeHttpUrl(vars.icon_url);
  const iconUrl =
    directIcon ||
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

async function fetchCfxServer(code: string): Promise<{ status: number; payload?: Record<string, unknown>; error?: string }> {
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
      if (res.status === 403) {
        lastStatus = 502;
        lastError = 'Cfx.re temporarily rejected the lookup request. Please try again in a moment.';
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
      const normalized = normalizeServerPayload('cfx', code, data, json, network, directEndpoints);
      return { status: 200, payload: normalized };
    } catch (err) {
      if (err instanceof Error && err.name === 'TimeoutError') {
        lastStatus = 504;
        lastError = 'Timed out while querying the Cfx.re server API.';
      } else {
        lastStatus = 502;
        lastError = 'Unable to connect to the Cfx.re server API right now.';
      }
    }
  }

  return { status: lastStatus, error: lastError };
}

async function fetchDirectServer(host: string, port: number, rawEndpoint: string): Promise<{ status: number; payload?: Record<string, unknown>; error?: string }> {
  const resolvedIp = await lookupPublicIp(host);
  if (!resolvedIp) {
    return {
      status: 400,
      error: 'Direct endpoint must resolve to a valid public IP address (private, loopback, and reserved addresses are blocked).',
    };
  }

  const targetHost = net.isIP(resolvedIp) === 6 ? `[${resolvedIp}]` : resolvedIp;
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

    const info = infoRes.status === 'fulfilled' && infoRes.value && typeof infoRes.value === 'object'
      ? (infoRes.value as Record<string, unknown>)
      : null;
    const dyn = dynRes.status === 'fulfilled' && dynRes.value && typeof dynRes.value === 'object'
      ? (dynRes.value as Record<string, unknown>)
      : null;
    const players = playersRes.status === 'fulfilled' && Array.isArray(playersRes.value)
      ? playersRes.value
      : [];

    if (!info && !dyn) {
      return {
        status: 502,
        error: `Endpoint ${rawEndpoint} did not expose FiveM HTTP info endpoints (server may be offline, behind a firewall, or blocking external queries).`,
      };
    }

    const mergedData: Record<string, unknown> = {
      hostname: (typeof dyn?.hostname === 'string' && dyn.hostname) || rawEndpoint,
      gametype: typeof dyn?.gametype === 'string' ? dyn.gametype : null,
      mapname: typeof dyn?.mapname === 'string' ? dyn.mapname : null,
      clients: typeof dyn?.clients === 'number' ? dyn.clients : players.length,
      sv_maxclients: typeof dyn?.sv_maxclients === 'string' || typeof dyn?.sv_maxclients === 'number'
        ? Number.parseInt(String(dyn.sv_maxclients), 10)
        : 0,
      resources: Array.isArray(info?.resources) ? info.resources : [],
      vars: info?.vars && typeof info.vars === 'object' ? info.vars : {},
      server: typeof info?.server === 'string' ? info.server : null,
      enhancedHostSupport: Boolean(info?.enhancedHostSupport),
      requestSteamTicket: typeof info?.requestSteamTicket === 'string' ? info.requestSteamTicket : null,
      players,
    };

    const network = await fetchNetworkIntel(rawEndpoint);
    const normalized = normalizeServerPayload(
      'direct',
      rawEndpoint,
      mergedData,
      { info, dynamic: dyn, players },
      network,
      [rawEndpoint]
    );
    return { status: 200, payload: normalized };
  } catch {
    return { status: 502, error: `Failed to query direct endpoint ${rawEndpoint}.` };
  }
}

async function resolveInput(raw: string, bypassCache = false): Promise<{ status: number; payload?: Record<string, unknown>; error?: string }> {
  const parsed = parseTargetInput(raw);
  if (parsed.type === 'invalid') {
    return { status: 400, error: parsed.reason };
  }

  const cacheKey = parsed.type === 'cfx' ? `cfx:${parsed.code}` : `direct:${parsed.rawEndpoint.toLowerCase()}`;
  if (!bypassCache) {
    const cached = resolveCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return { status: 200, payload: cached.payload };
    }
  }

  const result = parsed.type === 'cfx'
    ? await fetchCfxServer(parsed.code)
    : await fetchDirectServer(parsed.host, parsed.port, parsed.rawEndpoint);

  if (result.status === 200 && result.payload) {
    if (resolveCache.size > 250) {
      const oldest = resolveCache.keys().next().value;
      if (oldest) resolveCache.delete(oldest);
    }
    resolveCache.set(cacheKey, {
      payload: result.payload,
      expiresAt: Date.now() + 60 * 1000,
    });
  }

  return result;
}

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '64kb' }));

app.use('/api', (req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');

  const origin = typeof req.headers.origin === 'string' ? req.headers.origin.replace(/\/+$/, '') : '';
  if (origin && ALLOWED_ORIGINS.size > 0 && ALLOWED_ORIGINS.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  }
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true });
});

app.get('/api/overview', async (_req: Request, res: Response) => {
  try {
    const snap = await getMasterSnapshot();
    res.json({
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
    });
  } catch {
    res.status(502).json({ error: 'Unable to reach the live Cfx.re master server list right now.' });
  }
});

app.get('/api/servers', async (req: Request, res: Response) => {
  try {
    const snap = await getMasterSnapshot();
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const country = typeof req.query.country === 'string' ? req.query.country.trim().toUpperCase() : 'ALL';
    const game = typeof req.query.game === 'string' ? req.query.game.trim().toLowerCase() : 'all';
    const framework = typeof req.query.framework === 'string' ? req.query.framework.trim().toLowerCase() : 'all';
    const sort = typeof req.query.sort === 'string' ? req.query.sort.trim().toLowerCase() : 'cfx';
    const limit = Math.min(100, Math.max(10, Number.parseInt(String(req.query.limit || '40'), 10) || 40));
    const pageReq = Math.max(1, Number.parseInt(String(req.query.page || '1'), 10) || 1);

    // Strip cfx.re/join/ prefix if user searches full link
    const linkMatch = q.match(/cfx\.re\/join\/([a-z0-9]{4,12})/i);
    const searchTerm = linkMatch ? linkMatch[1].toLowerCase() : q;

    let filtered = snap.servers;
    if (game === 'fivem') filtered = filtered.filter((s) => s.game === 'FiveM');
    else if (game === 'redm') filtered = filtered.filter((s) => s.game === 'RedM');

    if (country && country !== 'ALL') {
      filtered = filtered.filter((s) => s.countryCode === country);
    }

    if (framework && framework !== 'all') {
      filtered = filtered.filter((s) => s.framework.toLowerCase() === framework);
    }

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
    if (sort === 'players') {
      ordered = [...filtered].sort((a, b) => b.clients - a.clients || b.upvotePower - a.upvotePower);
    } else if (sort === 'upvotes') {
      ordered = [...filtered].sort((a, b) => b.upvotePower - a.upvotePower || b.clients - a.clients);
    } else if (sort === 'rising') {
      let positiveDeltas = 0;
      for (const s of filtered) {
        const list = playerHistoryMap.get(s.code);
        if (list && list.length >= 2 && s.clients - list[0].c > 0) positiveDeltas += 1;
        if (positiveDeltas >= 10) break;
      }
      if (positiveDeltas >= 10) {
        const deltaOf = (s: (typeof filtered)[number]) => {
          const list = playerHistoryMap.get(s.code);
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
    } else if (sort === 'name') {
      ordered = [...filtered].sort((a, b) => a.hostname.localeCompare(b.hostname));
    }

    const total = ordered.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const page = Math.min(pageReq, totalPages);
    const start = (page - 1) * limit;
    const items = ordered.slice(start, start + limit).map(enrichWithHistory);

    res.json({
      total,
      page,
      totalPages,
      limit,
      updatedAt: snap.updatedAt,
      items,
    });
  } catch {
    res.status(502).json({ error: 'Unable to query the live Cfx.re master server list right now.' });
  }
});

app.get('/api/resolve', async (req: Request, res: Response) => {
  const clientKey = getClientKey(req);
  if (!checkRateLimit(`resolve:${clientKey}`, 30, 60_000)) {
    res.status(429).json({ error: 'Too many requests. Please wait a minute before resolving again.' });
    return;
  }

  const input = typeof req.query.input === 'string' ? req.query.input : '';
  const refresh = req.query.refresh === '1' || req.query.refresh === 'true';

  const result = await resolveInput(input, refresh);
  if (result.status !== 200 || !result.payload) {
    res.status(result.status).json({ error: result.error || 'Failed to resolve server.' });
    return;
  }

  res.json(result.payload);
});

app.post('/api/batch', async (req: Request, res: Response) => {
  const clientKey = getClientKey(req);
  if (!checkRateLimit(`batch:${clientKey}`, 8, 60_000)) {
    res.status(429).json({ error: 'Batch lookup limit reached. Please wait a minute before retrying.' });
    return;
  }

  const rawInputs: unknown = req.body?.inputs;
  if (!Array.isArray(rawInputs) || rawInputs.length === 0) {
    res.status(400).json({ error: 'Provide an array of up to 10 CFX codes, links, or endpoints.' });
    return;
  }

  const uniqueInputs = Array.from(
    new Set(
      rawInputs
        .filter((v): v is string => typeof v === 'string')
        .map((v) => v.trim())
        .filter(Boolean)
    )
  ).slice(0, 10);

  if (uniqueInputs.length === 0) {
    res.status(400).json({ error: 'No valid server inputs were provided.' });
    return;
  }

  const settled = await Promise.all(
    uniqueInputs.map(async (input) => {
      const r = await resolveInput(input, false);
      if (r.status === 200 && r.payload) {
        return { input, ok: true, server: r.payload };
      }
      return { input, ok: false, error: r.error || 'Lookup failed' };
    })
  );

  res.json({ results: settled });
});

app.get('/api/icon/:code/:version', async (req: Request, res: Response) => {
  const clientKey = getClientKey(req);
  if (!checkRateLimit(`icon:${clientKey}`, 120, 60_000)) {
    res.status(429).end();
    return;
  }

  const code = String(req.params.code || '');
  const version = String(req.params.version || '');
  if (!CFX_CODE_REGEX.test(code) || !ICON_VERSION_REGEX.test(version)) {
    res.status(400).end();
    return;
  }

  const candidates = [
    `https://frontend.cfx-services.net/api/servers/icon/${encodeURIComponent(code)}/${encodeURIComponent(version)}.png`,
    `https://servers-frontend.fivem.net/api/servers/icon/${encodeURIComponent(code)}/${encodeURIComponent(version)}.png`,
  ];

  for (const url of candidates) {
    try {
      const upstream = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(4500),
      });
      if (!upstream.ok) continue;
      const contentType = upstream.headers.get('content-type') || '';
      if (!contentType.startsWith('image/')) continue;

      const reader = upstream.body?.getReader();
      if (!reader) continue;
      const chunks: Uint8Array[] = [];
      let total = 0;
      let tooLarge = false;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          total += value.byteLength;
          if (total > MAX_ICON_BYTES) {
            tooLarge = true;
            await reader.cancel();
            break;
          }
          chunks.push(value);
        }
      }
      if (tooLarge || total === 0) continue;

      const buf = Buffer.concat(chunks.map((c) => Buffer.from(c)));
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.send(buf);
      return;
    } catch {
      continue;
    }
  }

  res.status(404).end();
});

async function startServer() {
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const candidateDist = [
      path.resolve(__dirname, 'dist'),
      path.resolve(__dirname, '..', 'dist'),
      path.resolve(process.cwd(), 'dist'),
    ];
    const distDir = candidateDist.find((dir) => fs.existsSync(path.join(dir, 'index.html'))) || candidateDist[0];
    app.use(express.static(distDir));
    app.get('*', (req: Request, res: Response, next: NextFunction) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`cfx-resolver listening on http://localhost:${PORT}`);
    // Pre-warm the global live Cfx.re master server index quietly on boot
    void getMasterSnapshot()
      .then((snap) => console.log(`Indexed ${snap.totalServers.toLocaleString()} live servers (${snap.totalPlayers.toLocaleString()} players)`))
      .catch(() => console.warn('Initial master list warm-up deferred until first request'));
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
