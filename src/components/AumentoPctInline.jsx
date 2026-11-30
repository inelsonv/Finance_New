import React from "react";
import { calcularAumentoPorcentual } from "../lib/cuentasSaldo";

export default function AumentoPctInline({
  actual,
  anterior,
  prefijo = "RD$",
  color = "var(--ink-soft)",
}) {
  const info = calcularAumentoPorcentual(actual, anterior);
  if (!info) return null;

  const antFmt = info.anterior.toLocaleString("es", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const diffFmt = info.diff.toLocaleString("es", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  return (
    <span
      className="despensa-mono"
      title={`Aumentó desde ${prefijo}${antFmt} (+${prefijo}${diffFmt})`}
      style={{
        display: "inline-flex",
        alignItems: "center",
        marginLeft: 5,
        fontSize: 10,
        fontWeight: 600,
        lineHeight: 1,
        color,
        opacity: 0.9,
        whiteSpace: "nowrap",
        verticalAlign: "baseline",
      }}
    >
      ↑{info.texto}
    </span>
  );
}
