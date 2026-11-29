// Brücke zwischen Tab-Leiste (shell.html) und Hauptprozess
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('pvb', {
  tab: id => ipcRenderer.send('tab', id),
  action: a => ipcRenderer.send('action', a),
  settingsOpen: open => ipcRenderer.send('settings-open', open),
  getSettings: () => ipcRenderer.invoke('settings-get'),
  saveSettings: s => ipcRenderer.invoke('settings-save', s),
  testPve: () => ipcRenderer.invoke('test-pve'),
  testGuac: () => ipcRenderer.invoke('test-guac'),
  pdsRetry: () => ipcRenderer.send('pds-retry'),
  updateInstall: () => ipcRenderer.send('update-install'),
  updateCheck: () => ipcRenderer.invoke('update-check'),
  on: (ch, fn) => {
    const ok = ['state', 'open-settings'];
    if (ok.includes(ch)) ipcRenderer.on(ch, (_e, d) => fn(d));
  }
});
