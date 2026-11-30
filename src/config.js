// Einstellungen der App: normale Werte als JSON, Passwörter verschlüsselt (Mac: Schlüsselbund, Windows: DPAPI)
const { app, safeStorage } = require('electron');
const fs = require('fs');
const path = require('path');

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
  guacUrl: 'http://192.168.1.215:8080/guacamole/',
  guacUser: 'guacadmin',
  guacConnection: 'PDS',
  shutdownDelayMin: 5,
  minCover: { right: 92, width: 46, height: 32, visible: false },   // Sperrfläche über dem Minimieren-Knopf von pds
  pveFingerprint: '',                 // Zertifikat von Proxmox, beim ersten Kontakt gemerkt
  winState: null                      // Fenstergröße und -position beim letzten Schließen
};
const SECRET_KEYS = ['pveTokenSecret', 'guacPassword', 'ghToken', 'vcomPassword'];

const file = () => path.join(app.getPath('userData'), 'einstellungen.json');
let cache = null;

function load() {
  if (cache) return cache;
  let raw = {};
  try { raw = JSON.parse(fs.readFileSync(file(), 'utf8')); } catch (e) { raw = {}; }
  cache = { ...DEFAULTS, ...raw, minCover: { ...DEFAULTS.minCover, ...(raw.minCover || {}) } };
  return cache;
}

function save(patch) {
  const cur = load();
  const next = { ...cur };
  for (const [k, v] of Object.entries(patch || {})) {
    if (SECRET_KEYS.includes(k)) continue;
    if (!(k in DEFAULTS)) continue;
    next[k] = k === 'minCover' ? { ...cur.minCover, ...(v || {}) } : v;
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
function setSecret(k, v) {
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Verschlüsselung auf diesem Rechner nicht verfügbar');
  const s = readSecrets();
  s[k] = safeStorage.encryptString(v).toString('base64');
  fs.mkdirSync(path.dirname(secFile()), { recursive: true });
  fs.writeFileSync(secFile(), JSON.stringify(s), { mode: 0o600 });
}
function getSecret(k) {
  const s = readSecrets();
  if (!s[k]) return '';
  try { return safeStorage.decryptString(Buffer.from(s[k], 'base64')); } catch (e) { return ''; }
}
function hasSecret(k) { return !!readSecrets()[k]; }

// für die Einstellungsseite: alles außer Passwörtern, dazu nur „ist gesetzt“
function publicView() {
  const c = load();
  return { ...c, isMac: IS_MAC, version: app.getVersion(), has: Object.fromEntries(SECRET_KEYS.map(k => [k, hasSecret(k)])) };
}

module.exports = { load, save, getSecret, publicView, IS_MAC };
