import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Clock, Globe, Loader2, Search, X } from 'lucide-react';
import type { GlobalOverview, MasterServerSummary, ResolvedServer, ServerListResponse } from '../types/cfx.ts';
import { apiUrl } from '../lib/api.ts';
import { ServerIcon } from './ServerIcon.tsx';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  overview: GlobalOverview | null;
  history: ResolvedServer[];
  onInspectCode: (code: string) => void;
  onFilterCountry: (iso2: string) => void;
  onFilterFramework: (fw: string) => void;
  onResolveDirect: (input: string) => void;
}

export function CommandPalette({
  open,
  onClose,
  overview,
  history,
  onInspectCode,
  onFilterCountry,
  onFilterFramework,
  onResolveDirect,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<MasterServerSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setResults([]);
    const t = window.setTimeout(() => inputRef.current?.focus(), 40);
    return () => window.clearTimeout(t);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    const t = window.setTimeout(async () => {
      try {
        const res = await fetch(
          apiUrl(`/api/servers?q=${encodeURIComponent(trimmed)}&sort=players&limit=10`),
          { signal: controller.signal }
        );
        if (!res.ok) return;
        const data = (await res.json()) as ServerListResponse;
        setResults(data.items.slice(0, 8));
      } catch {
        // Ignore abort errors
      } finally {
        setLoading(false);
      }
    }, 150);

    return () => {
      window.clearTimeout(t);
      controller.abort();
    };
  }, [query, open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const trimmed = query.trim();
  const looksDirect =
    /^[a-z0-9]{4,12}$/i.test(trimmed) ||
    /cfx\.re|servers\.fivem\.net|connect\s+/i.test(trimmed) ||
    /\d+\.\d+\.\d+\.\d+|:[0-9]{2,5}$/.test(trimmed);

  return (
    <div
      className="modal-backdrop-in fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-black/78 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Quick search"
      onClick={onClose}
    >
      <div
        className="modal-pop-in relative w-full max-w-2xl rounded-2xl bg-[#0B0F14] border border-white/[0.1] overflow-hidden shadow-[0_30px_90px_rgba(0,0,0,0.78),inset_0_1px_0_rgba(255,255,255,0.08)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 inset-x-0 h-px bg-gradient-to-r from-transparent via-[#10B981]/55 to-transparent"
        />
        <div className="flex items-center gap-3 px-4 h-14 border-b border-[#1E242D]">
          <Search className="w-4 h-4 text-[#64748B] shrink-0" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && trimmed) {
                e.preventDefault();
                if (looksDirect) {
                  onResolveDirect(trimmed);
                  onClose();
                } else if (results[0]) {
                  onInspectCode(results[0].code);
                  onClose();
                }
              }
            }}
            placeholder="Jump to any server, code, IP:port, country, or framework..."
            className="flex-1 bg-transparent text-sm text-[#F1F5F9] placeholder-[#64748B] focus:outline-none"
          />
          {loading && <Loader2 className="w-4 h-4 text-[#10B981] animate-spin shrink-0" aria-hidden="true" />}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quick search"
            className="p-1.5 rounded-md text-[#6B7280] hover:text-[#F3F4F6] hover:bg-[#1E242D] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-2 space-y-2">
          {trimmed ? (
            <>
              {looksDirect && (
                <button
                  type="button"
                  onClick={() => {
                    onResolveDirect(trimmed);
                    onClose();
                  }}
                  className="w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl bg-[#10B981]/10 hover:bg-[#10B981]/18 border border-[#10B981]/30 text-left transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#6EE7B7] truncate">
                      Resolve directly: <span className="font-mono text-[#F3F4F6]">{trimmed}</span>
                    </p>
                    <p className="text-[11px] text-[#9CA3AF]">
                      Fetch live endpoint, hosting ISP, players, and full resource list
                    </p>
                  </div>
                  <ArrowRight className="w-4 h-4 text-[#10B981] shrink-0" aria-hidden="true" />
                </button>
              )}

              {results.length > 0 ? (
                <div className="divide-y divide-[#1E242D]/60">
                  {results.map((srv) => (
                    <button
                      key={srv.code}
                      type="button"
                      onClick={() => {
                        onInspectCode(srv.code);
                        onClose();
                      }}
                      className="w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg hover:bg-[#161C24] transition-colors text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <ServerIcon src={srv.iconUrl} name={srv.hostname} size="sm" />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[#F1F5F9] truncate">{srv.hostname}</p>
                          <p className="text-xs text-[#64748B] font-mono truncate">
                            {srv.game} · {srv.code} · {srv.endpoint || 'Proxy'}
                          </p>
                        </div>
                      </div>
                      <span className="text-xs font-mono text-[#CBD5E1] shrink-0 tabular-nums">
                        {srv.clients.toLocaleString()} online
                      </span>
                    </button>
                  ))}
                </div>
              ) : (
                !loading && !looksDirect && (
                  <p className="py-8 text-center text-xs text-[#94A3B8]">
                    No live servers matched &ldquo;{trimmed}&rdquo;.
                  </p>
                )
              )}
            </>
          ) : (
            <div className="space-y-4 p-2">
              {history.length > 0 && (
                <div className="space-y-1">
                  <p className="px-2 pb-1 text-[11px] font-medium text-[#64748B] flex items-center gap-1.5">
                    <Clock className="w-3 h-3" aria-hidden="true" />
                    <span>Recently inspected</span>
                  </p>
                  {history.slice(0, 4).map((srv) => (
                    <button
                      key={srv.code}
                      type="button"
                      onClick={() => {
                        onInspectCode(srv.code);
                        onClose();
                      }}
                      className="w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-lg hover:bg-[#161C24] text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <ServerIcon src={srv.iconUrl} name={srv.hostnameClean} size="sm" />
                        <span className="text-xs font-medium text-[#F1F5F9] truncate">
                          {srv.hostnameClean}
                        </span>
                      </div>
                      <span className="text-xs font-mono text-[#64748B] shrink-0 tabular-nums">
                        {srv.code}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {overview && overview.topCountries.length > 0 && (
                <div className="space-y-1.5">
                  <p className="px-2 text-[11px] font-medium text-[#64748B] flex items-center gap-1.5">
                    <Globe className="w-3 h-3" aria-hidden="true" />
                    <span>Top active regions</span>
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 px-1">
                    {overview.topCountries.slice(0, 6).map((c) => (
                      <button
                        key={c.iso2}
                        type="button"
                        onClick={() => {
                          onFilterCountry(c.iso2);
                          onClose();
                        }}
                        className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-[#0C0F14] hover:bg-[#161C24] border border-[#1E242D] text-xs cursor-pointer transition-colors"
                      >
                        <span className="text-[#F3F4F6] truncate">{c.name}</span>
                        <span className="font-mono text-[#9CA3AF] shrink-0 tabular-nums">
                          {c.players.toLocaleString()}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {overview && overview.frameworkStats.length > 0 && (
                <div className="space-y-1.5">
                  <p className="px-2 text-[11px] font-medium text-[#6B7280]">Browse by framework</p>
                  <div className="flex flex-wrap gap-2 px-2">
                    {overview.frameworkStats.map((fw) => (
                      <button
                        key={fw.name}
                        type="button"
                        onClick={() => {
                          onFilterFramework(fw.name);
                          onClose();
                        }}
                        className="px-3 py-1.5 text-xs font-medium rounded-lg bg-[#141920] hover:bg-[#1C232D] border border-[#1E242D] text-[#D1D5DB] hover:text-[#F3F4F6] cursor-pointer transition-colors"
                      >
                        {fw.name} ({fw.count.toLocaleString()})
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="px-4 py-2.5 border-t border-[#1E242D] bg-[#0C0F14] flex items-center justify-between text-[11px] text-[#6B7280]">
          <span>Search covers all {overview ? overview.totalServers.toLocaleString() : 'live'} FiveM servers</span>
          <span className="font-mono">Esc to close</span>
        </div>
      </div>
    </div>
  );
}
