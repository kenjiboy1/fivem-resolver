import { X } from 'lucide-react';
import type { ResolvedServer } from '../types/cfx.ts';
import { CompareView } from './CompareView.tsx';

interface CompareModalProps {
  open: boolean;
  onClose: () => void;
  servers: ResolvedServer[];
  initialLeft: ResolvedServer | null;
  onResolveForCompare: (input: string) => Promise<ResolvedServer | null>;
}

export function CompareModal({
  open,
  onClose,
  servers,
  initialLeft,
  onResolveForCompare,
}: CompareModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Compare servers"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl max-h-[88vh] flex flex-col rounded-2xl bg-[#10141A] border border-[#1E242D] overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-end px-5 py-3 border-b border-[#1E242D]">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close compare view"
            className="p-1.5 rounded-lg text-[#9CA3AF] hover:text-[#F3F4F6] hover:bg-[#1E242D] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-6 overflow-y-auto">
          <CompareView
            servers={servers}
            initialLeft={initialLeft}
            onResolveForCompare={onResolveForCompare}
          />
        </div>
      </div>
    </div>
  );
}
