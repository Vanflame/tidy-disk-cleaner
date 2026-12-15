import { useState } from 'react';
import { fmt } from '../lib';

export interface Bar { id: string; label: string; bytes: number }

export function BarChart({ data }: { data: Bar[] }) {
  const [hover, setHover] = useState<string | null>(null);
  const max = Math.max(...data.map((d) => d.bytes), 1);
  const top = data.reduce((a, b) => (b.bytes > a.bytes ? b : a), data[0] ?? { id: '' });
  const active = hover ?? top?.id;
  const ticks = [1, 0.75, 0.5, 0.25, 0].map((t) => fmt(max * t));

  return (
    <div className="flex h-[236px] gap-3">
      <div className="flex w-14 flex-col justify-between pb-7 text-right text-[11px] text-mute tabular-nums">
        {ticks.map((t, i) => <span key={i}>{t}</span>)}
      </div>
      <div className="relative flex min-w-0 flex-1 items-end justify-between gap-2">
        <div className="pointer-events-none absolute inset-x-0 top-0 bottom-7 flex flex-col justify-between">
          {ticks.map((_, i) => <div key={i} className="border-t border-dashed border-white/[0.05]" />)}
        </div>
        {data.map((d, idx) => {
          const pct = d.bytes > 0 ? Math.max(4, (d.bytes / max) * 100) : 0;
          const on = active === d.id && d.bytes > 0;
          return (
            <div
              key={d.id}
              className="relative flex h-full min-w-0 flex-1 flex-col items-center justify-end"
              onMouseEnter={() => setHover(d.id)}
              onMouseLeave={() => setHover(null)}
            >
              <div className="relative flex w-full flex-1 items-end justify-center pb-0">
                <div
                  className="w-[18px] rounded-full transition-[height,background,box-shadow] duration-500 ease-out-strong"
                  style={{
                    height: `${pct}%`,
                    minHeight: 6,
                    background: d.bytes === 0
                      ? 'rgba(255,255,255,0.08)'
                      : on
                        ? 'linear-gradient(180deg, #d9a8ff 0%, #8c4fd0 100%)'
                        : 'linear-gradient(180deg, rgba(198,140,248,0.45) 0%, rgba(198,140,248,0.08) 100%)',
                    boxShadow: on ? '0 0 28px -4px rgba(198,140,248,0.6)' : 'none',
                  }}
                />
                {on && (
                  <div className={`pop absolute z-10 whitespace-nowrap rounded-xl border border-line bg-[#1d1d22] px-3 py-2 shadow-xl ${idx > data.length / 2 ? 'right-[calc(50%+20px)]' : 'left-[calc(50%+20px)]'}`}
                    style={{ bottom: `clamp(0px, calc(${pct}% - 44px), calc(100% - 52px))`, transformOrigin: idx > data.length / 2 ? 'right center' : 'left center' }}>
                    <p className="text-[11px] text-mute">{d.label}</p>
                    <p className="mt-0.5 text-[13px] font-medium text-ink tabular-nums">{fmt(d.bytes)}</p>
                  </div>
                )}
              </div>
              <span className={`mt-2 h-5 text-[11px] transition-colors ${on ? 'text-ink' : 'text-mute'}`}>{d.label}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export interface Slice { label: string; value: number; color: string }

export function Donut({ slices, center, sub }: { slices: Slice[]; center: string; sub: string }) {
  const R = 74, STROKE = 20, C = 2 * Math.PI * R;
  const total = slices.reduce((s, x) => s + x.value, 0) || 1;
  const gap = 4;
  let offset = 0;

  return (
    <div className="flex flex-col items-center">
      <div className="relative h-[200px] w-[200px]">
        <svg viewBox="0 0 200 200" className="h-full w-full -rotate-90">
          <circle cx="100" cy="100" r={R} fill="none" stroke="rgba(255,255,255,0.04)" strokeWidth={STROKE} />
          {slices.map((s) => {
            const len = Math.max(0, (s.value / total) * C - gap);
            const el = (
              <circle
                key={s.label}
                cx="100" cy="100" r={R} fill="none"
                stroke={s.color} strokeWidth={STROKE} strokeLinecap="round"
                strokeDasharray={`${len} ${C - len}`}
                strokeDashoffset={-offset}
                className="transition-[stroke-dasharray,stroke-dashoffset] duration-700 ease-out-strong"
              />
            );
            offset += (s.value / total) * C;
            return el;
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-[30px] font-light leading-none tracking-tight tabular-nums">{center}</span>
          <span className="mt-1.5 text-[11px] text-mute">{sub}</span>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap justify-center gap-x-4 gap-y-1.5">
        {slices.map((s) => (
          <span key={s.label} className="flex items-center gap-1.5 text-[11px] text-mute">
            <i className="inline-block h-2 w-2 rounded-[3px]" style={{ background: s.color }} />
            {s.label}
          </span>
        ))}
      </div>
    </div>
  );
}
