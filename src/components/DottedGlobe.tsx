import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { geoCentroid, geoContains, geoOrthographic } from 'd3-geo';
import { feature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import type { Feature, Geometry } from 'geojson';
import worldAtlas from 'world-atlas/countries-110m.json';
import type { GlobalCountryStat } from '../types/cfx.ts';
import { ISO2_TO_NUMERIC, NAME_TO_ISO2, NUMERIC_TO_ISO2 } from '../lib/isoCountries.ts';
import { CountryFlag } from './CountryFlag.tsx';

interface GlobeDot {
  lon: number;
  lat: number;
  countryKey: string;
}

interface CountryCentroid {
  key: string;
  lon: number;
  lat: number;
}

interface CountryBbox {
  f: Feature<Geometry, { name?: string }>;
  key: string;
  name: string;
  iso2: string | null;
  minLon: number;
  maxLon: number;
  minLat: number;
  maxLat: number;
}

export interface GlobeCountryDatum {
  iso2: string;
  name: string;
  players: number;
  servers: number;
}

let cachedDots: GlobeDot[] | null = null;
let cachedCentroids: Map<string, CountryCentroid> | null = null;
let cachedBboxes: CountryBbox[] | null = null;

function getFeatureKey(f: Feature<Geometry, { name?: string }>): {
  key: string;
  iso2: string | null;
  name: string;
} | null {
  const name = (f.properties?.name || '').trim();
  const rawId = f.id !== undefined && f.id !== null ? String(f.id).padStart(3, '0') : '';
  if (rawId === '010') return null; // Skip Antarctica

  if (rawId && NUMERIC_TO_ISO2[rawId]) {
    return { key: rawId, iso2: NUMERIC_TO_ISO2[rawId], name: name || NUMERIC_TO_ISO2[rawId] };
  }
  if (name && NAME_TO_ISO2[name]) {
    const iso2 = NAME_TO_ISO2[name];
    return { key: `NAME:${name}`, iso2, name };
  }
  if (rawId) {
    return { key: rawId, iso2: null, name: name || rawId };
  }
  if (name) {
    return { key: `NAME:${name}`, iso2: null, name };
  }
  return null;
}

function getGlobeGeometry(): {
  dots: GlobeDot[];
  centroids: Map<string, CountryCentroid>;
  bboxes: CountryBbox[];
} {
  if (cachedDots && cachedCentroids && cachedBboxes) {
    return { dots: cachedDots, centroids: cachedCentroids, bboxes: cachedBboxes };
  }

  const topo = worldAtlas as unknown as Topology<{
    countries: GeometryCollection<{ name?: string }>;
  }>;
  const countriesGeo = feature(topo, topo.objects.countries);
  const features = countriesGeo.features as Feature<Geometry, { name?: string }>[];

  const centroids = new Map<string, CountryCentroid>();
  const bboxes: CountryBbox[] = [];

  for (const f of features) {
    const meta = getFeatureKey(f);
    if (!meta) continue;

    const c = geoCentroid(f);
    if (Number.isFinite(c[0]) && Number.isFinite(c[1])) {
      centroids.set(meta.key, { key: meta.key, lon: c[0], lat: c[1] });
    }

    let minLon = 180;
    let maxLon = -180;
    let minLat = 90;
    let maxLat = -90;
    const scanCoords = (coords: unknown) => {
      if (!Array.isArray(coords)) return;
      if (typeof coords[0] === 'number' && typeof coords[1] === 'number') {
        const lon = coords[0];
        const lat = coords[1];
        if (lon < minLon) minLon = lon;
        if (lon > maxLon) maxLon = lon;
        if (lat < minLat) minLat = lat;
        if (lat > maxLat) maxLat = lat;
        return;
      }
      for (const item of coords) scanCoords(item);
    };
    if (f.geometry && 'coordinates' in f.geometry) {
      scanCoords(f.geometry.coordinates);
    }

    bboxes.push({
      f,
      key: meta.key,
      name: meta.name,
      iso2: meta.iso2,
      minLon,
      maxLon,
      minLat,
      maxLat,
    });
  }

  // Balanced visual centers for large countries with distant territories
  centroids.set('840', { key: '840', lon: -98.5, lat: 39.8 });
  centroids.set('250', { key: '250', lon: 2.2, lat: 46.2 });
  centroids.set('643', { key: '643', lon: 62.0, lat: 57.5 });
  centroids.set('076', { key: '076', lon: -51.9, lat: -14.2 });
  centroids.set('032', { key: '032', lon: -64.2, lat: -36.6 });
  centroids.set('528', { key: '528', lon: 5.3, lat: 52.1 });
  centroids.set('826', { key: '826', lon: -2.4, lat: 54.0 });
  centroids.set('392', { key: '392', lon: 138.2, lat: 36.2 });

  const dots: GlobeDot[] = [];
  const latStep = 2.0;
  for (let lat = -58; lat <= 78; lat += latStep) {
    const cosLat = Math.max(0.26, Math.cos((lat * Math.PI) / 180));
    const lonStep = latStep / cosLat;
    for (let lon = -180; lon < 180; lon += lonStep) {
      for (const entry of bboxes) {
        if (lon < entry.minLon || lon > entry.maxLon || lat < entry.minLat || lat > entry.maxLat) {
          continue;
        }
        if (geoContains(entry.f, [lon, lat])) {
          dots.push({ lon, lat, countryKey: entry.key });
          break;
        }
      }
    }
  }

  cachedDots = dots;
  cachedCentroids = centroids;
  cachedBboxes = bboxes;
  return { dots, centroids, bboxes };
}

interface DottedGlobeProps {
  countries: GlobalCountryStat[];
  allCountries?: GlobeCountryDatum[];
  onFilterCountry: (iso2: string) => void;
}

interface HoverState {
  iso2: string;
  name: string;
  players: number;
  servers: number;
  x: number;
  y: number;
}

export function DottedGlobe({ countries, allCountries = [], onFilterCountry }: DottedGlobeProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const badgeRef = useRef<HTMLButtonElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);

  // Merge all countries keyed by globe feature key (numeric ISO code or NAME:...)
  const countryStatsByKey = useMemo(() => {
    const map = new Map<string, GlobeCountryDatum>();
    const addDatum = (c: GlobeCountryDatum) => {
      const iso = c.iso2.toUpperCase();
      const num = ISO2_TO_NUMERIC[iso];
      if (num && !map.has(num)) {
        map.set(num, c);
      } else if (iso === 'XK') {
        map.set('NAME:Kosovo', c);
      }
    };
    for (const c of allCountries) addDatum(c);
    for (const c of countries) {
      addDatum({
        iso2: c.iso2,
        name: c.name,
        players: c.players,
        servers: c.servers,
      });
    }
    return map;
  }, [allCountries, countries]);

  // Cycle spotlight across top active countries worldwide (all continents represented)
  const spotlightCountries = useMemo(() => {
    const source: GlobeCountryDatum[] =
      allCountries.length > 0
        ? allCountries
        : countries.map((c) => ({
            iso2: c.iso2,
            name: c.name,
            players: c.players,
            servers: c.servers,
          }));
    return source
      .filter((c) => Boolean(ISO2_TO_NUMERIC[c.iso2.toUpperCase()]))
      .slice(0, 18);
  }, [allCountries, countries]);

  const [activeIndex, setActiveIndex] = useState(0);
  const [hovered, setHovered] = useState<HoverState | null>(null);
  const hoveredKeyRef = useRef<string | null>(null);

  const activeCountry =
    spotlightCountries[activeIndex % Math.max(1, spotlightCountries.length)] || null;
  const activeKey = activeCountry
    ? ISO2_TO_NUMERIC[activeCountry.iso2.toUpperCase()] || '076'
    : '076';

  const rotRef = useRef<[number, number]>([52, 14]);
  const targetRotRef = useRef<[number, number]>([52, 14]);
  const draggingRef = useRef(false);
  const draggedDistRef = useRef(0);
  const lastPtrRef = useRef<[number, number]>([0, 0]);
  const pauseAutoUntilRef = useRef(0);

  const statsMapRef = useRef(countryStatsByKey);
  useEffect(() => {
    statsMapRef.current = countryStatsByKey;
  }, [countryStatsByKey]);

  useEffect(() => {
    if (spotlightCountries.length <= 1) return;
    const id = window.setInterval(() => {
      if (!draggingRef.current && !hoveredKeyRef.current && Date.now() > pauseAutoUntilRef.current) {
        setActiveIndex((prev) => (prev + 1) % spotlightCountries.length);
      }
    }, 4800);
    return () => window.clearInterval(id);
  }, [spotlightCountries.length]);

  useEffect(() => {
    const { centroids } = getGlobeGeometry();
    const target = centroids.get(activeKey);
    if (target) {
      targetRotRef.current = [-target.lon + 4, -target.lat + 2];
    }
  }, [activeKey]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { dots, centroids } = getGlobeGeometry();
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    let t = 0;

    const render = () => {
      t += 0.032;
      const rect = canvas.getBoundingClientRect();
      const width = rect.width || 360;
      const height = rect.height || 360;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      if (!draggingRef.current) {
        const dLon = ((targetRotRef.current[0] - rotRef.current[0] + 540) % 360) - 180;
        const dLat = targetRotRef.current[1] - rotRef.current[1];
        const ease = prefersReduced ? 1 : 0.05;
        rotRef.current = [rotRef.current[0] + dLon * ease, rotRef.current[1] + dLat * ease];
      }

      const cx = width / 2;
      const cy = height / 2;
      const radius = Math.min(width, height) * 0.43;

      const projection = geoOrthographic()
        .scale(radius)
        .translate([cx, cy])
        .clipAngle(90)
        .rotate([rotRef.current[0], rotRef.current[1], 0]);

      // Atmospheric emerald-teal corona glow
      const halo = ctx.createRadialGradient(cx, cy, radius * 0.88, cx, cy, radius * 1.18);
      halo.addColorStop(0, 'rgba(16, 185, 129, 0.28)');
      halo.addColorStop(0.55, 'rgba(52, 211, 153, 0.09)');
      halo.addColorStop(1, 'rgba(8, 10, 13, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, radius * 1.18, 0, Math.PI * 2);
      ctx.fill();

      // Matte dark sphere body
      const sphereGrad = ctx.createRadialGradient(
        cx - radius * 0.28,
        cy - radius * 0.3,
        radius * 0.06,
        cx,
        cy,
        radius
      );
      sphereGrad.addColorStop(0, '#142725');
      sphereGrad.addColorStop(0.65, '#090F13');
      sphereGrad.addColorStop(1, '#0E1C1D');
      ctx.fillStyle = sphereGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fill();

      // Crisp rim border
      ctx.strokeStyle = 'rgba(110, 231, 183, 0.34)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.stroke();

      const hoveredKey = hoveredKeyRef.current;
      const statsMap = statsMapRef.current;
      const activeCoords: [number, number][] = [];
      const hoveredCoords: [number, number][] = [];
      let maxPlayers = 1;
      for (const s of statsMap.values()) {
        if (s.players > maxPlayers) maxPlayers = s.players;
      }

      for (const dot of dots) {
        const projected = projection([dot.lon, dot.lat]);
        if (!projected) continue;
        const [x, y] = projected;
        const dx = (x - cx) / radius;
        const dy = (y - cy) / radius;
        const depth = Math.sqrt(Math.max(0, 1 - dx * dx - dy * dy));

        if (dot.countryKey === activeKey) {
          activeCoords.push([x, y]);
          continue;
        }
        if (hoveredKey && dot.countryKey === hoveredKey) {
          hoveredCoords.push([x, y]);
          continue;
        }

        const cStat = statsMap.get(dot.countryKey);
        const activityBoost = cStat
          ? Math.min(0.45, Math.sqrt(cStat.players / maxPlayers) * 0.45)
          : 0;
        const alpha = 0.16 + depth * 0.42 + activityBoost;
        ctx.fillStyle = cStat
          ? `rgba(110, 231, 183, ${Math.min(0.92, alpha).toFixed(3)})`
          : `rgba(148, 163, 184, ${(alpha * 0.42).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(x, y, 0.94 + depth * 0.44, 0, Math.PI * 2);
        ctx.fill();
      }

      if (hoveredCoords.length > 0) {
        ctx.fillStyle = '#A7F3D0';
        for (const [x, y] of hoveredCoords) {
          ctx.beginPath();
          ctx.arc(x, y, 1.42, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (activeCoords.length > 0) {
        ctx.fillStyle = '#FFFFFF';
        for (const [x, y] of activeCoords) {
          ctx.beginPath();
          ctx.arc(x, y, 1.54, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 3D Atmospheric Activity Spikes for every active country
      for (const [key, stat] of statsMap.entries()) {
        const centroid = centroids.get(key);
        if (!centroid) continue;
        const base = projection([centroid.lon, centroid.lat]);
        if (!base) continue;

        const ratio = Math.sqrt(stat.players / maxPlayers);
        const spikeHeight = 8 + ratio * 32;
        const isActive = key === activeKey;
        const isHovered = key === hoveredKey;

        const vx = base[0] - cx;
        const vy = base[1] - cy;
        const vLen = Math.hypot(vx, vy) || 1;
        const dirX = vx / vLen;
        const dirY = vy / vLen;
        const edgeRatio = Math.min(1, vLen / radius);

        const len = spikeHeight * (0.42 + edgeRatio * 0.88);
        const tipX = base[0] + dirX * len;
        const tipY = base[1] + dirY * len;

        const beamGrad = ctx.createLinearGradient(base[0], base[1], tipX, tipY);
        if (isActive) {
          beamGrad.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
          beamGrad.addColorStop(1, 'rgba(110, 231, 183, 0.12)');
        } else if (isHovered) {
          beamGrad.addColorStop(0, 'rgba(167, 243, 208, 0.95)');
          beamGrad.addColorStop(1, 'rgba(16, 185, 129, 0.12)');
        } else {
          beamGrad.addColorStop(0, `rgba(110, 231, 183, ${(0.28 + ratio * 0.44).toFixed(3)})`);
          beamGrad.addColorStop(1, 'rgba(16, 185, 129, 0.0)');
        }

        ctx.strokeStyle = beamGrad;
        ctx.lineWidth = isActive || isHovered ? 2.1 : 1.4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(base[0], base[1]);
        ctx.lineTo(tipX, tipY);
        ctx.stroke();
      }

      // Active country radar ring + pixel-perfect angled leader line -> floating badge
      const activeCentroid = centroids.get(activeKey);
      const badgeEl = badgeRef.current;
      if (activeCentroid && badgeEl) {
        const cp = projection([activeCentroid.lon, activeCentroid.lat]);
        if (cp) {
          const [ax, ay] = cp;
          const pulse = prefersReduced ? 1 : 0.92 + Math.sin(t * 2) * 0.16;

          ctx.strokeStyle = 'rgba(255, 255, 255, 0.36)';
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.arc(ax, ay, 15 * pulse, 0, Math.PI * 2);
          ctx.stroke();

          ctx.strokeStyle = 'rgba(16, 185, 129, 0.6)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(ax, ay, 8, 0, Math.PI * 2);
          ctx.stroke();

          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.arc(ax, ay, 3.0, 0, Math.PI * 2);
          ctx.fill();

          const lx = Math.min(width - 60, Math.max(60, ax + 18));
          const ly = Math.max(36, ay - 46);

          ctx.strokeStyle = 'rgba(241, 245, 249, 0.78)';
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          ctx.moveTo(ax, ay);
          ctx.lineTo(lx, ly + 12);
          ctx.stroke();

          // Offset by exact canvas position inside stageRef so line touches badge center
          const offsetX = canvas.offsetLeft;
          const offsetY = canvas.offsetTop;
          badgeEl.style.opacity = '1';
          badgeEl.style.transform = `translate3d(${(offsetX + lx).toFixed(1)}px, ${(offsetY + ly).toFixed(1)}px, 0) translate(-50%, -50%)`;
        } else {
          badgeEl.style.opacity = '0';
        }
      }

      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);
    return () => window.cancelAnimationFrame(rafId);
  }, [activeKey]);

  const pickCountryAt = (clientX: number, clientY: number): HoverState | null => {
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return null;

    const rect = canvas.getBoundingClientRect();
    const mx = clientX - rect.left;
    const my = clientY - rect.top;
    const width = rect.width || 360;
    const height = rect.height || 360;
    const cx = width / 2;
    const cy = height / 2;
    const radius = Math.min(width, height) * 0.43;

    if (Math.hypot(mx - cx, my - cy) > radius) return null;

    const projection = geoOrthographic()
      .scale(radius)
      .translate([cx, cy])
      .clipAngle(90)
      .rotate([rotRef.current[0], rotRef.current[1], 0]);

    const inverted = projection.invert?.([mx, my]);
    if (!inverted) return null;
    const [lon, lat] = inverted;

    const { bboxes } = getGlobeGeometry();
    for (const entry of bboxes) {
      if (lon < entry.minLon || lon > entry.maxLon || lat < entry.minLat || lat > entry.maxLat) {
        continue;
      }
      if (geoContains(entry.f, [lon, lat])) {
        const stat = statsMapRef.current.get(entry.key);
        const iso2 = stat?.iso2 || entry.iso2;
        if (!iso2) return null;

        const stageRect = stage.getBoundingClientRect();
        return {
          iso2,
          name: stat?.name || entry.name || iso2,
          players: stat?.players || 0,
          servers: stat?.servers || 0,
          x: clientX - stageRect.left,
          y: clientY - stageRect.top,
        };
      }
    }
    return null;
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    draggingRef.current = true;
    draggedDistRef.current = 0;
    lastPtrRef.current = [e.clientX, e.clientY];
    pauseAutoUntilRef.current = Date.now() + 9000;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (draggingRef.current) {
      const dx = e.clientX - lastPtrRef.current[0];
      const dy = e.clientY - lastPtrRef.current[1];
      draggedDistRef.current += Math.hypot(dx, dy);
      lastPtrRef.current = [e.clientX, e.clientY];
      rotRef.current = [
        rotRef.current[0] + dx * 0.45,
        Math.max(-65, Math.min(65, rotRef.current[1] - dy * 0.45)),
      ];
      targetRotRef.current = rotRef.current;
      hoveredKeyRef.current = null;
      setHovered(null);
      return;
    }

    const hit = pickCountryAt(e.clientX, e.clientY);
    if (!hit) {
      hoveredKeyRef.current = null;
      setHovered(null);
      return;
    }
    const key = ISO2_TO_NUMERIC[hit.iso2.toUpperCase()] || `NAME:${hit.name}`;
    hoveredKeyRef.current = key;
    setHovered(hit);
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const wasClick = draggedDistRef.current < 5;
    draggingRef.current = false;
    if (wasClick) {
      const hit = pickCountryAt(e.clientX, e.clientY);
      if (hit && hit.players > 0) {
        onFilterCountry(hit.iso2);
      }
    }
  };

  const handlePointerLeave = () => {
    draggingRef.current = false;
    hoveredKeyRef.current = null;
    setHovered(null);
  };

  const stageW = stageRef.current?.clientWidth || 380;

  return (
    <div className="glass-panel rounded-2xl border border-[#1E2530] p-5 flex flex-col justify-between h-full relative overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-0 inset-x-0 h-px bg-gradient-to-r from-transparent via-[#6EE7B7]/40 to-transparent"
      />

      <div className="flex items-center justify-between gap-2 relative z-10">
        <div>
          <h2 className="text-sm font-semibold text-[#F3F4F6]">Live regional activity</h2>
          <p className="text-xs text-[#6B7280] mt-0.5">
            Drag to rotate · hover or click any country
          </p>
        </div>
        {activeCountry && (
          <button
            type="button"
            onClick={() => onFilterCountry(activeCountry.iso2)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#34D399] hover:text-[#6EE7B7] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <CountryFlag iso2={activeCountry.iso2} size="xs" />
            <span>Filter {activeCountry.iso2}</span>
          </button>
        )}
      </div>

      {/* Clean full-height centered globe with zero buttons underneath */}
      <div ref={stageRef} className="relative flex-1 flex items-center justify-center min-h-[260px] sm:min-h-[340px]">
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerLeave}
          onPointerLeave={handlePointerLeave}
          aria-label="Interactive globe highlighting live FiveM server regions"
          className={`w-full max-w-[300px] sm:max-w-[390px] aspect-square touch-none ${
            hovered ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing'
          }`}
        />

        {/* Floating active country pill locked cleanly to its leader line */}
        {activeCountry && (
          <button
            ref={badgeRef}
            type="button"
            onClick={() => onFilterCountry(activeCountry.iso2)}
            className="absolute top-0 left-0 z-10 inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#0C1219]/94 border border-white/15 backdrop-blur-md shadow-[0_10px_28px_rgba(0,0,0,0.6)] text-xs font-semibold text-[#F8FAFC] whitespace-nowrap cursor-pointer transition-opacity duration-150 hover:border-[#34D399]/60"
            style={{ opacity: 0 }}
          >
            <CountryFlag iso2={activeCountry.iso2} size="sm" />
            <span>{activeCountry.name}</span>
          </button>
        )}

        {/* Crisp interactive hover card over every country on Earth */}
        {hovered && (
          <div
            className="pointer-events-none absolute z-20 px-3 py-2 rounded-xl bg-[#0B1118]/96 border border-[#2C394A] backdrop-blur-md shadow-[0_16px_38px_rgba(0,0,0,0.7)] min-w-[170px]"
            style={{
              left: `${Math.min(Math.max(hovered.x + 14, 8), Math.max(8, stageW - 190))}px`,
              top: `${Math.max(hovered.y - 58, 8)}px`,
            }}
          >
            <div className="flex items-center gap-2 text-xs font-semibold text-[#F8FAFC]">
              <CountryFlag iso2={hovered.iso2} size="sm" />
              <span className="truncate">{hovered.name}</span>
            </div>
            <p className="mt-1 text-[11px] font-mono text-[#9CA3AF] tabular-nums">
              {hovered.players > 0
                ? `${hovered.players.toLocaleString()} players · ${hovered.servers.toLocaleString()} servers`
                : '0 active servers'}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
