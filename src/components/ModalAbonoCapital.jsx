import React, { useMemo } from "react";
import { createPortal } from "react-dom";
import {
  X,
  TrendingDown,
  CalendarClock,
  Wallet,
  Sparkles,
  AlertTriangle,
  Landmark,
  ShieldCheck,
  ArrowRight,
  Info,
} from "lucide-react";
import { simularAbonoCapital } from "../lib/amortizacionPrestamo";
import { evaluarCuentasParaPago, calcularSaldoPendientePrestamo } from "../lib/cuentasSaldo";
import { findBankItemsForPrestamo } from "../lib/bankBalanceLink";

function formatMoney(n) {
  const v = Number.isFinite(n) ? n : 0;
  return "$" + v.toLocaleString("es-DO", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatFechaCorta(fechaStr) {
  if (!fechaStr || typeof fechaStr !== "string") return "—";
  const parts = fechaStr.split("-").map(Number);
  if (parts.length < 3 || parts.some(isNaN)) return fechaStr;
  const dt = new Date(parts[0], parts[1] - 1, parts[2]);
  return dt.toLocaleDateString("es-DO", { month: "short", year: "numeric" });
}

const ESTRATEGIAS = [
  {
    id: "reducir_plazo",
    titulo: "Reducir plazo",
    sub: "Misma cuota, terminas antes (ahorra más intereses)",
    badge: "Recomendada",
    icon: CalendarClock,
  },
  {
    id: "reducir_cuota",
    titulo: "Reducir cuota",
    sub: "Mismo plazo, baja tu pago mensual",
    badge: null,
    icon: TrendingDown,
  },
  {
    id: "solo_saldo",
    titulo: "Solo bajar el saldo",
    sub: "Registra el abono sin cambiar cuota ni plazo",
    badge: null,
    icon: Wallet,
  },
];

export default function ModalAbonoCapital({
  modalAbono,
  setModalAbono,
  cuentas = [],
  movimientos = [],
  prestamos = [],
  pagadoPorPrestamo = {},
  bankBalances = null,
  onConfirmar,
}) {
  const p = modalAbono?.prestamo;
  const montoNum = Math.max(parseFloat(modalAbono?.monto) || 0, 0);
  const comisionNum = Math.max(parseFloat(modalAbono?.comision) || 0, 0);
  const totalDesembolso = montoNum + comisionNum;
  const estrategia = modalAbono?.estrategia || "reducir_plazo";

  const pagado = p ? pagadoPorPrestamo[p.id] || 0 : 0;
  const saldoPendienteContable = p ? calcularSaldoPendientePrestamo(p, pagado) : 0;

  const simulacion = useMemo(
    () =>
      p
        ? simularAbonoCapital(p, movimientos, {
            monto: montoNum,
            fecha: modalAbono?.fecha || "",
            estrategia,
            comision: comisionNum,
          })
        : null,
    [p, movimientos, montoNum, modalAbono?.fecha, estrategia, comisionNum]
  );

  const esEnlazadoPopular = useMemo(
    () => (p ? findBankItemsForPrestamo(p, bankBalances?.items || [], prestamos).length > 0 : false),
    [p, bankBalances, prestamos]
  );

  const evaluacion = useMemo(
    () =>
      p
        ? evaluarCuentasParaPago(
            cuentas,
            movimientos,
            totalDesembolso,
            {
              entidadPreferidaId: p.entidadId,
              cuentaPreferidaId: p.cuentaDestinoId,
            },
            prestamos
          )
        : { cuentas: [], cuentaSugeridaId: "", hayCuentaConFondos: false },
    [cuentas, movimientos, prestamos, totalDesembolso, p]
  );

  if (!modalAbono || !p) return null;

  const cuentaSeleccionada =
    modalAbono.cuentaOrigenId && modalAbono.cuentaOrigenId !== "__SIN_CUENTA__"
      ? evaluacion.cuentas.find((c) => c.id === modalAbono.cuentaOrigenId) || null
      : null;
  const sinCuentaElegida = evaluacion.cuentas.length > 0 && modalAbono.cuentaOrigenId == null;
  const saldoInsuficiente = cuentaSeleccionada && totalDesembolso > 0 && !cuentaSeleccionada.suficiente;
  const superaSaldo = simulacion && montoNum > 0 && montoNum > Math.max(simulacion.saldoAntes, saldoPendienteContable) + 0.01;
  const esRecalculable = !!simulacion?.esRecalculable;

  const presets = [5000, 10000, 25000, 50000];
  const saldoReferencia = simulacion?.saldoAntes > 0 ? simulacion.saldoAntes : saldoPendienteContable;

  const setField = (patch) => setModalAbono((prev) => ({ ...prev, ...patch, error: null }));

  const diferenciaCuota =
    simulacion && montoNum > 0 && estrategia === "reducir_cuota"
      ? Math.max(simulacion.cuotaAntes - simulacion.cuotaDespues, 0)
      : 0;

  const content = (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0, 0, 0, 0.72)",
        backdropFilter: "blur(4px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 99999,
        padding: 16,
        boxSizing: "border-box",
      }}
      onClick={() => !modalAbono.guardando && setModalAbono(null)}
    >
      <div
        style={{
          background: "var(--card)",
          color: "var(--ink)",
          border: "1px solid var(--line)",
          borderRadius: 14,
          padding: "16px 18px",
          maxWidth: 560,
          width: "100%",
          maxHeight: "92vh",
          overflowY: "auto",
          boxShadow: "0 20px 44px rgba(0, 0, 0, 0.5)",
          boxSizing: "border-box",
          display: "flex",
          flexDirection: "column",
          gap: 12,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabecera */}
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
            <div
              style={{
                width: 34,
                height: 34,
                borderRadius: 9,
                background: "rgba(16, 185, 129, 0.16)",
                color: "var(--sage)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <Sparkles size={17} />
            </div>
            <div>
              <div style={{ fontSize: 15, fontWeight: 700, color: "var(--ink)" }}>
                Abono extraordinario a capital
              </div>
              <div style={{ fontSize: 11.5, color: "var(--ink-soft)" }}>
                <strong style={{ color: "var(--stamp)" }}>{p.numero}</strong> · {p.entidadName || "Préstamo"} · Saldo estimado:{" "}
                <span className="despensa-mono" style={{ color: "var(--ink)", fontWeight: 600 }}>
                  {formatMoney(saldoReferencia)}
                </span>
              </div>
            </div>
          </div>
          <button
            type="button"
            disabled={modalAbono.guardando}
            onClick={() => setModalAbono(null)}
            style={{
              background: "transparent",
              border: "none",
              color: "var(--ink-soft)",
              cursor: "pointer",
              padding: 4,
            }}
          >
            <X size={17} />
          </button>
        </div>

        {/* Nota de que no está presupuestado */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "7px 10px",
            borderRadius: 8,
            background: "rgba(59, 130, 246, 0.08)",
            border: "1px solid rgba(59, 130, 246, 0.22)",
            fontSize: 11.5,
            color: "var(--ink-soft)",
          }}
        >
          <ShieldCheck size={14} style={{ color: "var(--accent, #60a5fa)", flexShrink: 0 }} />
          <span>
            Este abono es <strong style={{ color: "var(--ink)" }}>opcional y manual</strong>: no se agrega a tu Checklist mensual ni reemplaza tu cuota regular.
          </span>
        </div>

        {esEnlazadoPopular && (
          <div
            style={{
              display: "flex",
              alignItems: "flex-start",
              gap: 8,
              padding: "7px 10px",
              borderRadius: 8,
              background: "rgba(245, 158, 11, 0.09)",
              border: "1px solid rgba(245, 158, 11, 0.28)",
              fontSize: 11.5,
              color: "var(--ink-soft)",
            }}
          >
            <Landmark size={14} style={{ color: "var(--amber)", flexShrink: 0, marginTop: 1 }} />
            <span>
              Este préstamo está enlazado con <strong style={{ color: "var(--amber)" }}>Balances Banco Popular</strong>. Al confirmar, tu saldo bajará aquí de inmediato y se actualizará cuando sincronices el próximo balance oficial.
            </span>
          </div>
        )}

        {/* Monto y accesos rápidos */}
        <div>
          <label style={{ display: "block", fontSize: 11.5, fontWeight: 600, color: "var(--ink-soft)", marginBottom: 4 }}>
            ¿Cuánto quieres abonar directo a capital?
          </label>
          <input
            type="number"
            min="0"
            step="0.01"
            autoFocus
            placeholder="Ej. 25000"
            className="despensa-mono"
            value={modalAbono.monto}
            onChange={(e) => setField({ monto: e.target.value })}
            style={{
              width: "100%",
              padding: "9px 12px",
              borderRadius: 8,
              border: "1px solid var(--line)",
              background: "var(--paper, rgba(255,255,255,0.03))",
              color: "var(--ink)",
              fontSize: 16,
              fontWeight: 700,
              boxSizing: "border-box",
            }}
          />
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
            {presets.map((val) => (
              <button
                key={val}
                type="button"
                onClick={() => setField({ monto: String(val) })}
                style={{
                  padding: "3px 9px",
                  fontSize: 11,
                  fontWeight: 600,
                  borderRadius: 6,
                  border: "1px solid var(--line)",
                  background: Number(modalAbono.monto) === val ? "rgba(16, 185, 129, 0.16)" : "transparent",
                  color: Number(modalAbono.monto) === val ? "var(--sage)" : "var(--ink-soft)",
                  cursor: "pointer",
                }}
              >
                +${val.toLocaleString("es-DO")}
              </button>
            ))}
            {saldoReferencia > 0 && (
              <button
                type="button"
                onClick={() => setField({ monto: String(Math.round(saldoReferencia * 100) / 100) })}
                style={{
                  padding: "3px 9px",
                  fontSize: 11,
                  fontWeight: 600,
                  borderRadius: 6,
                  border: "1px solid rgba(16, 185, 129, 0.35)",
                  background: "rgba(16, 185, 129, 0.08)",
                  color: "var(--sage)",
                  cursor: "pointer",
                }}
              >
                Saldar todo ({formatMoney(saldoReferencia)})
              </button>
            )}
          </div>
          {superaSaldo && (
            <div style={{ marginTop: 5, fontSize: 11, color: "var(--amber)", display: "flex", alignItems: "center", gap: 5 }}>
              <AlertTriangle size={12} /> El monto supera el saldo capital estimado ({formatMoney(Math.max(simulacion.saldoAntes, saldoPendienteContable))}).
            </div>
          )}
        </div>

        {/* Estrategia */}
        <div>
          <label style={{ display: "block", fontSize: 11.5, fontWeight: 600, color: "var(--ink-soft)", marginBottom: 5 }}>
            ¿Qué opción prefieres pedirle al banco?
          </label>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 7 }}>
            {ESTRATEGIAS.map((opt) => {
              const Icon = opt.icon;
              const disabled = !esRecalculable && opt.id !== "solo_saldo";
              const selected = estrategia === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => setField({ estrategia: opt.id })}
                  style={{
                    textAlign: "left",
                    padding: "9px 10px",
                    borderRadius: 9,
                    border: `1px solid ${selected ? "var(--sage)" : "var(--line)"}`,
                    background: selected ? "rgba(16, 185, 129, 0.12)" : "transparent",
                    color: disabled ? "var(--ink-soft)" : "var(--ink)",
                    opacity: disabled ? 0.5 : 1,
                    cursor: disabled ? "not-allowed" : "pointer",
                    display: "flex",
                    flexDirection: "column",
                    gap: 3,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 4 }}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12, fontWeight: 700, color: selected ? "var(--sage)" : "var(--ink)" }}>
                      <Icon size={13} />
                      {opt.titulo}
                    </span>
                  </div>
                  <span style={{ fontSize: 10.5, color: "var(--ink-soft)", lineHeight: 1.3 }}>
                    {opt.sub}
                  </span>
                  {opt.badge && !disabled && (
                    <span
                      style={{
                        alignSelf: "flex-start",
                        marginTop: 2,
                        fontSize: 9.5,
                        fontWeight: 700,
                        padding: "1px 6px",
                        borderRadius: 10,
                        background: "rgba(16, 185, 129, 0.18)",
                        color: "var(--sage)",
                      }}
                    >
                      {opt.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          {!esRecalculable && (
            <div style={{ marginTop: 5, fontSize: 11, color: "var(--ink-soft)", display: "flex", alignItems: "center", gap: 5 }}>
              <Info size={12} /> Este préstamo tiene calendario personalizado o pago único; solo se registra la rebaja directa al saldo.
            </div>
          )}
        </div>

        {/* Simulación Antes vs Después */}
        {simulacion && montoNum > 0 && (
          <div
            style={{
              padding: "11px 12px",
              borderRadius: 10,
              background: "rgba(16, 185, 129, 0.06)",
              border: "1px solid rgba(16, 185, 129, 0.28)",
              display: "flex",
              flexDirection: "column",
              gap: 8,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
              <span style={{ fontSize: 11.5, fontWeight: 700, color: "var(--sage)", textTransform: "uppercase", letterSpacing: "0.03em" }}>
                Vista previa: Antes vs. Después
              </span>
              {simulacion.antes.origenTasa === "estimada" && (
                <span style={{ fontSize: 10.5, color: "var(--ink-soft)" }}>
                  Tasa est. ~{simulacion.antes.tasaAnual.toFixed(1)}% anual
                </span>
              )}
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr auto 1fr", gap: "6px 10px", fontSize: 12, alignItems: "center" }}>
              <div style={{ color: "var(--ink-soft)", fontSize: 11 }}>
                Saldo capital
                <div className="despensa-mono" style={{ fontSize: 12.5, fontWeight: 600, color: "var(--ink)" }}>
                  {formatMoney(simulacion.saldoAntes)}
                </div>
              </div>
              <ArrowRight size={13} style={{ color: "var(--sage)" }} />
              <div style={{ color: "var(--ink-soft)", fontSize: 11, textAlign: "right" }}>
                Nuevo saldo
                <div className="despensa-mono" style={{ fontSize: 12.5, fontWeight: 700, color: "var(--sage)" }}>
                  {formatMoney(simulacion.saldoDespues)}
                </div>
              </div>

              {esRecalculable && (
                <>
                  <div style={{ color: "var(--ink-soft)", fontSize: 11 }}>
                    Cuota mensual
                    <div className="despensa-mono" style={{ fontSize: 12.5, fontWeight: 600, color: "var(--ink)" }}>
                      {formatMoney(simulacion.cuotaAntes)}
                    </div>
                  </div>
                  <ArrowRight size={13} style={{ color: "var(--sage)" }} />
                  <div style={{ color: "var(--ink-soft)", fontSize: 11, textAlign: "right" }}>
                    Nueva cuota
                    <div className="despensa-mono" style={{ fontSize: 12.5, fontWeight: 700, color: estrategia === "reducir_cuota" ? "var(--sage)" : "var(--ink)" }}>
                      {simulacion.saldariaPrestamo ? "$0,00" : formatMoney(simulacion.cuotaDespues)}
                    </div>
                  </div>

                  <div style={{ color: "var(--ink-soft)", fontSize: 11 }}>
                    Cuotas restantes
                    <div className="despensa-mono" style={{ fontSize: 12.5, fontWeight: 600, color: "var(--ink)" }}>
                      {simulacion.cuotasRestantesAntes} ({formatFechaCorta(simulacion.fechaFinAntes)})
                    </div>
                  </div>
                  <ArrowRight size={13} style={{ color: "var(--sage)" }} />
                  <div style={{ color: "var(--ink-soft)", fontSize: 11, textAlign: "right" }}>
                    Nuevas restantes
                    <div className="despensa-mono" style={{ fontSize: 12.5, fontWeight: 700, color: simulacion.cuotasAhorradas > 0 ? "var(--sage)" : "var(--ink)" }}>
                      {simulacion.saldariaPrestamo ? "0 (Saldado)" : `${simulacion.cuotasRestantesDespues} (${formatFechaCorta(simulacion.fechaFinDespues)})`}
                    </div>
                  </div>
                </>
              )}
            </div>

            <div
              style={{
                borderTop: "1px solid rgba(16, 185, 129, 0.22)",
                paddingTop: 7,
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 6,
                fontSize: 12,
              }}
            >
              {simulacion.saldariaPrestamo ? (
                <strong style={{ color: "var(--sage)" }}>
                  Con este abono liquidarías el saldo estimado del préstamo.
                </strong>
              ) : (
                <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 12px" }}>
                  {simulacion.interesAhorrado > 0 && (
                    <span>
                      Intereses ahorrados:{" "}
                      <strong className="despensa-mono" style={{ color: "var(--sage)" }}>
                        {formatMoney(simulacion.interesAhorrado)}
                      </strong>
                    </span>
                  )}
                  {simulacion.cuotasAhorradas > 0 && (
                    <span>
                      Terminas{" "}
                      <strong style={{ color: "var(--sage)" }}>
                        {simulacion.cuotasAhorradas} cuota{simulacion.cuotasAhorradas === 1 ? "" : "s"} antes
                      </strong>
                    </span>
                  )}
                  {diferenciaCuota > 0.5 && (
                    <span>
                      Respiro mensual:{" "}
                      <strong className="despensa-mono" style={{ color: "var(--sage)" }}>
                        -{formatMoney(diferenciaCuota)}/mes
                      </strong>
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Fecha y comisión opcional */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <div>
            <label style={{ display: "block", fontSize: 11.5, color: "var(--ink-soft)", marginBottom: 4 }}>
              Fecha del abono
            </label>
            <input
              type="date"
              value={modalAbono.fecha || ""}
              onChange={(e) => setField({ fecha: e.target.value })}
              style={{
                width: "100%",
                padding: "7px 9px",
                borderRadius: 7,
                border: "1px solid var(--line)",
                background: "var(--paper, rgba(255,255,255,0.03))",
                color: "var(--ink)",
                fontSize: 12.5,
                boxSizing: "border-box",
              }}
            />
          </div>
          <div>
            <label style={{ display: "block", fontSize: 11.5, color: "var(--ink-soft)", marginBottom: 4 }}>
              Comisión bancaria (opcional)
            </label>
            <input
              type="number"
              min="0"
              step="0.01"
              placeholder="0.00"
              className="despensa-mono"
              value={modalAbono.comision || ""}
              onChange={(e) => setField({ comision: e.target.value })}
              style={{
                width: "100%",
                padding: "7px 9px",
                borderRadius: 7,
                border: "1px solid var(--line)",
                background: "var(--paper, rgba(255,255,255,0.03))",
                color: "var(--ink)",
                fontSize: 12.5,
                boxSizing: "border-box",
              }}
            />
          </div>
        </div>

        {/* Cuenta de origen */}
        <div>
          <label style={{ display: "block", fontSize: 11.5, color: "var(--ink-soft)", marginBottom: 4 }}>
            ¿Desde qué cuenta sale el dinero?{comisionNum > 0 ? ` (Total: ${formatMoney(totalDesembolso)})` : ""}
          </label>
          <select
            value={modalAbono.cuentaOrigenId || ""}
            onChange={(e) => setField({ cuentaOrigenId: e.target.value || null })}
            style={{
              width: "100%",
              padding: "8px 10px",
              borderRadius: 7,
              border: `1px solid ${saldoInsuficiente ? "var(--stamp)" : "var(--line)"}`,
              background: "var(--paper, rgba(255,255,255,0.03))",
              color: "var(--ink)",
              fontSize: 12.5,
              boxSizing: "border-box",
            }}
          >
            <option value="">Selecciona una cuenta...</option>
            {evaluacion.cuentas.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre} — Disp: {formatMoney(c.saldoDisponible)}
                {totalDesembolso > 0 && !c.suficiente ? " (insuficiente)" : ""}
              </option>
            ))}
            <option value="__SIN_CUENTA__">Efectivo / Otra fuente externa</option>
          </select>
          {saldoInsuficiente && (
            <div style={{ marginTop: 4, fontSize: 11, color: "var(--stamp)" }}>
              Fondos insuficientes en {cuentaSeleccionada.nombre} (faltan {formatMoney(cuentaSeleccionada.faltante)}).
            </div>
          )}
        </div>

        {/* Nota opcional */}
        <div>
          <label style={{ display: "block", fontSize: 11.5, color: "var(--ink-soft)", marginBottom: 4 }}>
            Nota o referencia del banco (opcional)
          </label>
          <input
            type="text"
            placeholder="Ej. Abono con bono / recibo #12345"
            value={modalAbono.nota || ""}
            onChange={(e) => setField({ nota: e.target.value })}
            style={{
              width: "100%",
              padding: "7px 10px",
              borderRadius: 7,
              border: "1px solid var(--line)",
              background: "var(--paper, rgba(255,255,255,0.03))",
              color: "var(--ink)",
              fontSize: 12.5,
              boxSizing: "border-box",
            }}
          />
        </div>

        {modalAbono.error && (
          <div
            style={{
              padding: "8px 10px",
              borderRadius: 8,
              background: "var(--stamp-bg)",
              color: "var(--stamp)",
              fontSize: 12,
              fontWeight: 500,
            }}
          >
            {modalAbono.error}
          </div>
        )}

        {/* Botones */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 8, marginTop: 4, flexWrap: "wrap" }}>
          <button
            type="button"
            disabled={modalAbono.guardando}
            onClick={() => setModalAbono(null)}
            style={{
              padding: "8px 14px",
              fontSize: 12.5,
              fontWeight: 600,
              borderRadius: 8,
              border: "1px solid var(--line)",
              background: "transparent",
              color: "var(--ink-soft)",
              cursor: "pointer",
            }}
          >
            Solo simular / Cerrar
          </button>
          <button
            type="button"
            disabled={modalAbono.guardando || montoNum <= 0 || sinCuentaElegida || !!saldoInsuficiente}
            onClick={() => onConfirmar(simulacion)}
            style={{
              padding: "8px 16px",
              fontSize: 12.5,
              fontWeight: 700,
              borderRadius: 8,
              border: "none",
              background:
                modalAbono.guardando || montoNum <= 0 || sinCuentaElegida || saldoInsuficiente
                  ? "var(--line)"
                  : "var(--sage)",
              color: "#fff",
              cursor:
                modalAbono.guardando || montoNum <= 0 || sinCuentaElegida || saldoInsuficiente
                  ? "not-allowed"
                  : "pointer",
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            <Sparkles size={13} />
            {modalAbono.guardando
              ? "Aplicando abono..."
              : `Confirmar abono${montoNum > 0 ? ` (${formatMoney(totalDesembolso)})` : ""}`}
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(content, document.body) : content;
}
