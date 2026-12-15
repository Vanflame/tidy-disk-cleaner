const { app, BrowserWindow, ipcMain, shell, Notification, screen } = require('electron');
const { execFile } = require('child_process');
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const os = require('os');

const HOME = os.homedir();
const LOCALAPPDATA = process.env.LOCALAPPDATA || path.join(HOME, 'AppData', 'Local');

// ---------------------------------------------------------------------------
// Category registry
// mode: 'folder'  -> wipe directory contents
//       'pattern' -> files matching `glob` anywhere under paths
//       'large'   -> files of at least minSize anywhere under paths
//       'items'   -> each top-level entry of paths is one reviewable item
//       'action'  -> runs a command instead of deleting files
// ---------------------------------------------------------------------------
const CATEGORIES = [
  { id: 'temp-user',    name: 'User Temp files',               paths: [path.join(LOCALAPPDATA, 'Temp')], mode: 'folder',  review: false },
  { id: 'temp-win',     name: 'Windows Temp files',            paths: ['C:\\Windows\\Temp'],             mode: 'folder',  review: false },
  { id: 'winupdate',    name: 'Windows Update cache',          paths: ['C:\\Windows\\SoftwareDistribution\\Download'], mode: 'folder', review: false },
  { id: 'recycle',      name: 'Recycle Bin',                   paths: ['C:\\$Recycle.Bin'],              mode: 'folder',  review: false },
  { id: 'edge-activity',name: 'Edge activity DBs (bloat fix)', paths: [path.join(LOCALAPPDATA, 'Microsoft', 'Edge', 'User Data')], mode: 'pattern', glob: 'ExtensionActivityEdge*', review: false },
  { id: 'edge-dumps',   name: 'Edge crash dumps',              paths: [path.join(LOCALAPPDATA, 'Microsoft', 'Edge', 'User Data', 'Crashpad', 'reports')], mode: 'folder', review: false },
  { id: 'chrome-dumps', name: 'Chrome crash dumps',            paths: [path.join(LOCALAPPDATA, 'Google', 'Chrome', 'User Data', 'Crashpad', 'reports')], mode: 'folder', review: false },
  { id: 'npm-cache',    name: 'npm cache',                     paths: [path.join(LOCALAPPDATA, 'npm-cache')], mode: 'folder', review: false },
  { id: 'pnpm-store',   name: 'pnpm store',                    paths: [path.join(LOCALAPPDATA, 'pnpm', 'store'), path.join(LOCALAPPDATA, 'pnpm-store')], mode: 'folder', review: false },
  { id: 'uv-cache',     name: 'uv cache',                      paths: [path.join(LOCALAPPDATA, 'uv', 'cache')], mode: 'folder', review: false },
  { id: 'gradle-cache', name: 'Gradle cache',                  paths: [path.join(HOME, '.gradle', 'caches')], mode: 'folder', review: false },
  { id: 'dot-cache',    name: 'Generic .cache folder',         paths: [path.join(HOME, '.cache')], mode: 'folder', review: false },
  { id: 'win-bt',       name: 'Windows upgrade leftovers',     paths: ['C:\\$WINDOWS.~BT', 'C:\\$WINDOWS.~WS'], mode: 'folder', review: false },
  { id: 'downloads',    name: 'Large Downloads (>300 MB)',     paths: [path.join(HOME, 'Downloads')], mode: 'large', minSize: 300 * 1024 * 1024, review: true },
  { id: 'nst-profiles', name: 'NST agent profiles',            paths: [path.join(HOME, '.nst-agent', 'profiles')], mode: 'items', review: true },
  { id: 'android-avd',  name: 'Android emulator devices',      paths: [path.join(HOME, '.android', 'avd')], mode: 'items', review: true },
  { id: 'worktrees',    name: 'dialysis-worktrees',            paths: ['C:\\dialysis-worktrees'], mode: 'items', review: true },
  { id: 'hibernate',    name: 'Hibernation file (hiberfil.sys)', mode: 'action', action: ['powercfg', ['/h', 'off']], estimatePath: 'C:\\hiberfil.sys', review: false },
];

// ---------------------------------------------------------------------------
// robocopy in list-only mode walks the tree natively and multithreaded: about
// 25x faster than a per-file Node walk (622k files in ~2.5s) and it skips
// junctions with /XJ. Exit codes 0-16 are all "normal", so errors are ignored.
// ---------------------------------------------------------------------------
const BASE = ['NUL', '/L', '/E', '/XJ', '/BYTES', '/R:0', '/W:0', '/MT:16'];

function robocopy(dir, files, extra) {
  return new Promise((resolve) => {
    execFile('robocopy', [dir, ...BASE.slice(0, 1), ...files, ...BASE.slice(1), ...extra],
      { maxBuffer: 512 * 1024 * 1024, windowsHide: true, encoding: 'utf8' },
      (_err, stdout) => resolve(stdout || ''));
  });
}

async function folderSize(dir) {
  const out = await robocopy(dir, [], ['/NFL', '/NDL', '/NJH']);
  const m = out.match(/Bytes :\s+(\d+)/);
  return m ? Number(m[1]) : 0;
}

async function findFiles(dir, files, extra) {
  const out = await robocopy(dir, files, ['/FP', '/NC', '/NDL', '/NJH', '/NJS', ...extra]);
  const found = [];
  for (const line of out.split(/\r?\n/)) {
    const m = line.match(/^\s*(\d+)\t(.+)$/);
    if (m) found.push({ path: m[2].trim(), size: Number(m[1]) });
  }
  await pool(found, 16, async (f) => {
    try { f.mtime = (await fsp.stat(f.path)).mtimeMs; } catch { f.mtime = 0; }
  });
  return found;
}

async function pool(list, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => {
    while (i < list.length) await fn(list[i++]);
  }));
}

async function listItems(cat) {
  const items = [];
  for (const p of cat.paths || []) {
    if (!fs.existsSync(p)) continue;
    if (cat.mode === 'pattern') {
      items.push(...await findFiles(p, [cat.glob], []));
    } else if (cat.mode === 'large') {
      items.push(...await findFiles(p, [], [`/MIN:${cat.minSize}`]));
    } else if (cat.mode === 'items') {
      let entries;
      try { entries = await fsp.readdir(p, { withFileTypes: true }); } catch { continue; }
      await pool(entries, 8, async (e) => {
        if (e.isSymbolicLink()) return;
        const full = path.join(p, e.name);
        try {
          const st = await fsp.lstat(full);
          items.push({ path: full, size: e.isDirectory() ? await folderSize(full) : st.size, mtime: st.mtimeMs });
        } catch { /* skip */ }
      });
    }
  }
  return items;
}

async function scanCategory(cat) {
  if (cat.mode === 'action') {
    const size = cat.estimatePath && fs.existsSync(cat.estimatePath) ? fs.statSync(cat.estimatePath).size : 0;
    return { bytes: size, items: [] };
  }
  if (cat.mode === 'folder') {
    let bytes = 0;
    for (const p of cat.paths) if (fs.existsSync(p)) bytes += await folderSize(p);
    return { bytes, items: [] };
  }
  const items = (await listItems(cat)).sort((a, b) => b.size - a.size);
  return { bytes: items.reduce((s, f) => s + f.size, 0), items: cat.review ? items : [] };
}

// Directories go through native `rd`, which is far faster than fs.rm on huge trees.
function removePath(target) {
  return new Promise((resolve) => {
    fs.lstat(target, (err, st) => {
      if (err) return resolve();
      if (st.isDirectory()) execFile('cmd', ['/c', 'rd', '/s', '/q', target], { windowsHide: true }, () => resolve());
      else fs.rm(target, { force: true }, () => resolve());
    });
  });
}

async function cleanCategory(cat, onlyPaths) {
  let freed = 0;

  if (cat.mode === 'action') {
    return new Promise((resolve) => {
      execFile(cat.action[0], cat.action[1], (err) => resolve({ freed, error: err ? String(err) : null }));
    });
  }

  if (cat.mode === 'folder') {
    for (const p of cat.paths) {
      if (!fs.existsSync(p)) continue;
      let entries;
      try { entries = await fsp.readdir(p, { withFileTypes: true }); } catch { continue; }
      await pool(entries, 8, async (e) => {
        if (e.isSymbolicLink()) return;
        const full = path.join(p, e.name);
        const before = e.isDirectory() ? await folderSize(full) : (await fsp.lstat(full).catch(() => ({ size: 0 }))).size;
        await removePath(full);
        const left = fs.existsSync(full) ? (e.isDirectory() ? await folderSize(full) : before) : 0;
        freed += Math.max(0, before - left);
      });
    }
    return { freed, error: null };
  }

  const wanted = onlyPaths ? new Set(onlyPaths) : null;
  const items = (await listItems(cat)).filter((i) => !wanted || wanted.has(i.path));
  await pool(items, 8, async (i) => {
    await removePath(i.path);
    if (!fs.existsSync(i.path)) freed += i.size;
  });
  return { freed, error: null };
}

// ---------------------------------------------------------------------------
// Drive info
// ---------------------------------------------------------------------------
function driveInfo() {
  try {
    const st = fs.statfsSync('C:\\');
    return { total: st.bsize * st.blocks, free: st.bsize * st.bavail };
  } catch {
    return { total: 0, free: 0 };
  }
}

// ---------------------------------------------------------------------------
// Settings, scheduler and floating quick-clean widget
// ---------------------------------------------------------------------------
const DEFAULT_SETTINGS = {
  scheduleEnabled: false,
  scheduleTime: '09:00',
  notifications: true,
  floatingButton: false,
  floatPos: null,
  lastScheduledRun: null,
};
let settings = { ...DEFAULT_SETTINGS };

const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');

function loadSettings() {
  try {
    settings = { ...DEFAULT_SETTINGS, ...JSON.parse(fs.readFileSync(settingsFile(), 'utf8')) };
  } catch { /* first run */ }
}

function saveSettings() {
  try { fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 2)); } catch { /* best effort */ }
}

function notify(title, body) {
  if (!settings.notifications || !Notification.isSupported()) return;
  new Notification({ title, body }).show();
}

// One-tap clean: every non-review category except actions (hibernate) which
// change system state and should always be an explicit choice.
const safeCategories = () => CATEGORIES.filter((c) => !c.review && c.mode !== 'action');

async function quickClean() {
  let freed = 0;
  for (const cat of safeCategories()) freed += (await cleanCategory(cat)).freed;
  return freed;
}

// Daily scheduler: fires when local time reaches scheduleTime, once per day.
setInterval(async () => {
  if (!settings.scheduleEnabled || !app.isReady()) return;
  const now = new Date();
  const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const today = now.toDateString();
  if (hhmm !== settings.scheduleTime || settings.lastScheduledRun === today) return;
  settings.lastScheduledRun = today;
  saveSettings();
  const freed = await quickClean();
  notify('Tidy: scheduled cleanup done', `Freed ${(freed / 1024 ** 3).toFixed(1)} GB of junk.`);
}, 30000);

let floatWin;
let floatDock = null; // 'left' | 'right' | null (free-floating)
let floatHoverTimer = null;

// Expanded button is 92x104; docked it collapses to a slim edge tab that
// expands on hover, like the Edge drop flyout.
const FLOAT_W = 92, FLOAT_H = 104;
const EDGE_W = 12, EDGE_H = 64;
const DOCK_DIST = 40;

function floatWorkArea() {
  const [x, y] = floatWin.getPosition();
  return screen.getDisplayNearestPoint({ x, y }).workArea;
}

function floatCollapse() {
  if (!floatWin || !floatDock) return;
  const wa = floatWorkArea();
  const [, y] = floatWin.getPosition();
  const cy = Math.min(Math.max(y, wa.y), wa.y + wa.height - EDGE_H);
  floatWin.setBounds({
    x: floatDock === 'right' ? wa.x + wa.width - EDGE_W : wa.x,
    y: cy, width: EDGE_W, height: EDGE_H,
  });
}

function floatExpand() {
  if (!floatWin || !floatDock) return;
  const wa = floatWorkArea();
  const [, y] = floatWin.getPosition();
  const cy = Math.min(Math.max(y + EDGE_H / 2 - FLOAT_H / 2, wa.y), wa.y + wa.height - FLOAT_H);
  floatWin.setBounds({
    x: floatDock === 'right' ? wa.x + wa.width - FLOAT_W : wa.x,
    y: cy, width: FLOAT_W, height: FLOAT_H,
  });
}

function floatSendDock() {
  floatWin?.webContents.send('float-dock', floatDock);
}

// Snap to the nearest horizontal edge when dragged close to it, else float free.
function floatEvaluateDock() {
  if (!floatWin) return;
  const wa = floatWorkArea();
  const [x, y] = floatWin.getPosition();
  const [w] = floatWin.getSize();
  const dLeft = x - wa.x;
  const dRight = wa.x + wa.width - (x + w);
  if (Math.min(dLeft, dRight) <= DOCK_DIST) {
    floatDock = dLeft <= dRight ? 'left' : 'right';
    floatCollapse();
  } else {
    floatDock = null;
  }
  floatSendDock();
  settings.floatPos = { x, y, dock: floatDock };
  saveSettings();
}

function createFloat() {
  floatDock = settings.floatPos?.dock ?? null;
  floatWin = new BrowserWindow({
    width: FLOAT_W,
    height: FLOAT_H,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    resizable: false,
    skipTaskbar: true,
    hasShadow: false,
    webPreferences: {
      preload: path.join(__dirname, 'float-preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  if (settings.floatPos) {
    floatWin.setPosition(settings.floatPos.x, settings.floatPos.y);
  } else {
    // Default: docked to the right edge of the primary display, vertically centered.
    const wa = screen.getPrimaryDisplay().workArea;
    floatDock = 'right';
    floatWin.setPosition(wa.x + wa.width - EDGE_W, wa.y + Math.round(wa.height / 2 - EDGE_H / 2));
  }
  floatWin.setAlwaysOnTop(true, 'screen-saver');
  floatWin.loadFile(path.join(__dirname, 'float.html'));
  floatWin.webContents.on('did-finish-load', () => {
    if (floatDock) floatCollapse();
    floatSendDock();
  });
  floatWin.on('moved', floatEvaluateDock);
  floatWin.on('closed', () => { floatWin = null; floatDock = null; });
}

function setFloating(on) {
  settings.floatingButton = on;
  saveSettings();
  if (on && !floatWin) createFloat();
  if (!on && floatWin) floatWin.close();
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
  if (app.isPackaged) win.loadFile(path.join(__dirname, '../../dist/renderer/index.html'));
  else win.loadURL(devUrl);
}

app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');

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
    await pool(CATEGORIES, 6, async (cat) => {
      out[cat.id] = await scanCategory(cat);
      win?.webContents.send('scan-progress', { id: cat.id, result: out[cat.id] });
    });
    return out;
  });
  ipcMain.handle('clean-category', (_e, id, onlyPaths) => {
    const cat = CATEGORIES.find((c) => c.id === id);
    return cat ? cleanCategory(cat, onlyPaths) : { freed: 0, error: 'unknown category' };
  });
  ipcMain.handle('reveal-path', (_e, p) => {
    if (typeof p !== 'string' || !fs.existsSync(p)) return false;
    shell.showItemInFolder(p);
    return true;
  });
  ipcMain.handle('reveal-category', (_e, id) => {
    const cat = CATEGORIES.find((c) => c.id === id);
    const target = (cat?.paths || []).find((p) => fs.existsSync(p));
    if (!target) return false;
    shell.openPath(target);
    return true;
  });
  ipcMain.handle('get-settings', () => {
    const { floatPos, lastScheduledRun, ...public_ } = settings;
    return public_;
  });
  ipcMain.handle('set-settings', (_e, patch) => {
    if (typeof patch !== 'object' || !patch) return settings;
    if ('scheduleEnabled' in patch) settings.scheduleEnabled = !!patch.scheduleEnabled;
    if ('scheduleTime' in patch && /^\d{2}:\d{2}$/.test(patch.scheduleTime)) settings.scheduleTime = patch.scheduleTime;
    if ('notifications' in patch) settings.notifications = !!patch.notifications;
    if ('floatingButton' in patch) setFloating(!!patch.floatingButton);
    saveSettings();
    const { floatPos, lastScheduledRun, ...public_ } = settings;
    return public_;
  });
  ipcMain.handle('quick-clean', async () => {
    const freed = await quickClean();
    win?.webContents.send('quick-clean-done', freed);
    return { freed };
  });
  ipcMain.on('float-hover', (_e, on) => {
    if (!floatWin || !floatDock) return;
    clearTimeout(floatHoverTimer);
    if (on) floatExpand();
    // Small delay so the tab doesn't flicker when the pointer slips off briefly.
    else floatHoverTimer = setTimeout(floatCollapse, 350);
  });
  ipcMain.on('float-clean', async () => {
    floatWin?.webContents.send('float-state', 'cleaning');
    const freed = await quickClean();
    win?.webContents.send('quick-clean-done', freed);
    floatWin?.webContents.send('float-state', { freed });
    notify('Tidy: quick clean done', `Freed ${(freed / 1024 ** 3).toFixed(1)} GB of junk.`);
  });

  loadSettings();
  createWindow();
  if (settings.floatingButton) createFloat();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
