import { useEffect, useRef } from 'react';

interface Snowflake {
  x: number;
  y: number;
  r: number;
  speedY: number;
  swayAmp: number;
  swaySpeed: number;
  phase: number;
  alpha: number;
  crystal: boolean;
  rot: number;
  rotSpeed: number;
}

const BULBS = [
  { x: 26, y: 15, color: '#FDE68A', delay: '0s', dur: '4.1s', drop: 9 },
  { x: 84, y: 21, color: '#EF4444', delay: '1.1s', dur: '4.8s', drop: 11 },
  { x: 146, y: 13, color: '#34D399', delay: '0.5s', dur: '3.9s', drop: 8 },
  { x: 208, y: 19, color: '#F8FAFC', delay: '1.9s', dur: '5.1s', drop: 10 },
  { x: 274, y: 13, color: '#FDE68A', delay: '0.2s', dur: '4.5s', drop: 8 },
  { x: 340, y: 20, color: '#EF4444', delay: '1.4s', dur: '4.0s', drop: 11 },
  { x: 406, y: 13, color: '#34D399', delay: '0.8s', dur: '4.9s', drop: 8 },
  { x: 472, y: 20, color: '#FDE68A', delay: '2.2s', dur: '4.4s', drop: 10 },
  { x: 538, y: 13, color: '#F8FAFC', delay: '1.2s', dur: '5.2s', drop: 8 },
  { x: 604, y: 20, color: '#EF4444', delay: '0.3s', dur: '4.3s', drop: 11 },
  { x: 670, y: 13, color: '#34D399', delay: '1.7s', dur: '4.7s', drop: 8 },
  { x: 736, y: 20, color: '#FDE68A', delay: '0.7s', dur: '5.0s', drop: 10 },
  { x: 802, y: 13, color: '#EF4444', delay: '2.0s', dur: '4.1s', drop: 8 },
  { x: 868, y: 20, color: '#F8FAFC', delay: '0.4s', dur: '4.6s', drop: 11 },
  { x: 934, y: 13, color: '#34D399', delay: '1.5s', dur: '4.8s', drop: 8 },
  { x: 1000, y: 20, color: '#FDE68A', delay: '0.9s', dur: '4.4s', drop: 10 },
  { x: 1066, y: 13, color: '#EF4444', delay: '2.1s', dur: '4.2s', drop: 8 },
  { x: 1132, y: 20, color: '#34D399', delay: '1.0s', dur: '5.1s', drop: 11 },
  { x: 1198, y: 13, color: '#F8FAFC', delay: '0.5s', dur: '4.5s', drop: 8 },
  { x: 1264, y: 20, color: '#FDE68A', delay: '1.8s', dur: '4.9s', drop: 10 },
  { x: 1330, y: 13, color: '#EF4444', delay: '0.1s', dur: '4.3s', drop: 8 },
  { x: 1396, y: 19, color: '#34D399', delay: '1.3s', dur: '5.0s', drop: 10 },
];

const SECONDARY_BULBS = [
  { x: 56, y: 11, color: '#FDE68A', delay: '0.6s', dur: '4.6s' },
  { x: 178, y: 10, color: '#FDE68A', delay: '1.7s', dur: '4.1s' },
  { x: 308, y: 10, color: '#F8FAFC', delay: '0.3s', dur: '5.2s' },
  { x: 440, y: 11, color: '#FDE68A', delay: '1.2s', dur: '4.4s' },
  { x: 572, y: 10, color: '#F8FAFC', delay: '2.1s', dur: '4.9s' },
  { x: 704, y: 11, color: '#FDE68A', delay: '0.4s', dur: '4.2s' },
  { x: 836, y: 10, color: '#F8FAFC', delay: '1.5s', dur: '5.0s' },
  { x: 968, y: 11, color: '#FDE68A', delay: '0.8s', dur: '4.5s' },
  { x: 1100, y: 10, color: '#F8FAFC', delay: '2.0s', dur: '4.7s' },
  { x: 1232, y: 11, color: '#FDE68A', delay: '0.2s', dur: '4.3s' },
  { x: 1364, y: 10, color: '#F8FAFC', delay: '1.1s', dur: '5.1s' },
];

function drawCrystal(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  rot: number,
  alpha: number
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.strokeStyle = `rgba(226, 244, 240, ${alpha.toFixed(3)})`;
  ctx.lineWidth = Math.max(0.7, radius * 0.16);
  ctx.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    ctx.rotate(Math.PI / 3);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -radius);
    ctx.moveTo(0, -radius * 0.58);
    ctx.lineTo(-radius * 0.28, -radius * 0.8);
    ctx.moveTo(0, -radius * 0.58);
    ctx.lineTo(radius * 0.28, -radius * 0.8);
    ctx.stroke();
  }
  ctx.restore();
}

export function FestiveLayer({ enabled }: { enabled: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!enabled) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    let width = Math.max(1, window.innerWidth);
    let height = Math.max(1, window.innerHeight);
    let dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, 1.5));

    const count = Math.min(width < 640 ? 24 : 68, Math.max(20, Math.round(width / (width < 640 ? 18 : 22))));
    const flakes: Snowflake[] = Array.from({ length: count }, (_, idx) => {
      const crystal = idx % 6 === 0;
      return {
        x: Math.random() * width,
        y: Math.random() * height,
        r: crystal ? 3.6 + Math.random() * 2.4 : 0.9 + Math.random() * 2.0,
        speedY: crystal ? 0.22 + Math.random() * 0.26 : 0.26 + Math.random() * 0.52,
        swayAmp: crystal ? 0.3 + Math.random() * 0.35 : 0.2 + Math.random() * 0.45,
        swaySpeed: 0.008 + Math.random() * 0.015,
        phase: Math.random() * Math.PI * 2,
        alpha: crystal ? 0.14 + Math.random() * 0.2 : 0.12 + Math.random() * 0.3,
        crystal,
        rot: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() - 0.5) * 0.008,
      };
    });

    const resize = () => {
      const vv = window.visualViewport;
      const nextW = Math.max(1, Math.round(vv ? Math.min(window.innerWidth, vv.width) : window.innerWidth));
      const nextH = Math.max(1, Math.round(vv ? Math.max(window.innerHeight, vv.height) : window.innerHeight));
      dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, 1.5));
      width = nextW;
      height = nextH;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      for (const f of flakes) {
        if (f.x < 0 || f.x > width) f.x = Math.random() * width;
        if (f.y < 0 || f.y > height) f.y = Math.random() * height;
      }
    };
    resize();
    window.addEventListener('resize', resize, { passive: true });
    window.visualViewport?.addEventListener('resize', resize, { passive: true });

    let rafId = 0;
    let tick = 0;

    const draw = () => {
      tick += 1;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      for (const f of flakes) {
        f.y += f.speedY;
        f.x += Math.sin(tick * f.swaySpeed + f.phase) * f.swayAmp;
        f.rot += f.rotSpeed;

        if (f.y > height + 12) {
          f.y = -12;
          f.x = Math.random() * width;
        }
        if (f.x < -12) f.x = width + 12;
        else if (f.x > width + 12) f.x = -12;

        if (f.crystal) {
          drawCrystal(ctx, f.x, f.y, f.r, f.rot, f.alpha);
        } else {
          ctx.fillStyle = `rgba(241, 245, 249, ${f.alpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.visualViewport?.removeEventListener('resize', resize);
    };
  }, [enabled]);

  if (!enabled) return null;

  return (
    <>
      {/* Gentle multi-depth parallax snowfall + rotating snow crystals (clipped cleanly behind UI) */}
      <div
        aria-hidden="true"
        className="fixed inset-0 overflow-hidden pointer-events-none z-0"
      >
        <canvas
          ref={canvasRef}
          className="block w-full h-full pointer-events-none"
        />
      </div>

      {/* Minimalist midnight Nordic pine silhouettes softly framing bottom corners */}
      <svg
        aria-hidden="true"
        viewBox="0 0 260 190"
        className="fixed bottom-0 left-0 w-28 sm:w-64 h-auto pointer-events-none z-0 opacity-45 sm:opacity-65 select-none"
        fill="none"
      >
        <defs>
          <linearGradient id="pineLeft" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#133329" />
            <stop offset="100%" stopColor="#070C0B" />
          </linearGradient>
        </defs>
        <path
          d="M-10 190 L28 96 L48 134 L66 72 L94 140 L114 112 L144 190 Z"
          fill="url(#pineLeft)"
          stroke="rgba(52,211,153,0.16)"
          strokeWidth="1"
        />
        <path
          d="M12 190 L42 128 L58 156 L82 104 L112 162 L130 142 L158 190 Z"
          fill="#091310"
          fillOpacity="0.88"
        />
        {/* Tiny warm fairy sparks nestled in the left pine */}
        <circle cx="42" cy="134" r="1.8" fill="#FDE68A" className="bulb-twinkle" style={{ animationDelay: '0.4s' }} />
        <circle cx="68" cy="108" r="1.6" fill="#EF4444" className="bulb-twinkle" style={{ animationDelay: '1.3s' }} />
        <circle cx="88" cy="144" r="1.6" fill="#6EE7B7" className="bulb-twinkle" style={{ animationDelay: '0.9s' }} />
      </svg>

      <svg
        aria-hidden="true"
        viewBox="0 0 260 190"
        className="fixed bottom-0 right-0 w-28 sm:w-64 h-auto pointer-events-none z-0 opacity-45 sm:opacity-65 select-none -scale-x-100"
        fill="none"
      >
        <defs>
          <linearGradient id="pineRight" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#133329" />
            <stop offset="100%" stopColor="#070C0B" />
          </linearGradient>
        </defs>
        <path
          d="M-10 190 L28 96 L48 134 L66 72 L94 140 L114 112 L144 190 Z"
          fill="url(#pineRight)"
          stroke="rgba(253,230,138,0.14)"
          strokeWidth="1"
        />
        <path
          d="M12 190 L42 128 L58 156 L82 104 L112 162 L130 142 L158 190 Z"
          fill="#091310"
          fillOpacity="0.88"
        />
        <circle cx="48" cy="138" r="1.7" fill="#FDE68A" className="bulb-twinkle" style={{ animationDelay: '0.8s' }} />
        <circle cx="72" cy="112" r="1.6" fill="#34D399" className="bulb-twinkle" style={{ animationDelay: '1.6s' }} />
        <circle cx="94" cy="148" r="1.6" fill="#EF4444" className="bulb-twinkle" style={{ animationDelay: '0.2s' }} />
      </svg>

      {/* Lush minimalist double-draped evergreen & warm fairy-light wire along top edge */}
      <div
        aria-hidden="true"
        className="fixed top-0 left-0 right-0 h-10 pointer-events-none z-50 overflow-hidden"
      >
        <svg
          viewBox="0 0 1440 40"
          preserveAspectRatio="none"
          className="w-full h-full"
          fill="none"
        >
          {/* Soft evergreen garland undertone ribbon */}
          <path
            d="M0,4 Q120,25 240,6 T480,6 T720,6 T960,6 T1200,6 T1440,4"
            stroke="rgba(16, 105, 75, 0.34)"
            strokeWidth="5"
            strokeLinecap="round"
          />
          {/* Primary draped dark pine cord */}
          <path
            d="M0,4 Q120,25 240,6 T480,6 T720,6 T960,6 T1200,6 T1440,4"
            stroke="rgba(255,255,255,0.16)"
            strokeWidth="1"
          />
          {/* Secondary micro fairy-light strand */}
          <path
            d="M0,9 Q140,2 280,14 T560,12 T840,12 T1120,14 T1440,8"
            stroke="rgba(253,230,138,0.14)"
            strokeWidth="0.75"
          />

          {/* Secondary subtle warm starlight micro-bulbs */}
          {SECONDARY_BULBS.map((b, i) => (
            <circle
              key={`s-${i}`}
              cx={b.x}
              cy={b.y}
              r="1.4"
              fill={b.color}
              fillOpacity="0.8"
              className="bulb-twinkle"
              style={{ animationDelay: b.delay, animationDuration: b.dur }}
            />
          ))}

          {/* Primary warm glowing bulbs */}
          {BULBS.map((b, i) => (
            <g key={i}>
              <line
                x1={b.x}
                y1={Math.max(4, b.y - b.drop)}
                x2={b.x}
                y2={b.y - 2.5}
                stroke="rgba(255,255,255,0.25)"
                strokeWidth="1"
              />
              {/* Tiny brass socket */}
              <rect
                x={b.x - 1.4}
                y={b.y - 4.2}
                width="2.8"
                height="2.1"
                rx="0.6"
                fill="rgba(253,230,138,0.45)"
              />
              {/* Wide ambient halo */}
              <circle
                cx={b.x}
                cy={b.y}
                r="9.5"
                fill={b.color}
                fillOpacity="0.16"
                className="bulb-twinkle"
                style={{ animationDelay: b.delay, animationDuration: b.dur }}
              />
              {/* Crisp bright glass bulb core */}
              <circle
                cx={b.x}
                cy={b.y}
                r="2.4"
                fill={b.color}
                className="bulb-twinkle"
                style={{ animationDelay: b.delay, animationDuration: b.dur }}
              />
              {/* Specular highlight */}
              <circle cx={b.x - 0.7} cy={b.y - 0.7} r="0.65" fill="#FFFFFF" fillOpacity="0.85" />
            </g>
          ))}
        </svg>
      </div>
    </>
  );
}
