import React from "react";
import { confirm } from "../lib/confirm";
import { evaluarCargaCombustible } from "../lib/combustiblePlan";

// Muestra, mientras se escribe el monto, cuánto toca cargar según el plan.
export default function AvisoCargaCombustible({ evaluacion }) {
  if (!evaluacion) return null;
  const color = evaluacion.alerta ? "var(--stamp)" : "var(--sage)";
  return (
    <div
      role={evaluacion.alerta ? "alert" : "status"}
      style={{
        margin: "8px 0",
        padding: "8px 10px",
        borderRadius: 8,
        background: evaluacion.alerta ? "var(--stamp-bg)" : "var(--sage-bg)",
        border: `1px solid ${color}`,
        fontSize: 11.5,
        lineHeight: 1.45,
        color: "var(--ink-soft)",
      }}
    >
      <div style={{ fontWeight: 700, color }}>{evaluacion.alerta || evaluacion.resumen}</div>
      {evaluacion.notas.length > 0 && <div style={{ marginTop: 2 }}>{evaluacion.notas.join(" ")}</div>}
    </div>
  );
}

// true si se puede registrar: la carga va con el plan o el usuario la confirmó.
export async function confirmarCargaCombustible(datos) {
  const evaluacion = evaluarCargaCombustible(datos);
  if (!evaluacion?.alerta) return true;
  return confirm([evaluacion.alerta, ...evaluacion.notas, "¿Registrarla de todos modos?"].join(" "), {
    confirmLabel: "Registrar igual",
  });
}
