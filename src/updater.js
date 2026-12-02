// Updates aus den GitHub-Releases (privates Repository, Lese-Token in den Einstellungen)
// Die App lädt das Update selbst herunter – dadurch setzt macOS keine Sperrmarkierung (kein xattr nötig)
const { app } = require('electron');
const https = require('https');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, execFile } = require('child_process');
const cfg = require('./config');

const REPO = 'bo-2221/pv-board-app';
const IS_MAC = process.platform === 'darwin';

const cmpVer = (a, b) => {
  const x = String(a).replace(/^v/, '').split('.').map(n => +n || 0), y = String(b).replace(/^v/, '').split('.').map(n => +n || 0);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
  return 0;
};

let etag = '', lastRel = null;   // bedingte Abfrage: unveränderte Antworten (304) zählen bei GitHub nicht gegen das Abfrage-Limit

function ghGet(url, { token, accept = 'application/vnd.github+json', file, onProgress, ifNoneMatch } = {}, hops = 0) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const headers = { 'User-Agent': 'PV-Board-App', Accept: accept };
    if (token && u.hostname === 'api.github.com') headers.Authorization = 'Bearer ' + token;   // Token nur an GitHub selbst, nicht an den Download-Server
    if (ifNoneMatch) headers['If-None-Match'] = ifNoneMatch;
    https.get(u, { headers, timeout: 30000 }, res => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location && hops < 5) {
        res.resume();
        return resolve(ghGet(new URL(res.headers.location, u).href, { token, accept, file, onProgress }, hops + 1));
      }
      if (res.statusCode === 304) { res.resume(); return resolve({ notModified: true }); }
      if (res.statusCode === 401) { res.resume(); return reject(new Error('GitHub lehnt den Token ab (abgelaufen oder falsch)')); }
      if (res.statusCode === 404) { res.resume(); return reject(new Error('Kein Release gefunden oder der Token hat keinen Zugriff auf ' + REPO)); }
      if (res.statusCode >= 400) { res.resume(); return reject(new Error('GitHub antwortet mit ' + res.statusCode)); }
      if (file) {
        const total = +res.headers['content-length'] || 0; let got = 0;
        const out = fs.createWriteStream(file);
        res.on('data', d => { got += d.length; if (total) onProgress?.(Math.round(got / total * 100)); });
        res.pipe(out);
        out.on('finish', () => out.close(() => resolve(file)));
        out.on('error', reject);
        return;
      }
      let body = '';
      res.on('data', d => { body += d; });
      res.on('end', () => { if (res.headers.etag) etag = res.headers.etag; try { resolve(JSON.parse(body)); } catch (e) { reject(new Error('GitHub: unerwartete Antwort')); } });
    }).on('timeout', function () { this.destroy(new Error('GitHub nicht erreichbar')); }).on('error', e => reject(new Error('GitHub nicht erreichbar (' + (e.code || e.message) + ')')));
  });
}

function pickAsset(rel) {
  const v = String(rel.tag_name).replace(/^v/, '');
  const A = rel.assets || [];
  if (IS_MAC) {
    const name = process.arch === 'arm64' ? `PV-Board-${v}-arm64-mac.zip` : `PV-Board-${v}-mac.zip`;
    return A.find(a => a.name === name);
  }
  if (process.env.PORTABLE_EXECUTABLE_FILE) return A.find(a => /portable.*\.exe$/i.test(a.name));
  return A.find(a => /setup.*\.exe$/i.test(a.name));
}

// sucht nach einer neueren Version – gibt { version, notes } oder null zurück
async function check() {
  const token = cfg.getSecret('ghToken');
  if (!token) return null;
  let rel = await ghGet(`https://api.github.com/repos/${REPO}/releases/latest`, { token, ifNoneMatch: lastRel ? etag : '' });
  if (rel?.notModified) rel = lastRel; else lastRel = rel;
  if (!rel?.tag_name || cmpVer(rel.tag_name, app.getVersion()) <= 0) return null;
  if (!pickAsset(rel)) return null;   // Build noch nicht fertig
  return { version: String(rel.tag_name).replace(/^v/, ''), rel };
}

// Release einer bestimmten Version holen (für „Zu dieser Version zurück“)
async function release(version) {
  const token = cfg.getSecret('ghToken');
  if (!token) throw new Error('Für ältere Versionen wird der GitHub-Token gebraucht (Einstellungen → Updates)');
  const rel = await ghGet(`https://api.github.com/repos/${REPO}/releases/tags/v${version}`, { token });
  if (!rel?.tag_name || !pickAsset(rel)) throw new Error('Version ' + version + ' ist auf GitHub nicht (mehr) vorhanden');
  return rel;
}

const sh = s => "'" + String(s).replace(/'/g, "'\\''") + "'";

// Ein Stück der Datei laden, ab Byte "start" (Range-Anfrage) – hängt an die vorhandene Teil-Datei an
function streamPart(url, token, file, start, onGot, hops = 0) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const headers = { 'User-Agent': 'PV-Board-App', Accept: 'application/octet-stream' };
    if (token && u.hostname === 'api.github.com') headers.Authorization = 'Bearer ' + token;
    if (start > 0) headers.Range = 'bytes=' + start + '-';
    const req = https.get(u, { headers, timeout: 30000 }, res => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location && hops < 5) {
        res.resume(); return resolve(streamPart(new URL(res.headers.location, u).href, token, file, start, onGot, hops + 1));
      }
      if (res.statusCode === 416) { res.resume(); return resolve(); }                  // schon alles da
      if (res.statusCode !== 200 && res.statusCode !== 206) { res.resume(); return reject(new Error('GitHub antwortet mit ' + res.statusCode)); }
      const append = res.statusCode === 206 && start > 0;                              // 200 = Server liefert von vorn
      let got = append ? start : 0, done = false;
      const out = fs.createWriteStream(file, { flags: append ? 'a' : 'w' });
      const fail = e => { if (done) return; done = true; res.destroy(); out.end(() => reject(e)); };
      res.on('data', d => { got += d.length; onGot(got); });
      res.on('aborted', () => fail(new Error('Verbindung abgebrochen')));
      res.on('error', e => fail(e));
      out.on('error', e => fail(e));
      res.pipe(out);
      out.on('finish', () => { if (!done) { done = true; resolve(); } });
    });
    req.on('timeout', () => req.destroy(new Error('keine Daten mehr seit 30 s')));
    req.on('error', e => reject(new Error(e.code || e.message)));
  });
}

// 1. Laden – onProgress(prozent, geladen, gesamt, versuch). Bricht die Verbindung ab, geht es selbst an derselben Stelle weiter;
// die Teil-Datei bleibt liegen, sodass auch „Erneut versuchen“ oder ein späterer Start nicht von vorn beginnt.
async function download(rel, onProgress) {
  const token = cfg.getSecret('ghToken');
  const asset = pickAsset(rel);
  if (!asset) throw new Error('Keine passende Datei im Release gefunden');
  const keep = path.join(app.getPath('userData'), 'update');
  fs.mkdirSync(keep, { recursive: true });
  for (const f of fs.readdirSync(keep)) if (f !== asset.name) try { fs.rmSync(path.join(keep, f), { force: true, recursive: true }); } catch (e) {}   // alte Updates weg
  const file = path.join(keep, asset.name), total = +asset.size || 0;
  const url = `https://api.github.com/repos/${REPO}/releases/assets/${asset.id}`;
  const size = () => { try { return fs.statSync(file).size; } catch (e) { return 0; } };
  let fails = 0, last = -1, lastErr = '';
  for (;;) {
    let have = size();
    if (total && have > total) { fs.rmSync(file, { force: true }); have = 0; }
    if (total && have === total) break;
    onProgress?.(total ? Math.round(have / total * 100) : 0, have, total, fails);
    try {
      await streamPart(url, token, file, have, got => onProgress?.(total ? Math.min(100, Math.round(got / total * 100)) : 0, got, total, fails));
      if (!total) break;                                     // Größe unbekannt: was kam, ist alles
    } catch (e) { lastErr = e.message; }
    const now = size();
    if (total && now >= total) break;
    if (now > last) fails = 1; else fails++;                 // Fortschritt gemacht: Zähler zurück
    last = now;
    if (fails > 10) throw new Error('Der Download bricht immer wieder ab (' + (lastErr || 'unbekannt') + ') – „Erneut versuchen“ macht an derselben Stelle weiter');
    await new Promise(res => setTimeout(res, Math.min(2000 * fails, 15000)));
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pvboard-update-'));
  return { dir, file, asset, version: String(rel.tag_name).replace(/^v/, '') };
}

// 2. Prüfen – vollständig geladen? (am Mac auch entpacken und die App darin finden)
async function verify(dl) {
  const size = fs.statSync(dl.file).size;
  if (dl.asset.size && size !== dl.asset.size) { try { fs.rmSync(dl.file, { force: true }); } catch (e) {} throw new Error(`Download unvollständig (${size} von ${dl.asset.size} Bytes) – bitte erneut versuchen`); }
  if (IS_MAC) {
    await new Promise((res, rej) => execFile('/usr/bin/ditto', ['-x', '-k', dl.file, dl.dir], e => e ? rej(new Error('Entpacken fehlgeschlagen – Datei beschädigt?')) : res()));
    dl.app = fs.readdirSync(dl.dir).find(n => n.endsWith('.app'));
    if (!dl.app) throw new Error('Im Update fehlt die App');
  }
  return dl;
}

// 3. Installieren – ersetzt die App, sobald PV-Board beendet ist; relaunch: danach wieder starten
function apply(dl, relaunch) {
  if (IS_MAC) {
    const appPath = path.resolve(app.getPath('exe'), '..', '..', '..');   // …/PV-Board.app
    if (!appPath.endsWith('.app')) throw new Error('Update nur in der installierten App möglich');
    const script = `while kill -0 ${process.pid} 2>/dev/null; do sleep 0.5; done; rm -rf ${sh(appPath)} && /usr/bin/ditto ${sh(path.join(dl.dir, dl.app))} ${sh(appPath)}; /usr/bin/xattr -cr ${sh(appPath)};${relaunch ? ' /usr/bin/open ' + sh(appPath) + ';' : ''} rm -rf ${sh(dl.dir)} ${sh(dl.file)}`;
    spawn('/bin/sh', ['-c', script], { detached: true, stdio: 'ignore' }).unref();
  } else if (process.env.PORTABLE_EXECUTABLE_FILE) {
    const target = process.env.PORTABLE_EXECUTABLE_FILE;
    const script = `ping -n 4 127.0.0.1 >nul & move /y "${dl.file}" "${target}"${relaunch ? ` & start "" "${target}"` : ''}`;
    spawn('cmd.exe', ['/c', script], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  } else {
    // Windows-Setup still im Hintergrund; --updated: als Update installieren – Verknüpfungen und das angeheftete Taskleisten-Symbol bleiben
    spawn(dl.file, relaunch ? ['/S', '--updated', '--force-run'] : ['/S', '--updated'], { detached: true, stdio: 'ignore' }).unref();
  }
}

// alles in einem (für „Zu dieser Version zurück“): laden, prüfen, ersetzen, neu starten
async function install(rel, onProgress, quit) {
  const dl = await verify(await download(rel, onProgress));
  apply(dl, true);
  quit();
}

// Änderungsverlauf der neuen Version (src/changelog.js im Release-Stand) – nur Daten, in einer leeren Umgebung gelesen
const notesCache = new Map();
async function notes(rel) {
  const tag = String(rel.tag_name);
  if (notesCache.has(tag)) return notesCache.get(tag);
  const token = cfg.getSecret('ghToken');
  const src = await new Promise((resolve, reject) => {
    https.get(`https://api.github.com/repos/${REPO}/contents/src/changelog.js?ref=${encodeURIComponent(tag)}`,
      { headers: { 'User-Agent': 'PV-Board-App', Accept: 'application/vnd.github.raw', Authorization: 'Bearer ' + token }, timeout: 15000 }, res => {
        if (res.statusCode !== 200) { res.resume(); return reject(new Error('Verlauf nicht gefunden (' + res.statusCode + ')')); }
        let b = ''; res.setEncoding('utf8'); res.on('data', d => { b += d; }); res.on('end', () => resolve(b));
      }).on('timeout', function () { this.destroy(new Error('GitHub nicht erreichbar')); }).on('error', reject);
  });
  const ctx = { module: { exports: null } };
  require('vm').runInNewContext(src, ctx, { timeout: 200 });
  const list = Array.isArray(ctx.module.exports) ? ctx.module.exports.map(v => ({ v: String(v.v), d: String(v.d || ''), items: (v.items || []).map(i => ({ t: String(i.t), s: String(i.s) })) })) : [];
  notesCache.set(tag, list);
  return list;
}

module.exports = { check, install, release, cmpVer, download, verify, apply, notes };
