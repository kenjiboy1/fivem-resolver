import { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Search } from 'lucide-react';
import type { ResourceCategory, ResolvedServer } from '../types/cfx.ts';
import { categorizeResource } from '../lib/cfxUtils.ts';

interface ResourcesViewProps {
  servers: ResolvedServer[];
  onSelectServer: (server: ResolvedServer) => void;
}

const CATEGORIES: ('All' | ResourceCategory)[] = [
  'All',
  'Framework',
  'Anti-Cheat',
  'Inventory & Economy',
  'Jobs & Activities',
  'Voice & Comms',
  'UI & HUD',
  'Vehicles & Maps',
  'Core & Utility',
];

export function ResourcesView({ servers, onSelectServer }: ResourcesViewProps) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'All' | ResourceCategory>('All');
  const [expanded, setExpanded] = useState<string | null>(null);

  const index = useMemo(() => {
    const map = new Map<string, { name: string; category: ResourceCategory; servers: ResolvedServer[] }>();
    for (const server of servers) {
      const seenInServer = new Set<string>();
      for (const resName of server.resources) {
        if (seenInServer.has(resName)) continue;
        seenInServer.add(resName);
        const existing = map.get(resName);
        if (existing) {
          existing.servers.push(server);
        } else {
          map.set(resName, {
            name: resName,
            category: categorizeResource(resName),
            servers: [server],
          });
        }
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => b.servers.length - a.servers.length || a.name.localeCompare(b.name)
    );
  }, [servers]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return index.filter((entry) => {
      if (category !== 'All' && entry.category !== category) return false;
      if (q && !entry.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [index, category, query]);

  const displayed = filtered.slice(0, 150);

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-semibold text-[#F1F5F9] tracking-tight">
            Resource Index
          </h1>
          <p className="text-sm text-[#94A3B8] mt-1 tabular-nums">
            {index.length.toLocaleString()} unique scripts indexed across {servers.length.toLocaleString()} resolved server{servers.length === 1 ? '' : 's'}.
          </p>
        </div>
      </div>

      {index.length === 0 ? (
        <div className="py-20 px-6 text-center rounded-xl border border-[#1E2532] bg-[#12161D]">
          <h2 className="text-base font-semibold text-[#F1F5F9]">No resources indexed yet</h2>
          <p className="text-sm text-[#94A3B8] mt-1.5 max-w-md mx-auto">
            Search or paste one or more server codes in the main search bar to automatically index their scripts, frameworks, and anti-cheat signatures here.
          </p>
        </div>
      ) : (
        <>
          <div className="relative max-w-md">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search scripts (e.g. ox_inventory, pma-voice, qb-core)..."
              className="w-full pl-9 pr-3 py-2 bg-[#10141A] border border-[#1E242D] rounded-lg text-sm text-[#F3F4F6] placeholder-[#6B7280] focus:outline-none focus:border-[#10B981]"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {CATEGORIES.map((cat) => {
              const active = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[#10B981] text-[#05140E] font-semibold'
                      : 'bg-[#10141A] hover:bg-[#161C24] text-[#9CA3AF] hover:text-[#F3F4F6] border border-[#1E242D]'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>

          <div className="border border-[#1E2532] rounded-xl overflow-hidden bg-[#12161D]">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#1E2532] text-xs font-medium text-[#64748B]">
                  <th className="px-4 py-3 font-medium">Resource Name</th>
                  <th className="px-4 py-3 font-medium w-48">Category</th>
                  <th className="px-4 py-3 font-medium text-right w-32">Servers</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E2532]">
                {displayed.map((entry) => {
                  const isOpen = expanded === entry.name;
                  return (
                    <tr key={entry.name} className="align-top">
                      <td className="px-4 py-2.5" colSpan={3}>
                        <button
                          type="button"
                          onClick={() => setExpanded(isOpen ? null : entry.name)}
                          className="w-full flex items-center justify-between gap-4 text-left cursor-pointer group"
                        >
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            {isOpen ? (
                              <ChevronDown className="w-3.5 h-3.5 text-[#10B981] shrink-0" aria-hidden="true" />
                            ) : (
                              <ChevronRight className="w-3.5 h-3.5 text-[#64748B] group-hover:text-[#F1F5F9] shrink-0" aria-hidden="true" />
                            )}
                            <span className="font-mono text-xs text-[#F1F5F9] truncate">{entry.name}</span>
                          </div>
                          <span className="text-xs text-[#94A3B8] w-48 hidden sm:inline shrink-0">
                            {entry.category}
                          </span>
                          <span className="text-xs font-mono text-[#F1F5F9] text-right w-24 shrink-0 tabular-nums">
                            {entry.servers.length} / {servers.length}
                          </span>
                        </button>
                        {isOpen && (
                          <div className="mt-3 ml-6 pt-3 border-t border-[#1E2532] flex flex-wrap gap-x-4 gap-y-2 text-xs">
                            {entry.servers.map((srv) => (
                              <button
                                key={srv.code}
                                type="button"
                                onClick={() => onSelectServer(srv)}
                                className="text-[#34D399] hover:text-[#6EE7B7] underline-offset-2 hover:underline cursor-pointer"
                              >
                                {srv.hostnameClean} ({srv.code})
                              </button>
                            ))}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={3} className="px-4 py-10 text-center text-xs text-[#94A3B8]">
                      No indexed resources match your current filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {filtered.length > 150 && (
            <p className="text-xs text-[#64748B] text-center tabular-nums">
              Showing top 150 of {filtered.length.toLocaleString()} matching resources. Refine your search to narrow results.
            </p>
          )}
        </>
      )}
    </div>
  );
}
