export interface ServerPlayer {
  id: number;
  name: string;
  ping: number;
  identifiersCount: number;
  identifierTypes: string[];
}

export interface NetworkIntel {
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

export interface ResolvedServer {
  source: 'cfx' | 'direct';
  code: string;
  joinUrl: string | null;
  f8Connect: string;
  hostnameRaw: string;
  hostnameClean: string;
  projectName: string | null;
  projectDesc: string | null;
  game: 'FiveM' | 'RedM';
  gameType: string | null;
  mapName: string | null;
  clients: number;
  maxClients: number;
  upvotePower: number | null;
  burstPower: number | null;
  serverVersion: string | null;
  enhancedHostSupport: boolean;
  requestSteamTicket: string | null;
  locale: string | null;
  gameBuild: string | null;
  oneSync: boolean;
  scriptHookAllowed: boolean;
  isPrivate: boolean;
  lastSeen: string;
  ownerName: string | null;
  ownerId: number | null;
  ownerProfile: string | null;
  ownerAvatar: string | null;
  iconUrl: string | null;
  bannerDetail: string | null;
  bannerConnecting: string | null;
  supportStatus: string | null;
  endpoints: string[];
  network: NetworkIntel | null;
  tags: string[];
  resources: string[];
  players: ServerPlayer[];
  vars: Record<string, string>;
  resolvedAt: string;
  raw: Record<string, unknown>;
}

export interface MasterServerSummary {
  code: string;
  hostname: string;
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
  iconUrl: string | null;
  framework: string;
  previousClients?: number | null;
  deltaPlayers?: number | null;
  deltaPct?: number | null;
  history?: number[];
  snapshotSince?: string | null;
}

export interface GlobalCountryStat {
  iso2: string;
  name: string;
  players: number;
  servers: number;
  topServer: MasterServerSummary | null;
}

export interface GlobalOverview {
  totalPlayers: number;
  totalServers: number;
  fivemCount: number;
  redmCount: number;
  countriesCount: number;
  topServers: MasterServerSummary[];
  busiestServer: MasterServerSummary | null;
  topCountries: GlobalCountryStat[];
  allCountries: { iso2: string; name: string; players: number; servers: number }[];
  frameworkStats: { name: string; count: number }[];
  tagStats: { name: string; count: number }[];
  updatedAt: string;
}

export interface ServerListResponse {
  total: number;
  page: number;
  totalPages: number;
  limit: number;
  updatedAt: string;
  items: MasterServerSummary[];
}

export type AppView = 'resolver' | 'browser' | 'resources' | 'compare';
export type DossierTab = 'overview' | 'players' | 'resources' | 'variables' | 'json';

export type ResourceCategory =
  | 'Framework'
  | 'Anti-Cheat'
  | 'Inventory & Economy'
  | 'UI & HUD'
  | 'Voice & Comms'
  | 'Vehicles & Maps'
  | 'Jobs & Activities'
  | 'Core & Utility';

export interface BatchResultItem {
  input: string;
  ok: boolean;
  server?: ResolvedServer;
  error?: string;
}
