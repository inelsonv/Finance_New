import React, { useMemo, useState } from "react";
import { Check, Clock, AlertCircle, Table2, X, Sparkles } from "lucide-react";
import { construirTablaAmortizacion } from "../lib/amortizacionPrestamo";

const ETIQUETA_ESTRATEGIA = {
  reducir_plazo: "Reduce plazo",
  reducir_cuota: "Reduce cuota",
  solo_saldo: "Solo saldo",
};

function formatMoney(n) {
  const v = Number.isFinite(n) ? n : 0;
  return "$" + v.toLocaleString("es-DO", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatFechaCorta(fechaStr) {
  if (!fechaStr || typeof fechaStr !== "string") return "—";
  const parts = fechaStr.split("-").map(Number);
  if (parts.length < 3 || parts.some(isNaN)) return fechaStr;
  const dt = new Date(parts[0], parts[1] - 1, parts[2]);
  return dt.toLocaleDateString("es-DO", { day: "2-digit", month: "short", year: "numeric" });
}

export default function TablaAmortizacionPrestamo({ prestamo, movimientos = [], onClose, onAbonarCapital }) {
  const [filtro, setFiltro] = useState("todas"); // "todas" | "pendientes" | "pagadas"

  const { filas, pagosExtra, resumen } = useMemo(
    () => construirTablaAmortizacion(prestamo, movimientos),
    [prestamo, movimientos]
  );

  const soloCuotas = useMemo(() => filas.filter((f) => f.tipo !== "abono_capital"), [filas]);

  const filasVisibles = useMemo(() => {
    if (filtro === "pendientes") {
      return filas.filter((f) => f.tipo !== "abono_capital" && (f.estado === "proxima" || f.estado === "pendiente" || f.estado === "parcial"));
    }
    if (filtro === "pagadas") {
      return filas.filter((f) => f.tipo === "abono_capital" || f.estado === "pagada" || f.estado === "parcial");
    }
    return filas;
  }, [filas, filtro]);

  const totalesVisibles = useMemo(() => {
    return filasVisibles.reduce(
      (acc, f) => {
        if (f.tipo === "abono_capital") {
          return {
            ...acc,
            capital: acc.capital + f.capital,
            abonos: acc.abonos + f.cuota,
          };
        }
        return {
          ...acc,
          cuota: acc.cuota + f.cuota,
          capital: acc.capital + f.capital,
          interes: acc.interes + f.interes,
          countCuotas: acc.countCuotas + 1,
        };
      },
      { cuota: 0, capital: 0, interes: 0, abonos: 0, countCuotas: 0 }
    );
  }, [filasVisibles]);

  const etiquetaTasa = useMemo(() => {
    if (resumen.origenTasa === "configurada") {
      return `${resumen.tasaAnual.toFixed(2)}% anual (${resumen.tasaMensual.toFixed(2)}% mensual)`;
    }
    if (resumen.origenTasa === "estimada" && resumen.tasaMensual > 0) {
      return `~${resumen.tasaAnual.toFixed(2)}% anual est. (${resumen.tasaMensual.toFixed(2)}% mensual)`;
    }
    if (resumen.origenTasa === "personalizado") {
      return "Calendario personalizado";
    }
    return "0% (sin interés)";
  }, [resumen]);

  if (filas.length === 0) {
    return (
      <div
        style={{
          padding: "14px 16px",
          borderRadius: 10,
          background: "var(--card)",
          border: "1px solid var(--line)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
        }}
      >
        <div style={{ fontSize: 12.5, color: "var(--ink-soft)" }}>
          Este préstamo aún no tiene suficiente información (monto, cuota, plazo o fechas) para proyectar la tabla de amortización.
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            style={{
              background: "transparent",
              border: "1px solid var(--line)",
              borderRadius: 6,
              padding: "4px 8px",
              fontSize: 11.5,
              color: "var(--ink-soft)",
              cursor: "pointer",
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
            }}
          >
            <X size={12} /> Cerrar
          </button>
        )}
      </div>
    );
  }

  const pendientesCount = soloCuotas.filter((f) => f.estado === "proxima" || f.estado === "pendiente" || f.estado === "parcial").length;
  const pagadasCount = soloCuotas.filter((f) => f.estado === "pagada" || f.estado === "parcial").length;

  return (
    <div
      style={{
        background: "var(--card)",
        border: "1px solid var(--line)",
        borderRadius: 10,
        overflow: "hidden",
      }}
    >
      {/* Encabezado compacto */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 10,
          padding: "10px 14px",
          borderBottom: "1px solid var(--line-soft)",
          background: "var(--card-subtle, rgba(255,255,255,0.02))",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <Table2 size={15} style={{ color: "var(--accent, #3b82f6)" }} />
          <span style={{ fontSize: 13, fontWeight: 700, color: "var(--ink)" }}>
            Tabla de amortización · {prestamo.numero || ""} {prestamo.entidadName || ""}
          </span>
          <span
            style={{
              fontSize: 11,
              fontWeight: 600,
              padding: "2px 8px",
              borderRadius: 12,
              background: "var(--line-soft)",
              color: "var(--ink-soft)",
            }}
          >
            {etiquetaTasa}
          </span>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          {onAbonarCapital && prestamo.estado !== "Pagado" && (
            <button
              type="button"
              onClick={() => onAbonarCapital(prestamo)}
              title="Simular o registrar un abono extraordinario directo a capital"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
                padding: "4px 10px",
                fontSize: 11.5,
                fontWeight: 600,
                borderRadius: 6,
                border: "1px solid rgba(16, 185, 129, 0.45)",
                background: "rgba(16, 185, 129, 0.14)",
                color: "var(--sage)",
                cursor: "pointer",
                whiteSpace: "nowrap",
              }}
            >
              <Sparkles size={12} />
              Abonar a capital
            </button>
          )}
          {[
            { id: "todas", label: `Todas (${soloCuotas.length})` },
            { id: "pendientes", label: `Pendientes (${pendientesCount})` },
            { id: "pagadas", label: `Pagadas (${pagadasCount})` },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setFiltro(opt.id)}
              style={{
                padding: "4px 9px",
                fontSize: 11.5,
                fontWeight: filtro === opt.id ? 600 : 500,
                borderRadius: 6,
                border: `1px solid ${filtro === opt.id ? "var(--accent, #3b82f6)" : "var(--line)"}`,
                background: filtro === opt.id ? "rgba(59, 130, 246, 0.14)" : "transparent",
                color: filtro === opt.id ? "var(--accent, #60a5fa)" : "var(--ink-soft)",
                cursor: "pointer",
              }}
            >
              {opt.label}
            </button>
          ))}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              title="Ocultar tabla de amortización"
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                width: 26,
                height: 26,
                borderRadius: 6,
                border: "1px solid var(--line)",
                background: "transparent",
                color: "var(--ink-soft)",
                cursor: "pointer",
              }}
            >
              <X size={13} />
            </button>
          )}
        </div>
      </div>

      {/* Resumen numérico */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(135px, 1fr))",
          gap: 10,
          padding: "10px 14px",
          borderBottom: "1px solid var(--line-soft)",
        }}
      >
        <div>
          <div style={{ fontSize: 10.5, textTransform: "uppercase", letterSpacing: "0.03em", color: "var(--ink-soft)" }}>
            Capital aprobado
          </div>
          <div className="despensa-mono" style={{ fontSize: 13.5, fontWeight: 700, color: "var(--ink)" }}>
            {formatMoney(resumen.principal || resumen.totalCapital)}
          </div>
        </div>
        <div>
          <div style={{ fontSize: 10.5, textTransform: "uppercase", letterSpacing: "0.03em", color: "var(--ink-soft)" }}>
            Interés proyectado
          </div>
          <div className="despensa-mono" style={{ fontSize: 13.5, fontWeight: 700, color: "var(--amber)" }}>
            {formatMoney(resumen.totalInteres)}
          </div>
        </div>
        <div>
          <div style={{ fontSize: 10.5, textTransform: "uppercase", letterSpacing: "0.03em", color: "var(--ink-soft)" }}>
            Total del plan
          </div>
          <div className="despensa-mono" style={{ fontSize: 13.5, fontWeight: 700, color: "var(--ink)" }}>
            {formatMoney(resumen.totalAPagar)}
          </div>
        </div>
        <div>
          <div style={{ fontSize: 10.5, textTransform: "uppercase", letterSpacing: "0.03em", color: "var(--ink-soft)" }}>
            Pagado real
          </div>
          <div className="despensa-mono" style={{ fontSize: 13.5, fontWeight: 700, color: "var(--sage)" }}>
            {formatMoney(resumen.totalPagado)}
          </div>
        </div>
        <div>
          <div style={{ fontSize: 10.5, textTransform: "uppercase", letterSpacing: "0.03em", color: "var(--ink-soft)" }}>
            Progreso cuotas
          </div>
          <div className="despensa-mono" style={{ fontSize: 13.5, fontWeight: 700, color: "var(--accent, #60a5fa)" }}>
            {resumen.cuotasPagadas} / {resumen.totalCuotas}
          </div>
        </div>
        {resumen.cantidadAbonosCapital > 0 && (
          <div>
            <div style={{ fontSize: 10.5, textTransform: "uppercase", letterSpacing: "0.03em", color: "var(--ink-soft)" }}>
              Abonado a capital ({resumen.cantidadAbonosCapital})
            </div>
            <div className="despensa-mono" style={{ fontSize: 13.5, fontWeight: 700, color: "var(--sage)" }}>
              {formatMoney(resumen.totalAbonosCapital)}
            </div>
          </div>
        )}
        {resumen.interesAhorrado > 0 && (
          <div>
            <div style={{ fontSize: 10.5, textTransform: "uppercase", letterSpacing: "0.03em", color: "var(--ink-soft)" }}>
              Interés ahorrado
            </div>
            <div className="despensa-mono" style={{ fontSize: 13.5, fontWeight: 700, color: "var(--sage)" }}>
              {formatMoney(resumen.interesAhorrado)}
              {resumen.cuotasAhorradas > 0 && (
                <span style={{ fontSize: 10.5, fontWeight: 600, marginLeft: 5 }}>
                  (-{resumen.cuotasAhorradas} c.)
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Tabla desplegable con scroll interno y cabecera fija */}
      <div style={{ maxHeight: 360, overflowY: "auto", overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
          <thead
            style={{
              position: "sticky",
              top: 0,
              zIndex: 2,
              background: "var(--card)",
              borderBottom: "1px solid var(--line)",
            }}
          >
            <tr style={{ color: "var(--ink-soft)", fontSize: 11, textTransform: "uppercase", letterSpacing: "0.03em" }}>
              <th style={{ padding: "8px 10px", textAlign: "center", width: 46 }}>#</th>
              <th style={{ padding: "8px 10px", textAlign: "left" }}>Fecha</th>
              <th style={{ padding: "8px 10px", textAlign: "right" }}>Cuota</th>
              <th style={{ padding: "8px 10px", textAlign: "right" }}>Capital</th>
              <th style={{ padding: "8px 10px", textAlign: "right" }}>Interés</th>
              <th style={{ padding: "8px 10px", textAlign: "right" }}>Saldo</th>
              <th style={{ padding: "8px 10px", textAlign: "center" }}>Estado</th>
            </tr>
          </thead>
          <tbody>
            {filasVisibles.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ padding: "18px 12px", textAlign: "center", color: "var(--ink-soft)" }}>
                  No hay cuotas en este filtro.
                </td>
              </tr>
            ) : (
              filasVisibles.map((f, idxRow) => {
                if (f.tipo === "abono_capital") {
                  return (
                    <tr
                      key={`abono-${f.id || idxRow}`}
                      style={{
                        borderBottom: "1px solid rgba(16, 185, 129, 0.25)",
                        background: "rgba(16, 185, 129, 0.11)",
                      }}
                    >
                      <td
                        className="despensa-mono"
                        style={{
                          padding: "8px 10px",
                          textAlign: "center",
                          fontWeight: 700,
                          color: "var(--sage)",
                        }}
                      >
                        <Sparkles size={12} />
                      </td>
                      <td style={{ padding: "8px 10px", color: "var(--ink)", whiteSpace: "nowrap" }}>
                        <div style={{ fontWeight: 600 }}>{formatFechaCorta(f.fecha)}</div>
                        <div style={{ fontSize: 10, color: "var(--sage)", fontWeight: 600 }}>
                          {ETIQUETA_ESTRATEGIA[f.abonoEstrategia] || "Abono a capital"}
                          {f.comisionAbono > 0 ? ` · Comisión: ${formatMoney(f.comisionAbono)}` : ""}
                        </div>
                      </td>
                      <td className="despensa-mono" style={{ padding: "8px 10px", textAlign: "right", fontWeight: 700, color: "var(--sage)", whiteSpace: "nowrap" }}>
                        {formatMoney(f.cuota)}
                      </td>
                      <td className="despensa-mono" style={{ padding: "8px 10px", textAlign: "right", fontWeight: 700, color: "var(--sage)", whiteSpace: "nowrap" }}>
                        {formatMoney(f.capital)}
                      </td>
                      <td className="despensa-mono" style={{ padding: "8px 10px", textAlign: "right", color: "var(--ink-soft)", whiteSpace: "nowrap" }}>
                        $0,00
                      </td>
                      <td className="despensa-mono" style={{ padding: "8px 10px", textAlign: "right", fontWeight: 700, color: f.saldoRestante <= 0.01 ? "var(--sage)" : "var(--ink)", whiteSpace: "nowrap" }}>
                        {formatMoney(f.saldoRestante)}
                      </td>
                      <td style={{ padding: "8px 10px", textAlign: "center", whiteSpace: "nowrap" }}>
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                            padding: "2px 8px",
                            borderRadius: 10,
                            fontSize: 10.5,
                            fontWeight: 700,
                            background: "rgba(16, 185, 129, 0.22)",
                            color: "var(--sage)",
                          }}
                        >
                          <Sparkles size={10} /> Abono capital
                        </span>
                      </td>
                    </tr>
                  );
                }

                const isPagada = f.estado === "pagada";
                const isParcial = f.estado === "parcial";
                const isProxima = f.estado === "proxima";
                return (
                  <tr
                    key={`cuota-${f.numero}`}
                    style={{
                      borderBottom: "1px solid var(--line-soft)",
                      background: isProxima
                        ? "rgba(59, 130, 246, 0.08)"
                        : isPagada
                          ? "rgba(16, 185, 129, 0.05)"
                          : "transparent",
                    }}
                  >
                    <td
                      className="despensa-mono"
                      style={{
                        padding: "7px 10px",
                        textAlign: "center",
                        fontWeight: isProxima ? 700 : 500,
                        color: isProxima ? "var(--accent, #60a5fa)" : "var(--ink-soft)",
                      }}
                    >
                      {f.numero}
                    </td>
                    <td style={{ padding: "7px 10px", color: "var(--ink)", whiteSpace: "nowrap" }}>
                      {formatFechaCorta(f.fecha)}
                      {f.fechaPagoReal && f.fechaPagoReal !== f.fecha && (
                        <div style={{ fontSize: 10, color: "var(--sage)" }}>
                          Pagado: {formatFechaCorta(f.fechaPagoReal)}
                        </div>
                      )}
                    </td>
                    <td className="despensa-mono" style={{ padding: "7px 10px", textAlign: "right", fontWeight: 600, color: "var(--ink)", whiteSpace: "nowrap" }}>
                      {formatMoney(f.cuota)}
                      {isParcial && f.montoPagadoReal > 0 && (
                        <div style={{ fontSize: 10, color: "var(--amber)" }}>
                          Abono: {formatMoney(f.montoPagadoReal)}
                        </div>
                      )}
                    </td>
                    <td className="despensa-mono" style={{ padding: "7px 10px", textAlign: "right", color: "var(--sage)", whiteSpace: "nowrap" }}>
                      {formatMoney(f.capital)}
                    </td>
                    <td className="despensa-mono" style={{ padding: "7px 10px", textAlign: "right", color: "var(--amber)", whiteSpace: "nowrap" }}>
                      {formatMoney(f.interes)}
                    </td>
                    <td className="despensa-mono" style={{ padding: "7px 10px", textAlign: "right", color: f.saldoRestante <= 0.01 ? "var(--sage)" : "var(--ink)", whiteSpace: "nowrap" }}>
                      {formatMoney(f.saldoRestante)}
                    </td>
                    <td style={{ padding: "7px 10px", textAlign: "center", whiteSpace: "nowrap" }}>
                      {isPagada && (
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                            padding: "2px 8px",
                            borderRadius: 10,
                            fontSize: 10.5,
                            fontWeight: 600,
                            background: "rgba(16, 185, 129, 0.14)",
                            color: "var(--sage)",
                          }}
                        >
                          <Check size={11} /> Pagada
                        </span>
                      )}
                      {isParcial && (
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                            padding: "2px 8px",
                            borderRadius: 10,
                            fontSize: 10.5,
                            fontWeight: 600,
                            background: "rgba(245, 158, 11, 0.16)",
                            color: "var(--amber)",
                          }}
                        >
                          <AlertCircle size={11} /> Parcial
                        </span>
                      )}
                      {isProxima && (
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                            padding: "2px 8px",
                            borderRadius: 10,
                            fontSize: 10.5,
                            fontWeight: 600,
                            background: "rgba(59, 130, 246, 0.16)",
                            color: "var(--accent, #60a5fa)",
                          }}
                        >
                          <Clock size={11} /> Próxima
                        </span>
                      )}
                      {f.estado === "pendiente" && (
                        <span style={{ fontSize: 10.5, color: "var(--ink-soft)" }}>Pendiente</span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
          {filasVisibles.length > 0 && (
            <tfoot
              style={{
                borderTop: "1px solid var(--line)",
                background: "var(--card-subtle, rgba(255,255,255,0.02))",
                fontWeight: 700,
              }}
            >
              <tr>
                <td colSpan={2} style={{ padding: "8px 10px", fontSize: 11.5, color: "var(--ink-soft)" }}>
                  Totales ({totalesVisibles.countCuotas} cuota{totalesVisibles.countCuotas === 1 ? "" : "s"}
                  {totalesVisibles.abonos > 0 ? ` + abonos` : ""})
                </td>
                <td className="despensa-mono" style={{ padding: "8px 10px", textAlign: "right", color: "var(--ink)", whiteSpace: "nowrap" }}>
                  {formatMoney(totalesVisibles.cuota)}
                </td>
                <td className="despensa-mono" style={{ padding: "8px 10px", textAlign: "right", color: "var(--sage)", whiteSpace: "nowrap" }}>
                  {formatMoney(totalesVisibles.capital)}
                </td>
                <td className="despensa-mono" style={{ padding: "8px 10px", textAlign: "right", color: "var(--amber)", whiteSpace: "nowrap" }}>
                  {formatMoney(totalesVisibles.interes)}
                </td>
                <td colSpan={2} style={{ padding: "8px 10px", textAlign: "right", fontSize: 10.5, color: "var(--ink-soft)" }}>
                  {resumen.origenTasa === "estimada" && "Tasa estimada según cuota y plazo"}
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {pagosExtra.length > 0 && (
        <div
          style={{
            padding: "8px 14px",
            borderTop: "1px solid var(--line-soft)",
            fontSize: 11.5,
            color: "var(--ink-soft)",
          }}
        >
          También se registraron {pagosExtra.length} abono(s) adicional(es) por{" "}
          <strong style={{ color: "var(--sage)" }}>
            {formatMoney(pagosExtra.reduce((s, x) => s + x.monto, 0))}
          </strong>.
        </div>
      )}
    </div>
  );
}
