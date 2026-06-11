import { Loader2, ScanSearch } from 'lucide-react';

interface Props {
  scanning: boolean;
  done: number;
  total: number;
  waiting: string[];
  lastScan: number | null;
  disabled: boolean;
  onScan: () => void;
}

export default function ScanBar({ scanning, done, total, waiting, lastScan, disabled, onScan }: Props) {
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  const title = scanning ? `Scanning ${done} of ${total}` : lastScan ? 'Scan complete' : 'Ready to scan';
  const sub = scanning
    ? waiting.length > 0
      ? `Waiting on ${waiting.slice(0, 2).join(', ')}${waiting.length > 2 ? ` and ${waiting.length - 2} more` : ''}`
      : 'Finishing up'
    : lastScan
      ? `Last scan at ${new Date(lastScan).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}. Run it again to refresh sizes.`
      : 'Looks through caches, temp files and large folders. Nothing is deleted.';

  return (
    <section className="panel rise flex items-center gap-6 p-5">
      <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl border border-line bg-white/[0.04] text-lime">
        {scanning ? <Loader2 size={24} className="spin" /> : <ScanSearch size={24} strokeWidth={1.6} />}
      </span>

      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="text-[18px] font-light tracking-tight">{title}</h2>
          {scanning && <span className="text-[22px] font-light tabular-nums">{pct}<span className="text-[13px] text-mute">%</span></span>}
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/[0.07]" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={scanning ? pct : lastScan ? 100 : 0}>
          <div
            className="h-full rounded-full bg-lime shadow-[0_0_16px_rgba(184,232,48,0.45)] transition-[width] duration-500 ease-out-strong"
            style={{ width: `${scanning ? Math.max(pct, 3) : lastScan ? 100 : 0}%` }}
          />
        </div>
        <p className="mt-2 truncate text-[12px] text-mute">{sub}</p>
      </div>

      <button className="btn btn-primary btn-lg shrink-0" onClick={onScan} disabled={disabled}>
        {scanning ? <>Scanning</> : lastScan ? 'Scan again' : 'Scan now'}
      </button>
    </section>
  );
}
