const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('cleaner', {
  driveInfo: () => ipcRenderer.invoke('drive-info'),
  listCategories: () => ipcRenderer.invoke('list-categories'),
  scanCategory: (id) => ipcRenderer.invoke('scan-category', id),
  scanAll: () => ipcRenderer.invoke('scan-all'),
  cleanCategory: (id, onlyPaths) => ipcRenderer.invoke('clean-category', id, onlyPaths),
  revealPath: (p) => ipcRenderer.invoke('reveal-path', p),
  revealCategory: (id) => ipcRenderer.invoke('reveal-category', id),
  onScanProgress: (cb) => {
    const handler = (_e, data) => cb(data);
    ipcRenderer.on('scan-progress', handler);
    return () => ipcRenderer.removeListener('scan-progress', handler);
  },
  getVersion: () => ipcRenderer.invoke('app-version'),
  getSettings: () => ipcRenderer.invoke('get-settings'),
  setSettings: (patch) => ipcRenderer.invoke('set-settings', patch),
  // Add-on bridge: only 'pro:' channels are reachable.
  pro: {
    invoke: (name, payload) => ipcRenderer.invoke(`pro:${name}`, payload),
    on: (cb) => {
      const handler = (_e, data) => cb(data);
      ipcRenderer.on('pro:event', handler);
      return () => ipcRenderer.removeListener('pro:event', handler);
    },
  },
  quickClean: () => ipcRenderer.invoke('quick-clean'),
  onQuickCleanDone: (cb) => {
    const handler = (_e, freed) => cb(freed);
    ipcRenderer.on('quick-clean-done', handler);
    return () => ipcRenderer.removeListener('quick-clean-done', handler);
  },
});
