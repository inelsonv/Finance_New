import { calcularBalanceTarjeta, calcularCorteTarjeta, proximasFechasTarjeta } from "../lib/tarjetaBalance";
import { fechaStrEnZona } from "../lib/quincenaConfig";

const SIN = "sin registrar";
const ORIGEN = { registrado: "registrado por ti", sincronizado: "sincronizado", calculado: "calculado" };
const fecha = (f) => (f ? f.split("-").reverse().join("/") : SIN);

// Detalle del balance y del último corte de una tarjeta, una columna por moneda.
// Usa los mismos cálculos que el conector.
export default function EstadoCorteTarjeta({ tarjeta, movimientos }) {
  const proximas = proximasFechasTarjeta(tarjeta, fechaStrEnZona(new Date()));
  const monedas = tarjeta.tieneMonedaSecundaria ? ["RD", "USD"] : ["RD"];
  return (
    <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px solid var(--line-soft)", fontSize: 11.5, color: "var(--ink-soft)" }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 12 }}>
        {monedas.map((moneda) => {
          const fmt = (n) =>
            n == null ? SIN : `${moneda === "USD" ? "US$" : "RD$"}${n.toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
          const b = calcularBalanceTarjeta(tarjeta, moneda, movimientos);
          const c = calcularCorteTarjeta(tarjeta, moneda, movimientos);
          return (
            <div key={moneda} style={{ display: "flex", flexDirection: "column", gap: 3 }}>
              <strong style={{ color: "var(--ink)" }}>{moneda === "USD" ? "En dólares" : "En pesos"}</strong>
              <span>
                Balance: <strong className="despensa-mono">{fmt(b.monto)}</strong>
                {b.monto != null && ` · ${ORIGEN[b.origen]}${b.fecha ? `, dato del ${fecha(b.fecha)}` : ", fecha sin registrar"}`}
              </span>
              <span>
                Al corte: <strong className="despensa-mono">{fmt(c?.monto)}</strong>
                {c && ` · corte ${fecha(c.fechaCorte)} · vence ${fecha(c.vencimiento)}`}
              </span>
              {c?.pagado != null && (
                <span>
                  Pagado {fmt(c.pagado)} · Falta <strong className="despensa-mono">{fmt(c.faltante)}</strong>
                </span>
              )}
              {c?.consumosPosteriores > 0 && <span>Consumos después del corte (próximo ciclo): {fmt(c.consumosPosteriores)}</span>}
            </div>
          );
        })}
      </div>
      <div style={{ marginTop: 6 }}>
        Próximo corte: {fecha(proximas.corte.fecha)} · Próximo vencimiento: {fecha(proximas.pago.fecha)}
      </div>
    </div>
  );
}
