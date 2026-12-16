// Optional add-on hook. The free app contains no paid features: if an add-on folder
// is present it registers its own 'pro:*' handlers, otherwise status says so.
const fs = require('fs');
const path = require('path');

function loadAddon(deps) {
  // Packaged builds only trust what was packed into the app. In development the
  // add-on is a sibling checkout (or TIDY_PRO_DIR).
  const dir = deps.app.isPackaged
    ? path.join(__dirname, '../../pro') // inside app.asar, covered by its integrity check
    : process.env.TIDY_PRO_DIR || path.join(__dirname, '../../../tidy-pro');
  const entry = path.join(dir, 'main', 'register.cjs');
  if (fs.existsSync(entry)) {
    try {
      require(entry).register(deps);
      return;
    } catch (e) {
      console.error('Add-on failed to load:', e);
    }
  }
  deps.ipcMain.removeHandler('pro:status'); // the add-on may have failed half way
  deps.ipcMain.handle('pro:status', () => ({ installed: false, licensed: false }));
}

module.exports = { loadAddon };
