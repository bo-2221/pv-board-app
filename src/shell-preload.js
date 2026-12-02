// Brücke zwischen Tab-Leiste (shell.html) und Hauptprozess
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('pvb', {
  tab: id => ipcRenderer.send('tab', id),
  vcomSelect: id => ipcRenderer.send('vcom-select', id),
  vcomClose: id => ipcRenderer.send('vcom-close', id),
  vcomMove: (id, target, after) => ipcRenderer.send('vcom-move', id, target, after),
  vcomNew: () => ipcRenderer.send('vcom-new'),
  vcomReopen: () => ipcRenderer.send('vcom-reopen'),
  vcomClosedMenu: (x, y) => ipcRenderer.send('vcom-closed-menu', x, y),
  notifyTest: () => ipcRenderer.send('notify-test'),
  action: a => ipcRenderer.send('action', a),
  settingsOpen: open => ipcRenderer.send('settings-open', open),
  getSettings: () => ipcRenderer.invoke('settings-get'),
  saveSettings: s => ipcRenderer.invoke('settings-save', s),
  testPve: () => ipcRenderer.invoke('test-pve'),
  testGuac: () => ipcRenderer.invoke('test-guac'),
  pdsRetry: () => ipcRenderer.send('pds-retry'),
  pdsFiles: (x, y) => ipcRenderer.send('pds-files', x, y),
  testHelper: () => ipcRenderer.invoke('test-helper'),
  changelog: () => ipcRenderer.invoke('changelog-get'),
  changelogSeen: () => ipcRenderer.send('changelog-seen'),
  openLog: () => ipcRenderer.send('open-log'),
  rollback: v => ipcRenderer.invoke('rollback', v),
  pdswFind: () => ipcRenderer.invoke('pdsw-find'),
  pdswPick: () => ipcRenderer.invoke('pdsw-pick'),
  pdswDiag: () => ipcRenderer.invoke('pdsw-diag'),
  findText: t => ipcRenderer.send('find-text', t),
  findGo: d => ipcRenderer.send('find-go', d),
  findClose: () => ipcRenderer.send('find-close'),
  pdsLoginStatus: () => ipcRenderer.invoke('pds-login-status'),
  pdsLoginSetup: () => ipcRenderer.invoke('pds-login-setup'),
  updateInstall: () => ipcRenderer.send('update-install'),
  updateOpen: () => ipcRenderer.invoke('update-open'),
  updateClose: () => ipcRenderer.send('update-close'),
  updateRun: mode => ipcRenderer.send('update-run', mode),
  updateCheck: () => ipcRenderer.invoke('update-check'),
  on: (ch, fn) => {
    const ok = ['state', 'open-settings', 'close-settings', 'update-error', 'find-focus'];
    if (ok.includes(ch)) ipcRenderer.on(ch, (_e, d) => fn(d));
  }
});
