const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('shieldAPI', {
  returnToTaskify: () => ipcRenderer.send('desktop-shield-action', { action: 'return' }),
  endSession: () => ipcRenderer.send('desktop-shield-action', { action: 'end' }),
  onUpdate: (cb) => {
    const handler = (_event, state) => cb(state);
    ipcRenderer.on('desktop-shield-update', handler);
    return () => ipcRenderer.removeListener('desktop-shield-update', handler);
  },
});
