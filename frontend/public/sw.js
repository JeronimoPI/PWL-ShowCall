/* PWL SSM mobile shell service worker: caches the app shell so a paired tablet reopens offline.
   Project data lives in IndexedDB (never here); /api is never cached. */
const CACHE = "ssm-shell-v3";
const SHELL = ["/m", "/pwl-icon.svg", "/manifest.webmanifest"];

async function shellAssets() {
  try {
    const m = await (await fetch("/asset-manifest.json", { cache: "no-store" })).json();
    return [...SHELL, ...(m.entrypoints || []).map((p) => `/${p.replace(/^\.?\//, "")}`)];
  } catch {
    return [...SHELL, "/static/js/bundle.js"];
  }
}

self.addEventListener("install", (e) => {
  e.waitUntil(Promise.all([caches.open(CACHE), shellAssets()]).then(([c, list]) => Promise.all(list.map((u) => c.add(u).catch(() => null)))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api") || url.pathname.startsWith("/ws")) return;
  const isNav = e.request.mode === "navigate";
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok && (isNav || /\.(js|css|svg|png|woff2?|mjs|webmanifest)$/.test(url.pathname) || url.pathname.includes("/static/"))) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(isNav ? "/m" : e.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(isNav ? "/m" : e.request).then((r) => r || (isNav ? caches.match("/m") : Response.error()))),
  );
});
