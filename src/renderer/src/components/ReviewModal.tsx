import { useMemo, useState } from 'react';
import { Check, FolderOpen, Loader2, X } from 'lucide-react';
import type { FileItem } from '../api.d';
import { fmt } from '../lib';

interface Props {
  title: string;
  items: FileItem[];
  onClose: () => void;
  onClean: (paths: string[]) => void;
  cleaning: boolean;
}

export default function ReviewModal({ title, items, onClose, onClean, cleaning }: Props) {
  const [checked, setChecked] = useState<Set<string>>(() => new Set());
  const toggle = (p: string) => {
    const next = new Set(checked);
    next.has(p) ? next.delete(p) : next.add(p);
    setChecked(next);
  };
  const total = useMemo(() => items.reduce((s, i) => s + i.size, 0), [items]);
  const selSize = items.filter((i) => checked.has(i.path)).reduce((s, i) => s + i.size, 0);
  const allOn = checked.size === items.length && items.length > 0;

  return (
    <div className="fade fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-8 backdrop-blur-[3px]" onClick={onClose}>
      <div role="dialog" aria-label={title} className="panel pop flex max-h-[calc(100vh-64px)] w-full max-w-[760px] flex-col p-6" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-start justify-between">
          <div>
            <h2 className="text-[22px] font-light tracking-tight">{title}</h2>
            <p className="mt-1 text-[13px] text-mute">{items.length} items, {fmt(total)}. Nothing is selected by default.</p>
          </div>
          <button className="btn btn-ghost !h-9 !w-9 !p-0" onClick={onClose} aria-label="Close"><X size={16} /></button>
        </div>

        <div className="mb-2 flex items-center justify-between px-2">
          <button className="chip !h-7" onClick={() => setChecked(allOn ? new Set() : new Set(items.map((i) => i.path)))}>
            {allOn ? 'Select none' : 'Select all'}
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto rounded-2xl border border-line">
          {items.map((i) => {
            const on = checked.has(i.path);
            return (
              <div
                key={i.path}
                role="checkbox"
                aria-checked={on}
                tabIndex={0}
                onClick={() => toggle(i.path)}
                onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); toggle(i.path); } }}
                className="flex w-full cursor-pointer items-center gap-3 border-b border-line px-4 py-3 text-left transition-colors last:border-0 hover:bg-white/[0.03] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-violet"
              >
                <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-md border transition-colors duration-150 ${on ? 'border-lime bg-lime text-[#121408]' : 'border-white/20'}`}>
                  {on && <Check size={13} strokeWidth={3} />}
                </span>
                <span className="w-20 shrink-0 text-right text-[13px] tabular-nums text-ink">{fmt(i.size)}</span>
                <span className="min-w-0 flex-1 truncate text-[13px] text-mute" title={i.path}>{i.path}</span>
                <span className="shrink-0 text-[11px] text-mute">{new Date(i.mtime).toLocaleDateString()}</span>
                <button
                  className="btn btn-ghost btn-sm !w-[30px] shrink-0 !px-0"
                  title="Reveal in Explorer"
                  aria-label="Reveal in Explorer"
                  onClick={(e) => { e.stopPropagation(); window.cleaner.revealPath(i.path); }}
                  onKeyDown={(e) => e.stopPropagation()}
                >
                  <FolderOpen size={14} />
                </button>
              </div>
            );
          })}
        </div>

        <div className="mt-5 flex items-center justify-between">
          <span className="text-[13px] text-mute tabular-nums">{checked.size} selected, {fmt(selSize)}</span>
          <div className="flex gap-2">
            <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
            <button className="btn btn-danger" disabled={checked.size === 0 || cleaning} onClick={() => onClean([...checked])}>
              {cleaning ? <><Loader2 size={14} className="spin" /> Deleting</> : 'Delete selected'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
