// pds als Tab unter Windows: pds läuft als eigenes Programm, ein kleiner Helfer (pvb-dock.cs)
// legt sein Fenster genau in den Inhaltsbereich der App und lässt es mitwandern.
const { app } = require('electron');
const { spawn, execFile } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

let closeDone = null;
let proc = null, buf = '', handlers = {}, building = null, fails = 0, stopped = true, listBuf = null, listDone = null, lastErr = '';
const sent = { dock: null, notitle: null };

const log = (...a) => { try { handlers.log && handlers.log(a.join(' ')); } catch (e) {} };
const SRC = () => fs.readFileSync(path.join(__dirname, 'pvb-dock.cs'), 'utf8');
const dir = () => path.join(app.getPath('userData'), 'win');

// Helfer einmal mit dem C#-Compiler von Windows bauen (wie der bisherige pds-Helfer); je Quelltext-Stand eine eigene Datei
function build() {
  if (building) return building;
  building = new Promise((resolve, reject) => {
    const src = SRC(), h = crypto.createHash('sha1').update(src).digest('hex').slice(0, 10);
    const d = dir(), exe = path.join(d, `pvb-dock-${h}.exe`);
    if (fs.existsSync(exe)) return resolve(exe);
    try { fs.mkdirSync(d, { recursive: true }); } catch (e) {}
    try { for (const f of fs.readdirSync(d)) if (/^pvb-dock-.*\.(exe|cs)$/i.test(f)) try { fs.unlinkSync(path.join(d, f)); } catch (e) {} } catch (e) {}
    const cs = path.join(d, `pvb-dock-${h}.cs`);
    fs.writeFileSync(cs, src, 'utf8');
    const ps = `$ErrorActionPreference='Stop'; Add-Type -TypeDefinition ([IO.File]::ReadAllText('${cs.replace(/'/g, "''")}')) -OutputAssembly '${exe.replace(/'/g, "''")}' -OutputType ConsoleApplication -IgnoreWarnings`;
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', ps], { windowsHide: true, timeout: 60000 }, (err, _o, se) => {
      try { fs.unlinkSync(cs); } catch (e) {}
      if (err || !fs.existsSync(exe)) return reject(new Error('Helfer ließ sich nicht bauen: ' + String(se || err?.message || '').trim().split(/\r?\n/).slice(0, 3).join(' ')));
      resolve(exe);
    });
  }).finally(() => { building = null; });
  return building;
}

function onLine(l) {
  if (!l) return;
  if (l.startsWith('state ')) {
    const m = /^state (\w+) (\d+) ?(.*)$/.exec(l); if (!m) return;
    handlers.state && handlers.state(m[1], m[3] || '', m[2]);
  } else if (l === 'fg') handlers.fg && handlers.fg();
  else if (l === 'min') handlers.min && handlers.min();
  else if (l.startsWith('login ')) handlers.login && handlers.login(l.slice(6));
  else if (l.startsWith('closed ')) closeDone && closeDone(l.slice(7));
  else if (l.startsWith('win ') && listBuf) listBuf.push(l.slice(4));
  else if (l === 'listend' && listBuf) { const b = listBuf; listBuf = null; listDone && listDone(b); }
  else if (l.startsWith('log ')) log('pds-Andocken:', l.slice(4));
}

async function start(h) {
  handlers = h || handlers; stopped = false;
  if (proc) return true;
  let exe;
  try { exe = await build(); } catch (e) { lastErr = e.message; log(e.message); handlers.error && handlers.error(e.message); return false; }
  if (stopped || proc) return !!proc;
  proc = spawn(exe, [], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
  sent.dock = null; sent.notitle = null;
  proc.stdout.setEncoding('utf8');
  proc.stdout.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); onLine(l); } });
  proc.on('error', e => { lastErr = 'Helfer ließ sich nicht starten: ' + e.message; log('pds-Andocken: Start fehlgeschlagen', e.message); });
  proc.on('exit', code => {
    proc = null; buf = '';
    if (stopped) return;
    log('pds-Andocken: Helfer beendet', code);
    if (++fails <= 5) setTimeout(() => { if (!stopped) start(); }, 1500 * fails);
    else handlers.error && handlers.error('Der Helfer zum Andocken von pds bricht immer wieder ab.');
  });
  setTimeout(() => { if (proc) fails = 0; }, 60000);
  try { handlers.ready && handlers.ready(); } catch (e) { log('pds-Andocken:', e.message); }
  return true;
}

const send = l => { try { if (proc && proc.stdin.writable) proc.stdin.write(l + '\n'); } catch (e) {} };
const setApp = (hwnd, bar) => send(`app ${hwnd} ${bar}`);
function dock(on) { if (sent.dock === on) return; sent.dock = on; send(on ? 'dock' : 'undock'); }
function noTitle(on) { if (sent.notitle === on) return; sent.notitle = on; send('notitle ' + (on ? 1 : 0)); }
const front = () => send('front');
const b64 = v => Buffer.from(String(v), 'utf8').toString('base64');
const login = (u, p) => send(`login ${b64(u)} ${b64(p)}`);   // nur über die lokale Verbindung zum Helfer, nichts wird gespeichert
const scan = () => send('scan');
function stop() { stopped = true; if (!proc) return; send('exit'); const p = proc; setTimeout(() => { try { p.kill(); } catch (e) {} }, 1500); }
const running = () => !!proc;
// Diagnose: sichtbare Fenster aus Sicht des Helfers
function list() {
  if (!proc) return Promise.resolve(null);
  return new Promise(res => { listBuf = []; listDone = res; send('list'); setTimeout(() => { if (listBuf) { const b = listBuf; listBuf = null; res(b); } }, 3000); });
}
const error = () => lastErr;
// pds beim Beenden der App sauber schließen (Rückfrage „Ja“ beantwortet der Helfer); Ergebnis: 'ok', 'nicht offen' oder Grund
function close(ms) {
  if (!proc) return Promise.resolve('kein Helfer');
  return new Promise(res => {
    const t = setTimeout(() => { closeDone = null; res('Zeit abgelaufen'); }, ms);
    closeDone = v => { clearTimeout(t); closeDone = null; res(v); };
    sent.dock = null; send('close');
  });
}

// pds-Programm auf diesem Rechner suchen: Verknüpfungen auf dem Desktop und im Startmenü
function findPds() {
  const roots = [
    app.getPath('desktop'), path.join(process.env.PUBLIC || 'C:\\Users\\Public', 'Desktop'),
    path.join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
    path.join(process.env.ProgramData || 'C:\\ProgramData', 'Microsoft', 'Windows', 'Start Menu', 'Programs')
  ];
  const hits = [], seen = new Set();
  const walk = (d, depth) => {
    let L; try { L = fs.readdirSync(d, { withFileTypes: true }); } catch (e) { return; }
    for (const e of L) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { if (depth < 3) walk(p, depth + 1); continue; }
      if (!/\.(lnk|exe|jnlp|bat|cmd)$/i.test(e.name)) continue;
      if (!/(^|[^a-z])pds/i.test(e.name) || /pv-?board|pvb|deinstall|uninstall/i.test(e.name)) continue;
      const k = e.name.toLowerCase(); if (seen.has(k)) continue; seen.add(k);
      hits.push(p);
    }
  };
  for (const r of roots) if (r) walk(r, 0);
  const test = f => /test|schulung|demo/i.test(path.basename(f));
  return hits.sort((a, b) => (test(a) - test(b)) || (/\.lnk$/i.test(b) - /\.lnk$/i.test(a)) || a.length - b.length);   // Testumgebung zuletzt
}

module.exports = { start, stop, setApp, dock, noTitle, front, scan, running, findPds, login, list, error, close };
