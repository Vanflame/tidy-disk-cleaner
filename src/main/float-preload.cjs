const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('floatApi', {
  clean: () => ipcRenderer.send('float-clean'),
  hover: (on) => ipcRenderer.send('float-hover', on),
  onState: (cb) => {
    const handler = (_e, data) => cb(data);
    ipcRenderer.on('float-state', handler);
    return () => ipcRenderer.removeListener('float-state', handler);
  },
  onDock: (cb) => {
    const handler = (_e, dock) => cb(dock);
    ipcRenderer.on('float-dock', handler);
    return () => ipcRenderer.removeListener('float-dock', handler);
  },
});
