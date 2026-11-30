// Brücke für das Board: meldet offene Alarme an die App und nimmt Aktionen aus den Mitteilungen entgegen
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('pvbApp', {
  version: 1,
  alarms: d => { try { ipcRenderer.send('board-alarms', JSON.parse(JSON.stringify(d || {}))); } catch (e) {} },
  onAction: fn => ipcRenderer.on('board-action', (_e, x) => { try { fn(x); } catch (e) {} })
});
