// Einstellungen der App: normale Werte als JSON, Passwörter verschlüsselt
// Mac: im Schlüsselbund über das Apple-Werkzeug /usr/bin/security (keine Nachfrage nach jedem Update, weil die App ad-hoc signiert ist)
// Windows: safeStorage (DPAPI)
const { app, safeStorage } = require('electron');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const IS_MAC = process.platform === 'darwin';

const DEFAULTS = {
  boardUrl: 'https://pvb.moxlab.de/',
  vcomUrl: 'https://www1.meteocontrol.de/vcom/',
  vcomUser: '',                       // VCOM-Anmeldung wird damit vorausgefüllt (Passwort verschlüsselt)
  vcomAutoLogin: true,                // nach dem Ausfüllen automatisch anmelden
  pdsEnabled: IS_MAC,                 // pds-Tab mit VM nur am Mac (zu Hause)
  pveUrl: 'https://192.168.1.200:8006',
  pveNode: 'proxmox',
  pveVmid: 202,
  pveTokenId: 'pvboard@pve!board',
  vmIp: '192.168.1.84',
  pdsLinkForward: true,               // pds-Links (127.0.0.1:8090) an pds in der VM weiterleiten
  pdsWinTab: process.platform === 'win32',   // Windows: pds auf diesem Rechner als Tab in die App einpassen
  pdsWinAuto: true,                   // Windows: pds beim Start der App mitstarten
  pdsWinPath: '',                     // Windows: pds-Programm oder Verknüpfung (leer = selbst suchen)
  pdsWinNoTitle: false,               // Windows: pds ohne eigene Titelleiste zeigen
  pdsUser: '',                        // Windows: pds-Benutzer für die automatische Anmeldung (Passwort verschlüsselt)
  pdsAutoLogin: true,                 // Windows: pds automatisch anmelden
  guacUrl: 'http://192.168.1.215:8080/guacamole/',
  guacUser: 'guacadmin',
  guacConnection: 'PDS',
  shutdownDelayMin: 5,
  pdsFileDir: '',                     // Dateien aus pds (B:\\Download) hier speichern – leer = Downloads
  pdsHelperSeen: false,
  updatedAt: 0,
  updatedTo: '',                      // auf diese Version wurde gerade aktualisiert (Startcheck zeigt „installiert“)
  notesSeen: '',                      // Änderungen dieser Version schon im Update-Fenster gesehen
  lastVersion: '',                    // zuletzt gestartete Version (für „Neu in Version …“)
  seenVersion: '',
  heldVersion: '',                    // gerade per Verlauf auf eine ältere Version zurückgekehrt                    // bis zu dieser Version ist der Verlauf gelesen                       // Zeitpunkt des letzten App-Updates (danach keine Startanimation)               // pds-Helfer in der VM hat schon einmal geantwortet
  minCover: { right: 92, width: 46, height: 32, visible: false },   // Sperrfläche über dem Minimieren-Knopf von pds
  pveFingerprint: '',                 // Zertifikat von Proxmox, beim ersten Kontakt gemerkt
  winState: null,                     // Fenstergröße und -position beim letzten Schließen
  vcomRestore: 'last',                // VCOM beim Start: 'last' = zuletzt offene Unter-Tabs wieder laden, 'single' = mit einem Tab beginnen
  vcomTabs: [],                       // offene VCOM-Unter-Tabs [{ url, title }]
  vcomActiveIdx: 0,
  notify: { enabled: true, workdaysOnly: true, from: '07:00', to: '18:00', newOutage: true, urgent: true, badge: true, ok: true, storm: true, morning: true, stale: true, staleDays: 3, fetch: true, pds: true },
  morningDate: '',                    // „Guten Morgen“ heute schon gezeigt
  staleSeen: {},                      // „Seit X Tagen ungelöst“ je Anlage heute schon gezeigt
};
const SECRET_KEYS = ['pveTokenSecret', 'guacPassword', 'ghToken', 'vcomPassword', 'pdsPassword'];

const file = () => path.join(app.getPath('userData'), 'einstellungen.json');
let cache = null;

function load() {
  if (cache) return cache;
  let raw = {};
  try { raw = JSON.parse(fs.readFileSync(file(), 'utf8')); } catch (e) { raw = {}; }
  cache = { ...DEFAULTS, ...raw, minCover: { ...DEFAULTS.minCover, ...(raw.minCover || {}) }, notify: { ...DEFAULTS.notify, ...(raw.notify || {}) } };
  return cache;
}

function save(patch) {
  const cur = load();
  const next = { ...cur };
  for (const [k, v] of Object.entries(patch || {})) {
    if (SECRET_KEYS.includes(k)) continue;
    if (!(k in DEFAULTS)) continue;
    next[k] = k === 'minCover' ? { ...cur.minCover, ...(v || {}) } : k === 'notify' ? { ...cur.notify, ...(v || {}) } : v;
  }
  for (const k of SECRET_KEYS) if (patch && typeof patch[k] === 'string' && patch[k] !== '') setSecret(k, patch[k]);
  const store = { ...next };
  for (const k of SECRET_KEYS) delete store[k];
  fs.mkdirSync(path.dirname(file()), { recursive: true });
  fs.writeFileSync(file(), JSON.stringify(store, null, 2));
  cache = next;
  return cache;
}

// Passwörter: verschlüsselt in eigener Datei
const secFile = () => path.join(app.getPath('userData'), 'geheim.json');
function readSecrets() { try { return JSON.parse(fs.readFileSync(secFile(), 'utf8')); } catch (e) { return {}; } }

/* Mac: Schlüsselbund-Einträge „PV-Board“ / <Name>, Zugriff für /usr/bin/security freigegeben */
const SEC = '/usr/bin/security', SVC = 'PV-Board';
const kcCache = new Map();
function kcGet(k) {
  if (kcCache.has(k)) return kcCache.get(k);
  let v = '';
  try { v = execFileSync(SEC, ['find-generic-password', '-s', SVC, '-a', k, '-w'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().replace(/\n$/, ''); } catch (e) { v = ''; }
  kcCache.set(k, v);
  return v;
}
function kcSet(k, v) {
  execFileSync(SEC, ['add-generic-password', '-U', '-s', SVC, '-a', k, '-l', 'PV-Board ' + k, '-T', SEC, '-w', v], { stdio: 'ignore' });
  kcCache.set(k, v);
}

// Einmalig: alte, mit safeStorage verschlüsselte Passwörter in die neuen Schlüsselbund-Einträge übernehmen
function migrateMac() {
  if (!IS_MAC || !fs.existsSync(secFile())) return;
  const old = readSecrets();
  let key = null;
  try {
    const pw = execFileSync(SEC, ['find-generic-password', '-s', app.getName() + ' Safe Storage', '-w'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().replace(/\n$/, '');
    key = crypto.pbkdf2Sync(pw, 'saltysalt', 1003, 16, 'sha1');
  } catch (e) { key = null; }
  let ok = 0;
  for (const [k, b64] of Object.entries(old)) {
    try {
      const buf = Buffer.from(b64, 'base64');
      if (!key || buf.subarray(0, 3).toString() !== 'v10') continue;
      const d = crypto.createDecipheriv('aes-128-cbc', key, Buffer.alloc(16, ' '));
      const v = Buffer.concat([d.update(buf.subarray(3)), d.final()]).toString('utf8');
      if (v && !kcGet(k)) kcSet(k, v);
      ok++;
    } catch (e) {}
  }
  try { fs.renameSync(secFile(), secFile().replace(/\.json$/, '.alt.json')); } catch (e) {}
  return ok;
}

function setSecret(k, v) {
  if (IS_MAC) return kcSet(k, v);
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Verschlüsselung auf diesem Rechner nicht verfügbar');
  const s = readSecrets();
  s[k] = safeStorage.encryptString(v).toString('base64');
  fs.mkdirSync(path.dirname(secFile()), { recursive: true });
  fs.writeFileSync(secFile(), JSON.stringify(s), { mode: 0o600 });
}
function getSecret(k) {
  if (IS_MAC) return kcGet(k);
  const s = readSecrets();
  if (!s[k]) return '';
  try { return safeStorage.decryptString(Buffer.from(s[k], 'base64')); } catch (e) { return ''; }
}
function hasSecret(k) { return IS_MAC ? !!kcGet(k) : !!readSecrets()[k]; }

// für die Einstellungsseite: alles außer Passwörtern, dazu nur „ist gesetzt“
function publicView() {
  const c = load();
  return { ...c, isMac: IS_MAC, version: app.getVersion(), has: Object.fromEntries(SECRET_KEYS.map(k => [k, hasSecret(k)])) };
}

module.exports = { load, save, getSecret, publicView, migrateMac, IS_MAC };
