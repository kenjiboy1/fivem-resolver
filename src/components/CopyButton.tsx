import { useState } from 'react';
import { Check, Copy } from 'lucide-react';

interface CopyButtonProps {
  text: string;
  label?: string;
  copiedLabel?: string;
  variant?: 'default' | 'subtle' | 'primary';
  className?: string;
}

export function CopyButton({
  text,
  label = 'Copy',
  copiedLabel = 'Copied',
  variant = 'default',
  className = '',
}: CopyButtonProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      textarea.remove();
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  const base =
    variant === 'primary'
      ? 'bg-[#10B981] hover:bg-[#059669] text-[#05140E] border border-transparent font-semibold'
      : variant === 'subtle'
        ? 'bg-transparent hover:bg-[#1E242D] text-[#9CA3AF] hover:text-[#F3F4F6] border border-transparent'
        : 'bg-[#141920] hover:bg-[#1C232D] text-[#F3F4F6] border border-[#2A3340]';

  const activeLabel = copied ? copiedLabel : label;

  return (
    <button
      type="button"
      onClick={handleCopy}
      aria-label={activeLabel || 'Copy to clipboard'}
      className={`inline-flex items-center ${activeLabel ? 'gap-1.5 px-3 py-1.5' : 'p-1.5'} text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981] ${base} ${className}`}
    >
      {copied ? (
        <Check
          className={`w-3.5 h-3.5 ${variant === 'primary' ? 'text-[#05140E]' : 'text-[#34D399]'}`}
          aria-hidden="true"
        />
      ) : (
        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
      )}
      {activeLabel && <span>{activeLabel}</span>}
    </button>
  );
}
