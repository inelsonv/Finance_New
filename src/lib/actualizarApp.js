const AUTO_UPDATE_KEY = "sf_last_auto_update_build";

export function limpiarParametroActualizacion() {
  if (typeof window === "undefined") return;
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.has("_upd")) {
      url.searchParams.delete("_upd");
      const clean = `${url.pathname}${url.search}${url.hash}`;
      window.history.replaceState(null, "", clean);
    }
  } catch {
    // ignore URL errors
  }
}

export async function forzarActualizacionApp() {
  try {
    if ("serviceWorker" in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister().catch(() => {})));
    }
    if ("caches" in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k).catch(() => {})));
    }
  } catch (e) {
    console.error("Error limpiando cache:", e);
  }

  try {
    const url = new URL(window.location.href);
    url.searchParams.set("_upd", String(Date.now()));
    window.location.replace(url.toString());
  } catch {
    window.location.reload();
  }
}

let verificacionEnCurso = null;

export async function verificarNuevaVersion() {
  if (!import.meta.env.PROD || typeof window === "undefined") return false;
  const currentBuildId = import.meta.env.VITE_APP_BUILD_ID;
  if (!currentBuildId) return false;
  if (verificacionEnCurso) return verificacionEnCurso;

  verificacionEnCurso = (async () => {
    try {
      const base = import.meta.env.BASE_URL || "/";
      const versionUrl = `${base}version.json?t=${Date.now()}`;
      const res = await fetch(versionUrl, {
        cache: "no-store",
        headers: { "Cache-Control": "no-cache" },
      });
      if (!res.ok) return false;
      const data = await res.json();
      const remoteBuildId = typeof data?.buildId === "string" ? data.buildId : "";
      if (!remoteBuildId || remoteBuildId === currentBuildId) return false;

      try {
        const lastAttempted = window.sessionStorage.getItem(AUTO_UPDATE_KEY);
        if (lastAttempted === remoteBuildId) return false;
        window.sessionStorage.setItem(AUTO_UPDATE_KEY, remoteBuildId);
      } catch {
        // sessionStorage may be unavailable
      }

      await forzarActualizacionApp();
      return true;
    } catch {
      return false;
    } finally {
      verificacionEnCurso = null;
    }
  })();

  return verificacionEnCurso;
}
