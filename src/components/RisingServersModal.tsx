import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronRight,
  Copy,
  Loader2,
  RefreshCw,
  Search,
  TrendingUp,
  Trophy,
  X,
} from 'lucide-react';
import type { GlobalOverview, MasterServerSummary, ServerListResponse } from '../types/cfx.ts';
import { formatRelativeTime } from '../lib/cfxUtils.ts';
import { apiUrl } from '../lib/api.ts';
import { ServerIcon } from './ServerIcon.tsx';
import { CountryFlag } from './CountryFlag.tsx';

interface RisingServersModalProps {
  open: boolean;
  onClose: () => void;
  overview: GlobalOverview | null;
  winterMode?: boolean;
  onInspectCode: (code: string) => void;
}

type RisingTab = 'players' | 'rising';

function computeRisingScore(s: MasterServerSummary): number {
  if (s.clients < 10) return -1;
  const fill = s.maxClients > 0 ? Math.min(1, s.clients / s.maxClients) : 0.3;
  return (s.clients * (fill + 0.35)) / Math.log10(Math.max(0, s.upvotePower) + 25);
}

function SnowCap({ idSuffix }: { idSuffix: string }) {
  const gradId = `snow-cap-${idSuffix}`;
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 320 28"
      preserveAspectRatio="none"
      className="pointer-events-none absolute -top-[3px] left-0 right-0 w-full h-[22px] z-20 drop-shadow-[0_3px_6px_rgba(0,0,0,0.45)]"
      fill="none"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="28" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="68%" stopColor="#E6F2F8" />
          <stop offset="100%" stopColor="#BDD4E2" />
        </linearGradient>
      </defs>
      <path
        d="M0 16 C0 8, 8 3, 22 4 C34 5, 42 9, 54 6 C68 2, 82 5, 96 10 C110 15, 122 8, 138 7 C154 6, 166 13, 182 9 C198 5, 212 10, 228 7 C246 4, 260 11, 276 8 C292 5, 306 5, 314 10 C318 12, 320 15, 320 18 C312 16, 304 18, 294 21 C282 24, 272 17, 258 20 C244 23, 232 16, 218 20 C204 24, 190 17, 176 20 C160 23, 148 16, 132 19 C116 22, 104 16, 90 20 C76 24, 62 17, 48 20 C34 23, 20 17, 8 20 C3 21, 0 19, 0 16 Z"
        fill={`url(#${gradId})`}
      />
    </svg>
  );
}

function Sparkline({
  points,
  fillPct,
  idSuffix,
}: {
  points: number[];
  fillPct: number;
  idSuffix: string;
}) {
  const gradId = `spark-${idSuffix}`;
  const hasRealSeries = points.length >= 2;

  const { linePath, areaPath } = useMemo(() => {
    const w = 120;
    const h = 44;
    const padY = 5;
    if (!hasRealSeries) {
      return { linePath: '', areaPath: '' };
    }
    const min = Math.min(...points);
    const max = Math.max(...points);
    const span = Math.max(1, max - min);
    const coords = points.map((v, i) => ({
      x: (i / (points.length - 1)) * w,
      y: h - padY - ((v - min) / span) * (h - padY * 2),
    }));
    let line = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
    for (let i = 1; i < coords.length; i += 1) {
      const prev = coords[i - 1];
      const curr = coords[i];
      const cx = (prev.x + curr.x) / 2;
      line += ` C ${cx.toFixed(1)} ${prev.y.toFixed(1)}, ${cx.toFixed(1)} ${curr.y.toFixed(1)}, ${curr.x.toFixed(1)} ${curr.y.toFixed(1)}`;
    }
    const area = `${line} L ${w} ${h} L 0 ${h} Z`;
    return { linePath: line, areaPath: area };
  }, [points, hasRealSeries]);

  if (!hasRealSeries) {
    // Honest live occupancy gauge when only 1 snapshot exists so far (never fabricate history)
    const clamped = Math.max(4, Math.min(100, fillPct));
    return (
      <div className="flex flex-col items-end gap-1.5 w-[108px] shrink-0">
        <span className="text-[11px] font-mono text-[#6EE7B7] tabular-nums">{clamped}% full</span>
        <div className="w-full h-2 rounded-full bg-white/[0.08] overflow-hidden">
          <div
            className="bar-grow-x h-full rounded-full bg-gradient-to-r from-[#059669] via-[#10B981] to-[#6EE7B7]"
            style={{ width: `${clamped}%` }}
          />
        </div>
      </div>
    );
  }

  return (
    <svg
      viewBox="0 0 120 44"
      className="w-[116px] h-[44px] shrink-0 overflow-visible"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#34D399" stopOpacity="0.34" />
          <stop offset="100%" stopColor="#10B981" stopOpacity="0.02" />
        </linearGradient>
      </defs>
      <path d={areaPath} fill={`url(#${gradId})`} />
      <path
        d={linePath}
        fill="none"
        stroke="#34D399"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function RisingServersModal({
  open,
  onClose,
  overview,
  winterMode = true,
  onInspectCode,
}: RisingServersModalProps) {
  const uid = useId().replace(/:/g, '');
  const scrollRef = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState<RisingTab>('rising');
  const [selectedCountry, setSelectedCountry] = useState<string>('ALL');
  const [query, setQuery] = useState('');
  const [countryQuery, setCountryQuery] = useState('');
  const [items, setItems] = useState<MasterServerSummary[]>([]);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const loadServers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        sort: tab,
        limit: '100',
        game: 'FiveM',
      });
      if (tab === 'players' && selectedCountry !== 'ALL') {
        params.set('country', selectedCountry);
      }
      const res = await fetch(apiUrl(`/api/servers?${params.toString()}`));
      if (!res.ok) {
        setError('Unable to load rising FiveM servers right now.');
        return;
      }
      const data = (await res.json()) as ServerListResponse;
      const onlyFiveM = (Array.isArray(data.items) ? data.items : []).filter(
        (s) => s.game === 'FiveM'
      );
      setItems(onlyFiveM);
      setUpdatedAt(data.updatedAt || null);
    } catch {
      setError('Could not connect to the live server directory.');
    } finally {
      setLoading(false);
    }
  }, [tab, selectedCountry]);

  useEffect(() => {
    if (!open) return;
    void loadServers();
  }, [open, loadServers]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, onClose]);

  const ranked = useMemo(() => {
    const q = query.trim().toLowerCase();
    let pool = items;
    if (q) {
      pool = pool.filter((s) =>
        `${s.hostname} ${s.code} ${s.countryName || ''} ${s.framework} ${s.endpoint || ''}`
          .toLowerCase()
          .includes(q)
      );
    }

    if (tab === 'rising') {
      const hasPositiveDeltas = pool.filter((s) => (s.deltaPlayers ?? 0) > 0).length >= 3;
      if (hasPositiveDeltas) {
        return [...pool].sort(
          (a, b) => (b.deltaPlayers ?? -999999) - (a.deltaPlayers ?? -999999) || b.clients - a.clients
        );
      }
      return [...pool].sort(
        (a, b) => computeRisingScore(b) - computeRisingScore(a) || b.clients - a.clients
      );
    }
    return [...pool].sort((a, b) => b.clients - a.clients || b.upvotePower - a.upvotePower);
  }, [items, query, tab]);

  const hasDeltas = useMemo(
    () => ranked.slice(0, 3).some((s) => typeof s.deltaPlayers === 'number' && s.deltaPlayers > 0),
    [ranked]
  );

  const podium = ranked.slice(0, 3);
  const rest = ranked.slice(3, 50);

  const countryList = useMemo(() => {
    const topMap = new Map((overview?.topCountries || []).map((c) => [c.iso2.toUpperCase(), c]));
    const source = overview?.allCountries || [];
    const q = countryQuery.trim().toLowerCase();
    return source
      .map((c) => ({
        ...c,
        topServer: topMap.get(c.iso2.toUpperCase())?.topServer || null,
      }))
      .filter((c) => {
        if (!q) return true;
        return `${c.name} ${c.iso2} ${c.topServer?.hostname || ''}`.toLowerCase().includes(q);
      });
  }, [overview, countryQuery]);

  const activeCountryMeta = useMemo(() => {
    if (selectedCountry === 'ALL') return null;
    return (
      overview?.allCountries.find((c) => c.iso2.toUpperCase() === selectedCountry.toUpperCase()) ||
      null
    );
  }, [overview, selectedCountry]);

  const handlePickCountry = (iso2: string) => {
    setSelectedCountry(iso2);
    scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const copyText = async (value: string, key: string) => {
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

  if (!open) return null;

  // Order podium visually: #2 (left) — #1 (center, elevated) — #3 (right)
  const podiumOrder =
    podium.length === 3
      ? [
          { server: podium[1], rank: 2 as const },
          { server: podium[0], rank: 1 as const },
          { server: podium[2], rank: 3 as const },
        ]
      : podium.map((server, i) => ({ server, rank: (i + 1) as 1 | 2 | 3 }));

  return (
    <div
      className="modal-backdrop-in fixed inset-0 z-50 bg-black/78 backdrop-blur-md flex items-center justify-center p-3 sm:p-6"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Rising FiveM servers"
    >
      <div
        className="modal-pop-in relative w-full max-w-5xl max-h-[90vh] flex flex-col bg-[#080B10] border border-white/[0.11] rounded-2xl shadow-[0_32px_96px_rgba(0,0,0,0.88)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Subtle emerald top specular hairline */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 inset-x-0 h-px bg-gradient-to-r from-transparent via-[#10B981]/60 to-transparent z-20"
        />

        {/* Close Button */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close rising servers"
          className="absolute top-4 right-4 z-30 inline-flex items-center justify-center w-9 h-9 rounded-full text-[#8E98A6] hover:text-white bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>

        <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto px-5 sm:px-8 py-7 sm:py-8 space-y-7">
          {/* Editorial Heading + Toggle */}
          <div className="space-y-4 pr-10">
            <div className="space-y-2">
              <h2 className="font-display text-3xl sm:text-4xl font-bold text-white tracking-tight">
                Rising servers
              </h2>
              <p className="text-sm text-[#9CA3AF] max-w-xl leading-relaxed">
                {tab === 'rising'
                  ? hasDeltas
                    ? 'Live FiveM player growth tracked between recent Cfx.re snapshots, highlighting breakout servers right now.'
                    : 'Fast-rising organic FiveM servers ranked by live players and occupancy relative to upvote boost.'
                  : 'Highest active player counts across the live FiveM network right now.'}
              </p>
              <div className="flex items-center gap-3 text-xs text-[#6B7280]">
                <span>
                  {updatedAt ? `Updated ${formatRelativeTime(updatedAt)}` : 'Live Cfx.re feed'}
                </span>
                <button
                  type="button"
                  onClick={() => void loadServers()}
                  disabled={loading}
                  className="inline-flex items-center gap-1 text-[#9CA3AF] hover:text-[#34D399] transition-colors cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw
                    className={`w-3 h-3 ${loading ? 'animate-spin text-[#34D399]' : ''}`}
                    aria-hidden="true"
                  />
                  <span>Refresh</span>
                </button>
              </div>
            </div>

            <div className="inline-flex items-center p-1 rounded-xl bg-[#0E1319] border border-white/[0.09]">
              <button
                type="button"
                onClick={() => setTab('players')}
                className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                  tab === 'players'
                    ? 'bg-[#1A222D] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]'
                    : 'text-[#8E98A6] hover:text-[#F3F4F6]'
                }`}
              >
                <Trophy className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Most played</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('rising');
                  setSelectedCountry('ALL');
                }}
                className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                  tab === 'rising'
                    ? 'bg-[#1A222D] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]'
                    : 'text-[#8E98A6] hover:text-[#F3F4F6]'
                }`}
              >
                <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Rising</span>
              </button>
            </div>
          </div>

          {loading && items.length === 0 ? (
            <div className="py-20 flex flex-col items-center justify-center gap-3 text-xs text-[#8E98A6]">
              <Loader2 className="w-6 h-6 text-[#10B981] animate-spin" aria-hidden="true" />
              <span>Loading live FiveM rankings...</span>
            </div>
          ) : error ? (
            <div className="py-16 text-center space-y-2">
              <p className="text-sm font-medium text-rose-300">{error}</p>
              <button
                type="button"
                onClick={() => void loadServers()}
                className="text-xs font-medium text-[#34D399] hover:text-[#6EE7B7] underline cursor-pointer"
              >
                Retry
              </button>
            </div>
          ) : (
            <div key={`${tab}-${selectedCountry}`} className="modal-pane-in space-y-6">
              {/* Section header + inline search / active country reset */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  {tab === 'players' && activeCountryMeta ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setSelectedCountry('ALL')}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.09] text-xs text-[#D1D5DB] hover:text-white transition-colors cursor-pointer shrink-0"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>All countries</span>
                      </button>
                      <h3 className="font-display text-lg font-bold text-white inline-flex items-center gap-2 truncate">
                        <CountryFlag iso2={activeCountryMeta.iso2} size="sm" />
                        <span className="truncate">{activeCountryMeta.name}</span>
                      </h3>
                    </>
                  ) : (
                    <h3 className="font-display text-lg font-bold text-white">
                      {tab === 'rising' ? 'Growing fastest' : 'Top played worldwide'}
                    </h3>
                  )}
                </div>

                {tab === 'rising' && (
                  <div className="relative w-full sm:w-64">
                    <Search
                      className="w-3.5 h-3.5 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Filter FiveM servers..."
                      aria-label="Filter rising FiveM servers"
                      className="w-full h-9 pl-8 pr-3 rounded-lg bg-[#10151C] border border-white/[0.08] text-xs text-[#F3F4F6] placeholder-[#6B7280] focus:outline-none focus:border-[#10B981]/70"
                    />
                  </div>
                )}
              </div>

              {ranked.length === 0 ? (
                <div className="py-14 text-center text-xs text-[#8E98A6] rounded-xl border border-white/[0.07] bg-[#0D1218]">
                  No FiveM servers matched your search.
                </div>
              ) : (
                <>
                  {/* 3-Card Podium Showcase (#2 Left · #1 Center Elevated · #3 Right) */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 md:items-end pt-3">
                    {podiumOrder.map(({ server: srv, rank }) => {
                      const fillPct =
                        srv.maxClients > 0
                          ? Math.min(100, Math.round((srv.clients / srv.maxClients) * 100))
                          : 0;
                      const showDelta =
                        tab === 'rising' &&
                        typeof srv.deltaPlayers === 'number' &&
                        srv.deltaPlayers > 0 &&
                        typeof srv.previousClients === 'number';

                      const cardBorder =
                        rank === 1
                          ? 'border-[#F59E0B]/35 hover:border-[#FACC15]/55'
                          : rank === 2
                            ? 'border-[#10B981]/30 hover:border-[#34D399]/50'
                            : 'border-[#C08457]/30 hover:border-[#D98A54]/50';

                      const rankColor =
                        rank === 1
                          ? 'text-[#FACC15]'
                          : rank === 2
                            ? 'text-[#E2E8F0]'
                            : 'text-[#D98A54]';

                      const tintBg =
                        rank === 1
                          ? 'from-[#2A2213]/92 via-[#12161D]/92 to-[#0C1016]/96'
                          : rank === 2
                            ? 'from-[#0D231C]/92 via-[#0F161A]/92 to-[#0C1016]/96'
                            : 'from-[#231A12]/92 via-[#12161C]/92 to-[#0C1016]/96';

                      return (
                        <div
                          key={srv.code}
                          role="button"
                          tabIndex={0}
                          onClick={() => {
                            onInspectCode(srv.code);
                            onClose();
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              onInspectCode(srv.code);
                              onClose();
                            }
                          }}
                          className={`group relative rounded-2xl border ${cardBorder} transition-all duration-300 cursor-pointer flex flex-col justify-between p-5 overflow-visible shadow-[0_20px_54px_rgba(0,0,0,0.55)] hover:-translate-y-1 ${
                            rank === 1 ? 'md:min-h-[252px] md:order-2' : rank === 2 ? 'md:min-h-[218px] md:order-1' : 'md:min-h-[212px] md:order-3'
                          }`}
                        >
                          {/* Clipped ambient blurred server icon backdrop */}
                          <div className="absolute inset-0 rounded-2xl overflow-hidden pointer-events-none">
                            {srv.iconUrl && (
                              <img
                                src={srv.iconUrl}
                                alt=""
                                aria-hidden="true"
                                className="absolute inset-0 w-full h-full object-cover opacity-22 blur-xl scale-125"
                              />
                            )}
                            <div
                              className={`absolute inset-0 bg-gradient-to-br ${tintBg}`}
                            />
                          </div>

                          {/* Sculpted snow cap matching the holiday theme */}
                          {winterMode && <SnowCap idSuffix={`${uid}-${rank}`} />}

                          {/* Card Top: Server Icon + Name + Country + Big Rank */}
                          <div className="relative z-10 flex items-start justify-between gap-3">
                            <div className="flex items-start gap-3 min-w-0">
                              <ServerIcon src={srv.iconUrl} name={srv.hostname} size="md" />
                              <div className="min-w-0">
                                <h4 className="font-display text-sm sm:text-[15px] font-bold text-white leading-snug line-clamp-2 group-hover:text-[#A7F3D0] transition-colors">
                                  {srv.hostname}
                                </h4>
                                <p className="mt-1 inline-flex items-center gap-1.5 text-xs text-[#9CA3AF]">
                                  {srv.countryCode && (
                                    <CountryFlag iso2={srv.countryCode} size="xs" />
                                  )}
                                  <span className="truncate">
                                    {srv.countryName || srv.locale || 'Global'}
                                  </span>
                                </p>
                              </div>
                            </div>
                            <span
                              className={`font-display text-4xl font-bold leading-none tabular-nums shrink-0 ${rankColor}`}
                            >
                              {rank}
                            </span>
                          </div>

                          {/* Card Bottom: Emerald Stat + Sparkline / Live Fill */}
                          <div className="relative z-10 flex items-end justify-between gap-3 mt-6">
                            <div className="min-w-0 space-y-1">
                              <p className="font-display text-2xl sm:text-[26px] font-bold text-[#34D399] leading-none tabular-nums tracking-tight">
                                <span className="text-sm align-middle mr-1">▲</span>
                                {showDelta
                                  ? `+${srv.deltaPlayers!.toLocaleString()}`
                                  : srv.clients.toLocaleString()}
                              </p>
                              <p className="text-[11px] text-[#9CA3AF] leading-snug tabular-nums">
                                {showDelta ? (
                                  <>
                                    players · {srv.previousClients!.toLocaleString()} →{' '}
                                    {srv.clients.toLocaleString()}
                                    {typeof srv.deltaPct === 'number'
                                      ? ` · ${srv.deltaPct >= 0 ? '+' : ''}${srv.deltaPct}%`
                                      : ''}
                                  </>
                                ) : (
                                  <>
                                    players · {srv.maxClients.toLocaleString()} slots
                                    {srv.upvotePower > 0
                                      ? ` · ${srv.upvotePower.toLocaleString()} votes`
                                      : ''}
                                  </>
                                )}
                              </p>
                            </div>

                            <Sparkline
                              points={srv.history || []}
                              fillPct={fillPct}
                              idSuffix={`${uid}-${rank}`}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Below Podium: Countries explorer on Most played · #4+ list on Rising */}
                  {tab === 'players' ? (
                    <div className="space-y-4 pt-2">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <h3 className="font-display text-lg font-bold text-white">
                            Most played by country
                          </h3>
                          <p className="text-xs text-[#7D8794] mt-0.5">
                            Click any country to see its top 3 most played FiveM servers.
                          </p>
                        </div>
                        <div className="relative w-full sm:w-64">
                          <Search
                            className="w-3.5 h-3.5 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                            aria-hidden="true"
                          />
                          <input
                            type="text"
                            value={countryQuery}
                            onChange={(e) => setCountryQuery(e.target.value)}
                            placeholder="Search country or flag..."
                            aria-label="Search countries"
                            className="w-full h-9 pl-8 pr-3 rounded-lg bg-[#10151C] border border-white/[0.08] text-xs text-[#F3F4F6] placeholder-[#6B7280] focus:outline-none focus:border-[#10B981]/70"
                          />
                        </div>
                      </div>

                      {countryList.length === 0 ? (
                        <div className="py-12 text-center text-xs text-[#8E98A6] rounded-xl border border-white/[0.07] bg-[#0D1218]">
                          No countries matched your search.
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                          {countryList.map((country) => {
                            const isSelected =
                              selectedCountry.toUpperCase() === country.iso2.toUpperCase();
                            return (
                              <button
                                key={country.iso2}
                                type="button"
                                onClick={() => handlePickCountry(country.iso2)}
                                className={`group flex flex-col gap-2.5 p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                                  isSelected
                                    ? 'bg-[#10B981]/14 border-[#10B981]/50 shadow-[0_0_24px_rgba(16,185,129,0.12)]'
                                    : 'bg-[#0C1016] border-white/[0.07] hover:bg-[#11171F] hover:border-[#10B981]/35'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2 w-full">
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <CountryFlag iso2={country.iso2} size="sm" />
                                    <span className="text-sm font-semibold text-[#F3F4F6] group-hover:text-white truncate">
                                      {country.name}
                                    </span>
                                  </div>
                                  <ChevronRight
                                    className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                                      isSelected
                                        ? 'text-[#34D399]'
                                        : 'text-[#6B7280] group-hover:text-[#34D399] group-hover:translate-x-0.5'
                                    }`}
                                    aria-hidden="true"
                                  />
                                </div>

                                <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-[#7D8794]">
                                  <span>
                                    <span className="text-[#34D399] font-semibold">
                                      {country.players.toLocaleString()}
                                    </span>{' '}
                                    players
                                  </span>
                                  <span>{country.servers.toLocaleString()} servers</span>
                                </div>

                                {country.topServer && (
                                  <div className="pt-2 border-t border-white/[0.06] flex items-center gap-2 min-w-0 w-full">
                                    <ServerIcon
                                      src={country.topServer.iconUrl}
                                      name={country.topServer.hostname}
                                      size="sm"
                                    />
                                    <div className="min-w-0 flex-1">
                                      <p className="text-[11px] font-medium text-[#D1D5DB] truncate">
                                        {country.topServer.hostname}
                                      </p>
                                      <p className="text-[10px] font-mono text-[#6B7280] tabular-nums">
                                        #1 · {country.topServer.clients.toLocaleString()} online
                                      </p>
                                    </div>
                                  </div>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ) : (
                    rest.length > 0 && (
                      <div className="rounded-2xl border border-white/[0.08] bg-[#0C1016] overflow-hidden divide-y divide-white/[0.05]">
                        {rest.map((srv, idx) => {
                          const rank = idx + 4;
                          const fillPct =
                            srv.maxClients > 0
                              ? Math.min(100, Math.round((srv.clients / srv.maxClients) * 100))
                              : 0;
                          const copyTarget = srv.endpoint || `connect cfx.re/join/${srv.code}`;
                          const isCopied = copiedKey === srv.code;
                          const positiveDelta =
                            typeof srv.deltaPlayers === 'number' && srv.deltaPlayers > 0;
                          return (
                            <div
                              key={srv.code}
                              role="button"
                              tabIndex={0}
                              onClick={() => {
                                onInspectCode(srv.code);
                                onClose();
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  onInspectCode(srv.code);
                                  onClose();
                                }
                              }}
                              className="group px-4 sm:px-5 py-3 flex items-center justify-between gap-4 hover:bg-white/[0.035] transition-colors cursor-pointer"
                            >
                              <div className="flex items-center gap-3 min-w-0 flex-1">
                                <span className="w-6 text-xs font-mono text-[#6B7280] tabular-nums shrink-0">
                                  {rank}
                                </span>
                                <ServerIcon src={srv.iconUrl} name={srv.hostname} size="sm" />
                                <div className="min-w-0 flex-1">
                                  <p className="text-sm font-medium text-[#F3F4F6] group-hover:text-white truncate">
                                    {srv.hostname}
                                  </p>
                                  <div className="mt-0.5 flex items-center gap-2 text-[11px] font-mono text-[#6B7280] truncate">
                                    <span>{srv.code}</span>
                                    {srv.countryCode && (
                                      <>
                                        <span aria-hidden="true">·</span>
                                        <span className="font-sans inline-flex items-center gap-1">
                                          <CountryFlag iso2={srv.countryCode} size="xs" />
                                          <span>{srv.countryName || srv.countryCode}</span>
                                        </span>
                                      </>
                                    )}
                                    {srv.endpoint && (
                                      <>
                                        <span className="hidden md:inline" aria-hidden="true">
                                          ·
                                        </span>
                                        <span className="hidden md:inline truncate text-[#7D8794]">
                                          {srv.endpoint}
                                        </span>
                                      </>
                                    )}
                                  </div>
                                </div>
                              </div>

                              <div className="flex items-center gap-3 sm:gap-5 shrink-0">
                                <div className="hidden sm:flex flex-col items-end w-16 tabular-nums">
                                  <span className="text-xs font-mono text-[#9CA3AF]">
                                    {srv.upvotePower > 0 ? srv.upvotePower.toLocaleString() : '—'}
                                  </span>
                                  <span className="text-[10px] text-[#6B7280]">votes</span>
                                </div>

                                <div className="flex flex-col items-end gap-1 w-24 sm:w-28">
                                  <span className="text-xs font-mono tabular-nums">
                                    {positiveDelta ? (
                                      <span className="text-[#34D399] font-semibold">
                                        ▲ +{srv.deltaPlayers!.toLocaleString()}
                                      </span>
                                    ) : (
                                      <>
                                        <span className="text-[#F3F4F6] font-semibold">
                                          {srv.clients.toLocaleString()}
                                        </span>
                                        <span className="text-[#6B7280]">
                                          /{srv.maxClients.toLocaleString()}
                                        </span>
                                      </>
                                    )}
                                  </span>
                                  <div className="w-full h-1 bg-white/[0.08] rounded-full overflow-hidden">
                                    <div
                                      className="h-full rounded-full bg-[#10B981]"
                                      style={{ width: `${Math.max(4, fillPct)}%` }}
                                    />
                                  </div>
                                </div>

                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void copyText(copyTarget, srv.code);
                                  }}
                                  aria-label={`Copy ${copyTarget}`}
                                  title={srv.endpoint ? 'Copy IP:Port' : 'Copy F8 connect'}
                                  className="opacity-70 sm:opacity-0 group-hover:opacity-100 focus-visible:opacity-100 inline-flex items-center justify-center w-7 h-7 rounded-lg bg-white/[0.04] hover:bg-[#10B981]/15 border border-white/[0.08] hover:border-[#10B981]/40 text-[#9CA3AF] hover:text-[#34D399] transition-all cursor-pointer"
                                >
                                  {isCopied ? (
                                    <Check className="w-3.5 h-3.5 text-[#34D399]" aria-hidden="true" />
                                  ) : (
                                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                                  )}
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
