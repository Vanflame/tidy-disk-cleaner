const { app, BrowserWindow, ipcMain, shell, dialog, Notification, screen, Menu, Tray, nativeImage } = require('electron');
const { loadAddon } = require('./pro-host.cjs');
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
  { id: 'temp-win',     name: 'Windows Temp files',            paths: ['C:\\Windows\\Temp'],             mode: 'folder',  review: false, admin: true },
  { id: 'winupdate',    name: 'Windows Update cache',          paths: ['C:\\Windows\\SoftwareDistribution\\Download'], mode: 'folder', review: false, admin: true, services: ['wuauserv', 'bits'] },
  { id: 'recycle',      name: 'Recycle Bin',                   paths: ['C:\\$Recycle.Bin'],              mode: 'folder',  review: false },
  { id: 'edge-activity',name: 'Edge activity DBs (bloat fix)', paths: [path.join(LOCALAPPDATA, 'Microsoft', 'Edge', 'User Data')], mode: 'pattern', glob: 'ExtensionActivityEdge*', review: false },
  { id: 'edge-dumps',   name: 'Edge crash dumps',              paths: [path.join(LOCALAPPDATA, 'Microsoft', 'Edge', 'User Data', 'Crashpad', 'reports')], mode: 'folder', review: false },
  { id: 'chrome-dumps', name: 'Chrome crash dumps',            paths: [path.join(LOCALAPPDATA, 'Google', 'Chrome', 'User Data', 'Crashpad', 'reports')], mode: 'folder', review: false },
  { id: 'npm-cache',    name: 'npm cache',                     paths: [path.join(LOCALAPPDATA, 'npm-cache')], mode: 'folder', review: false },
  { id: 'pnpm-store',   name: 'pnpm store',                    paths: [path.join(LOCALAPPDATA, 'pnpm', 'store'), path.join(LOCALAPPDATA, 'pnpm-store')], mode: 'folder', review: false },
  { id: 'uv-cache',     name: 'uv cache',                      paths: [path.join(LOCALAPPDATA, 'uv', 'cache')], mode: 'folder', review: false },
  { id: 'gradle-cache', name: 'Gradle cache',                  paths: [path.join(HOME, '.gradle', 'caches')], mode: 'folder', review: false },
  { id: 'dot-cache',    name: 'Generic .cache folder',         paths: [path.join(HOME, '.cache')], mode: 'folder', review: false },
  { id: 'win-bt',       name: 'Windows upgrade leftovers',     paths: ['C:\\$WINDOWS.~BT', 'C:\\$WINDOWS.~WS'], mode: 'folder', review: false, admin: true },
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

    // Protected folders (TrustedInstaller-owned, e.g. $WINDOWS.~BT): retry the
    // delete through an elevated cmd so the user gets a UAC prompt instead of a
    // silent "freed 0 KB".
    let remaining = 0;
    for (const p of cat.paths) if (fs.existsSync(p)) remaining += await folderSize(p);
    if (remaining > 0 && cat.admin) {
      const bat = path.join(app.getPath('temp'), 'tidy-clean.bat');
      const steps = [];
      for (const s of cat.services || []) steps.push(`net stop ${s} /y`);
      for (const p of cat.paths.filter((p) => fs.existsSync(p))) {
        // TrustedInstaller-owned folders (e.g. $WINDOWS.~BT) deny even admins;
        // take ownership and grant the Administrators group before rd.
        steps.push(`takeown /f "${p}" /r /d y`, `icacls "${p}" /grant *S-1-5-32-544:F /t`, `rd /s /q "${p}"`);
      }
      for (const s of cat.services || []) steps.push(`net start ${s}`);
      await fsp.writeFile(bat, steps.join('\r\n'));
      await new Promise((r) =>
        execFile('powershell.exe', ['-NoProfile', '-Command', `Start-Process cmd -Verb RunAs -Wait -ArgumentList '/c "${bat}"'`], () => r()));
      let left = 0;
      for (const p of cat.paths) if (fs.existsSync(p)) left += await folderSize(p);
      freed += Math.max(0, remaining - left);
      remaining = left;
    }
    return { freed, error: remaining > 0 ? 'blocked - needs administrator rights or files are in use' : null };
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
  floatEdge: 'right',
  floatPos: null,
  lastScheduledRun: null,
  lastClean: null,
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

// Windows groups toasts under the AppUserModelID; it must match build.appId so the
// header reads "Tidy" with the app icon instead of "electron.app.Tidy".
if (process.platform === 'win32') app.setAppUserModelId('app.tidy.cleaner');

function sizeText(bytes) {
  const gb = bytes / 1024 ** 3;
  return gb >= 0.1 ? `${gb.toFixed(1)} GB` : `${Math.max(1, Math.round(bytes / 1024 ** 2))} MB`;
}

function notify(title, body) {
  if (!settings.notifications || !Notification.isSupported()) return;
  const icon = nativeImage.createFromPath(path.join(__dirname, 'logo.png'));
  const n = new Notification({ title, body, icon: icon.isEmpty() ? undefined : icon });
  n.on('click', () => showMainWindow());
  n.show();
}

// "quick" or "scheduled": one place so every toast reads the same.
function notifyCleaned(kind, freed) {
  const title = kind === 'scheduled' ? 'Daily cleanup finished' : 'Quick clean finished';
  notify(title, freed > 0 ? `Freed ${sizeText(freed)} of junk. Tap to open Tidy.` : 'Nothing to clean right now. Your drive is already tidy.');
}

// One-tap clean: every non-review category except actions (hibernate) which
// change system state and should always be an explicit choice.
const safeCategories = () => CATEGORIES.filter((c) => !c.review && c.mode !== 'action');

async function quickClean() {
  let freed = 0;
  for (const cat of safeCategories()) freed += (await cleanCategory(cat)).freed;
  settings.lastClean = { at: new Date().toISOString(), freed };
  saveSettings();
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
  notifyCleaned('scheduled', freed);
}, 30000);

let floatWin;
let tray = null;
let floatDock = null;        // 'left' | 'right' | 'top' | 'bottom' | null (free-floating)
let floatExpanded = false;
let floatAdjusting = false;  // suppress 'moved' handling during programmatic bounds
let floatCollapseAt = 0;
let floatDrag = null;        // {dx, dy} cursor grab offset while dragging

// Docked, the widget shrinks to a thin lime sliver on the chosen screen edge.
// When the cursor nears it, a quick-clean panel slides out, like the Edge
// sidebar flyout. Undocked it stays a small round button.
const FLOAT_W = 92, FLOAT_H = 104;   // free-floating button size
const TAB = 64;                      // docked sliver length on the screen edge
const PANEL_W = 304, PANEL_H = 470;  // expanded side panel (vertical edges)
const PANEL_TW = 380, PANEL_TH = 176;// expanded panel on top/bottom edges
const EDGE_NEAR = 48;   // px from the edge that reveals the panel
const DOCK_DIST = 40;   // drag distance that snaps to an edge
const COLLAPSE_MS = 450;

const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
const verticalEdge = (e) => e === 'left' || e === 'right';

function floatWorkArea() {
  const b = floatWin.getBounds();
  return screen.getDisplayNearestPoint({ x: b.x + b.width / 2, y: b.y + b.height / 2 }).workArea;
}

function expandBounds(edge, wa, c) {
  if (verticalEdge(edge)) {
    const h = Math.min(PANEL_H, wa.height - 48);
    const y = clamp(c - h / 2, wa.y + 24, wa.y + wa.height - 24 - h);
    const x = edge === 'right' ? wa.x + wa.width - PANEL_W : wa.x;
    return { x, y, width: PANEL_W, height: h };
  }
  const w = Math.min(PANEL_TW, wa.width - 48);
  const x = clamp(c - w / 2, wa.x + 24, wa.x + wa.width - 24 - w);
  const y = edge === 'top' ? wa.y : wa.y + wa.height - PANEL_TH;
  return { x, y, width: w, height: PANEL_TH };
}

function floatSetBounds(b) {
  floatAdjusting = true;
  floatWin.setBounds(b);
  setTimeout(() => { floatAdjusting = false; }, 300);
}

function floatSendDock() {
  floatWin?.webContents.send('float-dock', floatDock);
  floatWin?.webContents.send('float-view', { dock: floatDock, expanded: floatExpanded });
}

// Docked windows stay at full panel size permanently. Collapsed just means the
// panel content is translated off-screen by CSS (GPU-smooth slide), while the
// window forwards mouse events to whatever is underneath, so the invisible
// area never blocks clicks. Expanded disables passthrough so the panel is
// clickable.
function floatSetInteractive(on) {
  if (!floatWin) return;
  if (on) floatWin.setIgnoreMouseEvents(false);
  else floatWin.setIgnoreMouseEvents(true, { forward: true });
}

function floatExpand() {
  if (!floatWin || floatExpanded) return;
  floatExpanded = true;
  floatCollapseAt = 0;
  floatSetInteractive(true);
  floatSendDock();
}

function floatCollapse() {
  if (!floatWin || !floatExpanded) return;
  floatExpanded = false;
  floatCollapseAt = 0;
  floatSetInteractive(false);
  floatSendDock();
}

// Cursor watcher: reveal the panel only when the pointer nears the sliver
// spot, tuck it back shortly after the pointer leaves the panel.
setInterval(() => {
  if (!floatWin || !floatDock || floatAdjusting || floatDrag || !app.isReady()) return;
  const b = floatWin.getBounds();
  const wa = screen.getDisplayNearestPoint({ x: b.x + b.width / 2, y: b.y + b.height / 2 }).workArea;
  const p = screen.getCursorScreenPoint();
  const vert = verticalEdge(floatDock);
  if (!floatExpanded) {
    const near = floatDock === 'right' ? wa.x + wa.width - p.x
      : floatDock === 'left' ? p.x - wa.x
      : floatDock === 'top' ? p.y - wa.y
      : wa.y + wa.height - p.y;
    const c = vert ? b.y + b.height / 2 : b.x + b.width / 2;
    const along = vert ? p.y : p.x;
    if (near >= -4 && near <= EDGE_NEAR && Math.abs(along - c) <= TAB) floatExpand();
  } else {
    const inside = p.x >= b.x - 10 && p.x <= b.x + b.width + 10 && p.y >= b.y - 10 && p.y <= b.y + b.height + 10;
    if (inside) floatCollapseAt = 0;
    else if (!floatCollapseAt) floatCollapseAt = Date.now() + COLLAPSE_MS;
    else if (Date.now() >= floatCollapseAt) floatCollapse();
  }
}, 150);

// Manual drag: app-region dragging is unreliable on tiny transparent windows,
// so the renderer reports press/release and we track the cursor at ~60fps.
setInterval(() => {
  if (!floatDrag || !floatWin) return;
  const p = screen.getCursorScreenPoint();
  floatWin.setPosition(Math.round(p.x - floatDrag.dx), Math.round(p.y - floatDrag.dy));
}, 16);

// Drag near any screen edge to dock there; drag away to float free.
function floatEvaluateDock() {
  if (!floatWin || floatAdjusting) return;
  const wa = floatWorkArea();
  const [x, y] = floatWin.getPosition();
  const [w, h] = floatWin.getSize();
  const d = {
    left: x - wa.x, right: wa.x + wa.width - (x + w),
    top: y - wa.y, bottom: wa.y + wa.height - (y + h),
  };
  const edge = Object.keys(d).reduce((a, b) => (d[a] <= d[b] ? a : b));
  const c = verticalEdge(edge) ? y + h / 2 : x + w / 2;
  if (d[edge] <= DOCK_DIST) {
    floatDock = edge;
    floatExpanded = false;
    floatSetBounds(expandBounds(edge, wa, c));
    floatSetInteractive(false);
  } else {
    floatDock = null;
    floatExpanded = false;
    floatSetBounds({ x, y, width: FLOAT_W, height: FLOAT_H });
    floatSetInteractive(true);
  }
  floatSendDock();
  settings.floatEdge = floatDock ?? 'floating';
  settings.floatPos = { x, y, dock: floatDock, c, floatExplicit: false };
  saveSettings();
}

// Explicit edge choice from the Automation settings page.
function applyFloatEdge(edge) {
  settings.floatEdge = edge;
  if (!floatWin) { saveSettings(); return; }
  if (edge === 'floating') {
    floatDock = null;
    floatExpanded = false;
    floatSetBounds({ ...floatWin.getBounds(), width: FLOAT_W, height: FLOAT_H });
    floatSetInteractive(true);
    settings.floatPos = { ...floatWin.getBounds(), dock: null, floatExplicit: true };
  } else {
    const wa = floatWorkArea();
    const b = floatWin.getBounds();
    const c = verticalEdge(edge) ? b.y + b.height / 2 : b.x + b.width / 2;
    floatDock = edge;
    floatExpanded = false;
    floatSetBounds(expandBounds(edge, wa, c));
    floatSetInteractive(false);
    settings.floatPos = { x: b.x, y: b.y, dock: edge, c };
  }
  floatSendDock();
  saveSettings();
}

function createFloat() {
  const saved = settings.floatPos;
  floatDock = saved?.dock ?? null;
  floatExpanded = false;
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
  if (saved && floatDock) {
    const wa = screen.getDisplayNearestPoint({ x: saved.x, y: saved.y }).workArea;
    floatSetBounds(expandBounds(floatDock, wa, saved.c ?? wa.y + wa.height / 2));
    floatSetInteractive(false);
  } else if (saved && saved.floatExplicit) {
    floatWin.setPosition(saved.x, saved.y);
    floatSetInteractive(true);
  } else {
    const edge = settings.floatEdge && settings.floatEdge !== 'floating' ? settings.floatEdge : 'right';
    // Dock on the display the cursor is on, so it lands where the user is looking.
    const wa = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
    floatDock = edge;
    const c = verticalEdge(edge) ? wa.y + wa.height / 2 : wa.x + wa.width / 2;
    floatSetBounds(expandBounds(edge, wa, c));
    floatSetInteractive(false);
  }
  floatWin.setAlwaysOnTop(true, 'screen-saver');
  floatWin.loadFile(path.join(__dirname, 'float.html'));
  floatWin.webContents.on('did-finish-load', floatSendDock);
  floatWin.on('moved', floatEvaluateDock);
  floatWin.on('closed', () => { floatWin = null; floatDock = null; });
}

function setFloating(on) {
  settings.floatingButton = on;
  saveSettings();
  if (on && !floatWin) createFloat();
  if (!on && floatWin) floatWin.close();
}

// Tray icon: the app icon from the exe; a lime dot drawn as raw BGRA pixels as fallback.
function trayIcon() {
  for (const p of [path.join(process.resourcesPath, 'icon.png'), app.getPath('exe')]) {
    const img = nativeImage.createFromPath(p).resize({ width: 16, height: 16 });
    if (!img.isEmpty()) return img;
  }
  const S = 16;
  const buf = Buffer.alloc(S * S * 4);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const dx = x - 7.5, dy = y - 7.5;
      const inside = dx * dx + dy * dy <= 49;
      const i = (y * S + x) * 4;
      buf[i] = inside ? 0x30 : 0;      // B
      buf[i + 1] = inside ? 0xe8 : 0;  // G
      buf[i + 2] = inside ? 0xb8 : 0;  // R  (#b8e830)
      buf[i + 3] = inside ? 255 : 0;   // A
    }
  }
  return nativeImage.createFromBitmap(buf, { width: S, height: S });
}

function showMainWindow() {
  if (!win || win.isDestroyed()) createWindow();
  else { win.show(); win.focus(); }
}

function createTray() {
  tray = new Tray(trayIcon());
  tray.setToolTip('Tidy');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open Tidy', click: showMainWindow },
    {
      label: 'Quick clean',
      click: async () => {
        const freed = await quickClean();
        notifyCleaned('quick', freed);
      },
    },
    { type: 'separator' },
    {
      label: 'Floating button', type: 'checkbox', checked: settings.floatingButton,
      click: (item) => setFloating(item.checked),
    },
    { type: 'separator' },
    { label: 'Exit', click: () => app.quit() },
  ]));
  tray.on('double-click', showMainWindow);
}

function floatContextMenu() {
  Menu.buildFromTemplate([
    { label: 'Open Tidy', click: showMainWindow },
    { label: 'Hide button', click: () => setFloating(false) },
    { type: 'separator' },
    { label: 'Quit Tidy', click: () => app.quit() },
  ]).popup({ window: floatWin });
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
  win.on('closed', () => { win = null; });

  if (app.isPackaged) win.loadFile(path.join(__dirname, '../../dist/renderer/index.html'));
  else win.loadURL(devUrl);
}

app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');

app.whenReady().then(() => {
  loadAddon({ app, ipcMain, dialog, shell, nativeImage, getWindow: () => win });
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
  ipcMain.handle('app-version', () => app.getVersion());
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
    if ('floatEdge' in patch && ['left', 'right', 'top', 'bottom', 'floating'].includes(patch.floatEdge))
      applyFloatEdge(patch.floatEdge);
    saveSettings();
    const { floatPos, lastScheduledRun, ...public_ } = settings;
    return public_;
  });
  ipcMain.handle('quick-clean', async () => {
    const freed = await quickClean();
    win?.webContents.send('quick-clean-done', freed);
    return { freed };
  });
  ipcMain.on('float-menu', floatContextMenu);
  ipcMain.on('float-open', showMainWindow);
  ipcMain.on('float-hide', () => { if (floatWin && floatDock) floatCollapse(); });
  ipcMain.on('float-drag-start', () => {
    if (!floatWin) return;
    const p = screen.getCursorScreenPoint();
    const [x, y] = floatWin.getPosition();
    floatDrag = { dx: p.x - x, dy: p.y - y };
    floatAdjusting = true; // pause dock polling while dragging
  });
  ipcMain.on('float-drag-end', () => {
    if (!floatDrag) return;
    floatDrag = null;
    floatAdjusting = false;
    floatEvaluateDock();
  });
  ipcMain.handle('float-info', () => ({
    categories: safeCategories().map((c) => c.name),
    lastClean: settings.lastClean,
    autoClean: settings.scheduleEnabled ? settings.scheduleTime : null,
    drive: driveInfo(),
  }));
  ipcMain.on('float-clean', async () => {
    floatWin?.webContents.send('float-state', 'cleaning');
    const freed = await quickClean();
    win?.webContents.send('quick-clean-done', freed);
    floatWin?.webContents.send('float-state', { freed });
    notifyCleaned('quick', freed);
  });

  loadSettings();
  createTray();
  createWindow();
  if (settings.floatingButton) createFloat();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

// Keep running in the tray so the scheduler and floating button stay alive;
// quit from the tray menu or the floating button's context menu.
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && !tray) app.quit();
});
