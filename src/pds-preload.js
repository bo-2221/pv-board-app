// pds-Tab (Guacamole): Bilder auch dann fertig melden, wenn der Tab oder das Fenster gerade nicht gezeichnet wird.
// Guacamole bestätigt jedes Bild der VM erst nach dem Zeichnen (requestAnimationFrame). Zeichnet Chromium nicht
// (Tab versteckt, Fenster verdeckt oder ausgeblendet), bleibt die Bestätigung aus und die Verbindung wird getrennt.
// Deshalb: jeder requestAnimationFrame-Aufruf läuft spätestens nach 200 ms auch ohne Zeichnen.
const { webFrame } = require('electron');
webFrame.executeJavaScript(`(function(){
  if (window.__pvbRaf) return; window.__pvbRaf = 1;
  var raf = window.requestAnimationFrame.bind(window), caf = window.cancelAnimationFrame.bind(window), n = 0, open = {};
  window.requestAnimationFrame = function (cb) {
    var id = ++n, r = 0, s = 0, done = false;
    var run = function (t) { if (done) return; done = true; delete open[id]; caf(r); clearTimeout(s); cb(typeof t === 'number' ? t : performance.now()); };
    r = raf(run); s = setTimeout(run, 200);
    open[id] = function () { done = true; caf(r); clearTimeout(s); };
    return id;
  };
  window.cancelAnimationFrame = function (id) { var c = open[id]; if (c) { delete open[id]; c(); } };
})()`).catch(() => {});
