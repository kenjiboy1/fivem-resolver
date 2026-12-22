import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Bookmark,
  Download,
  ExternalLink,
  GitCompare,
  RefreshCw,
  Search,
  Terminal,
} from 'lucide-react';
import type { DossierTab, ResourceCategory, ResolvedServer } from '../types/cfx.ts';
import {
  categorizeResource,
  detectAntiCheats,
  detectFramework,
  downloadCsv,
  downloadJson,
  formatRelativeTime,
  getPingQuality,
} from '../lib/cfxUtils.ts';
import { ColoredHostname } from './ColoredHostname.tsx';
import { ServerIcon } from './ServerIcon.tsx';
import { CopyButton } from './CopyButton.tsx';

interface ServerDossierProps {
  server: ResolvedServer;
  isBookmarked: boolean;
  onToggleBookmark: (code: string) => void;
  onRefresh: (input: string) => void;
  refreshing: boolean;
  onCompare: (server: ResolvedServer) => void;
}

const RESOURCE_CATEGORIES: ('All' | ResourceCategory)[] = [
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

export function ServerDossier({
  server,
  isBookmarked,
  onToggleBookmark,
  onRefresh,
  refreshing,
  onCompare,
}: ServerDossierProps) {
  const [tab, setTab] = useState<DossierTab>('overview');
  const [playerQuery, setPlayerQuery] = useState('');
  const [playerSort, setPlayerSort] = useState<'id' | 'name' | 'ping'>('id');
  const [playerAsc, setPlayerAsc] = useState(true);
  const [resourceQuery, setResourceQuery] = useState('');
  const [resourceCat, setResourceCat] = useState<'All' | ResourceCategory>('All');
  const [varQuery, setVarQuery] = useState('');
  const [bannerFailed, setBannerFailed] = useState(false);

  const framework = useMemo(() => detectFramework(server), [server]);
  const antiCheats = useMemo(() => detectAntiCheats(server.resources), [server.resources]);
  const primaryEndpoint = server.endpoints[0] || server.network?.endpoint || 'Hidden';

  const categorizedResources = useMemo(
    () =>
      server.resources.map((name) => ({
        name,
        category: categorizeResource(name),
      })),
    [server.resources]
  );

  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of categorizedResources) {
      counts.set(r.category, (counts.get(r.category) || 0) + 1);
    }
    return counts;
  }, [categorizedResources]);

  const filteredResources = useMemo(() => {
    const q = resourceQuery.trim().toLowerCase();
    return categorizedResources.filter((r) => {
      if (resourceCat !== 'All' && r.category !== resourceCat) return false;
      if (q && !r.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [categorizedResources, resourceCat, resourceQuery]);

  const filteredPlayers = useMemo(() => {
    const q = playerQuery.trim().toLowerCase();
    const list = server.players.filter((p) => {
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        String(p.id).includes(q)
      );
    });
    return [...list].sort((a, b) => {
      const dir = playerAsc ? 1 : -1;
      if (playerSort === 'name') return a.name.localeCompare(b.name) * dir;
      if (playerSort === 'ping') return (a.ping - b.ping) * dir;
      return (a.id - b.id) * dir;
    });
  }, [server.players, playerQuery, playerSort, playerAsc]);

  const filteredVars = useMemo(() => {
    const q = varQuery.trim().toLowerCase();
    return Object.entries(server.vars)
      .sort(([a], [b]) => a.localeCompare(b))
      .filter(([k, v]) => !q || k.toLowerCase().includes(q) || v.toLowerCase().includes(q));
  }, [server.vars, varQuery]);

  const togglePlayerSort = (col: 'id' | 'name' | 'ping') => {
    if (playerSort === col) {
      setPlayerAsc((prev) => !prev);
    } else {
      setPlayerSort(col);
      setPlayerAsc(col !== 'ping');
    }
  };

  const occupancyPct =
    server.maxClients > 0 ? Math.min(100, Math.round((server.clients / server.maxClients) * 100)) : 0;

  return (
    <section className="space-y-6">
      {/* Header Banner Surface */}
      <div className="relative rounded-xl border border-[#1E2532] bg-[#12161D] overflow-hidden">
        {server.bannerDetail && !bannerFailed && (
          <>
            <img
              src={server.bannerDetail}
              alt=""
              referrerPolicy="no-referrer"
              onError={() => setBannerFailed(true)}
              className="absolute inset-0 w-full h-full object-cover opacity-25"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#12161D] via-[#12161D]/85 to-[#12161D]/60" />
          </>
        )}

        <div className="relative p-6 md:p-8 flex flex-col gap-6">
          <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-6">
            <div className="flex items-start gap-4 min-w-0">
              <ServerIcon src={server.iconUrl} name={server.hostnameClean} size="lg" />
              <div className="min-w-0">
                <h2 className="text-xl md:text-2xl font-semibold text-[#F1F5F9] leading-snug break-words">
                  <ColoredHostname raw={server.hostnameRaw} />
                </h2>
                <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#94A3B8]">
                  <span>{server.game}</span>
                  <span aria-hidden="true">·</span>
                  <span>{framework}</span>
                  {server.network?.countryCode && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>
                        {server.network.country || server.network.countryCode}
                        {server.network.city ? `, ${server.network.city}` : ''}
                      </span>
                    </>
                  )}
                  {server.gameBuild && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">Build {server.gameBuild}</span>
                    </>
                  )}
                  {server.isPrivate && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-amber-400">Private</span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span>Updated {formatRelativeTime(server.resolvedAt)}</span>
                </div>
                {server.projectDesc && (
                  <p className="mt-2.5 text-sm text-[#94A3B8] max-w-3xl leading-relaxed line-clamp-2">
                    {server.projectDesc}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <CopyButton
                text={server.f8Connect}
                label="Copy F8 Connect"
                copiedLabel="Copied F8"
                variant="primary"
              />
              {server.endpoints[0] && (
                <CopyButton text={server.endpoints[0]} label="Copy IP" copiedLabel="Copied IP" />
              )}
              <button
                type="button"
                onClick={() => onToggleBookmark(server.code)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isBookmarked
                    ? 'bg-[#10B981]/15 border-[#10B981]/40 text-[#6EE7B7]'
                    : 'bg-[#161C24] hover:bg-[#1E242D] border-[#2A3340] text-[#F3F4F6]'
                }`}
              >
                <Bookmark
                  className="w-3.5 h-3.5"
                  fill={isBookmarked ? 'currentColor' : 'none'}
                  aria-hidden="true"
                />
                <span>{isBookmarked ? 'Saved' : 'Save'}</span>
              </button>
              <button
                type="button"
                onClick={() => onCompare(server)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-[#171C26] hover:bg-[#1E2532] border border-[#2B3445] text-[#F1F5F9] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <GitCompare className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Compare</span>
              </button>
              <button
                type="button"
                onClick={() => onRefresh(server.code)}
                disabled={refreshing}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-[#171C26] hover:bg-[#1E2532] border border-[#2B3445] text-[#F1F5F9] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>Refresh</span>
              </button>
            </div>
          </div>

          {/* 4-column key metric strip separated by clean hairlines */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-y-4 pt-6 border-t border-[#1E2532]/90">
            <div className="pr-4">
              <p className="text-xs text-[#64748B]">Direct Endpoint</p>
              <p className="mt-1 text-sm md:text-base font-mono font-medium text-[#F1F5F9] truncate tabular-nums">
                {primaryEndpoint}
              </p>
              <p className="mt-0.5 text-xs text-[#94A3B8] truncate">
                {server.network?.resolvedIp && server.network.isDomain
                  ? `Resolves to ${server.network.resolvedIp}`
                  : server.network?.isp || (server.source === 'cfx' ? 'Published via Cfx.re' : 'Direct query')}
              </p>
            </div>

            <div className="lg:px-6 lg:border-l border-[#1E2532]">
              <p className="text-xs text-[#64748B]">Active Players</p>
              <p className="mt-1 text-sm md:text-base font-mono font-medium text-[#F1F5F9] tabular-nums">
                {server.clients.toLocaleString()}
                <span className="text-[#64748B]"> / {server.maxClients.toLocaleString()}</span>
              </p>
              <div className="mt-2 h-1 w-full max-w-[140px] bg-[#1E2532] rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#10B981] transition-transform duration-300 origin-left"
                  style={{ transform: `scaleX(${occupancyPct / 100})` }}
                />
              </div>
            </div>

            <div className="pr-4 lg:px-6 lg:border-l border-[#1E2532]">
              <p className="text-xs text-[#64748B]">Upvote Power</p>
              <p className="mt-1 text-sm md:text-base font-mono font-medium text-[#F1F5F9] tabular-nums">
                {server.upvotePower !== null ? server.upvotePower.toLocaleString() : '—'}
              </p>
              <p className="mt-0.5 text-xs text-[#94A3B8] tabular-nums">
                {server.burstPower !== null ? `${server.burstPower.toLocaleString()} burst power` : 'Direct endpoint'}
              </p>
            </div>

            <div className="lg:pl-6 lg:border-l border-[#1E2532]">
              <p className="text-xs text-[#64748B]">Resources Loaded</p>
              <p className="mt-1 text-sm md:text-base font-mono font-medium text-[#F1F5F9] tabular-nums">
                {server.resources.length.toLocaleString()}
              </p>
              <p className="mt-0.5 text-xs text-[#94A3B8] truncate">
                {antiCheats.length > 0 ? antiCheats.join(', ') : 'No known anti-cheat signature'}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex items-center justify-between gap-4 border-b border-[#1E2532] overflow-x-auto">
        <nav className="flex items-center gap-6" aria-label="Server dossier sections">
          {(
            [
              { id: 'overview', label: 'Overview' },
              { id: 'players', label: `Players (${server.players.length})` },
              { id: 'resources', label: `Resources (${server.resources.length})` },
              { id: 'variables', label: `Variables (${Object.keys(server.vars).length})` },
              { id: 'json', label: 'Raw JSON' },
            ] as { id: DossierTab; label: string }[]
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                tab === item.id
                  ? 'border-[#10B981] text-[#F3F4F6]'
                  : 'border-transparent text-[#9CA3AF] hover:text-[#F3F4F6]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="hidden sm:flex items-center gap-2 shrink-0 pb-1">
          <button
            type="button"
            onClick={() => downloadJson(`cfx-${server.code}.json`, server.raw && Object.keys(server.raw).length ? server.raw : server)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-[#94A3B8] hover:text-[#F1F5F9] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Export JSON</span>
          </button>
        </div>
      </div>

      {/* Tab Content */}
      {tab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-7 space-y-6">
            <div>
              <h3 className="text-sm font-semibold text-[#F1F5F9] mb-3">
                Network &amp; Hosting Details
              </h3>
              <dl className="divide-y divide-[#1E2532] border-y border-[#1E2532] text-sm">
                <DetailRow label="CFX Join Code" value={server.code} mono copyable />
                {server.joinUrl && (
                  <DetailRow label="Join URL" value={server.joinUrl} mono link={server.joinUrl} copyable />
                )}
                <DetailRow label="Endpoint(s)" value={server.endpoints.join(', ') || 'Not listed'} mono copyable={server.endpoints.length > 0} />
                <DetailRow label="Resolved IPv4/v6" value={server.network?.resolvedIp || 'Unavailable'} mono copyable={Boolean(server.network?.resolvedIp)} />
                <DetailRow label="Reverse DNS (PTR)" value={server.network?.reverseDns || 'No PTR record'} mono />
                <DetailRow label="Hosting / ISP" value={server.network?.isp || server.network?.org || 'Unavailable'} />
                <DetailRow
                  label="Autonomous System"
                  value={
                    server.network?.asn
                      ? `${server.network.asn}${server.network.org ? ` · ${server.network.org}` : ''}`
                      : 'Unavailable'
                  }
                  mono
                />
                <DetailRow
                  label="Location"
                  value={
                    [server.network?.city, server.network?.region, server.network?.country]
                      .filter(Boolean)
                      .join(', ') || 'Unavailable'
                  }
                />
                <DetailRow
                  label="Proxy / Shield"
                  value={
                    server.network?.isProxySuspected
                      ? 'Likely behind reverse proxy or DDoS protection'
                      : 'Direct host or unflagged ASN'
                  }
                />
              </dl>
            </div>

            {server.tags.length > 0 && (
              <div>
                <h3 className="text-sm font-semibold text-[#F1F5F9] mb-2">Tags</h3>
                <p className="text-sm text-[#94A3B8] leading-relaxed">
                  {server.tags.join(' · ')}
                </p>
              </div>
            )}
          </div>

          <div className="lg:col-span-5 space-y-6">
            <div>
              <h3 className="text-sm font-semibold text-[#F1F5F9] mb-3">
                Server Configuration
              </h3>
              <dl className="divide-y divide-[#1E2532] border-y border-[#1E2532] text-sm">
                <DetailRow label="Game Engine" value={server.game} />
                <DetailRow label="Detected Framework" value={framework} />
                <DetailRow
                  label="Anti-Cheat Signatures"
                  value={antiCheats.length > 0 ? antiCheats.join(', ') : 'None detected'}
                />
                <DetailRow label="Game Type" value={server.gameType || 'Not specified'} />
                <DetailRow label="Map Name" value={server.mapName || 'Not specified'} />
                <DetailRow label="Locale" value={server.locale || 'Not specified'} mono />
                <DetailRow label="Game Build" value={server.gameBuild || 'Default'} mono />
                <DetailRow label="OneSync" value={server.oneSync ? 'Enabled' : 'Disabled / Unspecified'} />
                <DetailRow label="ScriptHook" value={server.scriptHookAllowed ? 'Allowed' : 'Blocked'} />
                <DetailRow label="FXServer Version" value={server.serverVersion || 'Unknown'} mono />
                <DetailRow label="Steam Ticket" value={server.requestSteamTicket || 'Unknown'} />
              </dl>
            </div>

            {(server.ownerName || server.ownerProfile) && (
              <div>
                <h3 className="text-sm font-semibold text-[#F1F5F9] mb-3">Owner</h3>
                <div className="flex items-center justify-between py-3 border-y border-[#1E2532] gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <ServerIcon src={server.ownerAvatar} name={server.ownerName || 'Owner'} size="sm" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#F1F5F9] truncate">
                        {server.ownerName || 'Unknown Owner'}
                      </p>
                      {server.ownerId !== null && (
                        <p className="text-xs text-[#64748B] font-mono tabular-nums">
                          Account ID {server.ownerId}
                        </p>
                      )}
                    </div>
                  </div>
                  {server.ownerProfile && (
                    <a
                      href={server.ownerProfile}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#34D399] hover:text-[#6EE7B7] whitespace-nowrap shrink-0"
                    >
                      <span>Profile</span>
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    </a>
                  )}
                </div>
              </div>
            )}

            <div className="p-4 rounded-lg bg-[#0E1117] border border-[#1E2532]">
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-2 text-xs font-medium text-[#94A3B8]">
                  <Terminal className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>F8 Console Connect</span>
                </div>
                <CopyButton text={server.f8Connect} variant="subtle" label="Copy" />
              </div>
              <code className="block text-xs font-mono text-[#F1F5F9] break-all">
                {server.f8Connect}
              </code>
            </div>
          </div>
        </div>
      )}

      {tab === 'players' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="text"
                value={playerQuery}
                onChange={(e) => setPlayerQuery(e.target.value)}
                placeholder="Filter by player name or ID..."
                className="w-full pl-9 pr-3 py-2 bg-[#10141A] border border-[#1E242D] rounded-lg text-sm text-[#F3F4F6] placeholder-[#6B7280] focus:outline-none focus:border-[#10B981]"
              />
            </div>
            {server.players.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  downloadCsv(
                    `cfx-${server.code}-players.csv`,
                    ['ID', 'Name', 'Ping (ms)', 'Identifier Types'],
                    filteredPlayers.map((p) => [p.id, p.name, p.ping, p.identifierTypes.join('|')])
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#12161D] hover:bg-[#171C26] border border-[#1E2532] rounded-lg text-[#F1F5F9] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Download CSV</span>
              </button>
            )}
          </div>

          {server.players.length === 0 ? (
            <div className="py-12 text-center border border-[#1E2532] rounded-xl bg-[#12161D]">
              <p className="text-sm font-medium text-[#F1F5F9]">No public player list exposed</p>
              <p className="text-xs text-[#94A3B8] mt-1 max-w-md mx-auto">
                {server.clients > 0
                  ? `This server reports ${server.clients.toLocaleString()} connected players, but hides individual player entries from public queries.`
                  : 'There are currently no players connected to this server.'}
              </p>
            </div>
          ) : (
            <div className="border border-[#1E2532] rounded-xl overflow-hidden bg-[#12161D]">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-[#1E2532] text-xs font-medium text-[#64748B]">
                      <SortableTh label="ID" active={playerSort === 'id'} asc={playerAsc} onClick={() => togglePlayerSort('id')} className="w-20" />
                      <SortableTh label="Player Name" active={playerSort === 'name'} asc={playerAsc} onClick={() => togglePlayerSort('name')} />
                      <th className="px-4 py-3 font-medium">Identifiers</th>
                      <SortableTh label="Ping" active={playerSort === 'ping'} asc={playerAsc} onClick={() => togglePlayerSort('ping')} align="right" className="w-36" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1E2532]">
                    {filteredPlayers.map((player) => {
                      const q = getPingQuality(player.ping);
                      return (
                        <tr key={`${player.id}-${player.name}`} className="hover:bg-[#171C26] transition-colors">
                          <td className="px-4 py-2.5 font-mono text-xs text-[#94A3B8] tabular-nums">
                            {player.id}
                          </td>
                          <td className="px-4 py-2.5 text-[#F1F5F9] font-medium truncate max-w-xs">
                            {player.name}
                          </td>
                          <td className="px-4 py-2.5 text-xs text-[#94A3B8] font-mono">
                            {player.identifierTypes.length > 0 ? player.identifierTypes.join(', ') : 'Hidden'}
                          </td>
                          <td className="px-4 py-2.5 text-right whitespace-nowrap">
                            <span className={`font-mono text-xs tabular-nums ${q.textClass}`}>
                              {player.ping} ms
                            </span>
                            <span className="ml-2 text-xs text-[#64748B]">{q.label}</span>
                          </td>
                        </tr>
                      );
                    })}
                    {filteredPlayers.length === 0 && (
                      <tr>
                        <td colSpan={4} className="px-4 py-8 text-center text-xs text-[#94A3B8]">
                          No players match &ldquo;{playerQuery}&rdquo;.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'resources' && (
        <div className="space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="text"
                value={resourceQuery}
                onChange={(e) => setResourceQuery(e.target.value)}
                placeholder="Search resources (e.g. ox_lib, qb-core)..."
                className="w-full pl-9 pr-3 py-2 bg-[#10141A] border border-[#1E242D] rounded-lg text-sm text-[#F3F4F6] placeholder-[#6B7280] focus:outline-none focus:border-[#10B981]"
              />
            </div>

            {server.resources.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  downloadCsv(
                    `cfx-${server.code}-resources.csv`,
                    ['Resource Name', 'Category'],
                    filteredResources.map((r) => [r.name, r.category])
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#12161D] hover:bg-[#171C26] border border-[#1E2532] rounded-lg text-[#F1F5F9] whitespace-nowrap shrink-0 cursor-pointer self-start lg:self-auto"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Download CSV</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {RESOURCE_CATEGORIES.map((cat) => {
              const count = cat === 'All' ? server.resources.length : categoryCounts.get(cat) || 0;
              if (cat !== 'All' && count === 0) return null;
              const active = resourceCat === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setResourceCat(cat)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                    active
                      ? 'bg-[#10B981] text-[#05140E] font-semibold'
                      : 'bg-[#10141A] hover:bg-[#161C24] text-[#9CA3AF] hover:text-[#F3F4F6] border border-[#1E242D]'
                  }`}
                >
                  {cat} ({count})
                </button>
              );
            })}
          </div>

          {server.resources.length === 0 ? (
            <div className="py-12 text-center border border-[#1E2532] rounded-xl bg-[#12161D]">
              <p className="text-sm font-medium text-[#F1F5F9]">No resources reported</p>
              <p className="text-xs text-[#94A3B8] mt-1">
                This server did not expose a resource manifest via the public endpoint.
              </p>
            </div>
          ) : (
            <div className="border border-[#1E2532] rounded-xl overflow-hidden bg-[#12161D]">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-[#1E2532] text-xs font-medium text-[#64748B]">
                    <th className="px-4 py-3 font-medium">Resource Name</th>
                    <th className="px-4 py-3 font-medium w-48">Category</th>
                    <th className="px-4 py-3 font-medium w-24 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E2532]">
                  {filteredResources.map((r) => (
                    <tr key={r.name} className="hover:bg-[#171C26] transition-colors">
                      <td className="px-4 py-2.5 font-mono text-xs text-[#F1F5F9]">{r.name}</td>
                      <td className="px-4 py-2.5 text-xs text-[#94A3B8]">{r.category}</td>
                      <td className="px-4 py-2.5 text-right">
                        <CopyButton text={r.name} variant="subtle" label="Copy" />
                      </td>
                    </tr>
                  ))}
                  {filteredResources.length === 0 && (
                    <tr>
                      <td colSpan={3} className="px-4 py-8 text-center text-xs text-[#94A3B8]">
                        No resources match your current filter.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'variables' && (
        <div className="space-y-4">
          <div className="relative max-w-sm">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              type="text"
              value={varQuery}
              onChange={(e) => setVarQuery(e.target.value)}
              placeholder="Search server variables..."
              className="w-full pl-9 pr-3 py-2 bg-[#10141A] border border-[#1E242D] rounded-lg text-sm text-[#F3F4F6] placeholder-[#6B7280] focus:outline-none focus:border-[#10B981]"
            />
          </div>

          <div className="border border-[#1E2532] rounded-xl overflow-hidden bg-[#12161D]">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-[#1E2532] text-xs font-medium text-[#64748B]">
                    <th className="px-4 py-3 font-medium w-64">Key</th>
                    <th className="px-4 py-3 font-medium">Value</th>
                    <th className="px-4 py-3 font-medium w-24 text-right">Copy</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E2532]">
                  {filteredVars.map(([key, val]) => (
                    <tr key={key} className="hover:bg-[#171C26] transition-colors align-top">
                      <td className="px-4 py-2.5 font-mono text-xs text-[#6EE7B7] break-all">{key}</td>
                      <td className="px-4 py-2.5 font-mono text-xs text-[#F1F5F9] break-all">{val}</td>
                      <td className="px-4 py-2.5 text-right">
                        <CopyButton text={val} variant="subtle" label="Copy" />
                      </td>
                    </tr>
                  ))}
                  {filteredVars.length === 0 && (
                    <tr>
                      <td colSpan={3} className="px-4 py-8 text-center text-xs text-[#94A3B8]">
                        No server variables match &ldquo;{varQuery}&rdquo;.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'json' && (
        <div className="border border-[#1E2532] rounded-xl bg-[#0E1117] overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-[#1E2532]">
            <span className="text-xs font-medium text-[#94A3B8]">
              Structured API Response
            </span>
            <div className="flex items-center gap-2">
              <CopyButton
                text={JSON.stringify(
                  server.raw && Object.keys(server.raw).length ? server.raw : server,
                  null,
                  2
                )}
                label="Copy JSON"
              />
              <button
                type="button"
                onClick={() =>
                  downloadJson(
                    `cfx-${server.code}.json`,
                    server.raw && Object.keys(server.raw).length ? server.raw : server
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#171C26] hover:bg-[#1E2532] border border-[#2B3445] text-[#F1F5F9] rounded-md transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Download</span>
              </button>
            </div>
          </div>
          <pre className="p-4 text-xs font-mono text-[#CBD5E1] overflow-x-auto max-h-[540px] leading-relaxed">
            {JSON.stringify(
              server.raw && Object.keys(server.raw).length ? server.raw : server,
              null,
              2
            )}
          </pre>
        </div>
      )}
    </section>
  );
}

function DetailRow({
  label,
  value,
  mono = false,
  copyable = false,
  link,
}: {
  label: string;
  value: string;
  mono?: boolean;
  copyable?: boolean;
  link?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-2.5">
      <dt className="text-xs text-[#64748B] shrink-0">{label}</dt>
      <dd className="flex items-center gap-2 min-w-0 justify-end">
        {link ? (
          <a
            href={link}
            target="_blank"
            rel="noopener noreferrer"
            className={`text-right truncate text-[#34D399] hover:text-[#6EE7B7] inline-flex items-center gap-1 ${
              mono ? 'font-mono text-xs' : 'text-sm'
            }`}
          >
            <span className="truncate">{value}</span>
            <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
          </a>
        ) : (
          <span
            className={`text-right text-[#F1F5F9] truncate ${
              mono ? 'font-mono text-xs tabular-nums' : 'text-sm'
            }`}
            title={value}
          >
            {value}
          </span>
        )}
        {copyable && value && (
          <CopyButton text={value} variant="subtle" label="" copiedLabel="" className="px-1.5 py-1" />
        )}
      </dd>
    </div>
  );
}

function SortableTh({
  label,
  active,
  asc,
  onClick,
  align = 'left',
  className = '',
}: {
  label: string;
  active: boolean;
  asc: boolean;
  onClick: () => void;
  align?: 'left' | 'right';
  className?: string;
}) {
  return (
    <th className={`px-4 py-3 font-medium ${align === 'right' ? 'text-right' : 'text-left'} ${className}`}>
      <button
        type="button"
        onClick={onClick}
        className={`inline-flex items-center gap-1 hover:text-[#F1F5F9] transition-colors cursor-pointer ${
          active ? 'text-[#F1F5F9]' : 'text-[#64748B]'
        }`}
      >
        <span>{label}</span>
        {active &&
          (asc ? (
            <ArrowUp className="w-3 h-3 text-[#10B981]" aria-hidden="true" />
          ) : (
            <ArrowDown className="w-3 h-3 text-[#10B981]" aria-hidden="true" />
          ))}
      </button>
    </th>
  );
}
