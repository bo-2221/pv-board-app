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
    minimizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true, focusable: false,
    // macOS zeigt in einem Fenster, das nie aktiv wird, keinen anderen Mauszeiger – dafür gibt es deutliche Hover-Effekte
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

// Farben: err (rot), warn (gelb), ok (grün), info (blau)
const LV = { dringend: 'err', beobachten: 'warn', ok: 'ok', info: 'info', err: 'err', warn: 'warn' };
// Mehrere Ausfälle bzw. mehrere „wieder in Ordnung“ werden zu je einer Sammelkarte zusammengefasst (Variante B)
function view() {
  const al = cards.filter(c => c.kind === 'alarm'), ok = cards.filter(c => c.kind === 'ok'), rest = cards.filter(c => c.kind !== 'alarm' && c.kind !== 'ok');
  const out = [];
  const group = (L, id, head, level) => ({ group: true, id, level, head, at: Math.max(...L.map(c => c.at)),
    items: L.slice().sort((a, b) => (a.lv === 'err' ? 0 : 1) - (b.lv === 'err' ? 0 : 1) || b.at - a.at).map(c => ({ id: c.id, lv: c.lv, anlage: c.row?.anlage || c.title, sub: c.row?.sub || c.sub || '' })) });
  if (al.length >= 2) out.push(group(al, 'g-alarm', al.length + ' Ausfälle', al.some(c => c.lv === 'err') ? 'err' : 'warn')); else out.push(...al);
  if (ok.length >= 2) out.push(group(ok, 'g-ok', ok.length + ' wieder in Ordnung', 'ok')); else out.push(...ok);
  out.push(...rest);
  out.sort((a, b) => a.at - b.at);
  return { cards: out.slice(-MAX), more: Math.max(0, out.length - MAX) };
}

function push() {
  if (!nwin || nwin.isDestroyed()) return;
  nwin.webContents.send('notify-cards', view());
  if (!cards.length) { nwin.hide(); return; }
  if (!nwin.isVisible()) { place(lastH || 140); nwin.showInactive(); }
}

function remove(id) { cards = cards.filter(c => c.id !== id); push(); }

function show(c) {
  ensureWin();
  cards = cards.filter(x => x.key !== c.key);                       // gleiche Anlage: ältere Karte ersetzen
  const lv = LV[c.level] || 'info';
  const kind = c.kind || (lv === 'err' || lv === 'warn' ? 'alarm' : lv === 'ok' ? 'ok' : 'info');
  const card = { ...c, lv, kind, id: ++seq, at: Date.now(), ttl: c.ttl || (lv === 'err' ? 120000 : 45000) };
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
  ipcMain.on('notify-act', (_e, { id, act, item }) => {
    if (item != null) {                                           // Zeile einer Sammelkarte
      const card = cards.find(x => x.id === +item); if (!card) return;
      remove(card.id); if (act !== 'later') ctx.onAction({ act: act || 'open', key: card.key });
      return;
    }
    if (id === 'g-alarm' || id === 'g-ok') {                      // ganze Sammelkarte
      const kind = id === 'g-alarm' ? 'alarm' : 'ok', L = cards.filter(c => c.kind === kind);
      cards = cards.filter(c => c.kind !== kind); push();
      if (act !== 'later' && L.length) ctx.onAction(kind === 'alarm' ? { act: 'all' } : { act: 'open', key: L[L.length - 1].key });
      return;
    }
    const card = cards.find(x => x.id === +id);
    remove(+id);
    if (card && act !== 'later') ctx.onAction({ act, key: card.key });
  });
  ipcMain.on('notify-drag', (e, id) => {           // Datei-Karte in den Finder ziehen
    const card = cards.find(x => x.id === id);
    if (card && card.file && ctx.dragIcon) { try { e.sender.startDrag({ file: card.file, icon: ctx.dragIcon(card.file) }); } catch (x) {} }
  });
  ipcMain.on('notify-size', (_e, h) => { lastH = Math.ceil(+h || 0); if (nwin && nwin.isVisible()) place(lastH); });
  ipcMain.on('notify-hover', (_e, on) => {
    hover = on;
    if (!on) cards.forEach(c => { c.at = Math.max(c.at, Date.now() - c.ttl + 8000); });
  });
}

module.exports = { init, show };
