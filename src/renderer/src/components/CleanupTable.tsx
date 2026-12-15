import { useMemo, useState } from 'react';
import { ArrowDownWideNarrow, FolderOpen, Loader2, Search } from 'lucide-react';
import type { CategoryMeta, ScanResult } from '../api.d';
import { fmt, ICONS } from '../lib';

type Filter = 'all' | 'safe' | 'review';

interface Props {
  cats: CategoryMeta[];
  scans: Record<string, ScanResult>;
  scanning: boolean;
  done: Set<string>;
  cleaningId: string | null;
  lock?: Filter;
  onClean: (c: CategoryMeta) => void;
  onReview: (c: CategoryMeta) => void;
}

export default function CleanupTable({ cats, scans, scanning, done, cleaningId, lock, onClean, onReview }: Props) {
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [asc, setAsc] = useState(false);
  const mode = lock ?? filter;

  const rows = useMemo(() => {
    const list = cats
      .filter((c) => (mode === 'all' ? true : mode === 'review' ? c.review : !c.review))
      .filter((c) => !(mode === 'review' && scans[c.id] && scans[c.id].bytes === 0))
      .filter((c) => c.name.toLowerCase().includes(q.toLowerCase()));
    return list.sort((a, b) => {
      const d = (scans[b.id]?.bytes ?? -1) - (scans[a.id]?.bytes ?? -1);
      return asc ? -d : d;
    });
  }, [cats, scans, mode, q, asc]);

  return (
    <section className="panel p-6">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[22px] font-light tracking-tight">Cleanup items</h2>
        <div className="no-drag flex items-center gap-2">
          <label className="flex h-9 w-[210px] items-center gap-2 rounded-full border border-line bg-white/[0.03] px-3.5 text-mute transition-colors focus-within:border-violet/50">
            <Search size={15} />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search"
              className="w-full bg-transparent text-[13px] text-ink outline-none placeholder:text-mute"
            />
          </label>
          {!lock && (
            <div className="flex items-center rounded-full border border-line bg-white/[0.03] p-[3px]">
              {(['all', 'safe', 'review'] as Filter[]).map((f) => (
                <button key={f} className="chip capitalize" data-active={filter === f} onClick={() => setFilter(f)}>{f}</button>
              ))}
            </div>
          )}
          <button className="btn btn-ghost" onClick={() => setAsc((v) => !v)} aria-label="Toggle sort order">
            <ArrowDownWideNarrow size={15} className={`transition-transform duration-200 ${asc ? 'rotate-180' : ''}`} />
            Size
          </button>
        </div>
      </div>

      <div className="row !h-10 text-[11px] uppercase tracking-[0.12em] text-mute hover:!bg-transparent">
        <span>Item</span><span>Type</span><span className="text-right">Size</span><span>Status</span><span />
      </div>

      {rows.length === 0 && <p className="py-10 text-center text-[13px] text-mute">{mode === 'review' ? 'Nothing to review — every review category came back empty.' : 'Nothing matches.'}</p>}

      {rows.map((c, i) => {
        const res = scans[c.id];
        const Icon = ICONS[c.id];
        const pending = scanning && !done.has(c.id);
        const busy = cleaningId === c.id;
        const empty = res && res.bytes === 0;
        return (
          <div key={c.id} className="row rise" style={{ animationDelay: `${Math.min(i, 8) * 22}ms` }}>
            <div className="flex min-w-0 items-center gap-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[11px] border border-line bg-white/[0.04] text-soft">
                {Icon && <Icon size={16} strokeWidth={1.7} />}
              </span>
              <span className="truncate text-[14px]">{c.name}</span>
            </div>
            <span className={`pill w-fit ${c.review ? 'pill-warn' : 'pill-mute'}`}>{c.review ? 'Review' : 'Safe'}</span>
            <span className="text-right text-[14px] tabular-nums">
              {res ? <span className={pending ? 'text-mute' : ''}>{fmt(res.bytes)}</span> : pending ? <span className="shimmer ml-auto block h-3 w-14" /> : '-'}
            </span>
            <span>
              {pending ? <span className="pill pill-mute">Scanning</span>
                : !res ? <span className="pill pill-mute">Waiting</span>
                : empty ? <span className="pill pill-good">Clean</span>
                : res.bytes > 1e9 ? <span className="pill pill-bad">Large</span>
                : <span className="pill pill-warn">Reclaimable</span>}
            </span>
            <span className="flex items-center justify-end gap-1.5">
              {c.mode !== 'action' && (
                <button
                  className="btn btn-ghost btn-sm row-action !w-[30px] !px-0"
                  title="Reveal in Explorer"
                  aria-label={`Reveal ${c.name} in Explorer`}
                  onClick={() => window.cleaner.revealCategory(c.id)}
                >
                  <FolderOpen size={14} />
                </button>
              )}
              {c.review ? (
                <button className="btn btn-ghost btn-sm row-action" disabled={!res || res.items.length === 0} onClick={() => onReview(c)}>
                  Review{res ? ` (${res.items.length})` : ''}
                </button>
              ) : (
                <button className="btn btn-ghost btn-sm row-action w-[84px]" disabled={!res || res.bytes === 0 || cleaningId !== null} onClick={() => onClean(c)}>
                  {busy ? <Loader2 size={14} className="spin" /> : 'Clean'}
                </button>
              )}
            </span>
          </div>
        );
      })}
    </section>
  );
}
