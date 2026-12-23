import { useId } from 'react';

interface BrandLogoProps {
  compact?: boolean;
  size?: number;
  className?: string;
  festive?: boolean;
}

export function BrandLogo({
  compact = false,
  size = 36,
  className = '',
  festive = false,
}: BrandLogoProps) {
  const uid = useId().replace(/:/g, '');
  const maskId = `fr-lens-cut-${uid}`;
  const rGradId = `fr-ribbon-r-${uid}`;
  const fGradId = `fr-ribbon-f-${uid}`;
  const hatGradId = `fr-santa-hat-${uid}`;

  return (
    <span className={`group/brand inline-flex items-center gap-2.5 select-none ${className}`}>
      <span className="relative inline-flex shrink-0 transition-transform duration-300 ease-out group-hover/brand:scale-[1.06] group-hover/brand:-translate-y-[1px]">
        {/* Soft hover aura behind mark */}
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute -inset-1.5 rounded-full blur-md opacity-0 group-hover/brand:opacity-100 transition-opacity duration-300 ${
            festive
              ? 'bg-gradient-to-tr from-[#10B981]/35 via-[#FDE68A]/20 to-[#EF4444]/20'
              : 'bg-[#10B981]/30'
          }`}
        />
        <svg
          width={compact ? 28 : size}
          height={compact ? 28 : size}
          viewBox="0 0 64 64"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
          className="relative shrink-0"
        >
          <defs>
            <linearGradient id={rGradId} x1="8" y1="10" x2="52" y2="48" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="100%" stopColor="#DCE3EC" />
            </linearGradient>
            <linearGradient id={fGradId} x1="8" y1="22" x2="40" y2="50" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#6EE7B7" />
              <stop offset="55%" stopColor="#10B981" />
              <stop offset="100%" stopColor="#059669" />
            </linearGradient>

            {/* Clean dark crescent separating the magnifying glass from the R leg */}
            <mask id={maskId}>
              <rect x="0" y="0" width="64" height="64" fill="white" />
              <circle cx="47.2" cy="46.4" r="9.7" fill="black" />
            </mask>
          </defs>

          {/* Smooth rounded interlocking "R" outer ribbon (white) */}
          <g mask={`url(#${maskId})`}>
            {/* Concentric top-left sweeping blade */}
            <path
              d="M 8.3 10.1 H 23.3 V 17.9 A 18.3 18.3 0 0 0 8.3 25.72 Z"
              fill={`url(#${rGradId})`}
            />
            {/* Continuous top bar + semicircular bowl + inner bar */}
            <path
              d="M 22.8 14.0 H 36.8 A 11.1 11.1 0 0 1 36.8 36.2 H 30.5"
              stroke={`url(#${rGradId})`}
              strokeWidth="7.8"
              strokeLinecap="round"
              fill="none"
            />
            {/* Flat bridge seam joining blade cleanly into R top bar */}
            <rect x="22.4" y="10.1" width="4.0" height="7.8" fill={`url(#${rGradId})`} />

            {/* Diagonal "R" leg driving smoothly toward the search pictogram */}
            <path
              d="M 35.0 34.8 L 46.0 45.8"
              stroke={`url(#${rGradId})`}
              strokeWidth="7.8"
              strokeLinecap="butt"
            />
          </g>

          {/* Smooth rounded nested "F" ribbon (emerald) with uniform negative-space channels */}
          <g>
            {/* Upper horizontal arm curving concentrically down into vertical spine */}
            <path
              d="M 36.8 25.1 H 23.3 A 11.1 11.1 0 0 0 12.2 36.2 V 45.4"
              stroke={`url(#${fGradId})`}
              strokeWidth="7.8"
              strokeLinecap="round"
              fill="none"
            />
            {/* Clean flat base anchoring the F vertical spine */}
            <rect x="8.3" y="42.5" width="7.8" height="6.8" rx="1.2" fill={`url(#${fGradId})`} />
            {/* F middle crossbar with clean gap before R inner bar */}
            <path
              d="M 12.2 36.2 H 18.8"
              stroke={`url(#${fGradId})`}
              strokeWidth="7.8"
              strokeLinecap="round"
              fill="none"
            />
          </g>

          {/* Exact magnifying glass pictogram (thick hollow ring + narrow neck + stepped rounded handle) */}
          <g transform="translate(47.2, 46.4) rotate(45)">
            <circle
              cx="0"
              cy="0"
              r="5.8"
              stroke="#F3F4F6"
              strokeWidth="2.9"
              fill="none"
            />
            <rect
              x="6.6"
              y="-1.45"
              width="2.7"
              height="2.9"
              fill="#F3F4F6"
            />
            <rect
              x="8.9"
              y="-2.4"
              width="8.2"
              height="4.8"
              rx="1.8"
              fill="#F3F4F6"
            />
          </g>
        </svg>

        {festive && (
          <svg
            viewBox="0 0 36 28"
            aria-hidden="true"
            className="pointer-events-none absolute -top-2 -left-1.5 w-6 h-5 -rotate-[18deg] origin-[45%_88%] transition-transform duration-300 ease-out group-hover/brand:-rotate-[10deg] group-hover/brand:-translate-y-0.5 drop-shadow-[0_2px_6px_rgba(0,0,0,0.65)]"
            fill="none"
          >
            <defs>
              <linearGradient id={hatGradId} x1="4" y1="2" x2="26" y2="20" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#EF4444" />
                <stop offset="65%" stopColor="#DC2626" />
                <stop offset="100%" stopColor="#991B1B" />
              </linearGradient>
            </defs>
            {/* Velvet crimson cap curving softly to the side */}
            <path
              d="M5 19 C7 7, 17 1, 29 8 C26 11, 24 14, 24 19 Z"
              fill={`url(#${hatGradId})`}
            />
            {/* Soft curved brim highlight */}
            <path
              d="M9 14 C12 7, 19 4, 25 8"
              stroke="rgba(255,255,255,0.22)"
              strokeWidth="1.2"
              strokeLinecap="round"
            />
            {/* Plush white trim band */}
            <rect x="2.5" y="17.5" width="23" height="5.6" rx="2.8" fill="#F8FAFC" />
            {/* Pom-pom */}
            <circle cx="30" cy="9.5" r="3.4" fill="#F8FAFC" />
          </svg>
        )}
      </span>

      {!compact && (
        <span className="font-display text-[18.5px] font-bold tracking-[-0.02em] leading-none text-[#F9FAFB] transition-colors duration-200 group-hover/brand:text-white">
          fivem<span className="text-[#10B981]">-</span>resolver
        </span>
      )}
    </span>
  );
}

export function LensIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <g transform="translate(9.4 9.4) rotate(45)">
        <circle
          cx="0"
          cy="0"
          r="5.6"
          stroke="currentColor"
          strokeWidth="2.8"
          fill="none"
        />
        <rect x="6.4" y="-1.4" width="2.4" height="2.8" fill="currentColor" />
        <rect x="8.5" y="-2.2" width="6.8" height="4.4" rx="1.6" fill="currentColor" />
      </g>
    </svg>
  );
}

