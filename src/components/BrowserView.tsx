import { useMemo, useState } from 'react';
import { Bookmark, RefreshCw, Search, Trash2, UploadCloud } from 'lucide-react';
import type { ResolvedServer } from '../types/cfx.ts';
import { detectFramework, formatRelativeTime } from '../lib/cfxUtils.ts';
import { ServerIcon } from './ServerIcon.tsx';

interface BrowserViewProps {
  servers: ResolvedServer[];
  bookmarks: string[];
  onToggleBookmark: (code: string) => void;
  onSelectServer: (server: ResolvedServer) => void;
  onOpenBatch: () => void;
  onRefreshAll: () => void;
  refreshingAll: boolean;
  onClearHistory: () => void;
  onRemoveServer: (code: string) => void;
}

export function BrowserView({
  servers,
  bookmarks,
  onToggleBookmark,
  onSelectServer,
  onOpenBatch,
  onRefreshAll,
  refreshingAll,
  onClearHistory,
  onRemoveServer,
}: BrowserViewProps) {
  const [query, setQuery] = useState('');
  const [gameFilter, setGameFilter] = useState<'All' | 'FiveM' | 'RedM'>('All');
  const [frameworkFilter, setFrameworkFilter] = useState<string>('All');
  const [onlySaved, setOnlySaved] = useState(false);
  const [sortBy, setSortBy] = useState<'players' | 'upvotes' | 'resources' | 'recent'>('recent');

  const bookmarkSet = useMemo(() => new Set(bookmarks), [bookmarks]);

  const enriched = useMemo(
    () =>
      servers.map((server) => ({
        server,
        framework: detectFramework(server),
      })),
    [servers]
  );

  const availableFrameworks = useMemo(() => {
    const set = new Set<string>();
    for (const item of enriched) set.add(item.framework);
    return ['All', ...Array.from(set).sort((a, b) => a.localeCompare(b))];
  }, [enriched]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = enriched.filter(({ server, framework }) => {
      if (onlySaved && !bookmarkSet.has(server.code)) return false;
      if (gameFilter !== 'All' && server.game !== gameFilter) return false;
      if (frameworkFilter !== 'All' && framework !== frameworkFilter) return false;
      if (q) {
        const hay = `${server.hostnameClean} ${server.code} ${server.endpoints.join(' ')} ${server.network?.country || ''} ${server.network?.isp || ''} ${framework} ${server.tags.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return list.sort((a, b) => {
      if (sortBy === 'players') return b.server.clients - a.server.clients;
      if (sortBy === 'upvotes') return (b.server.upvotePower || 0) - (a.server.upvotePower || 0);
      if (sortBy === 'resources') return b.server.resources.length - a.server.resources.length;
      return new Date(b.server.resolvedAt).getTime() - new Date(a.server.resolvedAt).getTime();
    });
  }, [enriched, onlySaved, bookmarkSet, gameFilter, frameworkFilter, query, sortBy]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-semibold text-[#F1F5F9] tracking-tight">
            Server Browser
          </h1>
          <p className="text-sm text-[#94A3B8] mt-1">
            All FiveM and RedM servers resolved in your workspace. Click any row to inspect full details.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {servers.length > 0 && (
            <>
              <button
                type="button"
                onClick={onRefreshAll}
                disabled={refreshingAll}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#12161D] hover:bg-[#171C26] border border-[#2B3445] rounded-md text-[#F1F5F9] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshingAll ? 'animate-spin' : ''}`} aria-hidden="true" />
                <span>{refreshingAll ? 'Refreshing...' : 'Refresh All'}</span>
              </button>
              <button
                type="button"
                onClick={onClearHistory}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#12161D] hover:bg-[#171C26] border border-[#1E2532] rounded-md text-[#94A3B8] hover:text-rose-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Clear Unsaved</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={onOpenBatch}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#F97316] hover:bg-[#EA580C] text-[#0B0D11] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <UploadCloud className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Add Servers</span>
          </button>
        </div>
      </div>

      {servers.length === 0 ? (
        <div className="py-20 px-6 text-center rounded-xl border border-[#1E2532] bg-[#12161D]">
          <h2 className="text-base font-semibold text-[#F1F5F9]">Your directory is empty</h2>
          <p className="text-sm text-[#94A3B8] mt-1.5 max-w-md mx-auto">
            Resolve a single server code or batch-import up to 10 cfx.re join links to populate live server stats, hosting data, and resource indexes.
          </p>
          <button
            type="button"
            onClick={onOpenBatch}
            className="mt-5 inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#F97316] hover:bg-[#EA580C] text-[#0B0D11] rounded-md transition-colors cursor-pointer"
          >
            <UploadCloud className="w-4 h-4" aria-hidden="true" />
            <span>Batch Resolve Servers</span>
          </button>
        </div>
      ) : (
        <>
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search hostname, IP, code, ISP, or country..."
                className="w-full pl-9 pr-3 py-2 bg-[#12161D] border border-[#1E2532] rounded-lg text-sm text-[#F1F5F9] placeholder-[#64748B] focus:outline-none focus:border-[#F97316]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center p-1 bg-[#12161D] border border-[#1E2532] rounded-lg">
                {(['All', 'FiveM', 'RedM'] as const).map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setGameFilter(g)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      gameFilter === g
                        ? 'bg-[#1E2532] text-[#F1F5F9]'
                        : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                    }`}
                  >
                    {g}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setOnlySaved((p) => !p)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  onlySaved
                    ? 'bg-[#F97316]/15 border-[#F97316]/40 text-[#FDBA74]'
                    : 'bg-[#12161D] border-[#1E2532] text-[#94A3B8] hover:text-[#F1F5F9]'
                }`}
              >
                <Bookmark className="w-3.5 h-3.5" fill={onlySaved ? 'currentColor' : 'none'} aria-hidden="true" />
                <span>Saved</span>
              </button>

              <select
                aria-label="Filter by framework"
                value={frameworkFilter}
                onChange={(e) => setFrameworkFilter(e.target.value)}
                className="px-3 py-2 text-xs font-medium bg-[#12161D] border border-[#1E2532] rounded-lg text-[#F1F5F9] focus:outline-none focus:border-[#F97316] cursor-pointer"
              >
                {availableFrameworks.map((fw) => (
                  <option key={fw} value={fw}>
                    {fw === 'All' ? 'All Frameworks' : fw}
                  </option>
                ))}
              </select>

              <select
                aria-label="Sort servers"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                className="px-3 py-2 text-xs font-medium bg-[#12161D] border border-[#1E2532] rounded-lg text-[#F1F5F9] focus:outline-none focus:border-[#F97316] cursor-pointer"
              >
                <option value="recent">Sort: Recently Resolved</option>
                <option value="players">Sort: Players</option>
                <option value="upvotes">Sort: Upvotes</option>
                <option value="resources">Sort: Resources</option>
              </select>
            </div>
          </div>

          <div className="border border-[#1E2532] rounded-xl overflow-hidden bg-[#12161D]">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-[#1E2532] text-xs font-medium text-[#64748B]">
                    <th className="px-4 py-3 font-medium">Server</th>
                    <th className="px-4 py-3 font-medium">Endpoint</th>
                    <th className="px-4 py-3 font-medium">Framework</th>
                    <th className="px-4 py-3 font-medium">Location</th>
                    <th className="px-4 py-3 font-medium text-right">Players</th>
                    <th className="px-4 py-3 font-medium text-right">Resources</th>
                    <th className="px-4 py-3 font-medium text-right w-24">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E2532]">
                  {filtered.map(({ server, framework }) => {
                    const saved = bookmarkSet.has(server.code);
                    return (
                      <tr
                        key={server.code}
                        onClick={() => onSelectServer(server)}
                        className="hover:bg-[#171C26] transition-colors cursor-pointer"
                      >
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3 min-w-0 max-w-xs">
                            <ServerIcon src={server.iconUrl} name={server.hostnameClean} size="sm" />
                            <div className="min-w-0">
                              <p className="font-medium text-[#F1F5F9] truncate">{server.hostnameClean}</p>
                              <p className="text-xs text-[#64748B] truncate font-mono">
                                {server.game} · {server.code} · {formatRelativeTime(server.resolvedAt)}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-[#94A3B8] whitespace-nowrap tabular-nums">
                          {server.endpoints[0] || 'Hidden'}
                        </td>
                        <td className="px-4 py-3 text-xs text-[#CBD5E1] whitespace-nowrap">
                          {framework}
                        </td>
                        <td className="px-4 py-3 text-xs text-[#94A3B8] whitespace-nowrap">
                          {server.network?.countryCode || '—'}
                          {server.network?.isp ? ` · ${server.network.isp}` : ''}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs text-[#F1F5F9] whitespace-nowrap tabular-nums">
                          {server.clients.toLocaleString()}
                          <span className="text-[#64748B]">/{server.maxClients.toLocaleString()}</span>
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs text-[#94A3B8] whitespace-nowrap tabular-nums">
                          {server.resources.length.toLocaleString()}
                        </td>
                        <td
                          className="px-4 py-3 text-right whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              aria-label={saved ? 'Remove bookmark' : 'Save bookmark'}
                              onClick={() => onToggleBookmark(server.code)}
                              className={`p-1.5 rounded-md hover:bg-[#1E2532] transition-colors cursor-pointer ${
                                saved ? 'text-[#F97316]' : 'text-[#64748B] hover:text-[#F1F5F9]'
                              }`}
                            >
                              <Bookmark className="w-3.5 h-3.5" fill={saved ? 'currentColor' : 'none'} />
                            </button>
                            <button
                              type="button"
                              aria-label="Remove server from list"
                              onClick={() => onRemoveServer(server.code)}
                              className="p-1.5 rounded-md text-[#64748B] hover:text-rose-400 hover:bg-[#1E2532] transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {filtered.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-xs text-[#94A3B8]">
                        No servers match the active filters.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
