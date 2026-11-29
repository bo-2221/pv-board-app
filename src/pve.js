// Proxmox-API (nur VM 202) und Guacamole-Anmeldung – alles direkt im Heimnetz
const https = require('https');
const http = require('http');
const net = require('net');
const cfg = require('./config');

// HTTPS zu Proxmox: selbst signiertes Zertifikat – beim ersten Kontakt merken, danach muss es gleich bleiben
function pveRequest(method, p, timeout = 6000) {
  const c = cfg.load();
  const secret = cfg.getSecret('pveTokenSecret');
  if (!secret) return Promise.reject(Object.assign(new Error('Proxmox-Token fehlt in den Einstellungen'), { code: 'NOCFG' }));
  const u = new URL('/api2/json' + p, c.pveUrl);
  return new Promise((resolve, reject) => {
    const req = https.request({
      method, hostname: u.hostname, port: u.port || 8006, path: u.pathname + u.search,
      headers: { Authorization: `PVEAPIToken=${c.pveTokenId}=${secret}` },
      rejectUnauthorized: false, timeout
    }, res => {
      const fp = res.socket.getPeerCertificate()?.fingerprint256 || '';
      if (c.pveFingerprint && fp && fp !== c.pveFingerprint) {
        res.destroy();
        return reject(Object.assign(new Error('Das Zertifikat von Proxmox hat sich geändert. Falls du Proxmox neu eingerichtet hast: in den Einstellungen „Zertifikat neu lernen“.'), { code: 'CERT' }));
      }
      if (!c.pveFingerprint && fp) cfg.save({ pveFingerprint: fp });
      let body = '';
      res.on('data', d => { body += d; });
      res.on('end', () => {
        if (res.statusCode === 401) return reject(Object.assign(new Error('Proxmox lehnt den Token ab (Token-ID oder Secret falsch)'), { code: 'AUTH' }));
        if (res.statusCode === 403) return reject(Object.assign(new Error('Dem Token fehlen Rechte auf die VM'), { code: 'AUTH' }));
        if (res.statusCode >= 400) return reject(new Error(`Proxmox antwortet mit ${res.statusCode}: ${body.slice(0, 200)}`));
        try { resolve(JSON.parse(body).data); } catch (e) { resolve(null); }
      });
    });
    req.on('timeout', () => req.destroy(Object.assign(new Error('Proxmox nicht erreichbar'), { code: 'UNREACH' })));
    req.on('error', e => {
      if (e.code === 'UNREACH') return reject(e);
      const hint = ['EHOSTUNREACH', 'ENETUNREACH', 'EPERM', 'EACCES'].includes(e.code) && process.platform === 'darwin'
        ? ' – am Mac prüfen: Systemeinstellungen > Datenschutz & Sicherheit > Lokales Netzwerk > PV-Board einschalten' : '';
      reject(Object.assign(new Error(`Proxmox nicht erreichbar (${e.code || e.message})${hint}`), { code: 'UNREACH', detail: e.code, cause: e }));
    });
    req.end();
  });
}

const vmPath = () => { const c = cfg.load(); return `/nodes/${encodeURIComponent(c.pveNode)}/qemu/${Number(c.pveVmid)}`; };
const vmStatus = () => pveRequest('GET', vmPath() + '/status/current').then(d => d?.status || 'unknown');
const vmStart = () => pveRequest('POST', vmPath() + '/status/start', 15000);
const vmShutdown = () => pveRequest('POST', vmPath() + '/status/shutdown?timeout=180', 15000);

// wartet, bis der Remote Desktop der VM antwortet
function portOpen(host, port, timeout = 1500) {
  return new Promise(resolve => {
    const s = net.connect({ host, port, timeout });
    const done = ok => { s.destroy(); resolve(ok); };
    s.on('connect', () => done(true));
    s.on('timeout', () => done(false));
    s.on('error', () => done(false));
  });
}
async function waitRdp(maxMs = 240000, onTick) {
  const ip = cfg.load().vmIp, t0 = Date.now();
  while (Date.now() - t0 < maxMs) {
    if (await portOpen(ip, 3389)) return true;
    onTick?.(Math.round((Date.now() - t0) / 1000));
    await new Promise(r => setTimeout(r, 2000));
  }
  return false;
}

// Guacamole: anmelden und Adresse der Verbindung „PDS“ ermitteln
function guacFetch(method, p, form) {
  const base = new URL(cfg.load().guacUrl);
  const u = new URL(p, base.href.endsWith('/') ? base.href : base.href + '/');
  const mod = u.protocol === 'https:' ? https : http;
  const body = form ? new URLSearchParams(form).toString() : null;
  return new Promise((resolve, reject) => {
    const req = mod.request(u, {
      method, timeout: 8000, rejectUnauthorized: false,
      headers: body ? { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(body) } : {}
    }, res => {
      let d = '';
      res.on('data', x => { d += x; });
      res.on('end', () => {
        if (res.statusCode === 403 || res.statusCode === 401) return reject(new Error('Guacamole: Benutzer oder Passwort falsch'));
        if (res.statusCode >= 400) return reject(new Error(`Guacamole antwortet mit ${res.statusCode}`));
        try { resolve(JSON.parse(d)); } catch (e) { reject(new Error('Guacamole: unerwartete Antwort')); }
      });
    });
    req.on('timeout', () => req.destroy(new Error('Guacamole nicht erreichbar')));
    req.on('error', e => reject(new Error('Guacamole nicht erreichbar (' + e.message + ')')));
    if (body) req.write(body);
    req.end();
  });
}
async function guacClientUrl() {
  const c = cfg.load();
  const pw = cfg.getSecret('guacPassword');
  if (!pw) throw Object.assign(new Error('Guacamole-Passwort fehlt in den Einstellungen'), { code: 'NOCFG' });
  const t = await guacFetch('POST', 'api/tokens', { username: c.guacUser, password: pw });
  const sources = t.availableDataSources?.length ? t.availableDataSources : [t.dataSource];
  for (const ds of sources) {
    let list;
    try { list = await guacFetch('GET', `api/session/data/${encodeURIComponent(ds)}/connections?token=${encodeURIComponent(t.authToken)}`); } catch (e) { continue; }
    const hit = Object.values(list || {}).find(x => String(x.name).trim().toLowerCase() === String(c.guacConnection).trim().toLowerCase());
    if (hit) {
      const id = Buffer.from([hit.identifier, 'c', ds].join('\0')).toString('base64');
      const base = c.guacUrl.endsWith('/') ? c.guacUrl : c.guacUrl + '/';
      return `${base}#/client/${encodeURIComponent(id)}?token=${encodeURIComponent(t.authToken)}`;
    }
  }
  throw new Error(`Guacamole: Verbindung „${c.guacConnection}“ nicht gefunden`);
}

module.exports = { vmStatus, vmStart, vmShutdown, waitRdp, portOpen, guacClientUrl };
