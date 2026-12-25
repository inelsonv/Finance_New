import React, { useState } from "react";
import { EMPLEADOS_AGENTES } from "../lib/agentesConfig";

export default function EmpleadoAvatar({
  agente,
  agenteId,
  size = 36,
  ringColor = null,
  className = "",
  style = {},
}) {
  const [imgError, setImgError] = useState(false);
  const info =
    agente ||
    EMPLEADOS_AGENTES[agenteId] ||
    EMPLEADOS_AGENTES["asistente-personal"];

  const borderStyle = ringColor
    ? `2px solid ${ringColor}`
    : "1.5px solid var(--line)";

  return (
    <div
      title={info.nombre}
      className={className}
      style={{
        width: size,
        height: size,
        borderRadius: "50%",
        overflow: "hidden",
        flexShrink: 0,
        background: info.colorFondo || "var(--line-soft)",
        color: info.colorAcento || "var(--ink)",
        border: borderStyle,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontWeight: 700,
        fontSize: Math.max(10, Math.round(size * 0.36)),
        letterSpacing: "-0.02em",
        ...style,
      }}
    >
      {info.avatar && !imgError ? (
        <img
          src={info.avatar}
          alt={info.nombre}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            objectPosition: "center 20%",
            transform: "scale(1.08)",
            display: "block",
          }}
        />
      ) : (
        <span>{info.iniciales || "AG"}</span>
      )}
    </div>
  );
}
