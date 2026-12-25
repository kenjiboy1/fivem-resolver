import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type FormEvent,
} from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Bookmark,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Globe,
  Layers,
  ListFilter,
  Loader2,
  RefreshCw,
  Search,
  Shuffle,
  SlidersHorizontal,
  Snowflake,
  TrendingUp,
  X,
} from 'lucide-react';
import type {
  BatchResultItem,
  GlobalOverview,
  MasterServerSummary,
  ResolvedServer,
  ServerListResponse,
} from './types/cfx.ts';
import {
  formatRelativeTime,
  loadBookmarks,
  loadStoredServers,
  saveBookmarks,
  saveStoredServers,
} from './lib/cfxUtils.ts';
import { apiUrl } from './lib/api.ts';
import { DottedGlobe } from './components/DottedGlobe.tsx';
import { ServerDossier } from './components/ServerDossier.tsx';
import { ResourceLookupModal } from './components/ResourceLookupModal.tsx';
import { CompareModal } from './components/CompareModal.tsx';
import { RisingServersModal } from './components/RisingServersModal.tsx';
import { CommandPalette } from './components/CommandPalette.tsx';
import { ServerIcon } from './components/ServerIcon.tsx';
import { BrandLogo, LensIcon } from './components/BrandLogo.tsx';
import { BrandLogoLoader } from './components/BrandLogoLoader.tsx';
import { FestiveLayer } from './components/FestiveLayer.tsx';
import { CountryFlag } from './components/CountryFlag.tsx';

const PAGE_SIZE = 40;

function isDirectServerToken(token: string): boolean {
  const t = token.trim();
  if (!t) return false;
  return (
    /^[a-z0-9]{4,12}$/i.test(t) ||
    /cfx\.re|servers\.fivem\.net|^connect\s+/i.test(t) ||
    /\d+\.\d+\.\d+\.\d+|:[0-9]{2,5}$/.test(t)
  );
}

function parseServerInputs(raw: string): string[] {
  const byDelim = raw
    .split(/[\r\n,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (byDelim.length > 1) return byDelim;

  const single = byDelim[0] || '';
  if (!single) return [];

  if (!/^connect\s+/i.test(single) && /\s+/.test(single)) {
    const tokens = single.split(/\s+/).filter(Boolean);
    if (tokens.length >= 2 && tokens.every(isDirectServerToken)) {
      return tokens;
    }
  }

  return [single];
}

export default function App() {
  // Hero search & autocomplete
  const [input, setInput] = useState('');
  const [heroOpen, setHeroOpen] = useState(false);
  const [heroSuggestions, setHeroSuggestions] = useState<MasterServerSummary[]>([]);
  const [heroSuggestLoading, setHeroSuggestLoading] = useState(false);
  const [loadingResolve, setLoadingResolve] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeServer, setActiveServer] = useState<ResolvedServer | null>(null);

  // Saved & recently viewed resolved dossiers
  const [history, setHistory] = useState<ResolvedServer[]>(() => loadStoredServers());
  const [bookmarks, setBookmarks] = useState<string[]>(() => loadBookmarks());
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [copiedEndpoint, setCopiedEndpoint] = useState<string | null>(null);
  const [trayTab, setTrayTab] = useState<'recent' | 'saved'>('recent');

  // Global live Cfx.re master server list
  const [overview, setOverview] = useState<GlobalOverview | null>(null);
  const [overviewError, setOverviewError] = useState<string | null>(null);
  const [overviewReady, setOverviewReady] = useState(false);
  const [listData, setListData] = useState<ServerListResponse | null>(null);
  const [listLoading, setListLoading] = useState(true);

  // Directory filters
  const [filterQuery, setFilterQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [sortOrder, setSortOrder] = useState<'cfx' | 'players' | 'upvotes' | 'name'>('cfx');
  const [countryFilter, setCountryFilter] = useState<string>('ALL');
  const [frameworkFilter, setFrameworkFilter] = useState<string>('all');
  const [listTab, setListTab] = useState<'all' | 'saved'>('all');
  const [page, setPage] = useState(1);

  // Sticky header elevation, compact island morph, scroll progress & magnetic nav highlight
  const [scrolled, setScrolled] = useState(false);
  const [scrolledPastHero, setScrolledPastHero] = useState(false);
  const [inDirectory, setInDirectory] = useState(false);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [navPill, setNavPill] = useState<{ left: number; width: number; visible: boolean }>({
    left: 0,
    width: 0,
    visible: false,
  });

  // On-demand modals (clean header without category tabs)
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [batchResults, setBatchResults] = useState<BatchResultItem[] | null>(null);
  const [resourcesOpen, setResourcesOpen] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);
  const [risingOpen, setRisingOpen] = useState(false);
  const [compareSeed, setCompareSeed] = useState<ResolvedServer | null>(null);
  const [sectionLoader, setSectionLoader] = useState<{
    target: 'rising' | 'scripts' | 'compare';
    stage: 'loading' | 'exiting';
  } | null>(null);
  const navLoaderTimerRef = useRef<number | null>(null);
  const navLoaderExitTimerRef = useRef<number | null>(null);
  const [bootStage, setBootStage] = useState<'loading' | 'exiting' | 'done'>('loading');

  useEffect(() => {
    const t1 = window.setTimeout(() => setBootStage('exiting'), 950);
    const t2 = window.setTimeout(() => setBootStage('done'), 1390);
    const tReady = window.setTimeout(() => setOverviewReady(true), 1200);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(tReady);
      if (navLoaderTimerRef.current !== null) {
        window.clearTimeout(navLoaderTimerRef.current);
      }
      if (navLoaderExitTimerRef.current !== null) {
        window.clearTimeout(navLoaderExitTimerRef.current);
      }
    };
  }, []);
  const [winterMode, setWinterMode] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem('fivem_resolver_winter');
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem('fivem_resolver_winter', winterMode ? '1' : '0');
    } catch {
      // Ignore storage failures
    }
  }, [winterMode]);

  const browserSectionRef = useRef<HTMLElement>(null);
  const heroBoxRef = useRef<HTMLDivElement>(null);
  const navTrackRef = useRef<HTMLElement>(null);
  const dockRef = useRef<HTMLDivElement>(null);

  const handleDockPointerMove = useCallback((e: React.PointerEvent<HTMLElement>) => {
    const el = e.currentTarget;
    const rect = el.getBoundingClientRect();
    el.style.setProperty('--hx', `${e.clientX - rect.left}px`);
    el.style.setProperty('--hy', `${e.clientY - rect.top}px`);
  }, []);

  useEffect(() => {
    saveStoredServers(history);
  }, [history]);

  useEffect(() => {
    saveBookmarks(bookmarks);
  }, [bookmarks]);

  // Global Cmd+K / Ctrl+K shortcut for instant search
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((p) => !p);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Smooth sticky header surface & scroll progress indicator
  useEffect(() => {
    let rafId = 0;
    const updateScroll = () => {
      const y = window.scrollY;
      setScrolled(y > 20);
      setScrolledPastHero(y > 240);
      const dirEl = browserSectionRef.current;
      if (dirEl) {
        const top = dirEl.getBoundingClientRect().top;
        setInDirectory(top <= 160);
      } else {
        setInDirectory(false);
      }
      const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
      setScrollProgress(maxScroll > 0 ? Math.min(1, Math.max(0, y / maxScroll)) : 0);
      rafId = 0;
    };
    const onScroll = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(updateScroll);
      }
    };
    updateScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, []);

  // Close hero autocomplete when clicking outside
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (heroBoxRef.current && !heroBoxRef.current.contains(e.target as Node)) {
        setHeroOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, []);

  // Live autocomplete inside the centered command bar
  useEffect(() => {
    const q = input.trim();
    if (!q || q.length < 2 || /cfx\.re\/join\/|connect\s+|[,;\r\n]/i.test(q)) {
      setHeroSuggestions([]);
      setHeroSuggestLoading(false);
      return;
    }

    const controller = new AbortController();
    setHeroSuggestLoading(true);
    const t = window.setTimeout(async () => {
      try {
        const res = await fetch(
          apiUrl(`/api/servers?q=${encodeURIComponent(q)}&sort=players&limit=10`),
          { signal: controller.signal }
        );
        if (!res.ok) return;
        const data = (await res.json()) as ServerListResponse;
        setHeroSuggestions(data.items.slice(0, 5));
      } catch {
        // Ignore aborted fetch
      } finally {
        setHeroSuggestLoading(false);
      }
    }, 150);

    return () => {
      window.clearTimeout(t);
      controller.abort();
    };
  }, [input]);

  // Debounce directory search input
  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedQuery(filterQuery.trim());
      setPage(1);
    }, 180);
    return () => window.clearTimeout(t);
  }, [filterQuery]);

  const bookmarkSet = useMemo(() => new Set(bookmarks), [bookmarks]);

  const fetchOverview = useCallback(async (signal?: AbortSignal, attempt = 0) => {
    try {
      if (attempt === 0) setOverviewError(null);
      const res = await fetch(apiUrl('/api/overview'), { signal });
      const text = await res.text();
      let data: Record<string, unknown> | null = null;
      try {
        data = text ? (JSON.parse(text) as Record<string, unknown>) : null;
      } catch {
        data = null;
      }
      if (!res.ok || !data) {
        if (attempt < 2 && !signal?.aborted) {
          await new Promise((resolve) => window.setTimeout(resolve, 900 * (attempt + 1)));
          if (!signal?.aborted) {
            await fetchOverview(signal, attempt + 1);
          }
          return;
        }
        if (!signal?.aborted) {
          setOverviewError(
            typeof data?.error === 'string' ? data.error : 'Unable to load global server stats.'
          );
          setOverviewReady(true);
        }
        return;
      }
      if (!signal?.aborted) {
        setOverview(data as unknown as GlobalOverview);
        setOverviewError(null);
        setOverviewReady(true);
      }
    } catch {
      if (signal?.aborted) return;
      if (attempt < 2) {
        await new Promise((resolve) => window.setTimeout(resolve, 900 * (attempt + 1)));
        if (!signal?.aborted) {
          await fetchOverview(signal, attempt + 1);
        }
        return;
      }
      setOverviewError('Could not connect to the live server directory.');
      setOverviewReady(true);
    }
  }, []);

  const fetchServers = useCallback(async (signal?: AbortSignal, attempt = 0) => {
    setListLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(PAGE_SIZE),
        sort: sortOrder,
        country: countryFilter,
        game: 'FiveM',
        framework: frameworkFilter,
      });
      if (debouncedQuery) params.set('q', debouncedQuery);

      const res = await fetch(apiUrl(`/api/servers?${params.toString()}`), { signal });
      if (!res.ok) {
        if (attempt < 1 && !signal?.aborted) {
          await new Promise((resolve) => window.setTimeout(resolve, 1000));
          if (!signal?.aborted) {
            await fetchServers(signal, attempt + 1);
          }
        }
        return;
      }
      const text = await res.text();
      const data = JSON.parse(text) as ServerListResponse;
      if (!signal?.aborted) {
        setListData(data);
        setOverviewError((prev) =>
          prev === 'Could not connect to the live server directory.' ? null : prev
        );
      }
    } catch {
      if (signal?.aborted) return;
      if (attempt < 2) {
        await new Promise((resolve) => window.setTimeout(resolve, 1000 * (attempt + 1)));
        if (!signal?.aborted) {
          await fetchServers(signal, attempt + 1);
        }
      }
    } finally {
      if (!signal?.aborted) {
        setListLoading(false);
      }
    }
  }, [page, sortOrder, countryFilter, frameworkFilter, debouncedQuery]);

  useEffect(() => {
    const controller = new AbortController();
    void fetchOverview(controller.signal);
    return () => controller.abort();
  }, [fetchOverview]);

  useEffect(() => {
    if (listTab !== 'all' || !overviewReady) return;
    const controller = new AbortController();
    void fetchServers(controller.signal);
    return () => controller.abort();
  }, [fetchServers, listTab, overviewReady]);

  const upsertServer = useCallback((srv: ResolvedServer) => {
    setHistory((prev) => {
      const rest = prev.filter((item) => item.code !== srv.code);
      return [srv, ...rest].slice(0, 60);
    });
  }, []);

  const upsertMany = useCallback((srvs: ResolvedServer[]) => {
    setHistory((prev) => {
      const incoming = new Set(srvs.map((s) => s.code));
      const rest = prev.filter((item) => !incoming.has(item.code));
      return [...srvs, ...rest].slice(0, 60);
    });
  }, []);

  const performResolve = useCallback(
    async (
      rawInput: string,
      options?: { refresh?: boolean; openDossier?: boolean }
    ): Promise<ResolvedServer | null> => {
      const cleaned = rawInput.trim();
      if (!cleaned) {
        setError('Enter a server name, cfx.re join code, link, or public ip:port.');
        return null;
      }

      setLoadingResolve(true);
      setError(null);
      setHeroOpen(false);

      try {
        const params = new URLSearchParams({ input: cleaned });
        if (options?.refresh) params.set('refresh', '1');

        const res = await fetch(apiUrl(`/api/resolve?${params.toString()}`));
        const data = await res.json();

        if (!res.ok) {
          setError(typeof data?.error === 'string' ? data.error : 'Unable to resolve server.');
          return null;
        }

        const srv = data as ResolvedServer;
        upsertServer(srv);

        if (options?.openDossier !== false) {
          setActiveServer(srv);
          const url = new URL(window.location.href);
          url.searchParams.set('code', srv.code);
          window.history.replaceState({}, '', url.toString());
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }

        return srv;
      } catch {
        setError('Could not reach the resolver backend. Please try again.');
        return null;
      } finally {
        setLoadingResolve(false);
      }
    },
    [upsertServer]
  );

  // Honor ?code= deep links
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const codeParam = params.get('code');
    if (codeParam) {
      setInput(codeParam);
      void performResolve(codeParam);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const performBatchResolve = useCallback(
    async (inputs: string[]) => {
      setLoadingResolve(true);
      setError(null);
      setHeroOpen(false);
      setBatchResults(null);
      setActiveServer(null);

      const collected: BatchResultItem[] = [];
      const chunkSize = 10;

      try {
        for (let i = 0; i < inputs.length; i += chunkSize) {
          const chunk = inputs.slice(i, i + chunkSize);
          const res = await fetch(apiUrl('/api/batch'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ inputs: chunk }),
          });
          const data = await res.json();
          if (!res.ok) {
            if (collected.length === 0) {
              setError(typeof data?.error === 'string' ? data.error : 'Unable to resolve servers.');
              return;
            }
            break;
          }
          const items = Array.isArray(data?.results) ? (data.results as BatchResultItem[]) : [];
          collected.push(...items);
          setBatchResults([...collected]);

          const okServers = items
            .filter((item): item is BatchResultItem & { server: ResolvedServer } => item.ok && Boolean(item.server))
            .map((item) => item.server);
          if (okServers.length > 0) {
            upsertMany(okServers);
          }
        }
      } catch {
        if (collected.length === 0) {
          setError('Could not reach the resolver backend. Please try again.');
        }
      } finally {
        setLoadingResolve(false);
      }
    },
    [upsertMany]
  );

  const handleMultiLinePaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData('text');
    if (/[\r\n]/.test(text)) {
      const normalized = text
        .split(/[\r\n]+/)
        .map((s) => s.trim())
        .filter(Boolean)
        .join(', ');
      if (normalized) {
        e.preventDefault();
        setInput(normalized);
        setHeroOpen(false);
        if (error) setError(null);
      }
    }
  };

  const handleHeroSubmit = (e: FormEvent) => {
    e.preventDefault();
    const q = input.trim();
    if (!q) {
      setError('Enter a server name, cfx.re join code, link, or public ip:port.');
      return;
    }

    const parsed = parseServerInputs(q);
    if (parsed.length >= 2 && parsed.every(isDirectServerToken)) {
      void performBatchResolve(parsed);
      return;
    }

    const isCodeOrUrlOrIp = isDirectServerToken(q);

    if (!isCodeOrUrlOrIp) {
      setHeroOpen(false);
      setBatchResults(null);
      setFilterQuery(q);
      setDebouncedQuery(q);
      setListTab('all');
      setPage(1);
      setActiveServer(null);
      window.setTimeout(() => {
        browserSectionRef.current?.scrollIntoView({ behavior: 'smooth' });
      }, 40);
      return;
    }

    setBatchResults(null);
    void performResolve(q);
  };

  const handleInspectCode = (code: string) => {
    setBatchResults(null);
    void performResolve(code);
  };

  const handleSelectResolved = (srv: ResolvedServer) => {
    setActiveServer(srv);
    setError(null);
    const url = new URL(window.location.href);
    url.searchParams.set('code', srv.code);
    window.history.replaceState({}, '', url.toString());
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleBackHome = () => {
    setActiveServer(null);
    setError(null);
    const url = new URL(window.location.href);
    url.searchParams.delete('code');
    window.history.replaceState({}, '', url.toString());
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleToggleBookmark = (code: string) => {
    setBookmarks((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [code, ...prev]
    );
  };

  const handleQuickCopyConnect = async (code: string) => {
    const cmd = `connect cfx.re/join/${code}`;
    try {
      await navigator.clipboard.writeText(cmd);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = cmd;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setCopiedCode(code);
    window.setTimeout(() => {
      setCopiedCode((curr) => (curr === code ? null : curr));
    }, 1600);
  };

  const handleCopyEndpoint = async (endpoint: string) => {
    try {
      await navigator.clipboard.writeText(endpoint);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = endpoint;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setCopiedEndpoint(endpoint);
    window.setTimeout(() => {
      setCopiedEndpoint((curr) => (curr === endpoint ? null : curr));
    }, 1600);
  };

  const handleRandomServer = () => {
    const pool = [
      ...(overview?.topServers || []),
      ...(listData?.items || []),
    ];
    if (pool.length === 0) return;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    if (pick?.code) {
      handleInspectCode(pick.code);
    }
  };

  const openSectionWithLoader = useCallback(
    (section: 'rising' | 'scripts' | 'compare', seed?: ResolvedServer) => {
      if (section === 'compare') {
        setCompareSeed(seed || activeServer || null);
      }
      if (navLoaderTimerRef.current !== null) {
        window.clearTimeout(navLoaderTimerRef.current);
      }
      if (navLoaderExitTimerRef.current !== null) {
        window.clearTimeout(navLoaderExitTimerRef.current);
      }
      setSectionLoader({ target: section, stage: 'loading' });
      navLoaderTimerRef.current = window.setTimeout(() => {
        navLoaderTimerRef.current = null;
        if (section === 'rising') setRisingOpen(true);
        else if (section === 'scripts') setResourcesOpen(true);
        else setCompareOpen(true);
        setSectionLoader({ target: section, stage: 'exiting' });
        navLoaderExitTimerRef.current = window.setTimeout(() => {
          navLoaderExitTimerRef.current = null;
          setSectionLoader(null);
        }, 440);
      }, 880);
    },
    [activeServer]
  );

  const handleOpenCompare = (srv?: ResolvedServer) => {
    openSectionWithLoader('compare', srv);
  };

  const scrollToBrowser = () => {
    setActiveServer(null);
    window.setTimeout(() => {
      browserSectionRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, 40);
  };

  const handleFilterCountry = (iso2: string) => {
    setCountryFilter(iso2);
    setListTab('all');
    setPage(1);
    scrollToBrowser();
  };

  const handleFilterTag = (tag: string) => {
    setFilterQuery(tag);
    setDebouncedQuery(tag);
    setListTab('all');
    setPage(1);
    scrollToBrowser();
  };

  const handleFilterFramework = (fw: string) => {
    setFrameworkFilter(fw.toLowerCase());
    setListTab('all');
    setPage(1);
    scrollToBrowser();
  };

  const savedServers = useMemo(
    () => history.filter((s) => bookmarkSet.has(s.code)),
    [history, bookmarkSet]
  );

  const visibleRows: MasterServerSummary[] = useMemo(() => {
    if (listTab === 'saved') {
      const q = debouncedQuery.toLowerCase();
      return savedServers
        .filter((s) => {
          if (s.game !== 'FiveM') return false;
          if (countryFilter !== 'ALL' && s.network?.countryCode?.toUpperCase() !== countryFilter)
            return false;
          if (
            q &&
            !`${s.hostnameClean} ${s.code} ${s.endpoints.join(' ')}`.toLowerCase().includes(q)
          )
            return false;
          return true;
        })
        .map((s) => ({
          code: s.code,
          hostname: s.hostnameClean,
          projectName: s.projectName,
          game: 'FiveM',
          clients: s.clients,
          maxClients: s.maxClients,
          upvotePower: s.upvotePower || 0,
          peakPlayers: null,
          endpoint: s.endpoints[0] || null,
          locale: s.locale,
          countryCode: s.network?.countryCode || null,
          countryName: s.network?.country || null,
          gameBuild: s.gameBuild,
          tags: s.tags,
          iconUrl: s.iconUrl,
          framework: 'FiveM',
        }));
    }
    return (listData?.items || []).filter((s) => s.game === 'FiveM');
  }, [listTab, savedServers, debouncedQuery, countryFilter, listData]);

  const totalCount = listTab === 'saved' ? visibleRows.length : listData?.total || 0;
  const currentPage = listTab === 'saved' ? 1 : listData?.page || 1;
  const totalPages = listTab === 'saved' ? 1 : listData?.totalPages || 1;

  const hasActiveFilters =
    Boolean(debouncedQuery) ||
    countryFilter !== 'ALL' ||
    frameworkFilter !== 'all';

  const topSixServers = overview?.topServers.slice(0, 6) || [];
  const maxLeaderboardPlayers = topSixServers[0]?.clients || 1;

  const frameworks = overview?.frameworkStats.slice(0, 5) || [];
  const maxFrameworkCount = frameworks[0]?.count || 1;

  const topRegions = overview?.topCountries.slice(0, 5) || [];
  const maxRegionPlayers = topRegions[0]?.players || 1;

  const popularTags = overview?.tagStats.slice(0, 8) || [];

  return (
    <div
      className={`min-h-screen flex flex-col text-[#F3F4F6] relative overflow-x-clip ${
        winterMode ? 'studio-bg-christmas' : 'studio-bg'
      }`}
    >
      <FestiveLayer enabled={winterMode} />

      {/* Sleek animated wireframe load-in curtain on page load / refresh */}
      {bootStage !== 'done' && (
        <div
          aria-hidden="true"
          className={`fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#06080B] pointer-events-none ${
            bootStage === 'exiting' ? 'boot-curtain-exit' : ''
          }`}
        >
          <div className="boot-logo-in">
            <BrandLogoLoader size={74} label="" />
          </div>
        </div>
      )}

      {/* Full-screen animated wireframe logo curtain when opening Rising, Scripts, or Compare */}
      {sectionLoader !== null && (
        <div
          aria-hidden="true"
          className={`fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#06080B] pointer-events-none ${
            sectionLoader.stage === 'exiting' ? 'boot-curtain-exit' : ''
          }`}
        >
          <div className="boot-logo-in">
            <BrandLogoLoader size={74} label="Loading..." />
          </div>
        </div>
      )}

      {/* Dynamic Island Morphing Top Bar — airy & open at top, sculpted spotlight glass dock on scroll */}
      <header
        className={`sticky top-0 z-40 px-3 sm:px-6 transition-[padding] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] pointer-events-none ${
          winterMode
            ? scrolled
              ? 'pt-6 pb-2'
              : 'pt-7 pb-1'
            : scrolled
              ? 'pt-3 pb-2'
              : 'pt-3.5 pb-1'
        }`}
      >
        {(() => {
          const isIsland = !activeServer && scrolledPastHero;
          const openSaved = () => {
            setListTab('saved');
            setPage(1);
            scrollToBrowser();
          };
          const navItems = [
            {
              key: 'directory',
              label: 'Directory',
              icon: Globe,
              active: !activeServer && inDirectory && !risingOpen && !resourcesOpen && !compareOpen,
              onClick: scrollToBrowser,
            },
            {
              key: 'rising',
              label: 'Rising',
              icon: TrendingUp,
              active: risingOpen,
              onClick: () => openSectionWithLoader('rising'),
            },
            {
              key: 'scripts',
              label: 'Scripts',
              icon: Layers,
              active: resourcesOpen,
              onClick: () => openSectionWithLoader('scripts'),
            },
            {
              key: 'compare',
              label: 'Compare',
              icon: SlidersHorizontal,
              active: compareOpen,
              onClick: () => handleOpenCompare(),
            },
          ];

          return (
            <div
              ref={dockRef}
              onPointerMove={handleDockPointerMove}
              className={`topbar-dock-enter pointer-events-auto mx-auto transition-[max-width,height,padding,background-color,border-color,border-radius,box-shadow,backdrop-filter] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] flex items-center justify-between gap-3 ${
                isIsland
                  ? winterMode
                    ? 'dock-glass max-w-[780px] h-[54px] px-2.5 sm:px-3.5 rounded-full bg-[#090E11]/86 backdrop-blur-2xl border border-[#1E3B33]/85 shadow-[0_20px_54px_rgba(0,0,0,0.68),0_0_0_1px_rgba(16,185,129,0.06),inset_0_1px_0_rgba(110,231,183,0.16)]'
                    : 'dock-glass max-w-[780px] h-[54px] px-2.5 sm:px-3.5 rounded-full bg-[#080B10]/86 backdrop-blur-2xl border border-white/[0.11] shadow-[0_20px_54px_rgba(0,0,0,0.68),0_0_0_1px_rgba(255,255,255,0.03),inset_0_1px_0_rgba(255,255,255,0.12)]'
                  : scrolled
                    ? 'dock-glass max-w-6xl h-[56px] px-3 sm:px-5 rounded-full bg-[#080C10]/80 backdrop-blur-2xl border border-white/[0.09] shadow-[0_16px_46px_rgba(0,0,0,0.52),inset_0_1px_0_rgba(255,255,255,0.1)]'
                    : 'max-w-7xl h-[58px] px-1 sm:px-2 rounded-full bg-transparent border border-transparent'
              }`}
            >
              {/* Zone 1: Brand mark (collapses smoothly to compact FR emblem inside the scrolled island) */}
              <div className={`relative z-10 flex items-center min-w-0 ${isIsland ? 'shrink-0' : 'md:flex-1'}`}>
                <button
                  type="button"
                  onClick={handleBackHome}
                  aria-label="fx-resolver home"
                  className={`inline-flex items-center whitespace-nowrap shrink-0 cursor-pointer rounded-full transition-all duration-200 active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981] ${
                    isIsland ? 'p-1 hover:bg-white/[0.06]' : 'py-1 pr-1'
                  }`}
                >
                  <BrandLogo compact={isIsland} size={34} festive={winterMode} />
                </button>
              </div>

              {/* Zone 2: Center — Sculpted glass nav pill (at top) morphs into live command search bar (on scroll) */}
              <div className="relative z-10 hidden md:flex items-center justify-center shrink-0">
                {!isIsland ? (
                  <nav
                    ref={navTrackRef}
                    aria-label="Primary"
                    onPointerMove={handleDockPointerMove}
                    onMouseLeave={() => setNavPill((p) => ({ ...p, visible: false }))}
                    className={`dock-glass relative flex items-center gap-0.5 p-1 rounded-full border transition-colors duration-300 ${
                      scrolled
                        ? 'bg-transparent border-transparent'
                        : winterMode
                          ? 'bg-[#0B1114]/65 border-white/[0.09] backdrop-blur-xl shadow-[0_10px_30px_rgba(0,0,0,0.28),inset_0_1px_0_rgba(255,255,255,0.08)]'
                          : 'bg-[#0B0F14]/65 border-white/[0.09] backdrop-blur-xl shadow-[0_10px_30px_rgba(0,0,0,0.28),inset_0_1px_0_rgba(255,255,255,0.08)]'
                    }`}
                  >
                    {/* Magnetic sliding frosted highlight pill */}
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute left-0 top-1 bottom-1 rounded-full bg-white/[0.08] border border-white/[0.11] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] transition-[transform,width,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]"
                      style={{
                        transform: `translateX(${navPill.left}px)`,
                        width: `${navPill.width}px`,
                        opacity: navPill.visible ? 1 : 0,
                      }}
                    />
                    {navItems.map((item) => {
                      const Icon = item.icon;
                      return (
                        <button
                          key={item.key}
                          type="button"
                          onMouseEnter={(e) => {
                            const el = e.currentTarget;
                            setNavPill({
                              left: el.offsetLeft,
                              width: el.offsetWidth,
                              visible: true,
                            });
                          }}
                          onFocus={(e) => {
                            const el = e.currentTarget;
                            setNavPill({
                              left: el.offsetLeft,
                              width: el.offsetWidth,
                              visible: true,
                            });
                          }}
                          onClick={item.onClick}
                          className={`group/nav relative z-10 inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[13px] font-medium rounded-full transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981] ${
                            item.active
                              ? 'text-white'
                              : 'text-[#9DA7B4] hover:text-[#F9FAFB]'
                          }`}
                        >
                          <Icon
                            className={`w-3.5 h-3.5 transition-all duration-200 ${
                              item.active
                                ? 'text-[#34D399]'
                                : 'text-[#6E7886] group-hover/nav:text-[#34D399] group-hover/nav:scale-110'
                            }`}
                            aria-hidden="true"
                          />
                          <span>{item.label}</span>
                          {item.active && (
                            <span
                              aria-hidden="true"
                              className="absolute bottom-[3px] left-1/2 -translate-x-1/2 w-4 h-[1.5px] rounded-full bg-gradient-to-r from-transparent via-[#34D399] to-transparent"
                            />
                          )}
                        </button>
                      );
                    })}
                  </nav>
                ) : (
                  <button
                    type="button"
                    onClick={() => setPaletteOpen(true)}
                    className="dock-sheen group/isearch w-[330px] lg:w-[370px] h-9 px-3.5 inline-flex items-center justify-between gap-3 rounded-full bg-white/[0.045] hover:bg-white/[0.08] border border-white/[0.09] hover:border-[#10B981]/50 text-xs text-[#909AA8] hover:text-[#F3F4F6] transition-all duration-200 active:scale-[0.985] whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]"
                  >
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <Search
                        className="w-3.5 h-3.5 text-[#34D399] shrink-0 transition-transform duration-200 group-hover/isearch:scale-110"
                        aria-hidden="true"
                      />
                      <span className="truncate">Search servers, codes, or IP...</span>
                    </span>
                    <kbd className="inline-flex items-center px-1.5 py-0.5 rounded-full bg-white/[0.07] border border-white/[0.08] font-mono text-[10px] leading-none text-[#A3ADB9] group-hover/isearch:text-[#6EE7B7] group-hover/isearch:border-[#10B981]/35 transition-colors shrink-0">
                      ⌘K
                    </kbd>
                  </button>
                )}
              </div>

              {/* Zone 3: Right — Crisp command trigger, saved shortcut, compact island tools & winter switch */}
              <div className={`relative z-10 flex items-center justify-end gap-1.5 shrink-0 ${isIsland ? '' : 'md:flex-1'}`}>
                {isIsland ? (
                  <>
                    <div className="hidden md:flex items-center gap-1">
                      {[
                        { label: 'Rising', icon: TrendingUp, active: risingOpen, onClick: () => openSectionWithLoader('rising') },
                        { label: 'Scripts', icon: Layers, active: resourcesOpen, onClick: () => openSectionWithLoader('scripts') },
                        { label: 'Compare', icon: SlidersHorizontal, active: compareOpen, onClick: () => handleOpenCompare() },
                      ].map((tool) => {
                        const Icon = tool.icon;
                        return (
                          <button
                            key={tool.label}
                            type="button"
                            onClick={tool.onClick}
                            aria-label={tool.label}
                            className={`group/tip relative inline-flex items-center justify-center w-8.5 h-8.5 rounded-full transition-all duration-200 active:scale-[0.92] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981] ${
                              tool.active
                                ? 'bg-[#10B981]/15 text-[#34D399]'
                                : 'text-[#9DA7B4] hover:text-white hover:bg-white/[0.08]'
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                            <span className="dock-tip absolute top-full mt-2 px-2 py-1 rounded-md bg-[#0E1318]/95 border border-white/[0.1] text-[11px] font-medium text-[#E5E7EB] whitespace-nowrap shadow-[0_8px_24px_rgba(0,0,0,0.55)]">
                              {tool.label}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Mobile search icon inside island */}
                    <button
                      type="button"
                      onClick={() => setPaletteOpen(true)}
                      aria-label="Quick search"
                      className="md:hidden inline-flex items-center justify-center w-8.5 h-8.5 rounded-full bg-white/[0.06] border border-white/[0.1] text-[#D1D5DB] hover:text-white transition-all duration-200 active:scale-[0.92] cursor-pointer"
                    >
                      <Search className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={handleRandomServer}
                    disabled={!overview?.topServers.length && !listData?.items.length}
                    aria-label="Inspect random live server"
                    className="dock-sheen group/rand inline-flex items-center gap-2 h-9 px-3 sm:px-3.5 text-xs font-medium text-[#D1D5DB] hover:text-white bg-[#0E1318]/75 hover:bg-[#141B22] border border-white/[0.1] hover:border-[#10B981]/45 rounded-full shadow-[0_8px_24px_rgba(0,0,0,0.28),inset_0_1px_0_rgba(255,255,255,0.08)] hover:shadow-[0_0_24px_rgba(16,185,129,0.18)] transition-all duration-200 active:scale-[0.96] disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]"
                  >
                    <Shuffle
                      className="w-3.5 h-3.5 text-[#9CA3AF] group-hover/rand:text-[#34D399] transition-transform duration-300 group-hover/rand:rotate-180"
                      aria-hidden="true"
                    />
                    <span className="hidden sm:inline">Random</span>
                  </button>
                )}

                {bookmarks.length > 0 && (
                  <button
                    type="button"
                    onClick={openSaved}
                    aria-label={`Saved servers (${bookmarks.length})`}
                    className="group/tip relative inline-flex items-center justify-center gap-1 h-8.5 px-2.5 rounded-full bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.09] hover:border-[#10B981]/40 text-xs font-mono text-[#A1AAB6] hover:text-[#6EE7B7] transition-all duration-200 active:scale-[0.94] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]"
                  >
                    <Bookmark className="w-3.5 h-3.5 text-[#10B981]" fill="currentColor" aria-hidden="true" />
                    <span className="tabular-nums text-[11px]">{bookmarks.length}</span>
                    <span className="dock-tip absolute top-full right-0 mt-2 px-2 py-1 rounded-md bg-[#0E1318]/95 border border-white/[0.1] font-sans text-[11px] font-medium text-[#E5E7EB] whitespace-nowrap shadow-[0_8px_24px_rgba(0,0,0,0.55)]">
                      Saved
                    </span>
                  </button>
                )}
              </div>

              {/* Subtle clipped scroll-progress hairline inside the pill bottom edge */}
              {scrolled && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute bottom-0 inset-x-5 h-[1.5px] overflow-hidden rounded-full"
                >
                  <div
                    className="h-full w-full origin-left bg-gradient-to-r from-[#059669] via-[#10B981] to-[#6EE7B7]"
                    style={{ transform: `scaleX(${scrollProgress})` }}
                  />
                </div>
              )}
            </div>
          );
        })()}
      </header>

      <main className="relative z-10 flex-1 w-full max-w-7xl mx-auto px-4 sm:px-8 pb-16">
        {activeServer ? (
          <div className="pt-4 pb-10 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <button
                type="button"
                onClick={handleBackHome}
                className="inline-flex items-center gap-2 text-sm text-[#9CA3AF] hover:text-[#F3F4F6] transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                <span>Back to directory</span>
              </button>

              <form
                onSubmit={handleHeroSubmit}
                className="flex items-center gap-2 w-full sm:w-auto sm:min-w-[360px]"
              >
                <div className="relative flex-1">
                  <Search
                    className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={input}
                    onPaste={handleMultiLinePaste}
                    onChange={(e) => {
                      setInput(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="Search code(s), link, name, or IP..."
                    className="w-full h-10 pl-9 pr-3 bg-[#10141A] border border-[#1E242D] rounded-lg text-xs font-mono text-[#F3F4F6] placeholder-[#6B7280] focus:outline-none focus:border-[#10B981]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loadingResolve}
                  className="h-10 px-4 inline-flex items-center justify-center gap-1.5 text-xs font-semibold bg-[#10B981] hover:bg-[#059669] text-[#05140E] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                >
                  {loadingResolve ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      <span>Loading...</span>
                    </>
                  ) : (
                    <>
                      <span>Inspect</span>
                      <LensIcon className="w-3.5 h-3.5" />
                    </>
                  )}
                </button>
              </form>
            </div>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            <ServerDossier
              key={activeServer.code}
              server={activeServer}
              isBookmarked={bookmarkSet.has(activeServer.code)}
              onToggleBookmark={handleToggleBookmark}
              onRefresh={(code) => void performResolve(code, { refresh: true })}
              refreshing={loadingResolve}
              onCompare={(srv) => handleOpenCompare(srv)}
            />
          </div>
        ) : (
          <div className="space-y-10">
            {/* Centered Editorial Command Hero */}
            <section className="rise-in rise-delay-1 pt-8 sm:pt-14 pb-3 max-w-3xl mx-auto text-center space-y-6 relative z-10">
              <div className="space-y-3.5 relative">
                {winterMode && (
                  <svg
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                    className="pointer-events-none hidden sm:block w-5 h-5 text-[#FDE68A]/85 mx-auto -mb-1 star-pulse drop-shadow-[0_0_12px_rgba(253,230,138,0.55)]"
                    fill="currentColor"
                  >
                    <path d="M12 1.5l2.15 7.35L21.5 11l-7.35 2.15L12 20.5l-2.15-7.35L2.5 11l7.35-2.15L12 1.5z" />
                  </svg>
                )}
                <h1
                  className={`font-display font-bold tracking-tight leading-[1.04] bg-clip-text text-transparent ${
                    winterMode
                      ? 'hero-christmas-title'
                      : 'bg-gradient-to-b from-white via-[#F3F4F6] to-[#A7F3D0]'
                  }`}
                  style={{ fontSize: 'clamp(2.4rem, 4.9vw, 3.75rem)', textWrap: 'balance' }}
                >
                  FiveM server lookup
                </h1>
                <p className="text-[15px] sm:text-base text-[#9CA3AF] leading-relaxed max-w-xl mx-auto">
                  Direct endpoints, hosting details, active players, and full resource lists across
                  the live Cfx.re network.
                </p>
              </div>

              {/* Wide Centered Command Bar */}
              <div ref={heroBoxRef} className="relative pt-3 text-left">
                {winterMode && (
                  <>
                    {/* Left sculpted snow drift sitting naturally on the top rim */}
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 130 22"
                      className="pointer-events-none absolute -top-[1px] left-4 sm:left-5 w-[82px] sm:w-[112px] h-[15px] sm:h-[19px] z-20 drop-shadow-[0_2px_4px_rgba(0,0,0,0.45)]"
                      fill="none"
                    >
                      <defs>
                        <linearGradient id="snowLeft" x1="0" y1="0" x2="0" y2="22" gradientUnits="userSpaceOnUse">
                          <stop offset="0%" stopColor="#FFFFFF" />
                          <stop offset="68%" stopColor="#E6F2F8" />
                          <stop offset="100%" stopColor="#BDD4E2" />
                        </linearGradient>
                      </defs>
                      <path
                        d="M2 16 C12 7, 26 5, 40 9 C52 2, 72 1, 86 9 C99 6, 114 8, 128 16 C122 18, 116 17, 110 19 C104 21, 98 16, 90 17 C78 18, 66 20, 56 17 C44 15, 34 21, 24 18 C14 16, 8 18, 2 16 Z"
                        fill="url(#snowLeft)"
                      />
                    </svg>

                    {/* Right sculpted snow drift + minimalist holly sprig above Inspect button */}
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 120 26"
                      className="pointer-events-none absolute -top-[3px] right-4 sm:right-6 w-[76px] sm:w-[104px] h-[17px] sm:h-[22px] z-20 drop-shadow-[0_2px_4px_rgba(0,0,0,0.45)]"
                      fill="none"
                    >
                      <defs>
                        <linearGradient id="snowRight" x1="0" y1="0" x2="0" y2="24" gradientUnits="userSpaceOnUse">
                          <stop offset="0%" stopColor="#FFFFFF" />
                          <stop offset="68%" stopColor="#E6F2F8" />
                          <stop offset="100%" stopColor="#BDD4E2" />
                        </linearGradient>
                      </defs>
                      <path
                        d="M4 20 C14 12, 28 10, 42 13 C54 6, 74 5, 88 12 C100 10, 110 13, 118 20 C110 22, 102 20, 94 22 C84 24, 72 19, 60 21 C46 23, 34 19, 22 22 C14 23, 9 21, 4 20 Z"
                        fill="url(#snowRight)"
                      />
                      {/* Tiny holly leaves + ruby berries */}
                      <path d="M88 11 C82 5, 76 6, 75 11 C79 13, 84 13, 88 11 Z" fill="#10B981" />
                      <path d="M88 11 C94 5, 100 6, 101 11 C97 13, 92 13, 88 11 Z" fill="#059669" />
                      <circle cx="88" cy="10" r="2.2" fill="#EF4444" />
                      <circle cx="85.8" cy="12.6" r="1.9" fill="#DC2626" />
                      <circle cx="90.2" cy="12.6" r="1.9" fill="#DC2626" />
                      <circle cx="87.4" cy="9.3" r="0.6" fill="#FCA5A5" />
                    </svg>
                  </>
                )}
                <form
                  onSubmit={handleHeroSubmit}
                  className={`relative flex flex-col sm:flex-row items-stretch gap-2 p-1.5 rounded-2xl border shadow-[0_24px_70px_rgba(0,0,0,0.58)] focus-within:border-[#10B981]/75 transition-colors overflow-hidden ${
                    winterMode
                      ? 'christmas-panel border-[#2C3B3D]'
                      : 'glass-panel border-[#283240]'
                  }`}
                >
                  {/* Subtle winter frosted top rim sheen */}
                  <div
                    aria-hidden="true"
                    className={`pointer-events-none absolute top-0 inset-x-0 h-px bg-gradient-to-r from-transparent to-transparent ${
                      winterMode ? 'via-[#FEF3C7]/45' : 'via-white/30'
                    }`}
                  />
                  <div className="relative flex-1">
                    <Search
                      className="w-4 h-4 text-[#6B7280] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      value={input}
                      onFocus={() => setHeroOpen(true)}
                      onPaste={handleMultiLinePaste}
                      onChange={(e) => {
                        setInput(e.target.value);
                        setHeroOpen(true);
                        if (error) setError(null);
                      }}
                      placeholder="Paste a cfx.re link, join code(s), server name, or ip:port"
                      aria-label="Search server name, cfx code(s), or ip:port"
                      className="w-full h-12 pl-11 pr-10 bg-transparent text-sm text-[#F3F4F6] placeholder-[#6B7280] focus:outline-none"
                    />
                    {heroSuggestLoading && (
                      <Loader2
                        className="w-4 h-4 text-[#10B981] animate-spin absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                    )}
                  </div>
                  <button
                    type="submit"
                    disabled={loadingResolve}
                    className={`relative h-12 px-7 inline-flex items-center justify-center gap-2 text-sm font-semibold bg-[#10B981] hover:bg-[#059669] disabled:opacity-60 text-[#05140E] rounded-xl transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                      winterMode
                        ? 'shadow-[0_0_32px_rgba(16,185,129,0.38),inset_0_1px_0_rgba(255,255,255,0.45)]'
                        : 'shadow-[0_0_28px_rgba(16,185,129,0.28)]'
                    }`}
                  >
                    {loadingResolve ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                        <span>Inspecting</span>
                      </>
                    ) : (
                      <>
                        <span>Inspect</span>
                        <LensIcon className="w-4 h-4" />
                      </>
                    )}
                  </button>
                </form>

                {/* Live Autocomplete Dropdown */}
                {heroOpen && heroSuggestions.length > 0 && (
                  <div className="absolute left-0 right-0 top-[70px] z-30 rounded-xl bg-[#10141A]/98 border border-[#242C38] backdrop-blur-md shadow-[0_24px_60px_rgba(0,0,0,0.75)] overflow-hidden divide-y divide-[#1E242D]">
                    {heroSuggestions.map((srv) => (
                      <button
                        key={srv.code}
                        type="button"
                        onClick={() => handleInspectCode(srv.code)}
                        className="w-full flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-[#161C24] transition-colors text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <ServerIcon src={srv.iconUrl} name={srv.hostname} size="sm" />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-[#F3F4F6] truncate">
                              {srv.hostname}
                            </p>
                            <p className="text-[11px] text-[#6B7280] font-mono truncate">
                              {srv.game} · {srv.code} · {srv.endpoint || 'Proxy'}
                            </p>
                          </div>
                        </div>
                        <span className="text-xs font-mono text-[#34D399] shrink-0 tabular-nums">
                          {srv.clients.toLocaleString()}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Unboxed Live Stats + Quick-Jump Inline Links */}
              <div className="space-y-2.5 pt-1">
                <p className="text-xs sm:text-[13px] text-[#9CA3AF] tabular-nums">
                  <span className="font-mono font-semibold text-[#F3F4F6]">
                    {overview ? overview.totalPlayers.toLocaleString() : '—'}
                  </span>{' '}
                  players online
                  <span className="mx-2 text-[#4B5563]" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-mono font-semibold text-[#F3F4F6]">
                    {overview ? overview.totalServers.toLocaleString() : '—'}
                  </span>{' '}
                  live servers
                  <span className="mx-2 text-[#4B5563]" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-mono font-semibold text-[#F3F4F6]">
                    {overview ? overview.countriesCount.toLocaleString() : '—'}
                  </span>{' '}
                  countries
                </p>

                <div className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-xs text-[#6B7280]">
                  <button
                    type="button"
                    onClick={() => {
                      const top = overview?.topServers[0]?.code || 'vxz4gq';
                      setInput(top);
                      void performResolve(top);
                    }}
                    className="text-[#9CA3AF] hover:text-[#34D399] transition-colors cursor-pointer"
                  >
                    Top server
                  </button>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => handleFilterFramework('QBCore')}
                    className="text-[#9CA3AF] hover:text-[#34D399] transition-colors cursor-pointer"
                  >
                    QBCore
                  </button>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => handleFilterFramework('ESX')}
                    className="text-[#9CA3AF] hover:text-[#34D399] transition-colors cursor-pointer"
                  >
                    ESX
                  </button>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => handleFilterFramework('Qbox')}
                    className="text-[#9CA3AF] hover:text-[#34D399] transition-colors cursor-pointer"
                  >
                    Qbox
                  </button>
                </div>

                {error && (
                  <div
                    role="alert"
                    className="mt-3 flex items-start gap-2.5 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 text-left"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{error}</span>
                  </div>
                )}

                {batchResults && batchResults.length > 0 && (
                  <div className="mt-3 rounded-2xl glass-panel border border-[#242C38] overflow-hidden text-left shadow-[0_20px_60px_rgba(0,0,0,0.5)]">
                    <div className="flex items-center justify-between px-4 py-2.5 border-b border-[#1E242D]">
                      <span className="text-xs font-medium text-[#D1D5DB] tabular-nums">
                        {batchResults.filter((r) => r.ok).length} of {batchResults.length} servers resolved
                      </span>
                      <button
                        type="button"
                        onClick={() => setBatchResults(null)}
                        aria-label="Close results"
                        className="p-1 rounded-md text-[#6B7280] hover:text-[#F3F4F6] hover:bg-[#1C232D] transition-colors cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                    <div className="divide-y divide-[#1A2029]">
                      {batchResults.map((item, idx) =>
                        item.ok && item.server ? (
                          <button
                            key={`${item.server.code}-${idx}`}
                            type="button"
                            onClick={() => handleSelectResolved(item.server!)}
                            className="w-full px-4 py-3 flex items-center justify-between gap-3 hover:bg-[#151B23] transition-colors text-left cursor-pointer"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <CheckCircle2
                                className="w-4 h-4 text-[#10B981] shrink-0"
                                aria-hidden="true"
                              />
                              <ServerIcon
                                src={item.server.iconUrl}
                                name={item.server.hostnameClean}
                                size="sm"
                              />
                              <div className="min-w-0">
                                <p className="text-sm font-medium text-[#F3F4F6] truncate">
                                  {item.server.hostnameClean}
                                </p>
                                <p className="mt-0.5 text-[11px] font-mono text-[#6B7280] flex items-center gap-1.5 truncate">
                                  <CountryFlag iso2={item.server.network?.countryCode} size="xs" />
                                  <span className="truncate">
                                    {item.server.code} · {item.server.network?.endpoint || item.server.endpoints[0] || 'Proxy / Hidden'}
                                  </span>
                                </p>
                              </div>
                            </div>
                            <span className="text-xs font-mono text-[#34D399] shrink-0 tabular-nums">
                              {item.server.clients.toLocaleString()}/{item.server.maxClients.toLocaleString()}
                            </span>
                          </button>
                        ) : (
                          <div
                            key={`${item.input}-${idx}`}
                            className="px-4 py-3 flex items-center gap-3 text-xs text-rose-300"
                          >
                            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                            <span className="font-mono truncate">{item.input}</span>
                            <span className="text-rose-300/75 ml-auto shrink-0">
                              {item.error || 'Not found'}
                            </span>
                          </div>
                        )
                      )}
                    </div>
                  </div>
                )}

                {overviewError && (
                  <div className="mt-3 flex items-center justify-between gap-3 p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-200 text-left">
                    <span>{overviewError}</span>
                    <button
                      type="button"
                      onClick={() => void fetchOverview()}
                      className="font-medium underline cursor-pointer shrink-0"
                    >
                      Retry
                    </button>
                  </div>
                )}
              </div>
            </section>

            {/* 7 / 5 Asymmetric Live Workspace */}
            <section className="rise-in rise-delay-2 grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch relative z-10">
              {/* Left: Top 6 Live Servers Leaderboard */}
              <div
                className={`lg:col-span-7 rounded-2xl border flex flex-col overflow-hidden relative ${
                  winterMode ? 'christmas-panel border-[#273437]' : 'glass-panel border-[#1E2530]'
                }`}
              >
                <div
                  aria-hidden="true"
                  className={`pointer-events-none absolute top-0 inset-x-0 h-px bg-gradient-to-r from-transparent to-transparent ${
                    winterMode ? 'via-[#FEF3C7]/40' : 'via-white/20'
                  }`}
                />
                <div className="px-5 py-4 border-b border-[#1E242D] flex items-center justify-between gap-4">
                  <div className="flex items-center gap-2.5">
                    {winterMode && (
                      <svg
                        viewBox="0 0 28 24"
                        aria-hidden="true"
                        className="w-6 h-5 shrink-0"
                        fill="none"
                      >
                        {/* Minimalist holly leaves + red berries */}
                        <path
                          d="M14 14 C10 7, 3 8, 2 13 C6 15, 10 15, 14 14 Z"
                          fill="#10B981"
                          fillOpacity="0.88"
                        />
                        <path
                          d="M14 14 C18 7, 25 8, 26 13 C22 15, 18 15, 14 14 Z"
                          fill="#059669"
                          fillOpacity="0.95"
                        />
                        <circle cx="14" cy="12" r="2.6" fill="#EF4444" />
                        <circle cx="11.2" cy="15.2" r="2.2" fill="#DC2626" />
                        <circle cx="16.8" cy="15.2" r="2.2" fill="#DC2626" />
                        <circle cx="13.2" cy="11.2" r="0.7" fill="#FCA5A5" />
                      </svg>
                    )}
                    <div>
                      <h2 className="text-sm font-semibold text-[#F3F4F6]">Live top servers</h2>
                      <p className="text-xs text-[#6B7280] mt-0.5">
                        Highest active player counts right now
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={scrollToBrowser}
                    className="text-xs font-medium text-[#34D399] hover:text-[#6EE7B7] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Browse all
                  </button>
                </div>

                <div className="flex-1 divide-y divide-[#1E242D]">
                  {topSixServers.length === 0
                    ? Array.from({ length: 6 }).map((_, idx) => (
                        <div key={idx} className="px-5 py-3.5">
                          <div className="h-9 bg-[#161C24] rounded-lg animate-pulse" />
                        </div>
                      ))
                    : topSixServers.map((srv, idx) => {
                        const pct = Math.max(
                          6,
                          Math.round((srv.clients / maxLeaderboardPlayers) * 100)
                        );
                        const copyTarget = srv.endpoint || null;
                        const isEpCopied = Boolean(copyTarget && copiedEndpoint === copyTarget);
                        const isCmdCopied = copiedCode === srv.code;
                        return (
                          <div
                            key={srv.code}
                            onClick={() => handleInspectCode(srv.code)}
                            role="button"
                            tabIndex={0}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                handleInspectCode(srv.code);
                              }
                            }}
                            className="w-full px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-[#141D22]/85 transition-colors text-left cursor-pointer group focus-visible:outline-none focus-visible:bg-[#141D22]"
                          >
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                              <span
                                className={`w-6 text-xs font-mono tabular-nums shrink-0 ${
                                  idx === 0
                                    ? 'text-[#FDE68A] font-semibold'
                                    : idx === 1
                                      ? 'text-[#E2E8F0] font-medium'
                                      : 'text-[#6B7280]'
                                }`}
                              >
                                #{idx + 1}
                              </span>
                              <ServerIcon src={srv.iconUrl} name={srv.hostname} size="sm" />
                              <div className="min-w-0 flex-1">
                                <p className="text-sm font-medium text-[#F3F4F6] group-hover:text-white truncate">
                                  {srv.hostname}
                                </p>
                                <div className="mt-0.5 flex items-center gap-2 text-[11px] text-[#6B7280] font-mono truncate">
                                  <span>{srv.game}</span>
                                  <span aria-hidden="true">·</span>
                                  <span>{srv.code}</span>
                                  {srv.countryCode && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className="font-sans inline-flex items-center gap-1">
                                        <CountryFlag iso2={srv.countryCode} size="xs" />
                                        <span>{srv.countryCode}</span>
                                      </span>
                                    </>
                                  )}
                                  {srv.endpoint && (
                                    <>
                                      <span className="hidden sm:inline" aria-hidden="true">
                                        ·
                                      </span>
                                      <span className="hidden sm:inline truncate text-[#8B95A5]">
                                        {srv.endpoint}
                                      </span>
                                    </>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-3 shrink-0">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (copyTarget) {
                                    void handleCopyEndpoint(copyTarget);
                                  } else {
                                    void handleQuickCopyConnect(srv.code);
                                  }
                                }}
                                aria-label={copyTarget ? `Copy ${copyTarget}` : `Copy connect command for ${srv.code}`}
                                title={copyTarget ? 'Copy IP:Port' : 'Copy F8 connect'}
                                className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hidden sm:inline-flex items-center justify-center w-7 h-7 rounded-lg bg-white/[0.04] hover:bg-[#10B981]/15 border border-white/[0.08] hover:border-[#10B981]/40 text-[#9CA3AF] hover:text-[#34D399] transition-all cursor-pointer"
                              >
                                {isEpCopied || isCmdCopied ? (
                                  <Check className="w-3.5 h-3.5 text-[#34D399]" aria-hidden="true" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                                )}
                              </button>
                              <div className="flex flex-col items-end gap-1.5 w-24">
                                <span className="text-xs font-mono font-semibold text-[#F3F4F6] tabular-nums">
                                  {srv.clients.toLocaleString()}
                                  {srv.maxClients > 0 && (
                                    <span className="font-normal text-[#6B7280]">
                                      /{srv.maxClients.toLocaleString()}
                                    </span>
                                  )}
                                </span>
                                <div className="w-full h-1 bg-[#1C232D] rounded-full overflow-hidden">
                                  <div
                                    className={`h-full rounded-full ${
                                      idx === 0
                                        ? winterMode
                                          ? 'bg-gradient-to-r from-[#10B981] via-[#6EE7B7] to-[#FDE68A]'
                                          : 'bg-gradient-to-r from-[#10B981] to-[#6EE7B7]'
                                        : 'bg-[#10B981]'
                                    }`}
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                </div>
              </div>

              {/* Right: High-Res Interactive Emerald Globe Card with Spikes & Hover Tooltip */}
              <div className="lg:col-span-5">
                <DottedGlobe
                  countries={overview?.topCountries || []}
                  allCountries={overview?.allCountries || []}
                  onFilterCountry={handleFilterCountry}
                />
              </div>
            </section>

            {/* 3-Column Insights Row */}
            <section className="rise-in rise-delay-3 grid grid-cols-1 md:grid-cols-3 gap-5 relative z-10">
              {/* Column 1: Framework Distribution */}
              <div
                className={`rounded-2xl border p-5 flex flex-col justify-between gap-4 relative overflow-hidden transition-colors duration-200 hover:border-[#243B34] ${
                  winterMode ? 'christmas-panel border-[#243033]' : 'glass-panel border-[#1E2530]'
                }`}
              >
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute top-0 inset-x-0 h-px bg-gradient-to-r from-transparent via-white/15 to-transparent"
                />
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-[#F3F4F6]">Framework distribution</h2>
                  {frameworkFilter !== 'all' && (
                    <button
                      type="button"
                      onClick={() => {
                        setFrameworkFilter('all');
                        setPage(1);
                      }}
                      className="text-xs text-[#34D399] hover:text-[#6EE7B7] cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <div className="space-y-3">
                  {frameworks.length === 0 ? (
                    <p className="text-xs text-[#6B7280]">Loading live counts...</p>
                  ) : (
                    frameworks.map((fw) => {
                      const pct = Math.max(6, Math.round((fw.count / maxFrameworkCount) * 100));
                      const active = frameworkFilter === fw.name.toLowerCase();
                      return (
                        <button
                          key={fw.name}
                          type="button"
                          onClick={() => handleFilterFramework(active ? 'all' : fw.name)}
                          className="w-full text-left group cursor-pointer space-y-1.5"
                        >
                          <div className="flex items-center justify-between text-xs">
                            <span
                              className={`font-medium transition-colors ${
                                active
                                  ? 'text-[#34D399]'
                                  : 'text-[#D1D5DB] group-hover:text-white'
                              }`}
                            >
                              {fw.name}
                            </span>
                            <span className="font-mono text-[#6B7280] tabular-nums">
                              {fw.count.toLocaleString()}
                            </span>
                          </div>
                          <div className="h-1 w-full bg-[#1C232D] rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-colors ${
                                active ? 'bg-[#34D399]' : 'bg-[#10B981]/80 group-hover:bg-[#10B981]'
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Column 2: Most Active Regions */}
              <div
                className={`rounded-2xl border p-5 flex flex-col justify-between gap-4 relative overflow-hidden transition-colors duration-200 hover:border-[#243B34] ${
                  winterMode ? 'christmas-panel border-[#243033]' : 'glass-panel border-[#1E2530]'
                }`}
              >
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute top-0 inset-x-0 h-px bg-gradient-to-r from-transparent via-white/15 to-transparent"
                />
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-[#F3F4F6]">Most active regions</h2>
                  {countryFilter !== 'ALL' && (
                    <button
                      type="button"
                      onClick={() => {
                        setCountryFilter('ALL');
                        setPage(1);
                      }}
                      className="text-xs text-[#34D399] hover:text-[#6EE7B7] cursor-pointer"
                    >
                      Show all
                    </button>
                  )}
                </div>
                <div className="space-y-3">
                  {topRegions.length === 0 ? (
                    <p className="text-xs text-[#6B7280]">Loading live regions...</p>
                  ) : (
                    topRegions.map((region) => {
                      const pct = Math.max(
                        6,
                        Math.round((region.players / maxRegionPlayers) * 100)
                      );
                      const active = countryFilter === region.iso2;
                      return (
                        <button
                          key={region.iso2}
                          type="button"
                          onClick={() => handleFilterCountry(active ? 'ALL' : region.iso2)}
                          className="w-full text-left group cursor-pointer space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span
                              className={`inline-flex items-center gap-2 font-medium truncate transition-colors ${
                                active
                                  ? 'text-[#34D399]'
                                  : 'text-[#D1D5DB] group-hover:text-white'
                              }`}
                            >
                              <CountryFlag iso2={region.iso2} size="sm" />
                              <span className="truncate">{region.name}</span>
                            </span>
                            <span className="font-mono text-[#6B7280] tabular-nums shrink-0">
                              {region.players.toLocaleString()} · {region.servers.toLocaleString()}
                            </span>
                          </div>
                          <div className="h-1 w-full bg-[#1C232D] rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-colors ${
                                active ? 'bg-[#34D399]' : 'bg-[#10B981]/75 group-hover:bg-[#10B981]'
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Column 3: Popular Server Tags */}
              <div
                className={`rounded-2xl border p-5 flex flex-col justify-between gap-4 relative overflow-hidden transition-colors duration-200 hover:border-[#243B34] ${
                  winterMode ? 'christmas-panel border-[#243033]' : 'glass-panel border-[#1E2530]'
                }`}
              >
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute top-0 inset-x-0 h-px bg-gradient-to-r from-transparent via-white/15 to-transparent"
                />
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-[#F3F4F6]">Popular server tags</h2>
                </div>
                {popularTags.length === 0 ? (
                  <p className="text-xs text-[#6B7280]">Loading live tags...</p>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    {popularTags.map((item) => (
                      <button
                        key={item.name}
                        type="button"
                        onClick={() => handleFilterTag(item.name)}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#0B0F14]/90 border border-[#1E242D] hover:border-[#10B981]/45 hover:bg-[#10181C] text-xs transition-colors cursor-pointer group"
                      >
                        <span className="font-mono text-[#D1D5DB] group-hover:text-white truncate">
                          {item.name}
                        </span>
                        <span className="font-mono text-[11px] text-[#6B7280] tabular-nums shrink-0">
                          {item.count.toLocaleString()}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </section>

            {/* Quick Recent & Saved Dock */}
            {(history.length > 0 || savedServers.length > 0) && (() => {
              const showSaved = trayTab === 'saved' && savedServers.length > 0;
              const trayItems = showSaved ? savedServers.slice(0, 8) : history.slice(0, 8);
              return (
                <section className="space-y-3 relative z-10">
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[#0D1217] border border-white/[0.07]">
                      <button
                        type="button"
                        onClick={() => setTrayTab('recent')}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                          !showSaved
                            ? 'bg-white/[0.08] text-white'
                            : 'text-[#8B95A5] hover:text-[#E5E7EB]'
                        }`}
                      >
                        <Clock className="w-3 h-3" aria-hidden="true" />
                        <span>Recent</span>
                      </button>
                      {savedServers.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setTrayTab('saved')}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                            showSaved
                              ? 'bg-[#10B981]/15 text-[#6EE7B7]'
                              : 'text-[#8B95A5] hover:text-[#E5E7EB]'
                          }`}
                        >
                          <Bookmark className="w-3 h-3" aria-hidden="true" />
                          <span>Saved ({savedServers.length})</span>
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 overflow-x-auto pb-1">
                    {trayItems.map((srv) => {
                      const ep = srv.network?.endpoint || srv.endpoints[0] || null;
                      const isCopied = copiedEndpoint === ep || copiedCode === srv.code;
                      return (
                        <div
                          key={srv.code}
                          onClick={() => handleSelectResolved(srv)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              handleSelectResolved(srv);
                            }
                          }}
                          className="group/card flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl bg-[#0E1319]/90 border border-[#1E2530] hover:border-[#10B981]/40 transition-colors min-w-[248px] max-w-[280px] shrink-0 text-left cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <ServerIcon src={srv.iconUrl} name={srv.hostnameClean} size="md" />
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-[#F3F4F6] group-hover/card:text-white truncate">
                                {srv.hostnameClean}
                              </p>
                              <p className="mt-0.5 text-[11px] text-[#6B7280] font-mono flex items-center gap-1.5 truncate">
                                {srv.network?.countryCode && (
                                  <CountryFlag iso2={srv.network.countryCode} size="xs" />
                                )}
                                <span className="truncate">{ep || srv.code}</span>
                              </p>
                              <p className="text-[11px] text-[#6B7280] tabular-nums">
                                <span className="text-[#34D399] font-mono">
                                  {srv.clients.toLocaleString()}
                                </span>{' '}
                                online · {formatRelativeTime(srv.resolvedAt)}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (ep) {
                                void handleCopyEndpoint(ep);
                              } else {
                                void handleQuickCopyConnect(srv.code);
                              }
                            }}
                            aria-label={ep ? `Copy ${ep}` : `Copy connect command for ${srv.code}`}
                            title={ep ? 'Copy IP:Port' : 'Copy F8 connect'}
                            className="inline-flex items-center justify-center w-7 h-7 rounded-lg text-[#6B7280] hover:text-[#34D399] hover:bg-white/[0.06] transition-colors shrink-0 cursor-pointer"
                          >
                            {isCopied ? (
                              <Check className="w-3.5 h-3.5 text-[#34D399]" aria-hidden="true" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                            )}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </section>
              );
            })()}

            {/* Full Global Directory */}
            <section ref={browserSectionRef} className="space-y-4 pt-2 scroll-mt-20">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
                <div className="lg:col-span-6 relative">
                  <Search
                    className="w-4 h-4 text-[#6B7280] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={filterQuery}
                    onChange={(e) => setFilterQuery(e.target.value)}
                    placeholder="Search all servers by name, tag, IP, or code..."
                    aria-label="Search all live servers"
                    className="w-full h-11 pl-11 pr-4 bg-[#10141A] border border-[#1E242D] rounded-xl text-sm text-[#F3F4F6] placeholder-[#6B7280] focus:outline-none focus:border-[#10B981]"
                  />
                </div>

                <div className="lg:col-span-2 relative">
                  <ListFilter
                    className="w-3.5 h-3.5 text-[#9CA3AF] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <select
                    aria-label="Sort servers"
                    value={sortOrder}
                    onChange={(e) => {
                      setSortOrder(e.target.value as typeof sortOrder);
                      setPage(1);
                    }}
                    className="w-full h-11 pl-9 pr-3 bg-[#10141A] border border-[#1E242D] rounded-xl text-xs font-medium text-[#F3F4F6] focus:outline-none focus:border-[#10B981] cursor-pointer"
                  >
                    <option value="cfx">cfx.re order</option>
                    <option value="players">Most players</option>
                    <option value="upvotes">Most upvotes</option>
                    <option value="name">Name (A-Z)</option>
                  </select>
                </div>

                <div className="lg:col-span-2 relative">
                  <Globe
                    className="w-3.5 h-3.5 text-[#9CA3AF] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <select
                    aria-label="Filter by country"
                    value={countryFilter}
                    onChange={(e) => {
                      setCountryFilter(e.target.value);
                      setPage(1);
                    }}
                    className="w-full h-11 pl-9 pr-3 bg-[#10141A] border border-[#1E242D] rounded-xl text-xs font-medium text-[#F3F4F6] focus:outline-none focus:border-[#10B981] cursor-pointer"
                  >
                    <option value="ALL">All countries</option>
                    {(overview?.allCountries || []).map((c) => (
                      <option key={c.iso2} value={c.iso2}>
                        {c.name} ({c.servers.toLocaleString()})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="lg:col-span-2 relative">
                  <SlidersHorizontal
                    className="w-3.5 h-3.5 text-[#9CA3AF] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <select
                    aria-label="Filter by framework"
                    value={frameworkFilter}
                    onChange={(e) => {
                      setFrameworkFilter(e.target.value);
                      setPage(1);
                    }}
                    className="w-full h-11 pl-9 pr-3 bg-[#10141A] border border-[#1E242D] rounded-xl text-xs font-medium text-[#F3F4F6] focus:outline-none focus:border-[#10B981] cursor-pointer"
                  >
                    <option value="all">All cores</option>
                    <option value="qbcore">QBCore</option>
                    <option value="esx">ESX</option>
                    <option value="qbox">Qbox</option>
                    <option value="vrp">vRP</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-2">
                  <div className="inline-flex items-center p-0.5 rounded-lg bg-[#0D1217] border border-white/[0.07]">
                    <button
                      type="button"
                      onClick={() => setListTab('all')}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                        listTab === 'all'
                          ? 'bg-[#10B981]/15 text-[#6EE7B7]'
                          : 'text-[#9CA3AF] hover:text-[#F3F4F6]'
                      }`}
                    >
                      All servers
                    </button>
                    <button
                      type="button"
                      onClick={() => setListTab('saved')}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                        listTab === 'saved'
                          ? 'bg-[#10B981]/15 text-[#6EE7B7]'
                          : 'text-[#9CA3AF] hover:text-[#F3F4F6]'
                      }`}
                    >
                      Saved ({bookmarks.length})
                    </button>
                  </div>
                  {hasActiveFilters && (
                    <button
                      type="button"
                      onClick={() => {
                        setFilterQuery('');
                        setDebouncedQuery('');
                        setCountryFilter('ALL');
                        setFrameworkFilter('all');
                        setPage(1);
                      }}
                      className="px-2.5 py-1 text-xs text-[#34D399] hover:text-[#6EE7B7] cursor-pointer"
                    >
                      Reset filters
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-4 text-xs text-[#6B7280] tabular-nums">
                  <button
                    type="button"
                    onClick={() => {
                      void fetchOverview();
                      if (listTab === 'all') void fetchServers();
                    }}
                    disabled={listLoading}
                    className="inline-flex items-center gap-1.5 text-[#9CA3AF] hover:text-[#F3F4F6] disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${listLoading ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    <span>Refresh</span>
                  </button>
                  <span>
                    {totalCount.toLocaleString()} server{totalCount === 1 ? '' : 's'} · page{' '}
                    {currentPage} of {totalPages.toLocaleString()}
                  </span>
                </div>
              </div>

              {/* Paginated Table */}
              <div
                className={`rounded-2xl border overflow-hidden relative ${
                  winterMode ? 'christmas-panel border-[#243033]' : 'glass-panel border-[#1E2530]'
                }`}
              >
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[780px] lg:min-w-0 lg:table-fixed text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-[#1E242D] text-xs font-medium text-[#6B7280]">
                        <th className="px-4 py-3 font-medium">Server</th>
                        <th className="px-3 py-3 font-medium w-[156px]">Endpoint</th>
                        <th className="px-3 py-3 font-medium w-[100px]">Framework</th>
                        <th className="px-3 py-3 font-medium w-[144px]">Region</th>
                        <th className="px-3 py-3 font-medium text-right w-[84px]">Upvotes</th>
                        <th className="px-3 py-3 font-medium text-right w-[122px]">Players</th>
                        <th className="px-4 py-3 font-medium text-right w-[78px]">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1E242D]">
                      {listLoading && listTab === 'all' && visibleRows.length === 0 ? (
                        Array.from({ length: 10 }).map((_, idx) => (
                          <tr key={idx}>
                            <td colSpan={7} className="px-4 py-3.5">
                              <div className="h-5 bg-[#161C24] rounded animate-pulse w-full" />
                            </td>
                          </tr>
                        ))
                      ) : visibleRows.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="px-4 py-14 text-center text-xs text-[#9CA3AF]">
                            {listTab === 'saved'
                              ? 'Bookmark any server to save it here.'
                              : 'No servers match your current search and filters.'}
                          </td>
                        </tr>
                      ) : (
                        visibleRows.map((srv) => {
                          const saved = bookmarkSet.has(srv.code);
                          const fillPct =
                            srv.maxClients > 0
                              ? Math.min(100, Math.round((srv.clients / srv.maxClients) * 100))
                              : 0;
                          const isCopied = copiedCode === srv.code;
                          return (
                            <tr
                              key={srv.code}
                              onClick={() => handleInspectCode(srv.code)}
                              className={`hover:bg-[#161C24] transition-colors cursor-pointer group ${
                                listLoading && listTab === 'all' ? 'opacity-60' : ''
                              }`}
                            >
                              <td className="px-4 py-3 overflow-hidden">
                                <div className="flex items-center gap-3 min-w-0">
                                  <ServerIcon src={srv.iconUrl} name={srv.hostname} size="sm" />
                                  <div className="min-w-0 flex-1">
                                    <p className="text-sm font-medium text-[#F3F4F6] group-hover:text-white truncate">
                                      {srv.hostname}
                                    </p>
                                    <p className="text-xs text-[#6B7280] font-mono truncate">
                                      {srv.game} · {srv.code}
                                      {srv.gameBuild ? ` · b${srv.gameBuild}` : ''}
                                    </p>
                                  </div>
                                </div>
                              </td>
                              <td
                                className="px-3 py-3 font-mono text-xs text-[#D1D5DB] whitespace-nowrap tabular-nums overflow-hidden"
                                onClick={(e) => {
                                  if (srv.endpoint) {
                                    e.stopPropagation();
                                    void handleCopyEndpoint(srv.endpoint);
                                  }
                                }}
                              >
                                {srv.endpoint ? (
                                  <button
                                    type="button"
                                    title="Click to copy IP:Port"
                                    className="inline-flex items-center gap-1.5 max-w-full hover:text-[#34D399] transition-colors cursor-pointer group/ep"
                                  >
                                    <span className="truncate">{srv.endpoint}</span>
                                    {copiedEndpoint === srv.endpoint ? (
                                      <Check className="w-3 h-3 text-[#34D399] shrink-0" aria-hidden="true" />
                                    ) : (
                                      <Copy
                                        className="w-3 h-3 opacity-0 group-hover/ep:opacity-75 transition-opacity shrink-0"
                                        aria-hidden="true"
                                      />
                                    )}
                                  </button>
                                ) : (
                                  <span className="text-[#6B7280]">Proxy / Hidden</span>
                                )}
                              </td>
                              <td className="px-3 py-3 text-xs text-[#9CA3AF] whitespace-nowrap truncate">
                                {srv.framework}
                              </td>
                              <td className="px-3 py-3 text-xs text-[#9CA3AF] whitespace-nowrap overflow-hidden">
                                <span className="inline-flex items-center gap-1.5 max-w-full">
                                  {srv.countryCode && (
                                    <CountryFlag iso2={srv.countryCode} size="xs" />
                                  )}
                                  <span className="truncate">{srv.countryName || srv.locale || '—'}</span>
                                </span>
                              </td>
                              <td className="px-3 py-3 text-right font-mono text-xs text-[#9CA3AF] whitespace-nowrap tabular-nums">
                                {srv.upvotePower > 0 ? srv.upvotePower.toLocaleString() : '—'}
                              </td>
                              <td className="px-3 py-3 text-right whitespace-nowrap">
                                <div className="inline-flex flex-col items-end gap-1">
                                  <span className="font-mono text-xs text-[#F3F4F6] tabular-nums">
                                    {srv.clients.toLocaleString()}
                                    <span className="text-[#6B7280]">
                                      /{srv.maxClients.toLocaleString()}
                                    </span>
                                  </span>
                                  <div className="w-16 h-1 bg-[#1C232D] rounded-full overflow-hidden">
                                    <div
                                      className={`h-full rounded-full ${
                                        fillPct >= 85 ? 'bg-[#34D399]' : 'bg-[#10B981]/75'
                                      }`}
                                      style={{ width: `${fillPct}%` }}
                                    />
                                  </div>
                                </div>
                              </td>
                              <td
                                className="px-4 py-3 text-right whitespace-nowrap"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    aria-label="Copy F8 connect command"
                                    title="Copy F8 connect"
                                    onClick={() => void handleQuickCopyConnect(srv.code)}
                                    className="p-1.5 rounded-md text-[#6B7280] hover:text-[#F3F4F6] hover:bg-[#1E242D] transition-colors cursor-pointer"
                                  >
                                    {isCopied ? (
                                      <Check className="w-3.5 h-3.5 text-[#34D399]" />
                                    ) : (
                                      <Copy className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    aria-label={saved ? 'Remove bookmark' : 'Save bookmark'}
                                    onClick={() => handleToggleBookmark(srv.code)}
                                    className={`p-1.5 rounded-md hover:bg-[#1E242D] transition-colors cursor-pointer ${
                                      saved ? 'text-[#10B981]' : 'text-[#6B7280] hover:text-[#F3F4F6]'
                                    }`}
                                  >
                                    <Bookmark
                                      className="w-3.5 h-3.5"
                                      fill={saved ? 'currentColor' : 'none'}
                                    />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {totalPages > 1 && (
                <div className="flex flex-wrap items-center justify-between gap-4 pt-1 text-xs">
                  <span className="text-[#6B7280] tabular-nums">
                    Showing {((currentPage - 1) * PAGE_SIZE + 1).toLocaleString()}–
                    {Math.min(currentPage * PAGE_SIZE, totalCount).toLocaleString()} of{' '}
                    {totalCount.toLocaleString()} live servers
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={currentPage <= 1 || listLoading}
                      onClick={() => {
                        setPage((p) => Math.max(1, p - 1));
                        browserSectionRef.current?.scrollIntoView({ behavior: 'smooth' });
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#10141A] border border-[#1E242D] hover:border-[#2C3542] text-[#D1D5DB] disabled:opacity-40 cursor-pointer"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Previous</span>
                    </button>
                    <span className="px-2 font-mono text-[#9CA3AF] tabular-nums">
                      {currentPage} / {totalPages.toLocaleString()}
                    </span>
                    <button
                      type="button"
                      disabled={currentPage >= totalPages || listLoading}
                      onClick={() => {
                        setPage((p) => Math.min(totalPages, p + 1));
                        browserSectionRef.current?.scrollIntoView({ behavior: 'smooth' });
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#10141A] border border-[#1E242D] hover:border-[#2C3542] text-[#D1D5DB] disabled:opacity-40 cursor-pointer"
                    >
                      <span>Next</span>
                      <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              )}
            </section>
          </div>
        )}
      </main>

      <footer className="relative z-10 border-t border-[#1A2029] pt-6 pb-24 md:pb-6">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#6B7280] text-center sm:text-left">
          <span>
            fx-resolver is an independent tool and is not affiliated with Cfx.re, FiveM, or
            Rockstar Games.
          </span>
          <div className="flex flex-wrap items-center justify-center gap-4 sm:gap-5 shrink-0">
            <button
              type="button"
              onClick={() => openSectionWithLoader('rising')}
              className="hover:text-[#F3F4F6] cursor-pointer"
            >
              Rising
            </button>
            <button
              type="button"
              onClick={() => openSectionWithLoader('scripts')}
              className="hover:text-[#F3F4F6] cursor-pointer"
            >
              Indexed scripts
            </button>
            <button
              type="button"
              onClick={() => handleOpenCompare()}
              className="hover:text-[#F3F4F6] cursor-pointer"
            >
              Compare
            </button>
            <button
              type="button"
              onClick={() => setWinterMode((w) => !w)}
              className={`inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                winterMode ? 'text-[#6EE7B7] hover:text-[#A7F3D0]' : 'hover:text-[#F3F4F6]'
              }`}
            >
              <Snowflake className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{winterMode ? 'Winter on' : 'Winter off'}</span>
            </button>
          </div>
        </div>
      </footer>

      {/* Sleek floating mobile navigation dock (gives phone users 1-tap access to every view) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-3 inset-x-3 z-40 mx-auto max-w-sm rounded-2xl bg-[#090D12]/90 backdrop-blur-2xl border border-white/[0.11] shadow-[0_16px_44px_rgba(0,0,0,0.72),inset_0_1px_0_rgba(110,231,183,0.14)] p-1.5 grid grid-cols-4 gap-1"
      >
        {[
          {
            key: 'directory',
            label: 'Directory',
            icon: Globe,
            active: !activeServer && inDirectory && !risingOpen && !resourcesOpen && !compareOpen,
            onClick: scrollToBrowser,
          },
          {
            key: 'rising',
            label: 'Rising',
            icon: TrendingUp,
            active: risingOpen,
            onClick: () => openSectionWithLoader('rising'),
          },
          {
            key: 'scripts',
            label: 'Scripts',
            icon: Layers,
            active: resourcesOpen,
            onClick: () => openSectionWithLoader('scripts'),
          },
          {
            key: 'compare',
            label: 'Compare',
            icon: SlidersHorizontal,
            active: compareOpen,
            onClick: () => handleOpenCompare(),
          },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.key}
              type="button"
              onClick={item.onClick}
              className={`flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-xl text-[10px] font-medium transition-all active:scale-[0.95] cursor-pointer ${
                item.active
                  ? 'bg-[#10B981]/16 text-[#34D399]'
                  : 'text-[#9DA7B4] hover:text-white hover:bg-white/[0.05]'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        overview={overview}
        history={history}
        onInspectCode={handleInspectCode}
        onFilterCountry={handleFilterCountry}
        onFilterFramework={handleFilterFramework}
        onResolveDirect={(val) => void performResolve(val)}
      />

      <ResourceLookupModal
        open={resourcesOpen}
        onClose={() => setResourcesOpen(false)}
        servers={history}
        overview={overview}
        onSelectServer={handleSelectResolved}
        onResolveServer={(code) => performResolve(code, { openDossier: false })}
      />

      <CompareModal
        open={compareOpen}
        onClose={() => setCompareOpen(false)}
        servers={history}
        overview={overview}
        initialLeft={compareSeed}
        onResolveForCompare={(inp) => performResolve(inp, { openDossier: false })}
      />

      <RisingServersModal
        open={risingOpen}
        onClose={() => setRisingOpen(false)}
        overview={overview}
        winterMode={winterMode}
        onInspectCode={handleInspectCode}
      />
    </div>
  );
}
