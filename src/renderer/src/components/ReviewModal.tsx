import { useState } from 'react';
import type { FileItem } from '../api.d';

function fmt(bytes: number) {
  if (bytes >= 1e9) return (bytes / 1e9).toFixed(2) + ' GB';
  if (bytes >= 1e6) return (bytes / 1e6).toFixed(0) + ' MB';
  return (bytes / 1e3).toFixed(0) + ' KB';
}

interface Props {
  title: string;
  items: FileItem[];
  onClose: () => void;
  onClean: (paths: string[]) => void;
  cleaning: boolean;
}

export default function ReviewModal({ title, items, onClose, onClean, cleaning }: Props) {
  const [checked, setChecked] = useState<Set<string>>(() => new Set(items.map((i) => i.path)));
  const toggle = (p: string) => {
    const next = new Set(checked);
    if (next.has(p)) next.delete(p); else next.add(p);
    setChecked(next);
  };
  const selSize = items.filter((i) => checked.has(i.path)).reduce((s, i) => s + i.size, 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-8" onClick={onClose}>
      <div
        className="flex max-h-full w-full max-w-3xl flex-col rounded-2xl border border-white/10 bg-[#12161e] p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button onClick={onClose} className="rounded-lg px-3 py-1 text-sm text-slate-400 hover:bg-white/10">
            Close
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto rounded-xl border border-white/5">
          {items.length === 0 && <p className="p-4 text-sm text-slate-500">Nothing found.</p>}
          {items.map((i) => (
            <label
              key={i.path}
              className="flex cursor-pointer items-center gap-3 border-b border-white/5 px-3 py-2 text-sm hover:bg-white/5"
            >
              <input
                type="checkbox"
                checked={checked.has(i.path)}
                onChange={() => toggle(i.path)}
                className="h-4 w-4 accent-emerald-500"
              />
              <span className="w-20 shrink-0 text-right font-mono text-slate-300">{fmt(i.size)}</span>
              <span className="min-w-0 flex-1 truncate text-slate-400" title={i.path}>{i.path}</span>
              <span className="shrink-0 text-xs text-slate-600">
                {new Date(i.mtime).toLocaleDateString()}
              </span>
            </label>
          ))}
        </div>
        <div className="mt-4 flex items-center justify-between">
          <span className="text-sm text-slate-400">
            {checked.size} selected &middot; {fmt(selSize)}
          </span>
          <button
            disabled={checked.size === 0 || cleaning}
            onClick={() => onClean([...checked])}
            className="rounded-xl bg-emerald-600 px-5 py-2 text-sm font-medium hover:bg-emerald-500 disabled:opacity-40"
          >
            {cleaning ? 'Cleaning...' : 'Delete selected'}
          </button>
        </div>
      </div>
    </div>
  );
}
