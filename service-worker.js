// service-worker.js
// Cachea el app shell + Firebase CDN para uso offline

const VERSION = "v1.0.0";
const CACHE_NAME = `mi-dinero-${VERSION}`;

// Recursos que siempre existen
const APP_SHELL = [
  "/",
  "/index.html",
  "/manifest.json",
  "/src/css/variables.css",
  "/src/css/styles.css",
  "/src/js/app.js",
  "/src/js/firebase-config.js",
  "/src/js/auth.js",
  "/src/js/db.js",
  "/src/js/captura.js",
  "/src/js/info.js",
  "/src/js/diagnostico.js",
  "/src/assets/icons/icon.svg",
  "/src/assets/icons/icon-192.png",
  "/src/assets/icons/icon-512.png",
  "/src/assets/icons/icon-maskable-512.png"
];

// Firebase CDN: inmutable por versión → cache-first
const FIREBASE_CDN = [
  "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js",
  "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js",
  "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js"
];

// ---------- Install ----------
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      // App shell: si falla uno, seguimos (mejor instalar que fallar todo)
      await Promise.allSettled(
        APP_SHELL.map((url) =>
          cache.add(url).catch((e) => console.warn("[SW] no cache:", url, e.message))
        )
      );
      // Firebase CDN: aparte
      await Promise.allSettled(
        FIREBASE_CDN.map((url) =>
          cache.add(url).catch((e) => console.warn("[SW] no cache CDN:", url, e.message))
        )
      );
    })
  );
  self.skipWaiting();
});

// ---------- Activate ----------
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

// ---------- Fetch ----------
self.addEventListener("fetch", (event) => {
  const req = event.request;

  // Solo GET
  if (req.method !== "GET") return;

  const url = new URL(req.url);

  // No interceptar APIs de Firebase Auth/Firestore (son dinámicas)
  const bypassHosts = [
    "firebaseio.com",
    "googleapis.com",
    "identitytoolkit.googleapis.com",
    "securetoken.googleapis.com",
    "firestore.googleapis.com",
    "accounts.google.com"
  ];
  if (bypassHosts.some((h) => url.hostname.includes(h))) return;

  // Firebase CDN (gstatic): cache-first
  if (url.hostname === "www.gstatic.com") {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy));
          }
          return res;
        }).catch(() => cached);
      })
    );
    return;
  }

  // Mismo origen: network-first con fallback a cache
  if (url.origin === self.location.origin) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() =>
          caches.match(req).then((cached) => {
            if (cached) return cached;
            // Fallback final: index.html (para rutas SPA)
            if (req.mode === "navigate") return caches.match("/index.html");
            return new Response("Offline", { status: 503 });
          })
        )
    );
    return;
  }
});