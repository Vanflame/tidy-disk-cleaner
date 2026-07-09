const CATS = [
  ['temp-user', 'User Temp files', false, 38e6], ['temp-win', 'Windows Temp files', false, 2e6],
  ['winupdate', 'Windows Update cache', false, 9.94e9], ['recycle', 'Recycle Bin', false, 41e6],
  ['edge-activity', 'Edge activity DBs (bloat fix)', false, 0], ['edge-dumps', 'Edge crash dumps', false, 37e6],
  ['chrome-dumps', 'Chrome crash dumps', false, 25e6], ['npm-cache', 'npm cache', false, 1.2e9],
  ['pnpm-store', 'pnpm store', false, 1.28e9], ['uv-cache', 'uv cache', false, 310e6],
  ['gradle-cache', 'Gradle cache', false, 0], ['dot-cache', 'Generic .cache folder', false, 820e6],
  ['win-bt', 'Windows upgrade leftovers', false, 2.09e9], ['downloads', 'Large Downloads (>300 MB)', true, 2.4e9],
  ['nst-profiles', 'NST agent stale profiles', true, 31e9], ['android-avd', 'Android emulator devices', true, 26e9],
  ['worktrees', 'dialysis-worktrees', true, 15e9], ['hibernate', 'Hibernation file (hiberfil.sys)', false, 6.1e9],
] as const;

const items = (id: string, total: number) =>
  Array.from({ length: 5 }, (_, i) => ({ path: `C:\\Users\\you\\${id}\\item-${i + 1}`, size: total / 5, mtime: Date.now() - i * 9e8 }));

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const result = ([id, , review, bytes]: (typeof CATS)[number]) => ({ bytes, items: review ? items(id, bytes) : [] });
const listeners = new Set<(d: { id: string; result: ReturnType<typeof result> }) => void>();

export function installMock() {
  (window as any).cleaner = {
    driveInfo: async () => ({ total: 999.28e9, free: 104.5e9 }),
    listCategories: async () => CATS.map(([id, name, review]) => ({ id, name, review, mode: 'folder' })),
    scanCategory: async (id: string) => result(CATS.find((c) => c[0] === id)!),
    scanAll: async () => {
      const out: Record<string, ReturnType<typeof result>> = {};
      for (const c of CATS) { await wait(140); out[c[0]] = result(c); listeners.forEach((l) => l({ id: c[0], result: out[c[0]] })); }
      return out;
    },
    cleanCategory: async () => { await wait(600); return { freed: 1e9, error: null }; },
    revealPath: async () => true,
    revealCategory: async () => true,
    onScanProgress: (cb: any) => { listeners.add(cb); return () => listeners.delete(cb); },
  };
}
