import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CategoryMeta, ScanResult } from './api.d';
import ReviewModal from './components/ReviewModal';

function fmt(bytes: number) {
  if (bytes >= 1e9) return (bytes / 1e9).toFixed(2) + ' GB';
  if (bytes >= 1e6) return (bytes / 1e6).toFixed(0) + ' MB';
  return (bytes / 1e3).toFixed(0) + ' KB';
}

export default function App() {
  const [drive, setDrive] = useState<{ total: number; free: number } | null>(null);
  const [cats, setCats] = useState<CategoryMeta[]>([]);
  const [scans, setScans] = useState<Record<string, ScanResult>>({});
  const [scanning, setScanning] = useState(false);
  const [cleaning, setCleaning] = useState<string | null>(null);
  const [reviewCat, setReviewCat] = useState<CategoryMeta | null>(null);
  const [log, setLog] = useState<string[]>([]);

  const refresh = useCallback(async () => {
    setDrive(await window.cleaner.driveInfo());
  }, []);

  const scanAll = useCallback(async () => {
    setScanning(true);
    setScans({});
    try {
      const results = await window.cleaner.scanAll();
      setScans(results);
    } finally {
      setScanning(false);
      refresh();
    }
  }, [refresh]);

  useEffect(() => {
    window.cleaner.listCategories().then(setCats);
    refresh();
    const off = window.cleaner.onScanProgress(({ id, result }) =>
      setScans((s) => ({ ...s, [id]: result }))
    );
    return off;
  }, [refresh]);

  const pushLog = (msg: string) => setLog((l) => [msg, ...l].slice(0, 30));

  const clean = async (cat: CategoryMeta, onlyPaths?: string[]) => {
    setCleaning(cat.id);
    try {
      const res = await window.cleaner.cleanCategory(cat.id, onlyPaths);
      pushLog(`${cat.name}: freed ${fmt(res.freed)}${res.error ? ' (partial: ' + res.error + ')' : ''}`);
      const rescan = await window.cleaner.scanCategory(cat.id);
      setScans((s) => ({ ...s, [cat.id]: rescan }));
      await refresh();
    } finally {
      setCleaning(null);
    }
  };

  const cleanAllSafe = async () => {
    for (const cat of cats) {
      if (cat.review) continue;
      if (!scans[cat.id] || scans[cat.id].bytes === 0) continue;
      await clean(cat);
    }
  };

  const used = drive ? drive.total - drive.free : 0;
  const pct = drive ? Math.round((used / drive.total) * 100) : 0;
  const totalReclaimable = useMemo(
    () => Object.values(scans).reduce((s, r) => s + r.bytes, 0),
    [scans]
  );

  return (
    <div className="mx-auto flex h-screen max-w-5xl flex-col gap-5 overflow-y-auto p-6">
      {/* Drive gauge */}
      <section className="rounded-2xl border border-white/10 bg-[#12161e] p-6">
        <div className="flex items-end justify-between">
          <div>
            <h1 className="text-2xl font-semibold">Disk Cleaner</h1>
            <p className="mt-1 text-sm text-slate-400">
              {drive
                ? `${fmt(drive.free)} free of ${fmt(drive.total)} on C:`
                : 'Reading drive...'}
            </p>
          </div>
          {totalReclaimable > 0 && (
            <p className="text-sm text-emerald-400">
              {fmt(totalReclaimable)} reclaimable
            </p>
          )}
        </div>
        <div className="mt-4 h-3 overflow-hidden rounded-full bg-white/10">
          <div
            className={`h-full rounded-full transition-all ${pct > 90 ? 'bg-red-500' : pct > 75 ? 'bg-amber-500' : 'bg-emerald-500'}`}
            style={{ width: `${pct}%` }}
          />
        </div>
        <div className="mt-4 flex gap-3">
          <button
            onClick={scanAll}
            disabled={scanning}
            className="rounded-xl bg-sky-600 px-5 py-2 text-sm font-medium hover:bg-sky-500 disabled:opacity-40"
          >
            {scanning ? 'Scanning...' : 'Scan all'}
          </button>
          <button
            onClick={cleanAllSafe}
            disabled={scanning || cleaning !== null}
            className="rounded-xl bg-emerald-600 px-5 py-2 text-sm font-medium hover:bg-emerald-500 disabled:opacity-40"
          >
            Clean all safe items
          </button>
        </div>
      </section>

      {/* Category cards */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {cats.map((cat) => {
          const res = scans[cat.id];
          const busy = cleaning === cat.id;
          return (
            <div
              key={cat.id}
              className="flex flex-col rounded-2xl border border-white/10 bg-[#12161e] p-4"
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm font-medium leading-tight">{cat.name}</p>
                <span
                  className={`shrink-0 rounded-md px-2 py-0.5 font-mono text-xs ${
                    res && res.bytes > 1e8
                      ? 'bg-amber-500/15 text-amber-300'
                      : 'bg-white/5 text-slate-400'
                  }`}
                >
                  {res ? fmt(res.bytes) : scanning ? '...' : '—'}
                </span>
              </div>
              <div className="mt-auto flex gap-2 pt-3">
                {cat.review ? (
                  <button
                    onClick={() => res && res.items.length > 0 && setReviewCat(cat)}
                    disabled={!res || res.items.length === 0}
                    className="flex-1 rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-300 hover:bg-white/5 disabled:opacity-40"
                  >
                    Review ({res?.items.length ?? 0})
                  </button>
                ) : (
                  <button
                    onClick={() => clean(cat)}
                    disabled={!res || res.bytes === 0 || busy || scanning}
                    className="flex-1 rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-300 hover:bg-white/5 disabled:opacity-40"
                  >
                    {busy ? 'Cleaning...' : 'Clean'}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </section>

      {/* Activity log */}
      {log.length > 0 && (
        <section className="rounded-2xl border border-white/10 bg-[#12161e] p-4">
          <p className="mb-2 text-xs font-medium uppercase tracking-wider text-slate-500">Activity</p>
          <ul className="space-y-1 text-sm text-slate-400">
            {log.map((l, i) => (
              <li key={i} className="font-mono text-xs">{l}</li>
            ))}
          </ul>
        </section>
      )}

      {reviewCat && (
        <ReviewModal
          title={reviewCat.name}
          items={scans[reviewCat.id]?.items ?? []}
          cleaning={cleaning === reviewCat.id}
          onClose={() => setReviewCat(null)}
          onClean={async (paths) => {
            await clean(reviewCat, paths);
            setReviewCat(null);
          }}
        />
      )}
    </div>
  );
}
