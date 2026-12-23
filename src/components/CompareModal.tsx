import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { GlobalOverview, ResolvedServer } from '../types/cfx.ts';
import { CompareView } from './CompareView.tsx';

interface CompareModalProps {
  open: boolean;
  onClose: () => void;
  servers: ResolvedServer[];
  overview: GlobalOverview | null;
  initialLeft: ResolvedServer | null;
  onResolveForCompare: (input: string) => Promise<ResolvedServer | null>;
}

export function CompareModal({
  open,
  onClose,
  servers,
  overview,
  initialLeft,
  onResolveForCompare,
}: CompareModalProps) {
  const [subtitle, setSubtitle] = useState('Compare hosting, flags, players, and script overlap side by side');

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="modal-backdrop-in fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/80 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Compare servers"
      onClick={onClose}
    >
      <div
        className="modal-pop-in relative w-full max-w-5xl max-h-[88vh] flex flex-col rounded-2xl bg-[#0B0F14] border border-white/[0.1] overflow-hidden shadow-[0_28px_90px_rgba(0,0,0,0.8),inset_0_1px_0_rgba(255,255,255,0.08)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 inset-x-0 h-px bg-gradient-to-r from-transparent via-[#10B981]/55 to-transparent"
        />

        {/* Sleek single header bar */}
        <div className="shrink-0 flex items-center justify-between gap-4 px-5 py-3.5 border-b border-white/[0.08] bg-[#0D1218]">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[#F3F4F6] tracking-tight">
              Compare Servers
            </h2>
            <p className="text-xs text-[#7D8794] truncate">{subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close compare view"
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-[#8E98A6] hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 min-h-0 p-5 sm:p-6 overflow-y-auto">
          <CompareView
            servers={servers}
            overview={overview}
            initialLeft={initialLeft}
            onResolveForCompare={onResolveForCompare}
            onSummaryChange={setSubtitle}
          />
        </div>
      </div>
    </div>
  );
}
