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
  const glowSilverId = `fr-loader-glow-s-${uid}`;
  const glowEmeraldId = `fr-loader-glow-e-${uid}`;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex flex-col items-center justify-center gap-3.5 select-none ${className}`}
    >
      <div className="relative flex items-center justify-center">
        {/* Soft borderless ambient halo behind the wireframe mark */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -inset-8 rounded-full bg-[radial-gradient(circle,rgba(16,185,129,0.14)_0%,rgba(148,163,184,0.06)_45%,transparent_72%)] blur-2xl"
        />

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
            <filter id={glowSilverId} x="-25%" y="-25%" width="150%" height="150%">
              <feGaussianBlur stdDeviation="1.15" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            <filter id={glowEmeraldId} x="-25%" y="-25%" width="150%" height="150%">
              <feGaussianBlur stdDeviation="1.25" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Subtle static wireframe base (no background box, no hat) */}
          <path
            d={R_OUTLINE_PATH}
            stroke="rgba(226, 232, 240, 0.24)"
            strokeWidth="1.05"
            strokeLinejoin="round"
            fill="none"
          />
          <path
            d={F_OUTLINE_PATH}
            stroke="rgba(52, 211, 153, 0.24)"
            strokeWidth="1.05"
            strokeLinejoin="round"
            fill="none"
          />
          <g transform="translate(47.2, 46.4) rotate(45)">
            <path
              d={LENS_OUTLINE_PATH}
              stroke="rgba(226, 232, 240, 0.24)"
              strokeWidth="1.05"
              strokeLinejoin="round"
              fill="none"
            />
            <circle
              cx="0"
              cy="0"
              r="4.35"
              stroke="rgba(52, 211, 153, 0.22)"
              strokeWidth="1"
              fill="none"
            />
          </g>

          {/* Animated traveling stroke tracing R outer ribbon */}
          <path
            d={R_OUTLINE_PATH}
            pathLength={100}
            stroke="#F1F5F9"
            strokeWidth="1.35"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray="34 66"
            filter={`url(#${glowSilverId})`}
            className="logo-trace-r"
            fill="none"
          />

          {/* Animated traveling stroke tracing nested F ribbon */}
          <path
            d={F_OUTLINE_PATH}
            pathLength={100}
            stroke="#34D399"
            strokeWidth="1.35"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray="38 62"
            filter={`url(#${glowEmeraldId})`}
            className="logo-trace-f"
            fill="none"
          />

          {/* Animated traveling stroke tracing magnifying glass */}
          <g transform="translate(47.2, 46.4) rotate(45)">
            <path
              d={LENS_OUTLINE_PATH}
              pathLength={100}
              stroke="#E2E8F0"
              strokeWidth="1.25"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray="40 60"
              filter={`url(#${glowSilverId})`}
              className="logo-trace-lens"
              fill="none"
            />
            <circle
              cx="0"
              cy="0"
              r="4.35"
              pathLength={100}
              stroke="#6EE7B7"
              strokeWidth="1.15"
              strokeLinecap="round"
              strokeDasharray="42 58"
              className="logo-trace-lens-inner"
              fill="none"
            />
          </g>
        </svg>
      </div>

      {label && (
        <span className="loader-label-pulse text-[13px] font-medium tracking-[0.01em] text-[#94A3B8]">
          {label}
        </span>
      )}
    </div>
  );
}
