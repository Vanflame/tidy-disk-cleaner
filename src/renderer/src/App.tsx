import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Loader2 } from 'lucide-react';
import type { CategoryMeta, ScanResult } from './api.d';
import { fmt, fmtParts, SHORT } from './lib';
import Sidebar, { type View } from './components/Sidebar';
import { BarChart, Donut } from './components/Charts';
import CleanupTable from './components/CleanupTable';
import ScanBar from './components/ScanBar';
import ReviewModal from './components/ReviewModal';
import Settings from './components/Settings';
import DeepScan from '@pro-ui';

interface LogEntry { at: number; text: string; bytes: number }

function Tile({ label, bytes, pill, tone, delay }: { label: string; bytes: number; pill?: string; tone?: 'good' | 'bad' | 'warn' | 'mute'; delay: number }) {
  const [n, u] = fmtParts(bytes);
  return (
    <div className="tile rise p-4" style={{ animationDelay: `${delay}ms` }}>
      <p className="text-[12px] text-mute">{label}</p>
      <div className="mt-2 flex items-center gap-2.5">
        <span className="text-[26px] font-light leading-none tracking-tight tabular-nums">
          {n}<span className="ml-1 text-[14px] text-mute">{u}</span>
        </span>
        {pill && <span className={`pill pill-${tone ?? 'mute'}`}>{pill}</span>}
      </div>
    </div>
  );
}

export default function App() {
  const [view, setView] = useState<View>('overview');
  const [drive, setDrive] = useState<{ total: number; free: number } | null>(null);
  const [cats, setCats] = useState<CategoryMeta[]>([]);
  const [scans, setScans] = useState<Record<string, ScanResult>>(() => {
    try { return JSON.parse(localStorage.getItem('tidy:scans') ?? '{}'); } catch { return {}; }
  });
  const [scanning, setScanning] = useState(false);
  const [done, setDone] = useState<Set<string>>(new Set());
  const [lastScan, setLastScan] = useState<number | null>(() => Number(localStorage.getItem('tidy:scannedAt')) || null);
  const [cleaningId, setCleaningId] = useState<string | null>(null);
  const [bulk, setBulk] = useState(false);
  const [reviewCat, setReviewCat] = useState<CategoryMeta | null>(null);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [freedTotal, setFreedTotal] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const started = useRef(false);

  const refreshDrive = useCallback(async () => setDrive(await window.cleaner.driveInfo()), []);

  const scanAll = useCallback(async () => {
    setScanning(true);
    setDone(new Set());
    try {
      const fresh = await window.cleaner.scanAll();
      setScans(fresh);
      localStorage.setItem('tidy:scans', JSON.stringify(fresh));
      const now = Date.now();
      localStorage.setItem('tidy:scannedAt', String(now));
      setLastScan(now);
    } finally {
      setScanning(false);
      refreshDrive();
    }
  }, [refreshDrive]);

  useEffect(() => {
    window.cleaner.listCategories().then(setCats);
    refreshDrive();
    const off = window.cleaner.onScanProgress(({ id, result }) => {
      setScans((s) => ({ ...s, [id]: result }));
      setDone((d) => new Set(d).add(id));
    });
    const offQuick = window.cleaner.onQuickCleanDone((freed) => {
      setFreedTotal((t) => t + freed);
      setToast(`Quick clean: freed ${fmt(freed)}`);
      refreshDrive();
    });
    if (!started.current) { started.current = true; scanAll(); }
    return () => { off(); offQuick(); };
  }, [refreshDrive, scanAll]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  const clean = async (cat: CategoryMeta, onlyPaths?: string[]) => {
    setCleaningId(cat.id);
    try {
      const res = await window.cleaner.cleanCategory(cat.id, onlyPaths);
      setFreedTotal((t) => t + res.freed);
      setLog((l) => [{ at: Date.now(), text: cat.name, bytes: res.freed }, ...l].slice(0, 60));
      setToast(res.error ? `${cat.name}: ${res.error}` : `${cat.name}: freed ${fmt(res.freed)}`);
      const rescan = await window.cleaner.scanCategory(cat.id);
      setScans((s) => ({ ...s, [cat.id]: rescan }));
      await refreshDrive();
    } finally {
      setCleaningId(null);
    }
  };

  const safeCats = useMemo(() => cats.filter((c) => !c.review), [cats]);
  const safeBytes = safeCats.reduce((s, c) => s + (scans[c.id]?.bytes ?? 0), 0);
  const reviewBytes = cats.filter((c) => c.review).reduce((s, c) => s + (scans[c.id]?.bytes ?? 0), 0);

  const cleanAllSafe = async () => {
    setBulk(true);
    try {
      for (const c of safeCats) if ((scans[c.id]?.bytes ?? 0) > 0) await clean(c);
    } finally { setBulk(false); }
  };

  const used = drive ? drive.total - drive.free : 0;
  const usedPct = drive ? Math.round((used / drive.total) * 100) : 0;
  const readySafe = safeCats.filter((c) => (scans[c.id]?.bytes ?? 0) > 0).length;
  const readyReview = cats.filter((c) => c.review && (scans[c.id]?.bytes ?? 0) > 0 && (scans[c.id]?.items.length ?? 0) > 0).length;

  const bars = useMemo(
    () => cats
      .map((c) => ({ id: c.id, label: SHORT[c.id] ?? c.name, bytes: scans[c.id]?.bytes ?? 0 }))
      .sort((a, b) => b.bytes - a.bytes)
      .slice(0, 8),
    [cats, scans]
  );

  const reclaimable = safeBytes + reviewBytes;
  const slices = drive ? [
    { label: 'In use', value: Math.max(0, used - reclaimable), color: '#3b3b44' },
    { label: 'Reclaimable', value: reclaimable, color: '#b8e830' },
    { label: 'Free', value: drive.free, color: '#c68cf8' },
  ] : [];

  const table = (lock?: 'safe' | 'review') => (
    <CleanupTable
      cats={cats} scans={scans} scanning={scanning} done={done} cleaningId={cleaningId} lock={lock}
      onClean={(c) => clean(c)} onReview={setReviewCat}
    />
  );

  const titles: Record<View, string> = { overview: 'Overview', cleanup: 'Safe cleanup', review: 'Needs review', activity: 'Activity', settings: 'Automation', deepscan: 'Deep scan' };

  return (
    <div className="flex h-full">
      <Sidebar
        view={view} onView={setView}
        safeBytes={fmt(safeBytes)} canClean={safeBytes > 0} busy={bulk} onCleanAll={cleanAllSafe}
        counts={{ cleanup: readySafe, review: readyReview }}
      />

      <main className="flex min-w-0 flex-1 flex-col">
        <header className="drag flex h-[72px] shrink-0 items-center justify-between pl-8 pr-[160px]">
          <h1 className="text-[28px] font-light tracking-tight">{titles[view]}</h1>
          <div className="no-drag flex items-center gap-2.5">
            <span className="pill pill-mute !h-9 !px-4 !text-[12px]">
              C: <b className="mx-1.5 font-medium text-ink">{drive ? fmt(drive.free) : '...'}</b> free
            </span>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto px-8 pb-8">
          <div className="mx-auto flex max-w-[1080px] flex-col gap-5">
            {view !== 'activity' && view !== 'settings' && view !== 'deepscan' && (
              <ScanBar
                scanning={scanning} done={done.size} total={cats.length} lastScan={lastScan}
                waiting={cats.filter((c) => !done.has(c.id)).map((c) => c.name)}
                disabled={scanning || bulk || cleaningId !== null} onScan={scanAll}
              />
            )}
            {view === 'overview' && (
              <>
                <div className="grid grid-cols-4 gap-4">
                  <Tile delay={0} label="Free space" bytes={drive?.free ?? 0} pill={drive ? `${100 - usedPct}%` : undefined} tone={usedPct > 90 ? 'bad' : 'good'} />
                  <Tile delay={40} label="Used" bytes={used} pill={drive ? `${usedPct}%` : undefined} tone={usedPct > 90 ? 'bad' : 'mute'} />
                  <Tile delay={80} label="Reclaimable" bytes={reclaimable} pill={scanning ? 'scanning' : `${readySafe + readyReview} items`} tone="warn" />
                  <Tile delay={120} label="Freed this session" bytes={freedTotal} pill={freedTotal > 0 ? 'done' : undefined} tone="good" />
                </div>

                <div className="grid grid-cols-[minmax(0,1fr)_320px] gap-5">
                  <section className="panel rise p-6" style={{ animationDelay: '120ms' }}>
                    <div className="mb-5 flex items-center justify-between">
                      <h2 className="text-[22px] font-light tracking-tight">Where the space is</h2>
                      <span className="pill pill-good">Top {bars.length}</span>
                    </div>
                    {cats.length > 0 && <BarChart data={bars} />}
                  </section>
                  <section className="panel rise p-6" style={{ animationDelay: '160ms' }}>
                    <h2 className="mb-5 text-[22px] font-light tracking-tight">Drive C:</h2>
                    {drive && <Donut slices={slices} center={`${usedPct}%`} sub={`${fmt(used)} used`} />}
                  </section>
                </div>
                {table()}
              </>
            )}

            {view === 'cleanup' && table('safe')}
            {view === 'review' && table('review')}
            {view === 'settings' && <Settings onToast={setToast} />}
            {/* stays mounted so a scan and its results survive switching views */}
            <div hidden={view !== 'deepscan'}><DeepScan /></div>

            {view === 'activity' && (
              <section className="panel p-6">
                <h2 className="mb-3 text-[22px] font-light tracking-tight">Recent cleanups</h2>
                {log.length === 0 && <p className="py-10 text-center text-[13px] text-mute">Nothing cleaned yet this session.</p>}
                {log.map((l, i) => (
                  <div key={i} className="row rise !grid-cols-[28px_minmax(0,1fr)_100px_90px]">
                    <CheckCircle2 size={18} className="text-lime" />
                    <span className="truncate text-[14px]">{l.text}</span>
                    <span className="text-right text-[14px] tabular-nums">{fmt(l.bytes)}</span>
                    <span className="text-right text-[12px] text-mute">{new Date(l.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                  </div>
                ))}
              </section>
            )}
          </div>
        </div>
      </main>

      {reviewCat && (
        <ReviewModal
          title={reviewCat.name}
          items={scans[reviewCat.id]?.items ?? []}
          cleaning={cleaningId === reviewCat.id}
          onClose={() => setReviewCat(null)}
          onClean={async (paths) => { await clean(reviewCat, paths); setReviewCat(null); }}
        />
      )}

      {toast && (
        <div className="toast fixed bottom-6 right-6 z-[60] flex items-center gap-2.5 rounded-2xl border border-line bg-[#1d1d22] px-4 py-3 text-[13px] shadow-2xl">
          {cleaningId ? <Loader2 size={16} className="spin text-lime" /> : <CheckCircle2 size={16} className="text-lime" />}
          {toast}
        </div>
      )}
    </div>
  );
}
