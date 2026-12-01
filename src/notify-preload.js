// Brücke für das Mitteilungsfenster
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('pvbNotify', {
  on: fn => ipcRenderer.on('notify-cards', (_e, d) => fn(d)),
  act: (id, act, item) => ipcRenderer.send('notify-act', { id, act, item }),
  size: h => ipcRenderer.send('notify-size', h),
  hover: on => ipcRenderer.send('notify-hover', !!on),
  drag: id => ipcRenderer.send('notify-drag', id)
});
