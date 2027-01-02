import { CreditCard } from "lucide-react";
import { sumarPagosTarjeta } from "../lib/tarjetaBalance";

const fmt = (n) => n.toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// Los pagos de tarjeta se muestran aparte: los consumos ya cuentan como gasto
// en su categoría, así que sumar también el pago los contaría dos veces.
export default function PagosTarjetaAparte({ movimientos, style }) {
  const { RD, USD } = sumarPagosTarjeta(movimientos);
  if (!(RD > 0) && !(USD > 0)) return null;
  const montos = [RD > 0 && `RD$${fmt(RD)}`, USD > 0 && `US$${fmt(USD)}`].filter(Boolean).join(" · ");
  return (
    <div
      title="Los consumos hechos con la tarjeta ya están contados en su categoría."
      style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "var(--ink-soft)", ...style }}
    >
      <CreditCard size={12} style={{ flexShrink: 0 }} />
      <span>
        Pagos de tarjeta (no suman como gasto): <strong className="despensa-mono">{montos}</strong>
      </span>
    </div>
  );
}
