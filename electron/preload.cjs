const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  setAppIcon: (dataUrl) => ipcRenderer.send('set-window-icon', dataUrl),
  downloadAndInstallUpdate: (payloadOrUrl, fileName) => {
    const payload =
      typeof payloadOrUrl === 'object' && payloadOrUrl !== null
        ? payloadOrUrl
        : { url: payloadOrUrl, fileName };
    return ipcRenderer.invoke('download-and-install-update', payload);
  },
  installDownloadedUpdate: (filePath) =>
    ipcRenderer.invoke('install-downloaded-update', filePath),
  onUpdateProgress: (callback) => {
    const handler = (event, data) => callback(data);
    ipcRenderer.on('update-progress', handler);
    return () => ipcRenderer.removeListener('update-progress', handler);
  },
});
