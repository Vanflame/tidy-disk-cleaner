import { useEffect, useRef, useState } from 'react';
import { Bell, Check, ChevronDown, Clock, Loader2, Zap } from 'lucide-react';
import type { CleanerSettings } from '../api.d';
import { fmt } from '../lib';

function Toggle({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      role="switch" aria-checked={on} onClick={() => onChange(!on)}
      className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${on ? 'bg-lime' : 'bg-white/10'}`}
    >
      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${on ? 'left-[22px]' : 'left-0.5'}`} />
    </button>
  );
}

function Row({ icon: Icon, title, desc, children }: { icon: typeof Zap; title: string; desc: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-4 border-b border-line py-4 last:border-0">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[11px] border border-line bg-white/[0.03] text-soft">
        <Icon size={16} strokeWidth={1.8} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[14px]">{title}</p>
        <p className="mt-0.5 text-[12px] text-mute">{desc}</p>
      </div>
      {children}
    </div>
  );
}

const EDGE_OPTS = [
  ['right', 'Right edge'], ['left', 'Left edge'],
  ['top', 'Top edge'], ['bottom', 'Bottom edge'],
  ['floating', 'Float anywhere'],
] as const;

function EdgeSelect({ value, onChange }: { value: CleanerSettings['floatEdge']; onChange: (v: CleanerSettings['floatEdge']) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);
  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-2 rounded-full border border-line bg-white/[0.04] px-3.5 py-1.5 text-[13px] text-ink transition-colors hover:bg-white/[0.07]"
      >
        {EDGE_OPTS.find((o) => o[0] === value)?.[1] ?? 'Right edge'}
        <ChevronDown size={14} className={`text-mute transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="absolute right-0 top-[calc(100%+6px)] z-50 w-44 overflow-hidden rounded-2xl border border-line bg-[#1d1d22] p-1 shadow-2xl">
          {EDGE_OPTS.map(([v, l]) => (
            <button
              key={v}
              onClick={() => { onChange(v); setOpen(false); }}
              className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-[13px] transition-colors ${
                v === value ? 'bg-lime/10 text-lime' : 'text-soft hover:bg-white/[0.05] hover:text-ink'
              }`}
            >
              {l}
              {v === value && <Check size={13} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function Settings({ onToast }: { onToast: (t: string) => void }) {
  const [s, setS] = useState<CleanerSettings | null>(null);
  const [cleaning, setCleaning] = useState(false);

  useEffect(() => { window.cleaner.getSettings().then(setS); }, []);

  const patch = async (p: Partial<CleanerSettings>) => setS(await window.cleaner.setSettings(p));

  const cleanNow = async () => {
    setCleaning(true);
    try {
      const { freed } = await window.cleaner.quickClean();
      onToast(`Quick clean: freed ${fmt(freed)}`);
    } finally { setCleaning(false); }
  };

  if (!s) return null;

  return (
    <section className="panel rise p-6">
      <h2 className="mb-2 text-[22px] font-light tracking-tight">Automation</h2>
      <Row icon={Clock} title="Daily cleanup" desc="Runs a safe cleanup once a day at the time you pick. Only non-review categories are touched.">
        <input
          type="time" value={s.scheduleTime} disabled={!s.scheduleEnabled}
          onChange={(e) => patch({ scheduleTime: e.target.value })}
          className="mr-3 rounded-full border border-line bg-white/[0.04] px-3 py-1.5 text-[13px] tabular-nums text-ink outline-none disabled:opacity-40"
        />
        <Toggle on={s.scheduleEnabled} onChange={(v) => patch({ scheduleEnabled: v })} />
      </Row>
      <Row icon={Bell} title="Notifications" desc="Windows toast when a scheduled or quick clean finishes.">
        <Toggle on={s.notifications} onChange={(v) => patch({ notifications: v })} />
      </Row>
      <Row icon={Zap} title="Floating clean button" desc="A small always-on-top button. Docked to an edge it hides as a slim tab and slides out when your cursor nears it. Right-click it to hide or quit.">
        <Toggle on={s.floatingButton} onChange={(v) => patch({ floatingButton: v })} />
      </Row>
      {s.floatingButton && (
        <div className="flex items-center justify-end gap-3 border-b border-line py-3 last:border-0">
          <span className="text-[12px] text-mute">Button position</span>
          <EdgeSelect value={s.floatEdge} onChange={(v) => patch({ floatEdge: v })} />
        </div>
      )}

      <div className="mt-5 flex items-center justify-between rounded-2xl border border-line bg-white/[0.025] p-4">
        <div>
          <p className="text-[14px]">Clean everything safe right now</p>
          <p className="mt-0.5 text-[12px] text-mute">Same categories as the floating button. Review items stay untouched.</p>
        </div>
        <button className="btn btn-primary" disabled={cleaning} onClick={cleanNow}>
          {cleaning ? <Loader2 size={15} className="spin" /> : <Zap size={15} />}
          {cleaning ? 'Cleaning...' : 'Clean now'}
        </button>
      </div>
    </section>
  );
}
