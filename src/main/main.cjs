const { app, BrowserWindow, ipcMain, shell } = require('electron');
const { execFile } = require('child_process');
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const os = require('os');

const HOME = os.homedir();
const LOCALAPPDATA = process.env.LOCALAPPDATA || path.join(HOME, 'AppData', 'Local');

const yieldLoop = () => new Promise((r) => setImmediate(r));

// ---------------------------------------------------------------------------
// Category registry
// mode: 'folder'  -> wipe directory contents
//       'pattern' -> delete matching files under paths
//       'large'   -> delete files above minSize (review first)
//       'stale'   -> delete items whose mtime is older than staleDays (review)
//       'action'  -> runs a command instead of deleting files
// ---------------------------------------------------------------------------
const CATEGORIES = [
  { id: 'temp-user',    name: 'User Temp files',               paths: [path.join(LOCALAPPDATA, 'Temp')], mode: 'folder',  review: false },
  { id: 'temp-win',     name: 'Windows Temp files',            paths: ['C:\\Windows\\Temp'],             mode: 'folder',  review: false },
  { id: 'winupdate',    name: 'Windows Update cache',          paths: ['C:\\Windows\\SoftwareDistribution\\Download'], mode: 'folder', review: false },
  { id: 'recycle',      name: 'Recycle Bin',                   paths: ['C:\\$Recycle.Bin'],              mode: 'folder',  review: false },
  { id: 'edge-activity',name: 'Edge activity DBs (bloat fix)', paths: [path.join(LOCALAPPDATA, 'Microsoft', 'Edge', 'User Data')], mode: 'pattern', pattern: /^ExtensionActivityEdge/, review: false },
  { id: 'edge-dumps',   name: 'Edge crash dumps',              paths: [path.join(LOCALAPPDATA, 'Microsoft', 'Edge', 'User Data', 'Crashpad', 'reports')], mode: 'folder', review: false },
  { id: 'chrome-dumps', name: 'Chrome crash dumps',            paths: [path.join(LOCALAPPDATA, 'Google', 'Chrome', 'User Data', 'Crashpad', 'reports')], mode: 'folder', review: false },
  { id: 'npm-cache',    name: 'npm cache',                     paths: [path.join(LOCALAPPDATA, 'npm-cache')], mode: 'folder', review: false },
  { id: 'pnpm-store',   name: 'pnpm store',                    paths: [path.join(LOCALAPPDATA, 'pnpm', 'store'), path.join(LOCALAPPDATA, 'pnpm-store')], mode: 'folder', review: false },
  { id: 'uv-cache',     name: 'uv cache',                      paths: [path.join(LOCALAPPDATA, 'uv', 'cache')], mode: 'folder', review: false },
  { id: 'gradle-cache', name: 'Gradle cache',                  paths: [path.join(HOME, '.gradle', 'caches')], mode: 'folder', review: false },
  { id: 'dot-cache',    name: 'Generic .cache folder',         paths: [path.join(HOME, '.cache')], mode: 'folder', review: false },
  { id: 'win-bt',       name: 'Windows upgrade leftovers',     paths: ['C:\\$WINDOWS.~BT', 'C:\\$WINDOWS.~WS'], mode: 'folder', review: false },
  { id: 'downloads',    name: 'Large Downloads (>300 MB)',     paths: [path.join(HOME, 'Downloads')], mode: 'large', minSize: 300 * 1024 * 1024, review: true },
  { id: 'nst-profiles', name: 'NST agent stale profiles',      paths: [path.join(HOME, '.nst-agent', 'profiles')], mode: 'stale', staleDays: 90, review: true },
  { id: 'android-avd',  name: 'Android emulator devices',      paths: [path.join(HOME, '.android', 'avd')], mode: 'stale', staleDays: 0, review: true },
  { id: 'worktrees',    name: 'dialysis-worktrees',            paths: ['C:\\dialysis-worktrees'], mode: 'stale', staleDays: 0, review: true },
  { id: 'hibernate',    name: 'Hibernation file (hiberfil.sys)', mode: 'action', action: ['powercfg', ['/h', 'off']], estimatePath: 'C:\\hiberfil.sys', review: false },
];

// ---------------------------------------------------------------------------
// Async filesystem helpers — yield periodically so the window stays responsive
// ---------------------------------------------------------------------------
async function walk(dir, visit, budget) {
  const stack = [dir];
  while (stack.length) {
    const current = stack.pop();
    let entries;
    try {
      entries = await fsp.readdir(current, { withFileTypes: true });
    } catch {
      continue;
    }
    const files = [];
    for (const e of entries) {
      if (e.isSymbolicLink()) continue; // never follow junctions/symlinks
      const full = path.join(current, e.name);
      if (e.isDirectory()) stack.push(full);
      else if (e.isFile()) files.push(full);
    }
    for (let i = 0; i < files.length; i += 64) {
      const stats = await Promise.all(
        files.slice(i, i + 64).map((f) => fsp.lstat(f).then((st) => ({ f, st }), () => null))
      );
      for (const s of stats) {
        if (s) await visit({ path: s.f, size: s.st.size, mtime: s.st.mtimeMs });
      }
      if (++budget.count % 8 === 0) await yieldLoop();
    }
  }
}

async function folderSize(dir, budget) {
  let total = 0;
  await walk(dir, (f) => { total += f.size; }, budget);
  return total;
}

async function listFiles(cat) {
  const items = [];
  const budget = { count: 0 };
  for (const p of cat.paths || []) {
    if (!fs.existsSync(p)) continue;
    if (cat.mode === 'pattern') {
      await walk(p, async (f) => {
        if (cat.pattern.test(path.basename(f.path))) items.push(f);
      }, budget);
    } else if (cat.mode === 'large') {
      await walk(p, async (f) => {
        if (f.size >= cat.minSize) items.push(f);
      }, budget);
    } else if (cat.mode === 'stale') {
      const cutoff = Date.now() - cat.staleDays * 86400000;
      let entries;
      try { entries = await fsp.readdir(p, { withFileTypes: true }); } catch { continue; }
      for (const e of entries) {
        const full = path.join(p, e.name);
        try {
          const st = await fsp.lstat(full);
          if (st.isSymbolicLink()) continue;
          if (st.mtimeMs > cutoff && cat.staleDays > 0) continue;
          const size = st.isDirectory() ? await folderSize(full, budget) : st.size;
          items.push({ path: full, size, mtime: st.mtimeMs });
        } catch { /* skip */ }
      }
    }
  }
  return items;
}

async function scanCategory(cat) {
  if (cat.mode === 'action') {
    const size = cat.estimatePath && fs.existsSync(cat.estimatePath)
      ? fs.statSync(cat.estimatePath).size : 0;
    return { bytes: size, items: [] };
  }
  if (cat.review) {
    const items = (await listFiles(cat)).sort((a, b) => b.size - a.size);
    return { bytes: items.reduce((s, f) => s + f.size, 0), items };
  }
  let bytes = 0;
  const budget = { count: 0 };
  for (const p of cat.paths || []) {
    if (fs.existsSync(p)) bytes += await folderSize(p, budget);
  }
  return { bytes, items: [] };
}

async function rmrf(target) {
  try {
    await fsp.rm(target, { recursive: true, force: true, maxRetries: 2, retryDelay: 100 });
  } catch { /* locked file: skip */ }
}

async function cleanCategory(cat, onlyPaths) {
  const wanted = onlyPaths ? new Set(onlyPaths) : null;
  let freed = 0;
  const budget = { count: 0 };

  if (cat.mode === 'action') {
    return new Promise((resolve) => {
      execFile(cat.action[0], cat.action[1], (err) => resolve({ freed, error: err ? String(err) : null }));
    });
  }

  const deleteEntry = async (full, size) => {
    if (wanted && !wanted.has(full)) return;
    await rmrf(full);
    freed += size;
  };

  if (cat.review) {
    for (const f of await listFiles(cat)) {
      if (++budget.count % 20 === 0) await yieldLoop();
      await deleteEntry(f.path, f.size);
    }
    return { freed, error: null };
  }

  for (const p of cat.paths || []) {
    if (!fs.existsSync(p)) continue;
    let entries;
    try { entries = await fsp.readdir(p, { withFileTypes: true }); } catch { continue; }
    for (const e of entries) {
      if (++budget.count % 20 === 0) await yieldLoop();
      const full = path.join(p, e.name);
      try {
        const st = await fsp.lstat(full);
        if (st.isSymbolicLink()) continue;
        if (cat.mode === 'pattern' && !cat.pattern.test(e.name)) continue;
        const size = st.isDirectory() ? await folderSize(full, budget) : st.size;
        await rmrf(full);
        freed += size;
      } catch { /* skip */ }
    }
  }
  return { freed, error: null };
}

// ---------------------------------------------------------------------------
// Drive info
// ---------------------------------------------------------------------------
function driveInfo() {
  try {
    const st = fs.statfsSync('C:\\');
    return {
      total: st.bsize * st.blocks,
      free: st.bsize * st.bavail,
    };
  } catch {
    return { total: 0, free: 0 };
  }
}

// ---------------------------------------------------------------------------
// Electron bootstrap
// ---------------------------------------------------------------------------
let win;

function createWindow() {
  win = new BrowserWindow({
    width: 1180,
    height: 780,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#111113',
    autoHideMenuBar: true,
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#111113', symbolColor: '#9a9aa5', height: 48 },
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173';
  if (app.isPackaged) {
    win.loadFile(path.join(__dirname, '../../dist/renderer/index.html'));
  } else {
    win.loadURL(devUrl);
  }
}

app.whenReady().then(() => {
  ipcMain.handle('drive-info', () => driveInfo());
  ipcMain.handle('list-categories', () =>
    CATEGORIES.map(({ id, name, review, mode }) => ({ id, name, review, mode }))
  );
  ipcMain.handle('scan-category', async (_e, id) => {
    const cat = CATEGORIES.find((c) => c.id === id);
    return cat ? scanCategory(cat) : { bytes: 0, items: [] };
  });
  ipcMain.handle('scan-all', async () => {
    const out = {};
    await Promise.all(CATEGORIES.map(async (cat) => {
      out[cat.id] = await scanCategory(cat);
      win?.webContents.send('scan-progress', { id: cat.id, result: out[cat.id] });
    }));
    return out;
  });
  ipcMain.handle('clean-category', (_e, id, onlyPaths) => {
    const cat = CATEGORIES.find((c) => c.id === id);
    return cat ? cleanCategory(cat, onlyPaths) : { freed: 0, error: 'unknown category' };
  });
  ipcMain.handle('open-path', (_e, p) => shell.openPath(p));

  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
