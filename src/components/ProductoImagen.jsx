import React, { useEffect, useMemo, useState } from "react";
import { getDownloadURL, ref as fsRef } from "firebase/storage";
import { storage } from "../firebase";

const STAGE_STORAGE_KEY = "despensa_img_stage_v1";
const MAX_DECODED_CACHE = 300;
const MAX_STAGE_CACHE = 400;

// Caché en memoria de la resolución ganadora (direct / storage / proxy) por URL original
const resolvedSrcCache = new Map();
// Mantiene referencias vivas a bitmaps decodificados para evitar recargas o parpadeos blancos al desmontar/remontar
const decodedImgCache = new Map();
const preloadingSet = new Set();

function hydrateStageCache() {
  if (typeof window === "undefined") return;
  try {
    const raw = window.sessionStorage.getItem(STAGE_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object") {
      for (const [key, val] of Object.entries(parsed)) {
        if (val && typeof val === "object" && typeof val.stage === "string") {
          resolvedSrcCache.set(key, {
            stage: val.stage,
            resolvedUrl: typeof val.resolvedUrl === "string" ? val.resolvedUrl : null,
          });
        }
      }
    }
  } catch {
    // Ignorar errores de sessionStorage (modo privado / cuota)
  }
}

hydrateStageCache();

let persistTimer = null;
function persistStageCacheSoon() {
  if (typeof window === "undefined") return;
  if (persistTimer) return;
  persistTimer = window.setTimeout(() => {
    persistTimer = null;
    try {
      const entries = Array.from(resolvedSrcCache.entries()).slice(-MAX_STAGE_CACHE);
      window.sessionStorage.setItem(STAGE_STORAGE_KEY, JSON.stringify(Object.fromEntries(entries)));
    } catch {
      // Ignorar si sessionStorage no está disponible
    }
  }, 400);
}

function rememberResolved(safeSrc, stage, resolvedUrl = null) {
  if (!safeSrc || stage === "failed") return;
  resolvedSrcCache.set(safeSrc, { stage, resolvedUrl });
  if (resolvedSrcCache.size > MAX_STAGE_CACHE) {
    const firstKey = resolvedSrcCache.keys().next().value;
    if (firstKey) resolvedSrcCache.delete(firstKey);
  }
  persistStageCacheSoon();
}

function rememberDecoded(activeSrc, imgEl = null) {
  if (!activeSrc) return;
  if (decodedImgCache.has(activeSrc)) {
    const existing = decodedImgCache.get(activeSrc);
    decodedImgCache.delete(activeSrc);
    decodedImgCache.set(activeSrc, existing);
    return;
  }
  let holder = imgEl;
  if (!holder && typeof Image !== "undefined") {
    holder = new Image();
    holder.referrerPolicy = "no-referrer";
    holder.src = activeSrc;
  }
  decodedImgCache.set(activeSrc, holder || true);
  if (decodedImgCache.size > MAX_DECODED_CACHE) {
    const firstKey = decodedImgCache.keys().next().value;
    if (firstKey) decodedImgCache.delete(firstKey);
  }
}

function isSafeImageSrc(value) {
  if (!value || typeof value !== "string") return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return true;
  if (/^data:image\/(?:png|jpe?g|webp|gif|avif|bmp);base64,/i.test(trimmed)) return true;
  if (/^blob:/i.test(trimmed)) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function extractGcsObjectPath(url) {
  if (!url || typeof url !== "string") return null;
  const match = url.trim().match(/^https:\/\/storage\.googleapis\.com\/([^/]+)\/(.+?)(?:\?.*)?$/i);
  if (!match) return null;
  try {
    return decodeURIComponent(match[2]);
  } catch {
    return match[2];
  }
}

function getInitialResolution(safeSrc) {
  if (!safeSrc) return { stage: "failed", resolvedUrl: null };
  const cached = resolvedSrcCache.get(safeSrc);
  if (cached && cached.stage && cached.stage !== "failed") {
    return cached;
  }
  if (
    typeof window !== "undefined" &&
    window.location?.protocol === "https:" &&
    /^http:\/\//i.test(safeSrc)
  ) {
    return { stage: "proxy", resolvedUrl: null };
  }
  return { stage: "direct", resolvedUrl: null };
}

function computeActiveSrc(safeSrc, stage, resolvedUrl) {
  if (!safeSrc || stage === "failed") return null;
  if (stage === "storage" && resolvedUrl) return resolvedUrl;
  if (stage === "proxy") return `/api/imagen-proxy?url=${encodeURIComponent(safeSrc)}`;
  return safeSrc;
}

function preloadSingleUrl(rawUrl) {
  return new Promise((resolve) => {
    const safeSrc = isSafeImageSrc(rawUrl) ? rawUrl.trim() : null;
    if (!safeSrc || typeof Image === "undefined") {
      resolve();
      return;
    }

    const init = getInitialResolution(safeSrc);
    const initialActive = computeActiveSrc(safeSrc, init.stage, init.resolvedUrl);
    if (initialActive && decodedImgCache.has(initialActive)) {
      resolve();
      return;
    }
    if (preloadingSet.has(safeSrc)) {
      resolve();
      return;
    }
    preloadingSet.add(safeSrc);

    const finish = () => {
      preloadingSet.delete(safeSrc);
      resolve();
    };

    const loadCandidate = (stage, resolvedUrl) => {
      const candidateSrc = computeActiveSrc(safeSrc, stage, resolvedUrl);
      if (!candidateSrc) {
        finish();
        return;
      }
      const img = new Image();
      img.referrerPolicy = "no-referrer";
      img.decoding = "async";
      img.onload = () => {
        rememberResolved(safeSrc, stage, resolvedUrl);
        rememberDecoded(candidateSrc, img);
        if (typeof img.decode === "function") {
          img.decode().catch(() => {}).finally(finish);
        } else {
          finish();
        }
      };
      img.onerror = async () => {
        if (stage === "direct") {
          const gcsPath = extractGcsObjectPath(safeSrc);
          if (gcsPath) {
            try {
              const url = await getDownloadURL(fsRef(storage, gcsPath));
              if (url) {
                loadCandidate("storage", url);
                return;
              }
            } catch {
              // Continuar a proxy
            }
          }
          if (/^https?:\/\//i.test(safeSrc)) {
            loadCandidate("proxy", null);
            return;
          }
        } else if (stage === "storage" && /^https?:\/\//i.test(safeSrc)) {
          loadCandidate("proxy", null);
          return;
        }
        finish();
      };
      img.src = candidateSrc;
    };

    loadCandidate(init.stage, init.resolvedUrl);
  });
}

// Precalienta en segundo plano (con concurrencia limitada) las fotos de productos para evitar pantallas en blanco al entrar al catálogo
export function precargarImagenesProductos(urls = []) {
  if (typeof window === "undefined" || !Array.isArray(urls) || urls.length === 0) return;
  const cola = [];
  const vistas = new Set();
  for (const u of urls) {
    if (!isSafeImageSrc(u)) continue;
    const trimmed = u.trim();
    if (vistas.has(trimmed)) continue;
    vistas.add(trimmed);
    const init = getInitialResolution(trimmed);
    const active = computeActiveSrc(trimmed, init.stage, init.resolvedUrl);
    if (active && decodedImgCache.has(active)) continue;
    if (preloadingSet.has(trimmed)) continue;
    cola.push(trimmed);
  }
  if (cola.length === 0) return;

  const CONCURRENCY = 4;
  let cursor = 0;
  const runWorker = async () => {
    while (cursor < cola.length) {
      const nextUrl = cola[cursor++];
      await preloadSingleUrl(nextUrl);
    }
  };
  for (let i = 0; i < Math.min(CONCURRENCY, cola.length); i++) {
    runWorker();
  }
}

export default function ProductoImagen({
  src,
  alt = "",
  fit = "contain",
  fallback = null,
  style = {},
  imgStyle = {},
  onErrorChange,
}) {
  const safeSrc = useMemo(() => (isSafeImageSrc(src) ? src.trim() : null), [src]);
  const [state, setState] = useState(() => {
    const init = getInitialResolution(safeSrc);
    const active = computeActiveSrc(safeSrc, init.stage, init.resolvedUrl);
    return {
      forSrc: safeSrc,
      stage: init.stage,
      resolvedUrl: init.resolvedUrl,
      loaded: Boolean(active && decodedImgCache.has(active)),
    };
  });

  // Sincronización inmediata si cambia la prop src sin esperar un frame en blanco
  const effective =
    state.forSrc === safeSrc
      ? state
      : (() => {
          const init = getInitialResolution(safeSrc);
          const active = computeActiveSrc(safeSrc, init.stage, init.resolvedUrl);
          return {
            forSrc: safeSrc,
            stage: init.stage,
            resolvedUrl: init.resolvedUrl,
            loaded: Boolean(active && decodedImgCache.has(active)),
          };
        })();

  useEffect(() => {
    if (state.forSrc !== safeSrc) {
      const init = getInitialResolution(safeSrc);
      const active = computeActiveSrc(safeSrc, init.stage, init.resolvedUrl);
      setState({
        forSrc: safeSrc,
        stage: init.stage,
        resolvedUrl: init.resolvedUrl,
        loaded: Boolean(active && decodedImgCache.has(active)),
      });
    }
  }, [safeSrc, state.forSrc]);

  useEffect(() => {
    if (onErrorChange) {
      onErrorChange(effective.stage === "failed");
    }
  }, [effective.stage, onErrorChange]);

  const activeSrc = computeActiveSrc(safeSrc, effective.stage, effective.resolvedUrl);
  const yaDecodificada = Boolean(activeSrc && decodedImgCache.has(activeSrc));

  const tryStorageOrProxy = async () => {
    if (!safeSrc) {
      setState({ forSrc: safeSrc, stage: "failed", resolvedUrl: null, loaded: false });
      return;
    }

    if (effective.stage === "direct") {
      const gcsPath = extractGcsObjectPath(safeSrc);
      if (gcsPath) {
        try {
          const url = await getDownloadURL(fsRef(storage, gcsPath));
          if (url) {
            setState({ forSrc: safeSrc, stage: "storage", resolvedUrl: url, loaded: decodedImgCache.has(url) });
            return;
          }
        } catch {
          // Continúa al proxy si el bucket requiere otro método
        }
      }
      if (/^https?:\/\//i.test(safeSrc)) {
        const proxyUrl = `/api/imagen-proxy?url=${encodeURIComponent(safeSrc)}`;
        setState({ forSrc: safeSrc, stage: "proxy", resolvedUrl: null, loaded: decodedImgCache.has(proxyUrl) });
        return;
      }
      setState({ forSrc: safeSrc, stage: "failed", resolvedUrl: null, loaded: false });
      return;
    }

    if (effective.stage === "storage") {
      if (/^https?:\/\//i.test(safeSrc)) {
        const proxyUrl = `/api/imagen-proxy?url=${encodeURIComponent(safeSrc)}`;
        setState({ forSrc: safeSrc, stage: "proxy", resolvedUrl: null, loaded: decodedImgCache.has(proxyUrl) });
        return;
      }
      setState({ forSrc: safeSrc, stage: "failed", resolvedUrl: null, loaded: false });
      return;
    }

    setState({ forSrc: safeSrc, stage: "failed", resolvedUrl: null, loaded: false });
  };

  if (!safeSrc || effective.stage === "failed" || !activeSrc) {
    return fallback;
  }

  return (
    <img
      src={activeSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      loading="eager"
      decoding={yaDecodificada ? "sync" : "async"}
      onLoad={() => {
        rememberResolved(safeSrc, effective.stage, effective.resolvedUrl);
        rememberDecoded(activeSrc);
        if (!effective.loaded) {
          setState((prev) => (prev.forSrc === safeSrc ? { ...prev, loaded: true } : prev));
        }
      }}
      onError={tryStorageOrProxy}
      style={{
        width: "100%",
        height: "100%",
        objectFit: fit,
        display: "block",
        backgroundColor: effective.loaded || yaDecodificada ? "transparent" : "var(--line-soft)",
        ...style,
        ...imgStyle,
      }}
    />
  );
}
