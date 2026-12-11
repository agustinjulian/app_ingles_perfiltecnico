// Service worker: guarda la app completa en el celular para usarla sin señal.
// Al cambiar cualquier archivo, subí VERSION para que el celular baje la versión nueva.
const VERSION = "v2.1.0";
const CACHE = "ingles-backend-" + VERSION;

const ARCHIVOS = [
  "./",
  "index.html",
  "manifest.webmanifest",
  "css/app.css",
  "js/app.js",
  "js/util.js",
  "js/store.js",
  "js/tts.js",
  "js/player.js",
  "js/content.js",
  "js/sqllab.js",
  "js/data/frases.js",
  "js/data/errores.js",
  "js/data/conceptos.js",
  "js/data/quiz.js",
  "js/data/dialogos.js",
  "js/data/speaking.js",
  "js/data/sql.js",
  "js/data/plan.js",
  "js/data/vinculos.js",
  "js/icons.js",
  "js/sfx.js",
  "js/pato.js",
  "js/leccion.js",
  "vendor/fonts/nunito-latin-500-normal.woff2",
  "vendor/fonts/nunito-latin-700-normal.woff2",
  "vendor/fonts/nunito-latin-800-normal.woff2",
  "vendor/fonts/nunito-latin-900-normal.woff2",
  "vendor/sql-wasm.js",
  "vendor/sql-wasm.wasm",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/icon-maskable-512.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARCHIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("ingles-backend-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Archivos de la app (html/js/css): primero la red (máx. 3 s) para recibir siempre la última versión;
// sin señal, la copia guardada. Librerías e íconos: primero la copia guardada.
const guardar = (req, res) => { if (res.ok) { const c = res.clone(); caches.open(CACHE).then((k) => k.put(req, c)); } return res; };
const deCache = (req) => caches.match(req, { ignoreSearch: true }).then((hit) => hit || (req.mode === "navigate" ? caches.match("index.html") : Response.error()));

self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return;
  const estatico = /\/(vendor|icons)\//.test(url.pathname);
  if (estatico) {
    e.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req).then((r) => guardar(req, r))));
    return;
  }
  e.respondWith(new Promise((resolve) => {
    let listo = false;
    const fin = (r) => { if (!listo) { listo = true; resolve(r); } };
    const t = setTimeout(() => deCache(req).then(fin), 3000);
    fetch(req, { cache: "no-cache" })
      .then((r) => { clearTimeout(t); fin(guardar(req, r)); })
      .catch(() => { clearTimeout(t); deCache(req).then(fin); });
  }));
});
