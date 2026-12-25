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
  syncFocusShield: (state) => ipcRenderer.invoke('sync-focus-shield', state),
  getInstalledDesktopApps: () => ipcRenderer.invoke('get-installed-desktop-apps'),
  getDesktopFocusStatus: () => ipcRenderer.invoke('get-desktop-focus-status'),
  getLocalSyncHubInfo: () => ipcRenderer.invoke('get-local-sync-hub-info'),
  onTrayFocusToggle: (callback) => {
    const handler = (event, data) => callback(data);
    ipcRenderer.on('tray-focus-action', handler);
    return () => ipcRenderer.removeListener('tray-focus-action', handler);
  },
  onDesktopShieldBlocked: (callback) => {
    const handler = (event, data) => callback(data);
    ipcRenderer.on('desktop-shield-blocked', handler);
    return () => ipcRenderer.removeListener('desktop-shield-blocked', handler);
  },
  syncTimerAlert: (payload) => ipcRenderer.invoke('sync-timer-alert', payload),
  onDesktopTimerCompleted: (callback) => {
    const handler = (event, data) => callback(data);
    ipcRenderer.on('desktop-timer-completed', handler);
    return () => ipcRenderer.removeListener('desktop-timer-completed', handler);
  },
  onGlobalQuickCapture: (callback) => {
    const handler = (event, data) => callback(data);
    ipcRenderer.on('global-quick-capture', handler);
    return () => ipcRenderer.removeListener('global-quick-capture', handler);
  },
});
