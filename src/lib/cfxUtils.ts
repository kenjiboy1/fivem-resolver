import type { ResourceCategory, ResolvedServer } from '../types/cfx.ts';

const FIVE_M_COLORS: Record<string, string> = {
  '0': '#F8FAFC',
  '1': '#F87171',
  '2': '#4ADE80',
  '3': '#FACC15',
  '4': '#60A5FA',
  '5': '#38BDF8',
  '6': '#C084FC',
  '7': '#F1F5F9',
  '8': '#FB7185',
  '9': '#94A3B8',
};

export interface ColorSegment {
  text: string;
  color?: string;
}

export function parseFiveMColorSegments(raw: string): ColorSegment[] {
  const segments: ColorSegment[] = [];
  const regex = /\^([0-9])/g;
  let lastIndex = 0;
  let activeColor: string | undefined;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(raw)) !== null) {
    if (match.index > lastIndex) {
      const chunk = raw.slice(lastIndex, match.index).replace(/\^[a-zA-Z=*_~]/g, '');
      if (chunk) segments.push({ text: chunk, color: activeColor });
    }
    activeColor = FIVE_M_COLORS[match[1]];
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < raw.length) {
    const chunk = raw.slice(lastIndex).replace(/\^[a-zA-Z=*_~]/g, '');
    if (chunk) segments.push({ text: chunk, color: activeColor });
  }

  return segments.length ? segments : [{ text: raw.replace(/\^[0-9a-zA-Z=*_~]/g, '') }];
}

export type InputKind = 'CFX Join Link' | 'Server Code' | 'F8 Command' | 'Direct Endpoint' | 'Unknown';

export function detectInputKind(raw: string): InputKind {
  const text = raw.trim();
  if (!text) return 'Unknown';
  if (/^\/?connect\s+/i.test(text)) return 'F8 Command';
  if (/(?:cfx\.re\/join\/|servers\.fivem\.net\/servers\/detail\/)/i.test(text)) return 'CFX Join Link';
  if (/^[a-z0-9]{4,12}$/i.test(text)) return 'Server Code';
  if (/^(?:https?:\/\/)?(?:\[[a-f0-9:]+\]|[a-z0-9.-]+)(?::\d{1,5})?$/i.test(text)) return 'Direct Endpoint';
  return 'Unknown';
}

export function detectFramework(server: ResolvedServer): string {
  const hay = [
    ...server.resources,
    ...server.tags,
    server.vars.framework || '',
    server.hostnameClean,
    server.projectDesc || '',
  ]
    .join(' ')
    .toLowerCase();

  if (server.game === 'RedM') {
    if (/\bvorp\b|vorp_core/.test(hay)) return 'VORP';
    if (/\brsg\b|rsg-core/.test(hay)) return 'RSG Core';
    if (/\bredem\b|redem_roleplay/.test(hay)) return 'RedEM';
    return 'Standalone';
  }
  if (/qbx_core|qbox/.test(hay)) return 'Qbox';
  if (/qb-core|qbcore/.test(hay)) return 'QBCore';
  if (/es_extended|\besx\b/.test(hay)) return 'ESX';
  if (/\bvrp\b|vrpex|creative/.test(hay)) return 'vRP';
  if (/nd_core|ndcore/.test(hay)) return 'ND Core';
  if (/ox_core/.test(hay)) return 'ox_core';
  return 'Standalone';
}

const ANTICHEAT_SIGNATURES: { name: string; pattern: RegExp }[] = [
  { name: 'WaveShield', pattern: /waveshield/i },
  { name: 'FiveGuard', pattern: /fiveguard|fg-anticheat/i },
  { name: 'ElectronAC', pattern: /electronac|electron-ac/i },
  { name: 'ReaperV4', pattern: /reaperv4|reaper-ac|reaperac/i },
  { name: 'PhoenixAC', pattern: /phoenixac|phoenix-ac/i },
  { name: 'BadgerAC', pattern: /badger_?ac/i },
  { name: 'FiniAC', pattern: /finiac|fini_ac/i },
  { name: 'IcarusAC', pattern: /icarusac|icarus/i },
  { name: 'ChocoHax', pattern: /chocohax/i },
  { name: 'FireAC', pattern: /fireac/i },
  { name: 'FeloxAC', pattern: /felox/i },
];

export function detectAntiCheats(resources: string[]): string[] {
  const found: string[] = [];
  for (const sig of ANTICHEAT_SIGNATURES) {
    if (resources.some((r) => sig.pattern.test(r))) {
      found.push(sig.name);
    }
  }
  return found;
}

export function categorizeResource(name: string): ResourceCategory {
  const lower = name.toLowerCase();
  if (/^(qb-core|qbx_core|es_extended|vrp|nd_core|ox_core|vorp_core|rsg-core|redem_roleplay|oxmysql|mysql-async|ghmattimysql)$|framework|core/.test(lower)) {
    return 'Framework';
  }
  if (/anticheat|anti-cheat|waveshield|fiveguard|electronac|reaper|phoenix|finiac|chocohax|badger_?ac|fireac|warden|guardian|txadmin/.test(lower)) {
    return 'Anti-Cheat';
  }
  if (/voice|pma-voice|saltychat|mumble|tokovoip|radio|phone|lb-phone|gksphone|qs-smartphone|gcphone|npwd|discord/.test(lower)) {
    return 'Voice & Comms';
  }
  if (/inventory|ox_inventory|qb-inventory|qs-inventory|banking|bank|shop|store|billing|economy|casino|atm|garages?|society|market/.test(lower)) {
    return 'Inventory & Economy';
  }
  if (/hud|loading|loadscreen|menu|notify|progressbar|target|ox_target|qb-target|chat|scoreboard|pausemenu|radial|ui|nui|appearance|clothing|skin|illenium/.test(lower)) {
    return 'UI & HUD';
  }
  if (/car|veh|vehicle|mlo|map|ymap|prop|interi|gabz|nopixel|handling|wheel|siren|livery|pd_|ems_|pack|stream|building|pillbox|mrpd|vinewood|cayo/.test(lower)) {
    return 'Vehicles & Maps';
  }
  if (/job|police|ambulance|ems|mechanic|taxi|miner|fisher|truck|delivery|heist|robbery|drug|weed|meth|coke|craft|hunt|farm|gang|dispatch|mdt|jail|prison|court|realtor|doj/.test(lower)) {
    return 'Jobs & Activities';
  }
  return 'Core & Utility';
}

export function getPingQuality(ping: number): { label: string; textClass: string } {
  if (ping <= 0) return { label: 'N/A', textClass: 'text-[#64748B]' };
  if (ping < 75) return { label: 'Good', textClass: 'text-emerald-400' };
  if (ping < 140) return { label: 'Moderate', textClass: 'text-amber-400' };
  return { label: 'High', textClass: 'text-rose-400' };
}

export function formatRelativeTime(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 15) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays}d ago`;
}

export function downloadJson(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.replace(/[^a-z0-9._-]/gi, '_');
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function downloadCsv(filename: string, headers: string[], rows: (string | number)[][]): void {
  const escapeCell = (val: string | number) => {
    const str = String(val);
    // Guard against spreadsheet formula injection
    const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const lines = [
    headers.map(escapeCell).join(','),
    ...rows.map((row) => row.map(escapeCell).join(',')),
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.replace(/[^a-z0-9._-]/gi, '_');
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function serverInitials(name: string): string {
  const words = name.replace(/[^a-zA-Z0-9\s]/g, '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'FX';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

const HISTORY_KEY = 'cfx_resolver_history_v1';
const BOOKMARKS_KEY = 'cfx_resolver_bookmarks_v1';

export function loadStoredServers(): ResolvedServer[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ResolvedServer[]).slice(0, 50) : [];
  } catch {
    return [];
  }
}

export function saveStoredServers(servers: ResolvedServer[]): void {
  try {
    // Strip heavy raw payload when persisting locally to keep storage lean
    const slim = servers.slice(0, 50).map((s) => ({
      ...s,
      raw: {},
    }));
    localStorage.setItem(HISTORY_KEY, JSON.stringify(slim));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadBookmarks(): string[] {
  try {
    const raw = localStorage.getItem(BOOKMARKS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

export function saveBookmarks(codes: string[]): void {
  try {
    localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(Array.from(new Set(codes))));
  } catch {
    // Ignore storage quota errors gracefully
  }
}
