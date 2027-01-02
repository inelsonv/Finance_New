import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Plus, Trash2, X, Landmark, Calendar, Percent, Pencil, Check, MessageCircle, Car, RotateCcw, ChevronDown, ChevronUp, Copy, ArrowLeftRight, CreditCard, Scissors, AlertTriangle, Wallet, Vault, Clock, Zap, User, Table2, MoreVertical, Sparkles, ShieldCheck } from "lucide-react";
import { addPrestamo, deletePrestamo, updatePrestamoEstado, updatePrestamo, addMovimiento, watchBankBalances, getAllChecklistsOnce } from "../lib/db";
import { evaluarCoberturaPagosPrestamo, auditarPrestamosYCuotas, obtenerFechaSaldadoReal } from "../lib/prestamoEstado";
import { confirm } from "../lib/confirm";
import { calcularProyeccionPago } from "../lib/proyeccionPrestamo";
import { lanzarCoheteHaciaPuntos } from "../lib/coheteVolando";
import { calcularSaldosCuentas, evaluarCuentasParaPago, calcularSaldoPendientePrestamo, evaluarSaldoPrestamo } from "../lib/cuentasSaldo";
import {
  ESCENARIOS_DIVISION,
  MODOS_ANIO_DIVISION,
  TRIMESTRES_INFO,
  SEMESTRES_INFO,
  NOMBRES_MESES_CORTOS,
  describirEscenarioDivision,
  contarMesesDivision,
} from "../lib/prestamoDivision";
import CrudTable, { CrudViewToggle, useIsMobile } from "./CrudTable.jsx";
import AumentoPctInline from "./AumentoPctInline.jsx";
import { evaluarCompromisoMensualPrestamo, pagadoDePrestamo, esMicrocreditoPrestamo, tituloPrestamo, nombreCortoPrestamo } from "../lib/endeudamiento";
import { resumirAsignacionesPorDestino } from "../lib/presupuestoIngreso";
import { AppTooltip } from "./AppTooltip.jsx";
import { auth } from "../firebase";
import { findBankItemsForPrestamo } from "../lib/bankBalanceLink";
import TablaAmortizacionPrestamo from "./TablaAmortizacionPrestamo.jsx";
import ModalAbonoCapital from "./ModalAbonoCapital.jsx";

const PLAZO_UNIDADES = ["meses", "años"];
const TIPOS_PRESTAMO = ["Vehículo", "Hipotecario / Vivienda", "Personal", "Estudiantil", "Consolidación de deuda", "Negocio", "Otro"];
const ESTADOS = ["Activo", "Pagado", "En mora"];
const METODOS_PAGO_PRESTAMO = ["Transferencia", "Efectivo", "Tarjeta de Débito", "Cheque", "Descuento Nómina", "Otro"];
const TIPOS_CUENTA_DESTINO = ["Cuentas de Terceros", "Cuenta de Ahorros", "Cuenta Corriente", "Préstamo Directo", "Otro"];

function formatMoney(n) {
  const v = Number.isFinite(n) ? n : 0;
  return "$" + v.toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function todayStr() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function fechaOffsetStr(offsetDias = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDias);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function ultimoViernesStr() {
  const d = new Date();
  const dow = d.getDay(); // 0=Dom .. 5=Vie .. 6=Sab
  const diff = dow === 5 ? 7 : ((dow + 2) % 7);
  d.setDate(d.getDate() - diff);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function describirFechaLimiteMicro(dateStr) {
  if (!dateStr) return null;
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);
  const target = new Date(dateStr + "T00:00:00");
  if (Number.isNaN(target.getTime())) return null;
  const diff = Math.round((target - hoy) / 86400000);
  if (diff < 0) return { texto: `Vencido hace ${Math.abs(diff)} ${Math.abs(diff) === 1 ? "día" : "días"}`, color: "var(--stamp)", bg: "var(--stamp-bg)" };
  if (diff === 0) return { texto: "Pagar hoy", color: "var(--stamp)", bg: "var(--stamp-bg)" };
  if (diff === 1) return { texto: "Pagar mañana", color: "var(--amber)", bg: "rgba(245, 158, 11, 0.14)" };
  if (diff <= 5) return { texto: `En ${diff} días`, color: "var(--amber)", bg: "rgba(245, 158, 11, 0.12)" };
  return { texto: `En ${diff} días`, color: "var(--ink-soft)", bg: "var(--paper)" };
}

function formatDateDisplay(dateStr) {
  if (!dateStr) return "";
  const [y, m, d] = dateStr.split("-");
  return `${d}/${m}/${y}`;
}

function nextNumero(prestamos) {
  let max = 0;
  for (const p of prestamos) {
    const match = /^PT(\d+)$/.exec(p.numero || "");
    if (match) max = Math.max(max, parseInt(match[1], 10));
  }
  return "PT" + String(max + 1).padStart(2, "0");
}

function normalizarCuotas(lista) {
  return (lista || [])
    .filter((c) => c && c.fecha)
    .map((c) => ({ fecha: c.fecha, monto: Math.max(parseFloat(c.monto) || 0, 0) }));
}

export function obtenerInfoCuotasPrestamo(p, movimientos) {
  if (!p) return { totalCuotas: null, cuotasPagadas: 0, cuotasPendientes: null, porcentaje: 0, pagos: [] };

  const pagos = (movimientos || [])
    .filter(
      (m) =>
        m.category === "Pago de préstamo" &&
        m.esAbonoCapital !== true &&
        (m.prestamoId === p.id || (m.prestamoNumero && p.numero && m.prestamoNumero === p.numero))
    )
    .sort(
      (a, b) =>
        String(a.date || "").localeCompare(String(b.date || "")) ||
        String(a.createdAt || "").localeCompare(String(b.createdAt || ""))
    );

  let totalCuotas = null;
  if (p.frecuenciaCuota === "Personalizado") {
    totalCuotas = (p.cuotasPersonalizadas || []).length;
  } else if (p.frecuenciaCuota === "Fecha límite") {
    totalCuotas = 1;
  } else if (p.cantidadCuotas != null && Number(p.cantidadCuotas) > 0) {
    totalCuotas = Math.round(Number(p.cantidadCuotas));
  } else if (p.plazo) {
    const meses = p.plazoUnidad === "años" ? (Number(p.plazo) || 0) * 12 : Number(p.plazo) || 0;
    totalCuotas = p.frecuenciaCuota === "Quincenal" ? meses * 2 : meses;
  }

  const cuotasPagadas = pagos.length;
  let cuotasPendientes = null;

  if (p.estado === "Pagado") {
    cuotasPendientes = 0;
  } else if (totalCuotas != null && totalCuotas > 0) {
    cuotasPendientes = Math.max(0, totalCuotas - cuotasPagadas);
  }

  const porcentaje =
    totalCuotas && totalCuotas > 0
      ? Math.min(100, Math.round((cuotasPagadas / totalCuotas) * 100))
      : 0;

  return {
    totalCuotas,
    cuotasPagadas,
    cuotasPendientes,
    porcentaje,
    pagos,
  };
}

function SelectorEscenarioDivision({
  escenario = "anual",
  semestres = [1, 2],
  trimestres = [1],
  meses = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  modoAnio = "todos",
  anioDivision = 2027,
  onChangeEscenario,
  onChangeSemestres,
  onChangeTrimestres,
  onChangeMeses,
  onChangeModoAnio,
  onChangeAnio,
}) {
  const toggleSemestre = (s) => {
    const list = Array.isArray(semestres) ? [...semestres] : [];
    const idx = list.indexOf(s);
    if (idx >= 0) {
      if (list.length > 1) list.splice(idx, 1);
    } else {
      list.push(s);
      list.sort((a, b) => a - b);
    }
    onChangeSemestres(list);
  };

  const toggleTrimestre = (t) => {
    const list = Array.isArray(trimestres) ? [...trimestres] : [];
    const idx = list.indexOf(t);
    if (idx >= 0) {
      if (list.length > 1) list.splice(idx, 1);
    } else {
      list.push(t);
      list.sort((a, b) => a - b);
    }
    onChangeTrimestres(list);
  };

  const toggleMes = (m) => {
    const list = Array.isArray(meses) ? [...meses] : [];
    const idx = list.indexOf(m);
    if (idx >= 0) {
      if (list.length > 1) list.splice(idx, 1);
    } else {
      list.push(m);
      list.sort((a, b) => a - b);
    }
    onChangeMeses(list);
  };

  const mesesDivididosTotal = useMemo(() => {
    if (escenario === "anual") return 12;
    if (escenario === "semestral") {
      let count = 0;
      if ((semestres || []).includes(1)) count += 6;
      if ((semestres || []).includes(2)) count += 6;
      return count;
    }
    if (escenario === "trimestral") {
      return (trimestres || []).length * 3;
    }
    if (escenario === "personalizado") {
      return (meses || []).length;
    }
    return 12;
  }, [escenario, semestres, trimestres, meses]);

  return (
    <div style={{ marginTop: 12, paddingTop: 10, borderTop: "1px dashed var(--line)" }}>
      {/* 1. Selector de Año de aplicación en el presupuesto */}
      <div style={{ marginBottom: 12, paddingBottom: 10, borderBottom: "1px dashed var(--line)" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
          <label style={{ fontSize: 11, fontWeight: 700, color: "var(--ink-soft)", textTransform: "uppercase", letterSpacing: "0.04em" }}>
            Año de aplicación en el presupuesto
          </label>
          <span
            style={{
              fontSize: 10.5,
              fontWeight: 600,
              padding: "2px 7px",
              borderRadius: 10,
              background: modoAnio === "todos" ? "rgba(16, 185, 129, 0.12)" : "rgba(139, 92, 246, 0.12)",
              color: modoAnio === "todos" ? "var(--sage)" : "#8b5cf6",
            }}
          >
            {modoAnio === "todos" ? "Todos los años" : modoAnio === "a_partir_de" ? `Desde ${anioDivision} en adelante` : `Solo en ${anioDivision}`}
          </span>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 4, marginBottom: 6 }}>
          {MODOS_ANIO_DIVISION.map((m) => {
            const activo = (modoAnio || "todos") === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onChangeModoAnio && onChangeModoAnio(m.id)}
                style={{
                  padding: "6px 4px",
                  borderRadius: 7,
                  background: activo ? "var(--sage)" : "var(--paper)",
                  color: activo ? "#fff" : "var(--ink)",
                  border: `1px solid ${activo ? "var(--sage)" : "var(--line)"}`,
                  cursor: "pointer",
                  fontSize: 10.5,
                  fontWeight: activo ? 700 : 500,
                  textAlign: "center",
                  transition: "all 0.15s ease",
                  lineHeight: 1.2,
                }}
              >
                {m.label}
              </button>
            );
          })}
        </div>

        {modoAnio !== "todos" && (
          <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 10px", borderRadius: 7, background: "rgba(139, 92, 246, 0.08)", border: "1px solid rgba(139, 92, 246, 0.25)" }}>
            <label style={{ fontSize: 11, fontWeight: 600, color: "var(--ink)", flexShrink: 0 }}>
              {modoAnio === "a_partir_de" ? "Variar a partir de:" : "Año de aplicación:"}
            </label>
            <select
              value={anioDivision || 2027}
              onChange={(e) => onChangeAnio && onChangeAnio(Number(e.target.value))}
              style={{
                padding: "4px 8px",
                borderRadius: 6,
                border: "1px solid var(--line)",
                background: "var(--card)",
                color: "var(--ink)",
                fontSize: 12,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              {[2026, 2027, 2028, 2029, 2030].map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
            <span style={{ fontSize: 10.5, color: "var(--ink-soft)" }}>
              {modoAnio === "a_partir_de"
                ? `(Mantiene el curso igual en años anteriores y divide la cuota a partir de ${anioDivision})`
                : `(Aplica la división únicamente en el año ${anioDivision})`}
            </span>
          </div>
        )}
      </div>

      {/* 2. Selector de Escenario (Anual, Semestral, Trimestral, Personalizado) */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
        <label style={{ fontSize: 11, fontWeight: 700, color: "var(--ink-soft)", textTransform: "uppercase", letterSpacing: "0.04em" }}>
          Escenario de aplicación mensual
        </label>
        <span
          style={{
            fontSize: 10.5,
            fontWeight: 600,
            padding: "2px 7px",
            borderRadius: 10,
            background: "rgba(16, 185, 129, 0.12)",
            color: "var(--sage)",
          }}
        >
          {mesesDivididosTotal} de 12 meses divididos
        </span>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 4, marginBottom: 8 }}>
        {ESCENARIOS_DIVISION.map((esc) => {
          const activo = escenario === esc.id;
          return (
            <button
              key={esc.id}
              type="button"
              onClick={() => onChangeEscenario(esc.id)}
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                padding: "6px 2px",
                borderRadius: 7,
                background: activo ? "var(--sage)" : "var(--paper)",
                color: activo ? "#fff" : "var(--ink)",
                border: `1px solid ${activo ? "var(--sage)" : "var(--line)"}`,
                cursor: "pointer",
                transition: "all 0.15s ease",
              }}
            >
              <span style={{ fontSize: 13, lineHeight: 1 }}>{esc.icon}</span>
              <span style={{ fontSize: 10.5, fontWeight: activo ? 700 : 500, marginTop: 2, textAlign: "center" }}>
                {esc.label}
              </span>
            </button>
          );
        })}
      </div>

      {/* Contenido condicional según escenario */}
      {escenario === "anual" && (
        <div style={{ padding: "8px 10px", borderRadius: 6, background: "rgba(16, 185, 129, 0.08)", border: "1px solid rgba(16, 185, 129, 0.2)", fontSize: 11, color: "var(--ink)" }}>
          📅 <strong>Todo el año (Enero a Diciembre):</strong> La cuota se divide en Q1 y Q2 en los 12 meses del año.
        </div>
      )}

      {escenario === "semestral" && (
        <div>
          <div style={{ fontSize: 11, color: "var(--ink-soft)", marginBottom: 6 }}>
            Selecciona en qué semestre(s) deseas dividir la cuota:
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, marginBottom: 6 }}>
            {SEMESTRES_INFO.map((s) => {
              const seleccionado = (semestres || []).includes(s.id);
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => toggleSemestre(s.id)}
                  style={{
                    padding: "7px 9px",
                    borderRadius: 6,
                    border: `1.5px solid ${seleccionado ? "var(--sage)" : "var(--line)"}`,
                    background: seleccionado ? "rgba(16, 185, 129, 0.12)" : "var(--paper)",
                    color: seleccionado ? "var(--sage)" : "var(--ink)",
                    fontSize: 11.5,
                    fontWeight: seleccionado ? 700 : 500,
                    cursor: "pointer",
                    textAlign: "center",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    gap: 1,
                  }}
                >
                  <span>{s.nombre}</span>
                  <span style={{ fontSize: 9.5, opacity: 0.8, fontWeight: 400 }}>{s.mesesTexto}</span>
                </button>
              );
            })}
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            <button
              type="button"
              onClick={() => onChangeSemestres([1, 2])}
              style={{ fontSize: 10, padding: "2px 7px", borderRadius: 4, background: "var(--card)", border: "1px solid var(--line)", color: "var(--ink-soft)", cursor: "pointer" }}
            >
              Ambos semestres
            </button>
            <button
              type="button"
              onClick={() => onChangeSemestres([1])}
              style={{ fontSize: 10, padding: "2px 7px", borderRadius: 4, background: "var(--card)", border: "1px solid var(--line)", color: "var(--ink-soft)", cursor: "pointer" }}
            >
              Solo 1er Semestre
            </button>
            <button
              type="button"
              onClick={() => onChangeSemestres([2])}
              style={{ fontSize: 10, padding: "2px 7px", borderRadius: 4, background: "var(--card)", border: "1px solid var(--line)", color: "var(--ink-soft)", cursor: "pointer" }}
            >
              Solo 2do Semestre
            </button>
          </div>
        </div>
      )}

      {escenario === "trimestral" && (
        <div>
          <div style={{ fontSize: 11, color: "var(--ink-soft)", marginBottom: 6 }}>
            Elige en qué trimestres dividir la cuota:
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 4, marginBottom: 6 }}>
            {TRIMESTRES_INFO.map((t) => {
              const sel = (trimestres || []).includes(t.id);
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => toggleTrimestre(t.id)}
                  style={{
                    padding: "6px 2px",
                    borderRadius: 6,
                    border: `1.5px solid ${sel ? "var(--sage)" : "var(--line)"}`,
                    background: sel ? "rgba(16, 185, 129, 0.12)" : "var(--paper)",
                    color: sel ? "var(--sage)" : "var(--ink)",
                    fontSize: 11,
                    fontWeight: sel ? 700 : 500,
                    cursor: "pointer",
                    textAlign: "center",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    gap: 1,
                  }}
                >
                  <span>{t.label}</span>
                  <span style={{ fontSize: 9, opacity: 0.8, fontWeight: 400 }}>{t.mesesTexto}</span>
                </button>
              );
            })}
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            <button
              type="button"
              onClick={() => onChangeTrimestres([1, 2, 3, 4])}
              style={{ fontSize: 10, padding: "2px 7px", borderRadius: 4, background: "var(--card)", border: "1px solid var(--line)", color: "var(--ink-soft)", cursor: "pointer" }}
            >
              Todos (T1 a T4)
            </button>
            <button
              type="button"
              onClick={() => onChangeTrimestres([1, 2])}
              style={{ fontSize: 10, padding: "2px 7px", borderRadius: 4, background: "var(--card)", border: "1px solid var(--line)", color: "var(--ink-soft)", cursor: "pointer" }}
            >
              Solo T1 y T2
            </button>
            <button
              type="button"
              onClick={() => onChangeTrimestres([3, 4])}
              style={{ fontSize: 10, padding: "2px 7px", borderRadius: 4, background: "var(--card)", border: "1px solid var(--line)", color: "var(--ink-soft)", cursor: "pointer" }}
            >
              Solo T3 y T4
            </button>
          </div>
        </div>
      )}

      {escenario === "personalizado" && (
        <div>
          <div style={{ fontSize: 11, color: "var(--ink-soft)", marginBottom: 6 }}>
            Haz clic en los meses en los que deseas dividir la cuota:
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(6, 1fr)", gap: 4, marginBottom: 6 }}>
            {NOMBRES_MESES_CORTOS.map((mesNombre, idx) => {
              const numMes = idx + 1;
              const sel = (meses || []).includes(numMes);
              return (
                <button
                  key={numMes}
                  type="button"
                  onClick={() => toggleMes(numMes)}
                  style={{
                    padding: "5px 2px",
                    borderRadius: 5,
                    border: `1.5px solid ${sel ? "var(--sage)" : "var(--line)"}`,
                    background: sel ? "rgba(16, 185, 129, 0.15)" : "var(--paper)",
                    color: sel ? "var(--sage)" : "var(--ink-soft)",
                    fontSize: 10.5,
                    fontWeight: sel ? 700 : 500,
                    cursor: "pointer",
                    textAlign: "center",
                  }}
                >
                  {mesNombre}
                </button>
              );
            })}
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            <button
              type="button"
              onClick={() => onChangeMeses([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])}
              style={{ fontSize: 10, padding: "2px 7px", borderRadius: 4, background: "var(--card)", border: "1px solid var(--line)", color: "var(--ink-soft)", cursor: "pointer" }}
            >
              Todos los meses
            </button>
            <button
              type="button"
              onClick={() => onChangeMeses([1, 2, 3, 4, 5, 6])}
              style={{ fontSize: 10, padding: "2px 7px", borderRadius: 4, background: "var(--card)", border: "1px solid var(--line)", color: "var(--ink-soft)", cursor: "pointer" }}
            >
              Ene - Jun
            </button>
            <button
              type="button"
              onClick={() => onChangeMeses([7, 8, 9, 10, 11, 12])}
              style={{ fontSize: 10, padding: "2px 7px", borderRadius: 4, background: "var(--card)", border: "1px solid var(--line)", color: "var(--ink-soft)", cursor: "pointer" }}
            >
              Jul - Dic
            </button>
          </div>
        </div>
      )}

      <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginTop: 6, fontStyle: "italic" }}>
        * En los meses o años no seleccionados se cobrará la cuota completa estándar en una sola quincena.
      </div>
    </div>
  );
}

function SeccionDividirCuota({
  cuota,
  dividirEnQuincenas,
  cuotaQ1,
  cuotaQ2,
  escenarioDivision = "anual",
  semestresDivision = [1, 2],
  trimestresDivision = [1],
  mesesDivision = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  modoAnioDivision = "todos",
  anioDivision = 2027,
  onChangeDividir,
  onChangeQ1,
  onChangeQ2,
  onChangeEscenario,
  onChangeSemestres,
  onChangeTrimestres,
  onChangeMeses,
  onChangeModoAnio,
  onChangeAnio,
}) {
  const cuotaNum = parseFloat(cuota) || 0;
  const q1Num = parseFloat(cuotaQ1) || 0;
  const q2Num = parseFloat(cuotaQ2) || 0;
  const suma = Math.round((q1Num + q2Num) * 100) / 100;
  const diferencia = Math.round((cuotaNum - suma) * 100) / 100;
  const exacto = cuotaNum > 0 && Math.abs(diferencia) < 0.05;

  const aplicar5050 = () => {
    if (cuotaNum <= 0) return;
    const mitad1 = Math.round(cuotaNum / 2);
    const mitad2 = Math.round((cuotaNum - mitad1) * 100) / 100;
    onChangeQ1(String(mitad1));
    onChangeQ2(String(mitad2));
  };

  const balancearQ2 = () => {
    if (cuotaNum <= 0) return;
    const resto = Math.max(0, Math.round((cuotaNum - q1Num) * 100) / 100);
    onChangeQ2(String(resto));
  };

  return (
    <div
      style={{
        marginBottom: 10,
        padding: "10px 12px",
        borderRadius: 10,
        background: dividirEnQuincenas ? "rgba(16, 185, 129, 0.06)" : "var(--paper)",
        border: `1px solid ${dividirEnQuincenas ? "rgba(16, 185, 129, 0.3)" : "var(--line)"}`,
        transition: "all 0.2s ease",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
          <Scissors size={15} style={{ color: dividirEnQuincenas ? "var(--sage)" : "var(--ink-soft)", flexShrink: 0 }} />
          <div>
            <div style={{ fontSize: 13, fontWeight: 600, color: "var(--ink)" }}>
              Dividir cuota en ambas quincenas (Q1 y Q2)
            </div>
            <div style={{ fontSize: 11, color: "var(--ink-soft)" }}>
              Divide el pago mensual para ir más desahogado/flojo en cada quincena
            </div>
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={dividirEnQuincenas}
          onClick={() => {
            const nuevo = !dividirEnQuincenas;
            onChangeDividir(nuevo);
            if (nuevo && (!cuotaQ1 && !cuotaQ2) && cuotaNum > 0) {
              const mitad1 = Math.round(cuotaNum / 2);
              const mitad2 = Math.round((cuotaNum - mitad1) * 100) / 100;
              onChangeQ1(String(mitad1));
              onChangeQ2(String(mitad2));
            }
          }}
          style={{
            width: 40,
            height: 22,
            borderRadius: 12,
            border: "none",
            cursor: "pointer",
            background: dividirEnQuincenas ? "var(--sage)" : "var(--line)",
            position: "relative",
            transition: "background 0.2s",
            flexShrink: 0,
            padding: 0,
          }}
        >
          <span
            style={{
              position: "absolute",
              top: 2,
              left: dividirEnQuincenas ? 20 : 2,
              width: 18,
              height: 18,
              borderRadius: "50%",
              background: "#fff",
              transition: "left 0.2s ease",
              boxShadow: "0 1px 3px rgba(0,0,0,0.2)",
            }}
          />
        </button>
      </div>

      {dividirEnQuincenas && (
        <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px dashed var(--line)" }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 8 }}>
            <div>
              <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: "var(--ink-soft)", marginBottom: 4 }}>
                1ra Quincena (Q1 · días 1-15)
              </label>
              <input
                className="despensa-mono"
                type="number"
                step="0.01"
                min="0"
                placeholder="Monto Q1"
                value={cuotaQ1}
                onChange={(e) => onChangeQ1(e.target.value)}
                style={{ width: "100%", padding: "7px 9px", border: "1px solid var(--line)", borderRadius: 7, fontSize: 13, background: "var(--card)" }}
              />
            </div>
            <div>
              <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: "var(--ink-soft)", marginBottom: 4 }}>
                2da Quincena (Q2 · días 16-fin)
              </label>
              <input
                className="despensa-mono"
                type="number"
                step="0.01"
                min="0"
                placeholder="Monto Q2"
                value={cuotaQ2}
                onChange={(e) => onChangeQ2(e.target.value)}
                style={{ width: "100%", padding: "7px 9px", border: "1px solid var(--line)", borderRadius: 7, fontSize: 13, background: "var(--card)" }}
              />
            </div>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 6, marginBottom: 8 }}>
            <div style={{ display: "flex", gap: 6 }}>
              <button
                type="button"
                onClick={aplicar5050}
                style={{
                  fontSize: 11,
                  padding: "3px 8px",
                  borderRadius: 5,
                  background: "var(--card)",
                  border: "1px solid var(--line)",
                  color: "var(--ink)",
                  cursor: "pointer",
                  fontWeight: 500,
                }}
              >
                Mitad 50 / 50
              </button>
              <button
                type="button"
                onClick={balancearQ2}
                style={{
                  fontSize: 11,
                  padding: "3px 8px",
                  borderRadius: 5,
                  background: "var(--card)",
                  border: "1px solid var(--line)",
                  color: "var(--ink)",
                  cursor: "pointer",
                  fontWeight: 500,
                }}
              >
                Ajustar resto en Q2
              </button>
            </div>
          </div>

          {cuotaNum > 0 && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                padding: "6px 8px",
                borderRadius: 6,
                fontSize: 11.5,
                fontWeight: 500,
                background: exacto ? "rgba(16, 185, 129, 0.12)" : "rgba(239, 68, 68, 0.12)",
                color: exacto ? "var(--sage)" : "var(--stamp)",
                border: `1px solid ${exacto ? "rgba(16, 185, 129, 0.25)" : "rgba(239, 68, 68, 0.25)"}`,
              }}
            >
              {exacto ? (
                <>
                  <Check size={14} style={{ flexShrink: 0 }} />
                  <span>
                    ✓ Suma exacta: <strong>RD$ {suma.toLocaleString("es")}</strong> de RD$ {cuotaNum.toLocaleString("es")} (cuota completa)
                  </span>
                </>
              ) : (
                <>
                  <AlertTriangle size={14} style={{ flexShrink: 0 }} />
                  <span>
                    La suma da <strong>RD$ {suma.toLocaleString("es")}</strong> (diferencia: {diferencia > 0 ? "faltan" : "sobran"} <strong>RD$ {Math.abs(diferencia).toLocaleString("es")}</strong> para completar los RD$ {cuotaNum.toLocaleString("es")}).
                  </span>
                </>
              )}
            </div>
          )}

          <SelectorEscenarioDivision
            escenario={escenarioDivision}
            semestres={semestresDivision}
            trimestres={trimestresDivision}
            meses={mesesDivision}
            modoAnio={modoAnioDivision}
            anioDivision={anioDivision}
            onChangeEscenario={onChangeEscenario}
            onChangeSemestres={onChangeSemestres}
            onChangeTrimestres={onChangeTrimestres}
            onChangeMeses={onChangeMeses}
            onChangeModoAnio={onChangeModoAnio}
            onChangeAnio={onChangeAnio}
          />
        </div>
      )}
    </div>
  );
}

function ModalDividirCuotaRapido({ modalDividir, setModalDividir, onGuardar }) {
  if (!modalDividir || !modalDividir.prestamo) return null;
  const p = modalDividir.prestamo;
  const cuotaNum = Number(p.cuota) || 0;
  const q1Num = parseFloat(modalDividir.cuotaQ1) || 0;
  const q2Num = parseFloat(modalDividir.cuotaQ2) || 0;
  const suma = Math.round((q1Num + q2Num) * 100) / 100;
  const diferencia = Math.round((cuotaNum - suma) * 100) / 100;
  const exacto = cuotaNum > 0 && Math.abs(diferencia) < 0.05;

  const aplicar5050 = () => {
    if (cuotaNum <= 0) return;
    const m1 = Math.round(cuotaNum / 2);
    const m2 = Math.round((cuotaNum - m1) * 100) / 100;
    setModalDividir((prev) => ({ ...prev, cuotaQ1: String(m1), cuotaQ2: String(m2), error: null }));
  };

  const balancearQ2 = () => {
    if (cuotaNum <= 0) return;
    const resto = Math.max(0, Math.round((cuotaNum - q1Num) * 100) / 100);
    setModalDividir((prev) => ({ ...prev, cuotaQ2: String(resto), error: null }));
  };

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1000,
        background: "rgba(0, 0, 0, 0.7)",
        backdropFilter: "blur(4px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !modalDividir.guardando) setModalDividir(null);
      }}
    >
      <div
        style={{
          background: "var(--card)",
          borderRadius: 14,
          border: "1px solid var(--line)",
          maxWidth: 480,
          width: "100%",
          maxHeight: "92vh",
          display: "flex",
          flexDirection: "column",
          boxShadow: "0 20px 40px rgba(0,0,0,0.4)",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "14px 16px",
            borderBottom: "1px solid var(--line-soft)",
            background: "var(--paper)",
            flexShrink: 0,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Scissors size={18} style={{ color: "var(--sage)" }} />
            <div>
              <div style={{ fontSize: 14, fontWeight: 700, color: "var(--ink)" }}>
                Dividir cuota de Préstamo {p.numero}
              </div>
              <div style={{ fontSize: 11, color: "var(--ink-soft)" }}>
                {p.entidadName ? `${p.entidadName} · ` : ""}Pagar en ambas quincenas para ir más flojo
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setModalDividir(null)}
            disabled={modalDividir.guardando}
            style={{ background: "transparent", border: "none", color: "var(--ink-soft)", cursor: "pointer", padding: 4 }}
          >
            <X size={18} />
          </button>
        </div>

        <div style={{ padding: 16, overflowY: "auto", flex: 1 }}>
          {/* Tarjeta de cuota actual */}
          <div
            style={{
              padding: "10px 12px",
              borderRadius: 8,
              background: "var(--paper)",
              border: "1px solid var(--line)",
              marginBottom: 14,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <span style={{ fontSize: 12, color: "var(--ink-soft)" }}>Cuota mensual completa:</span>
            <span className="despensa-mono" style={{ fontSize: 16, fontWeight: 700, color: "var(--ink)" }}>
              {formatMoney(cuotaNum)}
            </span>
          </div>

          {/* Switch activar / desactivar */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "10px 12px",
              borderRadius: 8,
              background: modalDividir.dividirEnQuincenas ? "rgba(16, 185, 129, 0.08)" : "var(--paper)",
              border: `1px solid ${modalDividir.dividirEnQuincenas ? "rgba(16, 185, 129, 0.3)" : "var(--line)"}`,
              marginBottom: 14,
            }}
          >
            <div>
              <div style={{ fontSize: 13, fontWeight: 600, color: "var(--ink)" }}>
                {modalDividir.dividirEnQuincenas ? "División activada" : "División desactivada"}
              </div>
              <div style={{ fontSize: 11, color: "var(--ink-soft)" }}>
                {modalDividir.dividirEnQuincenas
                  ? "Se dividirá el pago entre la 1ra y 2da quincena"
                  : "Se cobrará la cuota entera de una sola vez"}
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={modalDividir.dividirEnQuincenas}
              onClick={() =>
                setModalDividir((prev) => {
                  const nuevo = !prev.dividirEnQuincenas;
                  return {
                    ...prev,
                    dividirEnQuincenas: nuevo,
                    cuotaQ1: nuevo && (!prev.cuotaQ1 || prev.cuotaQ1 === "0") ? String(Math.round(cuotaNum / 2)) : prev.cuotaQ1,
                    cuotaQ2: nuevo && (!prev.cuotaQ2 || prev.cuotaQ2 === "0") ? String(cuotaNum - Math.round(cuotaNum / 2)) : prev.cuotaQ2,
                    error: null,
                  };
                })
              }
              style={{
                width: 44,
                height: 24,
                borderRadius: 12,
                border: "none",
                cursor: "pointer",
                background: modalDividir.dividirEnQuincenas ? "var(--sage)" : "var(--line)",
                position: "relative",
                transition: "background 0.2s",
                padding: 0,
              }}
            >
              <span
                style={{
                  position: "absolute",
                  top: 2,
                  left: modalDividir.dividirEnQuincenas ? 22 : 2,
                  width: 20,
                  height: 20,
                  borderRadius: "50%",
                  background: "#fff",
                  transition: "left 0.2s ease",
                  boxShadow: "0 1px 3px rgba(0,0,0,0.3)",
                }}
              />
            </button>
          </div>

          {modalDividir.dividirEnQuincenas && (
            <>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 8 }}>
                <div>
                  <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: "var(--ink-soft)", marginBottom: 4 }}>
                    Monto 1ra Quincena (Q1)
                  </label>
                  <input
                    className="despensa-mono"
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="Monto Q1"
                    value={modalDividir.cuotaQ1}
                    onChange={(e) =>
                      setModalDividir((prev) => ({ ...prev, cuotaQ1: e.target.value, error: null }))
                    }
                    style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 7, fontSize: 13, background: "var(--card)" }}
                  />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: "var(--ink-soft)", marginBottom: 4 }}>
                    Monto 2da Quincena (Q2)
                  </label>
                  <input
                    className="despensa-mono"
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="Monto Q2"
                    value={modalDividir.cuotaQ2}
                    onChange={(e) =>
                      setModalDividir((prev) => ({ ...prev, cuotaQ2: e.target.value, error: null }))
                    }
                    style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 7, fontSize: 13, background: "var(--card)" }}
                  />
                </div>
              </div>

              <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
                <button
                  type="button"
                  onClick={aplicar5050}
                  style={{
                    fontSize: 11,
                    padding: "4px 8px",
                    borderRadius: 6,
                    background: "var(--paper)",
                    border: "1px solid var(--line)",
                    color: "var(--ink)",
                    cursor: "pointer",
                    fontWeight: 500,
                  }}
                >
                  Mitad 50 / 50 ({formatMoney(Math.round(cuotaNum / 2))})
                </button>
                <button
                  type="button"
                  onClick={balancearQ2}
                  style={{
                    fontSize: 11,
                    padding: "4px 8px",
                    borderRadius: 6,
                    background: "var(--paper)",
                    border: "1px solid var(--line)",
                    color: "var(--ink)",
                    cursor: "pointer",
                    fontWeight: 500,
                  }}
                >
                  Ajustar resto en Q2
                </button>
              </div>

              {/* Validación de suma */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "8px 10px",
                  borderRadius: 7,
                  fontSize: 12,
                  fontWeight: 500,
                  background: exacto ? "rgba(16, 185, 129, 0.12)" : "rgba(239, 68, 68, 0.12)",
                  color: exacto ? "var(--sage)" : "var(--stamp)",
                  border: `1px solid ${exacto ? "rgba(16, 185, 129, 0.25)" : "rgba(239, 68, 68, 0.25)"}`,
                  marginBottom: 10,
                }}
              >
                {exacto ? (
                  <>
                    <Check size={16} style={{ flexShrink: 0 }} />
                    <span>
                      ✓ Suma exacta: <strong>RD$ {suma.toLocaleString("es")}</strong> de RD$ {cuotaNum.toLocaleString("es")}
                    </span>
                  </>
                ) : (
                  <>
                    <AlertTriangle size={16} style={{ flexShrink: 0 }} />
                    <span>
                      La suma da <strong>RD$ {suma.toLocaleString("es")}</strong> (diferencia: {diferencia > 0 ? "faltan" : "sobran"} <strong>RD$ {Math.abs(diferencia).toLocaleString("es")}</strong> para completar los RD$ {cuotaNum.toLocaleString("es")}).
                    </span>
                  </>
                )}
              </div>

              {/* Selector de Escenarios */}
              <SelectorEscenarioDivision
                escenario={modalDividir.escenarioDivision || "anual"}
                semestres={modalDividir.semestresDivision || [1, 2]}
                trimestres={modalDividir.trimestresDivision || [1]}
                meses={modalDividir.mesesDivision || [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]}
                modoAnio={modalDividir.modoAnioDivision || "todos"}
                anioDivision={modalDividir.anioDivision || 2027}
                onChangeEscenario={(val) => setModalDividir((prev) => ({ ...prev, escenarioDivision: val }))}
                onChangeSemestres={(val) => setModalDividir((prev) => ({ ...prev, semestresDivision: val }))}
                onChangeTrimestres={(val) => setModalDividir((prev) => ({ ...prev, trimestresDivision: val }))}
                onChangeMeses={(val) => setModalDividir((prev) => ({ ...prev, mesesDivision: val }))}
                onChangeModoAnio={(val) => setModalDividir((prev) => ({ ...prev, modoAnioDivision: val }))}
                onChangeAnio={(val) => setModalDividir((prev) => ({ ...prev, anioDivision: val }))}
              />
            </>
          )}

          {modalDividir.error && (
            <div
              style={{
                marginTop: 12,
                padding: "8px 10px",
                borderRadius: 7,
                fontSize: 12,
                color: "var(--stamp)",
                background: "rgba(239, 68, 68, 0.1)",
                border: "1px solid rgba(239, 68, 68, 0.25)",
              }}
            >
              {modalDividir.error}
            </div>
          )}
        </div>

        <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 8, padding: "12px 16px", borderTop: "1px solid var(--line-soft)", background: "var(--paper)", flexShrink: 0 }}>
          <button
            type="button"
            onClick={() => setModalDividir(null)}
            disabled={modalDividir.guardando}
            style={{
              padding: "7px 14px",
              borderRadius: 7,
              background: "transparent",
              border: "1px solid var(--line)",
              color: "var(--ink-soft)",
              fontSize: 12.5,
              cursor: "pointer",
            }}
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={onGuardar}
            disabled={modalDividir.guardando || (modalDividir.dividirEnQuincenas && !exacto)}
            style={{
              padding: "7px 16px",
              borderRadius: 7,
              background: "var(--sage)",
              border: "none",
              color: "#fff",
              fontSize: 12.5,
              fontWeight: 600,
              cursor: modalDividir.guardando || (modalDividir.dividirEnQuincenas && !exacto) ? "not-allowed" : "pointer",
              opacity: modalDividir.guardando || (modalDividir.dividirEnQuincenas && !exacto) ? 0.6 : 1,
            }}
          >
            {modalDividir.guardando ? "Guardando..." : "Guardar cambios"}
          </button>
        </div>
      </div>
    </div>
  );
}

const emptyForm = (numero, cuentas = []) => {
  const esPT01 = numero === "PT01";
  return {
    numero,
    tipo: TIPOS_PRESTAMO[0],
    entidadId: "",
    activoId: "",
    montoAprobado: "",
    plazo: "",
    plazoUnidad: "meses",
    cantidadCuotas: "",
    tasaInteres: "",
    tasaPeriodo: "",
    cuota: "",
    dividirEnQuincenas: false,
    cuotaQ1: "",
    cuotaQ2: "",
    escenarioDivision: "anual",
    semestresDivision: [1, 2],
    trimestresDivision: [1],
    mesesDivision: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
    modoAnioDivision: "todos",
    anioDivision: 2027,
    fechaInicio: todayStr(),
    fechaPrimerPago: "",
    estado: "Activo",
    notas: "",
    notificarWhatsapp: false,
    esRevolvente: false,
    saldoActual: "",
    fechaSaldo: "",
    montoMinimoRetiro: "",
    frecuenciaCuota: "Mensual",
    diaPago1: "",
    diaPago2: "",
    fechaLimite: "",
    montoAPagar: "",
    cuotasPersonalizadas: [],
    metodoPago: "Transferencia",
    cuentaDestinoModo: esPT01 ? "tercero" : (cuentas.length > 0 ? "propia" : "tercero"),
    cuentaDestinoId: "",
    cuentaDestinoNombre: "",
    cuentaDestinoBanco: esPT01 ? "Banco Popular" : "",
    cuentaDestinoNumero: esPT01 ? "0002804611" : "",
    cuentaDestinoBeneficiario: esPT01 ? "Julian Ochoa" : "",
    cuentaDestinoTipo: esPT01 ? "Cuentas de Terceros" : "Cuenta de Ahorros",
    acreditarEnCuenta: !esPT01,
  };
};

function parsearDiasPagoForm(frecuencia, d1Str, d2Str) {
  const s1 = String(d1Str ?? "").trim();
  const s2 = String(d2Str ?? "").trim();
  if (frecuencia === "Mensual") {
    if (!s1) return { ok: true, diasPago: null };
    const n1 = parseInt(s1, 10);
    if (!Number.isFinite(n1) || n1 < 1 || n1 > 31) {
      return { ok: false, error: "El día de pago mensual debe estar entre 1 y 31." };
    }
    return { ok: true, diasPago: [n1] };
  }
  if (frecuencia === "Quincenal") {
    if (!s1 && !s2) return { ok: true, diasPago: null };
    if (!s1 || !s2) {
      return { ok: false, error: "En frecuencia quincenal debes indicar ambos días de pago (por ejemplo 15 y 30)." };
    }
    const n1 = parseInt(s1, 10);
    const n2 = parseInt(s2, 10);
    if (!Number.isFinite(n1) || n1 < 1 || n1 > 31 || !Number.isFinite(n2) || n2 < 1 || n2 > 31) {
      return { ok: false, error: "Los días de pago quincenales deben estar entre 1 y 31." };
    }
    if (n1 === n2) {
      return { ok: false, error: "Los dos días de pago quincenales deben ser distintos." };
    }
    return { ok: true, diasPago: [n1, n2].sort((a, b) => a - b) };
  }
  return { ok: true, diasPago: null };
}

const emptyMicroForm = () => ({
  concepto: "",
  acreedor: "",
  entidadId: "",
  monto: "",
  fechaConsumo: todayStr(),
  fechaLimite: "",
  metodoPago: "Efectivo",
  notas: "",
  acreditarEnCuenta: false,
  cuentaDestinoId: "",
});

const aceptaPrimerPago = (frecuencia) => frecuencia === "Mensual" || frecuencia === "Quincenal";

function CampoPrimerPago({ value, min, onChange }) {
  return (
    <div style={{ marginBottom: 8 }}>
      <label style={{ display: "block", fontSize: 11, color: "var(--ink-soft)" }}>
        Fecha del primer pago (opcional):
        <input
          type="date"
          value={value || ""}
          min={min || undefined}
          onChange={(e) => onChange(e.target.value)}
          style={{ width: "100%", marginTop: 4, padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
        />
      </label>
      <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginTop: 4 }}>
        No se generan cuotas antes de esta fecha. Si la dejas vacía, se calculan desde la fecha de inicio.
      </div>
    </div>
  );
}

export default function Prestamos({ prestamos, entidades, movimientos, activos, cuentas = [], asignacionesExtraordinarias = [], focusPrestamoId, soloCuotasEndeudamiento = false, onClearFiltroEndeudamiento }) {
  const isMobile = useIsMobile();
  const asignacionesPorPrestamo = useMemo(
    () => resumirAsignacionesPorDestino(asignacionesExtraordinarias).porPrestamo,
    [asignacionesExtraordinarias]
  );
  const [showForm, setShowForm] = useState(false);
  const [showMicroForm, setShowMicroForm] = useState(false);
  const [microForm, setMicroForm] = useState(() => emptyMicroForm());
  const [microError, setMicroError] = useState(null);
  const [microSaving, setMicroSaving] = useState(false);
  const [vistaModo, setVistaModo] = useState(() => {
    try {
      const saved = localStorage.getItem("smart-finance-prestamos-vista");
      if (saved === "tabla" || saved === "tarjetas") return saved;
    } catch {}
    return "tabla";
  });
  const [showHistorico, setShowHistorico] = useState(() => {
    try {
      const saved = localStorage.getItem("smart-finance-prestamos-historico-open");
      if (saved !== null) return saved === "1";
    } catch {}
    return true;
  });

  const [form, setForm] = useState(() => emptyForm(nextNumero(prestamos), cuentas));
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState(null);
  const [editError, setEditError] = useState(null);
  const [editSaving, setEditSaving] = useState(false);
  const [revolventeAbiertoId, setRevolventeAbiertoId] = useState(null);
  const [copiadoId, setCopiadoId] = useState(null);
  const [detallesAbiertos, setDetallesAbiertos] = useState({});
  const [amortizacionAbierta, setAmortizacionAbierta] = useState({});
  const [menuAcciones, setMenuAcciones] = useState(null); // { prestamo, top, right, openUp }
  const [modalMarcarPagado, setModalMarcarPagado] = useState(null);
  const [avisoEstadoPrestamo, setAvisoEstadoPrestamo] = useState(null);
  const [auditoriaPanel, setAuditoriaPanel] = useState({ abierto: false, cargando: false, datos: null, error: null });

  const ejecutarAuditoriaPrestamos = async () => {
    setAuditoriaPanel((prev) => ({ ...prev, abierto: true, cargando: true, error: null }));
    try {
      const checklistsPorPeriodo = await getAllChecklistsOnce();
      const datos = auditarPrestamosYCuotas({ prestamos, movimientos, checklistsPorPeriodo });
      setAuditoriaPanel({ abierto: true, cargando: false, datos, error: null });
    } catch (err) {
      setAuditoriaPanel({ abierto: true, cargando: false, datos: null, error: err?.message || String(err) });
    }
  };

  const abrirModalMarcarPagado = (p, cobertura) => {
    const montoSug = cobertura?.faltante != null && cobertura.faltante > 0 ? String(cobertura.faltante) : "";
    setModalMarcarPagado({
      prestamo: p,
      cobertura,
      modo: "pago",
      monto: montoSug,
      fecha: todayStr(),
      metodoPago: p.metodoPago || "Transferencia",
      cuentaOrigenId: (cuentas || []).length > 0 ? null : "__SIN_CUENTA__",
      motivoCierre: "",
      confirmadoCierre: false,
      guardando: false,
      error: null,
    });
  };

  const solicitarCambioEstadoPrestamo = async (p, nuevoEstado) => {
    if (!p || !nuevoEstado) return;
    if (nuevoEstado !== "Pagado") {
      await updatePrestamoEstado(p.id, nuevoEstado);
      return;
    }
    const cov = evaluarCoberturaPagosPrestamo(p, movimientos);
    if (!cov.cubierto) {
      abrirModalMarcarPagado(p, cov);
      return;
    }
    try {
      await updatePrestamoEstado(p.id, "Pagado");
      setShowHistorico(true);
      try {
        localStorage.setItem("smart-finance-prestamos-historico-open", "1");
      } catch {}
    } catch (err) {
      if (err?.code === "PAGOS_INSUFICIENTES" || err?.code === "FALTAN_DATOS_DEUDA") {
        abrirModalMarcarPagado(p, err.cobertura || cov);
        return;
      }
      setAvisoEstadoPrestamo({
        prestamo: p,
        tipo: "error",
        mensaje: err?.message || String(err),
      });
    }
  };

  const confirmarPagoDesdeModalSaldar = async () => {
    if (!modalMarcarPagado?.prestamo) return;
    const p = modalMarcarPagado.prestamo;
    const monto = parseFloat(modalMarcarPagado.monto);
    if (!Number.isFinite(monto) || monto <= 0) {
      setModalMarcarPagado((prev) => ({ ...prev, error: "Ingresa un monto válido mayor a 0." }));
      return;
    }
    if ((cuentas || []).length > 0 && modalMarcarPagado.cuentaOrigenId == null) {
      setModalMarcarPagado((prev) => ({ ...prev, error: "Selecciona una cuenta o elige Efectivo / Sin descontar." }));
      return;
    }
    const cuentaOrigenIdReal =
      modalMarcarPagado.cuentaOrigenId && modalMarcarPagado.cuentaOrigenId !== "__SIN_CUENTA__"
        ? modalMarcarPagado.cuentaOrigenId
        : null;
    const cuentaOrigen = cuentaOrigenIdReal ? (cuentas || []).find((c) => c.id === cuentaOrigenIdReal) || null : null;

    setModalMarcarPagado((prev) => ({ ...prev, guardando: true, error: null }));
    try {
      const esMicro = esMicrocreditoPrestamo(p);
      const fecha = modalMarcarPagado.fecha || todayStr();
      const nuevoMov = {
        type: "Gasto",
        category: "Pago de préstamo",
        amount: monto,
        description: esMicro
          ? `Liquidación ${tituloPrestamo(p, { incluirPrefijo: false })}`
          : `Pago final préstamo ${p.numero || ""}`.trim(),
        date: fecha,
        metodoPago: modalMarcarPagado.metodoPago || (cuentaOrigen ? "Transferencia" : "Efectivo"),
        entidadId: p.entidadId || null,
        entidadName: p.entidadName || p.acreedor || "",
        prestamoId: p.id,
        prestamoNumero: p.numero || "",
        cuentaOrigenId: cuentaOrigen ? cuentaOrigen.id : null,
        cuentaOrigenNombre: cuentaOrigen ? cuentaOrigen.nombre : "",
      };
      await addMovimiento(nuevoMov);

      const covNueva = evaluarCoberturaPagosPrestamo(p, [...(movimientos || []), nuevoMov]);
      if (covNueva.cubierto) {
        await updatePrestamoEstado(p.id, "Pagado");
        setShowHistorico(true);
        try {
          localStorage.setItem("smart-finance-prestamos-historico-open", "1");
        } catch {}
        setModalMarcarPagado(null);
      } else {
        setModalMarcarPagado((prev) => ({
          ...prev,
          cobertura: covNueva,
          monto: covNueva.faltante != null && covNueva.faltante > 0 ? String(covNueva.faltante) : "",
          guardando: false,
          error: `Pago de ${formatMoney(monto)} registrado. ${covNueva.mensajeFaltante}`,
        }));
      }
    } catch (err) {
      setModalMarcarPagado((prev) => ({ ...prev, guardando: false, error: err?.message || String(err) }));
    }
  };

  const confirmarCierreSinPago = async () => {
    if (!modalMarcarPagado?.prestamo) return;
    const p = modalMarcarPagado.prestamo;
    const motivo = String(modalMarcarPagado.motivoCierre || "").trim();
    if (motivo.length < 3) {
      setModalMarcarPagado((prev) => ({
        ...prev,
        error: "Debes indicar el motivo del cierre sin pago (ej. pagado antes de usar la app o saldo condonado).",
      }));
      return;
    }
    if (!modalMarcarPagado.confirmadoCierre) {
      setModalMarcarPagado((prev) => ({
        ...prev,
        error: "Marca la casilla de confirmación para cerrar este préstamo sin pago registrado.",
      }));
      return;
    }
    setModalMarcarPagado((prev) => ({ ...prev, guardando: true, error: null }));
    try {
      await updatePrestamoEstado(p.id, "Pagado", {
        cerradoSinPago: true,
        motivo,
        confirmado: true,
      });
      setShowHistorico(true);
      try {
        localStorage.setItem("smart-finance-prestamos-historico-open", "1");
      } catch {}
      setModalMarcarPagado(null);
    } catch (err) {
      setModalMarcarPagado((prev) => ({ ...prev, guardando: false, error: err?.message || String(err) }));
    }
  };
  const toggleDetalles = (id) => {
    setDetallesAbiertos((prev) => {
      const nextOpen = !prev[id];
      if (nextOpen) setAmortizacionAbierta((a) => ({ ...a, [id]: false }));
      return { ...prev, [id]: nextOpen };
    });
  };
  const toggleAmortizacion = (id) => {
    setAmortizacionAbierta((prev) => {
      const nextOpen = !prev[id];
      if (nextOpen) {
        setDetallesAbiertos((d) => ({ ...d, [id]: false }));
        setEditingId((cur) => (cur === id ? null : cur));
      }
      return { ...prev, [id]: nextOpen };
    });
  };

  const abrirMenuAcciones = (event, prestamo) => {
    event.stopPropagation();
    if (menuAcciones?.prestamo?.id === prestamo.id) {
      setMenuAcciones(null);
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const estimatedHeight = 190;
    const openUp = window.innerHeight - rect.bottom < estimatedHeight && rect.top > estimatedHeight;
    setMenuAcciones({
      prestamo,
      top: openUp ? rect.top - 6 : rect.bottom + 6,
      right: Math.max(window.innerWidth - rect.right, 12),
      openUp,
    });
  };

  useEffect(() => {
    if (!menuAcciones) return undefined;
    const cerrar = () => setMenuAcciones(null);
    const onKeyDown = (e) => {
      if (e.key === "Escape") cerrar();
    };
    window.addEventListener("click", cerrar);
    window.addEventListener("scroll", cerrar, true);
    window.addEventListener("resize", cerrar);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("click", cerrar);
      window.removeEventListener("scroll", cerrar, true);
      window.removeEventListener("resize", cerrar);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [menuAcciones]);

  const [modalDividir, setModalDividir] = useState(null);
  const [modalPago, setModalPago] = useState(null);
  const [modalAbono, setModalAbono] = useState(null);
  const [whatsappAviso, setWhatsappAviso] = useState(null);
  const [bankBalances, setBankBalances] = useState(null);

  useEffect(() => {
    const uid = auth.currentUser?.uid;
    if (!uid) return undefined;
    return watchBankBalances(uid, setBankBalances, () => {});
  }, []);

  const abrirModalDividir = (p) => {
    const cuota = Number(p.cuota) || 0;
    const mitad1 = Math.round(cuota / 2);
    const mitad2 = Math.round((cuota - mitad1) * 100) / 100;
    setModalDividir({
      prestamo: p,
      dividirEnQuincenas: p.dividirEnQuincenas ?? true,
      cuotaQ1: p.cuotaQ1 != null ? String(p.cuotaQ1) : String(mitad1),
      cuotaQ2: p.cuotaQ2 != null ? String(p.cuotaQ2) : String(mitad2),
      escenarioDivision: p.escenarioDivision || "anual",
      semestresDivision: Array.isArray(p.semestresDivision) && p.semestresDivision.length > 0 ? p.semestresDivision : [1, 2],
      trimestresDivision: Array.isArray(p.trimestresDivision) && p.trimestresDivision.length > 0 ? p.trimestresDivision : [1],
      mesesDivision: Array.isArray(p.mesesDivision) && p.mesesDivision.length > 0 ? p.mesesDivision : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
      modoAnioDivision: p.modoAnioDivision || "todos",
      anioDivision: p.anioDivision || 2027,
      error: null,
      guardando: false,
    });
  };

  const guardarModalDividir = async () => {
    if (!modalDividir || !modalDividir.prestamo) return;
    const p = modalDividir.prestamo;
    const cuota = Number(p.cuota) || 0;

    if (!modalDividir.dividirEnQuincenas) {
      setModalDividir((prev) => ({ ...prev, guardando: true, error: null }));
      try {
        await updatePrestamo(p.id, {
          dividirEnQuincenas: false,
          cuotaQ1: null,
          cuotaQ2: null,
        });
        setModalDividir(null);
      } catch (e) {
        setModalDividir((prev) => ({ ...prev, guardando: false, error: e.message || String(e) }));
      }
      return;
    }

    const q1 = parseFloat(modalDividir.cuotaQ1);
    const q2 = parseFloat(modalDividir.cuotaQ2);
    const cuotaQ1 = Number.isFinite(q1) ? q1 : Math.round(cuota / 2);
    const cuotaQ2 = Number.isFinite(q2) ? q2 : cuota - cuotaQ1;
    const suma = Math.round((cuotaQ1 + cuotaQ2) * 100) / 100;
    const esperado = Math.round(cuota * 100) / 100;

    if (Math.abs(suma - esperado) > 0.05) {
      setModalDividir((prev) => ({
        ...prev,
        error: `La suma de ambas quincenas (RD$ ${cuotaQ1.toLocaleString("es")} + RD$ ${cuotaQ2.toLocaleString("es")} = RD$ ${suma.toLocaleString("es")}) debe ser exactamente igual a la cuota mensual de RD$ ${esperado.toLocaleString("es")}.`,
      }));
      return;
    }

    setModalDividir((prev) => ({ ...prev, guardando: true, error: null }));
    try {
      await updatePrestamo(p.id, {
        dividirEnQuincenas: true,
        cuotaQ1,
        cuotaQ2,
        escenarioDivision: modalDividir.escenarioDivision || "anual",
        semestresDivision: modalDividir.semestresDivision || [1, 2],
        trimestresDivision: modalDividir.trimestresDivision || [1],
        mesesDivision: modalDividir.mesesDivision || [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
        modoAnioDivision: modalDividir.modoAnioDivision || "todos",
        anioDivision: Number(modalDividir.anioDivision) || 2027,
      });
      setModalDividir(null);
    } catch (e) {
      setModalDividir((prev) => ({ ...prev, guardando: false, error: e.message || String(e) }));
    }
  };

  const copiarCuenta = async (texto, id) => {
    if (!texto) return;
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(texto);
      } else {
        const t = document.createElement("textarea");
        t.value = texto;
        document.body.appendChild(t);
        t.select();
        document.execCommand("copy");
        document.body.removeChild(t);
      }
      setCopiadoId(id);
      setTimeout(() => setCopiadoId(null), 2000);
    } catch (e) {
      console.error("Error al copiar cuenta:", e);
    }
  };

  const prestamosActivos = useMemo(() => prestamos.filter((p) => p.estado !== "Pagado" || p.id === editingId), [prestamos, editingId]);
  const prestamosPagados = useMemo(() => prestamos.filter((p) => p.estado === "Pagado" && p.id !== editingId), [prestamos, editingId]);

  const prestamosVisibles = useMemo(() => {
    if (!soloCuotasEndeudamiento) return prestamosActivos;
    return prestamosActivos.filter((p) => {
      const comp = evaluarCompromisoMensualPrestamo(p, pagadoDePrestamo(p, movimientos));
      return comp.incluido && comp.montoMensual > 0;
    });
  }, [prestamosActivos, soloCuotasEndeudamiento, movimientos]);

  const totalCuotasEndeudamiento = useMemo(
    () =>
      prestamosVisibles.reduce((s, p) => {
        const comp = evaluarCompromisoMensualPrestamo(p, pagadoDePrestamo(p, movimientos));
        return s + (comp.montoMensual || 0);
      }, 0),
    [prestamosVisibles, movimientos]
  );

  const enfocarPrestamoEnLista = (id) => {
    setDetallesAbiertos((prev) => ({ ...prev, [id]: true }));
    setTimeout(() => {
      const el = document.querySelector(`[data-record-id="${CSS.escape(id)}"]`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        el.classList.add("despensa-highlight");
        setTimeout(() => el.classList.remove("despensa-highlight"), 2000);
      }
    }, 60);
  };

  useEffect(() => {
    if (focusPrestamoId) {
      setDetallesAbiertos((prev) => ({ ...prev, [focusPrestamoId]: true }));
      if (prestamos.some((p) => p.id === focusPrestamoId && p.estado === "Pagado")) {
        setShowHistorico(true);
      }
    }
  }, [focusPrestamoId, prestamos]);

  const openForm = () => {
    setForm(emptyForm(nextNumero(prestamos), cuentas));
    setFormError(null);
    setShowMicroForm(false);
    setShowForm(true);
  };

  const openMicroForm = () => {
    setMicroForm(emptyMicroForm());
    setMicroError(null);
    setShowForm(false);
    setShowMicroForm(true);
  };

  const handleAddMicro = async () => {
    const concepto = microForm.concepto.trim();
    const acreedor = microForm.acreedor.trim();
    const monto = parseFloat(microForm.monto);
    if (!concepto && !acreedor) {
      setMicroError("Indica qué fue (ej. Desayuno) o a quién le debes (ej. Mi madre).");
      return;
    }
    if (!Number.isFinite(monto) || monto <= 0) {
      setMicroError("Ingresa un monto válido mayor a 0.");
      return;
    }
    if (microForm.acreditarEnCuenta && !microForm.cuentaDestinoId) {
      setMicroError("Selecciona la cuenta donde recibiste el dinero.");
      return;
    }

    setMicroSaving(true);
    setMicroError(null);
    try {
      const entidadMatch = microForm.entidadId
        ? entidades.find((e) => e.docId === microForm.entidadId)
        : entidades.find((e) => e.name && acreedor && e.name.trim().toLowerCase() === acreedor.toLowerCase());
      const cuentaSel = microForm.acreditarEnCuenta
        ? cuentas.find((c) => c.id === microForm.cuentaDestinoId)
        : null;
      const acreedorFinal = acreedor || entidadMatch?.name || "";
      const fechaConsumoFinal = microForm.fechaConsumo || todayStr();

      await addPrestamo({
        numero: "",
        esMicrocredito: true,
        concepto: concepto || (acreedorFinal ? `Préstamo de ${acreedorFinal}` : "Microcrédito"),
        acreedor: acreedorFinal,
        fechaConsumo: fechaConsumoFinal,
        tipo: "Microcrédito",
        entidadId: entidadMatch?.docId || null,
        entidadName: acreedorFinal,
        montoAprobado: monto,
        plazo: 1,
        plazoUnidad: "meses",
        tasaInteres: null,
        cuota: null,
        fechaInicio: fechaConsumoFinal,
        estado: "Activo",
        notas: microForm.notas.trim(),
        notificarWhatsapp: false,
        frecuenciaCuota: "Fecha límite",
        fechaLimite: microForm.fechaLimite || null,
        metodoPago: microForm.metodoPago || "Efectivo",
        cuentaDestinoModo: cuentaSel ? "propia" : "tercero",
        cuentaDestinoId: cuentaSel ? cuentaSel.id : null,
        cuentaDestinoNombre: cuentaSel ? cuentaSel.nombre : "",
        cuentaDestinoBanco: cuentaSel ? (cuentaSel.entidadName || "") : "",
        cuentaDestinoNumero: cuentaSel ? (cuentaSel.numeroCuenta || "") : "",
        cuentaDestinoBeneficiario: cuentaSel ? (cuentaSel.nombre || "") : "",
        cuentaDestinoTipo: cuentaSel ? `Cuenta de ${cuentaSel.tipo}` : "",
        acreditarEnCuenta: !!cuentaSel,
      });
      setShowMicroForm(false);
    } catch (err) {
      setMicroError(err.message || String(err));
    } finally {
      setMicroSaving(false);
    }
  };

  const startEdit = (p) => {
    setEditingId(p.id);
    setEditError(null);
    if (esMicrocreditoPrestamo(p)) {
      setEditForm({
        esMicrocredito: true,
        concepto: p.concepto || "",
        acreedor: p.acreedor || p.entidadName || "",
        entidadId: p.entidadId || "",
        montoAprobado: p.montoAprobado != null ? String(p.montoAprobado) : "",
        fechaConsumo: p.fechaConsumo || p.fechaInicio || todayStr(),
        fechaLimite: p.fechaLimite || "",
        estado: p.estado || "Activo",
        metodoPago: p.metodoPago || "Efectivo",
        notas: p.notas || "",
      });
      return;
    }
    const fechasOverride = p.cuotasPersonalizadasOverrides || {};
    const esPT01 = p.numero === "PT01";
    const diasPagoArr = Array.isArray(p.diasPago) ? p.diasPago : [];
    setEditForm({
      esMicrocredito: false,
      tipo: p.tipo || TIPOS_PRESTAMO[0],
      entidadId: p.entidadId || "",
      activoId: p.activoId || "",
      esRevolvente: !!p.esRevolvente,
      saldoActual: p.saldoActual != null ? String(p.saldoActual) : "",
      saldoActualOriginal: p.saldoActual != null ? Number(p.saldoActual) : null,
      pagadoAlSyncOriginal: p.pagadoAlSync != null ? Number(p.pagadoAlSync) : null,
      saldoOrigenOriginal: p.saldoOrigen || null,
      fechaSaldo: p.fechaSaldo || "",
      fechaSaldoOriginal: p.fechaSaldo || "",
      montoMinimoRetiro: p.montoMinimoRetiro != null ? String(p.montoMinimoRetiro) : "",
      montoAprobado: p.montoAprobado != null ? String(p.montoAprobado) : "",
      plazo: p.plazo != null ? String(p.plazo) : "",
      plazoUnidad: p.plazoUnidad || "meses",
      cantidadCuotas: p.cantidadCuotas != null ? String(p.cantidadCuotas) : "",
      tasaInteres: p.tasaInteres != null ? String(p.tasaInteres) : "",
      tasaInteresOriginal: p.tasaInteres != null ? Number(p.tasaInteres) : null,
      tasaPeriodo: p.tasaPeriodo || "",
      cuota: p.cuota != null ? String(p.cuota) : "",
      dividirEnQuincenas: !!p.dividirEnQuincenas,
      cuotaQ1: p.cuotaQ1 != null ? String(p.cuotaQ1) : (p.dividirEnQuincenas && p.cuota ? String(Math.round(p.cuota / 2)) : ""),
      cuotaQ2: p.cuotaQ2 != null ? String(p.cuotaQ2) : (p.dividirEnQuincenas && p.cuota ? String(p.cuota - Math.round(p.cuota / 2)) : ""),
      escenarioDivision: p.escenarioDivision || "anual",
      semestresDivision: Array.isArray(p.semestresDivision) && p.semestresDivision.length > 0 ? p.semestresDivision : [1, 2],
      trimestresDivision: Array.isArray(p.trimestresDivision) && p.trimestresDivision.length > 0 ? p.trimestresDivision : [1],
      mesesDivision: Array.isArray(p.mesesDivision) && p.mesesDivision.length > 0 ? p.mesesDivision : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
      modoAnioDivision: p.modoAnioDivision || "todos",
      anioDivision: p.anioDivision || 2027,
      fechaInicio: p.fechaInicio || todayStr(),
      fechaPrimerPago: p.fechaPrimerPago || "",
      estado: p.estado || "Activo",
      notas: p.notas || "",
      notificarWhatsapp: !!p.notificarWhatsapp,
      frecuenciaCuota: p.frecuenciaCuota || "Mensual",
      diaPago1: diasPagoArr[0] != null ? String(diasPagoArr[0]) : "",
      diaPago2: diasPagoArr[1] != null ? String(diasPagoArr[1]) : "",
      fechaLimite: p.fechaLimite || "",
      montoAPagar: p.montoAPagar != null ? String(p.montoAPagar) : "",
      metodoPago: p.metodoPago || "Transferencia",
      cuentaDestinoModo: p.cuentaDestinoModo || (p.cuentaDestinoId ? "propia" : "tercero"),
      cuentaDestinoId: p.cuentaDestinoId || "",
      cuentaDestinoNombre: p.cuentaDestinoNombre || "",
      cuentaDestinoBanco: p.cuentaDestinoBanco || (esPT01 ? "Banco Popular" : (p.entidadName || "")),
      cuentaDestinoNumero: p.cuentaDestinoNumero || (esPT01 ? "0002804611" : ""),
      cuentaDestinoBeneficiario: p.cuentaDestinoBeneficiario || (esPT01 ? "Julian Ochoa" : ""),
      cuentaDestinoTipo: p.cuentaDestinoTipo || (esPT01 ? "Cuentas de Terceros" : "Cuenta de Ahorros"),
      acreditarEnCuenta:
        p.acreditarEnCuenta !== undefined
          ? !!p.acreditarEnCuenta
          : !!p.cuentaDestinoId && p.cuentaDestinoModo !== "tercero",
      cuotasPersonalizadas: p.cuotasPersonalizadas ? p.cuotasPersonalizadas.map((c) => {
        const override = fechasOverride[c.fecha];
        return {
          fecha: (typeof override === "string" ? override : override?.fecha) || c.fecha || "",
          monto: c.monto != null ? String(c.monto) : "",
        };
      }) : [],
    });
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditForm(null);
    setEditError(null);
  };

  const saveEdit = async () => {
    if (editForm?.esMicrocredito) {
      const concepto = (editForm.concepto || "").trim();
      const acreedor = (editForm.acreedor || "").trim();
      const monto = parseFloat(editForm.montoAprobado);
      if (!concepto && !acreedor) {
        setEditError("Indica un concepto o a quién le debes.");
        return;
      }
      if (!Number.isFinite(monto) || monto <= 0) {
        setEditError("Ingresa un monto válido mayor a 0.");
        return;
      }
      setEditSaving(true);
      setEditError(null);
      try {
        const entidadMatch = entidades.find((e) => e.name && acreedor && e.name.trim().toLowerCase() === acreedor.toLowerCase());
        await updatePrestamo(editingId, {
          numero: "",
          esMicrocredito: true,
          tipo: "Microcrédito",
          concepto: concepto || (acreedor ? `Préstamo de ${acreedor}` : "Microcrédito"),
          acreedor,
          entidadId: entidadMatch?.docId || null,
          entidadName: acreedor,
          montoAprobado: monto,
          fechaConsumo: editForm.fechaConsumo || todayStr(),
          fechaInicio: editForm.fechaConsumo || todayStr(),
          fechaLimite: editForm.fechaLimite || null,
          estado: editForm.estado || "Activo",
          metodoPago: editForm.metodoPago || "Efectivo",
          notas: (editForm.notas || "").trim(),
          frecuenciaCuota: "Fecha límite",
        });
        if (editForm.estado === "Pagado") {
          setShowHistorico(true);
          try {
            localStorage.setItem("smart-finance-prestamos-historico-open", "1");
          } catch {}
        }
        cancelEdit();
      } catch (err) {
        if (err?.code === "PAGOS_INSUFICIENTES" || err?.code === "FALTAN_DATOS_DEUDA") {
          const pOrig = (prestamos || []).find((x) => x.id === editingId);
          if (pOrig) abrirModalMarcarPagado(pOrig, err.cobertura);
        }
        setEditError(err.message || String(err));
      } finally {
        setEditSaving(false);
      }
      return;
    }

    const monto = parseFloat(editForm.montoAprobado);
    if (!editForm.entidadId) {
      setEditError("Selecciona la entidad prestamista");
      return;
    }
    if (!Number.isFinite(monto) || monto <= 0) {
      setEditError("Ingresa un monto aprobado válido");
      return;
    }
    setEditSaving(true);
    setEditError(null);
    try {
      const entidad = entidades.find((e) => e.docId === editForm.entidadId);
      const activoSel = activos.find((a) => a.id === editForm.activoId);
      const plazo = parseFloat(editForm.plazo);
      const fechaPrimerPago = aceptaPrimerPago(editForm.frecuenciaCuota) ? editForm.fechaPrimerPago || null : null;
      if (fechaPrimerPago && editForm.fechaInicio && fechaPrimerPago < editForm.fechaInicio) {
        setEditError("La fecha del primer pago no puede ser anterior a la fecha de inicio.");
        setEditSaving(false);
        return;
      }
      const cantidadCuotasRaw = String(editForm.cantidadCuotas ?? "").trim();
      const cantidadCuotasNum = cantidadCuotasRaw ? parseInt(cantidadCuotasRaw, 10) : null;
      if (cantidadCuotasRaw && (!Number.isFinite(cantidadCuotasNum) || cantidadCuotasNum <= 0)) {
        setEditError("La cantidad de cuotas debe ser un número entero mayor que 0.");
        setEditSaving(false);
        return;
      }

      const tasaRaw = String(editForm.tasaInteres ?? "").trim();
      const tasa = tasaRaw !== "" ? parseFloat(tasaRaw) : null;
      if (tasaRaw !== "" && (!Number.isFinite(tasa) || tasa < 0)) {
        setEditError("La tasa de interés no puede ser negativa.");
        setEditSaving(false);
        return;
      }
      const cambioTasa =
        tasa != null &&
        (editForm.tasaInteresOriginal == null || Math.abs(tasa - editForm.tasaInteresOriginal) >= 0.0001);
      if (cambioTasa && editForm.tasaPeriodo !== "mensual" && editForm.tasaPeriodo !== "anual") {
        setEditError("Indica si la tasa de interés es mensual o anual.");
        setEditSaving(false);
        return;
      }

      const cuotaRaw = String(editForm.cuota ?? "").trim();
      const cuota = cuotaRaw !== "" ? parseFloat(cuotaRaw) : null;
      if (
        (editForm.frecuenciaCuota === "Mensual" || editForm.frecuenciaCuota === "Quincenal") &&
        cuotaRaw !== "" &&
        (!Number.isFinite(cuota) || cuota <= 0)
      ) {
        setEditError("La cuota debe ser mayor que 0.");
        setEditSaving(false);
        return;
      }

      const montoAPagarRaw = String(editForm.montoAPagar ?? "").trim();
      const montoAPagarNum = montoAPagarRaw !== "" ? parseFloat(montoAPagarRaw) : null;
      if (editForm.frecuenciaCuota === "Fecha límite" && montoAPagarRaw !== "" && (!Number.isFinite(montoAPagarNum) || montoAPagarNum <= 0)) {
        setEditError("El monto a pagar debe ser mayor que 0.");
        setEditSaving(false);
        return;
      }

      const diasRes = parsearDiasPagoForm(editForm.frecuenciaCuota, editForm.diaPago1, editForm.diaPago2);
      if (!diasRes.ok) {
        setEditError(diasRes.error);
        setEditSaving(false);
        return;
      }

      // Manejo de saldoActual sin borrarlo al editar otros campos
      const saldoRaw = String(editForm.saldoActual ?? "").trim();
      let saldoActualFinal = editForm.saldoActualOriginal ?? null;
      let pagadoAlSyncFinal = editForm.pagadoAlSyncOriginal ?? null;
      let saldoOrigenFinal = editForm.saldoOrigenOriginal ?? null;
      let fechaSaldoFinal = editForm.fechaSaldo || editForm.fechaSaldoOriginal || null;

      if (editForm.esRevolvente) {
        saldoActualFinal = editForm.estado === "Pagado" ? 0 : (saldoRaw !== "" ? parseFloat(saldoRaw) : null);
        if (saldoRaw !== "" && (!Number.isFinite(saldoActualFinal) || saldoActualFinal < 0)) {
          setEditError("El saldo pendiente no puede ser negativo.");
          setEditSaving(false);
          return;
        }
        const cambioSaldoRev =
          saldoActualFinal != null &&
          (editForm.saldoActualOriginal == null || Math.abs(saldoActualFinal - editForm.saldoActualOriginal) >= 0.005);
        if (cambioSaldoRev) {
          saldoOrigenFinal = "usuario";
          fechaSaldoFinal = editForm.fechaSaldo || todayStr();
        } else if (saldoActualFinal == null) {
          saldoOrigenFinal = null;
          fechaSaldoFinal = null;
          pagadoAlSyncFinal = null;
        }
      } else if (saldoRaw === "") {
        if (editForm.saldoActualOriginal != null) {
          saldoActualFinal = null;
          pagadoAlSyncFinal = null;
          saldoOrigenFinal = null;
          fechaSaldoFinal = null;
        }
      } else {
        const saldoNum = parseFloat(saldoRaw);
        if (!Number.isFinite(saldoNum) || saldoNum < 0) {
          setEditError("El saldo pendiente debe ser un número mayor o igual a 0.");
          setEditSaving(false);
          return;
        }
        const cambioSaldo =
          editForm.saldoActualOriginal == null || Math.abs(saldoNum - editForm.saldoActualOriginal) >= 0.005;
        if (cambioSaldo) {
          saldoActualFinal = Math.round(saldoNum * 100) / 100;
          saldoOrigenFinal = "usuario";
          fechaSaldoFinal = editForm.fechaSaldo || todayStr();
          pagadoAlSyncFinal = Number((pagadoPorPrestamo[editingId] || 0).toFixed(2));
        } else {
          saldoActualFinal = editForm.saldoActualOriginal;
          pagadoAlSyncFinal = editForm.pagadoAlSyncOriginal;
          saldoOrigenFinal = editForm.saldoOrigenOriginal;
          fechaSaldoFinal = editForm.fechaSaldo || editForm.fechaSaldoOriginal || null;
        }
      }

      const dividir = !!editForm.dividirEnQuincenas && editForm.frecuenciaCuota === "Mensual";
      let cuotaQ1 = null;
      let cuotaQ2 = null;
      if (dividir) {
        const q1 = parseFloat(editForm.cuotaQ1);
        const q2 = parseFloat(editForm.cuotaQ2);
        cuotaQ1 = Number.isFinite(q1) ? q1 : Math.round((cuota || 0) / 2);
        cuotaQ2 = Number.isFinite(q2) ? q2 : (cuota || 0) - cuotaQ1;
        const suma = Math.round((cuotaQ1 + cuotaQ2) * 100) / 100;
        const esperado = Math.round((cuota || 0) * 100) / 100;
        if (Math.abs(suma - esperado) > 0.05) {
          setEditError(`La suma de ambas quincenas (RD$ ${cuotaQ1.toLocaleString("es")} + RD$ ${cuotaQ2.toLocaleString("es")} = RD$ ${suma.toLocaleString("es")}) debe ser exactamente igual a la cuota mensual de RD$ ${esperado.toLocaleString("es")}`);
          setEditSaving(false);
          return;
        }
      }

      const modoEdit = editForm.cuentaDestinoModo || (editForm.cuentaDestinoId ? "propia" : "tercero");
      const cuentaSelEdit = cuentas.find((c) => c.id === editForm.cuentaDestinoId);
      const guardaCuota = editForm.frecuenciaCuota === "Mensual" || editForm.frecuenciaCuota === "Quincenal";

      await updatePrestamo(editingId, {
        tipo: editForm.tipo,
        entidadId: editForm.entidadId,
        entidadName: entidad ? entidad.name : "",
        activoId: editForm.tipo === "Vehículo" ? editForm.activoId || null : null,
        activoNombre: editForm.tipo === "Vehículo" ? activoSel?.nombre || "" : "",
        esRevolvente: editForm.esRevolvente,
        saldoActual: saldoActualFinal,
        fechaSaldo: fechaSaldoFinal,
        saldoOrigen: saldoOrigenFinal,
        pagadoAlSync: pagadoAlSyncFinal,
        montoMinimoRetiro: editForm.esRevolvente ? parseFloat(editForm.montoMinimoRetiro) || null : null,
        montoAprobado: monto,
        plazo: Number.isFinite(plazo) ? plazo : null,
        plazoUnidad: editForm.plazoUnidad,
        cantidadCuotas: guardaCuota && cantidadCuotasNum != null ? cantidadCuotasNum : null,
        tasaInteres: tasa != null && Number.isFinite(tasa) ? tasa : null,
        tasaPeriodo:
          tasa != null && (editForm.tasaPeriodo === "mensual" || editForm.tasaPeriodo === "anual")
            ? editForm.tasaPeriodo
            : null,
        cuota: guardaCuota && cuota != null && Number.isFinite(cuota) ? cuota : null,
        dividirEnQuincenas: dividir,
        cuotaQ1: dividir ? cuotaQ1 : null,
        cuotaQ2: dividir ? cuotaQ2 : null,
        escenarioDivision: dividir ? (editForm.escenarioDivision || "anual") : "anual",
        semestresDivision: dividir ? (editForm.semestresDivision || [1, 2]) : [1, 2],
        trimestresDivision: dividir ? (editForm.trimestresDivision || [1]) : [1],
        mesesDivision: dividir ? (editForm.mesesDivision || [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]) : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
        modoAnioDivision: dividir ? (editForm.modoAnioDivision || "todos") : "todos",
        anioDivision: dividir ? (Number(editForm.anioDivision) || 2027) : 2027,
        fechaInicio: editForm.fechaInicio,
        fechaPrimerPago,
        estado: editForm.estado,
        notas: editForm.notas.trim(),
        notificarWhatsapp: editForm.notificarWhatsapp,
        frecuenciaCuota: editForm.frecuenciaCuota,
        diasPago: diasRes.diasPago,
        fechaLimite: editForm.frecuenciaCuota === "Fecha límite" ? (editForm.fechaLimite || null) : null,
        montoAPagar: editForm.frecuenciaCuota === "Fecha límite" && montoAPagarNum != null ? montoAPagarNum : null,
        metodoPago: editForm.metodoPago || "Transferencia",
        cuentaDestinoModo: modoEdit,
        cuentaDestinoId: editForm.cuentaDestinoId || null,
        cuentaDestinoNombre: cuentaSelEdit ? cuentaSelEdit.nombre : (editForm.cuentaDestinoNombre || editForm.cuentaDestinoBeneficiario || ""),
        cuentaDestinoBanco: cuentaSelEdit ? (editForm.cuentaDestinoBanco || cuentaSelEdit.entidadName || "") : (editForm.cuentaDestinoBanco || ""),
        cuentaDestinoNumero: cuentaSelEdit ? (editForm.cuentaDestinoNumero || cuentaSelEdit.numeroCuenta || "") : (editForm.cuentaDestinoNumero || ""),
        cuentaDestinoBeneficiario: cuentaSelEdit ? (editForm.cuentaDestinoBeneficiario || cuentaSelEdit.nombre || "") : (editForm.cuentaDestinoBeneficiario || ""),
        cuentaDestinoTipo: cuentaSelEdit ? (editForm.cuentaDestinoTipo || `Cuenta de ${cuentaSelEdit.tipo}`) : (editForm.cuentaDestinoTipo || ""),
        acreditarEnCuenta: modoEdit === "propia" && !!editForm.cuentaDestinoId && !!editForm.acreditarEnCuenta,
        cuotasPersonalizadas: normalizarCuotas(editForm.cuotasPersonalizadas),
        cuotasPersonalizadasOverrides: {},
      });
      if (editForm.estado === "Pagado") {
        setShowHistorico(true);
        try {
          localStorage.setItem("smart-finance-prestamos-historico-open", "1");
        } catch {}
      }
      cancelEdit();
    } catch (err) {
      if (err?.code === "PAGOS_INSUFICIENTES" || err?.code === "FALTAN_DATOS_DEUDA") {
        const pOrig = (prestamos || []).find((x) => x.id === editingId);
        if (pOrig) abrirModalMarcarPagado(pOrig, err.cobertura);
      }
      setEditError(err.message || String(err));
    } finally {
      setEditSaving(false);
    }
  };

  const totals = useMemo(() => {
    let aprobado = 0;
    let activos = 0;
    let total = 0;
    for (const p of prestamos) {
      if (esMicrocreditoPrestamo(p)) continue;
      total += 1;
      aprobado += Number(p.montoAprobado) || 0;
      if (p.estado === "Activo") activos += 1;
    }
    return { aprobado, activos, total };
  }, [prestamos]);

  const pagadoPorPrestamo = useMemo(() => {
    const map = {};
    for (const p of prestamos) {
      const total = (movimientos || [])
        .filter(
          (m) =>
            m.category === "Pago de préstamo" &&
            (m.prestamoId === p.id || (m.prestamoNumero && p.numero && m.prestamoNumero === p.numero))
        )
        .reduce((s, m) => s + (Number(m.amount) || 0), 0);
      map[p.id] = total;
    }
    return map;
  }, [prestamos, movimientos]);

  const totalesGenerales = useMemo(() => {
    let pagado = 0;
    let pendiente = 0;
    for (const p of prestamos) {
      if (esMicrocreditoPrestamo(p)) continue;
      const pg = pagadoPorPrestamo[p.id] || 0;
      pagado += pg;
      pendiente += calcularSaldoPendientePrestamo(p, pg);
    }
    return { pagado, pendiente };
  }, [prestamos, pagadoPorPrestamo]);

  const cuotasTotalesResumen = useMemo(() => {
    let pagadas = 0;
    let pendientes = 0;
    let totalPlan = 0;
    for (const p of prestamosActivos) {
      if (esMicrocreditoPrestamo(p)) continue;
      const info = obtenerInfoCuotasPrestamo(p, movimientos);
      if (info.totalCuotas != null && info.totalCuotas > 0) {
        pagadas += info.cuotasPagadas;
        pendientes += info.cuotasPendientes ?? 0;
        totalPlan += info.totalCuotas;
      }
    }
    return { pagadas, pendientes, totalPlan };
  }, [prestamosActivos, movimientos]);

  const abrirModalPago = (p) => {
    const pagado = pagadoPorPrestamo[p.id] || 0;
    const pendiente = calcularSaldoPendientePrestamo(p, pagado);
    const cuotaDefault =
      Number(p.cuota) > 0
        ? pendiente > 0
          ? Math.min(Number(p.cuota), pendiente)
          : Number(p.cuota)
        : pendiente;
    const evaluacion = evaluarCuentasParaPago(
      cuentas,
      movimientos,
      cuotaDefault,
      {
        entidadPreferidaId: p.entidadId,
        cuentaPreferidaId: p.cuentaDestinoId,
      },
      prestamos
    );
    setModalPago({
      prestamo: p,
      monto: cuotaDefault > 0 ? String(cuotaDefault) : "",
      fecha: todayStr(),
      metodoPago: p.metodoPago || (evaluacion.cuentaSugeridaId ? "Transferencia" : "Efectivo"),
      cuentaOrigenId: (cuentas || []).length > 0 ? null : "__SIN_CUENTA__",
      nota: "",
      error: null,
      guardando: false,
    });
  };

  const guardarModalPago = async () => {
    if (!modalPago || !modalPago.prestamo) return;
    const p = modalPago.prestamo;
    const monto = parseFloat(modalPago.monto);
    if (!Number.isFinite(monto) || monto <= 0) {
      setModalPago((prev) => ({ ...prev, error: "Ingresa un monto válido mayor a 0." }));
      return;
    }

    if ((cuentas || []).length > 0 && modalPago.cuentaOrigenId == null) {
      setModalPago((prev) => ({
        ...prev,
        error: "Selecciona la cuenta desde donde vienen los fondos o elige Efectivo.",
      }));
      return;
    }

    const cuentaOrigenIdReal =
      modalPago.cuentaOrigenId && modalPago.cuentaOrigenId !== "__SIN_CUENTA__"
        ? modalPago.cuentaOrigenId
        : null;

    let cuentaOrigen = null;
    if (cuentaOrigenIdReal) {
      const saldos = calcularSaldosCuentas(cuentas, movimientos, prestamos);
      cuentaOrigen = (cuentas || []).find((c) => c.id === cuentaOrigenIdReal) || null;
      const disponible = cuentaOrigen ? saldos[cuentaOrigen.id]?.saldoDisponible || 0 : 0;
      if (disponible + 0.001 < monto) {
        setModalPago((prev) => ({
          ...prev,
          error: `Fondos insuficientes en ${cuentaOrigen?.nombre || "esta cuenta"}: tienes ${formatMoney(disponible)} disponibles y el pago es de ${formatMoney(monto)}. Elige otra cuenta con fondos o selecciona "Efectivo / Otra fuente externa".`,
        }));
        return;
      }
    }

    setModalPago((prev) => ({ ...prev, guardando: true, error: null }));
    try {
      const esMicro = esMicrocreditoPrestamo(p);
      const movRef = await addMovimiento({
        type: "Gasto",
        category: "Pago de préstamo",
        amount: monto,
        description:
          modalPago.nota.trim() ||
          (esMicro ? `Pago ${tituloPrestamo(p, { incluirPrefijo: false })}` : `Pago préstamo ${p.numero}`),
        date: modalPago.fecha || todayStr(),
        metodoPago: modalPago.metodoPago || (esMicro ? "Efectivo" : "Transferencia"),
        entidadId: p.entidadId || null,
        entidadName: p.entidadName || p.acreedor || "",
        prestamoId: p.id,
        prestamoNumero: p.numero || "",
        cuentaOrigenId: cuentaOrigen ? cuentaOrigen.id : null,
        cuentaOrigenNombre: cuentaOrigen ? cuentaOrigen.nombre : "",
      });

      if (movRef?.prestamoListoParaSaldar && p.estado !== "Pagado") {
        setAvisoEstadoPrestamo({
          prestamo: p,
          tipo: "listo_saldar",
          mensaje: `Los pagos registrados de ${tituloPrestamo(p)} ya cubren lo que se debía. ¿Deseas marcarlo como Pagado?`,
        });
      }

      lanzarCoheteHaciaPuntos(undefined, undefined, { puntos: Math.round(monto * 0.05) });

      if (p.notificarWhatsapp) {
        const entidadPrestamo = entidades.find((e) => e.docId === p.entidadId);
        const telefono = entidadPrestamo?.phone?.replace(/\D/g, "");
        if (telefono) {
          const etiquetaRef = nombreCortoPrestamo(p);
          const mensaje = `Pago registrado: ${esMicro ? `microcrédito ${etiquetaRef}` : `préstamo ${p.numero}`} (${p.entidadName || p.acreedor || "sin entidad"}), monto ${formatMoney(monto)}, fecha ${modalPago.fecha || todayStr()}.`;
          setWhatsappAviso({
            entidadNombre: p.entidadName || p.acreedor || "Entidad",
            prestamoNumero: etiquetaRef,
            url: `https://wa.me/${telefono}?text=${encodeURIComponent(mensaje)}`,
          });
        }
      }

      setModalPago(null);
    } catch (err) {
      setModalPago((prev) => ({ ...prev, guardando: false, error: err.message || String(err) }));
    }
  };

  const abrirModalAbono = (p) => {
    const esEstandar = p && p.frecuenciaCuota !== "Personalizado" && p.frecuenciaCuota !== "Fecha límite" && Number(p.plazo) > 0;
    const evaluacionInicial = evaluarCuentasParaPago(
      cuentas,
      movimientos,
      0,
      {
        entidadPreferidaId: p.entidadId,
        cuentaPreferidaId: p.cuentaDestinoId,
      },
      prestamos
    );
    setModalAbono({
      prestamo: p,
      monto: "",
      comision: "",
      fecha: todayStr(),
      estrategia: esEstandar ? "reducir_plazo" : "solo_saldo",
      cuentaOrigenId: evaluacionInicial.cuentaSugeridaId || (cuentas.length > 0 ? null : "__SIN_CUENTA__"),
      nota: "",
      guardando: false,
      error: null,
    });
  };

  const guardarAbonoCapital = async (simulacion) => {
    if (!modalAbono || !modalAbono.prestamo) return;
    const p = modalAbono.prestamo;
    const monto = parseFloat(modalAbono.monto);
    const comision = Math.max(parseFloat(modalAbono.comision) || 0, 0);
    const totalDesembolso = monto + comision;

    if (!Number.isFinite(monto) || monto <= 0) {
      setModalAbono((prev) => ({ ...prev, error: "Ingresa un monto válido mayor a 0." }));
      return;
    }

    if ((cuentas || []).length > 0 && modalAbono.cuentaOrigenId == null) {
      setModalAbono((prev) => ({
        ...prev,
        error: "Selecciona la cuenta desde donde vienen los fondos o elige Efectivo.",
      }));
      return;
    }

    const cuentaOrigenIdReal =
      modalAbono.cuentaOrigenId && modalAbono.cuentaOrigenId !== "__SIN_CUENTA__"
        ? modalAbono.cuentaOrigenId
        : null;

    let cuentaOrigen = null;
    if (cuentaOrigenIdReal) {
      const saldos = calcularSaldosCuentas(cuentas, movimientos, prestamos);
      cuentaOrigen = (cuentas || []).find((c) => c.id === cuentaOrigenIdReal) || null;
      const disponible = cuentaOrigen ? saldos[cuentaOrigen.id]?.saldoDisponible || 0 : 0;
      if (disponible + 0.001 < totalDesembolso) {
        setModalAbono((prev) => ({
          ...prev,
          error: `Fondos insuficientes en ${cuentaOrigen?.nombre || "esta cuenta"}: tienes ${formatMoney(disponible)} disponibles y el desembolso total es de ${formatMoney(totalDesembolso)}.`,
        }));
        return;
      }
    }

    const estrategia = modalAbono.estrategia || "reducir_plazo";
    const etiquetaEst =
      estrategia === "reducir_cuota"
        ? "reduce cuota"
        : estrategia === "reducir_plazo"
          ? "reduce plazo"
          : "solo saldo";
    const fecha = modalAbono.fecha || todayStr();

    setModalAbono((prev) => ({ ...prev, guardando: true, error: null }));
    try {
      await addMovimiento({
        type: "Gasto",
        category: "Pago de préstamo",
        esAbonoCapital: true,
        abonoEstrategia: estrategia,
        comisionAbono: comision,
        amount: monto,
        description:
          (modalAbono.nota || "").trim() ||
          `Abono a capital préstamo ${p.numero || ""} (${etiquetaEst})`,
        date: fecha,
        metodoPago: cuentaOrigen ? "Transferencia" : "Efectivo",
        entidadId: p.entidadId || null,
        entidadName: p.entidadName || p.acreedor || "",
        prestamoId: p.id,
        prestamoNumero: p.numero || "",
        cuentaOrigenId: cuentaOrigen ? cuentaOrigen.id : null,
        cuentaOrigenNombre: cuentaOrigen ? cuentaOrigen.nombre : "",
      });

      if (comision > 0) {
        await addMovimiento({
          type: "Gasto",
          category: "Comisión bancaria",
          amount: comision,
          description: `Comisión abono a capital préstamo ${p.numero || ""}`,
          date: fecha,
          metodoPago: cuentaOrigen ? "Transferencia" : "Efectivo",
          entidadId: p.entidadId || null,
          entidadName: p.entidadName || p.acreedor || "",
          cuentaOrigenId: cuentaOrigen ? cuentaOrigen.id : null,
          cuentaOrigenNombre: cuentaOrigen ? cuentaOrigen.nombre : "",
        });
      }

      const patch = {};
      if (simulacion?.saldariaPrestamo) {
        // Regla 1: Nunca cambiar estado a "Pagado" automáticamente sin decisión del usuario
        setAvisoEstadoPrestamo({
          prestamo: p,
          tipo: "listo_saldar",
          mensaje: `Abono a capital registrado para ${tituloPrestamo(p)}. Si este pago liquida el préstamo, puedes marcarlo como Pagado aquí.`,
        });
      } else if (simulacion?.esRecalculable) {
        if (estrategia === "reducir_cuota" && simulacion.nuevaCuotaSugerida > 0) {
          if (p.cuotaOriginal == null && Number(p.cuota) > 0) {
            patch.cuotaOriginal = Number(p.cuota);
          }
          patch.cuota = simulacion.nuevaCuotaSugerida;
        } else if (estrategia === "reducir_plazo" && simulacion.nuevoPlazoTotal > 0) {
          const plazoOriginalMeses =
            p.plazoOriginal != null && Number(p.plazoOriginal) > 0
              ? Number(p.plazoOriginal)
              : p.plazoUnidad === "años"
                ? (Number(p.plazo) || 0) * 12
                : Number(p.plazo) || 0;
          if (p.plazoOriginal == null && plazoOriginalMeses > 0) {
            patch.plazoOriginal = plazoOriginalMeses;
          }
          patch.plazo = simulacion.nuevoPlazoTotal;
          patch.plazoUnidad = "meses";
        }
      }

      if (Object.keys(patch).length > 0) {
        await updatePrestamo(p.id, patch);
      }

      lanzarCoheteHaciaPuntos(undefined, undefined, { puntos: Math.round(monto * 0.08) });

      if (!simulacion?.saldariaPrestamo) {
        setAmortizacionAbierta((prev) => ({ ...prev, [p.id]: true }));
        setDetallesAbiertos((prev) => ({ ...prev, [p.id]: false }));
      }

      setModalAbono(null);
    } catch (err) {
      setModalAbono((prev) => ({ ...prev, guardando: false, error: err.message || String(err) }));
    }
  };

  const handleAdd = async () => {
    const monto = parseFloat(form.montoAprobado);
    const plazo = parseFloat(form.plazo);
    const tasa = parseFloat(form.tasaInteres);
    if (!form.entidadId) {
      setFormError("Selecciona la entidad prestamista");
      return;
    }
    if (!Number.isFinite(monto) || monto <= 0) {
      setFormError("Ingresa un monto aprobado válido");
      return;
    }

    const modo = form.cuentaDestinoModo || (form.cuentaDestinoId ? "propia" : "tercero");
    if (modo === "propia") {
      if (!form.cuentaDestinoId) {
        setFormError("Selecciona la cuenta destino donde recibirás o asociarás el préstamo");
        return;
      }
    } else {
      if (!String(form.cuentaDestinoBanco || "").trim() || !String(form.cuentaDestinoNumero || "").trim()) {
        setFormError("Indica el banco y número de cuenta destino para emitir el préstamo");
        return;
      }
    }

    setSaving(true);
    setFormError(null);
    try {
      const entidad = entidades.find((e) => e.docId === form.entidadId);
      const activoSel = activos.find((a) => a.id === form.activoId);
      const cuentaSel = cuentas.find((c) => c.id === form.cuentaDestinoId);
      const cuotaRaw = String(form.cuota ?? "").trim();
      const cuota = cuotaRaw !== "" ? parseFloat(cuotaRaw) : null;
      const guardaCuota = form.frecuenciaCuota === "Mensual" || form.frecuenciaCuota === "Quincenal";
      if (guardaCuota && cuotaRaw !== "" && (!Number.isFinite(cuota) || cuota <= 0)) {
        setFormError("La cuota debe ser mayor que 0.");
        setSaving(false);
        return;
      }

      const tasaRaw = String(form.tasaInteres ?? "").trim();
      const tasaNum = tasaRaw !== "" ? parseFloat(tasaRaw) : null;
      if (tasaRaw !== "" && (!Number.isFinite(tasaNum) || tasaNum < 0)) {
        setFormError("La tasa de interés no puede ser negativa.");
        setSaving(false);
        return;
      }
      if (tasaNum != null && form.tasaPeriodo !== "mensual" && form.tasaPeriodo !== "anual") {
        setFormError("Indica si la tasa de interés es mensual o anual.");
        setSaving(false);
        return;
      }

      const fechaPrimerPago = aceptaPrimerPago(form.frecuenciaCuota) ? form.fechaPrimerPago || null : null;
      if (fechaPrimerPago && form.fechaInicio && fechaPrimerPago < form.fechaInicio) {
        setFormError("La fecha del primer pago no puede ser anterior a la fecha de inicio.");
        setSaving(false);
        return;
      }
      const cantidadCuotasRaw = String(form.cantidadCuotas ?? "").trim();
      const cantidadCuotasNum = cantidadCuotasRaw ? parseInt(cantidadCuotasRaw, 10) : null;
      if (cantidadCuotasRaw && (!Number.isFinite(cantidadCuotasNum) || cantidadCuotasNum <= 0)) {
        setFormError("La cantidad de cuotas debe ser un número entero mayor que 0.");
        setSaving(false);
        return;
      }

      const saldoRaw = String(form.saldoActual ?? "").trim();
      const saldoNum = saldoRaw !== "" ? parseFloat(saldoRaw) : null;
      if (saldoRaw !== "" && (!Number.isFinite(saldoNum) || saldoNum < 0)) {
        setFormError("El saldo pendiente debe ser mayor o igual a 0.");
        setSaving(false);
        return;
      }

      const montoAPagarRaw = String(form.montoAPagar ?? "").trim();
      const montoAPagarNum = montoAPagarRaw !== "" ? parseFloat(montoAPagarRaw) : null;
      if (form.frecuenciaCuota === "Fecha límite" && montoAPagarRaw !== "" && (!Number.isFinite(montoAPagarNum) || montoAPagarNum <= 0)) {
        setFormError("El monto a pagar debe ser mayor que 0.");
        setSaving(false);
        return;
      }

      const diasRes = parsearDiasPagoForm(form.frecuenciaCuota, form.diaPago1, form.diaPago2);
      if (!diasRes.ok) {
        setFormError(diasRes.error);
        setSaving(false);
        return;
      }

      const dividir = !!form.dividirEnQuincenas && form.frecuenciaCuota === "Mensual";
      let cuotaQ1 = null;
      let cuotaQ2 = null;
      if (dividir) {
        const q1 = parseFloat(form.cuotaQ1);
        const q2 = parseFloat(form.cuotaQ2);
        cuotaQ1 = Number.isFinite(q1) ? q1 : Math.round((cuota || 0) / 2);
        cuotaQ2 = Number.isFinite(q2) ? q2 : (cuota || 0) - cuotaQ1;
        const suma = Math.round((cuotaQ1 + cuotaQ2) * 100) / 100;
        const esperado = Math.round((cuota || 0) * 100) / 100;
        if (Math.abs(suma - esperado) > 0.05) {
          setFormError(`La suma de ambas quincenas (RD$ ${cuotaQ1.toLocaleString("es")} + RD$ ${cuotaQ2.toLocaleString("es")} = RD$ ${suma.toLocaleString("es")}) debe ser exactamente igual a la cuota mensual de RD$ ${esperado.toLocaleString("es")}`);
          setSaving(false);
          return;
        }
      }

      await addPrestamo({
        numero: form.numero,
        tipo: form.tipo,
        entidadId: form.entidadId,
        entidadName: entidad ? entidad.name : "",
        activoId: form.tipo === "Vehículo" ? form.activoId || null : null,
        activoNombre: form.tipo === "Vehículo" ? activoSel?.nombre || "" : "",
        esRevolvente: form.esRevolvente,
        saldoActual: saldoNum,
        fechaSaldo: saldoNum != null ? (form.fechaSaldo || todayStr()) : null,
        saldoOrigen: saldoNum != null ? "usuario" : null,
        pagadoAlSync: !form.esRevolvente && saldoNum != null ? 0 : null,
        montoMinimoRetiro: form.esRevolvente ? parseFloat(form.montoMinimoRetiro) || null : null,
        montoAprobado: monto,
        plazo: Number.isFinite(plazo) ? plazo : null,
        plazoUnidad: form.plazoUnidad,
        cantidadCuotas: guardaCuota && cantidadCuotasNum != null ? cantidadCuotasNum : null,
        tasaInteres: tasaNum,
        tasaPeriodo: tasaNum != null ? form.tasaPeriodo : null,
        cuota: guardaCuota && cuota != null && Number.isFinite(cuota) ? cuota : null,
        dividirEnQuincenas: dividir,
        cuotaQ1: dividir ? cuotaQ1 : null,
        cuotaQ2: dividir ? cuotaQ2 : null,
        escenarioDivision: dividir ? (form.escenarioDivision || "anual") : "anual",
        semestresDivision: dividir ? (form.semestresDivision || [1, 2]) : [1, 2],
        trimestresDivision: dividir ? (form.trimestresDivision || [1]) : [1],
        mesesDivision: dividir ? (form.mesesDivision || [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]) : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
        modoAnioDivision: dividir ? (form.modoAnioDivision || "todos") : "todos",
        anioDivision: dividir ? (Number(form.anioDivision) || 2027) : 2027,
        fechaInicio: form.fechaInicio,
        fechaPrimerPago,
        estado: form.estado,
        notas: form.notas.trim(),
        notificarWhatsapp: form.notificarWhatsapp,
        frecuenciaCuota: form.frecuenciaCuota,
        diasPago: diasRes.diasPago,
        fechaLimite: form.frecuenciaCuota === "Fecha límite" ? (form.fechaLimite || null) : null,
        montoAPagar: form.frecuenciaCuota === "Fecha límite" && montoAPagarNum != null ? montoAPagarNum : null,
        metodoPago: form.metodoPago || "Transferencia",
        cuentaDestinoModo: modo,
        cuentaDestinoId: modo === "propia" ? form.cuentaDestinoId : (form.cuentaDestinoId || null),
        cuentaDestinoNombre: cuentaSel ? cuentaSel.nombre : (form.cuentaDestinoBeneficiario || ""),
        cuentaDestinoBanco: cuentaSel ? (cuentaSel.entidadName || form.cuentaDestinoBanco || "") : (form.cuentaDestinoBanco || ""),
        cuentaDestinoNumero: cuentaSel ? (cuentaSel.numeroCuenta || form.cuentaDestinoNumero || "") : (form.cuentaDestinoNumero || ""),
        cuentaDestinoBeneficiario: cuentaSel ? (cuentaSel.nombre || "") : (form.cuentaDestinoBeneficiario || ""),
        cuentaDestinoTipo: cuentaSel ? (`Cuenta de ${cuentaSel.tipo}`) : (form.cuentaDestinoTipo || ""),
        acreditarEnCuenta: modo === "propia" && !!form.cuentaDestinoId && !!form.acreditarEnCuenta,
        cuotasPersonalizadas: normalizarCuotas(form.cuotasPersonalizadas),
      });
      setShowForm(false);
    } catch (err) {
      setFormError(err.message || String(err));
    } finally {
      setSaving(false);
    }
  };

  const cambiarVistaModo = (modo) => {
    setVistaModo(modo);
    try {
      localStorage.setItem("smart-finance-prestamos-vista", modo);
    } catch {}
  };

  const renderEditMicroForm = (p) => (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 8 }}>
        <span className="despensa-tab-font" style={{ fontSize: 10.5, fontWeight: 700, padding: "2px 8px", borderRadius: 12, background: "rgba(245, 158, 11, 0.14)", color: "var(--amber)" }}>
          Microcrédito · Pago único
        </span>
        <span style={{ fontSize: 11, color: "var(--ink-soft)" }}>Sin número de préstamo</span>
      </div>
      <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1.3fr 1fr", gap: 8, marginBottom: 8 }}>
        <input
          placeholder="¿Qué fue? (ej. Desayuno, préstamo...)"
          value={editForm.concepto || ""}
          onChange={(e) => setEditForm({ ...editForm, concepto: e.target.value })}
          style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
        />
        <input
          placeholder="¿A quién? (ej. Mi madre, colmado)"
          value={editForm.acreedor || ""}
          onChange={(e) => setEditForm({ ...editForm, acreedor: e.target.value })}
          style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
        />
      </div>
      <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8, marginBottom: 8 }}>
        <div>
          <label style={{ display: "block", fontSize: 10.5, color: "var(--ink-soft)", marginBottom: 2 }}>Monto</label>
          <input
            className="despensa-mono"
            type="number"
            step="0.01"
            min="0"
            value={editForm.montoAprobado}
            onChange={(e) => setEditForm({ ...editForm, montoAprobado: e.target.value })}
            style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
          />
        </div>
        <div>
          <label style={{ display: "block", fontSize: 10.5, color: "var(--ink-soft)", marginBottom: 2 }}>Fecha consumo / préstamo</label>
          <input
            type="date"
            value={editForm.fechaConsumo || ""}
            onChange={(e) => setEditForm({ ...editForm, fechaConsumo: e.target.value })}
            style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
          />
        </div>
        <div>
          <label style={{ display: "block", fontSize: 10.5, color: "var(--ink-soft)", marginBottom: 2 }}>¿Cuándo pagarlo?</label>
          <input
            type="date"
            value={editForm.fechaLimite || ""}
            onChange={(e) => setEditForm({ ...editForm, fechaLimite: e.target.value })}
            style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
          />
        </div>
      </div>
      <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1.4fr", gap: 8, marginBottom: 10 }}>
        <select
          value={editForm.metodoPago || "Efectivo"}
          onChange={(e) => setEditForm({ ...editForm, metodoPago: e.target.value })}
          style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
        >
          {METODOS_PAGO_PRESTAMO.map((m) => (
            <option key={m} value={m}>{m}</option>
          ))}
        </select>
        <select
          value={editForm.estado}
          onChange={(e) => setEditForm({ ...editForm, estado: e.target.value })}
          disabled={p.estado === "Pagado"}
          style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: p.estado === "Pagado" ? "var(--line-soft)" : "var(--card)" }}
        >
          {ESTADOS.map((e) => (
            <option key={e} value={e}>{e}</option>
          ))}
        </select>
        <input
          placeholder="Notas (opcional)"
          value={editForm.notas || ""}
          onChange={(e) => setEditForm({ ...editForm, notas: e.target.value })}
          style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
        />
      </div>
      <div style={{ display: "flex", gap: 8 }}>
        <button
          onClick={saveEdit}
          disabled={editSaving}
          style={{ display: "flex", alignItems: "center", gap: 6, padding: "7px 14px", fontSize: 13, fontWeight: 500, background: "var(--sage)", color: "#fff", border: "none", borderRadius: 8, cursor: editSaving ? "not-allowed" : "pointer" }}
        >
          <Check size={14} /> {editSaving ? "Guardando…" : "Guardar cambios"}
        </button>
        <button
          onClick={cancelEdit}
          style={{ padding: "7px 14px", fontSize: 13, fontWeight: 500, background: "var(--card)", color: "var(--ink-soft)", border: "1px solid var(--line)", borderRadius: 8, cursor: "pointer" }}
        >
          Cancelar
        </button>
      </div>
      {editError && <div style={{ marginTop: 8, fontSize: 12, color: "var(--stamp)" }}>{editError}</div>}
    </div>
  );

  const renderEditForm = (p) => (
    <div>
      <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "0.8fr 1.5fr", gap: 8, marginBottom: 8 }}>
        <div className="despensa-mono" style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--paper)", color: "var(--ink-soft)" }}>
          {p.numero}
        </div>
        <select
          value={editForm.entidadId}
          onChange={(e) => setEditForm({ ...editForm, entidadId: e.target.value })}
          style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
        >
          <option value="">Entidad prestamista…</option>
          {entidades.map((e) => (
            <option key={e.docId} value={e.docId}>{e.name}</option>
          ))}
        </select>
      </div>

      <div style={{ marginBottom: 8 }}>
        <select
          value={editForm.tipo}
          onChange={(e) => setEditForm({ ...editForm, tipo: e.target.value })}
          style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
        >
          {TIPOS_PRESTAMO.map((t) => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>
      </div>

      {editForm.tipo === "Vehículo" && (
        <div style={{ marginBottom: 8 }}>
          {activos.filter((a) => a.tipo === "Vehículo").length === 0 ? (
            <div style={{ fontSize: 11.5, color: "var(--ink-soft)", padding: "4px 0" }}>
              No tienes vehículos registrados en Activos todavía (opcional).
            </div>
          ) : (
            <select
              value={editForm.activoId}
              onChange={(e) => setEditForm({ ...editForm, activoId: e.target.value })}
              style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
            >
              <option value="">Vincular a un vehículo de Activos (opcional)…</option>
              {activos.filter((a) => a.tipo === "Vehículo").map((a) => (
                <option key={a.id} value={a.id}>{a.nombre}</option>
              ))}
            </select>
          )}
        </div>
      )}

      <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, marginBottom: 8, cursor: "pointer" }}>
        <input
          type="checkbox"
          checked={editForm.esRevolvente}
          onChange={(e) => setEditForm({ ...editForm, esRevolvente: e.target.checked })}
        />
        Es un préstamo revolvente (al pagar, el monto queda disponible para volver a retirar)
      </label>
      <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: editForm.esRevolvente ? "1fr 1fr 1fr" : "1fr 1fr", gap: 8, marginBottom: 8 }}>
        <div>
          <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginBottom: 3 }}>
            {editForm.esRevolvente ? "Saldo actual utilizado" : "Saldo pendiente (opcional)"}
          </div>
          <input
            className="despensa-mono"
            type="number"
            step="0.01"
            min="0"
            placeholder={editForm.esRevolvente ? "Saldo actual utilizado" : "Sin registrar"}
            value={editForm.saldoActual}
            onChange={(e) => setEditForm({ ...editForm, saldoActual: e.target.value })}
            style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
          />
        </div>
        <div>
          <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginBottom: 3 }}>Fecha del saldo</div>
          <input
            type="date"
            value={editForm.fechaSaldo}
            onChange={(e) => setEditForm({ ...editForm, fechaSaldo: e.target.value })}
            style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
          />
        </div>
        {editForm.esRevolvente && (
          <div>
            <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginBottom: 3 }}>Mínimo para retirar</div>
            <input
              className="despensa-mono"
              type="number"
              step="0.01"
              min="0"
              placeholder="Mínimo disponible"
              value={editForm.montoMinimoRetiro}
              onChange={(e) => setEditForm({ ...editForm, montoMinimoRetiro: e.target.value })}
              style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
            />
          </div>
        )}
      </div>

      <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8, marginBottom: 8 }}>
        <input
          className="despensa-mono"
          type="number"
          step="0.01"
          min="0"
          placeholder="Monto aprobado"
          value={editForm.montoAprobado}
          onChange={(e) => setEditForm({ ...editForm, montoAprobado: e.target.value })}
          style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
        />
        <div style={{ display: "flex", gap: 4 }}>
          <input
            className="despensa-mono"
            type="number"
            step="1"
            min="0"
            placeholder="Plazo"
            value={editForm.plazo}
            onChange={(e) => setEditForm({ ...editForm, plazo: e.target.value })}
            style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
          />
          <select
            value={editForm.plazoUnidad}
            onChange={(e) => setEditForm({ ...editForm, plazoUnidad: e.target.value })}
            style={{ padding: "8px 4px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 12, background: "var(--card)" }}
          >
            {PLAZO_UNIDADES.map((u) => (
              <option key={u} value={u}>{u}</option>
            ))}
          </select>
        </div>
        <div style={{ display: "flex", gap: 4 }}>
          <div style={{ position: "relative", flex: 1 }}>
            <input
              className="despensa-mono"
              type="number"
              step="0.01"
              min="0"
              placeholder="Tasa interés"
              value={editForm.tasaInteres}
              onChange={(e) => setEditForm({ ...editForm, tasaInteres: e.target.value })}
              style={{ width: "100%", padding: "8px 22px 8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
            />
            <Percent size={12} style={{ position: "absolute", right: 8, top: 11, color: "var(--ink-soft)" }} />
          </div>
          <select
            value={editForm.tasaPeriodo}
            onChange={(e) => setEditForm({ ...editForm, tasaPeriodo: e.target.value })}
            style={{ padding: "8px 4px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 12, background: "var(--card)" }}
            title="Período de la tasa de interés"
          >
            <option value="">Período</option>
            <option value="mensual">Mensual</option>
            <option value="anual">Anual</option>
          </select>
        </div>
      </div>

      <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 8 }}>
        <input
          type="date"
          value={editForm.fechaInicio}
          onChange={(e) => setEditForm({ ...editForm, fechaInicio: e.target.value })}
          style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
        />
        <select
          value={editForm.estado}
          onChange={(e) => setEditForm({ ...editForm, estado: e.target.value })}
          style={{
            padding: "8px 10px",
            border: "1px solid var(--line)",
            borderRadius: 8,
            fontSize: 13,
            background: "var(--card)",
            color: "var(--ink)",
            cursor: "pointer",
          }}
        >
          {ESTADOS.map((e) => (
            <option key={e} value={e}>{e}</option>
          ))}
        </select>
      </div>
      {p.estado === "Pagado" && (
        <div style={{ fontSize: 11, color: "var(--sage)", marginTop: -4, marginBottom: 8, display: "flex", alignItems: "center", gap: 4 }}>
          <Check size={11} /> Préstamo marcado como saldado — puedes cambiar su estado manualmente si lo necesitas.
        </div>
      )}

      <div style={{ marginBottom: 8 }}>
        <select
          value={editForm.frecuenciaCuota}
          onChange={(e) => setEditForm({ ...editForm, frecuenciaCuota: e.target.value, dividirEnQuincenas: e.target.value === "Mensual" ? editForm.dividirEnQuincenas : false })}
          style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
        >
          <option value="Mensual">En cuotas — Mensual fija (1 pago al mes)</option>
          <option value="Quincenal">En cuotas — Quincenal fija (2 pagos al mes)</option>
          <option value="Personalizado">En cuotas — Fechas específicas (irregulares)</option>
          <option value="Fecha límite">Pago único — Sin cuota fija (fecha límite)</option>
        </select>
      </div>

      {aceptaPrimerPago(editForm.frecuenciaCuota) && (
        <CampoPrimerPago
          value={editForm.fechaPrimerPago}
          min={editForm.fechaInicio}
          onChange={(val) => setEditForm({ ...editForm, fechaPrimerPago: val })}
        />
      )}

      {editForm.frecuenciaCuota === "Mensual" ? (
        <div style={{ marginBottom: 8 }}>
          <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1.4fr 0.8fr 0.8fr", gap: 8, marginBottom: 8 }}>
            <input
              className="despensa-mono"
              type="number"
              step="0.01"
              min="0"
              placeholder="Cuota mensual"
              value={editForm.cuota}
              onChange={(e) => setEditForm({ ...editForm, cuota: e.target.value })}
              style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
            />
            <input
              className="despensa-mono"
              type="number"
              step="1"
              min="1"
              max="31"
              placeholder="Día pago (1-31)"
              value={editForm.diaPago1}
              onChange={(e) => setEditForm({ ...editForm, diaPago1: e.target.value })}
              style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
            />
            <input
              className="despensa-mono"
              type="number"
              step="1"
              min="1"
              placeholder="Cant. cuotas"
              value={editForm.cantidadCuotas}
              onChange={(e) => setEditForm({ ...editForm, cantidadCuotas: e.target.value })}
              style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
            />
          </div>
          <SeccionDividirCuota
            cuota={editForm.cuota}
            dividirEnQuincenas={editForm.dividirEnQuincenas}
            cuotaQ1={editForm.cuotaQ1}
            cuotaQ2={editForm.cuotaQ2}
            escenarioDivision={editForm.escenarioDivision}
            semestresDivision={editForm.semestresDivision}
            trimestresDivision={editForm.trimestresDivision}
            mesesDivision={editForm.mesesDivision}
            modoAnioDivision={editForm.modoAnioDivision}
            anioDivision={editForm.anioDivision}
            onChangeDividir={(val) => setEditForm((prev) => ({ ...prev, dividirEnQuincenas: val }))}
            onChangeQ1={(val) => setEditForm((prev) => ({ ...prev, cuotaQ1: val }))}
            onChangeQ2={(val) => setEditForm((prev) => ({ ...prev, cuotaQ2: val }))}
            onChangeEscenario={(val) => setEditForm((prev) => ({ ...prev, escenarioDivision: val }))}
            onChangeSemestres={(val) => setEditForm((prev) => ({ ...prev, semestresDivision: val }))}
            onChangeTrimestres={(val) => setEditForm((prev) => ({ ...prev, trimestresDivision: val }))}
            onChangeMeses={(val) => setEditForm((prev) => ({ ...prev, mesesDivision: val }))}
            onChangeModoAnio={(val) => setEditForm((prev) => ({ ...prev, modoAnioDivision: val }))}
            onChangeAnio={(val) => setEditForm((prev) => ({ ...prev, anioDivision: val }))}
          />
        </div>
      ) : editForm.frecuenciaCuota === "Quincenal" ? (
        <div style={{ marginBottom: 8 }}>
          <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1.4fr 0.7fr 0.7fr 0.8fr", gap: 8 }}>
            <input
              className="despensa-mono"
              type="number"
              step="0.01"
              min="0"
              placeholder="Cuota por quincena"
              value={editForm.cuota}
              onChange={(e) => setEditForm({ ...editForm, cuota: e.target.value })}
              style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
            />
            <input
              className="despensa-mono"
              type="number"
              step="1"
              min="1"
              max="31"
              placeholder="Día 1 (ej. 15)"
              value={editForm.diaPago1}
              onChange={(e) => setEditForm({ ...editForm, diaPago1: e.target.value })}
              style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
            />
            <input
              className="despensa-mono"
              type="number"
              step="1"
              min="1"
              max="31"
              placeholder="Día 2 (ej. 30)"
              value={editForm.diaPago2}
              onChange={(e) => setEditForm({ ...editForm, diaPago2: e.target.value })}
              style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
            />
            <input
              className="despensa-mono"
              type="number"
              step="1"
              min="1"
              placeholder="Cant. cuotas"
              value={editForm.cantidadCuotas}
              onChange={(e) => setEditForm({ ...editForm, cantidadCuotas: e.target.value })}
              style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
            />
          </div>
          <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginTop: 4 }}>
            Esta cuota corresponde a cada pago quincenal (cuenta 2 veces al mes en presupuesto y estrategias).
          </div>
        </div>
      ) : editForm.frecuenciaCuota === "Fecha límite" ? (
        <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 8 }}>
          <div>
            <div style={{ fontSize: 11, color: "var(--ink-soft)", marginBottom: 4 }}>
              Fecha límite de pago (pago único):
            </div>
            <input
              type="date"
              value={editForm.fechaLimite}
              onChange={(e) => setEditForm({ ...editForm, fechaLimite: e.target.value })}
              style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
            />
          </div>
          <div>
            <div style={{ fontSize: 11, color: "var(--ink-soft)", marginBottom: 4 }}>
              Monto a pagar (opcional):
            </div>
            <input
              className="despensa-mono"
              type="number"
              step="0.01"
              min="0"
              placeholder="Monto total a pagar"
              value={editForm.montoAPagar}
              onChange={(e) => setEditForm({ ...editForm, montoAPagar: e.target.value })}
              style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
            />
          </div>
        </div>
      ) : (
        <div style={{ marginBottom: 8 }}>
          <div style={{ fontSize: 11, color: "var(--ink-soft)", marginBottom: 6 }}>
            Agrega cada fecha límite (si aún no tienes monto por cuota, déjalo vacío y se repartirá del pendiente):
          </div>
          {editForm.cuotasPersonalizadas.map((c, idx) => (
            <div key={idx} style={{ display: "flex", gap: 6, marginBottom: 6, alignItems: "center" }}>
              <input
                type="date"
                value={c.fecha}
                onChange={(e) => {
                  const list = [...editForm.cuotasPersonalizadas];
                  list[idx] = { ...list[idx], fecha: e.target.value };
                  setEditForm({ ...editForm, cuotasPersonalizadas: list });
                }}
                style={{ flex: 1, minWidth: 0, padding: "7px 9px", border: "1px solid var(--line)", borderRadius: 7, fontSize: 12.5 }}
              />
              <input
                className="despensa-mono"
                type="number"
                step="0.01"
                min="0"
                placeholder="Monto"
                value={c.monto}
                onChange={(e) => {
                  const list = [...editForm.cuotasPersonalizadas];
                  list[idx] = { ...list[idx], monto: e.target.value };
                  setEditForm({ ...editForm, cuotasPersonalizadas: list });
                }}
                style={{ width: 90, flexShrink: 0, padding: "7px 9px", border: "1px solid var(--line)", borderRadius: 7, fontSize: 12.5 }}
              />
              <button
                onClick={() => setEditForm({ ...editForm, cuotasPersonalizadas: editForm.cuotasPersonalizadas.filter((_, i) => i !== idx) })}
                style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 24, height: 24, flexShrink: 0, background: "transparent", border: "none", color: "var(--stamp)", cursor: "pointer" }}
              >
                <X size={13} />
              </button>
            </div>
          ))}
          <button
            onClick={() => setEditForm({ ...editForm, cuotasPersonalizadas: [...editForm.cuotasPersonalizadas, { fecha: "", monto: "" }] })}
            style={{ fontSize: 12, color: "var(--sage)", background: "transparent", border: "none", cursor: "pointer", padding: 0 }}
          >
            + Agregar cuota
          </button>
        </div>
      )}

      <SeccionCuentaDestino formState={editForm} setFormState={setEditForm} cuentas={cuentas} entidades={entidades} movimientos={movimientos} prestamos={prestamos} esNuevo={false} />

      <input
        placeholder="Notas (opcional)"
        value={editForm.notas}
        onChange={(e) => setEditForm({ ...editForm, notas: e.target.value })}
        style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, marginBottom: 10 }}
      />

      <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, marginBottom: 8, cursor: "pointer" }}>
        <input
          type="checkbox"
          checked={editForm.notificarWhatsapp}
          onChange={(e) => setEditForm({ ...editForm, notificarWhatsapp: e.target.checked })}
        />
        Notificar pagos de este préstamo por WhatsApp
      </label>
      {editForm.notificarWhatsapp && (
        <div style={{ fontSize: 11.5, color: entidades.find((e) => e.docId === editForm.entidadId)?.phone ? "var(--ink-soft)" : "var(--stamp)", marginBottom: 10 }}>
          {entidades.find((e) => e.docId === editForm.entidadId)?.phone
            ? `Se enviará al teléfono de la entidad: ${entidades.find((e) => e.docId === editForm.entidadId).phone}`
            : "La entidad seleccionada no tiene teléfono registrado — agrégalo en Entidades para que la notificación funcione."}
        </div>
      )}

      {findBankItemsForPrestamo(p, bankBalances?.items || [], prestamos).length > 0 && (
        <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "var(--sage)", fontWeight: 600, marginBottom: 10 }}>
          <Landmark size={12} />
          Enlazado con Balances Banco Popular: al guardar o registrar pagos, el saldo se actualizará en ambos módulos.
        </div>
      )}

      <div style={{ display: "flex", gap: 8 }}>
        <button
          onClick={saveEdit}
          disabled={editSaving}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            padding: "7px 14px",
            fontSize: 13,
            fontWeight: 500,
            background: "var(--sage)",
            color: "#fff",
            border: "none",
            borderRadius: 8,
            cursor: editSaving ? "not-allowed" : "pointer",
          }}
        >
          <Check size={14} /> {editSaving ? "Guardando…" : "Guardar cambios"}
        </button>
        <button
          onClick={cancelEdit}
          style={{
            padding: "7px 14px",
            fontSize: 13,
            fontWeight: 500,
            background: "var(--card)",
            color: "var(--ink-soft)",
            border: "1px solid var(--line)",
            borderRadius: 8,
            cursor: "pointer",
          }}
        >
          Cancelar
        </button>
      </div>
      {editError && (
        <div style={{ marginTop: 10, fontSize: 12, color: "var(--stamp)" }}>{editError}</div>
      )}
    </div>
  );

  const renderDestinoStrip = (p) => {
    const esPT01 = p.numero === "PT01";
    const metodo = p.metodoPago || "Transferencia";
    const numCuenta = p.cuentaDestinoNumero || (esPT01 ? "0002804611" : "");
    const banco = p.cuentaDestinoBanco || (esPT01 ? "Banco Popular" : (p.entidadName || "Banco"));
    const beneficiario = p.cuentaDestinoBeneficiario || (esPT01 ? "Julian Ochoa" : "");

    return (
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6, marginBottom: 8 }}>
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 3,
            fontSize: 10.5,
            padding: "1px 6px",
            borderRadius: 5,
            background: "var(--paper)",
            border: "1px solid var(--line)",
            color: "var(--ink)",
            fontWeight: 500,
          }}
        >
          <ArrowLeftRight size={10} style={{ color: "var(--sage)" }} />
          {metodo}
        </span>

        {numCuenta && (
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
              fontSize: 11,
              padding: "1px 7px",
              borderRadius: 5,
              background: "rgba(59, 130, 246, 0.08)",
              border: "1px solid rgba(59, 130, 246, 0.2)",
              color: "var(--ink)",
            }}
          >
            <Landmark size={10} style={{ color: "#2563eb" }} />
            <span>
              <strong>{banco}:</strong> <span className="despensa-mono">{numCuenta}</span>
              {beneficiario ? ` (${beneficiario})` : ""}
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                copiarCuenta(numCuenta, p.id);
              }}
              title="Copiar número de cuenta destino"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 2,
                background: "transparent",
                border: "none",
                color: copiadoId === p.id ? "var(--sage)" : "#2563eb",
                fontSize: 10,
                fontWeight: 600,
                cursor: "pointer",
                padding: "0 2px",
              }}
            >
              {copiadoId === p.id ? <Check size={10} /> : <Copy size={10} />}
              {copiadoId === p.id ? "Copiado" : "Copiar"}
            </button>
          </span>
        )}

        {p.acreditarEnCuenta && p.cuentaDestinoNombre && (
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
              fontSize: 10.5,
              padding: "1px 7px",
              borderRadius: 5,
              background: "var(--sage-bg)",
              color: "var(--sage)",
              fontWeight: 600,
            }}
          >
            <Vault size={10} />
            Desembolso en {p.cuentaDestinoNombre}
          </span>
        )}

        {p.notificarWhatsapp && (
          <span
            title={
              entidades.find((e) => e.docId === p.entidadId)?.phone
                ? `Notifica pagos a ${entidades.find((e) => e.docId === p.entidadId).phone}`
                : "Notificación activa, pero la entidad no tiene teléfono registrado"
            }
            style={{ display: "inline-flex", alignItems: "center", color: entidades.find((e) => e.docId === p.entidadId)?.phone ? "var(--sage)" : "var(--stamp)" }}
          >
            <MessageCircle size={12} />
          </span>
        )}
      </div>
    );
  };

  const renderDetallesPanel = (p, includeDestinoAndDividir = false) => {
    const pagado = pagadoPorPrestamo[p.id] || 0;
    const proyeccion = calcularProyeccionPago(p, movimientos);
    const saldoEval = evaluarSaldoPrestamo(p, pagado);
    const esPagoUnico = p.frecuenciaCuota === "Fecha límite" || Boolean(p.esMicrocredito);
    const diasTexto = Array.isArray(p.diasPago) && p.diasPago.length > 0
      ? `Día${p.diasPago.length > 1 ? "s" : ""} ${p.diasPago.join(" y ")}`
      : "sin registrar";
    const tasaTexto = p.tasaInteres != null
      ? `${p.tasaInteres}% ${p.tasaPeriodo === "mensual" ? "mensual" : p.tasaPeriodo === "anual" ? "anual" : "(período sin registrar)"}`
      : "sin registrar";
    const cantidadCuotasValor = p.cantidadCuotas != null
      ? String(p.cantidadCuotas)
      : (p.frecuenciaCuota === "Personalizado" && Array.isArray(p.cuotasPersonalizadas) && p.cuotasPersonalizadas.length > 0
        ? String(p.cuotasPersonalizadas.length)
        : "sin registrar");

    return (
      <div>
        {includeDestinoAndDividir && (
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 10 }}>
            {renderDestinoStrip(p)}
            {p.frecuenciaCuota === "Mensual" && p.cuota > 0 && p.estado !== "Pagado" && (
              <button
                type="button"
                onClick={() => abrirModalDividir(p)}
                title={p.dividirEnQuincenas ? "Modificar división de cuota entre quincenas y escenarios" : "Dividir cuota entre Q1 y Q2 para ir más flojo"}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 4,
                  padding: "4px 9px",
                  borderRadius: 6,
                  border: `1px solid ${p.dividirEnQuincenas ? "rgba(16, 185, 129, 0.35)" : "var(--line)"}`,
                  background: p.dividirEnQuincenas ? "rgba(16, 185, 129, 0.12)" : "var(--card)",
                  color: p.dividirEnQuincenas ? "var(--sage)" : "var(--ink-soft)",
                  fontSize: 11,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                <Scissors size={11} />
                {p.dividirEnQuincenas ? "Dividida Q1/Q2 (Ajustar)" : "Dividir en 2 quincenas"}
              </button>
            )}
          </div>
        )}

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))", gap: 8, marginBottom: 8 }}>
          <Field label="Tipo" value={esPagoUnico ? "Pago único" : "En cuotas"} />
          <Field label="Frecuencia" value={p.frecuenciaCuota || "sin registrar"} />
          <Field label="Tasa interés" value={tasaTexto} />
          <Field
            label="Inicio"
            value={
              p.fechaInicio ? (
                <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
                  <Calendar size={11} /> {formatDateDisplay(p.fechaInicio)}
                </span>
              ) : "sin registrar"
            }
          />
          <Field
            label="Fecha del saldo"
            value={p.fechaSaldo ? formatDateDisplay(p.fechaSaldo) : "sin registrar"}
          />
          {esPagoUnico ? (
            <>
              <Field label="Fecha límite" value={p.fechaLimite ? formatDateDisplay(p.fechaLimite) : "sin registrar"} />
              <Field label="Monto a pagar" value={p.montoAPagar != null ? formatMoney(p.montoAPagar) : "sin registrar"} />
            </>
          ) : (
            <>
              <Field label="Primer pago" value={p.fechaPrimerPago ? formatDateDisplay(p.fechaPrimerPago) : "sin registrar"} />
              <Field label="Días de pago" value={diasTexto} />
              <Field label="Cantidad cuotas" value={cantidadCuotasValor} />
            </>
          )}
          <Field label="Plazo" value={p.plazo ? `${p.plazo} ${p.plazoUnidad || "meses"}` : "sin registrar"} />
          <Field label="Total pagado" value={<span style={{ color: "var(--sage)" }}>{formatMoney(pagado)}</span>} />
        </div>
        {saldoEval.estimado && saldoEval.explicacion && (
          <div style={{ fontSize: 10.5, color: "var(--amber)", marginBottom: 8, lineHeight: 1.35 }}>
            Saldo estimado: {saldoEval.explicacion}
          </div>
        )}

        {proyeccion && !proyeccion.yaSaldado && (() => {
          const fechaTexto = proyeccion.fechaProyectada.toLocaleDateString("es", { day: "numeric", month: "long", year: "numeric" });
          let comparacion = null;
          if (proyeccion.diasDiferencia != null) {
            if (proyeccion.diasDiferencia > 15) {
              comparacion = { texto: `${Math.round(proyeccion.diasDiferencia / 30)} meses más tarde de lo planeado`, color: "var(--stamp)" };
            } else if (proyeccion.diasDiferencia < -15) {
              comparacion = { texto: `${Math.round(Math.abs(proyeccion.diasDiferencia) / 30)} meses antes de lo planeado`, color: "var(--sage)" };
            } else {
              comparacion = { texto: "según lo planeado", color: "var(--ink-soft)" };
            }
          }
          return (
            <div style={{ fontSize: 11, color: "var(--ink-soft)", lineHeight: 1.4, marginBottom: 8 }}>
              📈 A tu ritmo actual, quedaría saldado el <strong style={{ color: "var(--ink)" }}>{fechaTexto}</strong>
              {comparacion && (
                <span style={{ color: comparacion.color }}> — {comparacion.texto}</span>
              )}
            </div>
          );
        })()}

        <HistorialCuotasPagadas prestamo={p} movimientos={movimientos} />

        {p.esRevolvente && (() => {
          const limite = Number(p.montoAprobado) || 0;
          const usado = Number(p.saldoActual) || 0;
          const disponible = Math.max(limite - usado, 0);
          const pctUsado = limite ? Math.min(100, Math.round((usado / limite) * 100)) : 0;
          const minimoRetiro = p.montoMinimoRetiro;
          const puedeRetirar = minimoRetiro != null ? disponible >= minimoRetiro : disponible > 0;
          const barColor = pctUsado >= 90 ? "var(--stamp)" : pctUsado >= 60 ? "var(--amber)" : "var(--sage)";
          const abierto = revolventeAbiertoId === p.id;
          return (
            <div style={{ marginTop: 8, paddingTop: 8, borderTop: "1px solid var(--line-soft)" }}>
              <button
                onClick={() => setRevolventeAbiertoId(abierto ? null : p.id)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 5,
                  fontSize: 10.5,
                  color: "var(--ink-soft)",
                  background: "transparent",
                  border: "none",
                  cursor: "pointer",
                  padding: 0,
                  textTransform: "uppercase",
                  letterSpacing: "0.03em",
                }}
              >
                <RotateCcw size={11} />
                Línea revolvente
                {abierto ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
              </button>

              {abierto && (
                <div style={{ marginTop: 6 }}>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 4 }}>
                    <Field label="Disponible para retirar" value={<span style={{ color: puedeRetirar ? "var(--sage)" : "var(--stamp)" }}>{formatMoney(disponible)}</span>} />
                    <Field label="Saldo utilizado" value={formatMoney(usado)} />
                  </div>
                  <div style={{ height: 4, borderRadius: 2, background: "var(--line-soft)", overflow: "hidden", marginBottom: 5 }}>
                    <div style={{ height: "100%", width: `${pctUsado}%`, background: barColor, borderRadius: 2 }} />
                  </div>
                  <div
                    className="despensa-tab-font"
                    style={{
                      fontSize: 10.5,
                      fontWeight: 600,
                      display: "inline-block",
                      padding: "1px 7px",
                      borderRadius: 10,
                      background: puedeRetirar ? "var(--sage-bg)" : "var(--stamp-bg)",
                      color: puedeRetirar ? "var(--sage)" : "var(--stamp)",
                    }}
                  >
                    {puedeRetirar
                      ? "Puedes volver a retirar"
                      : minimoRetiro != null
                      ? `Necesitas pagar más (mínimo ${formatMoney(minimoRetiro)} disponible)`
                      : "Sin disponible para retirar"}
                  </div>
                </div>
              )}
            </div>
          );
        })()}

        {p.notas && (
          <div style={{ fontSize: 11.5, color: "var(--ink-soft)", marginTop: 6, borderTop: "1px solid var(--line-soft)", paddingTop: 6 }}>
            {p.notas}
          </div>
        )}
      </div>
    );
  };

  const microcreditosActivos = useMemo(
    () => prestamosVisibles.filter((p) => esMicrocreditoPrestamo(p)),
    [prestamosVisibles]
  );
  const prestamosFormalesVisibles = useMemo(
    () => prestamosVisibles.filter((p) => !esMicrocreditoPrestamo(p)),
    [prestamosVisibles]
  );

  return (
    <div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: 8, marginBottom: 18 }}>
        <SummaryCard
          label="Préstamos"
          value={prestamos.filter((p) => !esMicrocreditoPrestamo(p)).length}
          mono={false}
          tooltip="Cantidad total de préstamos formales registrados (activos, en mora o pagados)."
        />
        <SummaryCard
          label="Activos"
          value={totals.activos}
          mono={false}
          tooltip="Préstamos con saldo pendiente o cuotas vigentes actualmente."
        />
        {microcreditosActivos.length > 0 && (
          <SummaryCard
            label="Microcréditos activos"
            value={`${microcreditosActivos.length} (${formatMoney(microcreditosActivos.reduce((s, m) => s + calcularSaldoPendientePrestamo(m, pagadoPorPrestamo[m.id] || 0), 0))})`}
            mono
            color="var(--amber)"
            tooltip="Adelantos o microcréditos de corto plazo (pago único) con saldo pendiente."
          />
        )}
        <SummaryCard
          label="Monto aprobado total"
          value={formatMoney(totals.aprobado)}
          mono
          tooltip="Capital original sumado de tus préstamos activos."
        />
        <SummaryCard
          label="Total pagado"
          value={formatMoney(totalesGenerales.pagado)}
          mono
          color="var(--sage)"
          tooltip="Suma acumulada de todos los abonos y cuotas registrados en tus préstamos."
        />
        <SummaryCard
          label="Falta por pagar"
          value={formatMoney(totalesGenerales.pendiente)}
          mono
          color={totalesGenerales.pendiente > 0 ? "var(--stamp)" : "var(--sage)"}
          tooltip="Saldo total pendiente por liquidar entre tus préstamos y microcréditos activos."
          tooltipFormula="Pendiente = Saldo inicial/aprobado − Pagos realizados"
        />
        {cuotasTotalesResumen.totalPlan > 0 && (
          <SummaryCard
            label="Cuotas pendientes"
            value={`${cuotasTotalesResumen.pendientes} de ${cuotasTotalesResumen.totalPlan}`}
            mono
            color={cuotasTotalesResumen.pendientes > 0 ? "var(--stamp)" : "var(--sage)"}
            tooltip="Cuotas restantes por cubrir respecto al plan total de cuotas configurado."
          />
        )}
      </div>

      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <button
            onClick={() => (showForm ? setShowForm(false) : openForm())}
            disabled={!showForm && entidades.length === 0}
            title={entidades.length === 0 ? "Primero registra una entidad en la sección Entidades" : undefined}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              padding: "8px 14px",
              fontSize: 13,
              fontWeight: 500,
              background: !showForm && entidades.length === 0 ? "var(--line)" : "var(--ink)",
              color: "var(--paper)",
              border: "none",
              borderRadius: 8,
              cursor: !showForm && entidades.length === 0 ? "not-allowed" : "pointer",
            }}
          >
            {showForm ? <X size={14} /> : <Plus size={14} />}
            {showForm ? "Cancelar" : "Agregar préstamo"}
          </button>

          <button
            type="button"
            onClick={() => (showMicroForm ? setShowMicroForm(false) : openMicroForm())}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              padding: "8px 14px",
              fontSize: 13,
              fontWeight: 600,
              background: showMicroForm ? "var(--amber)" : "rgba(245, 158, 11, 0.14)",
              color: showMicroForm ? "#fff" : "var(--amber)",
              border: "1px solid rgba(245, 158, 11, 0.4)",
              borderRadius: 8,
              cursor: "pointer",
            }}
          >
            {showMicroForm ? <X size={14} /> : <Zap size={14} />}
            {showMicroForm ? "Cancelar microcrédito" : "+ Microcrédito (pago único)"}
          </button>

          <button
            type="button"
            onClick={() =>
              auditoriaPanel.abierto
                ? setAuditoriaPanel((prev) => ({ ...prev, abierto: false }))
                : ejecutarAuditoriaPrestamos()
            }
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              padding: "8px 13px",
              fontSize: 12.5,
              fontWeight: 600,
              background: auditoriaPanel.abierto ? "var(--sage-bg)" : "var(--card)",
              color: auditoriaPanel.abierto ? "var(--sage)" : "var(--ink-soft)",
              border: `1px solid ${auditoriaPanel.abierto ? "var(--sage)" : "var(--line)"}`,
              borderRadius: 8,
              cursor: "pointer",
            }}
          >
            <ShieldCheck size={14} />
            {auditoriaPanel.abierto ? "Ocultar auditoría" : "Auditar préstamos"}
          </button>
        </div>
        <CrudViewToggle mode={vistaModo} onChange={cambiarVistaModo} />
      </div>

      {avisoEstadoPrestamo && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            flexWrap: "wrap",
            padding: "10px 14px",
            marginBottom: 12,
            borderRadius: 10,
            background: avisoEstadoPrestamo.tipo === "error" ? "var(--stamp-bg)" : "var(--sage-bg)",
            border: `1px solid ${avisoEstadoPrestamo.tipo === "error" ? "var(--stamp)" : "var(--sage)"}`,
            color: "var(--ink)",
            fontSize: 12.5,
          }}
        >
          <span>{avisoEstadoPrestamo.mensaje}</span>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            {avisoEstadoPrestamo.tipo === "listo_saldar" && avisoEstadoPrestamo.prestamo && (
              <button
                type="button"
                onClick={() => {
                  const target = avisoEstadoPrestamo.prestamo;
                  setAvisoEstadoPrestamo(null);
                  solicitarCambioEstadoPrestamo(target, "Pagado");
                }}
                style={{
                  padding: "5px 10px",
                  borderRadius: 7,
                  border: "none",
                  background: "var(--sage)",
                  color: "#fff",
                  fontSize: 11.5,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                Marcar como Pagado
              </button>
            )}
            <button
              type="button"
              onClick={() => setAvisoEstadoPrestamo(null)}
              style={{
                padding: "5px 9px",
                borderRadius: 7,
                border: "1px solid var(--line)",
                background: "var(--card)",
                color: "var(--ink-soft)",
                fontSize: 11.5,
                cursor: "pointer",
              }}
            >
              Cerrar
            </button>
          </div>
        </div>
      )}

      {auditoriaPanel.abierto && (
        <div
          style={{
            background: "var(--card)",
            border: "1px solid var(--line)",
            borderRadius: 12,
            padding: 14,
            marginBottom: 16,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
              <ShieldCheck size={15} style={{ color: "var(--sage)" }} />
              <span style={{ fontSize: 13.5, fontWeight: 700, color: "var(--ink)" }}>
                Auditoría de préstamos y cuotas (solo lectura)
              </span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <button
                type="button"
                onClick={ejecutarAuditoriaPrestamos}
                disabled={auditoriaPanel.cargando}
                style={{
                  padding: "4px 10px",
                  fontSize: 11.5,
                  fontWeight: 600,
                  borderRadius: 6,
                  border: "1px solid var(--line)",
                  background: "var(--paper)",
                  color: "var(--ink)",
                  cursor: "pointer",
                }}
              >
                {auditoriaPanel.cargando ? "Analizando…" : "Actualizar"}
              </button>
              <button
                type="button"
                onClick={() => setAuditoriaPanel((prev) => ({ ...prev, abierto: false }))}
                style={{ background: "transparent", border: "none", color: "var(--ink-soft)", cursor: "pointer", padding: 3 }}
              >
                <X size={15} />
              </button>
            </div>
          </div>

          {auditoriaPanel.error && (
            <div style={{ fontSize: 12, color: "var(--stamp)" }}>{auditoriaPanel.error}</div>
          )}

          {auditoriaPanel.cargando && !auditoriaPanel.datos && (
            <div style={{ fontSize: 12, color: "var(--ink-soft)" }}>Revisando préstamos, movimientos y checklists…</div>
          )}

          {auditoriaPanel.datos && (() => {
            const d = auditoriaPanel.datos;
            const totalHallazgos =
              d.resumen.prestamosPagadosSinCobertura +
              d.resumen.cuotasMarcadasSinMovimiento +
              d.resumen.pagosSinEnlazar +
              d.resumen.pagosEnlazadosAMasDeUnaCuota;

            return (
              <div style={{ display: "flex", flexDirection: "column", gap: 10, fontSize: 12 }}>
                <div style={{ color: "var(--ink-soft)" }}>
                  Solo lectura: no modifica ningún dato.{" "}
                  <strong style={{ color: totalHallazgos === 0 ? "var(--sage)" : "var(--amber)" }}>
                    {totalHallazgos === 0 ? "Sin inconsistencias detectadas." : `${totalHallazgos} punto(s) para revisar.`}
                  </strong>
                </div>

                {/* 1. Préstamos Pagado sin cobertura */}
                <div style={{ background: "var(--paper)", border: "1px solid var(--line)", borderRadius: 8, padding: "9px 11px" }}>
                  <div style={{ fontWeight: 700, marginBottom: 4 }}>
                    1. Préstamos en &quot;Pagado&quot; sin pagos suficientes ({d.prestamosPagadosSinCobertura.length})
                  </div>
                  {d.prestamosPagadosSinCobertura.length === 0 ? (
                    <div style={{ color: "var(--sage)", fontSize: 11.5 }}>Ninguno.</div>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                      {d.prestamosPagadosSinCobertura.map((x) => (
                        <div key={x.id} style={{ fontSize: 11.5, color: "var(--ink)" }}>
                          <strong>{x.numero || x.nombre}</strong> ({x.entidad || "Sin entidad"}) — Pagado: {formatMoney(x.totalPagado)}
                          {x.totalAdeudado != null ? ` / Adeudado: ${formatMoney(x.totalAdeudado)} (faltan ${formatMoney(x.faltante)})` : " (faltan datos de deuda)"}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 2. Cuotas marcadas sin movimiento */}
                <div style={{ background: "var(--paper)", border: "1px solid var(--line)", borderRadius: 8, padding: "9px 11px" }}>
                  <div style={{ fontWeight: 700, marginBottom: 4 }}>
                    2. Cuotas marcadas como pagadas sin movimiento que las respalde ({d.cuotasMarcadasSinMovimiento.length})
                  </div>
                  {d.cuotasMarcadasSinMovimiento.length === 0 ? (
                    <div style={{ color: "var(--sage)", fontSize: 11.5 }}>Ninguna.</div>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: 4, maxHeight: 150, overflowY: "auto" }}>
                      {d.cuotasMarcadasSinMovimiento.map((x, idx) => (
                        <div key={`${x.periodoKey}-${x.itemKey}-${idx}`} style={{ fontSize: 11.5 }}>
                          <span className="despensa-mono">{x.periodoKey}</span> · <strong>{x.prestamoNumero || x.nombre}</strong> ({x.itemKey}) — {x.motivo}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 3. Pagos sin enlazar */}
                <div style={{ background: "var(--paper)", border: "1px solid var(--line)", borderRadius: 8, padding: "9px 11px" }}>
                  <div style={{ fontWeight: 700, marginBottom: 4 }}>
                    3. Pagos de préstamo sin enlazar a ninguna cuota ({d.pagosSinEnlazar.length})
                  </div>
                  {d.pagosSinEnlazar.length === 0 ? (
                    <div style={{ color: "var(--sage)", fontSize: 11.5 }}>Ninguno.</div>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: 4, maxHeight: 150, overflowY: "auto" }}>
                      {d.pagosSinEnlazar.map((x, idx) => (
                        <div key={`${x.movimientoId || idx}`} style={{ fontSize: 11.5 }}>
                          <span className="despensa-mono">{x.fecha || "Sin fecha"}</span> · <strong>{x.prestamoNumero || x.entidad || "Préstamo"}</strong> · {formatMoney(x.monto)} {x.descripcion ? `— ${x.descripcion}` : ""}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 4. Pagos enlazados a más de una cuota */}
                <div style={{ background: "var(--paper)", border: "1px solid var(--line)", borderRadius: 8, padding: "9px 11px" }}>
                  <div style={{ fontWeight: 700, marginBottom: 4 }}>
                    4. Pagos enlazados a más de una cuota ({d.pagosEnlazadosAMasDeUnaCuota.length})
                  </div>
                  {d.pagosEnlazadosAMasDeUnaCuota.length === 0 ? (
                    <div style={{ color: "var(--sage)", fontSize: 11.5 }}>Ninguno.</div>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                      {d.pagosEnlazadosAMasDeUnaCuota.map((x) => (
                        <div key={x.movimientoId} style={{ fontSize: 11.5 }}>
                          <span className="despensa-mono">{x.fecha || "Sin fecha"}</span> · <strong>{x.prestamoNumero || x.movimientoId}</strong> ({x.monto != null ? formatMoney(x.monto) : ""}) → {x.cuotasEnlazadas.map((c) => `${c.periodoKey}/${c.itemKey}`).join(", ")}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {d.prestamosCerradosSinPago.length > 0 && (
                  <div style={{ background: "var(--paper)", border: "1px solid var(--line)", borderRadius: 8, padding: "9px 11px" }}>
                    <div style={{ fontWeight: 700, marginBottom: 4 }}>
                      Préstamos cerrados sin pago registrado ({d.prestamosCerradosSinPago.length})
                    </div>
                    {d.prestamosCerradosSinPago.map((x) => (
                      <div key={x.id} style={{ fontSize: 11.5 }}>
                        <strong>{x.numero || x.nombre}</strong> — Motivo: {x.motivoCierreSinPago || "Sin motivo"}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}
        </div>
      )}

      {entidades.length === 0 && !showForm && !showMicroForm && (
        <div style={{ fontSize: 12, color: "var(--ink-soft)", marginBottom: 12 }}>
          Para préstamos bancarios registra una entidad en Entidades; los microcréditos puedes registrarlos directo aquí sin entidad previa.
        </div>
      )}

      {showMicroForm && (
        <div style={{ background: "var(--card)", border: "1.5px solid rgba(245, 158, 11, 0.45)", borderRadius: 12, padding: 14, marginBottom: 16 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 6, marginBottom: 10 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
              <Zap size={15} style={{ color: "var(--amber)" }} />
              <span style={{ fontSize: 14, fontWeight: 700, color: "var(--ink)" }}>
                Registrar microcrédito o deuda rápida
              </span>
            </div>
            <span className="despensa-tab-font" style={{ fontSize: 10.5, fontWeight: 600, padding: "2px 8px", borderRadius: 10, background: "rgba(245, 158, 11, 0.14)", color: "var(--amber)" }}>
              Pago único · No genera código PT
            </span>
          </div>

          <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr 0.8fr", gap: 8, marginBottom: 10 }}>
            <div>
              <label style={{ display: "block", fontSize: 11, color: "var(--ink-soft)", marginBottom: 3 }}>
                ¿Qué fue? / Concepto *
              </label>
              <input
                placeholder="Ej. Desayuno fiado, dinero prestado..."
                value={microForm.concepto}
                onChange={(e) => setMicroForm({ ...microForm, concepto: e.target.value })}
                style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
              />
            </div>
            <div>
              <label style={{ display: "block", fontSize: 11, color: "var(--ink-soft)", marginBottom: 3 }}>
                ¿A quién le debes? (opcional)
              </label>
              <input
                list="micro-acreedores-sugeridos"
                placeholder="Ej. Mi madre, Cafetería, Juan"
                value={microForm.acreedor}
                onChange={(e) => setMicroForm({ ...microForm, acreedor: e.target.value })}
                style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
              />
              <datalist id="micro-acreedores-sugeridos">
                {entidades.map((e) => (
                  <option key={e.docId} value={e.name} />
                ))}
              </datalist>
            </div>
            <div>
              <label style={{ display: "block", fontSize: 11, color: "var(--ink-soft)", marginBottom: 3 }}>
                Monto (RD$) *
              </label>
              <input
                className="despensa-mono"
                type="number"
                step="0.01"
                min="0"
                placeholder="500"
                value={microForm.monto}
                onChange={(e) => setMicroForm({ ...microForm, monto: e.target.value })}
                style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, fontWeight: 700 }}
              />
            </div>
          </div>

          <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 10 }}>
            <div style={{ background: "var(--paper)", border: "1px solid var(--line)", borderRadius: 8, padding: "8px 10px" }}>
              <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: "var(--ink-soft)", marginBottom: 4 }}>
                Fecha en que lo consumiste / te lo prestaron
              </label>
              <input
                type="date"
                value={microForm.fechaConsumo}
                onChange={(e) => setMicroForm({ ...microForm, fechaConsumo: e.target.value })}
                style={{ width: "100%", padding: "7px 9px", border: "1px solid var(--line)", borderRadius: 7, fontSize: 13, background: "var(--card)", marginBottom: 6 }}
              />
              <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                {[
                  { label: "Hoy", val: fechaOffsetStr(0) },
                  { label: "Ayer", val: fechaOffsetStr(-1) },
                  { label: "Viernes pasado", val: ultimoViernesStr() },
                ].map((op) => (
                  <button
                    key={op.label}
                    type="button"
                    onClick={() => setMicroForm((prev) => ({ ...prev, fechaConsumo: op.val }))}
                    style={{
                      fontSize: 10.5,
                      padding: "2px 8px",
                      borderRadius: 6,
                      border: `1px solid ${microForm.fechaConsumo === op.val ? "var(--amber)" : "var(--line)"}`,
                      background: microForm.fechaConsumo === op.val ? "rgba(245, 158, 11, 0.14)" : "var(--card)",
                      color: microForm.fechaConsumo === op.val ? "var(--amber)" : "var(--ink-soft)",
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    {op.label}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ background: "var(--paper)", border: "1px solid var(--line)", borderRadius: 8, padding: "8px 10px" }}>
              <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: "var(--ink-soft)", marginBottom: 4 }}>
                ¿Cuándo lo vas a pagar? (opcional)
              </label>
              <input
                type="date"
                value={microForm.fechaLimite}
                onChange={(e) => setMicroForm({ ...microForm, fechaLimite: e.target.value })}
                style={{ width: "100%", padding: "7px 9px", border: "1px solid var(--line)", borderRadius: 7, fontSize: 13, background: "var(--card)", marginBottom: 6 }}
              />
              <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                {[
                  { label: "Hoy", val: fechaOffsetStr(0) },
                  { label: "Mañana", val: fechaOffsetStr(1) },
                  { label: "En 7 días", val: fechaOffsetStr(7) },
                  { label: "Sin fecha", val: "" },
                ].map((op) => (
                  <button
                    key={op.label}
                    type="button"
                    onClick={() => setMicroForm((prev) => ({ ...prev, fechaLimite: op.val }))}
                    style={{
                      fontSize: 10.5,
                      padding: "2px 8px",
                      borderRadius: 6,
                      border: `1px solid ${microForm.fechaLimite === op.val ? "var(--sage)" : "var(--line)"}`,
                      background: microForm.fechaLimite === op.val ? "var(--sage-bg)" : "var(--card)",
                      color: microForm.fechaLimite === op.val ? "var(--sage)" : "var(--ink-soft)",
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    {op.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "0.9fr 1.6fr", gap: 8, marginBottom: 10 }}>
            <select
              value={microForm.metodoPago}
              onChange={(e) => setMicroForm({ ...microForm, metodoPago: e.target.value })}
              style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
            >
              {METODOS_PAGO_PRESTAMO.map((m) => (
                <option key={m} value={m}>Pago esperado: {m}</option>
              ))}
            </select>
            <input
              placeholder="Nota adicional (opcional)"
              value={microForm.notas}
              onChange={(e) => setMicroForm({ ...microForm, notas: e.target.value })}
              style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
            />
          </div>

          {(cuentas || []).length > 0 && (
            <div style={{ marginBottom: 10 }}>
              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: "var(--ink-soft)", cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={!!microForm.acreditarEnCuenta}
                  onChange={(e) => setMicroForm((prev) => ({ ...prev, acreditarEnCuenta: e.target.checked }))}
                />
                Me depositaron este dinero en una de mis cuentas bancarias
              </label>
              {microForm.acreditarEnCuenta && (
                <select
                  value={microForm.cuentaDestinoId}
                  onChange={(e) => setMicroForm((prev) => ({ ...prev, cuentaDestinoId: e.target.value }))}
                  style={{ width: "100%", marginTop: 6, padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 12.5, background: "var(--card)" }}
                >
                  <option value="">Selecciona la cuenta donde entró el dinero…</option>
                  {cuentas.map((c) => (
                    <option key={c.id} value={c.id}>{c.nombre} · {c.entidadName || "Cuenta"}</option>
                  ))}
                </select>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={handleAddMicro}
            disabled={microSaving}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "8px 16px",
              fontSize: 13,
              fontWeight: 600,
              background: "var(--amber)",
              color: "#fff",
              border: "none",
              borderRadius: 8,
              cursor: microSaving ? "not-allowed" : "pointer",
            }}
          >
            <Check size={14} /> {microSaving ? "Guardando…" : "Guardar microcrédito"}
          </button>
          {microError && (
            <div style={{ marginTop: 8, fontSize: 12, color: "var(--stamp)" }}>{microError}</div>
          )}
        </div>
      )}

      {showForm && (
        <div style={{ background: "var(--card)", border: "1px solid var(--line)", borderRadius: 10, padding: 14, marginBottom: 16 }}>
          <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "0.8fr 1.5fr", gap: 8, marginBottom: 8 }}>
            <input
              value={form.numero}
              readOnly
              className="despensa-mono"
              style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--paper)", color: "var(--ink-soft)" }}
            />
            <select
              value={form.entidadId}
              onChange={(e) => setForm({ ...form, entidadId: e.target.value })}
              style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
            >
              <option value="">Entidad prestamista…</option>
              {entidades.map((e) => (
                <option key={e.docId} value={e.docId}>{e.name}</option>
              ))}
            </select>
          </div>

          <div style={{ marginBottom: 8 }}>
            <select
              value={form.tipo}
              onChange={(e) => setForm({ ...form, tipo: e.target.value })}
              style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
            >
              {TIPOS_PRESTAMO.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>

          {form.tipo === "Vehículo" && (
            <div style={{ marginBottom: 8 }}>
              {activos.filter((a) => a.tipo === "Vehículo").length === 0 ? (
                <div style={{ fontSize: 11.5, color: "var(--ink-soft)", padding: "4px 0" }}>
                  No tienes vehículos registrados en Activos todavía (opcional).
                </div>
              ) : (
                <select
                  value={form.activoId}
                  onChange={(e) => setForm({ ...form, activoId: e.target.value })}
                  style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
                >
                  <option value="">Vincular a un vehículo de Activos (opcional)…</option>
                  {activos.filter((a) => a.tipo === "Vehículo").map((a) => (
                    <option key={a.id} value={a.id}>{a.nombre}</option>
                  ))}
                </select>
              )}
            </div>
          )}

          <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, marginBottom: 8, cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={form.esRevolvente}
              onChange={(e) => setForm({ ...form, esRevolvente: e.target.checked })}
            />
            Es un préstamo revolvente (al pagar, el monto queda disponible para volver a retirar)
          </label>
          <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: form.esRevolvente ? "1fr 1fr 1fr" : "1fr 1fr", gap: 8, marginBottom: 8 }}>
            <div>
              <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginBottom: 3 }}>
                {form.esRevolvente ? "Saldo actual utilizado" : "Saldo pendiente (opcional)"}
              </div>
              <input
                className="despensa-mono"
                type="number"
                step="0.01"
                min="0"
                placeholder={form.esRevolvente ? "Saldo actual utilizado" : "Sin registrar"}
                value={form.saldoActual}
                onChange={(e) => setForm({ ...form, saldoActual: e.target.value })}
                style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
              />
            </div>
            <div>
              <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginBottom: 3 }}>Fecha del saldo</div>
              <input
                type="date"
                value={form.fechaSaldo}
                onChange={(e) => setForm({ ...form, fechaSaldo: e.target.value })}
                style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
              />
            </div>
            {form.esRevolvente && (
              <div>
                <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginBottom: 3 }}>Mínimo para retirar</div>
                <input
                  className="despensa-mono"
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="Mínimo disponible"
                  value={form.montoMinimoRetiro}
                  onChange={(e) => setForm({ ...form, montoMinimoRetiro: e.target.value })}
                  style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
                />
              </div>
            )}
          </div>

          <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8, marginBottom: 8 }}>
            <input
              className="despensa-mono"
              type="number"
              step="0.01"
              min="0"
              placeholder="Monto aprobado"
              value={form.montoAprobado}
              onChange={(e) => setForm({ ...form, montoAprobado: e.target.value })}
              style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
            />
            <div style={{ display: "flex", gap: 4 }}>
              <input
                className="despensa-mono"
                type="number"
                step="1"
                min="0"
                placeholder="Plazo"
                value={form.plazo}
                onChange={(e) => setForm({ ...form, plazo: e.target.value })}
                style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
              />
              <select
                value={form.plazoUnidad}
                onChange={(e) => setForm({ ...form, plazoUnidad: e.target.value })}
                style={{ padding: "8px 4px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 12, background: "var(--card)" }}
              >
                {PLAZO_UNIDADES.map((u) => (
                  <option key={u} value={u}>{u}</option>
                ))}
              </select>
            </div>
            <div style={{ display: "flex", gap: 4 }}>
              <div style={{ position: "relative", flex: 1 }}>
                <input
                  className="despensa-mono"
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="Tasa interés"
                  value={form.tasaInteres}
                  onChange={(e) => setForm({ ...form, tasaInteres: e.target.value })}
                  style={{ width: "100%", padding: "8px 22px 8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
                />
                <Percent size={12} style={{ position: "absolute", right: 8, top: 11, color: "var(--ink-soft)" }} />
              </div>
              <select
                value={form.tasaPeriodo}
                onChange={(e) => setForm({ ...form, tasaPeriodo: e.target.value })}
                style={{ padding: "8px 4px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 12, background: "var(--card)" }}
                title="Período de la tasa de interés"
              >
                <option value="">Período</option>
                <option value="mensual">Mensual</option>
                <option value="anual">Anual</option>
              </select>
            </div>
          </div>

          <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 8 }}>
            <div style={{ position: "relative" }}>
              <input
                type="date"
                value={form.fechaInicio}
                onChange={(e) => setForm({ ...form, fechaInicio: e.target.value })}
                style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
              />
            </div>
            <select
              value={form.estado}
              onChange={(e) => setForm({ ...form, estado: e.target.value })}
              style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
            >
              {ESTADOS.map((e) => (
                <option key={e} value={e}>{e}</option>
              ))}
            </select>
          </div>

          <div style={{ marginBottom: 8 }}>
            <select
              value={form.frecuenciaCuota}
              onChange={(e) => setForm({ ...form, frecuenciaCuota: e.target.value, dividirEnQuincenas: e.target.value === "Mensual" ? form.dividirEnQuincenas : false })}
              style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
            >
              <option value="Mensual">En cuotas — Mensual fija (1 pago al mes)</option>
              <option value="Quincenal">En cuotas — Quincenal fija (2 pagos al mes)</option>
              <option value="Personalizado">En cuotas — Fechas específicas (irregulares)</option>
              <option value="Fecha límite">Pago único — Sin cuota fija (fecha límite)</option>
            </select>
          </div>

          {aceptaPrimerPago(form.frecuenciaCuota) && (
            <CampoPrimerPago
              value={form.fechaPrimerPago}
              min={form.fechaInicio}
              onChange={(val) => setForm({ ...form, fechaPrimerPago: val })}
            />
          )}

          {form.frecuenciaCuota === "Mensual" ? (
            <div style={{ marginBottom: 8 }}>
              <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1.4fr 0.8fr 0.8fr", gap: 8, marginBottom: 8 }}>
                <input
                  className="despensa-mono"
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="Cuota mensual"
                  value={form.cuota}
                  onChange={(e) => setForm({ ...form, cuota: e.target.value })}
                  style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
                />
                <input
                  className="despensa-mono"
                  type="number"
                  step="1"
                  min="1"
                  max="31"
                  placeholder="Día pago (1-31)"
                  value={form.diaPago1}
                  onChange={(e) => setForm({ ...form, diaPago1: e.target.value })}
                  style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
                />
                <input
                  className="despensa-mono"
                  type="number"
                  step="1"
                  min="1"
                  placeholder="Cant. cuotas"
                  value={form.cantidadCuotas}
                  onChange={(e) => setForm({ ...form, cantidadCuotas: e.target.value })}
                  style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
                />
              </div>
              <SeccionDividirCuota
                cuota={form.cuota}
                dividirEnQuincenas={form.dividirEnQuincenas}
                cuotaQ1={form.cuotaQ1}
                cuotaQ2={form.cuotaQ2}
                escenarioDivision={form.escenarioDivision}
                semestresDivision={form.semestresDivision}
                trimestresDivision={form.trimestresDivision}
                mesesDivision={form.mesesDivision}
                modoAnioDivision={form.modoAnioDivision}
                anioDivision={form.anioDivision}
                onChangeDividir={(val) => setForm((prev) => ({ ...prev, dividirEnQuincenas: val }))}
                onChangeQ1={(val) => setForm((prev) => ({ ...prev, cuotaQ1: val }))}
                onChangeQ2={(val) => setForm((prev) => ({ ...prev, cuotaQ2: val }))}
                onChangeEscenario={(val) => setForm((prev) => ({ ...prev, escenarioDivision: val }))}
                onChangeSemestres={(val) => setForm((prev) => ({ ...prev, semestresDivision: val }))}
                onChangeTrimestres={(val) => setForm((prev) => ({ ...prev, trimestresDivision: val }))}
                onChangeMeses={(val) => setForm((prev) => ({ ...prev, mesesDivision: val }))}
                onChangeModoAnio={(val) => setForm((prev) => ({ ...prev, modoAnioDivision: val }))}
                onChangeAnio={(val) => setForm((prev) => ({ ...prev, anioDivision: val }))}
              />
            </div>
          ) : form.frecuenciaCuota === "Quincenal" ? (
            <div style={{ marginBottom: 8 }}>
              <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1.4fr 0.7fr 0.7fr 0.8fr", gap: 8 }}>
                <input
                  className="despensa-mono"
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="Cuota por quincena"
                  value={form.cuota}
                  onChange={(e) => setForm({ ...form, cuota: e.target.value })}
                  style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
                />
                <input
                  className="despensa-mono"
                  type="number"
                  step="1"
                  min="1"
                  max="31"
                  placeholder="Día 1 (ej. 15)"
                  value={form.diaPago1}
                  onChange={(e) => setForm({ ...form, diaPago1: e.target.value })}
                  style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
                />
                <input
                  className="despensa-mono"
                  type="number"
                  step="1"
                  min="1"
                  max="31"
                  placeholder="Día 2 (ej. 30)"
                  value={form.diaPago2}
                  onChange={(e) => setForm({ ...form, diaPago2: e.target.value })}
                  style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
                />
                <input
                  className="despensa-mono"
                  type="number"
                  step="1"
                  min="1"
                  placeholder="Cant. cuotas"
                  value={form.cantidadCuotas}
                  onChange={(e) => setForm({ ...form, cantidadCuotas: e.target.value })}
                  style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
                />
              </div>
              <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginTop: 4 }}>
                Esta cuota corresponde a cada pago quincenal (cuenta 2 veces al mes en presupuesto y estrategias).
              </div>
            </div>
          ) : form.frecuenciaCuota === "Fecha límite" ? (
            <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 8 }}>
              <div>
                <div style={{ fontSize: 11, color: "var(--ink-soft)", marginBottom: 4 }}>
                  Fecha límite de pago (pago único):
                </div>
                <input
                  type="date"
                  value={form.fechaLimite}
                  onChange={(e) => setForm({ ...form, fechaLimite: e.target.value })}
                  style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
                />
              </div>
              <div>
                <div style={{ fontSize: 11, color: "var(--ink-soft)", marginBottom: 4 }}>
                  Monto a pagar (opcional):
                </div>
                <input
                  className="despensa-mono"
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="Monto total a pagar"
                  value={form.montoAPagar}
                  onChange={(e) => setForm({ ...form, montoAPagar: e.target.value })}
                  style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
                />
              </div>
            </div>
          ) : (
            <div style={{ marginBottom: 8 }}>
              <div style={{ fontSize: 11, color: "var(--ink-soft)", marginBottom: 6 }}>
                Agrega cada fecha límite (si aún no tienes monto por cuota, déjalo vacío y se repartirá del pendiente):
              </div>
              {form.cuotasPersonalizadas.map((c, idx) => (
                <div key={idx} style={{ display: "flex", gap: 6, marginBottom: 6, alignItems: "center" }}>
                  <input
                    type="date"
                    value={c.fecha}
                    onChange={(e) => {
                      const list = [...form.cuotasPersonalizadas];
                      list[idx] = { ...list[idx], fecha: e.target.value };
                      setForm({ ...form, cuotasPersonalizadas: list });
                    }}
                    style={{ flex: 1, minWidth: 0, padding: "7px 9px", border: "1px solid var(--line)", borderRadius: 7, fontSize: 12.5 }}
                  />
                  <input
                    className="despensa-mono"
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="Monto"
                    value={c.monto}
                    onChange={(e) => {
                      const list = [...form.cuotasPersonalizadas];
                      list[idx] = { ...list[idx], monto: e.target.value };
                      setForm({ ...form, cuotasPersonalizadas: list });
                    }}
                    style={{ width: 90, flexShrink: 0, padding: "7px 9px", border: "1px solid var(--line)", borderRadius: 7, fontSize: 12.5 }}
                  />
                  <button
                    onClick={() => setForm({ ...form, cuotasPersonalizadas: form.cuotasPersonalizadas.filter((_, i) => i !== idx) })}
                    style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 24, height: 24, flexShrink: 0, background: "transparent", border: "none", color: "var(--stamp)", cursor: "pointer" }}
                  >
                    <X size={13} />
                  </button>
                </div>
              ))}
              <button
                onClick={() => setForm({ ...form, cuotasPersonalizadas: [...form.cuotasPersonalizadas, { fecha: "", monto: "" }] })}
                style={{ fontSize: 12, color: "var(--sage)", background: "transparent", border: "none", cursor: "pointer", padding: 0 }}
              >
                + Agregar cuota
              </button>
            </div>
          )}

          <SeccionCuentaDestino formState={form} setFormState={setForm} cuentas={cuentas} entidades={entidades} movimientos={movimientos} prestamos={prestamos} esNuevo />

          <input
            placeholder="Notas (opcional)"
            value={form.notas}
            onChange={(e) => setForm({ ...form, notas: e.target.value })}
            style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, marginBottom: 10 }}
          />

          <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, marginBottom: 8, cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={form.notificarWhatsapp}
              onChange={(e) => setForm({ ...form, notificarWhatsapp: e.target.checked })}
            />
            Notificar pagos de este préstamo por WhatsApp
          </label>
          {form.notificarWhatsapp && (
            <div style={{ fontSize: 11.5, color: entidades.find((e) => e.docId === form.entidadId)?.phone ? "var(--ink-soft)" : "var(--stamp)", marginBottom: 10 }}>
              {entidades.find((e) => e.docId === form.entidadId)?.phone
                ? `Se enviará al teléfono de la entidad: ${entidades.find((e) => e.docId === form.entidadId).phone}`
                : "La entidad seleccionada no tiene teléfono registrado — agrégalo en Entidades para que la notificación funcione."}
            </div>
          )}

          <button
            onClick={handleAdd}
            disabled={saving}
            style={{
              padding: "7px 16px",
              fontSize: 13,
              fontWeight: 500,
              background: "var(--sage)",
              color: "#fff",
              border: "none",
              borderRadius: 8,
              cursor: saving ? "not-allowed" : "pointer",
            }}
          >
            {saving ? "Guardando…" : "Guardar préstamo"}
          </button>
          {formError && (
            <div style={{ marginTop: 10, fontSize: 12, color: "var(--stamp)" }}>{formError}</div>
          )}
        </div>
      )}

      {soloCuotasEndeudamiento && (
        <div
          style={{
            background: "var(--card)",
            border: "1.5px solid var(--stamp)",
            borderRadius: 12,
            padding: "12px 14px",
            marginBottom: 14,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginBottom: prestamosVisibles.length > 0 ? 10 : 0 }}>
            <div style={{ minWidth: 0, flex: "1 1 200px" }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: "var(--ink)" }}>
                Deudas que conforman tus cuotas mensuales ({prestamosVisibles.length})
              </div>
              <div style={{ fontSize: 11.5, color: "var(--ink-soft)", marginTop: 2 }}>
                Suma mensual en Nivel de endeudamiento:{" "}
                <strong className="despensa-mono" style={{ color: "var(--stamp)" }}>
                  {formatMoney(totalCuotasEndeudamiento)}
                </strong>
              </div>
            </div>
            {onClearFiltroEndeudamiento && (
              <button
                type="button"
                onClick={onClearFiltroEndeudamiento}
                style={{
                  padding: "7px 12px",
                  minHeight: 36,
                  fontSize: 12,
                  fontWeight: 600,
                  background: "var(--paper)",
                  color: "var(--ink)",
                  border: "1px solid var(--line)",
                  borderRadius: 8,
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                  touchAction: "manipulation",
                }}
              >
                Ver todos los préstamos
              </button>
            )}
          </div>
          {prestamosVisibles.length > 0 && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {prestamosVisibles.map((p) => {
                const comp = evaluarCompromisoMensualPrestamo(p, pagadoDePrestamo(p, movimientos));
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => enfocarPrestamoEnLista(p.id)}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      flexWrap: "wrap",
                      gap: 6,
                      padding: "6px 10px",
                      minHeight: 34,
                      maxWidth: "100%",
                      borderRadius: 8,
                      border: "1px solid var(--line)",
                      background: "var(--paper)",
                      color: "var(--ink)",
                      fontSize: 11.5,
                      cursor: "pointer",
                      touchAction: "manipulation",
                      textAlign: "left",
                    }}
                  >
                    <strong className="despensa-mono" style={{ color: "var(--stamp)" }}>{p.numero || "Pago único"}</strong>
                    <span style={{ overflowWrap: "anywhere" }}>{esMicrocreditoPrestamo(p) ? tituloPrestamo(p, { incluirPrefijo: false }) : (p.entidadName || p.tipo || "Préstamo")}</span>
                    {comp.etiqueta && comp.tipoCompromiso !== "mensual" && (
                      <span style={{ fontSize: 10.5, color: "var(--ink-soft)" }}>({comp.etiqueta})</span>
                    )}
                    <span className="despensa-mono" style={{ fontWeight: 700 }}>{formatMoney(comp.montoMensual)}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {microcreditosActivos.length > 0 && (
        <div style={{ marginBottom: 16 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 700, color: "var(--ink)" }}>
              <Zap size={14} style={{ color: "var(--amber)" }} />
              <span>Microcréditos y deudas de pago único ({microcreditosActivos.length})</span>
            </div>
            <span style={{ fontSize: 11, color: "var(--ink-soft)" }}>Sin código de préstamo</span>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(270px, 1fr))", gap: 10 }}>
            {microcreditosActivos.map((p) => {
              const pagado = pagadoPorPrestamo[p.id] || 0;
              const pendiente = calcularSaldoPendientePrestamo(p, pagado);
              const fechaCons = p.fechaConsumo || p.fechaInicio;
              const badgeVenc = describirFechaLimiteMicro(p.fechaLimite);
              const acreedorText = p.acreedor || p.entidadName || "";
              const conceptoText = p.concepto || acreedorText || "Microcrédito";

              return (
                <div
                  key={p.id}
                  data-record-id={p.id}
                  style={{
                    background: "var(--card)",
                    border: "1px solid var(--line)",
                    borderLeft: "3.5px solid var(--amber)",
                    borderRadius: 10,
                    padding: "11px 13px",
                  }}
                >
                  {editingId === p.id ? (
                    renderEditMicroForm(p)
                  ) : (
                    <>
                      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8, marginBottom: 6 }}>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginBottom: 3 }}>
                            <span className="despensa-tab-font" style={{ fontSize: 10, fontWeight: 700, padding: "1px 7px", borderRadius: 10, background: "rgba(245, 158, 11, 0.14)", color: "var(--amber)" }}>
                              Pago único
                            </span>
                            {badgeVenc && (
                              <span style={{ fontSize: 10, fontWeight: 700, padding: "1px 7px", borderRadius: 10, background: badgeVenc.bg, color: badgeVenc.color }}>
                                {badgeVenc.texto}
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: 14, fontWeight: 700, color: "var(--ink)", overflowWrap: "anywhere" }}>
                            {conceptoText}
                          </div>
                          {acreedorText && acreedorText.toLowerCase() !== conceptoText.toLowerCase() && (
                            <div style={{ fontSize: 11.5, color: "var(--ink-soft)", display: "flex", alignItems: "center", gap: 4, marginTop: 1 }}>
                              <User size={11} /> {acreedorText}
                            </div>
                          )}
                        </div>
                        <div style={{ textAlign: "right", flexShrink: 0 }}>
                          <div className="despensa-mono" style={{ fontSize: 15, fontWeight: 700, color: pendiente > 0 ? "var(--stamp)" : "var(--sage)" }}>
                            {formatMoney(pendiente)}
                          </div>
                          {pagado > 0 && (
                            <div style={{ fontSize: 10, color: "var(--sage)" }}>
                              Pagado: {formatMoney(pagado)}
                            </div>
                          )}
                        </div>
                      </div>

                      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, fontSize: 11, color: "var(--ink-soft)", marginBottom: 8 }}>
                        {fechaCons && (
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
                            <Calendar size={11} /> Tomado: {formatDateDisplay(fechaCons)}
                          </span>
                        )}
                        {p.fechaLimite ? (
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 3, fontWeight: 600, color: "var(--ink)" }}>
                            <Clock size={11} /> Pagar: {formatDateDisplay(p.fechaLimite)}
                          </span>
                        ) : (
                          <span>Sin fecha límite</span>
                        )}
                        <span>· {p.metodoPago || "Efectivo"}</span>
                      </div>

                      {p.notas && (
                        <div style={{ fontSize: 11, color: "var(--ink-soft)", marginBottom: 8, fontStyle: "italic" }}>
                          {p.notas}
                        </div>
                      )}

                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, paddingTop: 6, borderTop: "1px solid var(--line-soft)" }}>
                        <EstadoBadge
                          estado={p.estado}
                          onChange={(estado) => solicitarCambioEstadoPrestamo(p, estado)}
                        />
                        <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
                          {p.estado !== "Pagado" && (
                            <button
                              type="button"
                              onClick={() => abrirModalPago(p)}
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 4,
                                padding: "4px 10px",
                                fontSize: 11.5,
                                fontWeight: 600,
                                borderRadius: 6,
                                border: "none",
                                background: "var(--sage)",
                                color: "#fff",
                                cursor: "pointer",
                              }}
                            >
                              <Wallet size={11} /> Pagar
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => startEdit(p)}
                            title="Editar microcrédito"
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              width: 26,
                              height: 26,
                              background: "transparent",
                              color: "var(--ink-soft)",
                              border: "1px solid var(--line)",
                              borderRadius: 6,
                              cursor: "pointer",
                            }}
                          >
                            <Pencil size={12} />
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              if (await confirm("¿Eliminar este microcrédito?")) deletePrestamo(p.id);
                            }}
                            title="Eliminar microcrédito"
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              width: 26,
                              height: 26,
                              background: "transparent",
                              color: "var(--stamp)",
                              border: "none",
                              borderRadius: 6,
                              cursor: "pointer",
                            }}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {prestamosVisibles.length === 0 ? (
        <div style={{ textAlign: "center", padding: "2.5rem 1rem", color: "var(--ink-soft)", fontSize: 13 }}>
          {soloCuotasEndeudamiento
            ? "No tienes préstamos activos con compromiso mensual en Nivel de endeudamiento."
            : prestamos.length === 0
            ? "Todavía no registraste ningún préstamo ni microcrédito."
            : "No tienes préstamos activos — revisa el histórico abajo."}
        </div>
      ) : prestamosFormalesVisibles.length === 0 ? null : !isMobile && vistaModo === "tabla" ? (
        <CrudTable
          rows={prestamosFormalesVisibles}
          columns={[
            {
              key: "numero",
              label: "No.",
              mono: true,
              render: (p) => (
                <span style={{ fontWeight: 700, color: "var(--stamp)" }}>{p.numero}</span>
              ),
            },
            {
              key: "entidad",
              label: "Entidad / Tipo",
              render: (p) => (
                <div style={{ whiteSpace: "nowrap" }}>
                  <div style={{ fontWeight: 600, color: "var(--ink)", whiteSpace: "nowrap" }}>
                    {p.entidadName || "Entidad no especificada"}
                  </div>
                  <div style={{ fontSize: 11, color: "var(--ink-soft)", display: "flex", alignItems: "center", gap: 6, flexWrap: "nowrap", marginTop: 2, whiteSpace: "nowrap" }}>
                    <span>{p.tipo || "Préstamo"}</span>
                    {p.activoNombre && (
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 3, whiteSpace: "nowrap" }}>
                        · <Car size={10} /> {p.activoNombre}
                      </span>
                    )}
                    {p.notificarWhatsapp && <MessageCircle size={11} style={{ color: "var(--sage)", flexShrink: 0 }} />}
                    {findBankItemsForPrestamo(p, bankBalances?.items || [], prestamos).length > 0 && (
                      <span
                        className="despensa-tab-font"
                        title="Sincronizado bidireccionalmente con Balances Banco Popular"
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 3,
                          fontSize: 10,
                          fontWeight: 600,
                          padding: "1px 6px",
                          borderRadius: 12,
                          background: "var(--sage-bg)",
                          color: "var(--sage)",
                          border: "1px solid rgba(16, 185, 129, 0.25)",
                          whiteSpace: "nowrap",
                          flexShrink: 0,
                        }}
                      >
                        <Landmark size={9} /> Enlazado · Popular
                      </span>
                    )}
                  </div>
                </div>
              ),
            },
            {
              key: "aprobado",
              label: "Aprobado",
              align: "right",
              mono: true,
              render: (p) => formatMoney(p.montoAprobado),
            },
            {
              key: "cuota",
              label: "Cuota",
              align: "right",
              mono: true,
              render: (p) => {
                const comp = evaluarCompromisoMensualPrestamo(p, pagadoPorPrestamo[p.id] || 0);
                const mostrarMonto = p.cuota != null ? p.cuota : (comp.incluido ? comp.montoMensual : null);
                const esQuincenal = p.frecuenciaCuota === "Quincenal";
                return (
                  <div>
                    <div style={{ fontWeight: 600 }}>
                      {mostrarMonto != null ? formatMoney(mostrarMonto) : <span style={{ color: "var(--ink-soft)", fontWeight: 400 }}>sin registrar</span>}
                    </div>
                    {esQuincenal && p.cuota != null && (
                      <div style={{ fontSize: 10, color: "var(--ink-soft)", fontFamily: "inherit", fontWeight: 500 }}>
                        Quincenal · {formatMoney(p.cuota * 2)}/mes
                      </div>
                    )}
                    {!esQuincenal && p.frecuenciaCuota === "Mensual" && p.dividirEnQuincenas && p.cuota != null && (
                      <div style={{ fontSize: 10, color: "var(--sage)", fontWeight: 600 }}>
                        Q1/Q2
                      </div>
                    )}
                    {p.cuota == null && comp.incluido && comp.etiqueta && (
                      <div style={{ fontSize: 10, color: "var(--ink-soft)", fontFamily: "inherit", fontWeight: 500 }}>
                        {comp.etiqueta}
                      </div>
                    )}
                  </div>
                );
              },
            },
            {
              key: "pagado",
              label: "Pagado",
              align: "right",
              mono: true,
              render: (p) => (
                <span style={{ color: "var(--sage)", fontWeight: 600 }}>
                  {formatMoney(pagadoPorPrestamo[p.id] || 0)}
                </span>
              ),
            },
            {
              key: "pendiente",
              label: "Pendiente",
              align: "right",
              mono: true,
              render: (p) => {
                const pagado = pagadoPorPrestamo[p.id] || 0;
                const saldoEval = evaluarSaldoPrestamo(p, pagado);
                const pendiente = saldoEval.saldo != null ? saldoEval.saldo : 0;
                const planAsigs = asignacionesPorPrestamo[p.id] || [];
                return (
                  <div>
                    {saldoEval.saldo != null ? (
                      <>
                        <span style={{ fontWeight: 700, color: pendiente > 0 ? "var(--stamp)" : "var(--sage)" }}>
                          {formatMoney(pendiente)}
                          <AumentoPctInline actual={pendiente} anterior={p.saldoAnterior} prefijo="$" color="var(--stamp)" />
                        </span>
                        {saldoEval.estimado && (
                          <div style={{ fontSize: 9.5, color: "var(--amber)", fontFamily: "inherit", fontWeight: 500 }}>
                            estimado
                          </div>
                        )}
                      </>
                    ) : (
                      <span style={{ color: "var(--ink-soft)", fontFamily: "inherit", fontWeight: 400 }}>sin registrar</span>
                    )}
                    {planAsigs.length > 0 && (
                      <div style={{ fontSize: 10, color: "var(--sage)", fontFamily: "inherit", fontWeight: 600, marginTop: 2 }}>
                        Planificado: {formatMoney(planAsigs.reduce((s, a) => s + (Number(a.montoDOP) || 0), 0))}
                      </div>
                    )}
                  </div>
                );
              },
            },
            {
              key: "cuotas",
              label: "Cuotas",
              align: "center",
              mono: true,
              render: (p) => {
                const cuotasInfo = obtenerInfoCuotasPrestamo(p, movimientos);
                const pagado = pagadoPorPrestamo[p.id] || 0;
                const pct = p.montoAprobado ? Math.min(100, Math.round((pagado / p.montoAprobado) * 100)) : 0;
                return cuotasInfo.totalCuotas != null ? (
                  <span>
                    <strong style={{ color: "var(--sage)" }}>{cuotasInfo.cuotasPagadas}</strong>/{cuotasInfo.totalCuotas}{" "}
                    <span style={{ fontSize: 10.5, color: "var(--ink-soft)" }}>({pct}%)</span>
                  </span>
                ) : (
                  <span style={{ color: "var(--ink-soft)" }}>{pct}%</span>
                );
              },
            },
            {
              key: "estado",
              label: "Estado",
              align: "center",
              render: (p) => (
                <EstadoBadge
                  estado={p.estado}
                  onChange={(estado) => solicitarCambioEstadoPrestamo(p, estado)}
                />
              ),
            },
          ]}
          extraActions={(p) => {
            const menuAbierto = menuAcciones?.prestamo?.id === p.id;
            const hayPanelAbierto = !!amortizacionAbierta[p.id] || !!detallesAbiertos[p.id];
            return (
              <>
                {p.estado !== "Pagado" && (
                  <button
                    type="button"
                    onClick={() => abrirModalPago(p)}
                    title="Registrar pago de cuota"
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      padding: "5px 10px",
                      fontSize: 12,
                      fontWeight: 600,
                      borderRadius: 6,
                      border: "none",
                      background: "var(--sage)",
                      color: "#fff",
                      cursor: "pointer",
                      whiteSpace: "nowrap",
                    }}
                  >
                    <Wallet size={12} /> Pagar
                  </button>
                )}
                <button
                  type="button"
                  onClick={(e) => abrirMenuAcciones(e, p)}
                  title="Amortización, detalles, editar o eliminar"
                  aria-label="Más acciones"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 3,
                    padding: "5px 7px",
                    fontSize: 12,
                    fontWeight: 600,
                    borderRadius: 6,
                    border: `1px solid ${menuAbierto || hayPanelAbierto ? "var(--accent, #3b82f6)" : "var(--line)"}`,
                    background: menuAbierto || hayPanelAbierto ? "rgba(59, 130, 246, 0.14)" : "var(--card)",
                    color: menuAbierto || hayPanelAbierto ? "var(--accent, #60a5fa)" : "var(--ink-soft)",
                    cursor: "pointer",
                    whiteSpace: "nowrap",
                  }}
                >
                  <MoreVertical size={13} />
                </button>
              </>
            );
          }}
          isRowExpanded={(p) => editingId === p.id || !!detallesAbiertos[p.id] || !!amortizacionAbierta[p.id]}
          renderExpandedRow={(p) =>
            editingId === p.id ? (
              renderEditForm(p)
            ) : amortizacionAbierta[p.id] ? (
              <TablaAmortizacionPrestamo
                prestamo={p}
                movimientos={movimientos}
                onClose={() => toggleAmortizacion(p.id)}
                onAbonarCapital={abrirModalAbono}
              />
            ) : (
              renderDetallesPanel(p, true)
            )
          }
        />
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {prestamosFormalesVisibles.map((p) => (
            <div key={p.id} data-record-id={p.id} style={{ background: "var(--card)", border: "1px solid var(--line)", borderRadius: 10, padding: "12px 14px" }}>
              {editingId === p.id ? (
                renderEditForm(p)
              ) : (
                <>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap", marginBottom: 6 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
                      <span className="despensa-mono" style={{ fontSize: 13, fontWeight: 700, color: "var(--stamp)" }}>
                        {p.numero}
                      </span>
                      <span style={{ fontSize: 13.5, fontWeight: 600, color: "var(--ink)", display: "inline-flex", alignItems: "center", gap: 4 }}>
                        <Landmark size={13} style={{ color: "var(--ink-soft)" }} />
                        {p.entidadName || "Entidad no especificada"}
                      </span>
                      {p.tipo && (
                        <span
                          className="despensa-tab-font"
                          style={{ fontSize: 10, fontWeight: 600, padding: "1px 7px", borderRadius: 12, background: "var(--sage-bg)", color: "var(--sage)" }}
                        >
                          {p.tipo}
                        </span>
                      )}
                      <EstadoBadge
                        estado={p.estado}
                        onChange={(estado) => solicitarCambioEstadoPrestamo(p, estado)}
                      />
                      {p.activoNombre && (
                        <span style={{ fontSize: 11, color: "var(--ink-soft)", display: "inline-flex", alignItems: "center", gap: 3 }}>
                          <Car size={11} />
                          {p.activoNombre}
                        </span>
                      )}
                      {findBankItemsForPrestamo(p, bankBalances?.items || [], prestamos).length > 0 && (
                        <span
                          className="despensa-tab-font"
                          title="Sincronizado bidireccionalmente con Balances Banco Popular"
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                            fontSize: 10.5,
                            fontWeight: 600,
                            padding: "1px 8px",
                            borderRadius: 20,
                            background: "var(--sage-bg)",
                            color: "var(--sage)",
                            border: "1px solid rgba(16, 185, 129, 0.25)",
                          }}
                        >
                          <Landmark size={10} /> Enlazado · Balances Popular
                        </span>
                      )}
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 4, flexShrink: 0 }}>
                      {p.estado !== "Pagado" && (
                        <>
                          <button
                            type="button"
                            onClick={() => abrirModalPago(p)}
                            title="Registrar pago de cuota desde una cuenta con fondos"
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 4,
                              padding: "3px 9px",
                              background: "var(--sage)",
                              border: "none",
                              borderRadius: 6,
                              fontSize: 11,
                              fontWeight: 600,
                              color: "#fff",
                              cursor: "pointer",
                            }}
                          >
                            <Wallet size={11} />
                            Pagar
                          </button>
                          <button
                            type="button"
                            onClick={() => abrirModalAbono(p)}
                            title="Simular o registrar abono extraordinario directo a capital"
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 3,
                              padding: "3px 8px",
                              background: "rgba(16, 185, 129, 0.14)",
                              border: "1px solid rgba(16, 185, 129, 0.42)",
                              borderRadius: 6,
                              fontSize: 11,
                              fontWeight: 600,
                              color: "var(--sage)",
                              cursor: "pointer",
                            }}
                          >
                            <Sparkles size={11} />
                            Abonar
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => toggleAmortizacion(p.id)}
                        title={amortizacionAbierta[p.id] ? "Ocultar tabla de amortización" : "Desplegar tabla de amortización"}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 3,
                          padding: "3px 8px",
                          background: amortizacionAbierta[p.id] ? "rgba(59, 130, 246, 0.14)" : "transparent",
                          border: `1px solid ${amortizacionAbierta[p.id] ? "var(--accent, #3b82f6)" : "var(--line)"}`,
                          borderRadius: 6,
                          fontSize: 11,
                          fontWeight: 600,
                          color: amortizacionAbierta[p.id] ? "var(--accent, #60a5fa)" : "var(--ink-soft)",
                          cursor: "pointer",
                        }}
                      >
                        <Table2 size={11} />
                        Tabla
                      </button>
                      <button
                        onClick={() => toggleDetalles(p.id)}
                        title={detallesAbiertos[p.id] ? "Ocultar detalles secundarios" : "Ver detalles (plazo, tasa, proyección e historial)"}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 3,
                          padding: "3px 8px",
                          background: detallesAbiertos[p.id] ? "var(--line-soft)" : "transparent",
                          border: "1px solid var(--line)",
                          borderRadius: 6,
                          fontSize: 11,
                          fontWeight: 500,
                          color: "var(--ink-soft)",
                          cursor: "pointer",
                        }}
                      >
                        {detallesAbiertos[p.id] ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                        {detallesAbiertos[p.id] ? "Menos" : "Detalles"}
                      </button>
                      <button
                        onClick={() => startEdit(p)}
                        title="Editar préstamo"
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          width: 26,
                          height: 26,
                          background: "transparent",
                          color: "var(--ink-soft)",
                          border: "1px solid var(--line)",
                          borderRadius: 6,
                          cursor: "pointer",
                        }}
                      >
                        <Pencil size={12} />
                      </button>
                      <button
                        onClick={async () => {
                          if (await confirm("¿Eliminar este préstamo?")) deletePrestamo(p.id);
                        }}
                        title="Eliminar préstamo"
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          width: 26,
                          height: 26,
                          background: "transparent",
                          color: "var(--stamp)",
                          border: "none",
                          borderRadius: 6,
                          cursor: "pointer",
                        }}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>

                  {renderDestinoStrip(p)}

                  {/* Métricas esenciales siempre visibles en una sola fila compacta */}
                  {(() => {
                    const cuotasInfo = obtenerInfoCuotasPrestamo(p, movimientos);
                    const pagado = pagadoPorPrestamo[p.id] || 0;
                    const saldoEval = evaluarSaldoPrestamo(p, pagado);
                    const pendiente = saldoEval.saldo != null ? saldoEval.saldo : 0;
                    const pct = p.montoAprobado ? Math.min(100, Math.round((pagado / p.montoAprobado) * 100)) : 0;
                    const expandido = !!detallesAbiertos[p.id];
                    const esQuincenal = p.frecuenciaCuota === "Quincenal";

                    return (
                      <>
                        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(95px, 1fr))", gap: 8, alignItems: "center" }}>
                          <div>
                            <div style={{ fontSize: 9.5, color: "var(--ink-soft)", textTransform: "uppercase", letterSpacing: "0.03em" }}>
                              {esQuincenal ? "Cuota quincenal" : "Cuota / Compromiso"}
                            </div>
                            {(() => {
                              const compMov = evaluarCompromisoMensualPrestamo(p, pagado);
                              const mostrarMonto = p.cuota != null ? p.cuota : (compMov.incluido ? compMov.montoMensual : null);
                              return (
                                <>
                                  <div className="despensa-mono" style={{ fontSize: 14, fontWeight: 700, color: "var(--ink)", marginTop: 1 }}>
                                    {mostrarMonto != null ? formatMoney(mostrarMonto) : <span style={{ color: "var(--ink-soft)", fontWeight: 400, fontSize: 12 }}>sin registrar</span>}
                                  </div>
                                  {esQuincenal && p.cuota != null && (
                                    <div style={{ fontSize: 10, color: "var(--ink-soft)", marginTop: 1 }}>
                                      {formatMoney(p.cuota * 2)}/mes (2 pagos)
                                    </div>
                                  )}
                                  {p.cuota == null && compMov.incluido && compMov.etiqueta && (
                                    <div style={{ fontSize: 10, color: "var(--ink-soft)", marginTop: 1 }}>
                                      {compMov.etiqueta}
                                    </div>
                                  )}
                                </>
                              );
                            })()}
                            {!esQuincenal && p.frecuenciaCuota === "Mensual" && p.dividirEnQuincenas && p.cuota != null && (
                              <>
                                <div style={{ fontSize: 10, color: "var(--sage)", fontWeight: 600, marginTop: 2 }}>
                                  Q1: {formatMoney(p.cuotaQ1 != null ? p.cuotaQ1 : Math.round(p.cuota / 2))} · Q2: {formatMoney(p.cuotaQ2 != null ? p.cuotaQ2 : p.cuota - Math.round(p.cuota / 2))}
                                </div>
                                <div style={{ fontSize: 9.5, color: "var(--ink-soft)", marginTop: 1 }}>
                                  {describirEscenarioDivision(p)}
                                </div>
                              </>
                            )}
                            {p.frecuenciaCuota === "Mensual" && p.cuota > 0 && p.estado !== "Pagado" && (
                              <button
                                type="button"
                                onClick={() => abrirModalDividir(p)}
                                title={p.dividirEnQuincenas ? "Modificar división de cuota entre quincenas y escenarios" : "Dividir cuota entre Q1 y Q2 para ir más flojo"}
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: 4,
                                  marginTop: 4,
                                  padding: "2px 7px",
                                  borderRadius: 5,
                                  border: `1px solid ${p.dividirEnQuincenas ? "rgba(16, 185, 129, 0.35)" : "var(--line)"}`,
                                  background: p.dividirEnQuincenas ? "rgba(16, 185, 129, 0.12)" : "var(--paper)",
                                  color: p.dividirEnQuincenas ? "var(--sage)" : "var(--ink-soft)",
                                  fontSize: 10.5,
                                  fontWeight: 600,
                                  cursor: "pointer",
                                }}
                              >
                                <Scissors size={10} />
                                {p.dividirEnQuincenas ? "Dividida (Ajustar)" : "Dividir en 2 quincenas"}
                              </button>
                            )}
                          </div>
                          <div>
                            <div style={{ fontSize: 9.5, color: "var(--ink-soft)", textTransform: "uppercase", letterSpacing: "0.03em" }}>Falta por pagar</div>
                            {saldoEval.saldo != null ? (
                              <>
                                <div className="despensa-mono" style={{ fontSize: 14, fontWeight: 700, color: pendiente > 0 ? "var(--stamp)" : "var(--sage)", marginTop: 1 }}>
                                  {formatMoney(pendiente)}
                                  <AumentoPctInline actual={pendiente} anterior={p.saldoAnterior} prefijo="$" color="var(--stamp)" />
                                </div>
                                {saldoEval.estimado && (
                                  <div style={{ fontSize: 9.5, color: "var(--amber)", marginTop: 1 }}>
                                    estimado
                                  </div>
                                )}
                              </>
                            ) : (
                              <div style={{ fontSize: 12, color: "var(--ink-soft)", marginTop: 2 }}>sin registrar</div>
                            )}
                          </div>
                          <div>
                            <div style={{ fontSize: 9.5, color: "var(--ink-soft)", textTransform: "uppercase", letterSpacing: "0.03em" }}>Aprobado</div>
                            <div className="despensa-mono" style={{ fontSize: 13, fontWeight: 500, color: "var(--ink-soft)", marginTop: 1 }}>
                              {p.montoAprobado != null ? formatMoney(p.montoAprobado) : "sin registrar"}
                            </div>
                          </div>
                          {cuotasInfo.totalCuotas != null && (
                            <div>
                              <div style={{ fontSize: 9.5, color: "var(--ink-soft)", textTransform: "uppercase", letterSpacing: "0.03em" }}>Progreso cuotas</div>
                              <div style={{ fontSize: 12.5, fontWeight: 600, color: "var(--ink)", marginTop: 1 }}>
                                <strong style={{ color: "var(--sage)" }}>{cuotasInfo.cuotasPagadas}</strong> de {cuotasInfo.totalCuotas} <span style={{ fontSize: 10.5, fontWeight: 400, color: "var(--ink-soft)" }}>({pct}%)</span>
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Barra delgada de progreso */}
                        <div style={{ height: 4, borderRadius: 2, background: "var(--line-soft)", overflow: "hidden", marginTop: 7 }}>
                          <div style={{ height: "100%", width: `${pct}%`, background: "var(--sage)", borderRadius: 2 }} />
                        </div>

                        {(asignacionesPorPrestamo[p.id] || []).length > 0 && (
                          <div
                            style={{
                              marginTop: 8,
                              padding: "6px 9px",
                              borderRadius: 7,
                              background: "var(--sage-bg)",
                              border: "1px solid rgba(16, 185, 129, 0.3)",
                              fontSize: 11,
                              color: "var(--ink)",
                            }}
                          >
                            <strong style={{ color: "var(--sage)" }}>Abono planificado:</strong>{" "}
                            {asignacionesPorPrestamo[p.id]
                              .map((a) => `${a.eventoTipo || "Extra"} (${a.fechaEtiqueta || a.fechaEvento}): ${formatMoney(a.montoDOP)}`)
                              .join(" · ")}
                          </div>
                        )}

                        {/* Tabla de amortización desplegable */}
                        {amortizacionAbierta[p.id] && (
                          <div style={{ marginTop: 10 }}>
                            <TablaAmortizacionPrestamo
                              prestamo={p}
                              movimientos={movimientos}
                              onClose={() => toggleAmortizacion(p.id)}
                              onAbonarCapital={abrirModalAbono}
                            />
                          </div>
                        )}

                        {/* Detalles secundarios plegables */}
                        {expandido && (
                          <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px solid var(--line-soft)" }}>
                            {renderDetallesPanel(p, false)}
                          </div>
                        )}
                      </>
                    );
                  })()}
                </>
              )}
            </div>
          ))}
        </div>
      )}

      {!soloCuotasEndeudamiento && prestamosPagados.length > 0 && (
        <div style={{ marginTop: 18 }}>
          <button
            onClick={() => {
              setShowHistorico((s) => {
                const next = !s;
                try {
                  localStorage.setItem("smart-finance-prestamos-historico-open", next ? "1" : "0");
                } catch {}
                return next;
              });
            }}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              padding: "8px 12px",
              fontSize: 12.5,
              fontWeight: 500,
              background: "var(--card)",
              color: "var(--ink-soft)",
              border: "1px solid var(--line)",
              borderRadius: 8,
              cursor: "pointer",
              width: "100%",
              justifyContent: "space-between",
              marginBottom: showHistorico && !isMobile && vistaModo === "tabla" ? 10 : 0,
            }}
          >
            <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <Check size={13} style={{ color: "var(--sage)" }} /> Histórico de préstamos saldados ({prestamosPagados.length})
            </span>
            {showHistorico ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>

          {showHistorico && (
            !isMobile && vistaModo === "tabla" ? (
              <CrudTable
                rows={prestamosPagados}
                columns={[
                  {
                    key: "numero",
                    label: "No.",
                    mono: true,
                    render: (p) => (
                      <span style={{ fontWeight: 700, color: esMicrocreditoPrestamo(p) ? "var(--amber)" : "var(--ink-soft)" }}>
                        {esMicrocreditoPrestamo(p) ? "Pago único" : p.numero}
                      </span>
                    ),
                  },
                  {
                    key: "entidad",
                    label: "Entidad / Concepto",
                    wrap: true,
                    render: (p) => (
                      <div>
                        <div style={{ fontWeight: 600 }}>
                          {esMicrocreditoPrestamo(p) ? tituloPrestamo(p, { incluirPrefijo: false }) : (p.entidadName || "Sin entidad")}
                        </div>
                        <div style={{ fontSize: 11, color: "var(--ink-soft)" }}>{p.tipo || "Préstamo"}</div>
                      </div>
                    ),
                  },
                  {
                    key: "montoAprobado",
                    label: "Monto aprobado",
                    align: "right",
                    mono: true,
                    render: (p) => formatMoney(p.montoAprobado),
                  },
                  {
                    key: "cuotas",
                    label: "Cuotas / Cierre",
                    align: "center",
                    mono: true,
                    render: (p) => {
                      if (p.cerradoSinPago === true) {
                        return (
                          <div style={{ fontFamily: "inherit" }}>
                            <span
                              style={{
                                display: "inline-block",
                                fontSize: 10,
                                fontWeight: 700,
                                padding: "2px 7px",
                                borderRadius: 10,
                                background: "var(--amber-bg)",
                                color: "var(--amber)",
                                border: "1px solid var(--amber)",
                              }}
                            >
                              Cerrado sin pago registrado
                            </span>
                            {p.motivoCierreSinPago && (
                              <div style={{ fontSize: 10, color: "var(--ink-soft)", marginTop: 2 }}>
                                {p.motivoCierreSinPago}
                              </div>
                            )}
                          </div>
                        );
                      }
                      const info = obtenerInfoCuotasPrestamo(p, movimientos);
                      const fechaReal = obtenerFechaSaldadoReal(p, movimientos);
                      return (
                        <div>
                          <div>{info.totalCuotas ? `${info.cuotasPagadas} / ${info.totalCuotas}` : "Saldado"}</div>
                          {fechaReal && (
                            <div style={{ fontSize: 10, color: "var(--ink-soft)", fontFamily: "inherit" }}>
                              Último pago: {fechaReal}
                            </div>
                          )}
                        </div>
                      );
                    },
                  },
                  {
                    key: "estado",
                    label: "Estado",
                    align: "center",
                    render: (p) => (
                      <EstadoBadge
                        estado={p.estado}
                        onChange={(nuevoEstado) => solicitarCambioEstadoPrestamo(p, nuevoEstado)}
                      />
                    ),
                  },
                ]}
                extraActions={(p) => (
                  <>
                    <button
                      type="button"
                      onClick={() => toggleAmortizacion(p.id)}
                      title={amortizacionAbierta[p.id] ? "Ocultar tabla de amortización" : "Desplegar tabla de amortización"}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 4,
                        padding: "5px 9px",
                        fontSize: 12,
                        fontWeight: 600,
                        borderRadius: 6,
                        border: `1px solid ${amortizacionAbierta[p.id] ? "var(--accent, #3b82f6)" : "var(--line)"}`,
                        background: amortizacionAbierta[p.id] ? "rgba(59, 130, 246, 0.14)" : "var(--card)",
                        color: amortizacionAbierta[p.id] ? "var(--accent, #60a5fa)" : "var(--ink-soft)",
                        cursor: "pointer",
                      }}
                    >
                      <Table2 size={12} />
                      Amortización
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleDetalles(p.id)}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 3,
                        padding: "5px 9px",
                        fontSize: 12,
                        fontWeight: 500,
                        borderRadius: 6,
                        border: "1px solid var(--line)",
                        background: detallesAbiertos[p.id] ? "var(--line-soft)" : "var(--card)",
                        color: "var(--ink-soft)",
                        cursor: "pointer",
                      }}
                    >
                      {detallesAbiertos[p.id] ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                      {detallesAbiertos[p.id] ? "Menos" : "Historial"}
                    </button>
                  </>
                )}
                onEdit={(p) => startEdit(p)}
                isRowExpanded={(p) => !!detallesAbiertos[p.id] || !!amortizacionAbierta[p.id]}
                renderExpandedRow={(p) =>
                  amortizacionAbierta[p.id] ? (
                    <TablaAmortizacionPrestamo
                      prestamo={p}
                      movimientos={movimientos}
                      onClose={() => toggleAmortizacion(p.id)}
                    />
                  ) : (
                    <HistorialCuotasPagadas prestamo={p} movimientos={movimientos} />
                  )
                }
              />
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 10 }}>
                {prestamosPagados.map((p) => (
                  <div
                    key={p.id}
                    data-record-id={p.id}
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: 8,
                      background: "var(--paper)",
                      border: "1px solid var(--line-soft)",
                      borderRadius: 10,
                      padding: "10px 14px",
                      opacity: 0.85,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                        <div style={{ width: 26, height: 26, borderRadius: "50%", background: "var(--sage-bg)", color: "var(--sage)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                          <Check size={12} />
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 13, fontWeight: 500 }}>
                            {esMicrocreditoPrestamo(p) ? tituloPrestamo(p, { incluirPrefijo: false }) : p.numero}
                          </div>
                          <div style={{ fontSize: 11, color: "var(--ink-soft)" }}>
                            {esMicrocreditoPrestamo(p) ? "Microcrédito · Pago único" : (p.entidadName || "Sin entidad")}
                          </div>
                          {p.cerradoSinPago === true ? (
                            <div style={{ marginTop: 3 }}>
                              <span
                                style={{
                                  display: "inline-block",
                                  fontSize: 10,
                                  fontWeight: 700,
                                  padding: "1px 7px",
                                  borderRadius: 10,
                                  background: "var(--amber-bg)",
                                  color: "var(--amber)",
                                  border: "1px solid var(--amber)",
                                }}
                              >
                                Cerrado sin pago registrado
                              </span>
                              {p.motivoCierreSinPago && (
                                <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginTop: 2 }}>
                                  Motivo: {p.motivoCierreSinPago}
                                </div>
                              )}
                            </div>
                          ) : (() => {
                            const info = obtenerInfoCuotasPrestamo(p, movimientos);
                            const fechaReal = obtenerFechaSaldadoReal(p, movimientos);
                            return (
                              <div style={{ fontSize: 11, color: "var(--sage)", marginTop: 2, fontWeight: 500 }}>
                                {info.totalCuotas ? `${info.cuotasPagadas} de ${info.totalCuotas} cuotas pagadas` : "Saldado"}
                                {fechaReal ? ` · Último pago: ${fechaReal}` : ""}
                              </div>
                            );
                          })()}
                        </div>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                        <EstadoBadge
                          estado={p.estado}
                          onChange={(nuevoEstado) => solicitarCambioEstadoPrestamo(p, nuevoEstado)}
                        />
                        <div className="despensa-mono" style={{ fontSize: 12.5, color: "var(--ink-soft)" }}>
                          {p.cerradoSinPago === true ? formatMoney(0) : formatMoney(pagadoPorPrestamo[p.id] || 0)}
                        </div>
                        <button
                          onClick={() => startEdit(p)}
                          title="Editar (por ejemplo, para corregir sus cuotas)"
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            width: 24,
                            height: 24,
                            background: "transparent",
                            border: "1px solid var(--line)",
                            borderRadius: 6,
                            color: "var(--ink-soft)",
                            cursor: "pointer",
                          }}
                        >
                          <Pencil size={11} />
                        </button>
                      </div>
                    </div>
                    <HistorialCuotasPagadas prestamo={p} movimientos={movimientos} />
                  </div>
                ))}
              </div>
            )
          )}
        </div>
      )}

      {modalDividir && (
        <ModalDividirCuotaRapido
          modalDividir={modalDividir}
          setModalDividir={setModalDividir}
          onGuardar={guardarModalDividir}
        />
      )}

      {modalPago && (
        <ModalPagarPrestamo
          modalPago={modalPago}
          setModalPago={setModalPago}
          cuentas={cuentas}
          movimientos={movimientos}
          prestamos={prestamos}
          pagadoPorPrestamo={pagadoPorPrestamo}
          onConfirmar={guardarModalPago}
        />
      )}

      {modalAbono && (
        <ModalAbonoCapital
          modalAbono={modalAbono}
          setModalAbono={setModalAbono}
          cuentas={cuentas}
          movimientos={movimientos}
          prestamos={prestamos}
          pagadoPorPrestamo={pagadoPorPrestamo}
          bankBalances={bankBalances}
          onConfirmar={guardarAbonoCapital}
        />
      )}

      {modalMarcarPagado && (() => {
        const p = modalMarcarPagado.prestamo;
        const cov = modalMarcarPagado.cobertura;
        const modo = modalMarcarPagado.modo;
        const modalNode = (
          <div
            onClick={() => !modalMarcarPagado.guardando && setModalMarcarPagado(null)}
            style={{
              position: "fixed",
              inset: 0,
              background: "rgba(0,0,0,0.65)",
              backdropFilter: "blur(3px)",
              zIndex: 99999,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: 16,
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                background: "var(--card)",
                color: "var(--ink)",
                border: "1px solid var(--line)",
                borderRadius: 14,
                padding: "18px 20px",
                width: "100%",
                maxWidth: 460,
                maxHeight: "90vh",
                overflowY: "auto",
                boxShadow: "0 20px 40px rgba(0,0,0,0.45)",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <AlertTriangle size={18} style={{ color: "var(--amber)" }} />
                  <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>
                    No se puede marcar como Pagado todavía
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => !modalMarcarPagado.guardando && setModalMarcarPagado(null)}
                  style={{ background: "transparent", border: "none", color: "var(--ink-soft)", cursor: "pointer" }}
                >
                  <X size={16} />
                </button>
              </div>

              <div style={{ background: "var(--paper)", border: "1px solid var(--line)", borderRadius: 9, padding: "10px 12px", fontSize: 12.5, marginBottom: 12, lineHeight: 1.45 }}>
                <div style={{ fontWeight: 700, marginBottom: 4 }}>{tituloPrestamo(p)}</div>
                <div>{cov?.mensajeFaltante || "Los pagos registrados aún no cubren lo adeudado."}</div>
                {cov?.totalAdeudado != null && (
                  <div className="despensa-mono" style={{ marginTop: 6, fontSize: 12, display: "flex", gap: 12, flexWrap: "wrap" }}>
                    <span>Adeudado: <strong>{formatMoney(cov.totalAdeudado)}</strong></span>
                    <span>Pagado: <strong style={{ color: "var(--sage)" }}>{formatMoney(cov.totalPagado)}</strong></span>
                    <span>Faltan: <strong style={{ color: "var(--stamp)" }}>{formatMoney(cov.faltante)}</strong></span>
                  </div>
                )}
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, marginBottom: 12 }}>
                <button
                  type="button"
                  onClick={() => setModalMarcarPagado((prev) => ({ ...prev, modo: "pago", error: null }))}
                  style={{
                    padding: "8px 10px",
                    borderRadius: 8,
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: "pointer",
                    border: `1.5px solid ${modo === "pago" ? "var(--sage)" : "var(--line)"}`,
                    background: modo === "pago" ? "var(--sage-bg)" : "var(--paper)",
                    color: modo === "pago" ? "var(--sage)" : "var(--ink-soft)",
                  }}
                >
                  Registrar el pago ahora
                </button>
                <button
                  type="button"
                  onClick={() => setModalMarcarPagado((prev) => ({ ...prev, modo: "cierre", error: null }))}
                  style={{
                    padding: "8px 10px",
                    borderRadius: 8,
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: "pointer",
                    border: `1.5px solid ${modo === "cierre" ? "var(--amber)" : "var(--line)"}`,
                    background: modo === "cierre" ? "var(--amber-bg)" : "var(--paper)",
                    color: modo === "cierre" ? "var(--amber)" : "var(--ink-soft)",
                  }}
                >
                  Cerrar sin pago registrado
                </button>
              </div>

              {modo === "pago" ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                    <div>
                      <label style={{ display: "block", fontSize: 11, color: "var(--ink-soft)", marginBottom: 3 }}>Monto (RD$) *</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={modalMarcarPagado.monto}
                        onChange={(e) => setModalMarcarPagado((prev) => ({ ...prev, monto: e.target.value, error: null }))}
                        className="despensa-mono"
                        style={{ width: "100%", boxSizing: "border-box", padding: "7px 9px", borderRadius: 7, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink)", fontSize: 13 }}
                      />
                    </div>
                    <div>
                      <label style={{ display: "block", fontSize: 11, color: "var(--ink-soft)", marginBottom: 3 }}>Fecha *</label>
                      <input
                        type="date"
                        value={modalMarcarPagado.fecha}
                        onChange={(e) => setModalMarcarPagado((prev) => ({ ...prev, fecha: e.target.value, error: null }))}
                        style={{ width: "100%", boxSizing: "border-box", padding: "7px 9px", borderRadius: 7, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink)", fontSize: 13 }}
                      />
                    </div>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                    <div>
                      <label style={{ display: "block", fontSize: 11, color: "var(--ink-soft)", marginBottom: 3 }}>Método</label>
                      <select
                        value={modalMarcarPagado.metodoPago}
                        onChange={(e) => setModalMarcarPagado((prev) => ({ ...prev, metodoPago: e.target.value }))}
                        style={{ width: "100%", boxSizing: "border-box", padding: "7px 9px", borderRadius: 7, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink)", fontSize: 12.5 }}
                      >
                        {METODOS_PAGO_PRESTAMO.map((m) => (
                          <option key={m} value={m}>{m}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label style={{ display: "block", fontSize: 11, color: "var(--ink-soft)", marginBottom: 3 }}>Cuenta *</label>
                      <select
                        value={modalMarcarPagado.cuentaOrigenId ?? ""}
                        onChange={(e) => setModalMarcarPagado((prev) => ({ ...prev, cuentaOrigenId: e.target.value || null, error: null }))}
                        style={{ width: "100%", boxSizing: "border-box", padding: "7px 9px", borderRadius: 7, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink)", fontSize: 12.5 }}
                      >
                        <option value="">Selecciona una cuenta…</option>
                        {(cuentas || []).map((c) => (
                          <option key={c.id} value={c.id}>{c.nombre}</option>
                        ))}
                        <option value="__SIN_CUENTA__">Efectivo / Sin descontar de cuentas</option>
                      </select>
                    </div>
                  </div>
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
                  <div style={{ fontSize: 11.5, color: "var(--ink-soft)", lineHeight: 1.4 }}>
                    El préstamo quedará identificado como <strong>&quot;Cerrado sin pago registrado&quot;</strong>, no contará como dinero pagado y no aparecerá en ninguna quincena.
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: 11, color: "var(--ink-soft)", marginBottom: 3 }}>
                      Motivo obligatorio *
                    </label>
                    <input
                      type="text"
                      placeholder="Ej. Pagado antes de usar la app, saldo condonado..."
                      value={modalMarcarPagado.motivoCierre}
                      onChange={(e) => setModalMarcarPagado((prev) => ({ ...prev, motivoCierre: e.target.value, error: null }))}
                      style={{ width: "100%", boxSizing: "border-box", padding: "8px 10px", borderRadius: 7, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink)", fontSize: 12.5 }}
                    />
                  </div>
                  <label style={{ display: "flex", alignItems: "flex-start", gap: 8, fontSize: 12, cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      checked={modalMarcarPagado.confirmadoCierre}
                      onChange={(e) => setModalMarcarPagado((prev) => ({ ...prev, confirmadoCierre: e.target.checked, error: null }))}
                      style={{ marginTop: 2 }}
                    />
                    <span>Confirmo que deseo cerrar este préstamo sin registrar movimientos de pago.</span>
                  </label>
                </div>
              )}

              {modalMarcarPagado.error && (
                <div style={{ marginTop: 10, fontSize: 11.5, color: "var(--stamp)", fontWeight: 600 }}>
                  {modalMarcarPagado.error}
                </div>
              )}

              <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
                <button
                  type="button"
                  disabled={modalMarcarPagado.guardando}
                  onClick={() => setModalMarcarPagado(null)}
                  style={{
                    flex: 1,
                    padding: "9px 12px",
                    borderRadius: 8,
                    border: "1px solid var(--line)",
                    background: "var(--paper)",
                    color: "var(--ink-soft)",
                    fontSize: 12.5,
                    cursor: "pointer",
                  }}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={modalMarcarPagado.guardando}
                  onClick={modo === "pago" ? confirmarPagoDesdeModalSaldar : confirmarCierreSinPago}
                  style={{
                    flex: 2,
                    padding: "9px 14px",
                    borderRadius: 8,
                    border: "none",
                    background: modo === "pago" ? "var(--sage)" : "var(--amber)",
                    color: "#fff",
                    fontSize: 12.5,
                    fontWeight: 700,
                    cursor: modalMarcarPagado.guardando ? "not-allowed" : "pointer",
                  }}
                >
                  {modalMarcarPagado.guardando
                    ? "Guardando…"
                    : modo === "pago"
                      ? "Registrar pago y verificar"
                      : "Confirmar cierre sin pago"}
                </button>
              </div>
            </div>
          </div>
        );
        return typeof document !== "undefined" ? createPortal(modalNode, document.body) : modalNode;
      })()}

      {whatsappAviso && (
        <div
          style={{
            position: "fixed",
            bottom: 18,
            right: 18,
            zIndex: 99999,
            background: "var(--card)",
            border: "1px solid var(--sage)",
            borderRadius: 12,
            padding: "12px 14px",
            boxShadow: "0 10px 26px rgba(0,0,0,0.25)",
            maxWidth: 320,
            display: "flex",
            flexDirection: "column",
            gap: 8,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 12.5, fontWeight: 700, color: "var(--ink)" }}>
              Pago registrado · {whatsappAviso.prestamoNumero}
            </span>
            <button
              type="button"
              onClick={() => setWhatsappAviso(null)}
              style={{ background: "transparent", border: "none", color: "var(--ink-soft)", cursor: "pointer", padding: 2 }}
            >
              <X size={14} />
            </button>
          </div>
          <a
            href={whatsappAviso.url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setWhatsappAviso(null)}
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
              padding: "7px 12px",
              borderRadius: 8,
              background: "#25D366",
              color: "#fff",
              fontSize: 12,
              fontWeight: 600,
              textDecoration: "none",
            }}
          >
            <MessageCircle size={13} /> Enviar comprobante por WhatsApp a {whatsappAviso.entidadNombre}
          </a>
        </div>
      )}

      {menuAcciones && typeof document !== "undefined" && createPortal(
        (() => {
          const p = menuAcciones.prestamo;
          const amortAbierta = !!amortizacionAbierta[p.id];
          const detAbierto = !!detallesAbiertos[p.id];
          const itemStyle = (opts = {}) => ({
            display: "flex",
            alignItems: "center",
            gap: 8,
            width: "100%",
            padding: "8px 10px",
            borderRadius: 7,
            border: "none",
            background: opts.active ? "rgba(59, 130, 246, 0.14)" : "transparent",
            color: opts.color || (opts.active ? "var(--accent, #60a5fa)" : "var(--ink)"),
            fontSize: 12.5,
            fontWeight: 500,
            cursor: "pointer",
            textAlign: "left",
            whiteSpace: "nowrap",
          });
          return (
            <div
              role="menu"
              onClick={(e) => e.stopPropagation()}
              style={{
                position: "fixed",
                top: menuAcciones.top,
                right: menuAcciones.right,
                transform: menuAcciones.openUp ? "translateY(-100%)" : "none",
                zIndex: 9999,
                minWidth: 200,
                background: "var(--card)",
                border: "1px solid var(--line)",
                borderRadius: 10,
                padding: 5,
                boxShadow: "0 12px 30px rgba(0, 0, 0, 0.35)",
                display: "flex",
                flexDirection: "column",
                gap: 2,
              }}
            >
              {p.estado !== "Pagado" && (
                <button
                  type="button"
                  role="menuitem"
                  style={itemStyle({ color: "var(--sage)" })}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = "rgba(16, 185, 129, 0.12)";
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = "transparent";
                  }}
                  onClick={() => {
                    setMenuAcciones(null);
                    abrirModalAbono(p);
                  }}
                >
                  <Sparkles size={14} />
                  Abono a capital
                </button>
              )}
              <button
                type="button"
                role="menuitem"
                style={itemStyle({ active: amortAbierta })}
                onMouseEnter={(e) => {
                  if (!amortAbierta) e.currentTarget.style.background = "var(--line-soft)";
                }}
                onMouseLeave={(e) => {
                  if (!amortAbierta) e.currentTarget.style.background = "transparent";
                }}
                onClick={() => {
                  setMenuAcciones(null);
                  toggleAmortizacion(p.id);
                }}
              >
                <Table2 size={14} />
                {amortAbierta ? "Ocultar amortización" : "Tabla de amortización"}
              </button>
              <button
                type="button"
                role="menuitem"
                style={itemStyle({ active: detAbierto })}
                onMouseEnter={(e) => {
                  if (!detAbierto) e.currentTarget.style.background = "var(--line-soft)";
                }}
                onMouseLeave={(e) => {
                  if (!detAbierto) e.currentTarget.style.background = "transparent";
                }}
                onClick={() => {
                  setMenuAcciones(null);
                  toggleDetalles(p.id);
                }}
              >
                {detAbierto ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                {detAbierto ? "Ocultar detalles" : "Detalles e historial"}
              </button>
              <button
                type="button"
                role="menuitem"
                style={itemStyle()}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = "var(--line-soft)";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = "transparent";
                }}
                onClick={() => {
                  setMenuAcciones(null);
                  startEdit(p);
                }}
              >
                <Pencil size={14} />
                Editar
              </button>
              <div style={{ height: 1, background: "var(--line-soft)", margin: "4px 6px" }} />
              <button
                type="button"
                role="menuitem"
                style={itemStyle({ color: "var(--stamp)" })}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = "var(--stamp-bg)";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = "transparent";
                }}
                onClick={async () => {
                  setMenuAcciones(null);
                  if (await confirm("¿Eliminar este préstamo?")) {
                    deletePrestamo(p.id);
                  }
                }}
              >
                <Trash2 size={14} />
                Eliminar
              </button>
            </div>
          );
        })(),
        document.body
      )}
    </div>
  );
}

function ModalPagarPrestamo({ modalPago, setModalPago, cuentas, movimientos, prestamos = [], pagadoPorPrestamo, onConfirmar }) {
  const p = modalPago.prestamo;
  const montoNum = parseFloat(modalPago.monto) || 0;
  const pagado = pagadoPorPrestamo[p.id] || 0;
  const pendiente = calcularSaldoPendientePrestamo(p, pagado);

  const evaluacion = useMemo(
    () =>
      evaluarCuentasParaPago(
        cuentas,
        movimientos,
        montoNum,
        {
          entidadPreferidaId: p.entidadId,
          cuentaPreferidaId: p.cuentaDestinoId,
        },
        prestamos
      ),
    [cuentas, movimientos, prestamos, montoNum, p.entidadId, p.cuentaDestinoId]
  );

  const cuentaSeleccionada =
    modalPago.cuentaOrigenId && modalPago.cuentaOrigenId !== "__SIN_CUENTA__"
      ? evaluacion.cuentas.find((c) => c.id === modalPago.cuentaOrigenId) || null
      : null;
  const sinCuentaElegida = evaluacion.cuentas.length > 0 && modalPago.cuentaOrigenId == null;
  const saldoInsuficiente = cuentaSeleccionada && montoNum > 0 && !cuentaSeleccionada.suficiente;

  const content = (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0, 0, 0, 0.7)",
        backdropFilter: "blur(4px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 99999,
        padding: 16,
        boxSizing: "border-box",
      }}
      onClick={() => !modalPago.guardando && setModalPago(null)}
    >
      <div
        style={{
          background: "var(--card)",
          color: "var(--ink)",
          border: "1px solid var(--line)",
          borderRadius: 14,
          padding: "16px 18px",
          maxWidth: 460,
          width: "100%",
          maxHeight: "90vh",
          overflowY: "auto",
          boxShadow: "0 20px 40px rgba(0, 0, 0, 0.45)",
          boxSizing: "border-box",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <div style={{ width: 30, height: 30, borderRadius: 8, background: "var(--sage-bg)", color: "var(--sage)", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <Wallet size={15} />
            </div>
            <div>
              <h3 style={{ fontSize: 15, fontWeight: 700, margin: 0 }}>
                {esMicrocreditoPrestamo(p) ? "Pagar microcrédito" : `Pagar préstamo ${p.numero}`}
              </h3>
              <div style={{ fontSize: 11.5, color: "var(--ink-soft)" }}>
                {esMicrocreditoPrestamo(p) ? tituloPrestamo(p, { incluirPrefijo: false }) : (p.entidadName || p.tipo)} · Falta por pagar: <strong className="despensa-mono">{formatMoney(pendiente)}</strong>
              </div>
            </div>
          </div>
          <button
            type="button"
            disabled={modalPago.guardando}
            onClick={() => setModalPago(null)}
            style={{ background: "transparent", border: "none", color: "var(--ink-soft)", cursor: "pointer", padding: 4 }}
          >
            <X size={16} />
          </button>
        </div>

        <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 10 }}>
          <div>
            <label style={{ display: "block", fontSize: 11, color: "var(--ink-soft)", marginBottom: 3 }}>
              Monto a pagar
            </label>
            <input
              className="despensa-mono"
              type="number"
              step="0.01"
              min="0"
              value={modalPago.monto}
              onChange={(e) => setModalPago((prev) => ({ ...prev, monto: e.target.value, error: null }))}
              style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13.5, fontWeight: 700 }}
            />
          </div>
          <div>
            <label style={{ display: "block", fontSize: 11, color: "var(--ink-soft)", marginBottom: 3 }}>
              Fecha del pago
            </label>
            <input
              type="date"
              value={modalPago.fecha}
              onChange={(e) => setModalPago((prev) => ({ ...prev, fecha: e.target.value }))}
              style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
            />
          </div>
        </div>

        <div style={{ marginBottom: 10 }}>
          <label style={{ display: "block", fontSize: 11, color: "var(--ink-soft)", marginBottom: 4 }}>
            Cuenta con fondos para realizar el pago
          </label>
          {evaluacion.cuentas.length === 0 ? (
            <div style={{ fontSize: 12, color: "var(--ink-soft)", padding: "8px 10px", background: "var(--paper)", borderRadius: 8, border: "1px solid var(--line)" }}>
              No tienes cuentas registradas aún. El pago se registrará sin descontar de una cuenta.
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {evaluacion.cuentas.map((c) => {
                const seleccionada = modalPago.cuentaOrigenId === c.id;
                const alcanza = c.suficiente;
                const esSugerida = evaluacion.cuentaSugeridaId === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() =>
                      setModalPago((prev) => ({
                        ...prev,
                        cuentaOrigenId: c.id,
                        metodoPago: prev.metodoPago === "Efectivo" ? "Transferencia" : prev.metodoPago,
                        error: null,
                      }))
                    }
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                      padding: "8px 10px",
                      borderRadius: 8,
                      border: `1.5px solid ${seleccionada ? (alcanza ? "var(--sage)" : "var(--stamp)") : "var(--line)"}`,
                      background: seleccionada ? (alcanza ? "var(--sage-bg)" : "var(--stamp-bg)") : "var(--paper)",
                      cursor: "pointer",
                      textAlign: "left",
                      opacity: !alcanza && !seleccionada ? 0.78 : 1,
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 12.5, fontWeight: 600, color: "var(--ink)", display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                        <span>{c.nombre}</span>
                        {esSugerida && (
                          <span
                            className="despensa-mono"
                            style={{
                              fontSize: 9.5,
                              fontWeight: 700,
                              padding: "1px 6px",
                              borderRadius: 8,
                              background: "var(--sage-bg)",
                              color: "var(--sage)",
                              border: "1px solid var(--sage)",
                            }}
                          >
                            Sugerida
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: 11, color: "var(--ink-soft)" }}>
                        {c.entidadName || "Entidad"} · {c.tipo}
                        {c.numeroCuenta ? ` · ${c.numeroCuenta}` : ""}
                      </div>
                    </div>
                    <div style={{ textAlign: "right", flexShrink: 0 }}>
                      <div className="despensa-mono" style={{ fontSize: 12.5, fontWeight: 700, color: alcanza ? "var(--sage)" : "var(--stamp)" }}>
                        {formatMoney(c.saldoDisponible)}
                      </div>
                      <div style={{ fontSize: 10, fontWeight: 600, color: alcanza ? "var(--sage)" : "var(--stamp)" }}>
                        {alcanza
                          ? (seleccionada && montoNum > 0 ? `Quedará: ${formatMoney(c.saldoDisponible - montoNum)}` : "Fondos suficientes")
                          : `Faltan ${formatMoney(c.faltante)}`}
                      </div>
                    </div>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() =>
                  setModalPago((prev) => ({
                    ...prev,
                    cuentaOrigenId: "__SIN_CUENTA__",
                    metodoPago: "Efectivo",
                    error: null,
                  }))
                }
                style={{
                  padding: "7px 10px",
                  borderRadius: 8,
                  border: `1.5px solid ${modalPago.cuentaOrigenId === "__SIN_CUENTA__" ? "var(--ink)" : "var(--line)"}`,
                  background: modalPago.cuentaOrigenId === "__SIN_CUENTA__" ? "var(--card)" : "transparent",
                  fontSize: 11.5,
                  fontWeight: modalPago.cuentaOrigenId === "__SIN_CUENTA__" ? 600 : 400,
                  color: modalPago.cuentaOrigenId === "__SIN_CUENTA__" ? "var(--ink)" : "var(--ink-soft)",
                  textAlign: "left",
                  cursor: "pointer",
                }}
              >
                Efectivo / Otra fuente externa (sin descontar de mis cuentas)
              </button>
              {sinCuentaElegida && (
                <div style={{ fontSize: 11, color: "var(--ink-soft)", marginTop: 2 }}>
                  Selecciona una cuenta bancaria con fondos o la opción de Efectivo para confirmar el pago.
                </div>
              )}
            </div>
          )}
        </div>

        <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1fr 1.3fr", gap: 8, marginBottom: 12 }}>
          <div>
            <label style={{ display: "block", fontSize: 11, color: "var(--ink-soft)", marginBottom: 3 }}>
              Método de pago
            </label>
            <select
              value={modalPago.metodoPago}
              onChange={(e) => setModalPago((prev) => ({ ...prev, metodoPago: e.target.value }))}
              style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 12.5, background: "var(--card)" }}
            >
              {METODOS_PAGO_PRESTAMO.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </div>
          <div>
            <label style={{ display: "block", fontSize: 11, color: "var(--ink-soft)", marginBottom: 3 }}>
              Nota (opcional)
            </label>
            <input
              placeholder={esMicrocreditoPrestamo(p) ? `Ej. Pago ${nombreCortoPrestamo(p)}` : `Ej. Cuota préstamo ${p.numero}`}
              value={modalPago.nota}
              onChange={(e) => setModalPago((prev) => ({ ...prev, nota: e.target.value }))}
              style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 12.5 }}
            />
          </div>
        </div>

        {(saldoInsuficiente || modalPago.error) && (
          <div style={{ display: "flex", alignItems: "flex-start", gap: 6, background: "var(--stamp-bg)", color: "var(--stamp)", padding: "8px 10px", borderRadius: 8, fontSize: 11.5, marginBottom: 12 }}>
            <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>
              {modalPago.error || `La cuenta "${cuentaSeleccionada.nombre}" tiene ${formatMoney(cuentaSeleccionada.saldoDisponible)} disponibles y necesitas ${formatMoney(montoNum)}. Selecciona otra cuenta con fondos suficientes.`}
            </span>
          </div>
        )}

        <div style={{ display: "flex", gap: 8 }}>
          <button
            type="button"
            disabled={modalPago.guardando}
            onClick={() => setModalPago(null)}
            style={{
              flex: 1,
              padding: "9px 14px",
              fontSize: 12.5,
              fontWeight: 500,
              background: "var(--card)",
              color: "var(--ink-soft)",
              border: "1px solid var(--line)",
              borderRadius: 8,
              cursor: "pointer",
            }}
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={modalPago.guardando || saldoInsuficiente || sinCuentaElegida}
            onClick={onConfirmar}
            style={{
              flex: 2,
              padding: "9px 16px",
              fontSize: 12.5,
              fontWeight: 600,
              background: saldoInsuficiente || sinCuentaElegida ? "var(--line)" : "var(--sage)",
              color: saldoInsuficiente || sinCuentaElegida ? "var(--ink-soft)" : "#fff",
              border: "none",
              borderRadius: 8,
              cursor: modalPago.guardando || saldoInsuficiente || sinCuentaElegida ? "not-allowed" : "pointer",
              opacity: saldoInsuficiente || sinCuentaElegida ? 0.75 : 1,
            }}
          >
            {modalPago.guardando ? "Registrando…" : `Confirmar pago ${montoNum > 0 ? formatMoney(montoNum) : ""}`}
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(content, document.body) : content;
}

function SeccionCuentaDestino({ formState, setFormState, cuentas, entidades, movimientos = [], prestamos = [], esNuevo = true }) {
  const saldosPorCuenta = useMemo(
    () => calcularSaldosCuentas(cuentas, movimientos, prestamos),
    [cuentas, movimientos, prestamos]
  );

  const modo = formState.cuentaDestinoModo || (formState.cuentaDestinoId ? "propia" : "tercero");
  const montoPrestamo = parseFloat(formState.montoAprobado) || 0;
  const cuentaSeleccionada = (cuentas || []).find((c) => c.id === formState.cuentaDestinoId) || null;
  const saldoCuentaSel = cuentaSeleccionada ? (saldosPorCuenta[cuentaSeleccionada.id]?.saldoDisponible || 0) : 0;

  const cambiarModo = (nuevoModo) => {
    setFormState((prev) => ({
      ...prev,
      cuentaDestinoModo: nuevoModo,
      acreditarEnCuenta: nuevoModo === "propia" ? (prev.cuentaDestinoModo !== "propia" ? true : (prev.acreditarEnCuenta ?? true)) : false,
    }));
  };

  const handleSeleccionarCuentaRegistrada = (cuentaId) => {
    if (!cuentaId) {
      setFormState((prev) => ({
        ...prev,
        cuentaDestinoId: "",
        cuentaDestinoNombre: "",
      }));
      return;
    }
    const c = (cuentas || []).find((cta) => cta.id === cuentaId);
    if (c) {
      setFormState((prev) => ({
        ...prev,
        cuentaDestinoModo: "propia",
        cuentaDestinoId: c.id,
        cuentaDestinoNombre: c.nombre || "",
        cuentaDestinoBanco: c.entidadName || prev.cuentaDestinoBanco || "",
        cuentaDestinoNumero: c.numeroCuenta || prev.cuentaDestinoNumero || "",
        cuentaDestinoBeneficiario: c.nombre || prev.cuentaDestinoBeneficiario || "",
        cuentaDestinoTipo: c.tipo ? `Cuenta de ${c.tipo}` : prev.cuentaDestinoTipo || "Cuenta de Ahorros",
        acreditarEnCuenta: prev.cuentaDestinoModo !== "propia" ? true : (prev.acreditarEnCuenta ?? true),
      }));
    }
  };

  return (
    <div
      style={{
        border: "1px solid var(--line)",
        borderRadius: 8,
        padding: "10px 12px",
        marginBottom: 10,
        background: "var(--paper)",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <CreditCard size={14} style={{ color: "var(--ink-soft)" }} />
          <span style={{ fontSize: 12, fontWeight: 600, color: "var(--ink)" }}>
            Cuenta destino del préstamo {esNuevo ? "*" : ""}
          </span>
        </div>
        <div style={{ display: "flex", gap: 4 }}>
          <button
            type="button"
            onClick={() => cambiarModo("propia")}
            style={{
              padding: "3px 9px",
              fontSize: 11,
              fontWeight: 600,
              borderRadius: 6,
              border: `1px solid ${modo === "propia" ? "var(--sage)" : "var(--line)"}`,
              background: modo === "propia" ? "var(--sage-bg)" : "var(--card)",
              color: modo === "propia" ? "var(--sage)" : "var(--ink-soft)",
              cursor: "pointer",
            }}
          >
            Mi cuenta
          </button>
          <button
            type="button"
            onClick={() => cambiarModo("tercero")}
            style={{
              padding: "3px 9px",
              fontSize: 11,
              fontWeight: 600,
              borderRadius: 6,
              border: `1px solid ${modo === "tercero" ? "var(--sage)" : "var(--line)"}`,
              background: modo === "tercero" ? "var(--sage-bg)" : "var(--card)",
              color: modo === "tercero" ? "var(--sage)" : "var(--ink-soft)",
              cursor: "pointer",
            }}
          >
            Cuenta externa / Tercero
          </button>
        </div>
      </div>

      <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1fr 1.3fr", gap: 8, marginBottom: 8 }}>
        <div>
          <label style={{ display: "block", fontSize: 11, color: "var(--ink-soft)", marginBottom: 3 }}>
            Método de desembolso / pago
          </label>
          <select
            value={formState.metodoPago || "Transferencia"}
            onChange={(e) => setFormState((prev) => ({ ...prev, metodoPago: e.target.value }))}
            style={{ width: "100%", padding: "7px 9px", border: "1px solid var(--line)", borderRadius: 7, fontSize: 12.5, background: "var(--card)" }}
          >
            {METODOS_PAGO_PRESTAMO.map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>
        </div>

        <div>
          <label style={{ display: "block", fontSize: 11, color: "var(--ink-soft)", marginBottom: 3 }}>
            {modo === "propia" ? "Cuenta destino donde se deposita *" : "Vincular cuenta registrada (opcional)"}
          </label>
          <select
            value={formState.cuentaDestinoId || ""}
            onChange={(e) => handleSeleccionarCuentaRegistrada(e.target.value)}
            style={{ width: "100%", padding: "7px 9px", border: "1px solid var(--line)", borderRadius: 7, fontSize: 12.5, background: "var(--card)" }}
          >
            <option value="">{modo === "propia" ? "Selecciona tu cuenta (ej. Banco Popular)…" : "Seleccionar cuenta guardada…"}</option>
            {(cuentas || []).map((cta) => {
              const disp = saldosPorCuenta[cta.id]?.saldoDisponible || 0;
              return (
                <option key={cta.id} value={cta.id}>
                  {cta.nombre} · {cta.entidadName || "Banco"} {cta.numeroCuenta ? `(${cta.numeroCuenta})` : ""} — Disp: {formatMoney(disp)}
                </option>
              );
            })}
          </select>
        </div>
      </div>

      {modo === "propia" && (cuentas || []).length === 0 && (
        <div style={{ fontSize: 11.5, color: "var(--stamp)", marginBottom: 6 }}>
          No tienes cuentas registradas todavía. Agrega una en Cuentas o cambia a "Cuenta externa / Tercero".
        </div>
      )}

      {modo === "propia" && cuentaSeleccionada && (
        <div style={{ background: "var(--card)", border: "1px solid var(--line)", borderRadius: 7, padding: "8px 10px", marginBottom: 6 }}>
          <label style={{ display: "flex", alignItems: "flex-start", gap: 8, fontSize: 12, cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={!!formState.acreditarEnCuenta}
              onChange={(e) => setFormState((prev) => ({ ...prev, acreditarEnCuenta: e.target.checked }))}
              style={{ marginTop: 2 }}
            />
            <div>
              <div style={{ fontWeight: 600, color: "var(--ink)" }}>
                Acreditar el monto aprobado ({montoPrestamo > 0 ? formatMoney(montoPrestamo) : "$0.00"}) a "{cuentaSeleccionada.nombre}"
              </div>
              <div style={{ fontSize: 11, color: "var(--ink-soft)", marginTop: 2 }}>
                Saldo disponible actual: <strong className="despensa-mono">{formatMoney(saldoCuentaSel)}</strong>
                {esNuevo && formState.acreditarEnCuenta && montoPrestamo > 0 && (
                  <> → Nuevo saldo disponible: <strong className="despensa-mono" style={{ color: "var(--sage)" }}>{formatMoney(saldoCuentaSel + montoPrestamo)}</strong></>
                )}
                {!esNuevo && (
                  <> · {formState.acreditarEnCuenta ? "El monto del préstamo se sumará al disponible de esta cuenta." : "No se acreditará al disponible de esta cuenta."}</>
                )}
              </div>
            </div>
          </label>
        </div>
      )}

      {(modo === "tercero" || formState.metodoPago === "Transferencia") && (
        <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 4 }}>
          <div style={{ fontSize: 11, color: "var(--ink-soft)", marginBottom: 2 }}>
            {modo === "tercero"
              ? "Datos de la cuenta bancaria destino (obligatorio para emitir con cuenta externa):"
              : "Datos bancarios asociados (se muestran también como referencia para pagos por transferencia):"}
          </div>

          <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <div>
              <label style={{ display: "block", fontSize: 10.5, color: "var(--ink-soft)", marginBottom: 2 }}>
                Entidad Bancaria {modo === "tercero" ? "*" : ""}
              </label>
              <input
                placeholder="Ej. Banco Popular"
                value={formState.cuentaDestinoBanco || ""}
                onChange={(e) => setFormState((prev) => ({ ...prev, cuentaDestinoBanco: e.target.value }))}
                style={{ width: "100%", padding: "6px 8px", border: "1px solid var(--line)", borderRadius: 6, fontSize: 12 }}
              />
            </div>
            <div>
              <label style={{ display: "block", fontSize: 10.5, color: "var(--ink-soft)", marginBottom: 2 }}>
                Tipo de producto
              </label>
              <select
                value={formState.cuentaDestinoTipo || TIPOS_CUENTA_DESTINO[0]}
                onChange={(e) => setFormState((prev) => ({ ...prev, cuentaDestinoTipo: e.target.value }))}
                style={{ width: "100%", padding: "6px 8px", border: "1px solid var(--line)", borderRadius: 6, fontSize: 12, background: "var(--card)" }}
              >
                {TIPOS_CUENTA_DESTINO.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1fr 1.2fr", gap: 8 }}>
            <div>
              <label style={{ display: "block", fontSize: 10.5, color: "var(--ink-soft)", marginBottom: 2 }}>
                Número de cuenta / producto {modo === "tercero" ? "*" : ""}
              </label>
              <input
                className="despensa-mono"
                placeholder="Ej. 0002804611"
                value={formState.cuentaDestinoNumero || ""}
                onChange={(e) => setFormState((prev) => ({ ...prev, cuentaDestinoNumero: e.target.value }))}
                style={{ width: "100%", padding: "6px 8px", border: "1px solid var(--line)", borderRadius: 6, fontSize: 12, fontWeight: 600 }}
              />
            </div>
            <div>
              <label style={{ display: "block", fontSize: 10.5, color: "var(--ink-soft)", marginBottom: 2 }}>
                Nombre del beneficiario
              </label>
              <input
                placeholder="Ej. Nombre del titular"
                value={formState.cuentaDestinoBeneficiario || ""}
                onChange={(e) => setFormState((prev) => ({ ...prev, cuentaDestinoBeneficiario: e.target.value }))}
                style={{ width: "100%", padding: "6px 8px", border: "1px solid var(--line)", borderRadius: 6, fontSize: 12 }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Field({ label, value }) {
  return (
    <div>
      <div style={{ fontSize: 10, color: "var(--ink-soft)", textTransform: "uppercase", letterSpacing: "0.03em" }}>{label}</div>
      <div className="despensa-mono" style={{ fontSize: 13, marginTop: 2 }}>{value}</div>
    </div>
  );
}

function HistorialCuotasPagadas({ prestamo, movimientos }) {
  const [abierto, setAbierto] = useState(false);
  const totalCuotasPlan = prestamo?.frecuenciaCuota === "Personalizado"
    ? (prestamo.cuotasPersonalizadas || []).length
    : prestamo?.plazo
    ? (prestamo.plazoUnidad === "años" ? (Number(prestamo.plazo) || 0) * 12 : Number(prestamo.plazo) || 0)
    : null;

  const pagos = useMemo(() => {
    // Obtenemos los pagos ordenados cronológicamente (más antiguo primero) para numerar solo las cuotas regulares
    const pagosCronologicos = (movimientos || [])
      .filter((m) => m.category === "Pago de préstamo" && (m.prestamoId === prestamo.id || (m.prestamoNumero && prestamo.numero && m.prestamoNumero === prestamo.numero)))
      .sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")) || String(a.createdAt || "").localeCompare(String(b.createdAt || "")));

    let numCuota = 0;
    const mapeados = pagosCronologicos.map((p) => {
      if (p.esAbonoCapital === true) {
        return { ...p, numeroCuota: null, totalCuotasPlan };
      }
      numCuota += 1;
      return {
        ...p,
        numeroCuota: numCuota,
        totalCuotasPlan,
      };
    });

    // Mostramos el listado ordenado del más reciente al más antiguo
    return mapeados.reverse();
  }, [movimientos, prestamo, totalCuotasPlan]);

  const cantidadCuotasPagadas = useMemo(
    () => pagos.filter((p) => p.esAbonoCapital !== true).length,
    [pagos]
  );
  const cuotasPendientes = totalCuotasPlan != null ? Math.max(0, totalCuotasPlan - cantidadCuotasPagadas) : null;

  return (
    <div style={{ borderTop: "1px solid var(--line-soft)", paddingTop: 7 }}>
      <button
        type="button"
        onClick={() => setAbierto((value) => !value)}
        style={{ display: "flex", alignItems: "center", gap: 6, padding: 0, border: "none", background: "transparent", color: "var(--sage)", fontSize: 11.5, cursor: "pointer" }}
      >
        <Check size={12} />
        {prestamo.estado === "Pagado" ? (
          <>Cuotas saldadas ({cantidadCuotasPagadas}{totalCuotasPlan ? ` de ${totalCuotasPlan}` : ""})</>
        ) : totalCuotasPlan ? (
          <>
            Cuotas pagadas ({cantidadCuotasPagadas} de {totalCuotasPlan} · quedan <strong style={{ color: cuotasPendientes > 0 ? "var(--stamp)" : "var(--sage)" }}>{cuotasPendientes}</strong>)
          </>
        ) : (
          <>Cuotas pagadas ({cantidadCuotasPagadas})</>
        )}
        {abierto ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
      </button>
      {abierto && (
        pagos.length ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 5, marginTop: 8 }}>
            {pagos.map((pago) => (
              <div key={pago.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, padding: "6px 8px", borderRadius: 6, background: "var(--card)", fontSize: 11.5 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                  <span
                    className="despensa-mono"
                    style={{
                      fontSize: 10.5,
                      fontWeight: 700,
                      padding: "1px 6px",
                      borderRadius: 6,
                      background: pago.esAbonoCapital ? "rgba(16, 185, 129, 0.2)" : "var(--sage-bg)",
                      color: "var(--sage)",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {pago.esAbonoCapital
                      ? "Abono capital"
                      : `Cuota #${pago.numeroCuota}${pago.totalCuotasPlan ? ` de ${pago.totalCuotasPlan}` : ""}`}
                  </span>
                  <span style={{ color: "var(--ink-soft)", textOverflow: "ellipsis", overflow: "hidden", whiteSpace: "nowrap" }}>
                    {formatDateDisplay(pago.date) || "Fecha no disponible"}
                    {pago.metodoPago ? ` · ${pago.metodoPago}` : ""}
                    {pago.cuentaOrigenNombre ? ` · Desde: ${pago.cuentaOrigenNombre}` : ""}
                  </span>
                </div>
                <strong className="despensa-mono" style={{ color: "var(--sage)", whiteSpace: "nowrap" }}>{formatMoney(Number(pago.amount) || 0)}</strong>
              </div>
            ))}
          </div>
        ) : (
          <div style={{ marginTop: 7, fontSize: 11, color: "var(--ink-soft)" }}>Aún no hay cuotas registradas como pagadas.</div>
        )
      )}
    </div>
  );
}

function EstadoBadge({ estado, onChange }) {
  const colors = {
    Activo: { bg: "var(--sage-bg)", color: "var(--sage)" },
    Pagado: { bg: "var(--line-soft)", color: "var(--ink-soft)" },
    "En mora": { bg: "var(--stamp-bg)", color: "var(--stamp)" },
  };
  const c = colors[estado] || colors.Activo;
  return (
    <select
      value={estado}
      onChange={(e) => onChange(e.target.value)}
      style={{
        fontSize: 11,
        fontWeight: 500,
        padding: "2px 6px",
        borderRadius: 20,
        border: "none",
        background: c.bg,
        color: c.color,
        cursor: "pointer",
      }}
    >
      {ESTADOS.map((e) => (
        <option key={e} value={e}>{e}</option>
      ))}
    </select>
  );
}

function SummaryCard({ label, value, mono, color, tooltip, tooltipFormula }) {
  const card = (
    <div style={{ background: "var(--card)", border: "1px solid var(--line)", borderRadius: 10, padding: "8px 10px", minWidth: 0, cursor: tooltip ? "help" : "default" }}>
      <div style={{ fontSize: 10, color: "var(--ink-soft)", marginBottom: 2, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
        <span className={tooltip ? "despensa-concept-hint" : undefined}>{label}</span>
      </div>
      <div
        className={mono ? "despensa-mono" : "despensa-tab-font"}
        style={{ fontSize: "clamp(11px, 2.2vw, 15px)", fontWeight: 600, color: color || "var(--ink)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}
      >
        {value}
      </div>
    </div>
  );
  if (!tooltip) return card;
  return (
    <AppTooltip as="div" fullWidth title={label} content={tooltip} formula={tooltipFormula} placement="top">
      {card}
    </AppTooltip>
  );
}
