import React, { useEffect, useId, useRef, useState } from "react";
import { EMPLEADOS_AGENTES } from "../lib/agentesConfig";
import { extraerCutoutAvatar } from "../lib/avatarCutout";

function resolverClasePopout(id) {
  if (id === "financiero") return "agente-popout-financiero";
  if (id === "compras") return "agente-popout-compras";
  return "agente-popout-asistente";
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
  const [cutoutUrl, setCutoutUrl] = useState(null);
  // Fases: "idle" | "blink-in" | "pop-out" | "return" | "blink-out"
  const [fase, setFase] = useState("idle");
  const [animKey, setAnimKey] = useState(0);
  const timersRef = useRef([]);
  const rafRef = useRef(null);
  const rawId = useId();
  const clipId = `agente-clip-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;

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

  // Pre-extrae el recorte transparente del personaje (cacheado globalmente por URL)
  useEffect(() => {
    if (!interactive || !info.avatarGesto) return;
    let cancelado = false;
    extraerCutoutAvatar(info.avatarGesto).then((url) => {
      if (!cancelado && url) setCutoutUrl(url);
    });
    return () => {
      cancelado = true;
    };
  }, [interactive, info.avatarGesto]);

  const borderStyle = ringColor ? `2px solid ${ringColor}` : "none";
  const bgAvatar = info.colorAvatarBg || info.colorFondo || "var(--line-soft)";
  const popoutClass = resolverClasePopout(info.id);
  const animando = fase !== "idle";
  const estaAfuera = fase === "pop-out";
  const mostrarCutout = Boolean(cutoutUrl && estaAfuera);
  const tieneFrames = Boolean(interactive && info.avatarBlink && info.avatarGesto);

  const dispararGesto = (e) => {
    if (!interactive) return;
    e.stopPropagation();
    limpiarTimers();
    setFase("idle");

    rafRef.current = requestAnimationFrame(() => {
      setAnimKey((k) => k + 1);
      // 1) Breve pestañeo + impulso dentro del círculo
      setFase("blink-in");
      // 2) El personaje 3D sale fuera del círculo, hace su gesto y vuelve a entrar
      const t1 = setTimeout(() => setFase("pop-out"), 130);
      // 3) Pestañeo natural al acomodarse de vuelta dentro del círculo
      const t2 = setTimeout(() => setFase("blink-out"), 1180);
      // 4) Reposo normal
      const t3 = setTimeout(() => setFase("idle"), 1310);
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
    transition: "opacity 85ms ease-out",
  };

  const mostrarBlinkEnCirculo = fase === "blink-in" || fase === "blink-out";
  const mostrarGestoEnCirculo = !cutoutUrl && estaAfuera;
  const mostrarIdleEnCirculo = fase === "idle";

  const avatarCirculo = (
    <div
      title={info.nombre}
      className={`agente-avatar-circle ${estaAfuera ? "agente-avatar-circle--portal" : ""} ${fase === "blink-in" ? "agente-avatar-circle--squish" : ""} ${interactive ? "" : className}`.trim()}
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
          <>
            <img
              src={info.avatar}
              alt={info.nombre}
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              style={{
                ...baseImgStyle,
                objectPosition: "center center",
                transform: "scale(1.06)",
                opacity: mostrarIdleEnCirculo ? 1 : 0,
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
                transform: "scale(1.0)",
                opacity: mostrarBlinkEnCirculo ? 1 : 0,
              }}
            />
            {!cutoutUrl && (
              <img
                src={info.avatarGesto}
                alt=""
                aria-hidden="true"
                referrerPolicy="no-referrer"
                style={{
                  ...baseImgStyle,
                  objectPosition: info.gestoPosition || "center center",
                  transform: "scale(1.0)",
                  opacity: mostrarGestoEnCirculo ? 1 : 0,
                }}
              />
            )}
          </>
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

  const stageW = Math.round(size * 1.56);
  const stageH = Math.round(size * 1.66);
  const stageLeft = -Math.round((stageW - size) / 2);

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
      title={`${info.nombre} — toca para ver su gesto`}
      aria-label={`Interactuar con ${info.nombre}`}
      className={`agente-avatar-btn ${animando ? "agente-avatar-btn--activo" : ""} ${className}`.trim()}
      style={{
        width: size,
        height: size,
        ...style,
      }}
    >
      {/* ClipPath: completamente abierto arriba y a los lados, curvo en el borde inferior del círculo */}
      <svg
        width="0"
        height="0"
        style={{ position: "absolute", pointerEvents: "none" }}
        aria-hidden="true"
      >
        <defs>
          <clipPath id={clipId} clipPathUnits="objectBoundingBox">
            <path d="M 0 0 L 1 0 L 1 0.6988 L 0.8205 0.6988 A 0.3205 0.3012 0 0 1 0.1795 0.6988 L 0 0.6988 Z" />
          </clipPath>
        </defs>
      </svg>

      {animando && (
        <span
          key={`ripple-${animKey}`}
          className="agente-avatar-ripple"
          style={{ color: bgAvatar }}
          aria-hidden="true"
        />
      )}

      {avatarCirculo}

      {/* Capa 3D que literalmente sale fuera del círculo y luego vuelve a meterse */}
      {cutoutUrl && (
        <div
          className="agente-popout-stage"
          style={{
            width: stageW,
            height: stageH,
            left: stageLeft,
            bottom: 0,
            clipPath: `url(#${clipId})`,
            WebkitClipPath: `url(#${clipId})`,
          }}
          aria-hidden="true"
        >
          <img
            src={cutoutUrl}
            alt=""
            className={`agente-popout-char ${estaAfuera ? popoutClass : ""}`.trim()}
            style={{
              width: size,
              height: size,
              left: Math.round((stageW - size) / 2),
              bottom: 0,
              objectPosition: info.gestoPosition || "center center",
              opacity: mostrarCutout ? 1 : 0,
            }}
          />
        </div>
      )}
    </button>
  );
}

