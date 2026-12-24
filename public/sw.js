const CACHE_NAME = "smart-finance-v17";
const APP_SHELL = ["./", "./index.html", "./icon.svg", "./apple-touch-icon.png", "./icon-192.png", "./icon-512.png", "./manifest.json"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// Estrategia: red primero (para no mostrar datos viejos), con respaldo en caché
// solo para rutas HTML/app-shell del mismo origen. Nunca interceptar archivos
// binarios 3D (.glb/.wasm), rutas de API ni módulos Vite/desarrollo.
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
    pathname.startsWith("/@")
  ) {
    return;
  }
  if (/\.(glb|gltf|wasm)(\?.*)?$/i.test(url)) {
    return;
  }

  const isHtml = event.request.mode === "navigate" || event.request.headers.get("accept")?.includes("text/html");

  event.respondWith(
    fetch(event.request, isHtml ? { cache: "no-cache" } : undefined)
      .then((res) => {
        if (res && res.status === 200) {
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

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = event.notification?.data?.url || "./?tab=catalogo";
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
