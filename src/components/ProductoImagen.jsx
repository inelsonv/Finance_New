import React, { useEffect, useMemo, useState } from "react";
import { getDownloadURL, ref as fsRef } from "firebase/storage";
import { storage } from "../firebase";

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
  const [stage, setStage] = useState("direct");
  const [storageResolvedUrl, setStorageResolvedUrl] = useState(null);

  useEffect(() => {
    setStorageResolvedUrl(null);
    if (!safeSrc) {
      setStage("failed");
      return;
    }
    // Evitar error de contenido mixto en sitios HTTPS enviando HTTP directo por proxy
    if (
      typeof window !== "undefined" &&
      window.location?.protocol === "https:" &&
      /^http:\/\//i.test(safeSrc)
    ) {
      setStage("proxy");
      return;
    }
    setStage("direct");
  }, [safeSrc]);

  useEffect(() => {
    if (onErrorChange) {
      onErrorChange(stage === "failed");
    }
  }, [stage, onErrorChange]);

  const tryStorageOrProxy = async () => {
    if (!safeSrc) {
      setStage("failed");
      return;
    }

    if (stage === "direct") {
      const gcsPath = extractGcsObjectPath(safeSrc);
      if (gcsPath) {
        try {
          const url = await getDownloadURL(fsRef(storage, gcsPath));
          if (url) {
            setStorageResolvedUrl(url);
            setStage("storage");
            return;
          }
        } catch {
          // Continúa al proxy si el bucket requiere otro método
        }
      }
      if (/^https?:\/\//i.test(safeSrc)) {
        setStage("proxy");
        return;
      }
      setStage("failed");
      return;
    }

    if (stage === "storage") {
      if (/^https?:\/\//i.test(safeSrc)) {
        setStage("proxy");
        return;
      }
      setStage("failed");
      return;
    }

    setStage("failed");
  };

  if (!safeSrc || stage === "failed") {
    return fallback;
  }

  let activeSrc = safeSrc;
  if (stage === "storage" && storageResolvedUrl) {
    activeSrc = storageResolvedUrl;
  } else if (stage === "proxy") {
    activeSrc = `/api/imagen-proxy?url=${encodeURIComponent(safeSrc)}`;
  }

  return (
    <img
      src={activeSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      loading="lazy"
      decoding="async"
      onError={tryStorageOrProxy}
      style={{
        width: "100%",
        height: "100%",
        objectFit: fit,
        display: "block",
        ...style,
        ...imgStyle,
      }}
    />
  );
}
