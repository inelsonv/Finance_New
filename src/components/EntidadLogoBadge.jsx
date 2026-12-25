import React, { useEffect, useState } from "react";
import logoBravoLocal from "../assets/images/logo_bravo.webp?inline";

export const LOGO_BRAVO_URL = "https://bravova.superbravo.com.do/assets/img/icons/Bravova.png";

const MATTE_PALETTE = [
  { bg: "#2b5f8a", color: "#ffffff" },
  { bg: "#2d6a4f", color: "#ffffff" },
  { bg: "#8c4a32", color: "#ffffff" },
  { bg: "#5c4b8a", color: "#ffffff" },
  { bg: "#9a6b24", color: "#ffffff" },
  { bg: "#2b6f73", color: "#ffffff" },
];

function hashTexto(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (h * 31 + str.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

export function inicialesEntidad(nombre) {
  const limpio = String(nombre || "")
    .replace(/\b(supermercados?|farmacias?|tiendas?|banco|de|del|la|las|el|los)\b/gi, " ")
    .trim();
  const palabras = (limpio || String(nombre || "")).split(/\s+/).filter(Boolean);
  if (palabras.length === 0) return "?";
  if (palabras.length === 1) return palabras[0].slice(0, 2).toUpperCase();
  return `${palabras[0][0]}${palabras[1][0]}`.toUpperCase();
}

export function resolverLogoEntidad(entidad) {
  if (!entidad) return null;
  const custom = typeof entidad.logoUrl === "string" ? entidad.logoUrl.trim() : "";
  if (custom) {
    if (custom === LOGO_BRAVO_URL || /bravova\.png/i.test(custom)) {
      return {
        src: logoBravoLocal,
        bg: "#d91716",
        fit: "cover",
        isLocal: true,
      };
    }
    return {
      src: custom,
      bg: "#ffffff",
      fit: "cover",
      isLocal: false,
    };
  }
  const nombre = String(entidad.name || entidad.nombre || "").trim();
  if (/bravo/i.test(nombre)) {
    return {
      src: logoBravoLocal,
      bg: "#d91716",
      fit: "cover",
      isLocal: true,
    };
  }
  return null;
}

export function resolverEntidadProducto(producto, entidades = []) {
  if (!producto) return null;
  const lista = Array.isArray(entidades) ? entidades : [];

  if (producto.entidadId) {
    const porId = lista.find((e) => e.docId === producto.entidadId || e.id === producto.entidadId);
    if (porId) return porId;
  }

  const nombreCandidato = String(producto.entidadName || producto.tienda || "").trim();
  if (nombreCandidato) {
    const lower = nombreCandidato.toLowerCase();
    const porNombre = lista.find((e) => {
      const n = String(e.name || "").trim().toLowerCase();
      return n && (n === lower || n.includes(lower) || lower.includes(n));
    });
    if (porNombre) return porNombre;
    return { name: nombreCandidato, type: "Supermercado" };
  }

  const urlRef = String(producto.urlReferencia || "").toLowerCase();
  if (urlRef.includes("superbravo") || urlRef.includes("bravova")) {
    const bravoEntidad = lista.find((e) => /bravo/i.test(e.name || ""));
    if (bravoEntidad) return bravoEntidad;
    return { name: "Supermercados Bravo", type: "Supermercado" };
  }

  return null;
}

export default function EntidadLogoBadge({
  entidad,
  size = 26,
  borderColor = "#ffffff",
  onClick = null,
  title = null,
  style = {},
}) {
  const logo = resolverLogoEntidad(entidad);
  const [stage, setStage] = useState("direct");

  useEffect(() => {
    setStage("direct");
  }, [logo?.src]);

  if (!entidad || !entidad.name) return null;

  const palette = MATTE_PALETTE[hashTexto(entidad.name.toLowerCase()) % MATTE_PALETTE.length];
  const mostrarImg = Boolean(logo?.src) && stage !== "failed";
  const imgSrc =
    stage === "proxy" && logo?.src && /^https?:\/\//i.test(logo.src)
      ? `/api/imagen-proxy?url=${encodeURIComponent(logo.src)}`
      : logo?.src;

  const tooltip = title || entidad.name;
  const baseStyle = {
    width: size,
    height: size,
    borderRadius: "50%",
    overflow: "hidden",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    background: mostrarImg ? logo.bg : palette.bg,
    color: palette.color,
    border: `1.5px solid ${borderColor}`,
    boxSizing: "border-box",
    padding: 0,
    fontSize: Math.max(8, Math.round(size * 0.38)),
    fontWeight: 700,
    letterSpacing: "-0.02em",
    lineHeight: 1,
    boxShadow: "none",
    cursor: onClick ? "pointer" : "default",
    ...style,
  };

  const contenido = mostrarImg ? (
    <img
      src={imgSrc}
      alt={entidad.name}
      width={size}
      height={size}
      loading="eager"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => {
        if (stage === "direct" && !logo.isLocal && /^https?:\/\//i.test(logo.src)) {
          setStage("proxy");
        } else {
          setStage("failed");
        }
      }}
      style={{
        width: "100%",
        height: "100%",
        objectFit: logo.fit || "cover",
        display: "block",
        pointerEvents: "none",
      }}
    />
  ) : (
    <span>{inicialesEntidad(entidad.name)}</span>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onClick(e);
        }}
        title={tooltip}
        aria-label={tooltip}
        style={baseStyle}
      >
        {contenido}
      </button>
    );
  }

  return (
    <span title={tooltip} aria-label={tooltip} style={baseStyle}>
      {contenido}
    </span>
  );
}
