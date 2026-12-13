// PV-Board – Desktop-App mit Tabs: Board · VCOM · pds
const { app, BrowserWindow, WebContentsView, ipcMain, shell, dialog, Menu, session, net, powerMonitor, screen, nativeImage } = require('electron');
const http = require('http');
const fs = require('fs');
const path = require('path');
const cfg = require('./config');
const pve = require('./pve');
const updater = require('./updater');
const notify = require('./notify');
{ const show = notify.show; notify.show = c => (countdown ? undefined : show(c)); }   // nach „Beenden“ (Wartezeit bis zum Herunterfahren) keine Mitteilungen mehr
const changelog = require('./changelog');

const IS_MAC = process.platform === 'darwin';
const IS_WIN = process.platform === 'win32';
const winpds = IS_WIN ? require('./winpds') : null;
if (IS_WIN) app.setAppUserModelId('de.moxlab.pvboard');   // gleiche Kennung wie die Verknüpfung: laufende App gehört zum angehefteten Taskleisten-Symbol
const BAR_H = 44;
const SUB_H = 34;            // Zeile mit den VCOM-Unter-Tabs
const FIND_H = 40;           // Suchleiste (Strg/Cmd+F) im VCOM-Tab
const find = { open: false, text: '', n: 0, i: 0 };

// ohne „Electron“ im User-Agent – manche Portale lehnen sonst ab
app.userAgentFallback = app.userAgentFallback.replace(/ Electron\/\S+/, '').replace(/ (pv-board-app|PV-Board)\/\S+/i, '');

if (!app.requestSingleInstanceLock()) { app.quit(); }

// Protokoll für Fehler (Mac: ~/Library/Logs/PV-Board/pv-board.log) – ein Fehler soll die App nicht beenden
const logFile = () => { try { return path.join(app.getPath('logs'), 'pv-board.log'); } catch (e) { return path.join(app.getPath('userData'), 'pv-board.log'); } };
function log(...a) {
  try {
    const f = logFile(); fs.mkdirSync(path.dirname(f), { recursive: true });
    try { if (fs.statSync(f).size > 1e6) fs.renameSync(f, f + '.alt'); } catch (e) {}
    fs.appendFileSync(f, new Date().toISOString() + ' ' + a.map(x => x instanceof Error ? (x.stack || x.message) : typeof x === 'string' ? x : JSON.stringify(x)).join(' ') + '\n');
  } catch (e) {}
}
process.on('uncaughtException', e => log('Fehler:', e));
process.on('unhandledRejection', e => log('Fehler (Promise):', e));
app.on('render-process-gone', (_e, wc, d) => log('Ansicht beendet:', d && d.reason, wc && !wc.isDestroyed() ? wc.getURL() : ''));
app.on('child-process-gone', (_e, d) => log('Hilfsprozess beendet:', d && d.type, d && d.reason));
app.on('ready', () => log('Start', app.getVersion()));

// Mac: Cookies nicht mit dem Schlüsselbund verschlüsseln – sonst fragt macOS nach jedem Update nach dem Schlüsselbund-Passwort
// (die App ist nur ad-hoc signiert, macOS erkennt jede neue Version als fremd). Passwörter liegen separat im Schlüsselbund (config.js).
if (IS_MAC) app.commandLine.appendSwitch('use-mock-keychain');

let win = null;
const views = {};            // board, pds (VCOM-Ansichten stecken in vcomTabs)
const vcomTabs = [];         // { id, view|null, url, title }
let vcomActive = null, vcomSeq = 0;
const vcomClosed = [];        // zuletzt geschlossene VCOM-Tabs (neueste zuletzt), zum Wiederherstellen wie im Browser
let active = 'board';
let settingsOpen = false;
let quitting = false;        // App beendet sich wirklich
let countdown = null;        // { timer, tick, until }
const pds = { phase: 'off', msg: '', secs: 0, used: false, managed: false, booting: false };
const upd = { version: '', rel: null, busy: false, pct: 0, err: '', phase: '', mode: '', got: 0, total: 0, retry: 0, pending: null };
let modalOpen = false;          // Update-Fenster offen: Ansichten ausblenden

const conf = () => cfg.load();
const pdsOn = () => IS_MAC && !!conf().pdsEnabled;
const winPdsOn = () => IS_WIN && conf().pdsWinTab !== false;     // Windows: pds läuft auf diesem Rechner und wird in die App eingepasst
const pdsTabOn = () => pdsOn() || winPdsOn();

/* ---------------- Fenster und Tabs ---------------- */
// Fenstergröße vom letzten Mal – nur wenn sie noch auf einen angeschlossenen Bildschirm passt
function savedBounds() {
  const s = conf().winState;
  if (!s || !s.width || !s.height) return { width: 1500, height: 950 };
  const vis = screen.getAllDisplays().some(d => {
    const a = d.workArea;
    return s.x < a.x + a.width - 100 && s.x + s.width > a.x + 100 && s.y >= a.y - 50 && s.y < a.y + a.height - 100;
  });
  return vis ? { x: s.x, y: s.y, width: s.width, height: s.height } : { width: s.width, height: s.height };
}
let saveT = null;
function saveWinState() {
  clearTimeout(saveT);
  saveT = setTimeout(() => {
    if (!win || win.isDestroyed() || win.isMinimized()) return;
    const max = win.isMaximized(), full = win.isFullScreen();
    const b = (max || full) ? (conf().winState || win.getNormalBounds()) : win.getBounds();
    cfg.save({ winState: { x: b.x, y: b.y, width: b.width, height: b.height, maximized: max, fullscreen: full } });
  }, 400);
}

function createWindow() {
  win = new BrowserWindow({
    ...savedBounds(), minWidth: 900, minHeight: 600,
    title: 'PV-Board', backgroundColor: '#1a2c4b', show: false,
    titleBarStyle: IS_MAC ? 'hiddenInset' : 'default',
    trafficLightPosition: { x: 14, y: 14 },
    icon: path.join(__dirname, '..', 'build', IS_WIN ? 'icon-win.png' : 'icon.png'),   // Windows: Symbol füllt die Kachel ganz aus
    webPreferences: { preload: path.join(__dirname, 'shell-preload.js'), contextIsolation: true, sandbox: true, spellcheck: false }
  });
  win.on('swipe', (_e, dir) => { if (dir === 'right') action('back'); else if (dir === 'left') action('forward'); });   // Mac: Wischen mit drei Fingern
  win.on('app-command', (_e, cmd) => { if (cmd === 'browser-backward') action('back'); else if (cmd === 'browser-forward') action('forward'); });   // Maustasten Zurück/Vor (Windows)
  if (!IS_MAC) win.setMenuBarVisibility(false);
  win.loadFile(path.join(__dirname, 'shell.html'));
  win.webContents.on('before-input-event', shortcut);
  win.once('ready-to-show', () => {
    const s = conf().winState;
    if (s?.fullscreen) win.setFullScreen(true); else if (s?.maximized) win.maximize();
    win.show();
    setTimeout(repaint, 60); setTimeout(repaint, 600);   // Ansichten, die im noch unsichtbaren Fenster geladen wurden, neu zeichnen
  });
  win.on('show', () => setTimeout(repaint, 60));
  win.on('focus', () => setTimeout(repaint, 30));
  win.on('resize', () => { layout(); saveWinState(); });
  win.on('move', saveWinState);
  if (IS_WIN) win.on('restore', () => winSync());
  for (const ev of ['maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen']) win.on(ev, () => { layout(); saveWinState(); });
  win.on('close', e => {             // Fenster schließen = ausblenden (wie bei Mac-Programmen üblich); Beenden mit Cmd+Q
    clearTimeout(saveT);
    if (!win.isMinimized() && !win.isMaximized() && !win.isFullScreen()) { const b = win.getBounds(); cfg.save({ winState: { x: b.x, y: b.y, width: b.width, height: b.height, maximized: false, fullscreen: false } }); }
    if (IS_WIN && !quitting && winPdsOpen()) { e.preventDefault(); winCloseAndQuit(); return; }   // erst pds schließen, dann die App
    if (IS_MAC && !quitting) { e.preventDefault(); if (win.isFullScreen()) { win.once('leave-full-screen', () => win.hide()); win.setFullScreen(false); } else win.hide(); }
  });

  views.board = makeView('board');
  views.board.webContents.loadURL(conf().boardUrl);
  // VCOM gleich mit laden (für den Startcheck); die übrigen Unter-Tabs danach nacheinander im Hintergrund
  ensureVcom();
  setTimeout(() => vcomTabs.filter(t => !t.view).forEach((t, i) => setTimeout(() => { if (vcomTabs.includes(t)) vcomLoadTab(t); }, 3000 * (i + 1))), 4000);
  if (pdsOn()) pdsBoot();
  if (winPdsOn()) winPdsInit();
  bootStart();
  layout();
}

/* ---------------- Startcheck (Startanimation): Board laden, VCOM anmelden, pds-VM starten ---------------- */
// Nur beim echten Start; nach einem Update (App startet sich selbst neu) nicht
const boot = { on: true, leaving: false, board: false, vcom: 'wait', t0: Date.now(), pwSince: 0 };
function bootStart() {
  prepWhatsNew();
  const u = +conf().updatedAt || 0;
  if (whatsNew) setTimeout(showWhatsNew, u && Date.now() - u < 180000 ? 2500 : 4500);
  if (conf().updatedTo === app.getVersion()) boot.updated = app.getVersion();   // im Startcheck „Version … installiert“ zeigen
  if (conf().updatedTo) cfg.save({ updatedTo: '' });
  if (u && Date.now() - u < 180000) cfg.save({ updatedAt: 0 });
  const iv = setInterval(() => { if (!boot.on || boot.leaving) return clearInterval(iv); bootVcomProbe(); bootCheck(); }, 700);
}
function bootVcomProbe() {
  if (boot.vcom !== 'wait') return;
  const wc = vcomTab(vcomActive)?.view?.webContents; if (!wc || wc.isDestroyed() || wc.isLoading()) return;
  let u; try { u = new URL(wc.getURL()); } catch (e) { return; }
  if (!isVcom(u)) return;
  wc.executeJavaScript("(function(){var p=[].slice.call(document.querySelectorAll('input[type=password]')).filter(function(x){return x.offsetParent!==null});return {pw:p.length>0,ready:document.readyState==='complete'&&document.body&&document.body.innerText.length>40}})()").then(r => {
    if (!boot.on || boot.vcom !== 'wait' || !r || !r.ready) return;
    if (!r.pw) { boot.vcom = 'ok'; sendState(); bootCheck(); return; }
    if (!boot.pwSince) boot.pwSince = Date.now();
    const haveCreds = !!(conf().vcomUser && cfg.getSecret('vcomPassword') && conf().vcomAutoLogin);
    if (!haveCreds || Date.now() - boot.pwSince > 7000) { boot.vcom = 'login'; sendState(); bootCheck(); }
  }).catch(() => {});
}
function bootCheck() {
  if (!boot.on || boot.leaving) return;
  const el = Date.now() - boot.t0;
  if ((boot.board && boot.vcom !== 'wait' && el >= 1900) || el > 12000) {
    boot.leaving = true; sendState();
    setTimeout(() => { boot.on = false; layout(); setTimeout(repaint, 60); const v = curView(); if (v) v.webContents.focus(); }, 520);
  }
}

function makeView(id, tab) {
  const v = new WebContentsView({
    webPreferences: {
      partition: 'persist:' + id, contextIsolation: true, sandbox: true, spellcheck: false,
      ...(id === 'board' ? { preload: path.join(__dirname, 'board-preload.js'), backgroundThrottling: false } : {}),
      ...(id === 'pds' ? { preload: path.join(__dirname, 'pds-preload.js'), backgroundThrottling: false } : {})   // sonst antwortet Guacamole im Hintergrund zu langsam und die VM-Verbindung reißt ab
    }
  });
  v.setBackgroundColor(id === 'pds' ? '#000000' : '#ffffff');
  win.contentView.addChildView(v);
  v.setVisible(false);
  const wc = v.webContents;
  wc.setWindowOpenHandler(d => openHandler(id, d));
  wc.on('will-navigate', (e, url) => navGuard(id, e, url));
  wc.on('context-menu', (_e, p) => contextMenu(wc, p));
  wc.on('before-input-event', shortcut);
  if (id === 'board' || id === 'vcom') {   // Laden fehlgeschlagen (z. B. Netz beim App-Start noch nicht bereit): selbst erneut versuchen
    let tries = 0;
    wc.on('did-fail-load', (_e, code, _desc, url, isMain) => {
      if (!isMain || code === -3 || tries >= 15) return;
      tries++;
      setTimeout(() => { if (!wc.isDestroyed()) wc.loadURL(url || (id === 'board' ? conf().boardUrl : conf().vcomUrl)); }, Math.min(2000 * tries, 10000));
    });
    wc.on('did-finish-load', () => { tries = 0; setTimeout(repaint, 30); if (id === 'board' && boot.on && !boot.board) { boot.board = true; sendState(); bootCheck(); } });
  }
  if (id === 'board' || id === 'vcom') { wc.on('did-navigate', () => sendState()); wc.on('did-navigate-in-page', () => sendState());   // Vor/Zurück-Knöpfe aktuell halten
    const swInj = () => { try { const h = wc.navigationHistory, can = `;window.__pvbCan=[${!!h.canGoBack()},${!!h.canGoForward()}]`; for (const f of wc.mainFrame.framesInSubtree) f.executeJavaScript(SWIPE_JS + can).catch(() => {}); } catch (e) {} };   // dazu: geht es zurück/vor? (sonst kein Pfeil)   // auch in eingebetteten Rahmen (VCOM)
    wc.on('dom-ready', swInj); wc.on('did-frame-finish-load', swInj); wc.on('did-navigate-in-page', swInj); wc.on('did-navigate', swInj);   // Wischen nach links/rechts (Trackpad, Magic Mouse) = zurück/vor
    wc.on('console-message', (e, ...a) => { const msg = typeof e?.message === 'string' ? e.message : String(a[1] || ''); if (msg === 'PVB-NAV:back' || msg === 'PVB-NAV:forward') { if (curView()?.webContents === wc) action(msg.slice(8)); } });
  }
  if (id === 'vcom') {   // mittlere Maustaste auf einen Link → neuer Unter-Tab (auch am Mac, wo Electron das sonst nicht macht)
    wc.on('dom-ready', () => wc.executeJavaScript(`(()=>{if(window.__pvbMid)return;window.__pvbMid=1;
      const L=e=>{const a=e.target&&e.target.closest&&e.target.closest('a[href]');return a&&/^https?:/i.test(a.href)?a:null};
      addEventListener('mousedown',e=>{if(e.button===1&&L(e))e.preventDefault()},true);
      addEventListener('auxclick',e=>{if(e.button!==1)return;const a=L(e);if(!a)return;e.preventDefault();e.stopPropagation();window.open(a.href,'_blank','pvbtab=1')},true)})()`).catch(() => {}));
  }
  if (id === 'vcom') {
    wc.on('found-in-page', (_e, res) => { if (!find.open) return; find.n = res.matches || 0; find.i = res.activeMatchOrdinal || 0; sendState(); });
    wc.on('did-finish-load', () => vcomFill(wc));
    wc.on('did-navigate-in-page', () => vcomFill(wc));
    if (tab) {
      wc.on('page-title-updated', (_e, t) => { tab.title = vcomTitle(t); sendState(); saveVcomTabs(); });
      const nav = () => {
        const u = wc.getURL();
        if (tab.want) {                                    // wiederhergestellter Tab: nach der Anmeldung zurück zur gespeicherten Seite
          if (u === tab.want) tab.want = null;
          else if (!/login|logon|signin|sso|auth/i.test(u) && /meteocontrol/i.test(u)) { const w = tab.want; tab.want = null; wc.loadURL(w); return; }
          else return;
        }
        tab.url = u; saveVcomTabs();
      };
      wc.on('did-navigate', nav); wc.on('did-navigate-in-page', nav);
    }
  }
  if (id === 'pds') {
    wc.on('did-finish-load', injectWait);
    wc.on('did-finish-load', injectCover);
    wc.on('did-finish-load', injectDrop);
    wc.on('did-navigate-in-page', injectCover);
    wc.on('did-navigate-in-page', injectDrop);
    wc.on('did-finish-load', injectDisc);
    wc.on('did-navigate-in-page', injectDisc);
    wc.on('console-message', (e, ...a) => {           // Nachricht aus injectDrop: Dateien vom Mac wurden auf den pds-Tab gezogen
      const msg = typeof e?.message === 'string' ? e.message : String(a[1] || '');
      if (msg === 'PVB-DISC') { pdsReconnect('Guacamole meldet getrennt'); return; }
      if (msg.startsWith('PVB-DROP:')) { try { pdsDropped(JSON.parse(msg.slice(9))); } catch (x) {} }
    });
  }
  return v;
}

function allViews() { return [views.board, views.pds, ...vcomTabs.map(t => t.view)].filter(Boolean); }
const vcomTab = id => vcomTabs.find(t => t.id === id);
function curView() { return active === 'vcom' ? vcomTab(vcomActive)?.view : views[active]; }

function repaint() {
  layout();
  for (const v of allViews()) { try { if (v.getVisible?.()) v.webContents.invalidate(); } catch (e) {} }
}

function layout() {
  if (!win || win.isDestroyed()) return;
  const [w, h] = win.getContentSize();
  const cur = boot.on || settingsOpen || modalOpen || updInstalling() || (active === 'pds' && pds.phase !== 'ready') ? null : curView();
  const top = BAR_H + (active === 'vcom' ? SUB_H + (find.open ? FIND_H : 0) : 0);
  for (const v of allViews()) {
    const show = v === cur, bgPds = !show && v === views.pds && IS_MAC && !quitting;
    v.setVisible(show || bgPds);
    if (show) v.setBounds({ x: 0, y: top, width: w, height: Math.max(0, h - top) });
    else if (v === views.pds) {
      // pds im Hintergrund: in voller Größe, aber rechts außerhalb des Fensters und dabei „sichtbar“. Ein versteckter Tab
      // zeichnet nicht – dann bestätigt Guacamole keine Bilder, die VM-Sitzung steht und pds startet erst beim Öffnen des Tabs.
      if (bgPds) { v.setBounds({ x: w + 200, y: BAR_H, width: w, height: Math.max(0, h - BAR_H) }); }
      else v.setBounds({ x: 0, y: BAR_H, width: w, height: Math.max(0, h - BAR_H) });
    }
  }
  sendState();
  winSync();
}

const TAB_ORDER = () => ['board', 'vcom', ...(pdsTabOn() ? ['pds'] : [])];
function cycleTab(dir) { const L = TAB_ORDER(); showTab(L[(L.indexOf(active) + dir + L.length) % L.length]); }

function showTab(id) {
  if (id === 'pds' && !pdsTabOn()) return;
  if (id === 'vcom') ensureVcom();
  active = id;
  if (id === 'pds' && IS_WIN) { pds.used = true; if (pds.phase === 'woff') winPdsStart(true); else if (pds.phase === 'wlogin') winpds.front(); }
  else if (id === 'pds') { pds.used = true; if (pds.phase === 'ready') guacCheck(); else if (['error', 'unreachable', 'nocfg'].includes(pds.phase)) pdsBoot(); }
  layout();
  const v = curView();
  if (v && v.getVisible?.()) v.webContents.focus();
  if (id === 'vcom') findRerun();
}

function sendState() {
  if (!win || win.isDestroyed()) return;
  win.webContents.send('state', {
    active, settingsOpen, isMac: IS_MAC, pdsEnabled: pdsTabOn(),
    nav: (() => { try { const h = active !== 'pds' && curView()?.webContents.navigationHistory; return { back: !!h?.canGoBack(), fwd: !!h?.canGoForward() }; } catch (e) { return { back: false, fwd: false }; } })(),
    pds: { phase: pds.phase, msg: pds.tmp || pds.msg, secs: pds.secs },
    find: { open: find.open && active === 'vcom', n: find.n, i: find.i },
    vcomClosed: { n: vcomClosed.length, last: vcomClosed.length ? vcomClosed[vcomClosed.length - 1].title : '' },
    vcomTabs: vcomTabs.map(t => ({ id: t.id, title: t.title || 'VCOM', active: t.id === vcomActive, board: !!t.board })),
    update: { version: upd.version, busy: upd.busy, pct: upd.pct, err: upd.err, phase: upd.phase, mode: upd.mode, got: upd.got, total: upd.total, retry: upd.retry, pending: upd.pending ? upd.pending.version : '', from: app.getVersion() },
    boot: boot.on ? { leaving: boot.leaving, board: boot.board, vcom: boot.vcom, vcomTabs: vcomTabs.length, boardHost: (() => { try { return new URL(conf().boardUrl).host; } catch (e) { return ''; } })(), vmid: conf().pveVmid, version: app.getVersion(), updated: boot.updated || '' } : null
  });
}

/* ---------------- VCOM: Haupt-Tab mit Unter-Tabs ---------------- */
const vcomTitle = t => String(t || '').replace(/^\s*(VCOM|meteocontrol)\s*[-–|:]\s*/i, '').replace(/\s*[-–|:]\s*(VCOM|meteocontrol)[^]*$/i, '').trim().slice(0, 40) || 'VCOM';
const sysId = u => (/systemId\/(\d+)/i.exec(u || '') || [])[1] || '';
let saveVT = null;
function saveVcomTabs() {
  clearTimeout(saveVT);
  saveVT = setTimeout(() => cfg.save({ vcomTabs: vcomTabs.map(t => ({ url: t.url, title: t.title, board: !!t.board })), vcomActiveIdx: Math.max(0, vcomTabs.findIndex(t => t.id === vcomActive)) }), 500);
}
function vcomLoadTab(t) {
  if (t.view) return;
  const url = t.url || conf().vcomUrl;
  if (t.restored && url !== conf().vcomUrl) t.want = url;      // nach einer nötigen Anmeldung wieder genau dorthin
  t.view = makeView('vcom', t); t.view.webContents.loadURL(url);
}
function ensureVcom() {
  if (!vcomTabs.length) {
    const saved = conf().vcomRestore === 'single' ? [] : (conf().vcomTabs || []).filter(x => x && x.url);
    for (const s of saved.slice(0, 12)) vcomTabs.push({ id: ++vcomSeq, view: null, url: s.url, title: s.title || 'VCOM', board: !!s.board, restored: true });
    if (!vcomTabs.length) vcomTabs.push({ id: ++vcomSeq, view: null, url: conf().vcomUrl, title: 'VCOM' });
    vcomActive = (vcomTabs[Math.min(+conf().vcomActiveIdx || 0, vcomTabs.length - 1)] || vcomTabs[0]).id;
  }
  if (!vcomTab(vcomActive)) vcomActive = vcomTabs[0].id;
  vcomLoadTab(vcomTab(vcomActive));
}
function vcomSelect(id) { if (!vcomTab(id)) return; const switched = id !== vcomActive; if (switched && find.open) { try { findWc()?.stopFindInPage('clearSelection'); } catch (e) {} } vcomActive = id; vcomLoadTab(vcomTab(id)); saveVcomTabs(); showTab('vcom'); }
function vcomNew(url, bg) {   // bg: im Hintergrund öffnen (mittlere Maustaste) – der aktuelle Unter-Tab bleibt vorne
  ensureVcom();
  if (vcomTabs.length >= 12) { const old = vcomTabs.find(t => t.id !== vcomActive); if (old) vcomClose(old.id, true); }
  const t = { id: ++vcomSeq, view: null, url: url || conf().vcomUrl, title: 'VCOM' };
  const i = vcomTabs.findIndex(x => x.id === vcomActive); vcomTabs.splice(bg && i >= 0 ? i + 1 : vcomTabs.length, 0, t);
  if (bg) { vcomLoadTab(t); saveVcomTabs(); sendState(); return; }
  vcomActive = t.id; vcomLoadTab(t); saveVcomTabs(); showTab('vcom');
}
function vcomClose(id, quiet) {
  const i = vcomTabs.findIndex(t => t.id === id); if (i < 0) return;
  const [t] = vcomTabs.splice(i, 1);
  let url = t.url; try { url = t.view?.webContents.getURL() || t.url; } catch (e) {}
  if (url && !/^about:/.test(url)) { vcomClosed.push({ url, title: t.title || 'VCOM', idx: i, board: !!t.board }); if (vcomClosed.length > 25) vcomClosed.shift(); }
  if (t.view) { try { win.contentView.removeChildView(t.view); t.view.webContents.close(); } catch (e) {} }
  if (!vcomTabs.length) vcomTabs.push({ id: ++vcomSeq, view: null, url: conf().vcomUrl, title: 'VCOM' });
  if (vcomActive === id) vcomActive = (vcomTabs[Math.min(i, vcomTabs.length - 1)]).id;
  saveVcomTabs();
  if (!quiet) showTab(active);
}
// geschlossenen Tab zurückholen (n = Position in der Liste von hinten; ohne Angabe der zuletzt geschlossene)
function vcomReopen(n) {
  if (!vcomClosed.length) return;
  const k = n == null ? vcomClosed.length - 1 : vcomClosed.length - 1 - n;
  const [c] = vcomClosed.splice(Math.max(0, k), 1); if (!c) return;
  ensureVcom();
  const t = { id: ++vcomSeq, view: null, url: c.url, title: c.title, board: c.board && !vcomTabs.some(x => x.board) };
  vcomTabs.splice(Math.min(c.idx, vcomTabs.length), 0, t);
  vcomActive = t.id; vcomLoadTab(t); saveVcomTabs(); showTab('vcom');
}
function vcomClosedMenu(x, y) {
  if (!vcomClosed.length) return;
  const L = vcomClosed.slice().reverse().slice(0, 12);
  const m = Menu.buildFromTemplate([
    { label: 'Zuletzt geschlossen', enabled: false },
    ...L.map((c, i) => ({ label: (c.title || 'VCOM').slice(0, 60), accelerator: i === 0 ? 'CmdOrCtrl+Shift+T' : undefined, click: () => vcomReopen(i) })),
    { type: 'separator' },
    { label: `Alle ${vcomClosed.length} wiederherstellen`, enabled: vcomClosed.length > 1, click: () => { while (vcomClosed.length) vcomReopen(); } }
  ]);
  m.popup({ window: win, x: Math.round(x), y: Math.round(y) });
}
ipcMain.on('vcom-reopen', () => vcomReopen());
ipcMain.on('vcom-closed-menu', (_e, x, y) => vcomClosedMenu(x, y));
function vcomCycle(dir) { if (vcomTabs.length < 2) return; const i = vcomTabs.findIndex(t => t.id === vcomActive); vcomSelect(vcomTabs[(i + dir + vcomTabs.length) % vcomTabs.length].id); }

/* ---------------- Tastenkürzel – auch im pds-Tab (dort fängt Guacamole sonst alle Tasten ab) ---------------- */
function shortcut(e, input) {
  if (input.type !== 'keyDown') return;
  const k = String(input.key || ''), kl = k.toLowerCase(), mod = IS_MAC ? input.meta : input.control;
  let h = null;
  if ((input.meta || input.control) && !input.alt && !input.shift && ['1', '2', '3'].includes(k)) h = () => showTab(TAB_ORDER()[+k - 1] || active);
  else if (input.control && k === 'Tab') h = () => cycleTab(input.shift ? -1 : 1);
  else if (mod && !input.shift && k === ',') h = () => win.webContents.send('open-settings');
  else if (mod && !input.shift && !input.alt && kl === 'r') h = () => action('reload');
  else if (active === 'vcom' && mod && !input.shift && !input.alt && kl === 'f') h = () => openFind();
  else if (active === 'vcom' && find.open && mod && kl === 'g') h = () => findGo(input.shift ? 'prev' : 'next');
  else if (active === 'vcom' && find.open && k === 'Escape') h = () => closeFind();
  else if (!IS_MAC && input.alt && !input.control && !input.shift && (k === 'ArrowLeft' || k === 'ArrowRight') && active !== 'pds') h = () => action(k === 'ArrowLeft' ? 'back' : 'forward');   // wie im Browser
  else if (active === 'vcom' && mod && !input.shift && kl === 't') h = () => vcomNew();
  else if (active === 'vcom' && mod && input.shift && kl === 't') h = () => vcomReopen();
  else if (active === 'vcom' && mod && !input.shift && kl === 'w' && vcomTabs.length > 1) h = () => vcomClose(vcomActive);
  else if (active === 'vcom' && mod && input.alt && (k === 'ArrowRight' || k === 'ArrowLeft')) h = () => vcomCycle(k === 'ArrowRight' ? 1 : -1);
  if (h) { e.preventDefault(); h(); }
}

/* ---------------- Seitensuche im VCOM-Tab (Strg/Cmd+F) ---------------- */
const findWc = () => (active === 'vcom' ? curView()?.webContents : null);
function openFind() {
  if (active !== 'vcom') return;
  find.open = true; layout();
  win.webContents.focus(); win.webContents.send('find-focus');
}
function closeFind(quiet) {
  if (!find.open) return;
  const wc = findWc();
  find.open = false; find.n = find.i = 0;
  try { for (const t of vcomTabs) t.view?.webContents?.stopFindInPage('clearSelection'); } catch (e) {}
  if (quiet) return;
  layout(); wc?.focus();
}
// Suche bleibt offen (bis man sie schließt): nach einem Tab-Wechsel in der jetzt sichtbaren VCOM-Seite neu suchen
function findRerun() {
  if (!find.open || !find.text || active !== 'vcom') return;
  setTimeout(() => { const wc = findWc(); if (wc && find.open) { try { wc.findInPage(find.text, { findNext: true }); } catch (e) {} } }, 150);
}
function findGo(dir) {
  const wc = findWc(); if (!wc || !find.text) return;
  wc.findInPage(find.text, { forward: dir !== 'prev', findNext: false });
}
ipcMain.on('find-text', (_e, text) => {
  const wc = findWc(); if (!wc) return;
  find.text = String(text || '');
  if (!find.text) { wc.stopFindInPage('clearSelection'); find.n = find.i = 0; sendState(); return; }
  wc.findInPage(find.text, { findNext: true });
});
ipcMain.on('find-go', (_e, dir) => findGo(dir));
ipcMain.on('find-close', () => closeFind());

/* ---------------- Links aus dem Board verteilen ---------------- */
const isVcom = u => /(^|\.)meteocontrol\.(de|com)$/i.test(u.hostname);
const isLocalPds = u => u.protocol === 'http:' && /^(127\.0\.0\.1|localhost)$/i.test(u.hostname) && (u.port || '80') === '8090';

function routeUrl(raw, from) {
  let u; try { u = new URL(raw); } catch (e) { return false; }
  if (isVcom(u)) { openInVcom(u.href); return true; }
  if (isLocalPds(u)) { if (IS_WIN) winPdsLink(u); else pdsLink(u); return true; }
  if (u.protocol === 'pvb-pds:') { helperLink(raw); return true; }
  if (/^https?:$/.test(u.protocol)) {
    const boardOrigin = new URL(conf().boardUrl).origin;
    if (from === 'board' && u.origin === boardOrigin) return false;   // eigene Fenster des Boards (z. B. Druckansicht) normal öffnen
    if (from === 'vcom' && isVcom(u)) return false;
    shell.openExternal(u.href);
    return true;
  }
  if (u.protocol === 'mailto:' || u.protocol === 'tel:' || u.protocol === 'ms-outlook:') { shell.openExternal(raw); return true; }
  return false;
}

/* Wischgeste wie im Browser: waagerechtes Scrollen über den Seitenrand hinaus → zurück/vor. Nicht über Karten oder Bereichen, die selbst seitlich scrollen. */
const SWIPE_JS = `(()=>{if(window.__pvbSw)return;window.__pvbSw=1;
  let acc=0,lo=1e9,t=Date.now(),done=true,doneAt=0,dir=0,ui=null;   /* neu geladene Seite startet gesperrt: Nachschwung des letzten Wischens läuft aus, ein neuer (stärker werdender) Wisch gibt sofort frei */
  const canScroll=(el,dx)=>{for(;el&&el!==document.documentElement;el=el.parentElement){if(el.matches&&el.matches('canvas,.maplibregl-map,.leaflet-container,input,textarea,select'))return true;
    const cs=getComputedStyle(el);if(/(auto|scroll)/.test(cs.overflowX)&&el.scrollWidth>el.clientWidth+1){if(dx<0?el.scrollLeft>0:el.scrollLeft+el.clientWidth<el.scrollWidth-1)return true}}
    const d=document.scrollingElement;return d&&d.scrollWidth>d.clientWidth+1&&(dx<0?d.scrollLeft>0:d.scrollLeft+d.clientWidth<d.scrollWidth-1)};
  let ring=null,hideT=0;
  const show=(p,back,ok)=>{if(!ui||!ui.isConnected){ui=document.createElement('div');ui.style.cssText='all:initial;position:fixed;top:50%;left:0;z-index:2147483647;pointer-events:none;opacity:0;transition:opacity .12s';   /* eigene Ebene (Shadow DOM) – Seiten-CSS ändert Größe/Form nicht */
      const sh=ui.attachShadow({mode:'open'});sh.innerHTML='<style>:host{all:initial}div{box-sizing:border-box;width:64px;height:64px;margin-top:-32px;border-radius:50%;display:flex;align-items:center;justify-content:center;box-shadow:0 6px 22px rgba(0,0,0,.35);transition:background .12s,color .12s}svg{display:block;width:30px;height:30px;flex:none}</style><div><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg></div>';
      ring=sh.querySelector('div');document.documentElement.appendChild(ui)}
    ring.querySelector('svg').style.transform=back?'':'scaleX(-1)';ring.style.background=ok?'#fab90f':'rgba(20,24,30,.85)';ring.style.color=ok?'#181b20':'#fff';
    const x=12+p*40;ui.style.left=back?x+'px':(innerWidth-64-x)+'px';ui.style.opacity=p<.1?0:Math.min(1,.35+p);
    clearTimeout(hideT);hideT=setTimeout(()=>{if(ui)ui.style.opacity=0},ok?260:220)};   /* nach dem Wischen immer wieder ausblenden */
  addEventListener('pageshow',()=>{if(ui)ui.style.opacity=0;acc=0;done=true;doneAt=0;lo=1e9;dir=0;t=Date.now()});
  const end=()=>{acc=0;done=false;if(ui)ui.style.opacity=0};
  addEventListener('wheel',e=>{if(e.ctrlKey)return;const now=Date.now();const ax=Math.abs(e.deltaX);if(done)lo=Math.min(lo,ax);if(now-t>160||(done&&now-doneAt>250&&ax>lo*2+6)||(done&&dir&&ax>4&&Math.sign(e.deltaX)!==dir))end();t=now;   /* Nachschwung (abklingend) bleibt gesperrt; erst ein neuer, stärker werdender Wisch gibt frei */   /* Gegenrichtung gibt sofort frei – schnelles Vor/Zurück */
    if(done||Math.abs(e.deltaX)<=Math.abs(e.deltaY)){if(!done&&Math.abs(e.deltaY)>Math.abs(e.deltaX)*2+4)end();return}
    if(canScroll(e.target,e.deltaX)){end();return}
    acc+=e.deltaX;acc=Math.max(-150,Math.min(150,acc));const C=window.__pvbCan;if(C&&!(acc<0?C[0]:C[1])){if(ui)ui.style.opacity=0;return}   /* am Anfang/Ende des Verlaufs: kein Pfeil */
    const p=Math.min(1,Math.abs(acc)/150);show(p,acc<0,p>=1);
    if(p>=1){done=true;doneAt=now;lo=1e9;dir=Math.sign(acc);console.log('PVB-NAV:'+(acc<0?'back':'forward'))}},{passive:true,capture:true});})()`;
function openHandler(from, d) {
  const u = d.url || '';
  if (!u || u === 'about:blank' || u.startsWith('blob:') || u.startsWith('data:')) return allowChild(from);
  if (from === 'vcom' && (/tab$/.test(d.disposition || '') || /pvbtab/.test(d.features || ''))) {   // mittlere Maustaste / Strg+Klick: neuer VCOM-Unter-Tab statt eigenem Fenster
    try { if (isVcom(new URL(u))) { vcomNew(u); return { action: 'deny' }; } } catch (e) {}   // neuer Unter-Tab kommt gleich nach vorne
  }
  if (from === 'vcom') {                                  // VCOM darf eigene Fenster öffnen (Berichte usw.)
    try { if (isVcom(new URL(u))) return allowChild(from); } catch (e) {}
  }
  if (routeUrl(u, from)) return { action: 'deny' };
  return allowChild(from);
}
const allowChild = from => ({ action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, webPreferences: { partition: 'persist:' + from, contextIsolation: true, sandbox: true } } });

function navGuard(from, e, url) {
  let u; try { u = new URL(url); } catch (x) { return; }
  if (from === 'pds' && u.protocol === 'file:') { e.preventDefault(); return; }   // daneben fallen gelassene Datei: nicht als Seite öffnen
  if (u.protocol === 'pvb-pds:' || u.protocol === 'mailto:' || u.protocol === 'tel:' || u.protocol === 'ms-outlook:') { e.preventDefault(); routeUrl(url, from); return; }
  if (from === 'board' && isVcom(u)) { e.preventDefault(); openInVcom(u.href); }
}

// VCOM-Link aus dem Board: immer im selben Unter-Tab „aus dem Board“ – der erste Unter-Tab (Monitoring) bleibt unangetastet
function openInVcom(url) {
  ensureVcom();
  let t = vcomTabs.find(x => x.board);
  if (!t) {
    t = { id: ++vcomSeq, view: null, url, title: 'VCOM', board: true };
    vcomTabs.splice(1, 0, t);                                     // gleich hinter den Monitoring-Tab
    if (vcomTabs.length > 12) { const old = vcomTabs.find(x => x !== t && x !== vcomTabs[0]); if (old) vcomClose(old.id, true); }
  }
  vcomActive = t.id; vcomLoadTab(t);
  if ((t.view.webContents.getURL() || '') !== url) t.view.webContents.loadURL(url);
  saveVcomTabs(); showTab('vcom');
}

// Helfer-Links des Boards (Windows): pvb-pds://web/<base64url> und pvb-pds://open/<base64url>
function helperLink(raw) {
  const m = /^pvb-pds:\/\/(web|open)\/([A-Za-z0-9_-]+)/i.exec(raw);
  let target = '';
  if (m) { try { target = Buffer.from(m[2].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'); } catch (e) {} }
  if (m && m[1].toLowerCase() === 'web' && target) {
    try { const u = new URL(target); if (isVcom(u)) return openInVcom(u.href); } catch (e) {}
  }
  if (m && m[1].toLowerCase() === 'open' && target && winPdsOn()) { try { const t = new URL(target); if (isLocalPds(t)) return winPdsLink(t); } catch (e) {} }
  if (m && m[1].toLowerCase() === 'open' && target && pdsOn()) { try { return pdsLink(new URL(target)); } catch (e) {} }
  shell.openExternal(raw);   // Windows: den installierten Helfer machen lassen
}

// pds-Links (127.0.0.1:8090) an pds in der VM weitergeben und den pds-Tab zeigen
function pdsLink(u) {
  if (!pdsOn() || !conf().pdsLinkForward) return;
  const target = `http://${conf().vmIp}:8090${u.pathname}${u.search}`;
  const req = http.get(target, { timeout: 5000 }, res => { res.resume(); });
  req.on('timeout', () => req.destroy());
  req.on('error', () => { pds.msg = 'pds in der VM hat den Link nicht angenommen (Weiterleitung Port 8090 eingerichtet?)'; sendState(); });
  showTab('pds');
}

// Das Board ruft pds-Links per fetch() im Hintergrund auf – hier abfangen (nur Board-Tab)
function installBoardProtocol() {
  const ses = session.fromPartition('persist:board');
  ses.protocol.handle('http', async req => {
    let u; try { u = new URL(req.url); } catch (e) { return net.fetch(req, { bypassCustomProtocolHandlers: true }); }
    if (isLocalPds(u) && pdsOn()) { pdsLink(u); return new Response('', { status: 204 }); }
    if (isLocalPds(u) && winPdsOn()) { winPdsLink(u); return new Response('', { status: 204 }); }
    return net.fetch(req, { bypassCustomProtocolHandlers: true });
  });
}

/* ---------------- Kontextmenü (Kopieren/Einfügen) ---------------- */
function contextMenu(wc, p) {
  const t = [];
  if (p.isEditable) t.push({ role: 'cut', label: 'Ausschneiden' }, { role: 'copy', label: 'Kopieren' }, { role: 'paste', label: 'Einfügen' }, { type: 'separator' }, { role: 'selectAll', label: 'Alles auswählen' });
  else if (p.selectionText) t.push({ role: 'copy', label: 'Kopieren' });
  if (p.linkURL && /^https?:/.test(p.linkURL)) t.push({ label: 'Link im Browser öffnen', click: () => shell.openExternal(p.linkURL) });
  if (t.length) Menu.buildFromTemplate(t).popup({ window: win });
}

/* ---------------- pds: VM starten, Guacamole anmelden ---------------- */
function setPds(phase, msg = '', secs = 0) { pds.phase = phase; pds.msg = msg; pds.secs = secs; layout(); }

async function pdsBoot() {
  if (!pdsOn() || pds.booting) return;
  pds.booting = true;
  try {
    setPds('check', 'Proxmox wird gefragt …');
    let st;
    try { st = await pve.vmStatus(); }
    catch (e) {
      if (e.code === 'UNREACH') { pds.managed = false; return setPds('unreachable', 'Proxmox ist nicht erreichbar. Der pds-Tab funktioniert nur zu Hause im Heimnetz.\n\n' + e.message); }
      if (e.code === 'NOCFG') return setPds('nocfg', 'Bitte in den Einstellungen den Proxmox-Token und das Guacamole-Passwort eintragen.');
      return setPds('error', e.message);
    }
    pds.managed = true;
    if (st !== 'running') { setPds('starting', 'Die pds-VM wird gestartet …'); await pve.vmStart(); }
    const ok = await pve.waitRdp(240000, s => setPds('waitrdp', 'Die VM läuft, Windows wird hochgefahren.', s));
    if (!ok) return setPds('error', 'Die VM ist gestartet, aber Windows meldet sich nicht (Remote Desktop nicht erreichbar).');
    setPds('login', 'pds wird verbunden …');
    const url = await pve.guacClientUrl();
    if (!views.pds) { views.pds = makeView('pds'); installPdsDownloads(); }
    await views.pds.webContents.loadURL(url);
    setPds('ready');
    pdsReadyNote();
  } catch (e) {
    setPds('error', e.message || String(e));
  } finally { pds.booting = false; }
}

// Verbindung zur VM getrennt (z. B. nach dem Ruhezustand des Mac): mit Ladebildschirm neu verbinden
const reconn = { busy: false, tries: 0 };
async function pdsReconnect(why) {
  if (!pdsOn() || reconn.busy || pds.booting || !views.pds) return;
  if (quitting || countdown || !['ready', 'reconnect'].includes(pds.phase)) return;   // beim Beenden trennt die App selbst – dann nicht neu verbinden
  reconn.busy = true;
  log('pds: neu verbinden –', why || '');
  let retry = false;
  try {
    setPds('reconnect', 'Die Verbindung zur pds-VM war unterbrochen und wird wiederhergestellt …');
    const st = await pve.vmStatus().catch(() => null);
    if (st && st !== 'running') { reconn.busy = false; reconn.tries = 0; return pdsBoot(); }   // VM ist aus: ganz normal starten
    if (!(await pve.waitRdp(5000))) {                       // VM startet gerade neu (z. B. Neustart im Proxmox): auf Windows warten statt Guacamole ins Leere laden
      views.pds.webContents.loadURL('about:blank').catch(() => {});
      const ok = await pve.waitRdp(300000, s => setPds('reconnect', 'Die pds-VM startet neu – Windows wird hochgefahren …', s));
      if (!ok) throw new Error('Windows in der VM meldet sich nicht');
      await sleep(8000);                                    // Anmeldedienste von Windows kurz anlaufen lassen
    }
    const url = await pve.guacClientUrl();
    pds.reconnecting = true;
    await views.pds.webContents.loadURL('about:blank').catch(() => {});   // neu laden erzwingen (nur der Teil nach # wäre sonst gleich)
    await views.pds.webContents.loadURL(url);
    reconn.tries = 0;
    setPds('ready');
  } catch (e) {
    if (++reconn.tries <= 5) { retry = true; pds.msg = 'Noch keine Verbindung – neuer Versuch gleich …'; sendState(); }
    else { reconn.tries = 0; setPds('error', 'Die Verbindung zu pds ließ sich nicht wiederherstellen: ' + (e.message || e)); }
  } finally { reconn.busy = false; }
  if (retry) setTimeout(() => { if (pds.phase === 'reconnect') pdsReconnect('neuer Versuch'); }, 4000 * reconn.tries);
}
function injectDisc() {
  const wc = views.pds?.webContents; if (!wc || !/#\/client\//.test(wc.getURL())) return;
  wc.executeJavaScript(`(function(){
    if(window.__pvbDisc)return;window.__pvbDisc=1;var sent=0;
    setInterval(function(){
      if(sent)return;
      var ns=[].slice.call(document.querySelectorAll('.notification')).filter(function(n){return n.offsetParent!==null});
      if(ns.some(function(n){return /getrennt|disconnected|unterbrochen|verbindung verloren|connection (lost|closed)|neu verbinden|reconnect/i.test(n.textContent||'')})){sent=1;console.log('PVB-DISC')}
    },1500);
  })()`).catch(() => {});
}

// Guacamole-Sitzung abgelaufen? Dann neu anmelden
async function guacCheck() {
  const wc = views.pds?.webContents; if (!wc) return;
  try {
    const login = await wc.executeJavaScript("!!document.querySelector('.login-ui') && getComputedStyle(document.querySelector('.login-ui')).display!=='none'");
    if (login || !/#\/client\//.test(wc.getURL())) { const url = await pve.guacClientUrl(); wc.loadURL(url); }
  } catch (e) {}
}

// VCOM-Anmeldung vorausfüllen (nur auf Seiten von meteocontrol, nur ausfüllen – nicht absenden)
function vcomFill(wc) {
  if (!wc || wc.isDestroyed()) return;
  let u; try { u = new URL(wc.getURL()); } catch (e) { return; }
  if (u.protocol !== 'https:' || !isVcom(u)) return;
  const user = conf().vcomUser || '', pw = cfg.getSecret('vcomPassword');
  if (!user && !pw) return;
  const auto = !!conf().vcomAutoLogin;
  wc.executeJavaScript(`(function(U,P,AUTO){
    if(!/(^|\\.)meteocontrol\\.(de|com)$/i.test(location.hostname))return;
    var set=function(el,v){if(!el||!v||el.value)return;var d=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value');d.set.call(el,v);el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}))};
    var vis=function(el){return el&&el.offsetParent!==null&&!el.disabled&&!el.readOnly};
    // nur in der Anmeldung: Passwortfeld sichtbar, oder ein Feld „Benutzername“ (VCOM fragt in zwei Schritten: erst Name + Weiter, dann Passwort)
    var USR=/user|benutzer|login|e-?mail|anmelde/i;
    var label=function(x){var t=[x.name,x.id,x.autocomplete,x.placeholder,x.getAttribute('aria-label')];if(x.id){var l=document.querySelector('label[for="'+x.id+'"]');if(l)t.push(l.textContent)}var lb=x.closest('label');if(lb)t.push(lb.textContent);return t.join(' ')};
    var press=function(scope,key){var last=+(sessionStorage.getItem(key)||0);if(Date.now()-last<60000)return;sessionStorage.setItem(key,String(Date.now()));   // je Schritt höchstens einmal pro Minute – kein Endlos-Versuch
      setTimeout(function(){var b=[].slice.call(scope.querySelectorAll('button,input[type=submit]')).filter(vis).filter(function(x){return /anmelden|login|log in|sign in|weiter|next|continue|fortfahren/i.test(x.textContent||x.value||'')})[0]||scope.querySelector('button[type=submit],input[type=submit]');
        var f=scope.tagName==='FORM'?scope:null;if(b)b.click();else if(f&&f.requestSubmit)f.requestSubmit();},400)};
    var fill=function(){var pw=[].slice.call(document.querySelectorAll('input[type=password]')).filter(vis)[0];
      var texts=[].slice.call(document.querySelectorAll('input[type=text],input[type=email],input:not([type])')).filter(vis);
      if(!pw){                                                                     // Schritt 1: nur Benutzername
        if(texts.length>2)return false;
        var u1=texts.filter(function(x){return USR.test(label(x))})[0];if(!u1)return false;
        set(u1,U);
        if(AUTO&&u1.value)press(u1.form||u1.closest('form')||document,'pvbVcomAuto1');
        return false};                                                              // weiter beobachten – gleich kommt das Passwortfeld
      var scope=pw.form||pw.closest('form,[class*=login i],[id*=login i],[class*=auth i]')||document;
      var cand=[].slice.call(scope.querySelectorAll('input[autocomplete=username],input[type=email],input[name*=user i],input[id*=user i],input[name*=login i],input[name*=mail i],input[type=text]')).filter(vis).filter(function(x){return x!==pw});
      var us=cand[0];
      if(!us){var all=[].slice.call(scope.querySelectorAll('input')).filter(vis);var i=all.indexOf(pw);if(i>0&&/^(text|email|)$/.test(all[i-1].type||''))us=all[i-1]}
      if(us)set(us,U);set(pw,P);
      if(AUTO&&pw.value&&(!us||us.value))press(scope,'pvbVcomAuto2');
      return true};
    if(fill())return;var n=0,mo=new MutationObserver(function(){if(fill()||++n>200)mo.disconnect()});
    mo.observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['type','style','class']});setTimeout(function(){mo.disconnect()},30000);
  })(${JSON.stringify(user)},${JSON.stringify(pw)},${auto})`).catch(() => {});
}

// Im pds-Tab „pds wird gestartet …“ zeigen, bis pds offen und maximiert ist.
// Mit Helfer in der VM fragt die App ihn (waitPdsWindow); ohne Helfer reicht als Notlösung „etwas ist im Bild“.
function injectWait() {
  const wc = views.pds?.webContents; if (!wc || !/#\/client\//.test(wc.getURL())) return;
  const helper = !!conf().pdsHelperSeen;
  const re = pds.reconnecting; pds.reconnecting = false;
  const H = re ? 'pds wird neu verbunden' : 'pds wird gestartet', T = re ? 'Die Verbindung war unterbrochen – pds ist gleich wieder da …' : 'pds öffnet sich und wird auf volle Größe gebracht …';
  wc.executeJavaScript(`(function(){
    if(document.getElementById('pvb-wait'))return;
    window.__pvbHelper=${helper};
    var o=document.createElement('div');o.id='pvb-wait';
    o.style.cssText='position:fixed;inset:0;z-index:2147483646;background:#0e1828;color:#e8edf4;display:flex;align-items:center;justify-content:center;font:13px/1.45 -apple-system,BlinkMacSystemFont,Segoe UI,sans-serif';
    o.innerHTML='<div style="text-align:center"><div style="width:34px;height:34px;border-radius:50%;border:3px solid rgba(255,255,255,.15);border-top-color:#efbd30;margin:0 auto;animation:pvbr 1s linear infinite"></div><div style="font-size:17px;font-weight:600;margin:14px 0 6px">${H}</div><div id="pvb-wait-t" style="color:#9fb0c4">${T}</div><div id="pvb-wait-x" style="margin-top:22px;color:#6f86a6;font-size:12px;text-decoration:underline;cursor:pointer">Ladebildschirm ausblenden</div></div><style>@keyframes pvbr{to{transform:rotate(360deg)}}</style>';
    document.documentElement.appendChild(o);
    var t0=Date.now(),probe=document.createElement('canvas');probe.width=64;probe.height=40;var pc=probe.getContext('2d',{willReadFrequently:true});
    var done=function(){clearInterval(iv);o.remove()};
    window.__pvbWaitDone=done;var hx=document.getElementById('pvb-wait-x');if(hx)hx.onclick=done;window.__pvbWaitText=function(t){var x=document.getElementById('pvb-wait-t');if(x)x.textContent=t};
    var iv=setInterval(function(){
      if(Date.now()-t0>90000)return done();
      var ns=[].slice.call(document.querySelectorAll('.notification')).filter(function(n){return n.offsetParent!==null});
      if(ns.some(function(n){return /error/i.test(n.className)||n.querySelector('button')||/fehler|getrennt|beendet|neuverbindung|error|disconnect/i.test(n.textContent||'')}))return done();   // nur echte Fehlermeldungen von Guacamole zeigen, nicht „Verbinde …“
      var cs=[].slice.call(document.querySelectorAll('.display canvas, .main canvas'));if(!cs.length)return;
      pc.clearRect(0,0,64,40);
      var W=Math.max.apply(null,cs.map(function(c){return c.width}))||1,H=Math.max.apply(null,cs.map(function(c){return c.height}))||1;
      cs.forEach(function(c){try{pc.drawImage(c,0,0,c.width*64/W,c.height*40/H)}catch(e){}});
      var d;try{d=pc.getImageData(0,0,64,40).data}catch(e){return done()}
      var hit=0;for(var i=0;i<d.length;i+=4){if(d[i+3]>0&&(d[i]>24||d[i+1]>24||d[i+2]>24))hit++}
      if(hit>40&&!window.__pvbHelper)setTimeout(done,600);   // ohne Helfer: ein Fenster ist sichtbar
    },1000);
  })()`).catch(() => {});
  waitPdsWindow();
}

// Sperrfläche über dem Minimieren-Knopf von pds (minimiert ließe es sich nicht zurückholen)
function injectCover() {
  const wc = views.pds?.webContents; if (!wc) return;
  const m = conf().minCover;
  const css = `position:fixed;top:0;right:${+m.right || 0}px;width:${+m.width || 0}px;height:${+m.height || 0}px;z-index:2147483647;cursor:not-allowed;background:${m.visible ? 'rgba(220,40,40,.45)' : 'transparent'}`;
  wc.executeJavaScript(`(function(){var d=document.getElementById('pvb-mincover');if(!d){d=document.createElement('div');d.id='pvb-mincover';d.title='Minimieren ist im pds-Tab abgeschaltet – einfach zum Board-Tab wechseln';['mousedown','mouseup','click','dblclick','pointerdown','pointerup'].forEach(function(t){d.addEventListener(t,function(e){e.stopPropagation();e.preventDefault()},true)});document.documentElement.appendChild(d)}d.style.cssText=${JSON.stringify(css)};})()`).catch(() => {});
}

/* ---------------- pds-Helfer in der VM (Port 8091): pds maximieren, Explorer öffnen ---------------- */
const HELPER_PORT = 8091;
const sleep = ms => new Promise(r => setTimeout(r, ms));
function helperReq(p, timeout = 3000) {
  return new Promise(res => {
    const req = http.get(`http://${conf().vmIp}:${HELPER_PORT}/${p}`, { timeout }, r => {
      let b = ''; r.setEncoding('utf8');
      r.on('data', c => { if (b.length < 65536) b += c; });
      r.on('end', () => { try { res(JSON.parse(b)); } catch (e) { res(r.statusCode === 200 ? {} : null); } });
    });
    req.on('timeout', () => req.destroy());
    req.on('error', () => res(null));
  });
}
let tmpT = null;
function pdsNote(t, ms = 6000) { pds.tmp = t; sendState(); clearTimeout(tmpT); tmpT = setTimeout(() => { pds.tmp = ''; sendState(); }, ms); }
const HERR = {
  noablage: 'Die Board-Ablage B: ist nicht verbunden – in der Guacamole-Verbindung „PDS“ muss das Laufwerk „Board“ aktiv sein.',
  nofolder: 'Der Ordner wurde in der VM nicht gefunden.',
  badname: 'Der Dateiname passt nicht für die Board-Ablage.',
  nofiles: 'Das Dateifenster fehlt in der VM – bitte C:\\PDS-Start\\pvb-dateien.ps1 anlegen.',
  unknown: 'Der pds-Helfer kennt diesen Befehl nicht – bitte pvb-helfer.ps1 aktualisieren.'
};
const NOHELP = 'Der pds-Helfer in der VM antwortet nicht (pds-start.vbs und pvb-helfer.ps1 eingerichtet? Firewall-Regel Port 8091?)';

// Ladefenster erst entfernen, wenn der Helfer meldet: pds-Fenster ist da und maximiert
let waitRun = 0;
async function waitPdsWindow() {
  const run = ++waitRun, t0 = Date.now();
  let noHelper = 0, last = '';
  const done = (wc, note) => { wc.executeJavaScript('window.__pvbWaitDone&&window.__pvbWaitDone()').catch(() => {}); if (note) pdsNote(note, 15000); };
  while (run === waitRun) {
    const wc = views.pds?.webContents; if (!wc || wc.isDestroyed()) return;
    const el = Math.round((Date.now() - t0) / 1000);
    const st = await helperReq('status', 2500);
    if (run !== waitRun || wc.isDestroyed()) return;
    let txt;
    if (st && st.helper) {
      noHelper = 0;
      if (!conf().pdsHelperSeen) cfg.save({ pdsHelperSeen: true });
      if (st.ready) {
        await sleep(400); done(wc, st.login && st.login.state === 'failed' && st.login.err ? st.login.err : '');
        return;
      }
      const lg = st.login || {}, lgs = ['wait', 'typing', 'sent'].includes(lg.state);
      txt = (lgs ? 'pds meldet sich an …' : st.pds ? 'pds wird auf volle Größe gebracht …' : 'pds öffnet sich …') + ` (${el} s · Helfer ${st.version || '?'}${lg.state ? ' · Anmeldung: ' + lg.state : ''})`;
      const key = (st.pds ? 'p' : '-') + (lg.state || '');
      if (key !== last) { last = key; log('pds-Start:', el + ' s', 'Helfer', st.version, 'pds offen:', !!st.pds, 'fertig:', !!st.ready, 'Anmeldung:', lg.state || '-', lg.err || ''); }
    } else {
      noHelper++;
      txt = noHelper > 8 ? `Der Helfer in der VM antwortet nicht (${el} s) – pds selbst öffnet sich trotzdem` : 'pds öffnet sich …';
      if (noHelper === 9) log('pds-Start: Helfer antwortet nicht');
    }
    if (el >= 60) {                                    // nicht ewig warten: Ladebildschirm weg, damit man sieht, was in der VM los ist
      log('pds-Start: nach 60 s ohne „fertig“ – Ladebildschirm ausgeblendet');
      done(wc, st && st.helper ? 'pds ist nach 60 Sekunden noch nicht fertig – ' + (st.pds ? 'das Fenster ist offen, aber nicht auf voller Größe oder noch bei der Anmeldung.' : 'der Helfer sieht kein pds-Fenster.') + ' Ladebildschirm ausgeblendet.' : 'Der Helfer in der VM antwortet nicht – Ladebildschirm ausgeblendet.');
      return;
    }
    wc.executeJavaScript(`window.__pvbHelper=true;window.__pvbWaitText&&window.__pvbWaitText(${JSON.stringify(txt)})`).catch(() => {});
    await sleep(1000);
  }
}

// Menü „Dateien“ im pds-Tab
function pdsFilesMenu(x, y) {
  const go = p => async () => {
    const r = await helperReq(p, 8000);
    if (!r) pdsNote(NOHELP, 10000);
    else if (r.error) pdsNote(HERR[r.error] || r.error, 9000);
    views.pds?.webContents.focus();
  };
  Menu.buildFromTemplate([
    { label: 'Dateifenster neben pds öffnen', enabled: false },
    { label: 'Vom Mac (B:)', click: go('explorer?f=ablage') },
    { label: 'An den Mac senden (B:\\Download)', click: go('explorer?f=mac') },
    { type: 'separator' },
    { label: 'Dokumente der VM', click: go('explorer?f=dokumente') },
    { label: 'Downloads der VM', click: go('explorer?f=downloads') },
    { label: 'Desktop der VM', click: go('explorer?f=desktop') },
    { type: 'separator' },
    { label: 'Dateifenster schließen', click: go('explorer-close') },
    { label: 'pds auf volle Größe bringen', click: go('max') },
    { type: 'separator' },
    { label: 'Empfangene Dateien im Finder zeigen', click: () => { const d = fileDir(); try { fs.mkdirSync(d, { recursive: true }); } catch (e) {} shell.openPath(d); } }
  ]).popup({ window: win, x: Math.round(x), y: Math.round(y) });
}

// Ablagefläche im pds-Tab, wenn eine Datei vom Mac darübergezogen wird. Das Hochladen nach B:\ macht Guacamole selbst.
function injectDrop() {
  const wc = views.pds?.webContents; if (!wc) return;
  wc.executeJavaScript(`(function(){
    if(window.__pvbDrop)return;window.__pvbDrop=1;
    var o=document.createElement('div');o.id='pvb-drop';
    o.style.cssText='position:fixed;inset:0;z-index:2147483645;pointer-events:none;display:none;align-items:center;justify-content:center;background:rgba(19,34,59,.84);color:#e8edf4;font:13px/1.45 -apple-system,BlinkMacSystemFont,Segoe UI,sans-serif';
    o.innerHTML='<div style="border:2px dashed #efbd30;border-radius:14px;padding:30px 44px;text-align:center"><svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="#efbd30" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg><div style="font-size:17px;font-weight:600;margin:10px 0 4px">In die Board-Ablage legen</div><div style="color:#9fb0c4">Landet in B:\\\\ – der Explorer öffnet sich dort mit der Datei markiert</div></div>';
    document.documentElement.appendChild(o);
    var n=0,files=function(e){return e.dataTransfer&&[].indexOf.call(e.dataTransfer.types||[],'Files')>=0};
    var show=function(v){if(!v)n=0;o.style.display=v?'flex':'none'};
    window.addEventListener('dragenter',function(e){if(files(e)){n++;show(1)}},true);
    window.addEventListener('dragleave',function(e){if(files(e)){n--;if(n<=0)show(0)}},true);
    window.addEventListener('dragend',function(){show(0)},true);
    window.addEventListener('drop',function(e){show(0);try{var f=[].map.call(e.dataTransfer.files||[],function(x){return {name:x.name,size:x.size}});if(f.length)console.log('PVB-DROP:'+JSON.stringify(f))}catch(x){}},true);
    var css=document.createElement('style');css.textContent='#file-transfer-dialog,guac-file-transfer-manager,.transfer-manager{display:none!important}';document.documentElement.appendChild(css);
    window.__pvbUp=function(d){
      var t=document.getElementById('pvb-up');
      if(!t){t=document.createElement('div');t.id='pvb-up';t.style.cssText='position:fixed;right:18px;bottom:18px;z-index:2147483646;width:340px;pointer-events:none;background:#2d323a;border:1px solid #414852;border-radius:14px;box-shadow:0 14px 40px rgba(0,0,0,.45);color:#eef0f3;font:13px/1.45 -apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;padding:12px 14px 13px;transition:opacity .35s';document.documentElement.appendChild(t)}
      clearTimeout(window.__pvbUpT);t.style.opacity='1';
      var esc=function(s){return String(s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})};
      var all=d.items.every(function(i){return i.done}),lost=d.items.some(function(i){return i.lost});
      var ic=all&&!lost?'<path d="M5 12.5l4.5 4.5L19 7.5"/>':'<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>';
      var h='<div style="display:flex;align-items:center;gap:9px;margin-bottom:9px"><span style="width:26px;height:26px;border-radius:8px;display:grid;place-items:center;background:'+(all&&!lost?'rgba(76,195,138,.16)':'rgba(250,185,15,.14)')+'"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="'+(all&&!lost?'#4cc38a':'#fab90f')+'" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">'+ic+'</svg></span><b style="font-size:13.5px">'+(all?(lost?'Nicht alles ist angekommen':'In der Board-Ablage'):'Wird in die Board-Ablage geladen')+'</b></div>';
      d.items.forEach(function(i){var p=i.done&&!i.lost?100:Math.min(99,Math.round(i.pct||0));
        h+='<div style="margin:0 0 8px"><div style="display:flex;justify-content:space-between;gap:10px;font-size:12.5px"><span style="overflow:hidden;white-space:nowrap;text-overflow:ellipsis">'+esc(i.name)+'</span><span style="color:'+(i.lost?'#f08a80':i.done?'#4cc38a':'#aeb6c0')+';flex:none">'+(i.lost?'fehlt':i.done?'fertig':p+' %')+'</span></div><div style="height:4px;border-radius:3px;background:#414852;margin-top:5px;overflow:hidden"><div style="height:100%;width:'+p+'%;border-radius:3px;background:'+(i.lost?'#f08a80':i.done?'#4cc38a':'#fab90f')+';transition:width .4s"></div></div></div>'});
      if(all&&!lost)h+='<div style="color:#aeb6c0;font-size:12px;margin-top:2px">Liegt in B:\\\\ und ist im Dateifenster markiert</div>';
      t.innerHTML=h;
      if(all)window.__pvbUpT=setTimeout(function(){t.style.opacity='0';setTimeout(function(){t.remove()},400)},5000);
    };
    window.addEventListener('dragover',function(e){if(files(e)&&!e.defaultPrevented)e.preventDefault()},false);
    window.addEventListener('drop',function(e){if(!e.defaultPrevented)e.preventDefault()},false);
  })()`).catch(() => {});
}

// Dateien vom Mac: Helfer wartet, bis sie in B:\ liegen; Fortschritt als eigene Karte unten rechts im pds-Tab
let upRun = 0;
async function pdsDropped(list) {
  const files = (Array.isArray(list) ? list : []).map(x => typeof x === 'string' ? { name: x, size: 0 } : { name: String(x?.name || ''), size: +x?.size || 0 }).filter(x => x.name);
  if (!files.length) return;
  for (const f of files) {
    const r = await helperReq('select?name=' + encodeURIComponent(f.name) + '&size=' + f.size);
    if (!r) return pdsNote(NOHELP, 10000);
    if (r.error) return pdsNote(HERR[r.error] || r.error, 9000);
  }
  const run = ++upRun, t0 = Date.now();
  const show = items => views.pds?.webContents.executeJavaScript(`window.__pvbUp&&window.__pvbUp(${JSON.stringify({ items })})`).catch(() => {});
  show(files.map(f => ({ name: f.name, pct: 0 })));
  while (run === upRun && Date.now() - t0 < 30 * 60000) {
    await sleep(700);
    const r = await helperReq('pending', 2500);
    if (!r || run !== upRun) continue;
    const got = Array.isArray(r.items) ? r.items : (r.items ? [r.items] : []);
    const items = files.map(f => {
      const g = got.find(x => x.name === f.name);
      if (!g) return { name: f.name, done: true, lost: false };          // schon aus der Liste des Helfers gefallen = längst fertig
      return { name: f.name, done: !!g.done, lost: !!g.lost, pct: f.size ? (+g.size || 0) * 100 / f.size : 0 };
    });
    show(items);
    if (items.every(i => i.done)) return;
  }
}

// Dateien, die in pds bzw. im Explorer nach B:\Download gelegt werden, schickt Guacamole als Download – hier ohne Nachfrage speichern
function fileDir() {
  const d = String(conf().pdsFileDir || '').trim();
  return d ? d.replace(/^~(?=$|\/)/, app.getPath('home')) : app.getPath('downloads');
}
function freeName(dir, name) {
  name = String(name || 'datei').replace(/[\/\\:*?"<>|\u0000-\u001f]/g, '_').slice(0, 180) || 'datei';
  const ext = path.extname(name), base = name.slice(0, name.length - ext.length);
  let p = path.join(dir, name), i = 1;
  while (fs.existsSync(p)) p = path.join(dir, `${base} (${++i})${ext}`);
  return p;
}
let dlInstalled = false;
const dragIcons = new Map();
function dragIcon(p) {
  const img = dragIcons.get(p); if (img) return img;
  const b = Buffer.alloc(32 * 32 * 4);                         // Notlösung: gelbes Quadrat (startDrag braucht ein Bild)
  for (let i = 0; i < b.length; i += 4) { b[i] = 0x1c; b[i + 1] = 0xaa; b[i + 2] = 0xf0; b[i + 3] = 0xff; }
  return nativeImage.createFromBitmap(b, { width: 32, height: 32 });
}
function installPdsDownloads() {
  if (dlInstalled) return; dlInstalled = true;
  session.fromPartition('persist:pds').on('will-download', (_e, item) => {
    const dir = fileDir();
    try { fs.mkdirSync(dir, { recursive: true }); } catch (e) {}
    const p = freeName(dir, item.getFilename());
    item.setSavePath(p);
    item.once('done', (_e2, state) => {
      if (state !== 'completed') return pdsNote('Datei aus pds konnte nicht gespeichert werden: ' + path.basename(p), 10000);
      app.getFileIcon(p, { size: 'normal' }).then(img => { if (img && !img.isEmpty()) dragIcons.set(p, img); }).catch(() => {});
      notify.show({
        key: 'file:' + p, file: p, level: 'info', head: 'Datei aus pds', title: path.basename(p),
        sub: 'Gespeichert in ' + dir.replace(app.getPath('home'), '~'), ttl: 25000,
        btns: [{ a: 'finder', t: 'Im Finder zeigen', pri: true }, { a: 'openfile', t: 'Öffnen' }, { a: 'later', t: 'OK' }]
      });
    });
  });
}

/* ---------------- Beenden: VM nach Wartezeit herunterfahren ---------------- */
async function askQuit() {
  const mins = Math.max(0, Math.round(+conf().shutdownDelayMin || 0));
  const detail = (pds.used ? 'pds ist noch geöffnet. Nicht gespeicherte Eingaben in pds gehen beim Herunterfahren verloren.\n\n' : '') +
    (mins ? `Die pds-VM wird in ${mins} Minute${mins === 1 ? '' : 'n'} heruntergefahren. Öffnest du PV-Board vorher wieder, bleibt sie an.` : 'Die pds-VM wird jetzt heruntergefahren.');
  const r = await dialog.showMessageBox(win, {
    type: 'question', title: 'PV-Board beenden', message: 'PV-Board beenden?', detail,
    buttons: ['Beenden', 'Beenden, VM laufen lassen', 'Abbrechen'], defaultId: 0, cancelId: 2, noLink: true
  });
  if (r.response === 2) return;
  if (r.response === 1) { quitting = true; app.quit(); return; }
  await pdsCloseFirst();
  startCountdown(mins);
}

// vor dem Herunterfahren der VM pds sauber beenden – sonst fragt pds beim nächsten Start nach dem „letzten Benutzer“
async function pdsCloseFirst() {
  if (!pdsOn() || pds.phase !== 'ready' || !views.pds) return;
  pds.tmp = 'pds wird beendet …';
  if (active !== 'pds') { showTab('pds'); await sleep(1500); }   // die VM-Sitzung nimmt Tastendrücke erst an, wenn der pds-Tab zu sehen war
  sendState();
  const r = await helperReq('pds-close', 25000);
  pds.tmp = ''; sendState();
  log('pds vor dem Herunterfahren beenden:', r ? (r.ok ? (r.open === false ? 'war nicht offen' : 'beendet') : 'nicht beendet') : 'Helfer antwortet nicht');
}
function startCountdown(mins) {
  pds.used = false; setPds('off');                                // zuerst: sonst hält die Neu-verbinden-Automatik das Trennen für einen Abbruch
  if (views.pds) views.pds.webContents.loadURL('about:blank');   // Guacamole-Verbindung trennen
  if (!mins) return shutdownAndQuit();
  win.hide();
  if (IS_MAC) app.dock.hide();                                    // App wirkt beendet: kein Dock-Symbol, kein Cmd+Tab – öffnet man sie wieder, bleibt die VM an
  log('Beenden: VM wird in', mins, 'Minuten heruntergefahren');
  const until = Date.now() + mins * 60000;
  const tick = () => { const left = Math.ceil((until - Date.now()) / 60000); if (IS_MAC) app.dock.setBadge(left > 0 ? String(left) : ''); };
  tick();
  countdown = { until, tick: setInterval(tick, 15000), timer: setTimeout(shutdownAndQuit, mins * 60000) };
}

function cancelCountdown() {
  if (!countdown) return false;
  clearTimeout(countdown.timer); clearInterval(countdown.tick); countdown = null;
  log('Wieder geöffnet: VM bleibt an');
  if (IS_MAC) { app.dock.show(); app.dock.setBadge(''); }
  applyBadge();
  win.show();
  pdsBoot();
  return true;
}

async function shutdownAndQuit() {
  if (countdown) { clearTimeout(countdown.timer); clearInterval(countdown.tick); countdown = null; }
  if (IS_MAC) app.dock.setBadge('');
  try { await pve.vmShutdown(); } catch (e) {}
  quitting = true;
  app.quit();
}

/* ---------------- Alarme aus dem Board: eigene Mitteilungen und Zahl am Dock-Symbol ---------------- */
let almKnown = null;           // Map Alarm-ID → true (nach erster Meldung)
const almStageOf = new Map();  // Gruppe → Stufe
let okKnown = null;            // Alarm-IDs, die schon als „wieder in Ordnung“ bekannt sind
const stormKnown = new Set();  // Gruppe|Gewittertext, schon gemeldet
let almUrgent = 0, almOffDay = false, lastReport = null, fetchWarned = false;
const appStart = Date.now();
setInterval(() => applyBadge(), 60000);          // Zeitraum für die Dock-Zahl auch ohne neue Meldung beachten
const dayStr = (d = new Date()) => d.toLocaleDateString('sv-SE');
const durTxt = ms => { const h = ms / 36e5; return h < 1 ? Math.max(1, Math.round(ms / 6e4)) + ' Min.' : h < 36 ? Math.round(h) + ' Std.' : Math.round(h / 24) + ' Tage'; };
const sinceTxt = t => { if (!t) return ''; const d = new Date(t); return (d.toDateString() === new Date().toDateString() ? 'heute ' : d.toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' }) + ' ') + d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }); };
const typeTxt = g => g.data ? 'Datenausfall' : 'WR-Ausfall';

ipcMain.on('board-alarms', (_e, d) => {
  const L = Array.isArray(d?.list) ? d.list : [], OK = Array.isArray(d?.ok) ? d.ok : [];
  almUrgent = L.filter(g => g.stage === 'pflicht').length;
  almOffDay = !!d?.offDay;
  lastReport = { L, OK, fetch: d?.fetch || null, at: Date.now() };
  applyBadge();
  const first = !almKnown;
  if (first) almKnown = new Map();
  const events = [];
  for (const g of L) {
    const fresh = (g.ids || []).filter(id => !almKnown.has(id));
    const was = almStageOf.get(g.key);
    if (!first && fresh.length) events.push({ kind: 'new', g });
    else if (!first && was === 'beob' && g.stage === 'pflicht') events.push({ kind: 'urgent', g });
    for (const id of g.ids || []) almKnown.set(id, true);
    almStageOf.set(g.key, g.stage);
    if (g.storm) { const k = g.key + '|' + g.storm; if (!stormKnown.has(k)) { stormKnown.add(k); if (!first) events.push({ kind: 'storm', g }); } }
  }
  const okFirst = !okKnown;
  if (okFirst) okKnown = new Set();
  for (const g of OK) {
    if (!okFirst && (g.ids || []).some(id => !okKnown.has(id))) events.push({ kind: 'ok', g });
    for (const id of g.ids || []) okKnown.add(id);
  }
  const n = conf().notify || {};
  if (!n.enabled || !quietOk(n, almOffDay)) return;
  morningCheck(n); staleCheck(n, L); fetchCheck(n, lastReport.fetch);
  if (!events.length) return;
  if (win && win.isVisible() && win.isFocused() && active === 'board') return;   // Board ist sichtbar – keine Mitteilung nötig
  for (const ev of events) {
    const g = ev.g, urgent = g.stage === 'pflicht';
    if ((ev.kind === 'new' && n.newOutage === false) || (ev.kind === 'urgent' && n.urgent === false) || (ev.kind === 'ok' && n.ok === false) || (ev.kind === 'storm' && n.storm === false)) continue;
    if (ev.kind === 'ok') {
      const dur = g.at && g.since ? ' · Ausfall dauerte ' + durTxt(g.at - g.since) : '';
      notify.show({ key: g.key, level: 'ok', head: 'Wieder in Ordnung', title: g.anlage, sub: (g.what || 'läuft wieder') + dur,
        row: { anlage: g.anlage, sub: (g.what || 'läuft wieder') + dur }, btns: [{ a: 'open', t: 'Im Board ansehen', pri: true }, { a: 'later', t: 'OK' }] });
      continue;
    }
    if (ev.kind === 'storm') {
      notify.show({ key: g.key + '|wx', level: 'beobachten', head: 'Gewitter gemeldet', title: 'Gewitter · ' + g.anlage, sub: g.storm + ' · ' + typeTxt(g),
        row: { anlage: g.anlage, sub: 'Gewitter: ' + g.storm } });
      continue;
    }
    const what = g.data ? '' : (g.what || g.title), st = sinceTxt(g.since);
    notify.show({
      key: g.key, level: urgent ? 'dringend' : 'beobachten',
      head: ev.kind === 'urgent' ? 'Jetzt dringend' : urgent ? 'Dringend' : 'Neuer Ausfall',
      title: typeTxt(g) + ' · ' + g.anlage,
      sub: [what, st ? 'seit ' + st : ''].filter(Boolean).join(' · '),
      row: { anlage: g.anlage, sub: [typeTxt(g) + (what ? ' · ' + what : ''), urgent ? 'dringend' : 'beobachten'].join(' · ') }
    });
  }
});

// pds-VM bereit: einmal pro Start, wenn du gerade woanders bist
let pdsNoted = false;
function pdsReadyNote() {
  if (pdsNoted) return; pdsNoted = true;
  const n = conf().notify || {};
  if (!n.enabled || n.pds === false || Date.now() - appStart < 20000) return;   // beim Start zeigt das schon der Startcheck
  if (win && win.isVisible() && win.isFocused() && active === 'pds') return;
  if (IS_WIN) return notify.show({ key: 'pdsready', level: 'info', head: 'pds', title: 'pds ist bereit', sub: 'Angemeldet und im pds-Tab der App',
    btns: [{ a: 'pds', t: 'pds öffnen', pri: true }, { a: 'later', t: 'OK' }] });
  notify.show({ key: 'pdsready', level: 'info', head: 'pds-VM', title: 'pds ist bereit', sub: 'VM ' + conf().pveVmid + ' läuft, pds ist verbunden',
    btns: [{ a: 'pds', t: 'pds öffnen', pri: true }, { a: 'later', t: 'OK' }] });
}

// Guten Morgen: einmal pro Tag beim ersten Bericht im Zeitraum
function morningCheck(n) {
  if (n.morning === false || !lastReport) return;
  const today = dayStr(); if (conf().morningDate === today) return;
  cfg.save({ morningDate: today });
  const { L, OK } = lastReport;
  const nu = L.filter(g => g.stage === 'pflicht').length, nb = L.length - nu;
  const p = s => { const [h, m] = String(s || '').split(':').map(x => +x || 0); return h * 60 + m; };
  const y = new Date(); y.setDate(y.getDate() - 1); y.setHours(0, 0, 0, 0); const evening = y.getTime() + p(n.to || '18:00') * 6e4;
  const night = OK.filter(g => (g.at || 0) > evening).length;
  const hr = new Date().getHours();
  notify.show({ key: 'morning', level: 'info', head: hr < 11 ? 'Guten Morgen' : 'Zusammenfassung', ttl: 90000,
    title: nu || nb ? `${nu} dringend · ${nb} beobachten` : 'Keine offenen Ausfälle',
    sub: night ? `${night} Anlage${night === 1 ? '' : 'n'} über Nacht wieder in Ordnung` : 'Über Nacht nichts wieder in Ordnung gekommen',
    btns: [{ a: 'all', t: 'Alarme ansehen', pri: true }, { a: 'later', t: 'OK' }] });
}
// Dringende Ausfälle ohne Aufgabe, die schon lange offen sind – je Anlage höchstens einmal am Tag
function staleCheck(n, L) {
  if (n.stale === false) return;
  const days = Math.max(1, +n.staleDays || 3), today = dayStr(), seen = { ...(conf().staleSeen || {}) };
  let changed = false;
  for (const g of L) {
    if (g.stage !== 'pflicht' || g.task || !g.since || Date.now() - g.since < days * 864e5) continue;
    if (seen[g.key] === today) continue;
    seen[g.key] = today; changed = true;
    const dd = Math.floor((Date.now() - g.since) / 864e5);
    notify.show({ key: g.key + '|stale', level: 'dringend', head: `Seit ${dd} Tagen ungelöst`, title: typeTxt(g) + ' · ' + g.anlage,
      sub: 'Noch keine Aufgabe und kein Serviceauftrag', row: { anlage: g.anlage, sub: `seit ${dd} Tagen ungelöst · ohne Aufgabe` } });
  }
  if (changed) { for (const k of Object.keys(seen)) if (seen[k] !== today && seen[k] < dayStr(new Date(Date.now() - 7 * 864e5))) delete seen[k]; cfg.save({ staleSeen: seen }); }
}
// VCOM-Abruf hängt: deutlich länger keine Alarm-Prüfung als geplant, oder die letzte Prüfung meldet einen Fehler
function fetchCheck(n, f) {
  if (n.fetch === false || !f || Date.now() - appStart < 10 * 60000) return;
  const s = f.sched || {}; let late = false;
  if (s.mode === 'interval') late = !f.running && f.last && Date.now() - f.last > Math.max(90, 2 * (+s.every || 60) + 15) * 6e4;
  else if (s.mode === 'times') late = !f.running && f.last && Date.now() - f.last > 26 * 36e5;
  const bad = late || !!f.error;
  if (!bad) { fetchWarned = false; return; }
  if (fetchWarned) return; fetchWarned = true;
  notify.show({ key: 'fetch', kind: 'info', level: 'beobachten', head: 'VCOM-Abruf', ttl: 90000,
    title: f.error ? 'Alarm-Prüfung meldet einen Fehler' : 'Seit ' + durTxt(Date.now() - f.last) + ' keine neuen Alarmdaten',
    sub: f.error ? String(f.error).slice(0, 120) : 'Zuletzt geprüft ' + sinceTxt(f.last),
    btns: [{ a: 'all', t: 'Im Board ansehen', pri: true }, { a: 'later', t: 'OK' }] });
}
// Zeitraum gilt immer; „nur werktags“ schließt zusätzlich Wochenende und Feiertage (laut Board) aus
function quietOk(n, offDay) {
  const d = new Date(), m = d.getHours() * 60 + d.getMinutes();
  if (n.workdaysOnly && (offDay || d.getDay() === 0 || d.getDay() === 6)) return false;
  const p = s => { const [h, mi] = String(s || '').split(':').map(x => +x || 0); return h * 60 + mi; };
  return m >= p(n.from || '07:00') && m < p(n.to || '18:00');
}
let overlayN = -1;
function applyBadge() {
  const n = conf().notify || {};
  const c = n.badge !== false && almUrgent > 0 && quietOk(n, almOffDay) ? almUrgent : 0;
  if (IS_MAC) { if (!countdown) app.dock.setBadge(c ? String(c) : ''); return; }
  if (!win || win.isDestroyed() || c === overlayN) return;     // Windows: rote Zahl am Symbol in der Taskleiste
  overlayN = c;
  try { win.setOverlayIcon(c ? badgeIcon(c) : null, c ? c + ' dringende Alarme' : ''); } catch (e) { log('Taskleisten-Zahl:', e.message); }
}
// rote Zahl für die Taskleiste selbst zeichnen (16 px und 32 px)
const GLYPH = { 0: '01110100011001110101110011000101110', 1: '00100011000010000100001000010001110', 2: '01110100010000100010001000100011111', 3: '11111000100010000010000011000101110', 4: '00010001100101010010111110001000010', 5: '11111100001111000001000011000101110', 6: '00110010001000011110100011000101110', 7: '11111000010001000100010000100001000', 8: '01110100011000101110100011000101110', 9: '01110100011000101111000010001001100', '+': '00000001000010011111001000010000000' };
function badgeBitmap(size, txt) {
  const b = Buffer.alloc(size * size * 4), s = size / 16, r = size / 2, cols = txt.length * 6 - 1;
  const ox = Math.round((size - cols * s) / 2), oy = Math.round((size - 7 * s) / 2);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const d = Math.hypot(x + 0.5 - r, y + 0.5 - r), a = Math.max(0, Math.min(1, r - d + 0.5));
    if (!a) continue;
    const fx = Math.floor((x - ox) / s), fy = Math.floor((y - oy) / s), ci = Math.floor(fx / 6), col = fx % 6;
    const on = fx >= 0 && fy >= 0 && fy < 7 && ci < txt.length && col < 5 && GLYPH[txt[ci]][fy * 5 + col] === '1';
    const [R, G, B] = on ? [255, 255, 255] : [229, 83, 75], i = (y * size + x) * 4;
    b[i] = Math.round(B * a); b[i + 1] = Math.round(G * a); b[i + 2] = Math.round(R * a); b[i + 3] = Math.round(255 * a);
  }
  return b;
}
function badgeIcon(n) {
  const t = n > 9 ? '9+' : String(n);
  const img = nativeImage.createFromBitmap(badgeBitmap(16, t), { width: 16, height: 16, scaleFactor: 1 });
  try { img.addRepresentation({ scaleFactor: 2, width: 32, height: 32, buffer: badgeBitmap(32, t) }); } catch (e) {}
  return img;
}
function notifyAction(a) {
  if (!win) return;
  if (a.key === 'pdsready') { if (a.act === 'later') return; win.show(); win.focus(); showTab('pds'); return; }
  if (a.key === 'morning' || a.key === 'fetch' || a.act === 'all') { if (countdown) cancelCountdown(); win.show(); win.focus(); showTab('board'); views.board?.webContents.send('board-action', { act: 'all' }); return; }
  if (a.key === 'whatsnew') {
    if (a.act === 'later') return;
    if (countdown) cancelCountdown();
    win.show(); win.focus(); win.webContents.send('open-settings', 'hist'); return;
  }
  if (String(a.key || '').startsWith('file:')) {            // Datei aus pds
    const p = a.key.slice(5);
    if (a.act === 'openfile') shell.openPath(p); else shell.showItemInFolder(p);
    return;
  }
  if (countdown) cancelCountdown();
  win.show(); win.focus();
  showTab('board');
  views.board?.webContents.send('board-action', { act: a.act === 'open' ? 'open' : a.act, key: String(a.key || '').replace(/\|(wx|stale)$/, '') });
}

/* ---------------- Updates ---------------- */
let lastCheck = 0;
async function updateCheck(manual) {
  lastCheck = Date.now();
  try {
    const r = await updater.check();
    upd.err = '';
    if (r) { upd.version = r.version; upd.rel = r.rel; }
    sendState();
    return r ? { ok: true, msg: 'Version ' + r.version + ' ist verfügbar' } : { ok: true, msg: 'PV-Board ' + app.getVersion() + ' ist aktuell' };
  } catch (e) { if (manual) return { ok: false, msg: e.message }; return null; }
}
const updInstalling = () => upd.mode === 'now' && ['load', 'check', 'install', 'restart'].includes(upd.phase);
// Update: Laden → Prüfen → Installieren → Neustart. mode 'now' = gleich neu starten, 'quit' = laden und beim Beenden installieren
async function updateRun(mode) {
  if (!upd.rel || upd.busy) return;
  const rel = upd.rel, ver = upd.version;
  cfg.save({ notesSeen: ver });
  modalOpen = false;
  upd.busy = true; upd.err = ''; upd.mode = mode; upd.pct = 0; upd.got = 0; upd.total = 0;
  let last = 0;
  try {
    let dl = upd.pending && upd.pending.version === ver ? upd.pending : null;
    if (!dl) {
      upd.phase = 'load'; layout();
      dl = await updater.download(rel, (p, got, total, fails) => {
        const rt = fails > 1 ? fails - 1 : 0;
        if (rt && rt !== upd.retry) log('Update: Verbindung unterbrochen – lädt weiter ab', Math.round(got / 1048576), 'MB (Versuch', rt + ')');
        upd.pct = p; upd.got = got; upd.total = total; upd.retry = rt;
        if (Date.now() - last > 120) { last = Date.now(); sendState(); }
      });
      upd.retry = 0;
      upd.pct = 100; upd.phase = 'check'; sendState();
      if (mode === 'now') await sleep(500);
      dl = await updater.verify(dl);
    }
    if (mode === 'quit') { upd.pending = dl; upd.busy = false; upd.phase = ''; upd.mode = ''; layout(); log('Update', ver, 'geladen – wird beim Beenden installiert'); return; }
    upd.phase = 'install'; sendState(); await sleep(700);
    cfg.save({ updatedAt: Date.now(), updatedTo: ver });
    updater.apply(dl, true);
    upd.pending = null;
    upd.phase = 'restart'; sendState(); await sleep(900);
    log('Update auf', ver, '– Neustart');
    quitting = true; app.quit();                               // VM bleibt beim Update an
  } catch (e) {
    upd.busy = false; upd.phase = ''; upd.mode = ''; upd.err = e.message; layout(); log('Update fehlgeschlagen:', e.message);
    win?.webContents.send('update-error', e.message);
  }
}
async function updateInstall() { return updateRun('now'); }
// Update-Fenster: Änderungen der neuen Version und ein Bild der aktuellen Ansicht als Hintergrund
ipcMain.handle('update-open', async () => {
  if (!upd.rel) return null;
  let shot = '';
  try { const v = curView(); if (v && v.getVisible?.()) { const im = await v.webContents.capturePage(); shot = 'data:image/jpeg;base64,' + im.resize({ width: Math.min(1400, im.getSize().width) }).toJPEG(70).toString('base64'); } } catch (e) {}
  modalOpen = true; layout();
  let list = [], err = '';
  try { list = (await updater.notes(upd.rel)).filter(v => cmpVer(v.v, app.getVersion()) > 0 && cmpVer(v.v, upd.version) <= 0); }
  catch (e) { err = 'Die Änderungen ließen sich gerade nicht laden (' + e.message + ').'; }
  return { from: app.getVersion(), to: upd.version, list, err, shot, pending: upd.pending ? upd.pending.version : '' };
});
ipcMain.on('update-close', () => { modalOpen = false; layout(); });
ipcMain.on('update-run', (_e, mode) => updateRun(mode === 'quit' ? 'quit' : 'now'));

/* ---------------- Menü ---------------- */
function buildMenu() {
  const tabs = [
    { label: 'Board', accelerator: 'CmdOrCtrl+1', click: () => showTab('board') },
    { label: 'VCOM', accelerator: 'CmdOrCtrl+2', click: () => showTab('vcom') },
    ...(pdsTabOn() ? [{ label: 'pds', accelerator: 'CmdOrCtrl+3', click: () => showTab('pds') }] : [])
  ];
  const t = [
    ...(IS_MAC ? [{ label: 'PV-Board', submenu: [
      { role: 'about', label: 'Über PV-Board' }, { type: 'separator' },
      { label: 'Einstellungen …', accelerator: 'Cmd+,', click: () => win?.webContents.send('open-settings') },
      { type: 'separator' }, { role: 'hide', label: 'PV-Board ausblenden' }, { role: 'hideOthers', label: 'Andere ausblenden' }, { type: 'separator' },
      { role: 'quit', label: 'PV-Board beenden' }] }] : []),
    { label: 'Bearbeiten', submenu: [
      { role: 'undo', label: 'Widerrufen' }, { role: 'redo', label: 'Wiederholen' }, { type: 'separator' },
      { role: 'cut', label: 'Ausschneiden' }, { role: 'copy', label: 'Kopieren' }, { role: 'paste', label: 'Einfügen' }, { role: 'selectAll', label: 'Alles auswählen' }] },
    { label: 'Ansicht', submenu: [
      ...tabs, { type: 'separator' },
      { label: 'Neu laden', accelerator: 'CmdOrCtrl+R', click: () => action('reload') },
      { label: 'Zurück', accelerator: 'CmdOrCtrl+[', click: () => action('back') },
      { label: 'Vor', accelerator: 'CmdOrCtrl+]', click: () => action('forward') },
      { type: 'separator' },
      { label: 'Entwicklerwerkzeuge', accelerator: IS_MAC ? 'Alt+Cmd+I' : 'Ctrl+Shift+I', click: () => curView()?.webContents.openDevTools({ mode: 'detach' }) },
      { role: 'togglefullscreen', label: 'Vollbild' }] },
    { role: 'windowMenu', label: 'Fenster' }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(t));
}

function action(a) {
  const v = curView();
  if (a === 'reload') {
    if (active === 'pds') { if (pds.phase === 'ready') pve.guacClientUrl().then(u => views.pds.webContents.loadURL(u)).catch(e => setPds('error', e.message)); else pdsBoot(); }
    else v?.webContents.reload();
  }
  if (a === 'back' && v?.webContents.navigationHistory.canGoBack()) v.webContents.navigationHistory.goBack();
  if (a === 'forward' && v?.webContents.navigationHistory.canGoForward()) v.webContents.navigationHistory.goForward();
  if (a === 'home') { if (active === 'board') v?.webContents.loadURL(conf().boardUrl); if (active === 'vcom') v?.webContents.loadURL(conf().vcomUrl); }
  if (a === 'vcom-new') vcomNew();
  if (a === 'external') { const u = v?.webContents.getURL(); if (u && /^https?:/.test(u) && active !== 'pds') shell.openExternal(u); }
}

/* ---------------- IPC ---------------- */
ipcMain.on('tab', (_e, id) => showTab(id));
ipcMain.on('vcom-select', (_e, id) => vcomSelect(+id));
ipcMain.on('vcom-close', (_e, id) => vcomClose(+id));
ipcMain.on('vcom-move', (_e, id, target, after) => {
  const from = vcomTabs.findIndex(t => t.id === +id);
  if (from < 0 || +id === +target) return;
  const [t] = vcomTabs.splice(from, 1);
  let to = vcomTabs.findIndex(x => x.id === +target);
  if (to < 0) { vcomTabs.splice(from, 0, t); return; }
  vcomTabs.splice(after ? to + 1 : to, 0, t);
  saveVcomTabs(); sendState();
});
ipcMain.on('vcom-new', () => vcomNew());
ipcMain.on('notify-test', () => {
  const T = [
    { key: 't1', level: 'dringend', head: 'Jetzt dringend', title: 'WR-Ausfall · Testanlage Süd', sub: 'WR 4 · seit gestern 14:20', row: { anlage: 'Testanlage Süd', sub: 'WR-Ausfall · WR 4 · dringend' } },
    { key: 't2', level: 'beobachten', head: 'Neuer Ausfall', title: 'String-Ausfall · Testanlage Nord', sub: 'WR 2 · seit heute 09:12', row: { anlage: 'Testanlage Nord', sub: 'String-Ausfall · beobachten' } },
    { key: 't3', level: 'ok', head: 'Wieder in Ordnung', title: 'Testanlage West', sub: 'WR 1 läuft wieder · Ausfall dauerte 3 Std.', row: { anlage: 'Testanlage West', sub: 'WR 1 läuft wieder · 3 Std.' }, btns: [{ a: 'later', t: 'OK' }] },
    { key: 't4', level: 'info', head: 'Guten Morgen', title: '2 dringend · 5 beobachten', sub: '1 Anlage über Nacht wieder in Ordnung', btns: [{ a: 'later', t: 'OK' }] }
  ];
  T.forEach((c, i) => setTimeout(() => notify.show({ ...c, key: 'test-' + c.key }), i * 500));
});
ipcMain.on('action', (_e, a) => action(a));
ipcMain.on('settings-open', (_e, open) => { settingsOpen = !!open; layout(); });
ipcMain.on('pds-retry', () => { if (IS_WIN) { if (pds.phase === 'wlogin') winpds.front(); else winPdsStart(true); } else pdsBoot(); });
ipcMain.on('update-install', () => updateInstall());
ipcMain.handle('update-check', () => updateCheck(true));
ipcMain.handle('settings-get', () => cfg.publicView());
ipcMain.handle('settings-save', (_e, s) => {
  const before = conf();
  const oldBoard = before.boardUrl, oldPds = pdsOn(), oldWin = winPdsOn();
  if (s && typeof s.pdsWinPath === 'string') s.pdsWinPath = cleanPath(s.pdsWinPath);   // Anführungszeichen von „Als Pfad kopieren“ weg
  if (s && s.forgetCert) s.pveFingerprint = '';
  cfg.save(s || {});
  if (s && s.ghToken) updateCheck(false);
  if (s && (s.vcomUser !== undefined || s.vcomPassword)) vcomTabs.forEach(t => t.view && vcomFill(t.view.webContents));
  if (s && s.notify) applyBadge();
  if (conf().boardUrl !== oldBoard) views.board.webContents.loadURL(conf().boardUrl);
  buildMenu();
  if (pdsOn() && (!oldPds || ['error', 'unreachable', 'nocfg', 'off'].includes(pds.phase))) pdsBoot();
  if (IS_WIN && winPdsOn() !== oldWin) { if (winPdsOn()) winPdsInit(); else { winpds.stop(); pds.phase = 'off'; } }
  if (!pdsTabOn() && active === 'pds') active = 'board';
  injectCover();
  layout();
  return cfg.publicView();
});
ipcMain.handle('test-pve', async () => { try { const st = await pve.vmStatus(); return { ok: true, msg: 'Verbindung klappt – VM ' + conf().pveVmid + ' ist ' + ({ running: 'eingeschaltet', stopped: 'ausgeschaltet', paused: 'pausiert' }[st] || st) }; } catch (e) { return { ok: false, msg: e.message }; } });
// Verlauf und „Neu in Version …“
const cmpVer = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); } return 0; };
ipcMain.handle('changelog-get', () => ({ list: changelog, version: app.getVersion(), unseen: cmpVer(app.getVersion(), conf().seenVersion || '0') > 0, min: ROLLBACK_MIN, canRollback: !!cfg.getSecret('ghToken') }));
// Zu einer älteren Version zurück (über den Verlauf). Ältere als 1.1.0 nicht: davor lagen die Passwörter anders.
const ROLLBACK_MIN = '1.1.0';
ipcMain.handle('rollback', async (_e, version) => {
  version = String(version || '');
  if (!/^\d+\.\d+\.\d+$/.test(version) || cmpVer(version, ROLLBACK_MIN) < 0 || cmpVer(version, app.getVersion()) >= 0) return { ok: false, msg: 'Diese Version kann nicht installiert werden.' };
  if (upd.busy) return { ok: false, msg: 'Es läuft schon ein Update.' };
  const r = await dialog.showMessageBox(win, {
    type: 'question', title: 'Ältere Version', message: `Zu Version ${version} zurückkehren?`,
    detail: `PV-Board lädt Version ${version} und startet neu. Die pds-VM bleibt an, Einstellungen und Passwörter bleiben erhalten.\n\nDanach bietet der gelbe Knopf oben wieder die neueste Version an – du kannst also jederzeit zurück nach vorne.`,
    buttons: [`Version ${version} installieren`, 'Abbrechen'], defaultId: 1, cancelId: 1, noLink: true
  });
  if (r.response !== 0) return { ok: false, msg: '' };
  let rel; try { rel = await updater.release(version); } catch (e) { return { ok: false, msg: e.message }; }
  log('Zurück zu Version', version);
  upd.busy = true; upd.pct = 0; upd.err = ''; upd.version = version; sendState();
  cfg.save({ updatedAt: Date.now(), heldVersion: version });
  try { await updater.install(rel, p => { upd.pct = p; sendState(); }, () => { quitting = true; app.quit(); }); }
  catch (e) { upd.busy = false; upd.err = e.message; upd.version = ''; sendState(); return { ok: false, msg: e.message }; }
  return { ok: true, msg: '' };
});
ipcMain.on('changelog-seen', () => cfg.save({ seenVersion: app.getVersion() }));
let whatsNew = null;
function prepWhatsNew() {
  const cur = app.getVersion(), last = conf().lastVersion || '', upd = +conf().updatedAt || 0;
  if (last !== cur) cfg.save({ lastVersion: cur });
  if (conf().heldVersion) { cfg.save({ heldVersion: '' }); return; }      // nach „Zurück zu Version …“ keine Neu-Karte
  if (conf().notesSeen === cur) return;                                    // im Update-Fenster schon gesehen
  if (!(last && cmpVer(cur, last) > 0) && !(!last && upd && Date.now() - upd < 180000)) return;
  const items = changelog.filter(v => cmpVer(v.v, cur) <= 0 && (!last || cmpVer(v.v, last) > 0)).flatMap(v => v.items);
  if (items.length) whatsNew = { cur, items };
}
function showWhatsNew() {
  if (!whatsNew) return; const w = whatsNew; whatsNew = null;
  const T = { neu: 'Neu', besser: 'Besser', fehler: 'Fehler' };
  const lines = w.items.slice(0, 5).map(i => ({ t: i.t, tl: T[i.t] || i.t, s: i.s }));
  if (w.items.length > 5) lines.push({ t: '', tl: '', s: `… und ${w.items.length - 5} weitere` });
  notify.show({ key: 'whatsnew', level: 'info', head: 'Update installiert', title: 'Neu in Version ' + w.cur, lines, ttl: 45000,
    btns: [{ a: 'verlauf', t: 'Verlauf ansehen', pri: true }, { a: 'later', t: 'OK' }] });
}

// pds-Anmeldung in der VM hinterlegen (Mac): der Helfer öffnet dort ein kleines Fenster – das Passwort verlässt die VM nicht
ipcMain.handle('pds-login-status', async () => {
  if (!IS_MAC) return { win: true, set: !!cfg.getSecret('pdsPassword') && !!conf().pdsUser };
  const r = await helperReq('status', 2500);
  if (!r || !r.helper) return { ok: false, msg: 'Der Helfer in der VM antwortet nicht – ist pds offen?' };
  if (!r.login) return { ok: false, old: true, msg: 'Der Helfer in der VM ist noch Version ' + (r.version || '?') + ' – bitte auf 1.3 aktualisieren.' };
  return { ok: true, version: r.version, set: !!r.login.set, state: r.login.state, err: r.login.err || '', log: Array.isArray(r.login.log) ? r.login.log : r.login.log ? [r.login.log] : [] };
});
ipcMain.handle('pds-login-setup', async () => {
  const r = await helperReq('login-setup', 5000);
  if (!r || !r.ok) return { ok: false, msg: r ? 'Der Helfer in der VM ist zu alt – bitte auf 1.3 aktualisieren.' : 'Der Helfer in der VM antwortet nicht – ist pds offen?' };
  settingsOpen = false; win.webContents.send('close-settings'); showTab('pds');
  return { ok: true };
});
ipcMain.on('open-log', () => { const f = logFile(); if (!fs.existsSync(f)) log('Protokoll angelegt'); shell.openPath(f); });
ipcMain.on('pds-files', (_e, x, y) => pdsFilesMenu(+x || 0, +y || 0));
ipcMain.handle('test-helper', async () => {
  const r = await helperReq('status');
  if (!r || !r.helper) return { ok: false, msg: NOHELP };
  cfg.save({ pdsHelperSeen: true });
  const wins = (Array.isArray(r.windows) ? r.windows : r.windows ? [r.windows] : []).map(w => `„${w.title}“ ${w.w}×${w.h}${w.max ? ' maximiert' : ''}${w.main ? ' (Hauptfenster)' : ''}`).join(', ');
  const old = (r.version || '1.0') < '1.2';
  return { ok: !old && r.files !== false && !r.fileserr, msg: 'Helfer antwortet (Version ' + (r.version || '?') + (old ? ' – bitte pvb-helfer.ps1 aktualisieren und abmelden' : '') + ') · pds ' + (r.pds ? (r.ready ? 'offen und fertig' : 'offen') : 'nicht geöffnet') + (r.ablage ? ' · Board-Ablage B: verbunden' : ' · Board-Ablage B: fehlt') + (r.files === false ? ' · Dateifenster pvb-dateien.ps1 fehlt' : '') + (r.fileserr ? ' · Fehler Dateifenster: ' + String(r.fileserr).split(/\r?\n/).filter(Boolean).slice(0, 3).join(' ') : '') + (wins ? ' · Fenster: ' + wins : '') };
});
ipcMain.handle('test-guac', async () => { try { await pve.guacClientUrl(); return { ok: true, msg: 'Anmeldung klappt, Verbindung „' + conf().guacConnection + '“ gefunden' }; } catch (e) { return { ok: false, msg: e.message }; } });

/* ---------------- App-Ablauf ---------------- */
app.whenReady().then(() => {
  try { cfg.migrateMac(); } catch (e) {}
  installBoardProtocol();
  buildMenu();
  createWindow();
  notify.init({ getWin: () => win, onAction: notifyAction, conf, dragIcon });
  setTimeout(() => updateCheck(false), 3000);
  setInterval(() => updateCheck(false), 30 * 1000);   // alle 30 s – wie beim Board erscheint ein neues Update nach wenigen Sekunden
  win.on('focus', () => { if (Date.now() - lastCheck > 30 * 60000) updateCheck(false); });
  powerMonitor.on('resume', () => { if (pdsOn() && pds.phase === 'ready') setTimeout(guacCheck, 4000); });   // nach dem Ruhezustand: Guacamole-Anmeldung prüfen
  powerMonitor.on('shutdown', () => {          // Mac wird ausgeschaltet: VM ohne Nachfrage herunterfahren
    if (pds.managed) pve.vmShutdown().catch(() => {});
    quitting = true;
  });
});

app.on('second-instance', () => { if (win) { if (!cancelCountdown()) win.show(); win.focus(); } });
app.on('activate', () => { if (!win) return; if (!cancelCountdown()) win.show(); });

app.on('before-quit', e => {
  if (quitting) return;
  if (countdown) { e.preventDefault(); log('Beenden während der Wartezeit: VM jetzt herunterfahren'); shutdownAndQuit(); return; }   // nochmal Beenden: nicht weiter warten
  if (pdsOn() && pds.managed) { e.preventDefault(); if (!win.isVisible()) win.show(); askQuit(); return; }
  if (winPdsOpen()) { e.preventDefault(); winCloseAndQuit(); return; }
  quitting = true;
});

app.on('window-all-closed', () => { if (!IS_MAC) app.quit(); });
app.on('will-quit', () => {
  if (winpds) winpds.stop();
  if (upd.pending) {                                     // „Beim Beenden installieren“: jetzt ersetzen, ohne Neustart
    try { cfg.save({ updatedAt: Date.now(), updatedTo: upd.pending.version, notesSeen: upd.pending.version }); updater.apply(upd.pending, false); log('Update', upd.pending.version, 'wird beim Beenden installiert'); } catch (e) { log('Update beim Beenden:', e.message); }
    upd.pending = null;
  }
});   // pds wieder freigeben (Titelleiste zurück usw.)

/* ---------------- pds als Tab unter Windows ---------------- */
// Beim Beenden (nicht beim Update – dort setzt die App quitting selbst) pds zuerst schließen und seine Rückfrage mit Ja beantworten
const winPdsOpen = () => IS_WIN && !!winpds && winpds.running() && ['main', 'login'].includes(wp.state);
let winClosing = false;
async function winCloseAndQuit() {
  if (winClosing) return; winClosing = true;
  log('Beenden: pds wird zuerst geschlossen');
  const r = await winpds.close(30000);
  log('pds beim Beenden:', r === 'ok' ? 'geschlossen' : r);
  quitting = true; app.quit();
}
// pds läuft als eigenes Programm. pvb-dock (winpds.js) legt sein Fenster genau in den Inhaltsbereich der App.
const wp = { state: 'none', startT: null, pending: null, wantShow: false, started: 0, auto: false, wasReady: false, msgT: null };
function winSync() {
  if (!IS_WIN || !winpds || !winpds.running()) return;
  winpds.dock(winPdsOn() && active === 'pds' && !settingsOpen && !modalOpen && !updInstalling() && !boot.on && pds.phase === 'ready');
  winpds.noTitle(!!conf().pdsWinNoTitle);
}
function winPdsInit() {
  if (!IS_WIN || !winPdsOn()) return;
  if (!['ready', 'wstart', 'wlogin'].includes(pds.phase)) { pds.phase = 'wcheck'; pds.msg = ''; }
  wp.state = 'none';
  winpds.start({
    log: t => log(t),
    error: m => setPds('werror', m),
    ready: () => { winpds.setApp(win.getNativeWindowHandle().readBigUInt64LE(0).toString(), BAR_H); winSync(); },
    state: winPdsState,
    fg: () => { if (winPdsOn() && active !== 'pds' && !settingsOpen) showTab('pds'); },
    min: () => { if (active === 'pds') showTab('board'); },
    login: winLoginResult
  });
  layout();
}
function winPdsState(kind, title, hwnd) {
  const first = pds.phase === 'wcheck';
  log('pds-Fenster:', kind, title ? '"' + title + '"' : '');
  wp.state = kind;
  if (kind === 'main') {
    clearTimeout(wp.startT); wp.startT = null; clearTimeout(wl.t);
    if (pds.phase !== 'ready') {
      setPds('ready');
      wp.wasReady = true;
      if (wp.wantShow) { wp.wantShow = false; showTab('pds'); }
      if (wp.pending) { const u = wp.pending; wp.pending = null; setTimeout(() => winPdsLink(u), 1500); }
      if (wp.started) pdsReadyNote();
    }
    return;
  }
  if (kind === 'login') { if (!winAutoLogin(hwnd)) setPds('wlogin', wl.err || 'Das Anmeldefenster von pds ist offen – bitte dort anmelden.'); return; }
  if (wp.startT) { if (pds.phase !== 'wstart') setPds('wstart'); return; }   // gerade gestartet: abwarten
  setPds('woff', wp.wasReady ? 'pds wurde beendet.' : '');
  if (first && !wp.auto && conf().pdsWinAuto !== false) { wp.auto = true; winPdsStart(false); }
}
const cleanPath = p => String(p || '').trim().replace(/^["']+|["']+$/g, '').trim();
// eingetragenes Programm gilt immer – die eigene Suche nur, wenn nichts eingetragen ist (und dann nicht gespeichert)
function winPdsPath() {
  const p = cleanPath(conf().pdsWinPath);
  if (p) { if (fs.existsSync(p)) return p; log('pds-Programm nicht gefunden:', p); return { missing: p }; }
  const f = winpds.findPds();
  if (f.length) { log('pds gefunden:', f[0]); return f[0]; }
  return '';
}
async function winPdsStart(show) {
  if (!IS_WIN || !winPdsOn()) return;
  if (show) wp.wantShow = true;
  if (wp.state === 'main') { if (show) { wp.wantShow = false; showTab('pds'); } return; }
  if (wp.state === 'login') { winpds.front(); return; }
  if (wp.startT) return;
  const p = winPdsPath();
  if (p && p.missing) { setPds('werror', 'Das eingetragene pds-Programm gibt es nicht: ' + p.missing + ' – bitte unter Einstellungen → pds prüfen.'); return; }
  if (!p) { setPds('werror', 'pds wurde auf diesem Rechner nicht gefunden. Bitte unter Einstellungen → pds das Programm auswählen.'); return; }
  const err = await shell.openPath(p);
  if (err) { setPds('werror', 'pds ließ sich nicht starten: ' + err); return; }
  log('pds gestartet:', p);
  pdsNoted = false; wp.started = Date.now();
  wp.startT = setTimeout(() => { wp.startT = null; if (pds.phase === 'wstart') setPds('werror', 'pds hat sich nach 3 Minuten noch nicht gemeldet.'); }, 180000);
  setPds('wstart');
}
// pds-Link aus dem Board: an pds auf diesem Rechner geben und den pds-Tab zeigen (pds vorher starten, wenn nötig)
function winPdsLink(u) {
  const send = () => {
    const req = http.get('http://127.0.0.1:8090' + u.pathname + u.search, { timeout: 8000 }, res => res.resume());
    req.on('timeout', () => req.destroy());
    req.on('error', () => { pds.msg = 'pds hat den Link nicht angenommen'; sendState(); clearTimeout(wp.msgT); wp.msgT = setTimeout(() => { pds.msg = ''; sendState(); }, 8000); });
  };
  if (!winPdsOn()) return send();
  if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
  if (pds.phase !== 'ready') { wp.pending = u; showTab('pds'); if (pds.phase === 'werror') winPdsStart(true); return; }
  send(); showTab('pds');
}
// Automatische Anmeldung (Windows): einmal je Anmeldefenster, nach einem Fehlschlag 30 Minuten Pause
const wl = { tried: new Set(), t: null, block: 0, err: '' };
function winAutoLogin(hwnd) {
  const u = conf().pdsUser || '', p = cfg.getSecret('pdsPassword');
  if (!conf().pdsAutoLogin || !u || !p || !hwnd || wl.tried.has(hwnd) || Date.now() < wl.block) return false;
  wl.tried.add(hwnd); wl.err = '';
  setPds('wauth', 'pds wird angemeldet …');
  clearTimeout(wl.t);
  wl.t = setTimeout(() => { if (wp.state === 'login') winpds.login(u, cfg.getSecret('pdsPassword')); }, 2000);   // Fenster erst fertig aufbauen lassen
  return true;
}
function winLoginResult(r) {
  clearTimeout(wl.t);
  if (r === 'ok') {
    wl.t = setTimeout(() => {
      if (wp.state !== 'login') return;
      wl.block = Date.now() + 30 * 60000;
      wl.err = 'pds hat die Anmeldung nicht angenommen – bitte selbst anmelden und unter Einstellungen → pds die Zugangsdaten prüfen.';
      setPds('wlogin', wl.err); log('pds-Anmeldung nicht angenommen');
    }, 15000);
    return;
  }
  log('pds-Anmeldung abgebrochen:', r);
  wl.err = 'Automatische Anmeldung abgebrochen (' + r + ') – bitte selbst anmelden.';
  if (wp.state === 'login') setPds('wlogin', wl.err);
}
ipcMain.handle('pdsw-find', () => (IS_WIN ? winpds.findPds() : []));
ipcMain.handle('pdsw-pick', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'pds-Programm auswählen', properties: ['openFile'], filters: [{ name: 'Programme und Verknüpfungen', extensions: ['lnk', 'exe', 'jnlp', 'bat', 'cmd'] }] });
  return r.canceled ? '' : r.filePaths[0] || '';
});
ipcMain.handle('pdsw-status', () => ({ state: wp.state, phase: pds.phase, running: !!(winpds && winpds.running()) }));
ipcMain.handle('pdsw-diag', async () => {
  if (!IS_WIN) return null;
  const lines = await winpds.list();
  return { running: winpds.running(), err: winpds.error(), state: wp.state, phase: pds.phase, path: conf().pdsWinPath || '', windows: lines || [] };
});
