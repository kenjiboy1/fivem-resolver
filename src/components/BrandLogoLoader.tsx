import { useId } from 'react';

interface BrandLogoLoaderProps {
  size?: number;
  label?: string;
  className?: string;
}

// Exact single-contour hollow wireframe paths matching BrandLogo.tsx (viewBox 0 0 64 64)
const R_OUTLINE_PATH =
  'M 8.3 10.1 H 36.8 A 15.0 15.0 0 0 1 46.25 36.74 A 9.7 9.7 0 0 0 38.00 43.32 L 34.78 40.1 H 30.5 A 3.9 3.9 0 0 1 30.5 32.3 H 36.8 A 7.2 7.2 0 0 0 36.8 17.9 H 23.3 A 18.3 18.3 0 0 0 8.3 25.72 Z';

const F_OUTLINE_PATH =
  'M 36.8 21.2 A 3.9 3.9 0 0 1 36.8 29.0 H 23.3 A 7.2 7.2 0 0 0 17.25 32.3 H 18.8 A 3.9 3.9 0 0 1 18.8 40.1 H 16.1 V 48.1 A 1.2 1.2 0 0 1 14.9 49.3 H 9.5 A 1.2 1.2 0 0 1 8.3 48.1 V 36.2 A 15.0 15.0 0 0 1 23.3 21.2 Z';

const LENS_OUTLINE_PATH =
  'M 7.10 1.45 A 7.25 7.25 0 1 1 7.10 -1.45 H 9.11 A 1.8 1.8 0 0 1 10.7 -2.4 H 15.3 A 1.8 1.8 0 0 1 17.1 -0.6 V 0.6 A 1.8 1.8 0 0 1 15.3 2.4 H 10.7 A 1.8 1.8 0 0 1 9.11 1.45 Z';

export function BrandLogoLoader({
  size = 68,
  label = 'Loading...',
  className = '',
}: BrandLogoLoaderProps) {
  const uid = useId().replace(/:/g, '');
  const silverSweepId = `fr-loader-silver-${uid}`;
  const emeraldSweepId = `fr-loader-emerald-${uid}`;
  const glowFilterId = `fr-loader-glow-${uid}`;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex flex-col items-center justify-center gap-3.5 select-none ${className}`}
    >
      <div className="relative flex items-center justify-center">
        <svg
          width={size}
          height={size}
          viewBox="4 6 60 58"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
          className="relative overflow-visible"
        >
          <defs>
            <filter id={glowFilterId} x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="0.9" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>

            {/* Cross-browser sweeping silver glow: unlit parts fade nearly invisible */}
            <linearGradient
              id={silverSweepId}
              gradientUnits="userSpaceOnUse"
              x1="-32"
              y1="0"
              x2="44"
              y2="24"
            >
              <stop offset="0%" stopColor="rgba(226, 232, 240, 0.08)" />
              <stop offset="30%" stopColor="rgba(226, 232, 240, 0.14)" />
              <stop offset="50%" stopColor="rgba(248, 250, 252, 0.98)" />
              <stop offset="70%" stopColor="rgba(226, 232, 240, 0.14)" />
              <stop offset="100%" stopColor="rgba(226, 232, 240, 0.08)" />
              <animateTransform
                attributeName="gradientTransform"
                type="translate"
                from="-28 0"
                to="92 0"
                dur="1.8s"
                repeatCount="indefinite"
              />
            </linearGradient>

            {/* Cross-browser sweeping emerald glow for the nested F */}
            <linearGradient
              id={emeraldSweepId}
              gradientUnits="userSpaceOnUse"
              x1="-32"
              y1="0"
              x2="44"
              y2="24"
            >
              <stop offset="0%" stopColor="rgba(52, 211, 153, 0.08)" />
              <stop offset="30%" stopColor="rgba(52, 211, 153, 0.15)" />
              <stop offset="50%" stopColor="rgba(110, 231, 183, 1)" />
              <stop offset="70%" stopColor="rgba(52, 211, 153, 0.15)" />
              <stop offset="100%" stopColor="rgba(52, 211, 153, 0.08)" />
              <animateTransform
                attributeName="gradientTransform"
                type="translate"
                from="-28 0"
                to="92 0"
                dur="1.8s"
                repeatCount="indefinite"
              />
            </linearGradient>
          </defs>

          {/* Exact fx-resolver wireframe emblem (no box, no Santa hat) with moving glow fade */}
          <g filter={`url(#${glowFilterId})`}>
            <path
              d={R_OUTLINE_PATH}
              stroke={`url(#${silverSweepId})`}
              strokeWidth="1.25"
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
            <path
              d={F_OUTLINE_PATH}
              stroke={`url(#${emeraldSweepId})`}
              strokeWidth="1.25"
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
            <g transform="translate(47.2, 46.4) rotate(45)">
              <path
                d={LENS_OUTLINE_PATH}
                stroke={`url(#${silverSweepId})`}
                strokeWidth="1.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
              <circle
                cx="0"
                cy="0"
                r="4.35"
                stroke={`url(#${emeraldSweepId})`}
                strokeWidth="1.1"
                fill="none"
              />
            </g>
          </g>
        </svg>
      </div>

      {label && (
        <span className="loader-label-pulse text-[13px] font-medium tracking-[0.02em] text-[#94A3B8]">
          {label}
        </span>
      )}
    </div>
  );
}
