import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ArrowLeftRight,
  Check,
  Copy,
  Loader2,
  Search,
  Sparkles,
} from 'lucide-react';
import type {
  GlobalOverview,
  MasterServerSummary,
  ResolvedServer,
  ServerListResponse,
} from '../types/cfx.ts';
import { detectAntiCheats, detectFramework } from '../lib/cfxUtils.ts';
import { apiUrl } from '../lib/api.ts';
import { ServerIcon } from './ServerIcon.tsx';
import { CountryFlag } from './CountryFlag.tsx';

interface CompareViewProps {
  servers: ResolvedServer[];
  overview: GlobalOverview | null;
  initialLeft: ResolvedServer | null;
  onResolveForCompare: (input: string) => Promise<ResolvedServer | null>;
  onSummaryChange?: (text: string) => void;
}

export function CompareView({
  servers,
  overview,
  initialLeft,
  onResolveForCompare,
  onSummaryChange,
}: CompareViewProps) {
  const [leftCode, setLeftCode] = useState<string>(initialLeft?.code || servers[0]?.code || '');
  const [rightCode, setRightCode] = useState<string>(
    servers.find((s) => s.code !== (initialLeft?.code || servers[0]?.code))?.code || ''
  );
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [swapping, setSwapping] = useState(false);
  const [loadingPair, setLoadingPair] = useState(false);

  const left = useMemo(
    () => servers.find((s) => s.code.toLowerCase() === leftCode.toLowerCase()) || null,
    [servers, leftCode]
  );
  const right = useMemo(
    () => servers.find((s) => s.code.toLowerCase() === rightCode.toLowerCase()) || null,
    [servers, rightCode]
  );

  const resourceDiff = useMemo(() => {
    if (!left || !right) {
      return {
        shared: [] as string[],
        onlyA: [] as string[],
        onlyB: [] as string[],
        overlapPct: 0,
      };
    }
    const setA = new Set(left.resources);
    const setB = new Set(right.resources);
    const shared: string[] = [];
    const onlyA: string[] = [];
    const onlyB: string[] = [];
    for (const r of setA) {
      if (setB.has(r)) shared.push(r);
      else onlyA.push(r);
    }
    for (const r of setB) {
      if (!setA.has(r)) onlyB.push(r);
    }
    shared.sort((a, b) => a.localeCompare(b));
    onlyA.sort((a, b) => a.localeCompare(b));
    onlyB.sort((a, b) => a.localeCompare(b));
    const unionCount = shared.length + onlyA.length + onlyB.length;
    const overlapPct = unionCount > 0 ? Math.round((shared.length / unionCount) * 100) : 0;
    return { shared, onlyA, onlyB, overlapPct };
  }, [left, right]);

  useEffect(() => {
    if (!onSummaryChange) return;
    if (left && right) {
      onSummaryChange(
        `${left.code} vs ${right.code} · ${resourceDiff.shared.length} shared scripts (${resourceDiff.overlapPct}% overlap)`
      );
    } else {
      onSummaryChange('Compare hosting, flags, players, and script overlap side by side');
    }
  }, [left, right, resourceDiff.shared.length, resourceDiff.overlapPct, onSummaryChange]);

  const copyValue = async (value: string, key: string) => {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = value;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setCopiedKey(key);
    window.setTimeout(() => {
      setCopiedKey((curr) => (curr === key ? null : curr));
    }, 1400);
  };

  const handleSwap = () => {
    setSwapping(true);
    setLeftCode(rightCode);
    setRightCode(leftCode);
    window.setTimeout(() => setSwapping(false), 320);
  };

  const handleCompareTopTwo = async () => {
    const topTwo = overview?.topServers.slice(0, 2) || [];
    if (topTwo.length < 2) return;
    setLoadingPair(true);
    try {
      const [a, b] = await Promise.all([
        onResolveForCompare(topTwo[0].code),
        onResolveForCompare(topTwo[1].code),
      ]);
      if (a) setLeftCode(a.code);
      if (b) setRightCode(b.code);
    } finally {
      setLoadingPair(false);
    }
  };

  const leftEp = left?.network?.endpoint || left?.endpoints[0] || null;
  const rightEp = right?.network?.endpoint || right?.endpoints[0] || null;
  const totalPlayersPair = (left?.clients || 0) + (right?.clients || 0);
  const leftPlayerShare =
    totalPlayersPair > 0 && left ? Math.round((left.clients / totalPlayersPair) * 100) : 50;

  return (
    <div className="space-y-6">
      {/* Dual Searchable Server Slots + Animated Swap */}
      <div className="relative grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] gap-3 items-stretch">
        <CompareSlot
          label="Server A"
          selected={left}
          servers={servers}
          overview={overview}
          onSelectCode={setLeftCode}
          onResolve={async (input) => {
            const srv = await onResolveForCompare(input);
            if (srv) setLeftCode(srv.code);
          }}
        />

        <div className="flex items-center justify-center">
          <button
            type="button"
            onClick={handleSwap}
            disabled={!leftCode && !rightCode}
            aria-label="Swap Server A and Server B"
            title="Swap A ↔ B"
            className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-[#11171E] hover:bg-[#10B981]/15 border border-white/[0.09] hover:border-[#10B981]/45 text-[#9CA3AF] hover:text-[#34D399] disabled:opacity-40 transition-all duration-300 cursor-pointer active:scale-90"
          >
            <ArrowLeftRight
              className={`w-3.5 h-3.5 transition-transform duration-300 ${
                swapping ? 'rotate-180 text-[#34D399]' : ''
              }`}
              aria-hidden="true"
            />
          </button>
        </div>

        <CompareSlot
          label="Server B"
          selected={right}
          servers={servers}
          overview={overview}
          onSelectCode={setRightCode}
          onResolve={async (input) => {
            const srv = await onResolveForCompare(input);
            if (srv) setRightCode(srv.code);
          }}
        />
      </div>

      {left && right ? (
        <div key={`${left.code}-${right.code}`} className="modal-pane-in space-y-6">
          {/* Animated Head-to-Head Summary Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {/* Script Overlap Meter */}
            <div className="rounded-xl border border-white/[0.08] bg-[#0F141B] p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#8E98A6]">Script overlap</span>
                <span className="font-mono font-semibold text-[#34D399] tabular-nums">
                  {resourceDiff.overlapPct}%
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-white/[0.06] overflow-hidden">
                <div
                  className="bar-grow-x h-full rounded-full bg-gradient-to-r from-[#059669] via-[#10B981] to-[#6EE7B7]"
                  style={{ width: `${Math.max(4, resourceDiff.overlapPct)}%` }}
                />
              </div>
              <p className="text-[11px] text-[#6B7280] font-mono tabular-nums">
                {resourceDiff.shared.length} shared · {resourceDiff.onlyA.length} A ·{' '}
                {resourceDiff.onlyB.length} B
              </p>
            </div>

            {/* Active Players Share */}
            <div className="rounded-xl border border-white/[0.08] bg-[#0F141B] p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#8E98A6]">Players split</span>
                <span className="font-mono font-semibold text-[#F3F4F6] tabular-nums">
                  {left.clients.toLocaleString()} vs {right.clients.toLocaleString()}
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden flex">
                <div
                  className="bar-grow-x h-full bg-[#10B981]"
                  style={{ width: `${leftPlayerShare}%` }}
                />
              </div>
              <p className="text-[11px] text-[#6B7280] truncate">
                {left.clients === right.clients
                  ? 'Tied on active players'
                  : `${(left.clients > right.clients ? left : right).hostnameClean} leads`}
              </p>
            </div>

            {/* Resource Count Lead */}
            <div className="rounded-xl border border-white/[0.08] bg-[#0F141B] p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#8E98A6]">Resources</span>
                <span className="font-mono font-semibold text-[#F3F4F6] tabular-nums">
                  {left.resources.length.toLocaleString()} vs{' '}
                  {right.resources.length.toLocaleString()}
                </span>
              </div>
              {(() => {
                const totalRes = left.resources.length + right.resources.length;
                const leftPct = totalRes > 0 ? Math.round((left.resources.length / totalRes) * 100) : 50;
                return (
                  <div className="h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden flex">
                    <div
                      className="bar-grow-x h-full bg-[#34D399]"
                      style={{ width: `${leftPct}%` }}
                    />
                  </div>
                );
              })()}
              <p className="text-[11px] text-[#6B7280] truncate">
                {left.resources.length === right.resources.length
                  ? 'Equal script count'
                  : `${Math.abs(left.resources.length - right.resources.length).toLocaleString()} script difference`}
              </p>
            </div>
          </div>

          {/* Crisp Comparison Table */}
          <div className="border border-white/[0.08] rounded-xl overflow-hidden bg-[#0E1319]">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-white/[0.08] bg-[#11171F]">
                    <th className="px-4 sm:px-5 py-3.5 text-xs font-medium text-[#6B7280] w-36 sm:w-44">
                      Attribute
                    </th>
                    <th className="px-4 sm:px-5 py-3.5 font-medium text-[#F1F5F9]">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <ServerIcon src={left.iconUrl} name={left.hostnameClean} size="sm" />
                        <span className="truncate max-w-[220px]">{left.hostnameClean}</span>
                      </div>
                    </th>
                    <th className="px-4 sm:px-5 py-3.5 font-medium text-[#F1F5F9]">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <ServerIcon src={right.iconUrl} name={right.hostnameClean} size="sm" />
                        <span className="truncate max-w-[220px]">{right.hostnameClean}</span>
                      </div>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05] text-xs">
                  <CompareRow label="Code" a={left.code} b={right.code} mono />
                  <tr className="hover:bg-white/[0.02] transition-colors">
                    <td className="px-4 sm:px-5 py-3 text-[#6B7280]">Endpoint</td>
                    <td className="px-4 sm:px-5 py-3 font-mono text-[#F1F5F9] tabular-nums">
                      <EndpointCell
                        endpoint={leftEp}
                        copied={copiedKey === `ep-a`}
                        onCopy={() => leftEp && void copyValue(leftEp, 'ep-a')}
                      />
                    </td>
                    <td className="px-4 sm:px-5 py-3 font-mono text-[#F1F5F9] tabular-nums">
                      <EndpointCell
                        endpoint={rightEp}
                        copied={copiedKey === `ep-b`}
                        onCopy={() => rightEp && void copyValue(rightEp, 'ep-b')}
                      />
                    </td>
                  </tr>
                  <CompareRow
                    label="Hosting / ISP"
                    a={left.network?.isp || '—'}
                    b={right.network?.isp || '—'}
                  />
                  <tr className="hover:bg-white/[0.02] transition-colors">
                    <td className="px-4 sm:px-5 py-3 text-[#6B7280]">Location</td>
                    <td className="px-4 sm:px-5 py-3 text-[#F1F5F9]">
                      <span className="inline-flex items-center gap-2">
                        {left.network?.countryCode && (
                          <CountryFlag iso2={left.network.countryCode} size="xs" />
                        )}
                        <span>{left.network?.country || '—'}</span>
                      </span>
                    </td>
                    <td className="px-4 sm:px-5 py-3 text-[#F1F5F9]">
                      <span className="inline-flex items-center gap-2">
                        {right.network?.countryCode && (
                          <CountryFlag iso2={right.network.countryCode} size="xs" />
                        )}
                        <span>{right.network?.country || '—'}</span>
                      </span>
                    </td>
                  </tr>
                  <CompareRow label="Game" a={left.game} b={right.game} />
                  <CompareRow
                    label="Framework"
                    a={detectFramework(left)}
                    b={detectFramework(right)}
                  />
                  <CompareRow
                    label="Anti-Cheat"
                    a={detectAntiCheats(left.resources).join(', ') || 'None detected'}
                    b={detectAntiCheats(right.resources).join(', ') || 'None detected'}
                  />
                  <CompareRow
                    label="Players"
                    a={`${left.clients.toLocaleString()} / ${left.maxClients.toLocaleString()}`}
                    b={`${right.clients.toLocaleString()} / ${right.maxClients.toLocaleString()}`}
                    mono
                    winner={
                      left.clients > right.clients
                        ? 'a'
                        : right.clients > left.clients
                          ? 'b'
                          : null
                    }
                  />
                  <CompareRow
                    label="Upvote Power"
                    a={left.upvotePower !== null ? left.upvotePower.toLocaleString() : '—'}
                    b={right.upvotePower !== null ? right.upvotePower.toLocaleString() : '—'}
                    mono
                    winner={
                      (left.upvotePower || 0) > (right.upvotePower || 0)
                        ? 'a'
                        : (right.upvotePower || 0) > (left.upvotePower || 0)
                          ? 'b'
                          : null
                    }
                  />
                  <CompareRow
                    label="Game Build"
                    a={left.gameBuild || 'Default'}
                    b={right.gameBuild || 'Default'}
                    mono
                  />
                  <CompareRow
                    label="OneSync"
                    a={left.oneSync ? 'Enabled' : 'No'}
                    b={right.oneSync ? 'Enabled' : 'No'}
                  />
                  <CompareRow
                    label="Resources"
                    a={left.resources.length.toLocaleString()}
                    b={right.resources.length.toLocaleString()}
                    mono
                    winner={
                      left.resources.length > right.resources.length
                        ? 'a'
                        : right.resources.length > left.resources.length
                          ? 'b'
                          : null
                    }
                  />
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <div className="modal-pane-in py-14 px-6 text-center rounded-xl border border-white/[0.08] bg-[#0E1319] space-y-3">
          <p className="text-sm font-semibold text-[#F1F5F9]">Pick two servers to compare</p>
          <p className="text-xs text-[#8E98A6] max-w-md mx-auto">
            Search any live FiveM server or paste a join link/IP in both slots to view hosting, flags, player counts, and script overlap.
          </p>
          {overview && overview.topServers.length >= 2 && (
            <button
              type="button"
              onClick={() => void handleCompareTopTwo()}
              disabled={loadingPair}
              className="mt-2 inline-flex items-center gap-2 h-9 px-4 rounded-xl bg-[#10B981] hover:bg-[#059669] disabled:opacity-60 text-xs font-semibold text-[#05140E] transition-colors cursor-pointer"
            >
              {loadingPair ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>Compare top 2 live servers</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function CompareSlot({
  label,
  selected,
  servers,
  overview,
  onSelectCode,
  onResolve,
}: {
  label: string;
  selected: ResolvedServer | null;
  servers: ResolvedServer[];
  overview: GlobalOverview | null;
  onSelectCode: (code: string) => void;
  onResolve: (input: string) => Promise<void>;
}) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [liveItems, setLiveItems] = useState<MasterServerSummary[]>([]);
  const [searching, setSearching] = useState(false);
  const [resolving, setResolving] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, []);

  useEffect(() => {
    if (!open) return;
    const q = query.trim();
    if (!q || q.length < 2) {
      setLiveItems(overview?.topServers.slice(0, 6) || []);
      setSearching(false);
      return;
    }

    const controller = new AbortController();
    setSearching(true);
    const t = window.setTimeout(async () => {
      try {
        const res = await fetch(
          apiUrl(`/api/servers?q=${encodeURIComponent(q)}&sort=players&limit=8`),
          { signal: controller.signal }
        );
        if (!res.ok) return;
        const data = (await res.json()) as ServerListResponse;
        setLiveItems(data.items.slice(0, 6));
      } catch {
        // Ignore abort
      } finally {
        setSearching(false);
      }
    }, 160);

    return () => {
      window.clearTimeout(t);
      controller.abort();
    };
  }, [query, open, overview]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    setResolving(true);
    setOpen(false);
    try {
      await onResolve(query.trim());
      setQuery('');
    } finally {
      setResolving(false);
    }
  };

  const handlePickLive = async (code: string) => {
    setOpen(false);
    setQuery('');
    if (servers.some((s) => s.code.toLowerCase() === code.toLowerCase())) {
      onSelectCode(code);
      return;
    }
    setResolving(true);
    try {
      await onResolve(code);
    } finally {
      setResolving(false);
    }
  };

  const matchingHistory = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return servers.slice(0, 5);
    return servers
      .filter((s) => `${s.hostnameClean} ${s.code}`.toLowerCase().includes(q))
      .slice(0, 5);
  }, [servers, query]);

  return (
    <div
      ref={boxRef}
      className="relative p-4 rounded-xl border border-white/[0.08] bg-[#0F141B] space-y-3 hover:border-white/[0.14] transition-colors"
    >
      <div className="flex items-center justify-between gap-2 min-w-0">
        <span className="text-[11px] font-medium text-[#7D8794]">{label}</span>
        {selected ? (
          <div className="flex items-center gap-2 min-w-0">
            <ServerIcon src={selected.iconUrl} name={selected.hostnameClean} size="sm" />
            <span className="text-xs font-medium text-[#F3F4F6] truncate max-w-[180px]">
              {selected.hostnameClean}
            </span>
          </div>
        ) : (
          <span className="text-[11px] text-[#5B6472]">Not selected</span>
        )}
      </div>

      <form onSubmit={handleSubmit} className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search
            className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={query}
            onFocus={() => setOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
            }}
            placeholder="Search live server or paste code/IP..."
            className="w-full h-9 pl-8 pr-8 bg-[#0A0E13] border border-white/[0.09] rounded-lg text-xs font-mono text-[#F3F4F6] placeholder-[#5B6472] focus:outline-none focus:border-[#10B981]/70"
          />
          {(searching || resolving) && (
            <Loader2
              className="w-3.5 h-3.5 text-[#10B981] animate-spin absolute right-2.5 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
          )}
        </div>
        <button
          type="submit"
          disabled={resolving || !query.trim()}
          className="inline-flex items-center justify-center h-9 px-3 text-xs font-semibold bg-[#10B981]/14 hover:bg-[#10B981]/24 border border-[#10B981]/35 disabled:opacity-45 text-[#6EE7B7] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Load
        </button>
      </form>

      {open && (matchingHistory.length > 0 || liveItems.length > 0) && (
        <div className="modal-pane-in absolute left-0 right-0 top-full mt-1.5 z-30 rounded-xl bg-[#0D1218] border border-white/[0.11] shadow-[0_20px_54px_rgba(0,0,0,0.75)] max-h-64 overflow-y-auto divide-y divide-white/[0.05]">
          {matchingHistory.length > 0 && (
            <div className="p-1.5 space-y-0.5">
              <p className="px-2 py-1 text-[10px] font-medium text-[#6B7280]">Inspected</p>
              {matchingHistory.map((srv) => (
                <button
                  key={`h-${srv.code}`}
                  type="button"
                  onClick={() => void handlePickLive(srv.code)}
                  className="w-full px-2.5 py-2 rounded-lg flex items-center justify-between gap-2 hover:bg-white/[0.06] text-left transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <ServerIcon src={srv.iconUrl} name={srv.hostnameClean} size="sm" />
                    <span className="text-xs text-[#F3F4F6] truncate">{srv.hostnameClean}</span>
                  </div>
                  <span className="text-[11px] font-mono text-[#34D399] shrink-0 tabular-nums">
                    {srv.resources.length}
                  </span>
                </button>
              ))}
            </div>
          )}

          {liveItems.length > 0 && (
            <div className="p-1.5 space-y-0.5">
              <p className="px-2 py-1 text-[10px] font-medium text-[#6B7280]">Live servers</p>
              {liveItems
                .filter((s) => !matchingHistory.some((h) => h.code === s.code))
                .map((srv) => (
                  <button
                    key={`l-${srv.code}`}
                    type="button"
                    onClick={() => void handlePickLive(srv.code)}
                    className="w-full px-2.5 py-2 rounded-lg flex items-center justify-between gap-2 hover:bg-white/[0.06] text-left transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <ServerIcon src={srv.iconUrl} name={srv.hostname} size="sm" />
                      <div className="min-w-0">
                        <p className="text-xs text-[#F3F4F6] truncate">{srv.hostname}</p>
                        <p className="text-[10px] font-mono text-[#6B7280] flex items-center gap-1">
                          {srv.countryCode && <CountryFlag iso2={srv.countryCode} size="xs" />}
                          <span>{srv.code}</span>
                        </p>
                      </div>
                    </div>
                    <span className="text-[11px] font-mono text-[#8E98A6] shrink-0 tabular-nums">
                      {srv.clients.toLocaleString()}
                    </span>
                  </button>
                ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function EndpointCell({
  endpoint,
  copied,
  onCopy,
}: {
  endpoint: string | null;
  copied: boolean;
  onCopy: () => void;
}) {
  if (!endpoint) return <span className="text-[#6B7280]">Hidden</span>;
  return (
    <button
      type="button"
      onClick={onCopy}
      title="Click to copy endpoint"
      className="group inline-flex items-center gap-1.5 hover:text-[#34D399] transition-colors cursor-pointer"
    >
      <span>{endpoint}</span>
      {copied ? (
        <Check className="w-3 h-3 text-[#34D399]" aria-hidden="true" />
      ) : (
        <Copy className="w-3 h-3 opacity-0 group-hover:opacity-75 transition-opacity" aria-hidden="true" />
      )}
    </button>
  );
}

function CompareRow({
  label,
  a,
  b,
  mono = false,
  winner = null,
}: {
  label: string;
  a: string;
  b: string;
  mono?: boolean;
  winner?: 'a' | 'b' | null;
}) {
  return (
    <tr className="hover:bg-white/[0.02] transition-colors">
      <td className="px-4 sm:px-5 py-3 text-[#6B7280]">{label}</td>
      <td
        className={`px-4 sm:px-5 py-3 ${mono ? 'font-mono tabular-nums' : ''} ${
          winner === 'a' ? 'text-[#34D399] font-semibold' : 'text-[#F1F5F9]'
        }`}
      >
        {a}
      </td>
      <td
        className={`px-4 sm:px-5 py-3 ${mono ? 'font-mono tabular-nums' : ''} ${
          winner === 'b' ? 'text-[#34D399] font-semibold' : 'text-[#F1F5F9]'
        }`}
      >
        {b}
      </td>
    </tr>
  );
}
