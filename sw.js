// sw.js — Öğrenci Bilgileri Service Worker
const CACHE_VERSION = "obs-cache-v1.0.135";
const CACHE_NAME = CACHE_VERSION;

const SHELL_URLS = [
  "./",
  "./index.html",
  "./dashboard.html",
  "./students-list.html",
  "./students-detail.html",
  "./students-add-edit.html",
  "./behavior-entry.html",
  "./behavior-report.html",
  "./meetings-entry.html",
  "./meetings-list.html",
  "./settings.html",
  "./kulupler.html",
  "./excel-export.html",

  "./app.css",
  "./layout.js",
  "./auth.js",
  "./students.js",
  "./utils.js",
  "./school-settings.js",
  "./autocomplete.js",
  "./avatar.js",
  "./version.js",
  "./firebase-config.js",
  "./firebase-imports.js",
  "./class-promotion.js",
  "./datatable-fallback.js",

  "./pwa.js",
  "./manifest.webmanifest",
  "./icon-192.png",
  "./icon-512.png",
  "./apple-touch-icon-180.png",
  "./favicon-32.png",
  "./favicon-16.png",
  "./favicon.ico"
];

const BYPASS_HOSTS = [
  "firestore.googleapis.com",
  "identitytoolkit.googleapis.com",
  "securetoken.googleapis.com",
  "firebase.googleapis.com",
  "firebaseapp.com",
  "firebaseio.com",
  "googleapis.com",
  "gstatic.com"
];

const CDN_HOSTS = [
  "cdn.jsdelivr.net",
  "cdn.datatables.net"
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async cache => {
      // Zayıf yerel sunucuları boğmamak için dosyalar sırayla alınır.
      for (const url of SHELL_URLS) {
        try {
          await cache.add(url);
        } catch (_) {
          // Alınamayan dosya yüklemeyi engellemez.
        }
      }
    })
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", event => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("fetch", event => {
  const req = event.request;

  if (req.method !== "GET") return;

  const url = new URL(req.url);

  // Sürümlü dosyalar (?v=...) ve sürümlü Firebase SDK değişmez: önce önbellek, ağ beklenmez.
  const surumlu = url.origin === self.location.origin && url.searchParams.has("v");
  const firebaseSdk = url.hostname === "www.gstatic.com" && url.pathname.startsWith("/firebasejs/");
  if (surumlu || firebaseSdk) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async cache => {
        const kayitli = await cache.match(req);
        if (kayitli) return kayitli;
        try {
          // SDK CORS ile istenir ki hatalı yanıt görülebilsin ve önbelleğe alınmasın
          const res = await fetch(firebaseSdk ? req.url : req);
          if (res.status === 200) cache.put(req, res.clone());
          return res;
        } catch (hata) {
          const yedek = surumlu ? await cache.match(req, { ignoreSearch: true }) : null;
          if (yedek) return yedek;
          throw hata;
        }
      })
    );
    return;
  }

  if (BYPASS_HOSTS.some(host => url.hostname.includes(host))) {
    return;
  }

  if (CDN_HOSTS.some(host => url.hostname.includes(host))) {
    event.respondWith(
      caches.open(CACHE_NAME).then(cache =>
        cache.match(req).then(cached => {
          const fetchPromise = fetch(req)
            .then(res => {
              if (res && res.status === 200) {
                cache.put(req, res.clone());
              }
              return res;
            })
            .catch(() => cached);

          return cached || fetchPromise;
        })
      )
    );
    return;
  }

  event.respondWith(
    Promise.race([
      fetch(req).then(res => {
        if (res && res.status === 200 && res.type !== "opaque") {
          caches.open(CACHE_NAME).then(cache => cache.put(req, res.clone()));
        }
        return res;
      }),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error("timeout")), 3000)
      )
    ]).catch(() =>
      caches.match(req).then(cached => {
        if (cached) return cached;

        const accept = req.headers.get("accept") || "";
        if (accept.includes("text/html")) {
          return caches.match("./index.html");
        }

        return undefined;
      })
    )
  );
});
