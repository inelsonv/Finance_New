import React, { useEffect, useId, useState } from "react";
import AumentoPctInline from "./AumentoPctInline.jsx";
import { resolverLogoEntidad } from "./EntidadLogoBadge.jsx";

export const COLORES_TARJETA = {
  gold: {
    label: "Oro / Gold",
    tierLabel: "GOLD",
    bg: "linear-gradient(132deg, #f6e7b8 0%, #e5c670 28%, #cfa442 58%, #b38527 84%, #8d6416 100%)",
    swatch: "linear-gradient(135deg, #f5e2a8 0%, #cfa442 55%, #8f6718 100%)",
    text: "#2c1e05",
    subtext: "rgba(44, 30, 5, 0.76)",
    isLight: true,
    waveStroke: "rgba(120, 82, 12, 0.17)",
    waveAccent: "rgba(255, 248, 220, 0.42)",
    chipTone: "gold",
    borderGlow: "rgba(255, 247, 214, 0.55)",
  },
  popular_azul: {
    label: "Popular Azul",
    tierLabel: "CLÁSICA",
    bg: "linear-gradient(134deg, #0058a8 0%, #003a7a 46%, #00234f 100%)",
    swatch: "linear-gradient(135deg, #0064bd 0%, #003a7a 55%, #001f49 100%)",
    text: "#f8fbff",
    subtext: "rgba(230, 242, 255, 0.82)",
    isLight: false,
    waveStroke: "rgba(120, 195, 255, 0.18)",
    waveAccent: "rgba(245, 183, 59, 0.34)",
    chipTone: "gold",
    borderGlow: "rgba(147, 197, 253, 0.32)",
  },
  platino: {
    label: "Platino",
    tierLabel: "PLATINUM",
    bg: "linear-gradient(134deg, #f3f5f8 0%, #d7dde5 34%, #b3bcc7 68%, #88929e 100%)",
    swatch: "linear-gradient(135deg, #f3f5f8 0%, #b7c0cb 58%, #808995 100%)",
    text: "#1d2530",
    subtext: "rgba(29, 37, 48, 0.74)",
    isLight: true,
    waveStroke: "rgba(30, 41, 59, 0.13)",
    waveAccent: "rgba(255, 255, 255, 0.45)",
    chipTone: "silver",
    borderGlow: "rgba(255, 255, 255, 0.55)",
  },
  negro: {
    label: "Negro / Black",
    tierLabel: "BLACK",
    bg: "linear-gradient(135deg, #323741 0%, #191c22 46%, #0b0c10 100%)",
    swatch: "linear-gradient(135deg, #3a3f4a 0%, #17191e 55%, #090a0d 100%)",
    text: "#f4f5f7",
    subtext: "rgba(229, 231, 235, 0.78)",
    isLight: false,
    waveStroke: "rgba(218, 182, 102, 0.22)",
    waveAccent: "rgba(255, 255, 255, 0.14)",
    chipTone: "gold",
    borderGlow: "rgba(218, 182, 102, 0.28)",
  },
  azul: {
    label: "Azul Marino",
    tierLabel: "",
    bg: "linear-gradient(135deg, #2d6db2 0%, #1b4478 52%, #0e2647 100%)",
    swatch: "linear-gradient(135deg, #3a7ec7 0%, #1b4478 60%, #0e2647 100%)",
    text: "#f4f8fd",
    subtext: "rgba(226, 239, 252, 0.8)",
    isLight: false,
    waveStroke: "rgba(180, 218, 255, 0.16)",
    waveAccent: "rgba(255, 255, 255, 0.14)",
    chipTone: "gold",
    borderGlow: "rgba(186, 220, 255, 0.28)",
  },
  rojo: {
    label: "Rojo Rubí",
    tierLabel: "",
    bg: "linear-gradient(135deg, #c93d3d 0%, #8e1d23 54%, #570f14 100%)",
    swatch: "linear-gradient(135deg, #d14444 0%, #8e1d23 60%, #570f14 100%)",
    text: "#fdf4f3",
    subtext: "rgba(253, 232, 230, 0.8)",
    isLight: false,
    waveStroke: "rgba(255, 200, 195, 0.16)",
    waveAccent: "rgba(255, 226, 175, 0.2)",
    chipTone: "gold",
    borderGlow: "rgba(255, 196, 196, 0.26)",
  },
  verde: {
    label: "Verde Esmeralda",
    tierLabel: "",
    bg: "linear-gradient(135deg, #2e845c 0%, #1c5a3d 54%, #103725 100%)",
    swatch: "linear-gradient(135deg, #359467 0%, #1c5a3d 60%, #103725 100%)",
    text: "#f2fbf6",
    subtext: "rgba(220, 247, 232, 0.82)",
    isLight: false,
    waveStroke: "rgba(176, 240, 206, 0.16)",
    waveAccent: "rgba(255, 255, 255, 0.14)",
    chipTone: "gold",
    borderGlow: "rgba(167, 243, 208, 0.26)",
  },
  rose_gold: {
    label: "Oro Rosa",
    tierLabel: "GOLD",
    bg: "linear-gradient(134deg, #f6d7cc 0%, #dfa694 42%, #be7a66 78%, #935645 100%)",
    swatch: "linear-gradient(135deg, #f5d4c8 0%, #cf8d79 58%, #915443 100%)",
    text: "#351a12",
    subtext: "rgba(53, 26, 18, 0.74)",
    isLight: true,
    waveStroke: "rgba(110, 46, 30, 0.14)",
    waveAccent: "rgba(255, 244, 238, 0.42)",
    chipTone: "gold",
    borderGlow: "rgba(255, 236, 228, 0.48)",
  },
};

export const POSICIONES_LOGO = [
  { id: "top-left", label: "Arriba izq." },
  { id: "top-right", label: "Arriba der." },
  { id: "bottom-left", label: "Abajo izq." },
  { id: "bottom-right", label: "Abajo der." },
];

export const BANCOS_DISENO = [
  { id: "auto", label: "Automático (según entidad)" },
  { id: "popular", label: "Banco Popular" },
  { id: "banreservas", label: "Banreservas" },
  { id: "bhd", label: "Banco BHD" },
  { id: "qik", label: "Qik" },
  { id: "scotiabank", label: "Scotiabank" },
  { id: "apap", label: "APAP" },
  { id: "generico", label: "Solo texto del banco" },
];

function normalizarTexto(s) {
  return String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

export function resolverEntidadTarjeta(tarjeta, entidades = []) {
  if (!tarjeta || !Array.isArray(entidades) || entidades.length === 0) return null;
  if (tarjeta.entidadId) {
    const byId = entidades.find(
      (e) => e.docId === tarjeta.entidadId || e.id === tarjeta.entidadId
    );
    if (byId) return byId;
  }
  const targetName = normalizarTexto(tarjeta.entidadName);
  if (targetName) {
    const exact = entidades.find((e) => normalizarTexto(e.name || e.nombre) === targetName);
    if (exact) return exact;
    const partial = entidades.find((e) => {
      const n = normalizarTexto(e.name || e.nombre);
      return n && (n.includes(targetName) || targetName.includes(n));
    });
    if (partial) return partial;
  }
  return null;
}

export function resolverLogoEntidadTarjeta(tarjeta, entidades = []) {
  const entidad = resolverEntidadTarjeta(tarjeta, entidades);
  if (entidad) {
    const resolved = resolverLogoEntidad(entidad);
    if (resolved?.src) {
      return {
        ...resolved,
        entidadName: entidad.name || entidad.nombre || tarjeta?.entidadName || "",
      };
    }
  }
  const directUrl = String(tarjeta?.entidadLogoUrl || "").trim();
  if (directUrl) {
    const resolved = resolverLogoEntidad({
      logoUrl: directUrl,
      name: tarjeta?.entidadName || "",
    });
    if (resolved?.src) {
      return {
        ...resolved,
        entidadName: tarjeta?.entidadName || "",
      };
    }
  }
  return null;
}

export function detectarBancoTarjeta(tarjeta) {
  const override = String(tarjeta?.disenoBanco || "").trim().toLowerCase();
  if (override && override !== "auto") return override;
  const txt = normalizarTexto(`${tarjeta?.entidadName || ""} ${tarjeta?.nombre || ""}`);
  if (txt.includes("popular") || /\bbpd\b/.test(txt)) return "popular";
  if (txt.includes("banreservas") || txt.includes("reservas")) return "banreservas";
  if (/\bbhd\b/.test(txt)) return "bhd";
  if (/\bqik\b/.test(txt)) return "qik";
  if (txt.includes("scotia")) return "scotiabank";
  if (/\bapap\b/.test(txt)) return "apap";
  return "generico";
}

function EmvChipSvg({ tone = "gold" }) {
  const uid = useId();
  const isSilver = tone === "silver";
  const gradId = `${isSilver ? "emv-chip-silver" : "emv-chip-gold"}-${uid.replace(/:/g, "")}`;
  const stroke = isSilver ? "rgba(55, 65, 81, 0.42)" : "rgba(104, 68, 12, 0.48)";
  return (
    <svg width="34" height="25" viewBox="0 0 36 26" fill="none" aria-hidden="true" style={{ display: "block", flexShrink: 0 }}>
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="36" y2="26" gradientUnits="userSpaceOnUse">
          {isSilver ? (
            <>
              <stop offset="0%" stopColor="#f3f4f6" />
              <stop offset="45%" stopColor="#cbd5e1" />
              <stop offset="100%" stopColor="#94a3b8" />
            </>
          ) : (
            <>
              <stop offset="0%" stopColor="#fdf0be" />
              <stop offset="42%" stopColor="#dfb656" />
              <stop offset="100%" stopColor="#aa7e24" />
            </>
          )}
        </linearGradient>
      </defs>
      <rect x="0.75" y="0.75" width="34.5" height="24.5" rx="4.2" fill={`url(#${gradId})`} stroke={stroke} strokeWidth="1" />
      <line x1="12" y1="1" x2="12" y2="25" stroke={stroke} strokeWidth="0.95" />
      <line x1="24" y1="1" x2="24" y2="25" stroke={stroke} strokeWidth="0.95" />
      <line x1="1" y1="9" x2="12" y2="9" stroke={stroke} strokeWidth="0.95" />
      <line x1="1" y1="17" x2="12" y2="17" stroke={stroke} strokeWidth="0.95" />
      <line x1="24" y1="9" x2="35" y2="9" stroke={stroke} strokeWidth="0.95" />
      <line x1="24" y1="17" x2="35" y2="17" stroke={stroke} strokeWidth="0.95" />
      <rect x="13.5" y="7" width="9" height="12" rx="2" fill="none" stroke={stroke} strokeWidth="0.9" />
    </svg>
  );
}

function ContactlessSvg({ color }) {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ display: "block", opacity: 0.72 }}>
      <path d="M8.2 9.4a4.2 4.2 0 0 1 0 5.2" stroke={color} strokeWidth="1.9" strokeLinecap="round" />
      <path d="M11.6 7a7.8 7.8 0 0 1 0 10" stroke={color} strokeWidth="1.9" strokeLinecap="round" />
      <path d="M15 4.7a11.3 11.3 0 0 1 0 14.6" stroke={color} strokeWidth="1.9" strokeLinecap="round" />
    </svg>
  );
}

function EntitySquareLogo({ logo, size = 28, onAllFailed }) {
  const [phase, setPhase] = useState(0); // 0 = direct, 1 = proxy, 2 = failed

  useEffect(() => {
    setPhase(0);
  }, [logo?.src]);

  if (!logo?.src || phase === 2) return null;

  const isExternal = /^https?:\/\//i.test(logo.src);
  const imgSrc =
    phase === 1 && isExternal
      ? `/api/imagen-proxy?url=${encodeURIComponent(logo.src)}`
      : logo.src;

  return (
    <span
      style={{
        width: size,
        height: size,
        borderRadius: 6,
        overflow: "hidden",
        background: logo.bg || "#ffffff",
        border: "1px solid rgba(255, 255, 255, 0.45)",
        boxShadow: "0 2px 6px rgba(0, 0, 0, 0.22)",
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
      }}
    >
      <img
        src={imgSrc}
        alt={logo.entidadName || "Logo entidad"}
        draggable={false}
        referrerPolicy="no-referrer"
        onError={() => {
          if (phase === 0 && isExternal && !logo.isLocal) {
            setPhase(1);
          } else {
            setPhase(2);
            onAllFailed?.();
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
    </span>
  );
}

function BankEmblem({ bancoId, entidadName, isLight, textColor, logoEntidad, alignRight = false, compact = false }) {
  const [logoFailed, setLogoFailed] = useState(false);

  useEffect(() => {
    setLogoFailed(false);
  }, [logoEntidad?.src]);

  if (logoEntidad?.src && !logoFailed) {
    const labelText = String(logoEntidad.entidadName || entidadName || "").trim();
    return (
      <div
        style={{
          display: "inline-flex",
          flexDirection: alignRight ? "row-reverse" : "row",
          alignItems: "center",
          gap: 7,
          minWidth: 0,
          maxWidth: compact ? 150 : 190,
        }}
      >
        <EntitySquareLogo
          logo={logoEntidad}
          size={compact ? 26 : 30}
          onAllFailed={() => setLogoFailed(true)}
        />
        {labelText && (
          <span
            style={{
              fontSize: compact ? 9.5 : 10.5,
              fontWeight: 800,
              letterSpacing: "0.06em",
              textTransform: "uppercase",
              color: textColor,
              opacity: 0.94,
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
              textAlign: alignRight ? "right" : "left",
              textShadow: isLight ? "0 1px 0 rgba(255,255,255,0.28)" : "0 1px 2px rgba(0,0,0,0.3)",
            }}
          >
            {labelText}
          </span>
        )}
      </div>
    );
  }

  if (bancoId === "popular") {
    const primary = isLight ? "#003876" : "#ffffff";
    const accent = isLight ? "#c97a08" : "#f5b73b";
    return (
      <div style={{ display: "inline-flex", flexDirection: alignRight ? "row-reverse" : "row", alignItems: "center", gap: 6, minWidth: 0 }}>
        <svg width="22" height="22" viewBox="0 0 28 28" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
          <rect x="1.5" y="1.5" width="25" height="25" rx="5.5" fill={primary} fillOpacity={isLight ? 0.14 : 0.18} stroke={primary} strokeWidth="1.5" />
          <path
            d="M10.2 20.6V7.8h5.2c2.7 0 4.5 1.55 4.5 4.05 0 2.55-1.8 4.1-4.5 4.1h-2.55v4.65H10.2zm2.65-6.95h2.3c1.3 0 2.05-.65 2.05-1.8s-.75-1.8-2.05-1.8h-2.3v3.6z"
            fill={primary}
          />
          <path d="M17.5 17.6a6.4 6.4 0 0 1-5.8 3.6" stroke={accent} strokeWidth="2.2" strokeLinecap="round" />
        </svg>
        <div style={{ display: "flex", flexDirection: "column", lineHeight: 1, textAlign: alignRight ? "right" : "left" }}>
          <span
            style={{
              fontSize: 11.5,
              fontWeight: 800,
              letterSpacing: "0.11em",
              color: primary,
              fontFamily: "system-ui, -apple-system, sans-serif",
            }}
          >
            POPULAR
          </span>
          <span
            style={{
              fontSize: 6.5,
              fontWeight: 600,
              letterSpacing: "0.14em",
              color: isLight ? "rgba(0, 56, 118, 0.72)" : "rgba(255, 255, 255, 0.7)",
              marginTop: 1,
            }}
          >
            BANCO POPULAR
          </span>
        </div>
      </div>
    );
  }

  if (bancoId === "banreservas") {
    const primary = isLight ? "#004b87" : "#ffffff";
    const accent = "#f58220";
    return (
      <div style={{ display: "inline-flex", flexDirection: alignRight ? "row-reverse" : "row", alignItems: "center", gap: 6, minWidth: 0 }}>
        <svg width="20" height="20" viewBox="0 0 28 28" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
          <path d="M4 17.5c3.5-5.5 9-7.5 19.5-5.8-4.5 2.2-10.2 3.8-13.5 7.8-2.2-.5-4.3-1-6-2z" fill={primary} />
          <path d="M5.5 12c3.5-4.4 8.8-6 17.5-4.5-3.8 1.6-8.7 3-12 6.2-2-.4-3.9-.9-5.5-1.7z" fill={accent} />
        </svg>
        <span style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: "0.08em", color: primary }}>
          BANRESERVAS
        </span>
      </div>
    );
  }

  if (bancoId === "bhd") {
    const primary = isLight ? "#00693e" : "#ffffff";
    const accent = isLight ? "#00a859" : "#4ade80";
    return (
      <div style={{ display: "inline-flex", flexDirection: alignRight ? "row-reverse" : "row", alignItems: "center", gap: 6, minWidth: 0 }}>
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
          <rect x="3" y="3" width="18" height="18" rx="4.5" fill={accent} fillOpacity={isLight ? 0.18 : 0.22} stroke={accent} strokeWidth="1.6" />
          <path d="M8 7.5h4.2c1.8 0 2.9.9 2.9 2.2 0 .95-.55 1.65-1.45 1.95 1.1.25 1.8 1.05 1.8 2.15 0 1.5-1.2 2.45-3.15 2.45H8V7.5z" fill={primary} />
        </svg>
        <span style={{ fontSize: 12, fontWeight: 800, letterSpacing: "0.09em", color: primary }}>
          BHD
        </span>
      </div>
    );
  }

  if (bancoId === "qik") {
    const primary = isLight ? "#1b254b" : "#ffffff";
    const accent = "#38bdf8";
    return (
      <div style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
        <span style={{ fontSize: 15, fontWeight: 900, letterSpacing: "-0.04em", color: primary, lineHeight: 1 }}>
          qik<span style={{ color: accent }}>.</span>
        </span>
      </div>
    );
  }

  if (bancoId === "scotiabank") {
    const primary = isLight ? "#c8102e" : "#ffffff";
    const accent = "#ef4444";
    return (
      <div style={{ display: "inline-flex", flexDirection: alignRight ? "row-reverse" : "row", alignItems: "center", gap: 5 }}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
          <circle cx="12" cy="12" r="9.5" stroke={accent} strokeWidth="1.8" />
          <path d="M15.2 8.2c-2.6-1.2-6.2-.2-6.2 2 0 2.4 6.2 1.4 6.2 4 0 2.2-3.5 3.1-6.4 1.8" stroke={primary} strokeWidth="2" strokeLinecap="round" />
        </svg>
        <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.03em", color: primary }}>
          Scotiabank
        </span>
      </div>
    );
  }

  if (bancoId === "apap") {
    const primary = isLight ? "#004c97" : "#ffffff";
    return (
      <span style={{ fontSize: 12, fontWeight: 800, letterSpacing: "0.1em", color: primary }}>
        APAP
      </span>
    );
  }

  return (
    <span
      style={{
        fontSize: 11,
        fontWeight: 700,
        letterSpacing: "0.06em",
        textTransform: "uppercase",
        color: textColor,
        opacity: 0.9,
        whiteSpace: "nowrap",
        overflow: "hidden",
        textOverflow: "ellipsis",
        maxWidth: 165,
      }}
    >
      {entidadName || "Banco"}
    </span>
  );
}

export function MarcaLogo({ marca, isLight = false, compact = false }) {
  if (marca === "Mastercard") {
    const w = compact ? 34 : 44;
    return (
      <div style={{ display: "inline-flex", flexDirection: "column", alignItems: "center", lineHeight: 1, flexShrink: 0 }}>
        <svg width={w} height={compact ? 22 : 25} viewBox="0 0 46 28" fill="none" aria-label="Mastercard" style={{ display: "block" }}>
          <circle cx="16.5" cy="14" r="11.5" fill="#EB001B" />
          <circle cx="29.5" cy="14" r="11.5" fill="#F79E1B" />
          <path
            d="M23 4.96A11.46 11.46 0 0 1 28 14a11.46 11.46 0 0 1-5 9.04A11.46 11.46 0 0 1 18 14a11.46 11.46 0 0 1 5-9.04z"
            fill="#FF5F00"
          />
        </svg>
        {!compact && (
          <span
            style={{
              fontSize: 7.5,
              fontWeight: 700,
              letterSpacing: "0.02em",
              color: isLight ? "rgba(38, 26, 6, 0.85)" : "rgba(255, 255, 255, 0.9)",
              marginTop: -1,
              fontFamily: "system-ui, -apple-system, sans-serif",
            }}
          >
            mastercard
          </span>
        )}
      </div>
    );
  }
  if (marca === "Visa") {
    const fill = isLight ? "#1434CB" : "#ffffff";
    return (
      <svg width={compact ? 38 : 48} height={compact ? 14 : 18} viewBox="0 0 64 22" fill="none" aria-label="Visa" style={{ display: "block", flexShrink: 0 }}>
        <text
          x="32"
          y="17.5"
          textAnchor="middle"
          fill={fill}
          fontFamily="system-ui, -apple-system, sans-serif"
          fontStyle="italic"
          fontWeight="900"
          fontSize="20"
          letterSpacing="0.04em"
        >
          VISA
        </text>
        <path d="M5 4.2h10.5l-1.6 2.3H6.5L5 4.2z" fill="#F7B600" />
      </svg>
    );
  }
  if (marca === "Amex") {
    return (
      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          padding: compact ? "2px 5px" : "3px 7px",
          borderRadius: 4,
          border: `1.2px solid ${isLight ? "rgba(0, 79, 138, 0.55)" : "rgba(255, 255, 255, 0.55)"}`,
          background: isLight ? "rgba(0, 111, 207, 0.12)" : "rgba(255, 255, 255, 0.12)",
          color: isLight ? "#004f8a" : "#ffffff",
          fontWeight: 800,
          fontSize: compact ? 9 : 10,
          letterSpacing: "0.08em",
        }}
      >
        AMEX
      </span>
    );
  }
  return null;
}

/**
 * Emulación realista de tarjeta bancaria (oro/gold, popular azul, platino, black, etc.)
 * tomando el logo cuadrado de la entidad seleccionada y permitiendo ubicarlo en cualquiera
 * de las 4 esquinas sin solapar el chip, los saldos ni el logo de Mastercard/Visa/Amex.
 */
export function EmulatedCardVisual({ tarjeta, entidades = [] }) {
  const c = COLORES_TARJETA[tarjeta?.color] || COLORES_TARJETA.azul;
  const bancoId = detectarBancoTarjeta(tarjeta);
  const logoEntidad = resolverLogoEntidadTarjeta(tarjeta, entidades);
  const logoPos = POSICIONES_LOGO.some((p) => p.id === tarjeta?.logoPosicion)
    ? tarjeta.logoPosicion
    : "top-left";
  const tierText = c.tierLabel || (tarjeta?.tipoTarjeta === "Débito" ? "DÉBITO" : "");

  const saldosBlock = (
    <div style={{ fontSize: 10, lineHeight: 1.35, color: c.text, opacity: 0.92, minWidth: 0 }}>
      {tarjeta?.saldoActual != null && (
        <div className="despensa-mono" style={{ fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>
          RD$ {Number(tarjeta.saldoActual).toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          <AumentoPctInline actual={tarjeta.saldoActual} anterior={tarjeta.saldoAnterior} prefijo="RD$" color="currentColor" />
        </div>
      )}
      {tarjeta?.tieneMonedaSecundaria && tarjeta?.saldoActualUSD != null && (
        <div className="despensa-mono" style={{ fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>
          US$ {Number(tarjeta.saldoActualUSD).toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          <AumentoPctInline actual={tarjeta.saldoActualUSD} anterior={tarjeta.saldoAnteriorUSD} prefijo="US$" color="currentColor" />
        </div>
      )}
    </div>
  );

  const tierBlock = tierText ? (
    <span
      style={{
        fontSize: 9.5,
        fontWeight: 700,
        letterSpacing: "0.16em",
        color: c.subtext,
        marginTop: 2,
        flexShrink: 0,
      }}
    >
      {tierText}
    </span>
  ) : (
    <span />
  );

  const bankBlock = (alignRight, compact = false) => (
    <BankEmblem
      bancoId={bancoId}
      entidadName={tarjeta?.entidadName}
      isLight={c.isLight}
      textColor={c.text}
      logoEntidad={logoEntidad}
      alignRight={alignRight}
      compact={compact}
    />
  );

  let topLeft = null;
  let topRight = null;
  let bottomLeft = null;
  let bottomRight = null;

  if (logoPos === "top-right") {
    topLeft = tierBlock;
    topRight = bankBlock(true, false);
    bottomLeft = saldosBlock;
    bottomRight = <MarcaLogo marca={tarjeta?.marca} isLight={c.isLight} />;
  } else if (logoPos === "bottom-left") {
    topLeft = saldosBlock;
    topRight = tierBlock;
    bottomLeft = bankBlock(false, true);
    bottomRight = <MarcaLogo marca={tarjeta?.marca} isLight={c.isLight} />;
  } else if (logoPos === "bottom-right") {
    topLeft = tierBlock;
    topRight = <MarcaLogo marca={tarjeta?.marca} isLight={c.isLight} compact />;
    bottomLeft = saldosBlock;
    bottomRight = bankBlock(true, true);
  } else {
    topLeft = bankBlock(false, false);
    topRight = tierBlock;
    bottomLeft = saldosBlock;
    bottomRight = <MarcaLogo marca={tarjeta?.marca} isLight={c.isLight} />;
  }

  return (
    <div
      style={{
        width: "100%",
        maxWidth: 300,
        aspectRatio: "1.586 / 1",
        borderRadius: 14,
        background: c.bg,
        color: c.text,
        padding: "13px 16px 12px",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        boxShadow: "0 10px 24px rgba(0, 0, 0, 0.22), 0 2px 6px rgba(0, 0, 0, 0.12)",
        position: "relative",
        overflow: "hidden",
        flexShrink: 0,
        userSelect: "none",
      }}
    >
      {/* Brillo satinado diagonal + textura metálica fina */}
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          inset: 0,
          background:
            "radial-gradient(ellipse 85% 65% at 14% 8%, rgba(255,255,255,0.34) 0%, rgba(255,255,255,0) 62%), repeating-linear-gradient(125deg, rgba(255,255,255,0.03) 0px, rgba(255,255,255,0.03) 1px, transparent 1px, transparent 3px)",
          pointerEvents: "none",
        }}
      />

      {/* Ondas arquitectónicas metálicas estilo tarjeta bancaria real */}
      <svg
        aria-hidden="true"
        viewBox="0 0 320 202"
        preserveAspectRatio="none"
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          pointerEvents: "none",
        }}
      >
        <path
          d="M-20 164 C 68 118, 152 184, 248 92 C 282 60, 308 32, 336 18"
          fill="none"
          stroke={c.waveAccent}
          strokeWidth="2.4"
        />
        <path
          d="M-20 176 C 72 130, 158 194, 256 102 C 288 72, 314 44, 340 30"
          fill="none"
          stroke={c.waveStroke}
          strokeWidth="1.4"
        />
        <path
          d="M-20 188 C 78 144, 166 204, 266 114 C 296 86, 320 60, 344 46"
          fill="none"
          stroke={c.waveStroke}
          strokeWidth="1.1"
        />
        <circle cx="268" cy="44" r="68" fill="none" stroke={c.waveStroke} strokeWidth="1" />
        <circle cx="268" cy="44" r="94" fill="none" stroke={c.waveStroke} strokeWidth="0.9" />
      </svg>

      {/* Bisel interior físico */}
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          inset: 0,
          borderRadius: 14,
          boxShadow: `inset 0 0 0 1px ${c.borderGlow}, inset 0 1px 0 rgba(255,255,255,0.34)`,
          pointerEvents: "none",
          zIndex: 3,
        }}
      />

      {/* Fila superior */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8, position: "relative", zIndex: 2, minHeight: 28 }}>
        {topLeft}
        {topRight}
      </div>

      {/* Fila intermedia: Chip EMV metálico + contactless + dígitos */}
      <div style={{ position: "relative", zIndex: 2 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 7 }}>
          <EmvChipSvg tone={c.chipTone} />
          <ContactlessSvg color={c.text} />
        </div>
        <div
          className="despensa-mono"
          style={{
            fontSize: 13.5,
            fontWeight: 600,
            letterSpacing: "0.12em",
            lineHeight: 1.2,
            marginBottom: 4,
            textShadow: c.isLight ? "0 1px 0 rgba(255,255,255,0.35)" : "0 1px 2px rgba(0,0,0,0.35)",
          }}
        >
          •••• •••• •••• {tarjeta?.ultimos4 || "••••"}
        </div>
        <div
          style={{
            fontSize: 10.5,
            fontWeight: 700,
            textTransform: "uppercase",
            letterSpacing: "0.05em",
            color: c.subtext,
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
          }}
        >
          {tarjeta?.nombre || "Tarjeta"}
        </div>
      </div>

      {/* Fila inferior */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 8, position: "relative", zIndex: 2, minHeight: 26 }}>
        {bottomLeft}
        {bottomRight}
      </div>
    </div>
  );
}

/**
 * Selector táctil de acabado/color, red (Mastercard/Visa/Amex) y posición del logo cuadrado de la entidad.
 */
export function TarjetaDisenoPicker({
  color,
  marca,
  logoPosicion = "top-left",
  entidad = null,
  entidadName = "",
  onChangeColor,
  onChangeMarca,
  onChangeLogoPosicion,
  marcas = ["Mastercard", "Visa", "Amex", "Otra"],
}) {
  const logoResuelto = entidad ? resolverLogoEntidad(entidad) : null;
  const nombreEntidad = entidad?.name || entidad?.nombre || entidadName || "";

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div>
        <div style={{ fontSize: 11, fontWeight: 600, color: "var(--ink-soft)", marginBottom: 6 }}>
          Diseño y acabado de la tarjeta
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(96px, 1fr))", gap: 6 }}>
          {Object.entries(COLORES_TARJETA).map(([key, item]) => {
            const active = (color || "azul") === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => onChangeColor(key)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "6px 7px",
                  borderRadius: 8,
                  border: active ? "1.5px solid var(--ink)" : "1px solid var(--line)",
                  background: active ? "var(--paper)" : "var(--card)",
                  cursor: "pointer",
                  textAlign: "left",
                  minWidth: 0,
                }}
              >
                <span
                  style={{
                    width: 22,
                    height: 15,
                    borderRadius: 3.5,
                    background: item.swatch,
                    border: "1px solid rgba(0,0,0,0.16)",
                    flexShrink: 0,
                  }}
                />
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: active ? 700 : 500,
                    color: "var(--ink)",
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
        <div>
          <div style={{ fontSize: 11, fontWeight: 600, color: "var(--ink-soft)", marginBottom: 5 }}>
            Red / Logo
          </div>
          <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
            {marcas.map((m) => {
              const active = marca === m;
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => onChangeMarca(m)}
                  style={{
                    padding: "5px 9px",
                    borderRadius: 7,
                    fontSize: 11.5,
                    fontWeight: active ? 700 : 500,
                    border: active ? "1.5px solid var(--ink)" : "1px solid var(--line)",
                    background: active ? "var(--ink)" : "var(--card)",
                    color: active ? "var(--card)" : "var(--ink-soft)",
                    cursor: "pointer",
                    whiteSpace: "nowrap",
                  }}
                >
                  {m}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div style={{ fontSize: 11, fontWeight: 600, color: "var(--ink-soft)", marginBottom: 5 }}>
            Posición del logo
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 4 }}>
            {POSICIONES_LOGO.map((pos) => {
              const active = (logoPosicion || "top-left") === pos.id;
              return (
                <button
                  key={pos.id}
                  type="button"
                  onClick={() => onChangeLogoPosicion?.(pos.id)}
                  style={{
                    padding: "5px 7px",
                    borderRadius: 7,
                    fontSize: 11,
                    fontWeight: active ? 700 : 500,
                    border: active ? "1.5px solid var(--ink)" : "1px solid var(--line)",
                    background: active ? "var(--ink)" : "var(--card)",
                    color: active ? "var(--card)" : "var(--ink-soft)",
                    cursor: "pointer",
                    whiteSpace: "nowrap",
                  }}
                >
                  {pos.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {nombreEntidad && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "7px 10px",
            borderRadius: 8,
            border: "1px solid var(--line-soft)",
            background: "var(--card)",
            fontSize: 11.5,
            color: "var(--ink-soft)",
          }}
        >
          {logoResuelto?.src ? (
            <>
              <EntitySquareLogo logo={{ ...logoResuelto, entidadName: nombreEntidad }} size={22} />
              <span>
                Logo cuadrado asociado automáticamente de <strong style={{ color: "var(--ink)" }}>{nombreEntidad}</strong>
              </span>
            </>
          ) : (
            <span>
              Entidad <strong style={{ color: "var(--ink)" }}>{nombreEntidad}</strong>: si le agregas un logo en Entidades, aparecerá automáticamente aquí.
            </span>
          )}
        </div>
      )}
    </div>
  );
}
