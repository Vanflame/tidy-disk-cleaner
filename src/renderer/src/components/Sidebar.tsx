import { useEffect, useState } from 'react';
import { Activity, LayoutGrid, ScanSearch, Settings2, ShieldAlert, Sparkles } from 'lucide-react';
import logo from '../assets/logo.png';
import type { LucideIcon } from 'lucide-react';

export type View = 'overview' | 'cleanup' | 'review' | 'activity' | 'settings' | 'deepscan';

const NAV: { id: View; label: string; icon: LucideIcon }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutGrid },
  { id: 'cleanup', label: 'Safe cleanup', icon: Sparkles },
  { id: 'review', label: 'Needs review', icon: ShieldAlert },
  { id: 'deepscan', label: 'Deep scan', icon: ScanSearch },
  { id: 'activity', label: 'Activity', icon: Activity },
  { id: 'settings', label: 'Automation', icon: Settings2 },
];

interface Props {
  view: View;
  onView: (v: View) => void;
  safeBytes: string;
  canClean: boolean;
  busy: boolean;
  onCleanAll: () => void;
  counts: Partial<Record<View, number>>;
}

export default function Sidebar({ view, onView, safeBytes, canClean, busy, onCleanAll, counts }: Props) {
  const [version, setVersion] = useState('');
  useEffect(() => { window.cleaner.getVersion().then(setVersion); }, []);
  return (
    <aside className="drag flex w-[244px] shrink-0 flex-col border-r border-line px-4 pb-4 pt-5">
      <div className="no-drag mb-8 flex items-center gap-2.5 px-1">
        <img src={logo} alt="" className="h-8 w-8 rounded-[10px]" draggable={false} />
        <span className="text-[17px] font-medium tracking-tight">Tidy</span>
      </div>

      <nav className="no-drag flex flex-col gap-1">
        {NAV.map(({ id, label, icon: Icon }) => (
          <button key={id} className="nav-item" data-active={view === id} onClick={() => onView(id)}>
            <Icon size={18} strokeWidth={1.8} />
            <span className="flex-1 text-left">{label}</span>
            {!!counts[id] && <span className="pill pill-mute">{counts[id]}</span>}
            {id === 'deepscan' && <span className="pill pill-good">Pro</span>}
          </button>
        ))}
      </nav>

      <div className="no-drag mt-auto rounded-2xl border border-line bg-white/[0.025] p-4 text-center">
        <p className="text-[11px] uppercase tracking-[0.14em] text-mute">Ready to reclaim</p>
        <p className="mt-2 text-[26px] font-light leading-none tracking-tight tabular-nums">{safeBytes}</p>
        <p className="mt-2 text-[12px] leading-snug text-mute">Caches, temp files and crash dumps. Nothing personal is touched.</p>
        <button className="btn btn-primary mt-4 w-full" disabled={!canClean || busy} onClick={onCleanAll}>
          {busy ? 'Cleaning...' : 'Clean all safe'}
        </button>
      </div>
      <p className="mt-3 text-center text-[11px] text-mute/70">v{version}</p>
    </aside>
  );
}
