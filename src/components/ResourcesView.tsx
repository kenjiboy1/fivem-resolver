import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Loader2,
  Search,
} from 'lucide-react';
import type {
  GlobalOverview,
  MasterServerSummary,
  ResourceCategory,
  ResolvedServer,
  ServerListResponse,
} from '../types/cfx.ts';
import { categorizeResource } from '../lib/cfxUtils.ts';
import { apiUrl } from '../lib/api.ts';
import { ServerIcon } from './ServerIcon.tsx';
import { CountryFlag } from './CountryFlag.tsx';

interface ResourcesViewProps {
  mode: 'by-server' | 'all-scripts';
  servers: ResolvedServer[];
  overview: GlobalOverview | null;
  onSelectServer: (server: ResolvedServer) => void;
  onResolveServer: (code: string) => Promise<ResolvedServer | null>;
}

const CATEGORIES: ('All' | ResourceCategory)[] = [
  'All',
  'Framework',
  'Anti-Cheat',
  'Inventory & Economy',
  'Jobs & Activities',
  'Voice & Comms',
  'UI & HUD',
  'Vehicles & Maps',
  'Core & Utility',
];

export function ResourcesView({
  mode,
  servers,
  overview,
  onSelectServer,
  onResolveServer,
}: ResourcesViewProps) {
  // By-server state
  const [serverQuery, setServerQuery] = useState('');
  const [liveDirectory, setLiveDirectory] = useState<MasterServerSummary[]>([]);
  const [dirLoading, setDirLoading] = useState(false);
  const [selectedCode, setSelectedCode] = useState<string | null>(() => servers[0]?.code ?? null);
  const [resolvingCode, setResolvingCode] = useState<string | null>(null);
  const [resolveError, setResolveError] = useState<string | null>(null);
  const [mobileShowDetail, setMobileShowDetail] = useState(false);

  // Per-server resource filter state
  const [srvResQuery, setSrvResQuery] = useState('');
  const [srvCategory, setSrvCategory] = useState<'All' | ResourceCategory>('All');
  const [copiedName, setCopiedName] = useState<string | null>(null);
  const [copiedAll, setCopiedAll] = useState(false);

  // All-scripts index state
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'All' | ResourceCategory>('All');
  const [expanded, setExpanded] = useState<string | null>(null);

  const serverByCode = useMemo(() => {
    const map = new Map<string, ResolvedServer>();
    for (const s of servers) map.set(s.code.toLowerCase(), s);
    return map;
  }, [servers]);

  // Keep a default selected server on desktop once servers exist
  useEffect(() => {
    if (!selectedCode && servers.length > 0) {
      setSelectedCode(servers[0].code);
    }
  }, [selectedCode, servers]);

  // Live directory search across all Cfx.re servers so any server can be picked
  useEffect(() => {
    if (mode !== 'by-server') return;
    const q = serverQuery.trim();
    const controller = new AbortController();

    const timer = window.setTimeout(async () => {
      setDirLoading(true);
      try {
        const params = new URLSearchParams({
          limit: '40',
          sort: q ? 'players' : 'cfx',
        });
        if (q) params.set('q', q);
        const res = await fetch(apiUrl(`/api/servers?${params.toString()}`), {
          signal: controller.signal,
        });
        if (!res.ok) return;
        const data = (await res.json()) as ServerListResponse;
        setLiveDirectory(data.items || []);
      } catch {
        // Ignore aborted fetch
      } finally {
        setDirLoading(false);
      }
    }, q ? 180 : 0);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [mode, serverQuery]);

  const filteredLocalServers = useMemo(() => {
    const q = serverQuery.trim().toLowerCase();
    if (!q) return servers;
    return servers.filter((s) =>
      `${s.hostnameClean} ${s.code} ${s.network?.endpoint || ''} ${s.network?.country || ''}`
        .toLowerCase()
        .includes(q)
    );
  }, [servers, serverQuery]);

  const visibleLiveServers = useMemo(() => {
    const source = liveDirectory.length > 0 ? liveDirectory : overview?.topServers || [];
    return source.filter((item) => !serverByCode.has(item.code.toLowerCase()));
  }, [liveDirectory, overview, serverByCode]);

  const activeServer = useMemo(() => {
    if (!selectedCode) return null;
    return serverByCode.get(selectedCode.toLowerCase()) || null;
  }, [selectedCode, serverByCode]);

  const activeServerResources = useMemo(() => {
    if (!activeServer) return [];
    const seen = new Set<string>();
    const list: { name: string; category: ResourceCategory }[] = [];
    for (const r of activeServer.resources) {
      if (seen.has(r)) continue;
      seen.add(r);
      list.push({ name: r, category: categorizeResource(r) });
    }
    return list.sort((a, b) => a.name.localeCompare(b.name));
  }, [activeServer]);

  const categoryCounts = useMemo(() => {
    const counts = new Map<ResourceCategory, number>();
    for (const item of activeServerResources) {
      counts.set(item.category, (counts.get(item.category) || 0) + 1);
    }
    return counts;
  }, [activeServerResources]);

  const filteredServerResources = useMemo(() => {
    const q = srvResQuery.trim().toLowerCase();
    return activeServerResources.filter((r) => {
      if (srvCategory !== 'All' && r.category !== srvCategory) return false;
      if (q && !r.name.toLowerCase().includes(q) && !r.category.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [activeServerResources, srvCategory, srvResQuery]);

  const handlePickServer = async (code: string) => {
    setResolveError(null);
    setSelectedCode(code);
    setSrvResQuery('');
    setSrvCategory('All');
    setMobileShowDetail(true);

    if (serverByCode.has(code.toLowerCase())) {
      return;
    }

    setResolvingCode(code);
    try {
      const resolved = await onResolveServer(code);
      if (!resolved) {
        setResolveError(`Could not fetch resources for server "${code}".`);
      }
    } catch {
      setResolveError(`Could not fetch resources for server "${code}".`);
    } finally {
      setResolvingCode((curr) => (curr === code ? null : curr));
    }
  };

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
  };

  const handleCopyOne = async (name: string) => {
    await copyText(name);
    setCopiedName(name);
    window.setTimeout(() => {
      setCopiedName((curr) => (curr === name ? null : curr));
    }, 1400);
  };

  const handleCopyAll = async () => {
    if (filteredServerResources.length === 0) return;
    await copyText(filteredServerResources.map((r) => r.name).join('\n'));
    setCopiedAll(true);
    window.setTimeout(() => setCopiedAll(false), 1600);
  };

  // Cross-server index (All scripts mode)
  const index = useMemo(() => {
    const map = new Map<
      string,
      { name: string; category: ResourceCategory; servers: ResolvedServer[] }
    >();
    for (const server of servers) {
      const seenInServer = new Set<string>();
      for (const resName of server.resources) {
        if (seenInServer.has(resName)) continue;
        seenInServer.add(resName);
        const existing = map.get(resName);
        if (existing) {
          existing.servers.push(server);
        } else {
          map.set(resName, {
            name: resName,
            category: categorizeResource(resName),
            servers: [server],
          });
        }
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => b.servers.length - a.servers.length || a.name.localeCompare(b.name)
    );
  }, [servers]);

  const filteredIndex = useMemo(() => {
    const q = query.trim().toLowerCase();
    return index.filter((entry) => {
      if (category !== 'All' && entry.category !== category) return false;
      if (q && !entry.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [index, category, query]);

  const displayedIndex = filteredIndex.slice(0, 150);

  if (mode === 'by-server') {
    return (
      <div key="by-server" className="modal-pane-in flex-1 min-h-0 flex flex-col md:flex-row">
        {/* Left Server Directory Pane */}
        <aside
          className={`${
            mobileShowDetail ? 'hidden md:flex' : 'flex'
          } flex-col w-full md:w-[320px] lg:w-[350px] shrink-0 min-h-0 border-b md:border-b-0 md:border-r border-white/[0.08] bg-[#0A0E13]`}
        >
          <div className="p-3 border-b border-white/[0.06] shrink-0">
            <div className="relative">
              <Search
                className="w-3.5 h-3.5 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                value={serverQuery}
                onChange={(e) => setServerQuery(e.target.value)}
                placeholder="Search any live server or code..."
                aria-label="Search servers"
                className="w-full h-9 pl-8 pr-8 rounded-lg bg-[#11171E] border border-white/[0.08] text-xs text-[#F3F4F6] placeholder-[#6B7280] focus:outline-none focus:border-[#10B981]/70"
              />
              {dirLoading && (
                <Loader2
                  className="w-3.5 h-3.5 text-[#10B981] animate-spin absolute right-2.5 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
              )}
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-white/[0.04]">
            {filteredLocalServers.length > 0 && (
              <div className="py-2">
                <p className="px-3.5 pb-1.5 text-[11px] font-medium text-[#6B7280]">
                  Inspected ({filteredLocalServers.length})
                </p>
                <div className="space-y-0.5 px-2">
                  {filteredLocalServers.map((srv) => {
                    const isSelected = selectedCode?.toLowerCase() === srv.code.toLowerCase();
                    return (
                      <button
                        key={srv.code}
                        type="button"
                        onClick={() => void handlePickServer(srv.code)}
                        className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl text-left transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-[#10B981]/14 text-white border border-[#10B981]/35'
                            : 'hover:bg-white/[0.045] text-[#D1D5DB] border border-transparent'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <ServerIcon src={srv.iconUrl} name={srv.hostnameClean} size="sm" />
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-[#F3F4F6] truncate">
                              {srv.hostnameClean}
                            </p>
                            <p className="text-[11px] text-[#6B7280] font-mono flex items-center gap-1.5 truncate">
                              {srv.network?.countryCode && (
                                <CountryFlag iso2={srv.network.countryCode} size="xs" />
                              )}
                              <span>{srv.code}</span>
                              <span>·</span>
                              <span className="tabular-nums">{srv.clients.toLocaleString()}</span>
                            </p>
                          </div>
                        </div>
                        <span className="text-[11px] font-mono text-[#34D399] tabular-nums shrink-0">
                          {srv.resources.length}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="py-2">
              <p className="px-3.5 pb-1.5 text-[11px] font-medium text-[#6B7280]">
                {serverQuery.trim() ? 'Live directory matches' : 'Live Cfx.re servers'}
              </p>
              {visibleLiveServers.length === 0 && !dirLoading ? (
                <p className="px-3.5 py-4 text-xs text-[#6B7280]">
                  No additional servers matched.
                </p>
              ) : (
                <div className="space-y-0.5 px-2">
                  {visibleLiveServers.map((srv) => {
                    const isSelected = selectedCode?.toLowerCase() === srv.code.toLowerCase();
                    const isLoading = resolvingCode?.toLowerCase() === srv.code.toLowerCase();
                    return (
                      <button
                        key={srv.code}
                        type="button"
                        onClick={() => void handlePickServer(srv.code)}
                        className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl text-left transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-[#10B981]/14 text-white border border-[#10B981]/35'
                            : 'hover:bg-white/[0.045] text-[#D1D5DB] border border-transparent'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <ServerIcon src={srv.iconUrl} name={srv.hostname} size="sm" />
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-[#F3F4F6] truncate">
                              {srv.hostname}
                            </p>
                            <p className="text-[11px] text-[#6B7280] font-mono flex items-center gap-1.5 truncate">
                              {srv.countryCode && <CountryFlag iso2={srv.countryCode} size="xs" />}
                              <span>{srv.game}</span>
                              <span>·</span>
                              <span>{srv.code}</span>
                            </p>
                          </div>
                        </div>
                        {isLoading ? (
                          <Loader2
                            className="w-3.5 h-3.5 text-[#10B981] animate-spin shrink-0"
                            aria-hidden="true"
                          />
                        ) : (
                          <span className="text-[11px] font-mono text-[#7D8794] tabular-nums shrink-0">
                            {srv.clients.toLocaleString()}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </aside>

        {/* Right Selected Server Resources Pane */}
        <section
          className={`${
            mobileShowDetail ? 'flex' : 'hidden md:flex'
          } flex-1 min-w-0 min-h-0 flex-col bg-[#0C1016]`}
        >
          {mobileShowDetail && (
            <div className="md:hidden px-4 py-2.5 border-b border-white/[0.07] shrink-0">
              <button
                type="button"
                onClick={() => setMobileShowDetail(false)}
                className="inline-flex items-center gap-1.5 text-xs text-[#9CA3AF] hover:text-white cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                <span>All servers</span>
              </button>
            </div>
          )}

          {resolvingCode && (!activeServer || activeServer.code.toLowerCase() !== resolvingCode.toLowerCase()) ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center gap-3">
              <Loader2 className="w-6 h-6 text-[#10B981] animate-spin" aria-hidden="true" />
              <p className="text-sm font-medium text-[#E5E7EB]">
                Loading resources for <span className="font-mono">{resolvingCode}</span>...
              </p>
            </div>
          ) : resolveError && !activeServer ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center gap-2">
              <p className="text-sm font-medium text-rose-300">{resolveError}</p>
              <p className="text-xs text-[#6B7280]">Try selecting another live server from the list.</p>
            </div>
          ) : !activeServer ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center gap-2">
              <h3 className="text-sm font-semibold text-[#F3F4F6]">Pick any server</h3>
              <p className="text-xs text-[#7D8794] max-w-xs">
                Click a server on the left to inspect all of its running scripts and resources.
              </p>
            </div>
          ) : (
            <div key={activeServer.code} className="modal-pane-in flex-1 min-h-0 flex flex-col">
              {/* Selected Server Header */}
              <div className="shrink-0 p-4 sm:p-5 border-b border-white/[0.07] space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <ServerIcon src={activeServer.iconUrl} name={activeServer.hostnameClean} size="md" />
                    <div className="min-w-0">
                      <h3 className="text-sm sm:text-base font-semibold text-[#F3F4F6] truncate">
                        {activeServer.hostnameClean}
                      </h3>
                      <p className="mt-0.5 text-xs font-mono text-[#7D8794] flex items-center gap-1.5 flex-wrap">
                        {activeServer.network?.countryCode && (
                          <CountryFlag iso2={activeServer.network.countryCode} size="xs" />
                        )}
                        <span>{activeServer.game}</span>
                        <span>·</span>
                        <span>{activeServer.code}</span>
                        <span>·</span>
                        <span className="tabular-nums text-[#34D399]">
                          {activeServerResources.length.toLocaleString()} resources
                        </span>
                        <span>·</span>
                        <span className="tabular-nums">
                          {activeServer.clients.toLocaleString()} online
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleCopyAll()}
                      disabled={filteredServerResources.length === 0}
                      className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.09] text-xs font-medium text-[#D1D5DB] hover:text-white disabled:opacity-45 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {copiedAll ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-[#34D399]" aria-hidden="true" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Copy list</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectServer(activeServer)}
                      className="inline-flex items-center gap-1 h-8 px-3 rounded-lg bg-[#10B981] hover:bg-[#059669] text-xs font-semibold text-[#05140E] transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <span>Open dossier</span>
                      <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {/* Inline script search */}
                <div className="relative">
                  <Search
                    className="w-3.5 h-3.5 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={srvResQuery}
                    onChange={(e) => setSrvResQuery(e.target.value)}
                    placeholder={`Filter ${activeServerResources.length.toLocaleString()} scripts in this server...`}
                    aria-label="Filter scripts in selected server"
                    className="w-full h-9 pl-8 pr-3 rounded-lg bg-[#11171E] border border-white/[0.08] text-xs font-mono text-[#F3F4F6] placeholder-[#6B7280] focus:outline-none focus:border-[#10B981]/70"
                  />
                </div>

                {/* Clean wrapping category filters (no ugly horizontal scrollbar) */}
                {activeServerResources.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {CATEGORIES.map((cat) => {
                      const count =
                        cat === 'All'
                          ? activeServerResources.length
                          : categoryCounts.get(cat) || 0;
                      if (cat !== 'All' && count === 0) return null;
                      const active = srvCategory === cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setSrvCategory(cat)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                            active
                              ? 'bg-[#10B981]/18 text-[#6EE7B7] border border-[#10B981]/40'
                              : 'bg-white/[0.03] hover:bg-white/[0.07] text-[#9CA3AF] hover:text-[#F3F4F6] border border-white/[0.06]'
                          }`}
                        >
                          <span>{cat}</span>
                          <span className="font-mono text-[10px] opacity-75 tabular-nums">
                            {count}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Resource List */}
              <div className="flex-1 min-h-0 overflow-y-auto">
                {activeServerResources.length === 0 ? (
                  <div className="py-16 px-6 text-center text-xs text-[#7D8794]">
                    This server does not expose a public resource list.
                  </div>
                ) : filteredServerResources.length === 0 ? (
                  <div className="py-16 px-6 text-center text-xs text-[#7D8794]">
                    No scripts match your filter.
                  </div>
                ) : (
                  <div key={srvCategory} className="modal-pane-in divide-y divide-white/[0.05]">
                    {filteredServerResources.map((res) => (
                      <div
                        key={res.name}
                        className="px-4 sm:px-5 py-2.5 flex items-center justify-between gap-3 hover:bg-white/[0.025] transition-colors group"
                      >
                        <span className="font-mono text-xs text-[#F1F5F9] truncate">
                          {res.name}
                        </span>
                        <div className="flex items-center gap-3 shrink-0">
                          <span className="text-[11px] text-[#7D8794] hidden sm:inline">
                            {res.category}
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleCopyOne(res.name)}
                            aria-label={`Copy ${res.name}`}
                            title="Copy script name"
                            className="inline-flex items-center justify-center w-6 h-6 rounded-md text-[#6B7280] hover:text-[#34D399] hover:bg-white/[0.06] transition-colors cursor-pointer"
                          >
                            {copiedName === res.name ? (
                              <Check className="w-3.5 h-3.5 text-[#34D399]" aria-hidden="true" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                            )}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      </div>
    );
  }

  // All scripts cross-server mode
  return (
    <div key="all-scripts" className="modal-pane-in flex-1 min-h-0 flex flex-col p-5 overflow-y-auto space-y-4">
      {index.length === 0 ? (
        <div className="py-20 px-6 text-center rounded-xl border border-white/[0.07] bg-[#0F141A]">
          <h3 className="text-base font-semibold text-[#F1F5F9]">No resources indexed yet</h3>
          <p className="text-sm text-[#94A3B8] mt-1.5 max-w-md mx-auto">
            Switch to <span className="text-[#6EE7B7]">By server</span> and click any live server to load its scripts right away.
          </p>
        </div>
      ) : (
        <>
          <div className="space-y-3">
            <div className="relative max-w-md">
              <Search
                className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search scripts (e.g. ox_inventory, pma-voice, qb-core)..."
                className="w-full h-9 pl-9 pr-3 bg-[#11171E] border border-white/[0.08] rounded-lg text-xs font-mono text-[#F3F4F6] placeholder-[#6B7280] focus:outline-none focus:border-[#10B981]/70"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {CATEGORIES.map((cat) => {
                const active = category === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-[#10B981]/18 text-[#6EE7B7] border border-[#10B981]/40'
                        : 'bg-white/[0.03] hover:bg-white/[0.07] text-[#9CA3AF] hover:text-[#F3F4F6] border border-white/[0.06]'
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="border border-white/[0.08] rounded-xl overflow-hidden bg-[#0E1319]">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-white/[0.08] text-xs font-medium text-[#6B7280]">
                  <th className="px-4 py-3 font-medium">Resource Name</th>
                  <th className="px-4 py-3 font-medium w-48 hidden sm:table-cell">Category</th>
                  <th className="px-4 py-3 font-medium text-right w-28">Servers</th>
                </tr>
              </thead>
              <tbody key={category} className="modal-pane-in divide-y divide-white/[0.05]">
                {displayedIndex.map((entry) => {
                  const isOpen = expanded === entry.name;
                  return (
                    <tr key={entry.name} className="align-top">
                      <td className="px-4 py-2.5" colSpan={3}>
                        <button
                          type="button"
                          onClick={() => setExpanded(isOpen ? null : entry.name)}
                          className="w-full flex items-center justify-between gap-4 text-left cursor-pointer group"
                        >
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            {isOpen ? (
                              <ChevronDown
                                className="w-3.5 h-3.5 text-[#10B981] shrink-0"
                                aria-hidden="true"
                              />
                            ) : (
                              <ChevronRight
                                className="w-3.5 h-3.5 text-[#64748B] group-hover:text-[#F1F5F9] shrink-0"
                                aria-hidden="true"
                              />
                            )}
                            <span className="font-mono text-xs text-[#F1F5F9] truncate">
                              {entry.name}
                            </span>
                          </div>
                          <span className="text-xs text-[#8E98A6] w-48 hidden sm:inline shrink-0">
                            {entry.category}
                          </span>
                          <span className="text-xs font-mono text-[#F1F5F9] text-right w-24 shrink-0 tabular-nums">
                            {entry.servers.length} / {servers.length}
                          </span>
                        </button>
                        {isOpen && (
                          <div className="modal-pane-in mt-3 ml-6 pt-3 border-t border-white/[0.06] flex flex-wrap gap-2 text-xs">
                            {entry.servers.map((srv) => (
                              <button
                                key={srv.code}
                                type="button"
                                onClick={() => onSelectServer(srv)}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/[0.04] hover:bg-[#10B981]/15 border border-white/[0.07] hover:border-[#10B981]/40 text-[#D1D5DB] hover:text-[#6EE7B7] transition-colors cursor-pointer"
                              >
                                <ServerIcon src={srv.iconUrl} name={srv.hostnameClean} size="sm" />
                                <span className="max-w-[180px] truncate">{srv.hostnameClean}</span>
                                <span className="font-mono text-[10px] text-[#6B7280]">
                                  {srv.code}
                                </span>
                              </button>
                            ))}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {filteredIndex.length === 0 && (
                  <tr>
                    <td colSpan={3} className="px-4 py-10 text-center text-xs text-[#94A3B8]">
                      No indexed resources match your current filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {filteredIndex.length > 150 && (
            <p className="text-xs text-[#64748B] text-center tabular-nums">
              Showing top 150 of {filteredIndex.length.toLocaleString()} matching resources. Refine
              your search to narrow results.
            </p>
          )}
        </>
      )}
    </div>
  );
}
