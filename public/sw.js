const CACHE_NAME = "smart-finance-__SW_BUILD_VERSION__";
const APP_SHELL = ["./icon.svg?v=2", "./favicon.ico?v=2", "./apple-touch-icon.png?v=2", "./icon-192.png?v=2", "./icon-512.png?v=2", "./manifest.json?v=2"];

function sanitizeNotificationUrl(raw) {
  if (typeof raw !== "string") return "./";
  const trimmed = raw.trim();
  if (trimmed.startsWith("./") || (trimmed.startsWith("/") && !trimmed.startsWith("//"))) {
    return trimmed;
  }
  return "./";
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
      .then(() =>
        self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
          for (const client of clients) {
            try {
              client.postMessage({ type: "SW_ACTIVATED", cacheName: CACHE_NAME });
            } catch {
              // ignore postMessage errors
            }
          }
        })
      )
  );
});

// Estrategia: red primero (para no mostrar versiones viejas), con respaldo en caché
// solo cuando no hay conexión. Nunca interceptar version.json, sw.js, archivos binarios 3D,
// rutas de API ni módulos Vite/desarrollo.
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = event.request.url || "";
  if (!url.startsWith(self.location.origin)) {
    return;
  }
  const pathname = new URL(url).pathname;
  if (
    pathname.startsWith("/api/") ||
    pathname.startsWith("/src/") ||
    pathname.startsWith("/node_modules/") ||
    pathname.startsWith("/@") ||
    pathname.endsWith("/version.json") ||
    pathname === "/version.json" ||
    pathname.endsWith("/sw.js") ||
    pathname === "/sw.js"
  ) {
    return;
  }
  if (/\.(glb|gltf|wasm)(\?.*)?$/i.test(url)) {
    return;
  }

  const isHtml = event.request.mode === "navigate" || event.request.headers.get("accept")?.includes("text/html");

  const networkPromise = isHtml
    ? fetch(event.request.url, { cache: "no-store", credentials: "same-origin" })
    : fetch(event.request);

  event.respondWith(
    networkPromise
      .then((res) => {
        if (res && res.status === 200 && res.type === "basic") {
          const resClone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, resClone)).catch(() => {});
        }
        return res;
      })
      .catch(() =>
        caches.match(event.request).then((cached) => {
          if (cached) return cached;
          if (isHtml) return caches.match("./index.html") || caches.match("/index.html");
          return Response.error();
        })
      )
  );
});

self.addEventListener("push", (event) => {
  let payload = {};
  if (event.data) {
    try {
      payload = event.data.json();
    } catch {
      payload = { body: event.data.text() };
    }
  }
  const title = typeof payload.title === "string" && payload.title.trim()
    ? payload.title.trim().slice(0, 100)
    : "Smart Finance";
  const body = typeof payload.body === "string" && payload.body.trim()
    ? payload.body.trim().slice(0, 260)
    : "Tienes un recordatorio pendiente en Smart Finance.";
  const targetUrl = sanitizeNotificationUrl(payload.url || "./");
  const tag = typeof payload.tag === "string" && payload.tag.trim()
    ? payload.tag.trim().slice(0, 64)
    : "smart-finance-push";

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: "./icon-192.png?v=2",
      badge: "./icon-192.png?v=2",
      tag,
      renotify: Boolean(payload.renotify),
      data: { url: targetUrl },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = sanitizeNotificationUrl(event.notification?.data?.url || "./");
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ("focus" in client) {
          client.focus();
          if ("navigate" in client && targetUrl) {
            return client.navigate(targetUrl).catch(() => client);
          }
          return client;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
