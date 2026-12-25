import React, { useEffect, useRef, useState } from "react";
import { EMPLEADOS_AGENTES } from "../lib/agentesConfig";

function resolverClaseMovimiento(id) {
  if (id === "financiero") return "agente-vivo-financiero";
  if (id === "compras") return "agente-vivo-compras";
  return "agente-vivo-asistente";
}

export default function EmpleadoAvatar({
  agente,
  agenteId,
  size = 36,
  ringColor = null,
  interactive = false,
  className = "",
  style = {},
}) {
  const [imgError, setImgError] = useState(false);
  // Fases dentro del círculo: "idle" | "blink-in" | "gesto" | "blink-out"
  const [fase, setFase] = useState("idle");
  const [animKey, setAnimKey] = useState(0);
  const timersRef = useRef([]);
  const rafRef = useRef(null);

  const info =
    agente ||
    EMPLEADOS_AGENTES[agenteId] ||
    EMPLEADOS_AGENTES["asistente-personal"];

  const limpiarTimers = () => {
    for (const id of timersRef.current) clearTimeout(id);
    timersRef.current = [];
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  };

  useEffect(() => {
    return () => limpiarTimers();
  }, []);

  const borderStyle = ringColor ? `2px solid ${ringColor}` : "none";
  const bgAvatar = info.colorAvatarBg || info.colorFondo || "var(--line-soft)";
  const movClass = resolverClaseMovimiento(info.id);
  const animando = fase !== "idle";
  const tieneFrames = Boolean(interactive && info.avatarBlink && info.avatarGesto);

  const dispararGesto = (e) => {
    if (!interactive) return;
    e.stopPropagation();
    limpiarTimers();
    setFase("idle");

    rafRef.current = requestAnimationFrame(() => {
      setAnimKey((k) => k + 1);
      // 1) Pestañeo natural breve
      setFase("blink-in");
      // 2) Gesto realista dentro del círculo (hombros, cabello, expresión)
      const t1 = setTimeout(() => setFase("gesto"), 135);
      // 3) Pestañeo suave al volver
      const t2 = setTimeout(() => setFase("blink-out"), 960);
      // 4) Reposo natural
      const t3 = setTimeout(() => setFase("idle"), 1110);
      timersRef.current = [t1, t2, t3];
    });
  };

  const baseImgStyle = {
    position: "absolute",
    inset: 0,
    width: "100%",
    height: "100%",
    objectFit: "cover",
    display: "block",
    pointerEvents: "none",
    transition: "opacity 150ms ease-in-out",
  };

  const mostrarIdle = fase === "idle";
  const mostrarBlink = fase === "blink-in" || fase === "blink-out";
  const mostrarGesto = fase === "gesto";

  const avatarCirculo = (
    <div
      title={info.nombre}
      className={`agente-avatar-circle ${animando ? "agente-avatar-circle--activo" : ""} ${interactive ? "" : className}`.trim()}
      style={{
        width: size,
        height: size,
        borderRadius: "50%",
        overflow: "hidden",
        flexShrink: 0,
        position: "relative",
        background: bgAvatar,
        color: "#ffffff",
        border: borderStyle,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontWeight: 700,
        fontSize: Math.max(10, Math.round(size * 0.36)),
        letterSpacing: "-0.02em",
        ...(interactive ? {} : style),
      }}
    >
      {info.avatar && !imgError ? (
        tieneFrames ? (
          <div
            className={`agente-vivo-stage ${animando ? movClass : ""}`.trim()}
            style={{
              position: "relative",
              width: "100%",
              height: "100%",
            }}
          >
            <img
              src={info.avatar}
              alt={info.nombre}
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              style={{
                ...baseImgStyle,
                objectPosition: "center center",
                transform: "scale(1.06)",
                opacity: mostrarIdle ? 1 : 0,
              }}
            />
            <img
              src={info.avatarBlink}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              style={{
                ...baseImgStyle,
                objectPosition: "center center",
                transform: "scale(1.04)",
                opacity: mostrarBlink ? 1 : 0,
              }}
            />
            <img
              src={info.avatarGesto}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              style={{
                ...baseImgStyle,
                objectPosition: info.gestoPosition || "center center",
                transform: "scale(1.04)",
                opacity: mostrarGesto ? 1 : 0,
              }}
            />
            {animando && (
              <span
                key={`sheen-${animKey}`}
                className="agente-vivo-sheen"
                aria-hidden="true"
              />
            )}
          </div>
        ) : (
          <img
            src={info.avatar}
            alt={info.nombre}
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              objectPosition: "center center",
              transform: "scale(1.06)",
              display: "block",
              pointerEvents: "none",
            }}
          />
        )
      ) : (
        <span>{info.iniciales || "AG"}</span>
      )}
    </div>
  );

  if (!interactive) {
    return avatarCirculo;
  }

  return (
    <button
      type="button"
      onClick={dispararGesto}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          dispararGesto(e);
        }
      }}
      title={`${info.nombre} — toca para interactuar`}
      aria-label={`Interactuar con ${info.nombre}`}
      className={`agente-avatar-btn ${className}`.trim()}
      style={{
        width: size,
        height: size,
        ...style,
      }}
    >
      {avatarCirculo}
    </button>
  );
}

