const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('floatApi', {
  clean: () => ipcRenderer.send('float-clean'),
  onState: (cb) => {
    const handler = (_e, data) => cb(data);
    ipcRenderer.on('float-state', handler);
    return () => ipcRenderer.removeListener('float-state', handler);
  },
});
