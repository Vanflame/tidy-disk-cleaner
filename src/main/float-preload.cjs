const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('floatApi', {
  clean: () => ipcRenderer.send('float-clean'),
  info: () => ipcRenderer.invoke('float-info'),
  menu: () => ipcRenderer.send('float-menu'),
  open: () => ipcRenderer.send('float-open'),
  hide: () => ipcRenderer.send('float-hide'),
  dragStart: () => ipcRenderer.send('float-drag-start'),
  dragEnd: () => ipcRenderer.send('float-drag-end'),
  onState: (cb) => {
    const handler = (_e, data) => cb(data);
    ipcRenderer.on('float-state', handler);
    return () => ipcRenderer.removeListener('float-state', handler);
  },
  onView: (cb) => {
    const handler = (_e, view) => cb(view);
    ipcRenderer.on('float-view', handler);
    return () => ipcRenderer.removeListener('float-view', handler);
  },
});
