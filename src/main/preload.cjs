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
});
