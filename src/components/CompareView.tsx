import { useMemo, useState, type FormEvent } from 'react';
import { Loader2, Search } from 'lucide-react';
import type { ResolvedServer } from '../types/cfx.ts';
import { detectAntiCheats, detectFramework } from '../lib/cfxUtils.ts';
import { ServerIcon } from './ServerIcon.tsx';

interface CompareViewProps {
  servers: ResolvedServer[];
  initialLeft: ResolvedServer | null;
  onResolveForCompare: (input: string) => Promise<ResolvedServer | null>;
}

export function CompareView({ servers, initialLeft, onResolveForCompare }: CompareViewProps) {
  const [leftCode, setLeftCode] = useState<string>(initialLeft?.code || servers[0]?.code || '');
  const [rightCode, setRightCode] = useState<string>(
    servers.find((s) => s.code !== (initialLeft?.code || servers[0]?.code))?.code || ''
  );
  const [diffTab, setDiffTab] = useState<'shared' | 'onlyA' | 'onlyB'>('shared');

  const left = useMemo(() => servers.find((s) => s.code === leftCode) || null, [servers, leftCode]);
  const right = useMemo(() => servers.find((s) => s.code === rightCode) || null, [servers, rightCode]);

  const resourceDiff = useMemo(() => {
    if (!left || !right) return { shared: [] as string[], onlyA: [] as string[], onlyB: [] as string[] };
    const setA = new Set(left.resources);
    const setB = new Set(right.resources);
    const shared: string[] = [];
    const onlyA: string[] = [];
    const onlyB: string[] = [];
    for (const r of setA) {
      if (setB.has(r)) shared.push(r);
      else onlyA.push(r);
    }
    for (const r of setB) {
      if (!setA.has(r)) onlyB.push(r);
    }
    shared.sort((a, b) => a.localeCompare(b));
    onlyA.sort((a, b) => a.localeCompare(b));
    onlyB.sort((a, b) => a.localeCompare(b));
    return { shared, onlyA, onlyB };
  }, [left, right]);

  const activeDiffList =
    diffTab === 'shared' ? resourceDiff.shared : diffTab === 'onlyA' ? resourceDiff.onlyA : resourceDiff.onlyB;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl md:text-3xl font-semibold text-[#F1F5F9] tracking-tight">
          Compare Servers
        </h1>
        <p className="text-sm text-[#94A3B8] mt-1">
          Inspect two servers side by side to compare hosting, configuration flags, and resource overlap.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <CompareSlot
          label="Server A"
          selectedCode={leftCode}
          servers={servers}
          onSelectCode={setLeftCode}
          onResolve={async (input) => {
            const srv = await onResolveForCompare(input);
            if (srv) setLeftCode(srv.code);
          }}
        />
        <CompareSlot
          label="Server B"
          selectedCode={rightCode}
          servers={servers}
          onSelectCode={setRightCode}
          onResolve={async (input) => {
            const srv = await onResolveForCompare(input);
            if (srv) setRightCode(srv.code);
          }}
        />
      </div>

      {left && right ? (
        <div className="space-y-8">
          <div className="border border-[#1E2532] rounded-xl overflow-hidden bg-[#12161D]">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-[#1E2532]">
                    <th className="px-5 py-4 text-xs font-medium text-[#64748B] w-48">Attribute</th>
                    <th className="px-5 py-4 font-medium text-[#F1F5F9]">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <ServerIcon src={left.iconUrl} name={left.hostnameClean} size="sm" />
                        <span className="truncate max-w-xs">{left.hostnameClean}</span>
                      </div>
                    </th>
                    <th className="px-5 py-4 font-medium text-[#F1F5F9]">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <ServerIcon src={right.iconUrl} name={right.hostnameClean} size="sm" />
                        <span className="truncate max-w-xs">{right.hostnameClean}</span>
                      </div>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E2532] text-xs">
                  <CompareRow label="Code" a={left.code} b={right.code} mono />
                  <CompareRow label="Endpoint" a={left.endpoints[0] || 'Hidden'} b={right.endpoints[0] || 'Hidden'} mono />
                  <CompareRow label="Hosting / ISP" a={left.network?.isp || '—'} b={right.network?.isp || '—'} />
                  <CompareRow label="Location" a={left.network?.country || '—'} b={right.network?.country || '—'} />
                  <CompareRow label="Game" a={left.game} b={right.game} />
                  <CompareRow label="Framework" a={detectFramework(left)} b={detectFramework(right)} />
                  <CompareRow
                    label="Anti-Cheat"
                    a={detectAntiCheats(left.resources).join(', ') || 'None detected'}
                    b={detectAntiCheats(right.resources).join(', ') || 'None detected'}
                  />
                  <CompareRow
                    label="Players"
                    a={`${left.clients.toLocaleString()} / ${left.maxClients.toLocaleString()}`}
                    b={`${right.clients.toLocaleString()} / ${right.maxClients.toLocaleString()}`}
                    mono
                  />
                  <CompareRow
                    label="Upvote Power"
                    a={left.upvotePower !== null ? left.upvotePower.toLocaleString() : '—'}
                    b={right.upvotePower !== null ? right.upvotePower.toLocaleString() : '—'}
                    mono
                  />
                  <CompareRow label="Game Build" a={left.gameBuild || 'Default'} b={right.gameBuild || 'Default'} mono />
                  <CompareRow label="OneSync" a={left.oneSync ? 'Enabled' : 'No'} b={right.oneSync ? 'Enabled' : 'No'} />
                  <CompareRow
                    label="Resources"
                    a={left.resources.length.toLocaleString()}
                    b={right.resources.length.toLocaleString()}
                    mono
                  />
                </tbody>
              </table>
            </div>
          </div>

          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#1E2532]">
              <div className="flex items-center gap-6">
                <button
                  type="button"
                  onClick={() => setDiffTab('shared')}
                  className={`py-3 text-sm font-medium border-b-2 transition-colors cursor-pointer tabular-nums ${
                    diffTab === 'shared'
                      ? 'border-[#10B981] text-[#F3F4F6]'
                      : 'border-transparent text-[#9CA3AF] hover:text-[#F3F4F6]'
                  }`}
                >
                  Shared ({resourceDiff.shared.length})
                </button>
                <button
                  type="button"
                  onClick={() => setDiffTab('onlyA')}
                  className={`py-3 text-sm font-medium border-b-2 transition-colors cursor-pointer tabular-nums ${
                    diffTab === 'onlyA'
                      ? 'border-[#10B981] text-[#F3F4F6]'
                      : 'border-transparent text-[#9CA3AF] hover:text-[#F3F4F6]'
                  }`}
                >
                  Only in A ({resourceDiff.onlyA.length})
                </button>
                <button
                  type="button"
                  onClick={() => setDiffTab('onlyB')}
                  className={`py-3 text-sm font-medium border-b-2 transition-colors cursor-pointer tabular-nums ${
                    diffTab === 'onlyB'
                      ? 'border-[#10B981] text-[#F3F4F6]'
                      : 'border-transparent text-[#9CA3AF] hover:text-[#F3F4F6]'
                  }`}
                >
                  Only in B ({resourceDiff.onlyB.length})
                </button>
              </div>
            </div>

            {activeDiffList.length === 0 ? (
              <p className="py-10 text-center text-xs text-[#94A3B8] border border-[#1E2532] rounded-xl bg-[#12161D]">
                No resources in this comparison bucket.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-1.5 p-5 border border-[#1E2532] rounded-xl bg-[#12161D] font-mono text-xs text-[#CBD5E1]">
                {activeDiffList.map((name) => (
                  <div key={name} className="truncate py-1 border-b border-[#1E2532]/60" title={name}>
                    {name}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="py-16 px-6 text-center rounded-xl border border-[#1E2532] bg-[#12161D]">
          <p className="text-sm font-medium text-[#F1F5F9]">Select or resolve two servers above</p>
          <p className="text-xs text-[#94A3B8] mt-1">
            Enter any cfx.re join link, server code, or public ip:port in both slots to generate a side-by-side diff.
          </p>
        </div>
      )}
    </div>
  );
}

function CompareSlot({
  label,
  selectedCode,
  servers,
  onSelectCode,
  onResolve,
}: {
  label: string;
  selectedCode: string;
  servers: ResolvedServer[];
  onSelectCode: (code: string) => void;
  onResolve: (input: string) => Promise<void>;
}) {
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    setLoading(true);
    try {
      await onResolve(input.trim());
      setInput('');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-5 rounded-xl border border-[#1E2532] bg-[#12161D] space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[#F1F5F9]">{label}</span>
        {servers.length > 0 && (
          <select
            aria-label={`Choose ${label} from history`}
            value={selectedCode}
            onChange={(e) => onSelectCode(e.target.value)}
            className="max-w-[240px] px-2.5 py-1.5 text-xs bg-[#0C0F14] border border-[#242C38] rounded-md text-[#F3F4F6] focus:outline-none focus:border-[#10B981] cursor-pointer"
          >
            <option value="">Select resolved server...</option>
            {servers.map((s) => (
              <option key={s.code} value={s.code}>
                {s.hostnameClean} ({s.code})
              </option>
            ))}
          </select>
        )}
      </div>

      <form onSubmit={handleSubmit} className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Paste cfx.re link, code, or ip:port..."
            className="w-full pl-8 pr-3 py-2 bg-[#0C0F14] border border-[#242C38] rounded-md text-xs font-mono text-[#F3F4F6] placeholder-[#4B5563] focus:outline-none focus:border-[#10B981]"
          />
        </div>
        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-[#171C26] hover:bg-[#1E2532] border border-[#2B3445] disabled:opacity-50 text-[#F1F5F9] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {loading && <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />}
          <span>Load</span>
        </button>
      </form>
    </div>
  );
}

function CompareRow({
  label,
  a,
  b,
  mono = false,
}: {
  label: string;
  a: string;
  b: string;
  mono?: boolean;
}) {
  return (
    <tr className="hover:bg-[#171C26] transition-colors">
      <td className="px-5 py-3 text-[#64748B]">{label}</td>
      <td className={`px-5 py-3 text-[#F1F5F9] ${mono ? 'font-mono tabular-nums' : ''}`}>{a}</td>
      <td className={`px-5 py-3 text-[#F1F5F9] ${mono ? 'font-mono tabular-nums' : ''}`}>{b}</td>
    </tr>
  );
}
