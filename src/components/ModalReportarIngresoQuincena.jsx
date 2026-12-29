import React, { useEffect, useMemo, useState } from "react";
import { CalendarDays, CheckCircle2, Lock, ShieldAlert, Wallet, X } from "lucide-react";
import { EMPLEADOS_AGENTES } from "../lib/agentesConfig";
import { reportarIngresoNetoQuincena } from "../lib/db";
import { MESES_NOMBRES_INGRESO } from "../lib/presupuestoIngreso";
import EmpleadoAvatar from "./EmpleadoAvatar.jsx";

function formatMoneyRD(n) {
  const num = Number(n) || 0;
  return `RD$ ${num.toLocaleString("es-DO", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatFechaCorta(fechaStr) {
  if (!fechaStr || !/^\d{4}-\d{2}-\d{2}$/.test(fechaStr)) return fechaStr || "";
  const [y, m, d] = fechaStr.split("-");
  return `${d}/${m}/${y}`;
}

function formatTimestamp(ts) {
  if (!ts) return "";
  try {
    const date = typeof ts?.toDate === "function" ? ts.toDate() : new Date(ts);
    if (Number.isNaN(date.getTime())) return "";
    return new Intl.DateTimeFormat("es-DO", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(date);
  } catch {
    return "";
  }
}

export default function ModalReportarIngresoQuincena({
  isOpen,
  onClose,
  periodo,
  fechaCobro = null,
  montoEstimado = 0,
  reporteExistente = null,
  onSuccess,
}) {
  const sofia = EMPLEADOS_AGENTES["asistente-personal"];
  const [montoInput, setMontoInput] = useState("");
  const [notas, setNotas] = useState("");
  const [confirmoInmutable, setConfirmoInmutable] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [reportadoAhora, setReportadoAhora] = useState(null);

  const registroBloqueado = reporteExistente || reportadoAhora;

  useEffect(() => {
    if (!isOpen) return;
    setMontoInput("");
    setNotas("");
    setConfirmoInmutable(false);
    setError("");
    setReportadoAhora(null);
  }, [isOpen, periodo?.year, periodo?.month, periodo?.quincena]);

  const etiquetaPeriodo = useMemo(() => {
    if (!periodo) return "";
    const mesNombre = MESES_NOMBRES_INGRESO[(Number(periodo.month) || 1) - 1] || "";
    const ord =
      periodo.quincena === "Q1"
        ? "1ra quincena (Q1)"
        : periodo.quincena === "Q2"
        ? "2da quincena (Q2)"
        : periodo.quincena;
    return `${mesNombre} ${periodo.year} · ${ord}`;
  }, [periodo]);

  if (!isOpen || !periodo) return null;

  const montoNumerico = (() => {
    const cleaned = String(montoInput || "").replace(/,/g, "").trim();
    const num = Number(cleaned);
    return Number.isFinite(num) ? num : NaN;
  })();

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (registroBloqueado || saving) return;
    setError("");

    if (!Number.isFinite(montoNumerico) || montoNumerico <= 0) {
      setError("Ingresa el monto neto recibido mayor a 0.");
      return;
    }
    if (!confirmoInmutable) {
      setError("Debes confirmar que el ingreso quedará bloqueado y no podrá modificarse.");
      return;
    }

    setSaving(true);
    try {
      const res = await reportarIngresoNetoQuincena({
        year: periodo.year,
        month: periodo.month,
        quincena: periodo.quincena,
        montoNeto: montoNumerico,
        fechaCobro,
        notas,
        montoEstimadoPrevio: montoEstimado > 0 ? montoEstimado : null,
      });
      const nuevoRegistro = {
        ...res,
        notas: notas.trim(),
        fechaCobro,
        reportadoEnIso: new Date().toISOString(),
      };
      setReportadoAhora(nuevoRegistro);
      if (onSuccess) onSuccess(nuevoRegistro);
    } catch (err) {
      setError(err?.message || "No se pudo guardar el reporte de ingreso neto.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-reportar-ingreso-title"
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 120,
        background: "rgba(15, 23, 42, 0.56)",
        backdropFilter: "blur(3px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 14,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "min(460px, 100%)",
          maxHeight: "90vh",
          overflowY: "auto",
          background: "var(--card)",
          border: "1px solid var(--line)",
          borderRadius: 16,
          boxShadow: "0 20px 50px rgba(0,0,0,0.28)",
          padding: "18px 18px 16px",
          display: "flex",
          flexDirection: "column",
          gap: 14,
        }}
      >
        {/* Header con Sofía */}
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 11, minWidth: 0 }}>
            <EmpleadoAvatar agente={sofia} size={46} ringColor={sofia.colorAcento} />
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: sofia.colorAcento, textTransform: "uppercase", letterSpacing: "0.04em" }}>
                {sofia.nombreCorto} · Tarea de día de cobro
              </div>
              <h3
                id="modal-reportar-ingreso-title"
                className="despensa-tab-font"
                style={{ margin: "2px 0 0", fontSize: 16, fontWeight: 700, color: "var(--ink)" }}
              >
                {registroBloqueado ? "Ingreso neto reportado" : "Reportar ingreso neto"}
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: 30,
              height: 30,
              borderRadius: 8,
              border: "1px solid var(--line-soft)",
              background: "var(--paper)",
              color: "var(--ink-soft)",
              cursor: "pointer",
              flexShrink: 0,
            }}
          >
            <X size={15} />
          </button>
        </div>

        {/* Tarjeta del período objetivo */}
        <div
          style={{
            padding: "11px 13px",
            borderRadius: 11,
            background: "var(--paper)",
            border: "1px solid var(--line-soft)",
            display: "flex",
            flexDirection: "column",
            gap: 5,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 700, color: "var(--ink)" }}>
              <CalendarDays size={14} style={{ color: "var(--blue)" }} />
              {etiquetaPeriodo}
            </span>
            {fechaCobro && (
              <span className="despensa-mono" style={{ fontSize: 11, color: "var(--ink-soft)" }}>
                Cobro: {formatFechaCorta(fechaCobro)}
              </span>
            )}
          </div>
          {montoEstimado > 0 && (
            <div style={{ fontSize: 12, color: "var(--ink-soft)" }}>
              Estimado previo en presupuesto:{" "}
              <strong className="despensa-mono" style={{ color: "var(--ink)" }}>
                {formatMoneyRD(montoEstimado)}
              </strong>
            </div>
          )}
        </div>

        {registroBloqueado ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div
              style={{
                padding: "14px 14px",
                borderRadius: 12,
                background: "var(--sage-bg)",
                border: "1px solid var(--sage)",
                display: "flex",
                flexDirection: "column",
                gap: 8,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 12.5, fontWeight: 700, color: "var(--sage)" }}>
                <CheckCircle2 size={16} />
                <span>Asumido en el presupuesto de esta quincena</span>
              </div>
              <div className="despensa-mono" style={{ fontSize: 24, fontWeight: 800, color: "var(--ink)" }}>
                {formatMoneyRD(registroBloqueado.montoNeto)}
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "var(--ink-soft)" }}>
                <Lock size={13} style={{ color: "var(--sage)", flexShrink: 0 }} />
                <span>
                  Bloqueado de forma permanente · No modificable
                  {formatTimestamp(registroBloqueado.reportadoEn || registroBloqueado.reportadoEnIso)
                    ? ` · ${formatTimestamp(registroBloqueado.reportadoEn || registroBloqueado.reportadoEnIso)}`
                    : ""}
                </span>
              </div>
              {registroBloqueado.notas ? (
                <div style={{ fontSize: 12, color: "var(--ink)", paddingTop: 4, borderTop: "1px solid var(--line-soft)" }}>
                  Nota: {registroBloqueado.notas}
                </div>
              ) : null}
            </div>

            <button
              type="button"
              onClick={onClose}
              style={{
                width: "100%",
                padding: "10px 14px",
                borderRadius: 10,
                border: "none",
                background: "var(--ink)",
                color: "var(--paper)",
                fontSize: 13,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              Entendido
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 6 }}>
                <label
                  htmlFor="input-ingreso-neto-quincena"
                  style={{ fontSize: 12.5, fontWeight: 600, color: "var(--ink)", display: "inline-flex", alignItems: "center", gap: 6 }}
                >
                  <Wallet size={13} style={{ color: "var(--sage)" }} />
                  Ingreso neto real recibido (RD$)
                </label>
                {montoEstimado > 0 && (
                  <button
                    type="button"
                    onClick={() => setMontoInput(String(Math.round(montoEstimado * 100) / 100))}
                    style={{
                      background: "transparent",
                      border: "none",
                      padding: 0,
                      fontSize: 11.5,
                      fontWeight: 600,
                      color: "var(--blue)",
                      cursor: "pointer",
                      textDecoration: "underline",
                    }}
                  >
                    Usar estimado
                  </button>
                )}
              </div>
              <input
                id="input-ingreso-neto-quincena"
                type="number"
                step="0.01"
                min="0.01"
                inputMode="decimal"
                required
                autoFocus
                value={montoInput}
                onChange={(e) => setMontoInput(e.target.value)}
                placeholder={montoEstimado > 0 ? String(Math.round(montoEstimado * 100) / 100) : "0.00"}
                className="despensa-mono"
                style={{
                  width: "100%",
                  padding: "11px 12px",
                  fontSize: 17,
                  fontWeight: 700,
                  borderRadius: 10,
                  border: "1.5px solid var(--line)",
                  background: "var(--paper)",
                  color: "var(--ink)",
                  boxSizing: "border-box",
                }}
              />
            </div>

            <div>
              <label
                htmlFor="input-notas-ingreso-quincena"
                style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--ink-soft)", marginBottom: 5 }}
              >
                Nota opcional (ej. horas extras, descuentos o bonos)
              </label>
              <input
                id="input-notas-ingreso-quincena"
                type="text"
                maxLength={240}
                value={notas}
                onChange={(e) => setNotas(e.target.value)}
                placeholder="Opcional"
                style={{
                  width: "100%",
                  padding: "9px 11px",
                  fontSize: 13,
                  borderRadius: 9,
                  border: "1px solid var(--line)",
                  background: "var(--paper)",
                  color: "var(--ink)",
                  boxSizing: "border-box",
                }}
              />
            </div>

            {/* Aviso de inmutabilidad */}
            <div
              style={{
                padding: "10px 12px",
                borderRadius: 10,
                background: "var(--amber-bg)",
                border: "1px solid var(--amber)",
                display: "flex",
                alignItems: "flex-start",
                gap: 8,
                fontSize: 12,
                color: "var(--ink)",
                lineHeight: 1.45,
              }}
            >
              <ShieldAlert size={16} style={{ color: "var(--amber)", flexShrink: 0, marginTop: 1 }} />
              <span>
                <strong>Registro definitivo:</strong> al confirmar, este ingreso neto se asumirá automáticamente en el presupuesto de <strong>{etiquetaPeriodo}</strong> y quedará <strong>bloqueado</strong> (no podrá editarse ni eliminarse).
              </span>
            </div>

            <label
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                fontSize: 12.2,
                color: "var(--ink)",
                cursor: "pointer",
                userSelect: "none",
              }}
            >
              <input
                type="checkbox"
                checked={confirmoInmutable}
                onChange={(e) => setConfirmoInmutable(e.target.checked)}
                style={{ width: 16, height: 16, accentColor: "var(--sage)", cursor: "pointer" }}
              />
              <span>Confirmo que el monto es correcto y no podrá modificarse después.</span>
            </label>

            {error && (
              <div
                style={{
                  padding: "8px 10px",
                  borderRadius: 8,
                  background: "var(--stamp-bg)",
                  color: "var(--stamp)",
                  border: "1px solid var(--stamp)",
                  fontSize: 12,
                  fontWeight: 600,
                }}
              >
                {error}
              </div>
            )}

            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 2 }}>
              <button
                type="button"
                onClick={onClose}
                disabled={saving}
                style={{
                  padding: "9px 14px",
                  borderRadius: 9,
                  border: "1px solid var(--line)",
                  background: "var(--card)",
                  color: "var(--ink-soft)",
                  fontSize: 12.5,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving || !confirmoInmutable || !Number.isFinite(montoNumerico) || montoNumerico <= 0}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "9px 15px",
                  borderRadius: 9,
                  border: "none",
                  background: "var(--sage)",
                  color: "#fff",
                  fontSize: 12.5,
                  fontWeight: 700,
                  cursor: saving || !confirmoInmutable ? "not-allowed" : "pointer",
                  opacity: saving || !confirmoInmutable || !Number.isFinite(montoNumerico) || montoNumerico <= 0 ? 0.55 : 1,
                }}
              >
                <Lock size={13} />
                {saving ? "Guardando…" : "Reportar y fijar"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
