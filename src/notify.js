// Eigenes Mitteilungsfenster unten rechts (über allen Programmen, ohne den Fokus zu stehlen)
const { BrowserWindow, ipcMain, screen } = require('electron');
const path = require('path');

const W = 380, MARGIN = 16, MAX = 4;
const IS_MAC = process.platform === 'darwin';
let nwin = null, cards = [], seq = 0, hover = false, ctx = null, lastH = 0;

function ensureWin() {
  if (nwin && !nwin.isDestroyed()) return nwin;
  nwin = new BrowserWindow({
    width: W, height: 120, show: false, frame: false, transparent: true, resizable: false, movable: false,
    minimizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true,
    // Mac: als Panel, das die App nicht nach vorne holt. Nur so zeigt macOS über den Knöpfen die Hand –
    // in einem Fenster, das nie aktiv wird, bleibt der Mauszeiger immer ein Pfeil.
    ...(IS_MAC ? { type: 'panel', focusable: true } : { focusable: false }),
    alwaysOnTop: true, hasShadow: false, backgroundColor: '#00000000',
    webPreferences: { preload: path.join(__dirname, 'notify-preload.js'), contextIsolation: true, sandbox: true }
  });
  nwin.setAlwaysOnTop(true, 'floating');
  // skipTransformProcessType: sonst versteckt macOS kurz die ganze App (Fenster und Dock-Symbol weg)
  try { nwin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true }); } catch (e) {}
  nwin.loadFile(path.join(__dirname, 'notify.html'));
  nwin.webContents.on('did-finish-load', push);
  nwin.on('closed', () => { nwin = null; });
  return nwin;
}

function place(h) {
  if (!nwin) return;
  const main = ctx?.getWin();
  const d = main && !main.isDestroyed() ? screen.getDisplayMatching(main.getBounds()) : screen.getPrimaryDisplay();
  const a = d.workArea, hh = Math.max(10, Math.min(h, a.height - 2 * MARGIN));
  nwin.setBounds({ x: a.x + a.width - W - MARGIN, y: a.y + a.height - hh - MARGIN, width: W, height: hh });
}

function push() {
  if (!nwin || nwin.isDestroyed()) return;
  nwin.webContents.send('notify-cards', { cards: cards.slice(-MAX), more: Math.max(0, cards.length - MAX) });
  if (!cards.length) { nwin.hide(); return; }
  if (!nwin.isVisible()) { place(lastH || 140); nwin.showInactive(); }
}

function remove(id) { cards = cards.filter(c => c.id !== id); push(); }

function show(c) {
  ensureWin();
  cards = cards.filter(x => x.key !== c.key);                       // gleiche Anlage: ältere Karte ersetzen
  const card = { ...c, id: ++seq, at: Date.now(), ttl: c.ttl || (c.level === 'dringend' ? 120000 : 45000) };
  cards.push(card);
  push();
}

// Karten nach Ablauf ausblenden (nicht, solange die Maus darüber ist)
setInterval(() => {
  if (hover || !cards.length) return;
  const now = Date.now(), before = cards.length;
  cards = cards.filter(c => now - c.at < c.ttl);
  if (cards.length !== before) push();
}, 2000);

function init(c) {
  ctx = c;
  ipcMain.on('notify-act', (_e, { id, act }) => {
    const card = cards.find(x => x.id === id);
    remove(id);
    if (card && act !== 'later') ctx.onAction({ act, key: card.key });
  });
  ipcMain.on('notify-drag', (e, id) => {           // Datei-Karte in den Finder ziehen
    const card = cards.find(x => x.id === id);
    if (card && card.file && ctx.dragIcon) { try { e.sender.startDrag({ file: card.file, icon: ctx.dragIcon(card.file) }); } catch (x) {} }
  });
  ipcMain.on('notify-size', (_e, h) => { lastH = Math.ceil(+h || 0); if (nwin && nwin.isVisible()) place(lastH); });
  ipcMain.on('notify-hover', (_e, on) => {
    hover = on;
    if (IS_MAC && nwin && !nwin.isDestroyed()) {                  // Maus drauf: Panel aktiv (Hand auf Knöpfen), Maus weg: wieder abgeben
      try { if (on && !nwin.isFocused()) nwin.focus(); else if (!on && nwin.isFocused()) nwin.blur(); } catch (e) {}
    }
    if (!on) cards.forEach(c => { c.at = Math.max(c.at, Date.now() - c.ttl + 8000); });
  });
}

module.exports = { init, show };
