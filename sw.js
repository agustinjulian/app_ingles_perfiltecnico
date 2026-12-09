// Service worker: guarda la app completa en el celular para usarla sin señal.
// Al cambiar cualquier archivo, subí VERSION para que el celular baje la versión nueva.
const VERSION = "v1.0.1";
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

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => {
      if (hit) return hit;
      return fetch(req)
        .then((res) => {
          if (res.ok) {
            const copia = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copia));
          }
          return res;
        })
        .catch(() => (req.mode === "navigate" ? caches.match("index.html") : Response.error()));
    })
  );
});
