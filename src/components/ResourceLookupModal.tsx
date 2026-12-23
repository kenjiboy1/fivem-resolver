import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { GlobalOverview, ResolvedServer } from '../types/cfx.ts';
import { ResourcesView } from './ResourcesView.tsx';

interface ResourceLookupModalProps {
  open: boolean;
  onClose: () => void;
  servers: ResolvedServer[];
  overview: GlobalOverview | null;
  onSelectServer: (server: ResolvedServer) => void;
  onResolveServer: (code: string) => Promise<ResolvedServer | null>;
}

export function ResourceLookupModal({
  open,
  onClose,
  servers,
  overview,
  onSelectServer,
  onResolveServer,
}: ResourceLookupModalProps) {
  const [mode, setMode] = useState<'by-server' | 'all-scripts'>('by-server');

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const uniqueScriptCount = new Set(servers.flatMap((s) => s.resources)).size;

  return (
    <div
      className="modal-backdrop-in fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/80 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Resource index"
      onClick={onClose}
    >
      <div
        className="modal-pop-in relative w-full max-w-5xl h-[86vh] max-h-[820px] flex flex-col rounded-2xl bg-[#0B0F14] border border-white/[0.1] overflow-hidden shadow-[0_28px_90px_rgba(0,0,0,0.8),inset_0_1px_0_rgba(255,255,255,0.08)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 inset-x-0 h-px bg-gradient-to-r from-transparent via-[#10B981]/55 to-transparent"
        />
        {/* Clean single header bar */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-white/[0.08] bg-[#0D1218]">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[#F3F4F6] tracking-tight">
              Resource Index
            </h2>
            <p className="text-xs text-[#7D8794] tabular-nums truncate">
              {servers.length > 0
                ? `${uniqueScriptCount.toLocaleString()} scripts indexed across ${servers.length.toLocaleString()} inspected server${servers.length === 1 ? '' : 's'}`
                : 'Select any live server to view all of its resources'}
              {overview ? ` · ${overview.totalServers.toLocaleString()} live` : ''}
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <div className="inline-flex items-center p-0.5 rounded-lg bg-[#080B0F] border border-white/[0.08]">
              <button
                type="button"
                onClick={() => setMode('by-server')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  mode === 'by-server'
                    ? 'bg-[#10B981]/18 text-[#6EE7B7]'
                    : 'text-[#8E98A6] hover:text-[#F3F4F6]'
                }`}
              >
                By server
              </button>
              <button
                type="button"
                onClick={() => setMode('all-scripts')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  mode === 'all-scripts'
                    ? 'bg-[#10B981]/18 text-[#6EE7B7]'
                    : 'text-[#8E98A6] hover:text-[#F3F4F6]'
                }`}
              >
                All scripts
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close resource index"
              className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-[#8E98A6] hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Full-height body */}
        <div className="flex-1 min-h-0 flex flex-col">
          <ResourcesView
            mode={mode}
            servers={servers}
            overview={overview}
            onResolveServer={onResolveServer}
            onSelectServer={(srv) => {
              onSelectServer(srv);
              onClose();
            }}
          />
        </div>
      </div>
    </div>
  );
}
