import React, { useEffect, useState } from "react";
import { COLORES_TARJETA, resolverLogoEntidadTarjeta } from "./TarjetaVisualDiseno.jsx";
import EntidadLogoBadge, { resolverLogoEntidad } from "./EntidadLogoBadge.jsx";

function MiniSquareLogo({ src, bg = "#ffffff", fit = "cover", alt = "", size = 16, isLocal = false }) {
  const [phase, setPhase] = useState(0);
  useEffect(() => {
    setPhase(0);
  }, [src]);

  if (!src || phase === 2) return null;
  const isExternal = /^https?:\/\//i.test(src);
  const imgSrc =
    phase === 1 && isExternal
      ? `/api/imagen-proxy?url=${encodeURIComponent(src)}`
      : src;

  return (
    <span
      style={{
        width: size,
        height: size,
        borderRadius: 3.5,
        overflow: "hidden",
        background: bg,
        border: "1px solid rgba(255,255,255,0.5)",
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
      }}
    >
      <img
        src={imgSrc}
        alt={alt}
        draggable={false}
        referrerPolicy="no-referrer"
        onError={() => {
          if (phase === 0 && isExternal && !isLocal) setPhase(1);
          else setPhase(2);
        }}
        style={{
          width: "100%",
          height: "100%",
          objectFit: fit,
          display: "block",
        }}
      />
    </span>
  );
}

/**
 * Miniatura compacta de tarjeta bancaria (con su acabado real, logo cuadrado de la entidad
 * y marca Mastercard/Visa) o tarjeta/logo de comercio para programas como Bravísimo.
 */
export default function MiniTarjetaLogoBadge({
  programa,
  tarjeta = null,
  entidad = null,
  entidades = [],
  width = 50,
}) {
  const height = Math.round(width / 1.586);
  const [fotoError, setFotoError] = useState(false);

  const fotoTarjeta = String(tarjeta?.imagenFrente || "").trim();
  const fotoAfiliado = String(entidad?.tarjetaAfiliado?.imagenFrente || "").trim();

  useEffect(() => {
    setFotoError(false);
  }, [fotoTarjeta, fotoAfiliado]);

  // 1. Programa vinculado a tarjeta bancaria (crédito/débito)
  if (tarjeta) {
    if (fotoTarjeta && !fotoError) {
      return (
        <div
          style={{
            width,
            height,
            borderRadius: 6,
            overflow: "hidden",
            position: "relative",
            flexShrink: 0,
            background: "#0f172a",
            boxShadow: "0 2px 6px rgba(0,0,0,0.16), inset 0 0 0 1px rgba(255,255,255,0.18)",
          }}
        >
          <img
            src={fotoTarjeta}
            alt={tarjeta.nombre || programa?.nombre || "Tarjeta"}
            draggable={false}
            referrerPolicy="no-referrer"
            onError={() => setFotoError(true)}
            style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
          />
        </div>
      );
    }

    const colorCfg = COLORES_TARJETA[tarjeta.color] || COLORES_TARJETA.gold;
    const logoTarjeta = resolverLogoEntidadTarjeta(tarjeta, entidades);
    const pos = tarjeta.logoPosicion || "top-left";
    const alignRight = pos === "top-right" || pos === "bottom-right";

    return (
      <div
        style={{
          width,
          height,
          borderRadius: 6,
          background: colorCfg.bg,
          color: colorCfg.text,
          padding: "4px 5px",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          position: "relative",
          overflow: "hidden",
          flexShrink: 0,
          boxShadow: "0 2px 6px rgba(0,0,0,0.16), inset 0 0 0 1px rgba(255,255,255,0.28)",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: alignRight ? "flex-end" : "space-between",
            gap: 2,
          }}
        >
          {logoTarjeta?.src ? (
            <MiniSquareLogo
              src={logoTarjeta.src}
              bg={logoTarjeta.bg}
              fit={logoTarjeta.fit}
              isLocal={logoTarjeta.isLocal}
              alt={tarjeta.entidadName || ""}
              size={13}
            />
          ) : (
            <span
              style={{
                width: 9,
                height: 6,
                borderRadius: 1.5,
                background: colorCfg.chipTone === "silver" ? "#d1d5db" : "#e5c158",
                border: "0.5px solid rgba(0,0,0,0.25)",
                display: "inline-block",
              }}
            />
          )}
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "flex-end",
            justifyContent: "space-between",
            gap: 2,
          }}
        >
          <span
            className="despensa-mono"
            style={{
              fontSize: 7.5,
              fontWeight: 700,
              letterSpacing: "0.02em",
              lineHeight: 1,
              opacity: 0.9,
            }}
          >
            {tarjeta.ultimos4 ? `••${tarjeta.ultimos4.slice(-2)}` : "••"}
          </span>
          {tarjeta.marca === "Mastercard" ? (
            <svg width="14" height="9" viewBox="0 0 24 15" fill="none" aria-hidden="true">
              <circle cx="8.5" cy="7.5" r="6" fill="#EB001B" />
              <circle cx="15.5" cy="7.5" r="6" fill="#F79E1B" />
              <path d="M12 2.75A6 6 0 0 1 14.5 7.5a6 6 0 0 1-2.5 4.75A6 6 0 0 1 9.5 7.5 6 6 0 0 1 12 2.75z" fill="#FF5F00" />
            </svg>
          ) : tarjeta.marca === "Visa" ? (
            <span style={{ fontSize: 6.5, fontWeight: 900, fontStyle: "italic", lineHeight: 1, color: colorCfg.isLight ? "#1434CB" : "#fff" }}>
              VISA
            </span>
          ) : tarjeta.marca === "Amex" ? (
            <span style={{ fontSize: 6, fontWeight: 800, lineHeight: 1 }}>AMEX</span>
          ) : null}
        </div>
      </div>
    );
  }

  // 2. Programa de comercio con tarjeta de afiliado digitalizada (ej. Bravo Bravísimo)
  if (fotoAfiliado && !fotoError) {
    return (
      <div
        style={{
          width,
          height,
          borderRadius: 6,
          overflow: "hidden",
          flexShrink: 0,
          background: "#0f172a",
          boxShadow: "0 2px 6px rgba(0,0,0,0.16), inset 0 0 0 1px rgba(255,255,255,0.16)",
        }}
      >
        <img
          src={fotoAfiliado}
          alt={programa?.nombre || entidad?.name || "Membresía"}
          draggable={false}
          referrerPolicy="no-referrer"
          onError={() => setFotoError(true)}
          style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
        />
      </div>
    );
  }

  // 3. Fallback: tarjeta miniatura limpia con el logo cuadrado de la entidad
  const entidadRef = entidad || {
    name: programa?.entidadName || programa?.nombre || "",
    logoUrl: programa?.entidadLogoUrl || "",
  };
  const logoRes = resolverLogoEntidad(entidadRef);

  if (logoRes?.src) {
    return (
      <div
        style={{
          width,
          height,
          borderRadius: 6,
          background: logoRes.bg === "#d91716"
            ? "linear-gradient(135deg, #e11d1d 0%, #991010 100%)"
            : "linear-gradient(135deg, #1f2937 0%, #111827 100%)",
          padding: "4px 5px",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
          boxShadow: "0 2px 6px rgba(0,0,0,0.14), inset 0 0 0 1px rgba(255,255,255,0.18)",
        }}
      >
        <MiniSquareLogo
          src={logoRes.src}
          bg={logoRes.bg}
          fit={logoRes.fit}
          isLocal={logoRes.isLocal}
          alt={entidadRef.name}
          size={Math.min(24, height - 6)}
        />
      </div>
    );
  }

  return (
    <div style={{ width, display: "flex", justifyContent: "center", flexShrink: 0 }}>
      <EntidadLogoBadge entidad={entidadRef} size={height} />
    </div>
  );
}
