import React, { useMemo, useState, useEffect, useRef } from "react";
import { Landmark, PiggyBank, AlertTriangle, ChevronDown, ChevronUp, ChevronLeft, ChevronRight, Calendar as CalendarIcon, ClipboardList as ClipboardListIcon, Palmtree as PalmtreeIcon, HandCoins as HandCoinsIcon, ScrollText as ScrollTextIcon, CreditCard, Lock, FileText, Fuel, SquareParking, UtensilsCrossed, Coffee, Dumbbell, Church, Wrench, Car, Scissors, HeartPulse, Stethoscope, Pill, Repeat, Wifi, Home, ShoppingBag, Shirt, GraduationCap, Baby, Dog, Gift, Plane, Bus, Music, Film, Gamepad2, BookOpen, Receipt, Sliders, PieChart, Sparkles, Heart, Users, Share2, Eye, X, WashingMachine, Refrigerator, Tv, Fan, Flame, Zap, Wallet, Shield } from "lucide-react";
import { obtenerCuotasSeguroActivas, periodoDeFechaCuota } from "../lib/seguroCuotas";
import {
  setPresupuestoCelda,
  watchPagoRapido,
  watchMetodologiaPresupuestoConfig,
  watchPresupuestoCompartido,
  watchCategoriasCompartidas,
  setPresupuestoCeldaCompartida,
  watchEstadoPresupuestoCompartido,
  setPrestamoPresupuestoCelda,
  quitarPrestamoPresupuestoCelda,
  setContratoPresupuestoCelda,
  quitarContratoPresupuestoCelda,
  setTarjetaPresupuestoCelda,
  quitarTarjetaPresupuestoCelda,
} from "../lib/db";
import { calcularResumenQuincena } from "../lib/quincenaResumen";
import { contratoActivoEnMes, calcularQuincenaEfectivaContrato } from "./Contratos.jsx";
import { ingresoMensualNeto } from "../lib/deduccionesLey";
import { consumoPresupuesto } from "../lib/presupuestoConsumo";
import { esCategoriaNoEsencial } from "../lib/noEsenciales";
import { periodoActualConfigurado, periodoAdyacenteConfigurado, rangoFechasQuincenaConfigurado, clasificarFecha } from "../lib/quincenaConfig";
import { iconoParaCategoria } from "../lib/categoriaIconos";
import { AppTooltip, InfoTooltip } from "./AppTooltip.jsx";
import { abreviarNombreCategoria } from "../lib/categoriaAbreviatura";
import { METODOLOGIAS } from "../lib/metodologiaPresupuesto";
import MetodologiaPresupuestoModal from "./MetodologiaPresupuestoModal.jsx";
import ModalCompartirPresupuesto from "./ModalCompartirPresupuesto.jsx";
import ModalResumenGastosNoPresupuestados from "./ModalResumenGastosNoPresupuestados.jsx";
import { obtenerGastosNoPresupuestados } from "../lib/gastosNoPresupuestados";
import ModalDesgloseIngresosAnual from "./ModalDesgloseIngresosAnual.jsx";
import SegmentadorExtraordinario from "./SegmentadorExtraordinario.jsx";
import { esCuotaDivididaEnMes, describirEscenarioDivision, estaPrestamoQuincenalActivoEnPeriodo } from "../lib/prestamoDivision";
import { calcularPresupuestoIngresosAnual } from "../lib/presupuestoIngreso";
import { esMovimientoConsumoTarjeta, fechaPagoEfectivaMovimientoTarjeta } from "../lib/tarjetaCiclos";
import {
  CATEGORIA_ORDEN_SUPERMERCADO,
  esOrdenCompraVisibleEnPresupuesto,
  totalEstimadoOrdenCompra,
  periodoProximoOrdenCompra,
  resolverTiendaOrdenCompra,
} from "../lib/ordenesPresupuesto";
import { inferirCategoriaSuperior, iconoParaCategoriaSuperior } from "../lib/categoriaSuperior";
import { IconoSuperior } from "./CategoriaGasto.jsx";
import { calcularCompromisoPrestamosEndeudamiento, esMicrocreditoPrestamo, pagadoDePrestamo } from "../lib/endeudamiento";
import { calcularSaldoPendientePrestamo } from "../lib/cuentasSaldo";
import PresupuestoPorMesChart, { PRESUPUESTO_LINE_COLORS } from "./PresupuestoPorMesChart.jsx";
import PresupuestoMovil from "./PresupuestoMovil.jsx";
import EntidadLogoBadge from "./EntidadLogoBadge.jsx";

const MESES = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
const QUINCENAS = ["Q1", "Q2"];

const CONFIG_TRIMESTRES = [
  {
    trimestre: "T1",
    label: "1er Trimestre",
    periodo: "Ene - Mar",
    color: "#0284c7", // Azul / Celeste
    bordeColor: "#0284c7",
    bgSoft: "rgba(2, 132, 199, 0.07)",
    headerBg: "rgba(2, 132, 199, 0.12)",
    meses: [0, 1, 2],
  },
  {
    trimestre: "T2",
    label: "2do Trimestre",
    periodo: "Abr - Jun",
    color: "#059669", // Esmeralda / Verde
    bordeColor: "#059669",
    bgSoft: "rgba(5, 150, 105, 0.07)",
    headerBg: "rgba(5, 150, 105, 0.12)",
    meses: [3, 4, 5],
  },
  {
    trimestre: "T3",
    label: "3er Trimestre",
    periodo: "Jul - Sep",
    color: "#d97706", // Ámbar / Naranja
    bordeColor: "#d97706",
    bgSoft: "rgba(217, 119, 6, 0.07)",
    headerBg: "rgba(217, 119, 6, 0.12)",
    meses: [6, 7, 8],
  },
  {
    trimestre: "T4",
    label: "4to Trimestre",
    periodo: "Oct - Dic",
    color: "#7c3aed", // Púrpura / Violeta
    bordeColor: "#7c3aed",
    bgSoft: "rgba(124, 58, 237, 0.07)",
    headerBg: "rgba(124, 58, 237, 0.12)",
    meses: [9, 10, 11],
  },
];

function obtenerTrimestreMes(mesIndex) {
  const qIdx = Math.floor(mesIndex / 3);
  return CONFIG_TRIMESTRES[Math.min(Math.max(qIdx, 0), 3)];
}

function CeldaPresupuestoInput({
  val,
  montoEvento,
  bloqueada,
  tooltipTexto,
  savingKey,
  cellKey,
  cellStyle,
  nota,
  onSave,
}) {
  const [isFocused, setIsFocused] = useState(false);
  const [textValue, setTextValue] = useState("");

  const formatConComa = (v) => {
    if (v == null || v === "" || isNaN(Number(v))) return "";
    const n = Number(v);
    if (n === 0) return "";
    return n.toLocaleString("en-US");
  };

  useEffect(() => {
    if (!isFocused) {
      setTextValue(val != null && val > 0 ? formatConComa(val) : "");
    }
  }, [val, isFocused]);

  const handleFocus = () => {
    setIsFocused(true);
    // Al entrar al campo: mostrar únicamente el número plano sin comas para edición fluida
    setTextValue(val != null && val > 0 ? String(val) : "");
  };

  const handleChange = (e) => {
    const raw = e.target.value;
    // Permitir dígitos, comas de miles y punto decimal opcional
    if (/^[0-9,]*\.?[0-9]*$/.test(raw) || raw === "") {
      setTextValue(raw);
    }
  };

  const handleBlur = () => {
    setIsFocused(false);
    const cleanNumStr = textValue.replace(/,/g, "").trim();
    const num = parseFloat(cleanNumStr);
    const validNum = Number.isFinite(num) && num > 0 ? num : 0;
    setTextValue(validNum > 0 ? formatConComa(validNum) : "");
    if (validNum !== (val || 0)) {
      onSave(validNum);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter") {
      e.target.blur();
    }
  };

  return (
    <input
      type="text"
      inputMode="decimal"
      value={textValue}
      onClick={(e) => e.stopPropagation()}
      onFocus={handleFocus}
      onChange={handleChange}
      onBlur={handleBlur}
      onKeyDown={handleKeyDown}
      placeholder={montoEvento > 0 ? Math.round(montoEvento).toLocaleString("en-US") : "—"}
      readOnly={bloqueada}
      title={tooltipTexto}
      style={{
        ...cellStyle,
        position: "relative",
        zIndex: 1,
        opacity: savingKey === cellKey ? 0.5 : 1,
        background: bloqueada ? "var(--line-soft)" : nota ? "var(--sage-bg)" : cellStyle.background,
        cursor: bloqueada ? "not-allowed" : "text",
        fontFamily: "var(--font-mono, monospace)",
        textAlign: "right",
      }}
    />
  );
}

const FRECUENCIA_FACTOR = { Semanal: 52 / 12, Quincenal: 2, Mensual: 1, Anual: 1 / 12, Único: 0 };
const TIPOS_CUENTA_AHORRO = ["Ahorro", "Inversión", "Corretaje"];
const ICONOS_CATEGORIA = {
  fuel: Fuel, parking: SquareParking, utensils: UtensilsCrossed, coffee: Coffee, dumbbell: Dumbbell,
  church: Church, wrench: Wrench, car: Car, landmark: Landmark, scissors: Scissors, heartpulse: HeartPulse,
  stethoscope: Stethoscope, pill: Pill, repeat: Repeat, creditcard: CreditCard, wifi: Wifi, home: Home,
  shoppingbag: ShoppingBag, shirt: Shirt, graduationcap: GraduationCap, baby: Baby, dog: Dog, gift: Gift,
  plane: Plane, bus: Bus, music: Music, film: Film, gamepad: Gamepad2, book: BookOpen, receipt: Receipt,
  washingmachine: WashingMachine, refrigerator: Refrigerator, tv: Tv, fan: Fan, flame: Flame, zap: Zap,
};

const COL_CATEGORIA_WIDTH = 215;

function MiniSwitch({ checked, onChange, title }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={(e) => {
        e.stopPropagation();
        onChange(!checked);
      }}
      title={title || (checked ? "Desactivar de la emulación de presupuesto" : "Activar en el presupuesto")}
      style={{
        width: 24,
        height: 13,
        borderRadius: 7,
        border: "none",
        background: checked ? "var(--sage)" : "rgba(148, 163, 184, 0.35)",
        position: "relative",
        cursor: "pointer",
        padding: 0,
        flexShrink: 0,
        transition: "background 0.18s ease",
        marginRight: 6,
        outline: "none",
        display: "inline-block",
        verticalAlign: "middle",
      }}
    >
      <span
        style={{
          position: "absolute",
          top: 1.5,
          left: checked ? 12 : 1.5,
          width: 10,
          height: 10,
          borderRadius: "50%",
          background: "#ffffff",
          boxShadow: "0 1px 2px rgba(0,0,0,0.35)",
          transition: "left 0.18s ease",
        }}
      />
    </button>
  );
}

function ModalConfigurarAnioEmulacion({
  modalConfig,
  onClose,
  yearActual,
  onAplicar,
}) {
  if (!modalConfig) return null;
  const { key, titulo, desactivada, subtitulo } = modalConfig;
  const [desactivar, setDesactivar] = useState(desactivada);
  const [modo, setModo] = useState("a_partir_de");
  const [anioObjetivo, setAnioObjetivo] = useState(Math.max(yearActual + 1, 2027));

  const handleGuardar = () => {
    onAplicar(key, desactivar, modo, anioObjetivo);
    onClose();
  };

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1000,
        background: "rgba(0, 0, 0, 0.72)",
        backdropFilter: "blur(4px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        style={{
          background: "var(--card)",
          borderRadius: 14,
          border: "1px solid var(--line)",
          maxWidth: 460,
          width: "100%",
          display: "flex",
          flexDirection: "column",
          boxShadow: "0 20px 40px rgba(0,0,0,0.45)",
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
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Sliders size={18} style={{ color: "#8b5cf6" }} />
            <div>
              <div style={{ fontSize: 14, fontWeight: 700, color: "var(--ink)" }}>
                Simulación de presupuesto por año
              </div>
              <div style={{ fontSize: 11, color: "var(--ink-soft)" }}>
                {titulo} {subtitulo ? `· ${subtitulo}` : ""}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{ background: "transparent", border: "none", color: "var(--ink-soft)", cursor: "pointer", padding: 4 }}
          >
            <X size={18} />
          </button>
        </div>

        <div style={{ padding: 16 }}>
          {/* Switch activo / desactivado */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "10px 12px",
              borderRadius: 8,
              background: desactivar ? "rgba(239, 68, 68, 0.08)" : "rgba(16, 185, 129, 0.08)",
              border: `1px solid ${desactivar ? "rgba(239, 68, 68, 0.25)" : "rgba(16, 185, 129, 0.25)"}`,
              marginBottom: 14,
            }}
          >
            <div>
              <div style={{ fontSize: 13, fontWeight: 600, color: "var(--ink)" }}>
                {desactivar ? "Desactivar de la simulación (Gasto $0)" : "Presupuestar normalmente (Activo)"}
              </div>
              <div style={{ fontSize: 11, color: "var(--ink-soft)" }}>
                {desactivar
                  ? "Emulará que este gasto ya fue saldado o eliminado"
                  : "Se mantendrá incluido en los totales del presupuesto"}
              </div>
            </div>
            <MiniSwitch
              checked={!desactivar}
              onChange={(val) => setDesactivar(!val)}
              title={desactivar ? "Marcar como activo" : "Marcar como desactivado"}
            />
          </div>

          <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "var(--ink-soft)", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: 6 }}>
            ¿En qué año del presupuesto aplicar?
          </label>

          <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 12 }}>
            <label
              style={{
                display: "flex",
                alignItems: "flex-start",
                gap: 8,
                padding: "8px 10px",
                borderRadius: 8,
                border: `1px solid ${modo === "a_partir_de" ? "#8b5cf6" : "var(--line)"}`,
                background: modo === "a_partir_de" ? "rgba(139, 92, 246, 0.1)" : "var(--paper)",
                cursor: "pointer",
                fontSize: 12,
              }}
            >
              <input
                type="radio"
                name="modoEmulacionAnio"
                checked={modo === "a_partir_de"}
                onChange={() => setModo("a_partir_de")}
                style={{ marginTop: 2 }}
              />
              <div>
                <strong style={{ color: "var(--ink)" }}>A partir del 2do año ({anioObjetivo} en adelante)</strong>
                <div style={{ fontSize: 11, color: "var(--ink-soft)", marginTop: 2 }}>
                  Mantiene el curso de este año ({yearActual}) intacto con su presupuesto regular, y varía a partir de {anioObjetivo} (ej. para simular saldar una deuda este año).
                </div>
              </div>
            </label>

            <label
              style={{
                display: "flex",
                alignItems: "flex-start",
                gap: 8,
                padding: "8px 10px",
                borderRadius: 8,
                border: `1px solid ${modo === "este_anio" ? "#8b5cf6" : "var(--line)"}`,
                background: modo === "este_anio" ? "rgba(139, 92, 246, 0.1)" : "var(--paper)",
                cursor: "pointer",
                fontSize: 12,
              }}
            >
              <input
                type="radio"
                name="modoEmulacionAnio"
                checked={modo === "este_anio"}
                onChange={() => setModo("este_anio")}
                style={{ marginTop: 2 }}
              />
              <div>
                <strong style={{ color: "var(--ink)" }}>Solo en este año ({yearActual})</strong>
                <div style={{ fontSize: 11, color: "var(--ink-soft)", marginTop: 2 }}>
                  Aplica la simulación únicamente a {yearActual}; los otros años mantienen su curso independiente.
                </div>
              </div>
            </label>

            <label
              style={{
                display: "flex",
                alignItems: "flex-start",
                gap: 8,
                padding: "8px 10px",
                borderRadius: 8,
                border: `1px solid ${modo === "todos" ? "#8b5cf6" : "var(--line)"}`,
                background: modo === "todos" ? "rgba(139, 92, 246, 0.1)" : "var(--paper)",
                cursor: "pointer",
                fontSize: 12,
              }}
            >
              <input
                type="radio"
                name="modoEmulacionAnio"
                checked={modo === "todos"}
                onChange={() => setModo("todos")}
                style={{ marginTop: 2 }}
              />
              <div>
                <strong style={{ color: "var(--ink)" }}>En todos los años (2026, 2027, etc.)</strong>
                <div style={{ fontSize: 11, color: "var(--ink-soft)", marginTop: 2 }}>
                  Aplica para cualquier año en el que se visualice el presupuesto.
                </div>
              </div>
            </label>
          </div>

          {modo === "a_partir_de" && (
            <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 10px", borderRadius: 8, background: "var(--paper)", border: "1px solid var(--line)", marginBottom: 8 }}>
              <span style={{ fontSize: 11.5, color: "var(--ink)", fontWeight: 600 }}>Año a partir del cual varía:</span>
              <select
                value={anioObjetivo}
                onChange={(e) => setAnioObjetivo(Number(e.target.value))}
                style={{ padding: "4px 8px", borderRadius: 6, border: "1px solid var(--line)", background: "var(--card)", color: "var(--ink)", fontSize: 12, fontWeight: 700 }}
              >
                {[2026, 2027, 2028, 2029, 2030].map((y) => (
                  <option key={y} value={y}>{y}</option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 8, padding: "12px 16px", borderTop: "1px solid var(--line-soft)", background: "var(--paper)" }}>
          <button
            type="button"
            onClick={onClose}
            style={{ padding: "7px 14px", borderRadius: 7, background: "transparent", border: "1px solid var(--line)", color: "var(--ink-soft)", fontSize: 12.5, cursor: "pointer" }}
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleGuardar}
            style={{ padding: "7px 16px", borderRadius: 7, background: "#8b5cf6", border: "none", color: "#fff", fontSize: 12.5, fontWeight: 600, cursor: "pointer" }}
          >
            Guardar simulación
          </button>
        </div>
      </div>
    </div>
  );
}

function formatMoney(n) {
  const v = Number.isFinite(n) ? n : 0;
  if (v === 0) return "";
  return v.toLocaleString("es", { minimumFractionDigits: 0, maximumFractionDigits: 0 });
}

// Calcula, para un préstamo dado, qué monto (cuota) le corresponde a un mes/quincena
// específico del año mostrado, basándose en su fecha de inicio y plazo.
function celdaPrestamo(prestamo, year, mes) {
  if (!prestamo || !prestamo.fechaInicio || typeof prestamo.fechaInicio !== "string" || !prestamo.cuota) return { activo: false, quincena: null };
  const parts = prestamo.fechaInicio.split("-").map(Number);
  if (parts.length < 2 || isNaN(parts[0]) || isNaN(parts[1])) return { activo: false, quincena: null };
  const [sy, sm, sd] = parts;
  const mesesTotales = prestamo.plazoUnidad === "años" ? (prestamo.plazo || 0) * 12 : prestamo.plazo || 0;
  if (!mesesTotales) return { activo: false, quincena: null };
  const offset = (year - sy) * 12 + (mes - sm);
  const activo = offset >= 0 && offset < mesesTotales;
  const quincena = sd && sd >= 15 ? "Q2" : "Q1";
  return { activo, quincena };
}

// Calcula, para una meta de ahorro dada, cuánto le corresponde aportar en un mes
// específico. Si es por porcentaje de ingreso, es un monto fijo recurrente todos los
// meses. Si es una meta con monto y fecha objetivo, reparte lo que falta entre los
// meses que quedan desde hoy hasta esa fecha.
function celdaMeta(meta, year, mes, { ingresoMensual, aportadoPorCuenta }) {
  if (!meta || meta.estado !== "Activa") return { activo: false, monto: 0 };

  if (meta.tipoMeta === "Porcentaje de ingreso") {
    if (!meta.porcentaje || !ingresoMensual) return { activo: false, monto: 0 };
    return { activo: true, monto: ingresoMensual * (meta.porcentaje / 100) };
  }

  if (!meta.montoObjetivo || !meta.fechaObjetivo || typeof meta.fechaObjetivo !== "string") return { activo: false, monto: 0 };
  const parts = meta.fechaObjetivo.split("-").map(Number);
  if (parts.length < 2 || isNaN(parts[0]) || isNaN(parts[1])) return { activo: false, monto: 0 };
  const [ey, em] = parts;

  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  const mesesRestantes = (ey - currentYear) * 12 + (em - currentMonth);
  if (mesesRestantes < 0) return { activo: false, monto: 0 };

  const aportado = meta.cuentaId ? aportadoPorCuenta?.[meta.cuentaId] || 0 : 0;
  const faltante = Math.max(meta.montoObjetivo - aportado, 0);
  const montoMensual = faltante / Math.max(mesesRestantes + 1, 1);

  const offsetDesdeHoy = (year - currentYear) * 12 + (mes - currentMonth);
  const offsetHastaMeta = (ey - year) * 12 + (em - mes);
  const activo = offsetDesdeHoy >= 0 && offsetHastaMeta >= 0;
  return { activo, monto: montoMensual };
}

// Calcula, para un evento del calendario vinculado a una categoría de gasto, en
// qué mes/quincena cae según su fecha exacta y la configuración de días de cobro.
function celdaEvento(evento, year, mes, diasCobro) {
  if (!evento || !evento.fecha || typeof evento.fecha !== "string") return { activo: false, quincena: null };
  try {
    const info = clasificarFecha(evento.fecha, diasCobro);
    if (!info) return { activo: false, quincena: null };
    return { activo: info.year === year && info.month === mes, quincena: info.quincena };
  } catch {
    return { activo: false, quincena: null };
  }
}

// Igual que celdaEvento, pero para una orden de compra usando su fecha planeada
// de compra (no la fecha en que se creó la orden).
function celdaOrdenCompra(orden, year, mes) {
  if (!orden || !orden.fechaPlaneada || typeof orden.fechaPlaneada !== "string") return { activo: false, quincena: null };
  const parts = orden.fechaPlaneada.split("-").map(Number);
  if (parts.length < 2 || isNaN(parts[0]) || isNaN(parts[1])) return { activo: false, quincena: null };
  const [oy, om, od] = parts;
  const activo = oy === year && om === mes;
  const quincena = od && od >= 15 ? "Q2" : "Q1";
  return { activo, quincena };
}

// Igual que las anteriores, pero para un periodo de vacaciones, usando su
// fecha de inicio como referencia.
function celdaVacacion(vacacion, year, mes) {
  if (!vacacion || !vacacion.fechaInicio || typeof vacacion.fechaInicio !== "string") return { activo: false, quincena: null };
  const parts = vacacion.fechaInicio.split("-").map(Number);
  if (parts.length < 2 || isNaN(parts[0]) || isNaN(parts[1])) return { activo: false, quincena: null };
  const [vy, vm, vd] = parts;
  const activo = vy === year && vm === mes;
  const quincena = vd && vd >= 15 ? "Q2" : "Q1";
  return { activo, quincena };
}

function celdaRenovacion(renovacion, year, mes) {
  if (!renovacion || !renovacion.fechaInicio || typeof renovacion.fechaInicio !== "string") return { activo: false, quincena: null };
  const parts = renovacion.fechaInicio.split("-").map(Number);
  if (parts.length < 2 || isNaN(parts[0]) || isNaN(parts[1])) return { activo: false, quincena: null };
  const [ry, rm, rd] = parts;
  const activo = ry === year && rm === mes;
  const quincena = rd && rd >= 15 ? "Q2" : "Q1";
  return { activo, quincena };
}

function totalItemsOrden(orden) {
  if (!orden || !Array.isArray(orden.items)) return 0;
  return orden.items.reduce((s, it) => s + (Number(it?.precioUnitario) || 0) * (Number(it?.cantidad) || 0), 0);
}

export default function PresupuestoAnual({
  presupuesto = {},
  categoriasPersonalizadas = [],
  year = new Date().getFullYear(),
  prestamos = [],
  metasAhorro = [],
  fuentesIngreso = [],
  ingresosPuntuales = [],
  ingresosReportados = [],
  asignacionesExtraordinarias = [],
  cuentas = [],
  movimientos = [],
  eventos = [],
  ordenesCompra = [],
  products = [],
  vacaciones = [],
  diezmoConfig = {},
  tarjetas = [],
  tipoCambio = null,
  ahorroConfig = {},
  onChangeYear,
  renovaciones = [],
  seguros = [],
  diasCobro = [15, 30],
  puntosHistorial = [],
  entidades = [],
  contratos = [],
  planActual = null,
  duoInfo = null,
  isOwner = false,
  user = null,
  usuariosRegistrados = [],
  abrirModalMetodologia = false,
  onCloseModalMetodologia,
  onAbrirPlanes,
  onOpenChecklist,
  onOpenOrden,
}) {
  const [configMetodologia, setConfigMetodologia] = useState({ metodologia: "50-30-20", pilares: {}, customPct: { necesidad: 50, deseo: 30, ahorro: 20 } });
  const [modalMetodologiaAbierto, setModalMetodologiaAbierto] = useState(false);
  const [modalCompartirAbierto, setModalCompartirAbierto] = useState(false);
  const [panelSegmentadorAbierto, setPanelSegmentadorAbierto] = useState(false);
  const [quincenaSegmentoFocus, setQuincenaSegmentoFocus] = useState(null);
  const segmentadorPresupuestoRef = useRef(null);
  const [panelSuperiorAbierto, setPanelSuperiorAbierto] = useState(() => {
    try {
      return localStorage.getItem("smart-finance-presupuesto-panel-superior") === "abierto";
    } catch {
      return false;
    }
  });
  const [esMovil, setEsMovil] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia("(max-width: 768px)").matches : false
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(max-width: 768px)");
    const onChange = (e) => setEsMovil(e.matches);
    setEsMovil(mq.matches);
    if (mq.addEventListener) {
      mq.addEventListener("change", onChange);
      return () => mq.removeEventListener("change", onChange);
    }
    mq.addListener(onChange);
    return () => mq.removeListener(onChange);
  }, []);

  const abrirDistribucionQuincena = (mes = null, q = null) => {
    if (mes && q) {
      setQuincenaSegmentoFocus(`${mes}-${q}`);
    }
    setPanelSegmentadorAbierto(true);
    setTimeout(() => {
      segmentadorPresupuestoRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 60);
  };

  const togglePanelSuperior = () => {
    setPanelSuperiorAbierto((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("smart-finance-presupuesto-panel-superior", next ? "abierto" : "cerrado");
      } catch (e) {}
      return next;
    });
  };

  // Gestión de Presupuesto Compartido (Plan Dúo <-> Plan Individual)
  const [infoCompartido, setInfoCompartido] = useState(null);
  const [presupuestoCompartido, setPresupuestoCompartido] = useState(null);
  const [categoriasCompartidas, setCategoriasCompartidas] = useState(null);
  const [vistaPresupuesto, setVistaPresupuesto] = useState(() => {
    try {
      return localStorage.getItem(`smart-finance-vista-presupuesto-${user?.uid}`) || "personal";
    } catch {
      return "personal";
    }
  });

  useEffect(() => {
    if (!user) return;
    const unsub = watchEstadoPresupuestoCompartido(user, (info) => {
      setInfoCompartido(info);
      if (info?.tieneAcceso) {
        try {
          const pref = localStorage.getItem(`smart-finance-vista-presupuesto-${user.uid}`);
          if (pref) {
            setVistaPresupuesto(pref);
          } else {
            setVistaPresupuesto("compartido");
          }
        } catch (e) {}
      }
    });
    return () => unsub && unsub();
  }, [user]);

  useEffect(() => {
    if (!infoCompartido?.tieneAcceso || !infoCompartido?.titularEmail) {
      setPresupuestoCompartido(null);
      setCategoriasCompartidas(null);
      return;
    }
    const unsubP = watchPresupuestoCompartido(
      year,
      infoCompartido.titularEmail,
      infoCompartido.titularUid,
      setPresupuestoCompartido
    );
    const unsubC = watchCategoriasCompartidas(
      infoCompartido.titularEmail,
      infoCompartido.titularUid,
      setCategoriasCompartidas
    );
    return () => {
      unsubP && unsubP();
      unsubC && unsubC();
    };
  }, [infoCompartido?.titularEmail, infoCompartido?.titularUid, year]);

  const esTitularPropio =
    isOwner ||
    Boolean(
      infoCompartido?.titularEmail &&
        user?.email &&
        infoCompartido.titularEmail.toLowerCase().trim() === user.email.toLowerCase().trim()
    );
  const esVistaCompartida = vistaPresupuesto === "compartido" && Boolean(infoCompartido?.tieneAcceso) && !esTitularPropio;
  const presupuestoEfectivo = (esVistaCompartida && presupuestoCompartido) ? presupuestoCompartido : (presupuesto || {});
  const categoriasPersonalizadasEfectivas = (esVistaCompartida && categoriasCompartidas && categoriasCompartidas.length > 0)
    ? categoriasCompartidas
    : categoriasPersonalizadas;

  const [modalNoPresupuestadosAbierto, setModalNoPresupuestadosAbierto] = useState(false);
  const [modalDesgloseIngresosAbierto, setModalDesgloseIngresosAbierto] = useState(false);
  const periodoActualConfig = useMemo(() => periodoActualConfigurado(diasCobro), [diasCobro]);

  const presupuestoIngresosAnual = useMemo(() => {
    return calcularPresupuestoIngresosAnual({
      fuentesIngreso,
      ingresosPuntuales,
      ingresosReportados,
      vacaciones,
      year,
      diasCobro,
    });
  }, [fuentesIngreso, ingresosPuntuales, ingresosReportados, vacaciones, year, diasCobro]);

  const resumenNoPresupuestadosQuincena = useMemo(() => {
    return obtenerGastosNoPresupuestados({
      presupuesto: presupuestoEfectivo,
      movimientos,
      categoriasGasto: categoriasPersonalizadasEfectivas,
      year: periodoActualConfig.year,
      month: periodoActualConfig.month,
      quincena: periodoActualConfig.quincena,
      diasCobro,
    });
  }, [presupuestoEfectivo, movimientos, categoriasPersonalizadasEfectivas, periodoActualConfig, diasCobro]);

  useEffect(() => {
    const unsub = watchMetodologiaPresupuestoConfig(setConfigMetodologia, () => {});
    return () => unsub && unsub();
  }, []);

  useEffect(() => {
    if (abrirModalMetodologia) {
      setModalMetodologiaAbierto(true);
    }
  }, [abrirModalMetodologia]);

  // Quincena activa y próxima, para resaltar la cabecera de la tabla. Usa la
  // configuración de días de cobro (etapa 3 de la migración).
  const { mesActivo, quincenaActiva, mesProximo, quincenaProxima, yearProximo } = useMemo(() => {
    const actual = periodoActualConfigurado(diasCobro);
    const siguiente = periodoAdyacenteConfigurado(actual, diasCobro, 1);
    return {
      mesActivo: actual.year === year ? actual.month : null,
      quincenaActiva: actual.quincena,
      mesProximo: siguiente.year === year ? siguiente.month : null,
      quincenaProxima: siguiente.quincena,
      yearProximo: siguiente.year,
    };
  }, [year, diasCobro]);

  const [savingKey, setSavingKey] = useState(null);
  const [mostrarComparacion, setMostrarComparacion] = useState(() => {
    try {
      return localStorage.getItem("smart-finance-mostrar-comparacion") === "true";
    } catch {
      return false;
    }
  });

  const toggleMostrarComparacion = () => {
    setMostrarComparacion((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("smart-finance-mostrar-comparacion", next ? "true" : "false");
      } catch (e) {}
      return next;
    });
  };
  const tablaPresupuestoRef = useRef(null);

  useEffect(() => {
    if (!mesActivo) return undefined;
    const frame = requestAnimationFrame(() => {
      const contenedor = tablaPresupuestoRef.current;
      const encabezadoMes = contenedor?.querySelector(`[data-mes-presupuesto="${mesActivo}"]`);
      if (!contenedor || !encabezadoMes) return;
      const stickyEl = contenedor.querySelector(".presupuesto-col-sticky");
      const stickyWidth = stickyEl ? stickyEl.getBoundingClientRect().width : COL_CATEGORIA_WIDTH;
      const desplazamiento = encabezadoMes.getBoundingClientRect().left - contenedor.getBoundingClientRect().left;
      contenedor.scrollLeft = Math.max(0, contenedor.scrollLeft + desplazamiento - stickyWidth - 16);
    });
    return () => cancelAnimationFrame(frame);
  }, [year, mesActivo]);

  const [pagoRapido, setPagoRapido] = useState({});
  useEffect(() => {
    const unsub = watchPagoRapido(setPagoRapido, () => setPagoRapido({}));
    return () => unsub && unsub();
  }, []);

  // Excedente real disponible en CUALQUIER quincena (mismo cálculo que en
  // Estrategia de deudas y el Checklist) — se usa para reflejar aquí el
  // pago extraordinario de "Pago rápido" en la quincena que se esté
  // planificando (no solo la que está en curso hoy), ya que el presupuesto
  // se llena con anticipación para meses futuros también.
  const calcularExtraPagoRapido = (mes, quincena) => {
    if (!pagoRapido?.activo || !fuentesIngreso || !categoriasPersonalizadasEfectivas) return 0;

    // La estrategia de Pago rápido nunca mira hacia atrás — solo aplica
    // desde la quincena actual en adelante. Si la deuda ya se saldó, deja
    // de aplicar automáticamente (no hay más celdas de esa deuda con saldo
    // pendiente donde sumarse).
    const hoy = periodoActualConfigurado(diasCobro);
    const indice = (y, m, q) => y * 24 + (m - 1) * 2 + (q === "Q2" ? 1 : 0);
    if (indice(year, mes, quincena) < indice(hoy.year, hoy.month, hoy.quincena)) return 0;

    const ingresoQuincenal = ingresoMensualNeto(fuentesIngreso) / 2;
    const resumenQuincena = calcularResumenQuincena({
      year,
      month: mes,
      quincena,
      presupuesto: presupuestoEfectivo,
      categoriasGasto: categoriasPersonalizadasEfectivas,
      prestamos,
      contratos,
      movimientos,
      diasCobro,
    });
    let minimoTarjetasQuincena = 0;
    for (const t of tarjetas || []) {
      if (t.estado !== "Activa" || !t.fechaPago) continue;
      const diasEnMesT = new Date(year, mes, 0).getDate();
      const diaPagoT = Math.min(Number(t.fechaPago), diasEnMesT);
      const qT = diaPagoT >= 15 ? "Q2" : "Q1";
      // No cuenta el mínimo de la propia tarjeta que recibe el pago rápido,
      // para no restarle a sí misma antes de sumarle el excedente.
      if (pagoRapido.deudaId === `t-${t.id}` || pagoRapido.deudaId === `t-${t.id}-usd`) continue;
      const ovKeyRD = `${year}-${mes}-${quincena}-RD`;
      const ovKeyLegacy = `${year}-${mes}-${quincena}`;
      if (t.presupuestoOverrides && Object.prototype.hasOwnProperty.call(t.presupuestoOverrides, ovKeyRD)) {
        minimoTarjetasQuincena += Math.max(Number(t.presupuestoOverrides[ovKeyRD]) || 0, 0);
      } else if (t.presupuestoOverrides && Object.prototype.hasOwnProperty.call(t.presupuestoOverrides, ovKeyLegacy)) {
        minimoTarjetasQuincena += Math.max(Number(t.presupuestoOverrides[ovKeyLegacy]) || 0, 0);
      } else if (qT === quincena && t.saldoActual > 0 && t.pagoMinimo) {
        minimoTarjetasQuincena += Number(t.pagoMinimo) || 0;
      }
      const ovKeyUSD = `${year}-${mes}-${quincena}-USD`;
      if (t.presupuestoOverrides && Object.prototype.hasOwnProperty.call(t.presupuestoOverrides, ovKeyUSD)) {
        minimoTarjetasQuincena += Math.max(Number(t.presupuestoOverrides[ovKeyUSD]) || 0, 0);
      } else if (qT === quincena && t.saldoActualUSD > 0 && t.pagoMinimoUSD) {
        minimoTarjetasQuincena += (Number(t.pagoMinimoUSD) || 0) * (tipoCambio || 1);
      }
    }
    return Math.max(ingresoQuincenal - resumenQuincena.presupuestado - minimoTarjetasQuincena, 0);
  };
  const [mostrarPrestamos, setMostrarPrestamos] = useState(false);
  const [mostrarContratos, setMostrarContratos] = useState(true);
  const [gruposExpandidos, setGruposExpandidos] = useState(() => new Set());

  const toggleExpandirGrupo = (nombreGrupo) => {
    setGruposExpandidos((prev) => {
      const next = new Set(prev);
      if (next.has(nombreGrupo)) next.delete(nombreGrupo);
      else next.add(nombreGrupo);
      return next;
    });
  };

  const expandirTodosLosGrupos = () => {
    const todos = new Set(gruposSuperiores.grupos.map((g) => g.nombre));
    setGruposExpandidos(todos);
  };

  const colapsarTodosLosGrupos = () => {
    setGruposExpandidos(new Set());
  };

  const categorias = useMemo(() => {
    const list = (categoriasPersonalizadasEfectivas || []).map((c) => ({
      nombre: c.nombre,
      clasificacion: c.clasificacion,
      agruparConCompromisos: !!c.agruparConCompromisos,
      color: c.color || null,
      soloAsignablePorPuntos: esCategoriaNoEsencial(c, c.nombre),
      categoriaSuperior: inferirCategoriaSuperior(c.nombre, c.categoriaSuperior),
    }));
    return [...list].sort((a, b) => (a.agruparConCompromisos ? 1 : 0) - (b.agruparConCompromisos ? 1 : 0));
  }, [categoriasPersonalizadasEfectivas]);

  const gruposSuperiores = useMemo(() => {
    const categoriasRegulares = categorias.filter((c) => !c.agruparConCompromisos);
    const categoriasCompromisos = categorias.filter((c) => c.agruparConCompromisos);

    const ordenPredefinido = [
      "Vehículo",
      "Hogar y Vivienda",
      "Alimentación",
      "Servicios y Conectividad",
      "Salud y Bienestar",
      "Personal y Familia",
      "Entretenimiento y Ocio",
    ];

    const map = new Map();
    for (const cat of categoriasRegulares) {
      const sup = cat.categoriaSuperior || "Otras Categorías";
      if (!map.has(sup)) {
        map.set(sup, []);
      }
      map.get(sup).push(cat);
    }

    const grupos = [];
    for (const nombreSup of ordenPredefinido) {
      if (map.has(nombreSup)) {
        grupos.push({
          nombre: nombreSup,
          categorias: map.get(nombreSup),
        });
        map.delete(nombreSup);
      }
    }

    const otrosGrupos = [...map.keys()].filter((k) => k !== "Otras Categorías").sort((a, b) => a.localeCompare(b, "es"));
    for (const sup of otrosGrupos) {
      grupos.push({
        nombre: sup,
        categorias: map.get(sup),
      });
      map.delete(sup);
    }

    if (map.has("Otras Categorías")) {
      grupos.push({
        nombre: "Otras Categorías",
        categorias: map.get("Otras Categorías"),
      });
      map.delete("Otras Categorías");
    }

    return {
      grupos,
      categoriasCompromisos,
    };
  }, [categorias]);

  const prestamosActivos = useMemo(
    () =>
      (prestamos || []).filter((p) => {
        if (esMicrocreditoPrestamo(p)) return false;
        if (p.estado !== "Activo" && p.estado !== "En mora") return false;
        if (p.frecuenciaCuota === "Personalizado") return (p.cuotasPersonalizadas || []).length > 0;
        if (p.frecuenciaCuota === "Fecha límite") return !!p.fechaLimite;
        if (p.frecuenciaCuota === "Quincenal") return Number(p.cuota) > 0;
        return p.fechaInicio && p.cuota && (p.plazo || p.cantidadCuotas);
      }),
    [prestamos]
  );

  const contratosActivos = useMemo(
    () => (contratos || []).filter((c) => String(c?.estado || "Activo").trim().toLowerCase() === "activo"),
    [contratos]
  );

  // Tarjetas de crédito activas que deben integrarse en Compromisos financieros (para pago mínimo o abonos editados en pesos)
  const tarjetasConPagoMinimo = useMemo(
    () =>
      (tarjetas || []).filter(
        (t) =>
          (t.estado === "Activa" || !t.estado) &&
          (t.tipoTarjeta || "Crédito") === "Crédito" &&
          ((Number(t.pagoMinimo) || 0) > 0 ||
            (Number(t.pagoMinimoUSD) || 0) > 0 ||
            (Number(t.saldoActual) || 0) > 0 ||
            (Number(t.saldoActualUSD) || 0) > 0 ||
            (t.presupuestoOverrides && Object.keys(t.presupuestoOverrides).length > 0))
      ),
    [tarjetas]
  );

  const tarjetaTieneFilaUSD = (t) =>
    Boolean(
      t?.tieneMonedaSecundaria &&
        ((Number(t.pagoMinimoUSD) || 0) > 0 ||
          (Number(t.saldoActualUSD) || 0) > 0 ||
          Object.keys(t.presupuestoOverrides || {}).some((k) => k.endsWith("-USD")))
    );

  const tarjetaTieneFilaRD = (t) =>
    (Number(t?.pagoMinimo) || 0) > 0 ||
    (Number(t?.saldoActual) || 0) > 0 ||
    Object.keys(t?.presupuestoOverrides || {}).some((k) => k.endsWith("-RD") || !k.endsWith("-USD")) ||
    !tarjetaTieneFilaUSD(t);

  // Estado de emulación de presupuesto (desactivar / activar categorías y compromisos para simulación de escenarios, ej. saldar deudas en 2027)
  const [desactivadasEmulacion, setDesactivadasEmulacion] = useState(() => {
    try {
      const raw = localStorage.getItem(`smart-finance-emulacion-desactivadas-${year}`);
      return raw ? new Set(JSON.parse(raw)) : new Set();
    } catch {
      return new Set();
    }
  });

  // Modo predeterminado de año al pulsar switches rápidos (solo este año, desde el 2do año 2027+, o todos los años)
  const [modoAnioEmulacion, setModoAnioEmulacion] = useState(() => {
    try {
      return localStorage.getItem("smart-finance-emulacion-modo-anio") || "a_partir_de_2027";
    } catch {
      return "a_partir_de_2027";
    }
  });

  const cambiarModoAnioEmulacion = (nuevoModo) => {
    setModoAnioEmulacion(nuevoModo);
    try {
      localStorage.setItem("smart-finance-emulacion-modo-anio", nuevoModo);
    } catch (e) {}
  };

  const [modalEmulacionAnio, setModalEmulacionAnio] = useState(null);

  // Al cambiar de año en la navegación, cargar las desactivadas correspondientes a ese año específico
  useEffect(() => {
    try {
      const raw = localStorage.getItem(`smart-finance-emulacion-desactivadas-${year}`);
      setDesactivadasEmulacion(raw ? new Set(JSON.parse(raw)) : new Set());
    } catch {
      setDesactivadasEmulacion(new Set());
    }
  }, [year]);

  const actualizarDesactivadasParaAnio = (y, key, desactivar) => {
    try {
      const raw = localStorage.getItem(`smart-finance-emulacion-desactivadas-${y}`);
      const set = raw ? new Set(JSON.parse(raw)) : new Set();
      if (desactivar) {
        set.add(key);
      } else {
        set.delete(key);
      }
      localStorage.setItem(`smart-finance-emulacion-desactivadas-${y}`, JSON.stringify([...set]));
      if (y === year) {
        setDesactivadasEmulacion(set);
      }
    } catch (e) {}
  };

  const aplicarEmulacionConAlcance = (key, desactivar, modo = modoAnioEmulacion, anioObjetivo = 2027) => {
    const anios = [2025, 2026, 2027, 2028, 2029, 2030];
    if (modo === "este_anio") {
      actualizarDesactivadasParaAnio(year, key, desactivar);
    } else if (modo === "a_partir_de" || modo === "a_partir_de_2027") {
      anios.forEach((y) => {
        if (y < anioObjetivo) {
          actualizarDesactivadasParaAnio(y, key, false); // Intacto / activo en el año previo
        } else {
          actualizarDesactivadasParaAnio(y, key, desactivar); // Desactivado a partir del año objetivo
        }
      });
    } else if (modo === "todos") {
      anios.forEach((y) => {
        actualizarDesactivadasParaAnio(y, key, desactivar);
      });
    }
  };

  const toggleEmulacion = (key) => {
    const estaDesactivada = desactivadasEmulacion.has(key);
    const nuevoDesactivado = !estaDesactivada;
    aplicarEmulacionConAlcance(key, nuevoDesactivado, modoAnioEmulacion, Math.max(year + 1, 2027));
  };

  const abrirModalConfigurar = (key, titulo, subtitulo = "") => {
    setModalEmulacionAnio({
      key,
      titulo,
      subtitulo,
      desactivada: desactivadasEmulacion.has(key),
    });
  };

  const restablecerEmulacion = (todo = false) => {
    if (todo) {
      [2025, 2026, 2027, 2028, 2029, 2030].forEach((y) => {
        try {
          localStorage.removeItem(`smart-finance-emulacion-desactivadas-${y}`);
        } catch (e) {}
      });
      setDesactivadasEmulacion(new Set());
    } else {
      setDesactivadasEmulacion(new Set());
      try {
        localStorage.removeItem(`smart-finance-emulacion-desactivadas-${year}`);
      } catch (e) {}
    }
  };

  const todosCompromisosKeys = useMemo(() => {
    const keys = [];
    for (const p of prestamosActivos) keys.push(`prestamo:${p.id}`);
    for (let idx = 0; idx < tarjetasConPagoMinimo.length; idx++) {
      const t = tarjetasConPagoMinimo[idx];
      if (tarjetaTieneFilaRD(t)) keys.push(`tarjeta:${t.id || idx}-rd`);
      if (tarjetaTieneFilaUSD(t)) {
        keys.push(`tarjeta:${t.id || idx}-usd`);
      }
    }
    return keys;
  }, [prestamosActivos, tarjetasConPagoMinimo]);

  const todosContratosKeys = useMemo(
    () => contratosActivos.map((c) => `contrato:${c.id}`),
    [contratosActivos]
  );

  const algunCompromisoActivo = todosCompromisosKeys.some((k) => !desactivadasEmulacion.has(k));
  const algunContratoActivo = todosContratosKeys.some((k) => !desactivadasEmulacion.has(k));

  const toggleTodosContratos = () => {
    const desactivar = algunContratoActivo;
    setDesactivadasEmulacion((prev) => {
      const next = new Set(prev);
      if (desactivar) {
        for (const k of todosContratosKeys) next.add(k);
      } else {
        for (const k of todosContratosKeys) next.delete(k);
      }
      try {
        localStorage.setItem(`smart-finance-emulacion-desactivadas-${year}`, JSON.stringify([...next]));
      } catch (e) {}
      return next;
    });
  };

  const toggleTodosCompromisos = () => {
    const anios = [2025, 2026, 2027, 2028, 2029, 2030];
    const anioObjetivo = Math.max(year + 1, 2027);
    const desactivar = algunCompromisoActivo;

    if (modoAnioEmulacion === "este_anio") {
      setDesactivadasEmulacion((prev) => {
        const next = new Set(prev);
        if (desactivar) {
          for (const k of todosCompromisosKeys) next.add(k);
        } else {
          for (const k of todosCompromisosKeys) next.delete(k);
        }
        try {
          localStorage.setItem(`smart-finance-emulacion-desactivadas-${year}`, JSON.stringify([...next]));
        } catch (e) {}
        return next;
      });
    } else if (modoAnioEmulacion === "a_partir_de_2027" || modoAnioEmulacion === "a_partir_de") {
      anios.forEach((y) => {
        for (const k of todosCompromisosKeys) {
          actualizarDesactivadasParaAnio(y, k, y >= anioObjetivo ? desactivar : false);
        }
      });
    } else if (modoAnioEmulacion === "todos") {
      anios.forEach((y) => {
        for (const k of todosCompromisosKeys) {
          actualizarDesactivadasParaAnio(y, k, desactivar);
        }
      });
    }
  };

  const ingresoMensual = useMemo(() => {
    return presupuestoIngresosAnual.regularNetoMensual;
  }, [presupuestoIngresosAnual.regularNetoMensual]);

  const aportadoPorCuenta = useMemo(() => {
    const map = {};
    for (const c of cuentas || []) {
      if (!TIPOS_CUENTA_AHORRO.includes(c.tipo)) continue;
      let total = c.saldoInicial || 0;
      for (const mv of movimientos || []) {
        if (mv.cuentaId === c.id && mv.category === c.tipo) total += Number(mv.amount) || 0;
      }
      map[c.id] = total;
    }
    return map;
  }, [cuentas, movimientos]);

  const metasActivas = useMemo(
    () =>
      (metasAhorro || []).filter(
        (m) => m.estado === "Activa" && (m.tipoMeta === "Porcentaje de ingreso" ? m.porcentaje : m.montoObjetivo && m.fechaObjetivo)
      ),
    [metasAhorro]
  );

  const eventosConGasto = useMemo(
    () => (eventos || []).filter((e) => e.estado !== "Cancelado" && e.categoriaGasto && e.montoEstimado && e.fecha),
    [eventos]
  );

  const ordenesConGasto = useMemo(
    () =>
      (ordenesCompra || []).filter(
        (o) =>
          esOrdenCompraVisibleEnPresupuesto(o) &&
          (o.estado !== "Completada" || totalEstimadoOrdenCompra(o, products) > 0)
      ),
    [ordenesCompra, products]
  );

  const vacacionesConGasto = useMemo(
    () =>
      (vacaciones || []).filter(
        (v) => v.estado !== "Cancelada" && v.categoriaGasto && v.presupuestoEstimado && v.fechaInicio
      ),
    [vacaciones]
  );

  const categoriasVacacionesUnicas = useMemo(
    () => [...new Set(vacacionesConGasto.map((v) => v.categoriaGasto))],
    [vacacionesConGasto]
  );

  const renovacionesConGasto = useMemo(
    () =>
      (renovaciones || []).filter(
        (r) => r.estado !== "Cancelado" && r.categoriaGasto && r.monto && r.fechaInicio
      ),
    [renovaciones]
  );

  const categoriasRenovacionesUnicas = useMemo(
    () => [...new Set(renovacionesConGasto.map((r) => r.categoriaGasto))],
    [renovacionesConGasto]
  );

  const segurosConCuotas = useMemo(
    () => (seguros || []).filter((s) => obtenerCuotasSeguroActivas(s).length > 0),
    [seguros]
  );

  const getCeldaPrestamoBase = (prestamo, mes, quincena) => {
    if (prestamo.frecuenciaCuota === "Personalizado") {
      const pagadoPers = pagadoDePrestamo(prestamo, movimientos);
      const pendPers = calcularSaldoPendientePrestamo(prestamo, pagadoPers);
      const rowsValidas = (prestamo.cuotasPersonalizadas || []).filter((c) => c && typeof c.fecha === "string" && c.fecha);
      const sinMontoCount = rowsValidas.filter((c) => !(Number(c.monto) > 0)).length;
      const sumExplicit = rowsValidas.reduce((s, c) => s + (Number(c.monto) > 0 ? Number(c.monto) : 0), 0);
      const montoFallback = sinMontoCount > 0 ? Math.max(pendPers - Math.max(sumExplicit - pagadoPers, 0), 0) / sinMontoCount : 0;

      let total = 0;
      for (const c of rowsValidas) {
        const parts = c.fecha.split("-").map(Number);
        if (parts.length < 2 || isNaN(parts[0]) || isNaN(parts[1])) continue;
        const [cy, cm, cd] = parts;
        if (cy !== year || cm !== mes) continue;
        const q = cd && cd >= 15 ? "Q2" : "Q1";
        if (q === quincena) {
          total += Number(c.monto) > 0 ? Number(c.monto) : Math.round(montoFallback * 100) / 100;
        }
      }
      return total;
    }

    if (prestamo.frecuenciaCuota === "Fecha límite" && prestamo.fechaLimite && typeof prestamo.fechaLimite === "string") {
      const parts = prestamo.fechaLimite.split("-").map(Number);
      if (parts.length >= 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
        const [cy, cm, cd] = parts;
        if (cy === year && cm === mes) {
          const q = cd && cd >= 15 ? "Q2" : "Q1";
          if (q === quincena) {
            const pagadoLim = pagadoDePrestamo(prestamo, movimientos);
            return calcularSaldoPendientePrestamo(prestamo, pagadoLim);
          }
        }
      }
      return 0;
    }

    if (prestamo.frecuenciaCuota === "Quincenal") {
      return estaPrestamoQuincenalActivoEnPeriodo(prestamo, year, mes, quincena)
        ? Number(prestamo.cuota) || 0
        : 0;
    }

    // Igual que en el Checklist de pagos: una cuota puede haberse movido
    // manualmente a otra quincena (incluso de otro mes). Revisa ambos casos:
    // 1) la cuota natural de este mes, si no fue movida a otro lado, y
    // 2) cuotas de otros meses que fueron movidas para caer aquí.
    const overrides = prestamo.quincenaOverrides || {};
    const overrideEsteMesRaw = overrides[`${mes}-${year}`];
    const overrideEsteMes = overrideEsteMesRaw && typeof overrideEsteMesRaw === "object" ? overrideEsteMesRaw : null;

    if (prestamo.cuota && esCuotaDivididaEnMes(prestamo, mes, year)) {
      const q1Monto = prestamo.cuotaQ1 != null ? Number(prestamo.cuotaQ1) : Math.round((Number(prestamo.cuota) || 0) / 2);
      const q2Monto = prestamo.cuotaQ2 != null ? Number(prestamo.cuotaQ2) : (Number(prestamo.cuota) || 0) - q1Monto;
      const montoQuincena = quincena === "Q1" ? q1Monto : q2Monto;

      let total = 0;
      const { activo } = celdaPrestamo(prestamo, year, mes);
      if (activo && !overrideEsteMes) {
        total += montoQuincena;
      }
      for (const destino of Object.values(overrides)) {
        if (!destino || typeof destino !== "object") continue;
        if (destino.year === year && destino.month === mes && destino.quincena === quincena) {
          total += montoQuincena;
        }
      }
      return total;
    }

    let total = 0;
    const { activo, quincena: q } = celdaPrestamo(prestamo, year, mes);
    if (activo && !overrideEsteMes && q === quincena) {
      total += Number(prestamo.cuota) || 0;
    }
    for (const destino of Object.values(overrides)) {
      if (!destino || typeof destino !== "object") continue;
      if (destino.year === year && destino.month === mes && destino.quincena === quincena) {
        total += Number(prestamo.cuota) || 0;
      }
    }
    return total;
  };

  const getCeldaPrestamo = (prestamo, mes, quincena) => {
    const overrideKey = `${year}-${mes}-${quincena}`;
    const tieneOverride = Boolean(
      prestamo.presupuestoOverrides &&
      Object.prototype.hasOwnProperty.call(prestamo.presupuestoOverrides, overrideKey)
    );
    let total;
    if (tieneOverride) {
      const ovVal = Number(prestamo.presupuestoOverrides[overrideKey]);
      total = Number.isFinite(ovVal) ? ovVal : getCeldaPrestamoBase(prestamo, mes, quincena);
    } else {
      total = getCeldaPrestamoBase(prestamo, mes, quincena);
    }

    // "Pago rápido" activo para este préstamo: refleja el pago
    // extraordinario en la celda si no hay un monto manual fijado en esa quincena.
    if (!tieneOverride && pagoRapido?.activo && pagoRapido.deudaId === `p-${prestamo.id}` && total > 0) {
      total += calcularExtraPagoRapido(mes, quincena);
    }

    return total;
  };

  const totalMesPrestamo = (prestamo, mes) => getCeldaPrestamo(prestamo, mes, "Q1") + getCeldaPrestamo(prestamo, mes, "Q2");

  const getCeldaMeta = (meta, mes, quincena) => {
    const { activo, monto } = celdaMeta(meta, year, mes, { ingresoMensual, aportadoPorCuenta });
    if (!activo) return 0;
    return monto / 2;
  };

  const totalMesMeta = (meta, mes) => getCeldaMeta(meta, mes, "Q1") + getCeldaMeta(meta, mes, "Q2");

  // El diezmo es un porcentaje fijo del ingreso mensual, recurrente todos los
  // meses (igual que una meta de ahorro por porcentaje de ingreso), sin
  // depender de una fecha específica.
  const diezmoMensual = diezmoConfig?.activo && ingresoMensual > 0 ? ingresoMensual * ((diezmoConfig.porcentaje || 0) / 100) : 0;
  const getCeldaDiezmo = () => (diezmoMensual > 0 ? diezmoMensual / 2 : 0);

  // Consumos de tarjeta de crédito cuya fecha de pago calculada (corte +
  // fecha límite de pago de cada tarjeta) cae dentro de esta quincena específica
  // — se asignan al rubro "Pago de tarjeta" en la primera parte del presupuesto.
  const getCeldaTarjetaPendiente = (mes, quincena) => {
    const { fechaInicio, fechaFin } = rangoFechasQuincenaConfigurado(year, mes, quincena, diasCobro);
    return (movimientos || []).reduce((s, m) => {
      if (!esMovimientoConsumoTarjeta(m)) return s;
      const fechaPago = fechaPagoEfectivaMovimientoTarjeta(m, tarjetas);
      if (!fechaPago || fechaPago < fechaInicio || fechaPago > fechaFin) return s;
      return s + (Number(m.amount) || 0);
    }, 0);
  };
  const getDetalleTarjetaPendiente = (mes, quincena) => {
    const { fechaInicio, fechaFin } = rangoFechasQuincenaConfigurado(year, mes, quincena, diasCobro);
    const detalles = [];
    for (const m of movimientos || []) {
      if (!esMovimientoConsumoTarjeta(m)) continue;
      const fechaPago = fechaPagoEfectivaMovimientoTarjeta(m, tarjetas);
      if (!fechaPago || fechaPago < fechaInicio || fechaPago > fechaFin) continue;
      const amt = Number(m.amount) || 0;
      if (amt <= 0) continue;
      const tRef = (tarjetas || []).find((t) => t.id === m.tarjetaId);
      const tNom = tRef ? `${tRef.alias || tRef.nombre}${tRef.ultimos4 ? ` •••• ${tRef.ultimos4}` : ""}` : (m.tarjetaNombre || "Tarjeta");
      detalles.push(`${tNom}: ${m.description || m.category || "Consumo"} (${formatMoney(amt)})`);
    }
    return detalles.join(" · ");
  };
  const totalMesTarjetaPendiente = (mes) => getCeldaTarjetaPendiente(mes, "Q1") + getCeldaTarjetaPendiente(mes, "Q2");
  const tarjetaPendienteAnual = MESES.reduce((s, _, i) => s + totalMesTarjetaPendiente(i + 1), 0);

  // Nivel de endeudamiento: % del ingreso mensual comprometido en cuotas de
  // préstamos + pagos mínimos de tarjetas (misma fórmula que el indicador de Inicio).
  const cuotaPrestamosMensual = useMemo(
    () => calcularCompromisoPrestamosEndeudamiento(prestamos, movimientos).total,
    [prestamos, movimientos]
  );
  const pagoTarjetasMensual = useMemo(
    () => (tarjetas || []).filter((t) => t.estado === "Activa").reduce((s, t) => s + (Number(t.pagoMinimo) || 0), 0),
    [tarjetas]
  );
  const nivelEndeudamiento = ingresoMensual > 0 ? ((cuotaPrestamosMensual + pagoTarjetasMensual) / ingresoMensual) * 100 : 0;
  const endeudamientoAlto = nivelEndeudamiento > 35;

  const ahorroSeSalta = ahorroConfig?.activo && ahorroConfig?.condicionadoADeuda !== false && endeudamientoAlto;
  const ahorroMensual =
    ahorroConfig?.activo && ingresoMensual > 0 && !ahorroSeSalta
      ? ingresoMensual * ((ahorroConfig.porcentaje || 0) / 100)
      : 0;
  const getCeldaAhorroAuto = () => (ahorroMensual > 0 ? ahorroMensual / 2 : 0);

  const getCeldaEvento = (evento, mes, quincena) => {
    const { activo, quincena: q } = celdaEvento(evento, year, mes, diasCobro);
    return activo && q === quincena ? Number(evento.montoEstimado) || 0 : 0;
  };

  const totalMesEvento = (evento, mes) => getCeldaEvento(evento, mes, "Q1") + getCeldaEvento(evento, mes, "Q2");

  // Varios eventos pueden compartir la misma categoría de gasto (ej. 3 citas
  // odontológicas en meses distintos) — se agrupan en UNA sola fila del
  // presupuesto en vez de una fila por cada evento. Si esa categoría YA
  // existe como categoría de gasto manual, no se crea una fila aparte (para
  // no repetirla) — su monto sigue sumando al total general igual que antes,
  // y se marca con un pequeño ícono de calendario junto al nombre.
  const nombresCategoriasManuales = useMemo(
    () => new Set(categorias.map((c) => String(c.nombre || "").trim().toLowerCase())),
    [categorias]
  );

  // Notas dejadas al canjear puntos hacia una categoría/quincena específica
  // (ej. "Necesito comprar medias") — se muestran como tooltip en esa celda.
  const notasPorCelda = useMemo(() => {
    const map = {};
    for (const h of puntosHistorial || []) {
      if (h.tipo !== "canje" || h.revertido || !h.nota || h.year !== year) continue;
      map[`${h.categoria}-${h.month}-${h.quincena}`] = h.nota;
    }
    return map;
  }, [puntosHistorial, year]);
  const categoriasEventosUnicas = useMemo(
    () =>
      [...new Set(eventosConGasto.map((e) => e.categoriaGasto))].filter(
        (nombre) => !nombresCategoriasManuales.has(String(nombre || "").trim().toLowerCase())
      ),
    [eventosConGasto, nombresCategoriasManuales]
  );

  const getCeldaEventoCategoria = (categoriaNombre, mes, quincena) => {
    const target = String(categoriaNombre || "").trim().toLowerCase();
    return eventosConGasto
      .filter((e) => String(e.categoriaGasto || "").trim().toLowerCase() === target)
      .reduce((s, e) => s + getCeldaEvento(e, mes, quincena), 0);
  };

  const totalMesEventoCategoria = (categoriaNombre, mes) =>
    getCeldaEventoCategoria(categoriaNombre, mes, "Q1") + getCeldaEventoCategoria(categoriaNombre, mes, "Q2");

  const getCeldaOrden = (orden, mes, quincena) => {
    const p = periodoProximoOrdenCompra(orden, diasCobro);
    if (!p || p.year !== year || p.month !== mes || p.quincena !== quincena) return 0;
    return totalEstimadoOrdenCompra(orden, products);
  };

  const totalMesOrden = (orden, mes) => getCeldaOrden(orden, mes, "Q1") + getCeldaOrden(orden, mes, "Q2");

  const getCeldaVacacion = (vacacion, mes, quincena) => {
    const { activo, quincena: q } = celdaVacacion(vacacion, year, mes);
    return activo && q === quincena ? vacacion.presupuestoEstimado : 0;
  };

  const getCeldaVacacionCategoria = (categoriaNombre, mes, quincena) =>
    vacacionesConGasto
      .filter((v) => v.categoriaGasto === categoriaNombre)
      .reduce((s, v) => s + getCeldaVacacion(v, mes, quincena), 0);

  const totalMesVacacionCategoria = (categoriaNombre, mes) =>
    getCeldaVacacionCategoria(categoriaNombre, mes, "Q1") + getCeldaVacacionCategoria(categoriaNombre, mes, "Q2");

  const getCeldaRenovacion = (renovacion, mes, quincena) => {
    const { activo, quincena: q } = celdaRenovacion(renovacion, year, mes);
    return activo && q === quincena ? renovacion.monto : 0;
  };

  const getCeldaRenovacionCategoria = (categoriaNombre, mes, quincena) =>
    renovacionesConGasto
      .filter((r) => r.categoriaGasto === categoriaNombre)
      .reduce((s, r) => s + getCeldaRenovacion(r, mes, quincena), 0);

  const totalMesRenovacionCategoria = (categoriaNombre, mes) =>
    getCeldaRenovacionCategoria(categoriaNombre, mes, "Q1") + getCeldaRenovacionCategoria(categoriaNombre, mes, "Q2");

  const getCeldaSeguroCuota = (seguro, mes, quincena) => {
    const cuotasSeg = obtenerCuotasSeguroActivas(seguro);
    let total = 0;
    for (const c of cuotasSeg) {
      const info = periodoDeFechaCuota(c.fechaVencimiento, diasCobro);
      if (info && info.year === year && info.month === mes && info.quincena === quincena) {
        total += Number(c.monto) || 0;
      }
    }
    return Math.round(total * 100) / 100;
  };

  const totalPorSeguroCuota = (seguro) => {
    let total = 0;
    for (let m = 1; m <= 12; m++) {
      total += getCeldaSeguroCuota(seguro, m, "Q1") + getCeldaSeguroCuota(seguro, m, "Q2");
    }
    return Math.round(total * 100) / 100;
  };

  const getCelda = (categoria, mes, quincena) => {
    const val = presupuestoEfectivo?.[categoria]?.[String(mes)]?.[quincena];
    return typeof val === "number" ? val : null;
  };

  const totalMesCategoria = (categoria, mes) => (getCelda(categoria, mes, "Q1") || 0) + (getCelda(categoria, mes, "Q2") || 0);

  // Presupuesto efectivo por celda (mes, quincena) para una categoría manual:
  // si el usuario ya asignó un monto manual (> 0), prevalece sobre el estimado del
  // evento de Calendario ligado a esa categoría para no duplicar el gasto.
  const getCeldaCategoriaEfectiva = (categoria, mes, quincena) => {
    const manual = getCelda(categoria, mes, quincena) || 0;
    if (manual > 0) return manual;
    return getCeldaEventoCategoria(categoria, mes, quincena);
  };

  const totalMesCategoriaEfectiva = (categoria, mes) =>
    getCeldaCategoriaEfectiva(categoria, mes, "Q1") + getCeldaCategoriaEfectiva(categoria, mes, "Q2");

  const totalPorPrestamo = (p) => {
    let total = 0;
    for (let m = 1; m <= 12; m++) total += totalMesPrestamo(p, m);
    return total;
  };

  // Suma de TODOS los préstamos activos juntos, para la fila resumen
  // colapsable "Compromisos financieros". Excluye los desactivados en la emulación.
  const getCeldaPrestamosTodos = (mes, quincena) =>
    prestamosActivos
      .filter((p) => !desactivadasEmulacion.has(`prestamo:${p.id}`))
      .reduce((s, p) => s + getCeldaPrestamo(p, mes, quincena), 0);

  const totalPrestamosTodos = () =>
    prestamosActivos
      .filter((p) => !desactivadasEmulacion.has(`prestamo:${p.id}`))
      .reduce((s, p) => s + totalPorPrestamo(p), 0);

  // Igual que getCeldaPrestamo, pero para un contrato de servicio — usa el
  // día de pago + días de gracia para saber en qué quincena vence
  // realmente, y solo aparece en los meses en que el contrato está vigente
  // (entre su fecha de inicio y de fin, si tiene una).
  const getCeldaContratoBase = (contrato, mes, quincena) => {
    // La facturación de ESTE mes puede vencer en este mismo mes o
    // recorrerse al siguiente por los días de gracia — así que para saber
    // si esta celda le corresponde, hay que revisar tanto la facturación
    // de este mes como la del mes anterior (que pudo haberse recorrido
    // hasta aquí).
    for (const offset of [0, -1]) {
      let mesFacturacion = mes + offset;
      let yearFacturacion = year;
      if (mesFacturacion < 1) {
        mesFacturacion = 12;
        yearFacturacion -= 1;
      }
      if (!contratoActivoEnMes(contrato, yearFacturacion, mesFacturacion)) continue;
      const efectivo = calcularQuincenaEfectivaContrato(contrato.diaPago, contrato.diasGracia, yearFacturacion, mesFacturacion);
      if (efectivo && efectivo.year === year && efectivo.month === mes && efectivo.quincena === quincena) {
        return Number(contrato.montoEstimado) || 0;
      }
    }
    return 0;
  };

  const getCeldaContrato = (contrato, mes, quincena) => {
    const overrideKey = `${year}-${mes}-${quincena}`;
    const tieneOverride = Boolean(
      contrato.presupuestoOverrides &&
      Object.prototype.hasOwnProperty.call(contrato.presupuestoOverrides, overrideKey)
    );
    if (tieneOverride) {
      const ovVal = Number(contrato.presupuestoOverrides[overrideKey]);
      if (Number.isFinite(ovVal)) return ovVal;
    }
    return getCeldaContratoBase(contrato, mes, quincena);
  };

  const totalMesContrato = (contrato, mes) => getCeldaContrato(contrato, mes, "Q1") + getCeldaContrato(contrato, mes, "Q2");

  const totalPorContrato = (contrato) => {
    let total = 0;
    for (let m = 1; m <= 12; m++) total += totalMesContrato(contrato, m);
    return total;
  };

  const getCeldaContratosTodos = (mes, quincena) =>
    contratosActivos
      .filter((c) => !desactivadasEmulacion.has(`contrato:${c.id}`))
      .reduce((s, c) => s + getCeldaContrato(c, mes, quincena), 0);

  const totalContratosTodos = () =>
    contratosActivos
      .filter((c) => !desactivadasEmulacion.has(`contrato:${c.id}`))
      .reduce((s, c) => s + totalPorContrato(c), 0);

  // Pago mínimo o abono presupuestado de tarjetas de crédito dentro de Compromisos Financieros:
  // Usa la fecha de pago (por ejemplo, día 20/25 => Q2; día < 15 => Q1) desde noviembre 2026,
  // y permite editar manualmente cualquier celda en RD$ pesos (ej. abonos con el Doble Sueldo).
  const getCeldaTarjetaMinimoBase = (tarjeta, mes, quincena, moneda = "RD") => {
    if (!tarjeta) return 0;
    const diaPago = Number(tarjeta.fechaPago) || 20;
    const quincenaEfectiva = diaPago >= 15 ? "Q2" : "Q1";
    if (quincena !== quincenaEfectiva) return 0;

    // Solo considerar a partir de la quincena de noviembre de 2026 en adelante
    if (year < 2026) return 0;
    if (year === 2026 && mes < 11) return 0;

    if (moneda === "USD") {
      if (!tarjeta.tieneMonedaSecundaria) return 0;
      const minUSD = Number(tarjeta.pagoMinimoUSD) || 0;
      if (minUSD <= 0) return 0;
      const factorConversion = tipoCambio && tipoCambio > 0 ? tipoCambio : 60.3;
      return minUSD * factorConversion;
    }

    return Number(tarjeta.pagoMinimo) || 0;
  };

  const tieneOverrideTarjeta = (tarjeta, mes, quincena, moneda = "RD") => {
    if (!tarjeta?.presupuestoOverrides) return false;
    const keyMoneda = `${year}-${mes}-${quincena}-${moneda}`;
    if (Object.prototype.hasOwnProperty.call(tarjeta.presupuestoOverrides, keyMoneda)) return true;
    if (moneda === "RD") {
      const keyLegacy = `${year}-${mes}-${quincena}`;
      if (Object.prototype.hasOwnProperty.call(tarjeta.presupuestoOverrides, keyLegacy)) return true;
    }
    return false;
  };

  const getCeldaTarjetaMinimo = (tarjeta, mes, quincena, moneda = "RD") => {
    if (!tarjeta) return 0;
    if (tarjeta.presupuestoOverrides) {
      const keyMoneda = `${year}-${mes}-${quincena}-${moneda}`;
      if (Object.prototype.hasOwnProperty.call(tarjeta.presupuestoOverrides, keyMoneda)) {
        const ovVal = Number(tarjeta.presupuestoOverrides[keyMoneda]);
        if (Number.isFinite(ovVal)) return Math.max(ovVal, 0);
      }
      if (moneda === "RD") {
        const keyLegacy = `${year}-${mes}-${quincena}`;
        if (Object.prototype.hasOwnProperty.call(tarjeta.presupuestoOverrides, keyLegacy)) {
          const ovVal = Number(tarjeta.presupuestoOverrides[keyLegacy]);
          if (Number.isFinite(ovVal)) return Math.max(ovVal, 0);
        }
      }
    }
    return getCeldaTarjetaMinimoBase(tarjeta, mes, quincena, moneda);
  };

  const totalMesTarjetaMinimo = (tarjeta, mes, moneda = "RD") =>
    getCeldaTarjetaMinimo(tarjeta, mes, "Q1", moneda) + getCeldaTarjetaMinimo(tarjeta, mes, "Q2", moneda);

  const totalPorTarjetaMinimo = (tarjeta, moneda = "RD") => {
    let total = 0;
    for (let m = 1; m <= 12; m++) total += totalMesTarjetaMinimo(tarjeta, m, moneda);
    return total;
  };

  const getCeldaTarjetasTodas = (mes, quincena) =>
    tarjetasConPagoMinimo.reduce((s, t, idx) => {
      let sum = s;
      if (tarjetaTieneFilaRD(t) && !desactivadasEmulacion.has(`tarjeta:${t.id || idx}-rd`)) {
        sum += getCeldaTarjetaMinimo(t, mes, quincena, "RD");
      }
      if (tarjetaTieneFilaUSD(t) && !desactivadasEmulacion.has(`tarjeta:${t.id || idx}-usd`)) {
        sum += getCeldaTarjetaMinimo(t, mes, quincena, "USD");
      }
      return sum;
    }, 0);

  const totalTarjetasTodas = () =>
    tarjetasConPagoMinimo.reduce((s, t, idx) => {
      let sum = s;
      if (tarjetaTieneFilaRD(t) && !desactivadasEmulacion.has(`tarjeta:${t.id || idx}-rd`)) {
        sum += totalPorTarjetaMinimo(t, "RD");
      }
      if (tarjetaTieneFilaUSD(t) && !desactivadasEmulacion.has(`tarjeta:${t.id || idx}-usd`)) {
        sum += totalPorTarjetaMinimo(t, "USD");
      }
      return sum;
    }, 0);

  const totalPorMes = useMemo(() => {
    const totals = Array(12).fill(0);
    for (const cat of categorias) {
      if (!desactivadasEmulacion.has(`cat:${cat.nombre}`)) {
        for (let m = 1; m <= 12; m++) totals[m - 1] += totalMesCategoriaEfectiva(cat.nombre, m);
      }
    }
    for (const p of prestamosActivos) {
      if (!desactivadasEmulacion.has(`prestamo:${p.id}`)) {
        for (let m = 1; m <= 12; m++) totals[m - 1] += totalMesPrestamo(p, m);
      }
    }
    for (const c of contratosActivos) {
      if (!desactivadasEmulacion.has(`contrato:${c.id}`)) {
        for (let m = 1; m <= 12; m++) totals[m - 1] += totalMesContrato(c, m);
      }
    }
    for (let idx = 0; idx < tarjetasConPagoMinimo.length; idx++) {
      const t = tarjetasConPagoMinimo[idx];
      const keyRD = `tarjeta:${t.id || idx}-rd`;
      const keyUSD = `tarjeta:${t.id || idx}-usd`;
      for (let m = 1; m <= 12; m++) {
        if (tarjetaTieneFilaRD(t) && !desactivadasEmulacion.has(keyRD)) {
          totals[m - 1] += totalMesTarjetaMinimo(t, m, "RD");
        }
        if (tarjetaTieneFilaUSD(t) && !desactivadasEmulacion.has(keyUSD)) {
          totals[m - 1] += totalMesTarjetaMinimo(t, m, "USD");
        }
      }
    }
    for (const meta of metasActivas) {
      if (!desactivadasEmulacion.has(`meta:${meta.id}`)) {
        for (let m = 1; m <= 12; m++) totals[m - 1] += totalMesMeta(meta, m);
      }
    }
    for (const catNombre of categoriasEventosUnicas) {
      if (!desactivadasEmulacion.has(`evento:${catNombre}`)) {
        for (let m = 1; m <= 12; m++) totals[m - 1] += totalMesEventoCategoria(catNombre, m);
      }
    }
    for (const orden of ordenesConGasto) {
      if (!desactivadasEmulacion.has(`orden:${orden.id}`)) {
        for (let m = 1; m <= 12; m++) totals[m - 1] += totalMesOrden(orden, m);
      }
    }
    for (const vacacion of vacacionesConGasto) {
      if (!desactivadasEmulacion.has(`vacacion:${vacacion.categoriaGasto}`)) {
        for (let m = 1; m <= 12; m++) totals[m - 1] += getCeldaVacacion(vacacion, m, "Q1") + getCeldaVacacion(vacacion, m, "Q2");
      }
    }
    for (const renovacion of renovacionesConGasto) {
      if (!desactivadasEmulacion.has(`renovacion:${renovacion.categoriaGasto}`)) {
        for (let m = 1; m <= 12; m++) totals[m - 1] += getCeldaRenovacion(renovacion, m, "Q1") + getCeldaRenovacion(renovacion, m, "Q2");
      }
    }
    for (const seg of segurosConCuotas) {
      if (!desactivadasEmulacion.has(`seguro:${seg.id}`)) {
        for (let m = 1; m <= 12; m++) totals[m - 1] += getCeldaSeguroCuota(seg, m, "Q1") + getCeldaSeguroCuota(seg, m, "Q2");
      }
    }
    if (diezmoMensual > 0 && !desactivadasEmulacion.has("diezmo")) {
      for (let m = 1; m <= 12; m++) totals[m - 1] += diezmoMensual;
    }
    if (ahorroMensual > 0 && !desactivadasEmulacion.has("ahorro")) {
      for (let m = 1; m <= 12; m++) totals[m - 1] += ahorroMensual;
    }
    return totals;
  }, [categorias, presupuestoEfectivo, prestamosActivos, contratosActivos, tarjetasConPagoMinimo, tipoCambio, metasActivas, eventosConGasto, categoriasEventosUnicas, ordenesConGasto, vacacionesConGasto, renovacionesConGasto, segurosConCuotas, diezmoMensual, ahorroMensual, year, ingresoMensual, aportadoPorCuenta, desactivadasEmulacion, diasCobro]);

  const totalPorQuincenaGlobal = useMemo(() => {
    const totals = {};
    for (let m = 1; m <= 12; m++) {
      totals[`${m}-Q1`] = 0;
      totals[`${m}-Q2`] = 0;
      for (const cat of categorias) {
        if (!desactivadasEmulacion.has(`cat:${cat.nombre}`)) {
          totals[`${m}-Q1`] += getCeldaCategoriaEfectiva(cat.nombre, m, "Q1");
          totals[`${m}-Q2`] += getCeldaCategoriaEfectiva(cat.nombre, m, "Q2");
        }
      }
      for (const p of prestamosActivos) {
        if (!desactivadasEmulacion.has(`prestamo:${p.id}`)) {
          totals[`${m}-Q1`] += getCeldaPrestamo(p, m, "Q1");
          totals[`${m}-Q2`] += getCeldaPrestamo(p, m, "Q2");
        }
      }
      for (const c of contratosActivos) {
        if (!desactivadasEmulacion.has(`contrato:${c.id}`)) {
          totals[`${m}-Q1`] += getCeldaContrato(c, m, "Q1");
          totals[`${m}-Q2`] += getCeldaContrato(c, m, "Q2");
        }
      }
      for (let idx = 0; idx < tarjetasConPagoMinimo.length; idx++) {
        const t = tarjetasConPagoMinimo[idx];
        const keyRD = `tarjeta:${t.id || idx}-rd`;
        const keyUSD = `tarjeta:${t.id || idx}-usd`;
        if (tarjetaTieneFilaRD(t) && !desactivadasEmulacion.has(keyRD)) {
          totals[`${m}-Q1`] += getCeldaTarjetaMinimo(t, m, "Q1", "RD");
          totals[`${m}-Q2`] += getCeldaTarjetaMinimo(t, m, "Q2", "RD");
        }
        if (tarjetaTieneFilaUSD(t) && !desactivadasEmulacion.has(keyUSD)) {
          totals[`${m}-Q1`] += getCeldaTarjetaMinimo(t, m, "Q1", "USD");
          totals[`${m}-Q2`] += getCeldaTarjetaMinimo(t, m, "Q2", "USD");
        }
      }
      for (const meta of metasActivas) {
        if (!desactivadasEmulacion.has(`meta:${meta.id}`)) {
          totals[`${m}-Q1`] += getCeldaMeta(meta, m, "Q1");
          totals[`${m}-Q2`] += getCeldaMeta(meta, m, "Q2");
        }
      }
      for (const catNombre of categoriasEventosUnicas) {
        if (!desactivadasEmulacion.has(`evento:${catNombre}`)) {
          totals[`${m}-Q1`] += getCeldaEventoCategoria(catNombre, m, "Q1");
          totals[`${m}-Q2`] += getCeldaEventoCategoria(catNombre, m, "Q2");
        }
      }
      for (const orden of ordenesConGasto) {
        if (!desactivadasEmulacion.has(`orden:${orden.id}`)) {
          totals[`${m}-Q1`] += getCeldaOrden(orden, m, "Q1");
          totals[`${m}-Q2`] += getCeldaOrden(orden, m, "Q2");
        }
      }
      for (const vacacion of vacacionesConGasto) {
        if (!desactivadasEmulacion.has(`vacacion:${vacacion.categoriaGasto}`)) {
          totals[`${m}-Q1`] += getCeldaVacacion(vacacion, m, "Q1");
          totals[`${m}-Q2`] += getCeldaVacacion(vacacion, m, "Q2");
        }
      }
      for (const renovacion of renovacionesConGasto) {
        if (!desactivadasEmulacion.has(`renovacion:${renovacion.categoriaGasto}`)) {
          totals[`${m}-Q1`] += getCeldaRenovacion(renovacion, m, "Q1");
          totals[`${m}-Q2`] += getCeldaRenovacion(renovacion, m, "Q2");
        }
      }
      for (const seg of segurosConCuotas) {
        if (!desactivadasEmulacion.has(`seguro:${seg.id}`)) {
          totals[`${m}-Q1`] += getCeldaSeguroCuota(seg, m, "Q1");
          totals[`${m}-Q2`] += getCeldaSeguroCuota(seg, m, "Q2");
        }
      }
      if (diezmoMensual > 0 && !desactivadasEmulacion.has("diezmo")) {
        totals[`${m}-Q1`] += getCeldaDiezmo();
        totals[`${m}-Q2`] += getCeldaDiezmo();
      }
      if (!desactivadasEmulacion.has("tarjeta-pendiente")) {
        totals[`${m}-Q1`] += getCeldaTarjetaPendiente(m, "Q1");
        totals[`${m}-Q2`] += getCeldaTarjetaPendiente(m, "Q2");
      }
      if (ahorroMensual > 0 && !desactivadasEmulacion.has("ahorro")) {
        totals[`${m}-Q1`] += getCeldaAhorroAuto();
        totals[`${m}-Q2`] += getCeldaAhorroAuto();
      }
    }
    return totals;
  }, [categorias, presupuestoEfectivo, prestamosActivos, contratosActivos, tarjetasConPagoMinimo, tipoCambio, metasActivas, eventosConGasto, categoriasEventosUnicas, ordenesConGasto, vacacionesConGasto, renovacionesConGasto, segurosConCuotas, diezmoMensual, ahorroMensual, year, ingresoMensual, aportadoPorCuenta, desactivadasEmulacion, diasCobro]);


  const totalPorCategoria = (categoria) => {
    let total = 0;
    for (let m = 1; m <= 12; m++) {
      total += totalMesCategoriaEfectiva(categoria, m);
    }
    return total;
  };

  const getCeldaGrupoSuperior = (catsDelGrupo, mes, quincena) => {
    return (catsDelGrupo || [])
      .filter((c) => !desactivadasEmulacion.has(`cat:${c.nombre}`))
      .reduce((sum, c) => sum + getCeldaCategoriaEfectiva(c.nombre, mes, quincena), 0);
  };

  const totalGrupoSuperior = (catsDelGrupo) => {
    return (catsDelGrupo || [])
      .filter((c) => !desactivadasEmulacion.has(`cat:${c.nombre}`))
      .reduce((sum, c) => sum + (totalPorCategoria(c.nombre) || 0), 0);
  };

  const totalPorMeta = (meta) => {
    let total = 0;
    for (let m = 1; m <= 12; m++) total += totalMesMeta(meta, m);
    return total;
  };

  const totalPorEvento = (evento) => {
    let total = 0;
    for (let m = 1; m <= 12; m++) total += totalMesEvento(evento, m);
    return total;
  };

  const totalPorEventoCategoria = (categoriaNombre) => {
    let total = 0;
    for (let m = 1; m <= 12; m++) total += totalMesEventoCategoria(categoriaNombre, m);
    return total;
  };

  const totalPorOrden = (orden) => {
    let total = 0;
    for (let m = 1; m <= 12; m++) total += totalMesOrden(orden, m);
    return total;
  };

  const totalPorVacacionCategoria = (categoriaNombre) => {
    let total = 0;
    for (let m = 1; m <= 12; m++) total += totalMesVacacionCategoria(categoriaNombre, m);
    return total;
  };

  const totalPorRenovacionCategoria = (categoriaNombre) => {
    let total = 0;
    for (let m = 1; m <= 12; m++) total += totalMesRenovacionCategoria(categoriaNombre, m);
    return total;
  };

  const totalAnual = totalPorMes.reduce((s, v) => s + v, 0);

  // Total anual base sin emulación (para calcular la reducción de gastos simulada)
  const totalAnualBase = useMemo(() => {
    let sum = 0;
    for (const cat of categorias) {
      for (let m = 1; m <= 12; m++) sum += totalMesCategoriaEfectiva(cat.nombre, m);
    }
    for (const p of prestamosActivos) {
      for (let m = 1; m <= 12; m++) sum += totalMesPrestamo(p, m);
    }
    for (const c of contratosActivos) {
      for (let m = 1; m <= 12; m++) sum += totalMesContrato(c, m);
    }
    for (let idx = 0; idx < tarjetasConPagoMinimo.length; idx++) {
      const t = tarjetasConPagoMinimo[idx];
      for (let m = 1; m <= 12; m++) {
        if (tarjetaTieneFilaRD(t)) {
          sum += totalMesTarjetaMinimo(t, m, "RD");
        }
        if (tarjetaTieneFilaUSD(t)) {
          sum += totalMesTarjetaMinimo(t, m, "USD");
        }
      }
    }
    for (const meta of metasActivas) {
      for (let m = 1; m <= 12; m++) sum += totalMesMeta(meta, m);
    }
    for (const catNombre of categoriasEventosUnicas) {
      for (let m = 1; m <= 12; m++) sum += totalMesEventoCategoria(catNombre, m);
    }
    for (const orden of ordenesConGasto) {
      for (let m = 1; m <= 12; m++) sum += totalMesOrden(orden, m);
    }
    for (const vacacion of vacacionesConGasto) {
      for (let m = 1; m <= 12; m++) sum += getCeldaVacacion(vacacion, m, "Q1") + getCeldaVacacion(vacacion, m, "Q2");
    }
    for (const renovacion of renovacionesConGasto) {
      for (let m = 1; m <= 12; m++) sum += getCeldaRenovacion(renovacion, m, "Q1") + getCeldaRenovacion(renovacion, m, "Q2");
    }
    for (const seg of segurosConCuotas) {
      for (let m = 1; m <= 12; m++) sum += getCeldaSeguroCuota(seg, m, "Q1") + getCeldaSeguroCuota(seg, m, "Q2");
    }
    if (diezmoMensual > 0) sum += diezmoMensual * 12;
    if (ahorroMensual > 0) sum += ahorroMensual * 12;
    return sum;
  }, [
    categorias,
    presupuestoEfectivo,
    prestamosActivos,
    contratosActivos,
    tarjetasConPagoMinimo,
    tipoCambio,
    metasActivas,
    eventosConGasto,
    categoriasEventosUnicas,
    ordenesConGasto,
    vacacionesConGasto,
    renovacionesConGasto,
    segurosConCuotas,
    diezmoMensual,
    ahorroMensual,
    year,
    ingresoMensual,
    aportadoPorCuenta,
    diasCobro,
  ]);

  const reduccionTotalAnual = Math.max(totalAnualBase - totalAnual, 0);

  const datosGraficoAnual = useMemo(() => {
    const months = MESES.map((label, i) => {
      const m = i + 1;
      const ingresos =
        (presupuestoIngresosAnual?.ingresosPorQuincena?.[`${m}-Q1`]?.total || 0) +
        (presupuestoIngresosAnual?.ingresosPorQuincena?.[`${m}-Q2`]?.total || 0);
      const gastos =
        (totalPorQuincenaGlobal[`${m}-Q1`] || 0) +
        (totalPorQuincenaGlobal[`${m}-Q2`] || 0);
      return {
        monthIndex: i,
        label,
        ingresos,
        gastos,
        balance: ingresos - gastos,
      };
    });

    const buckets = new Map();
    const ensureBucket = (id, category, kind, preferredColor = null) => {
      if (!buckets.has(id)) {
        buckets.set(id, {
          id,
          category,
          kind,
          preferredColor,
          values: Array(12).fill(0),
        });
      }
      return buckets.get(id);
    };

    for (const cat of categorias) {
      if (desactivadasEmulacion.has(`cat:${cat.nombre}`)) continue;
      const b = ensureBucket(`cat:${cat.nombre}`, cat.nombre, "categoria", cat.color || null);
      for (let m = 1; m <= 12; m++) {
        b.values[m - 1] += totalMesCategoriaEfectiva(cat.nombre, m);
      }
    }

    for (const p of prestamosActivos) {
      if (desactivadasEmulacion.has(`prestamo:${p.id}`)) continue;
      const b = ensureBucket("rubro:prestamos", "Préstamos", "prestamo", "#a23e2e");
      for (let m = 1; m <= 12; m++) {
        b.values[m - 1] += totalMesPrestamo(p, m);
      }
    }

    for (const c of contratosActivos) {
      if (desactivadasEmulacion.has(`contrato:${c.id}`)) continue;
      const b = ensureBucket("rubro:contratos", "Contratos y servicios", "contrato", "#b8892b");
      for (let m = 1; m <= 12; m++) {
        b.values[m - 1] += totalMesContrato(c, m);
      }
    }

    for (let idx = 0; idx < tarjetasConPagoMinimo.length; idx++) {
      const t = tarjetasConPagoMinimo[idx];
      const keyRD = `tarjeta:${t.id || idx}-rd`;
      const keyUSD = `tarjeta:${t.id || idx}-usd`;
      const usaRD = tarjetaTieneFilaRD(t) && !desactivadasEmulacion.has(keyRD);
      const usaUSD = tarjetaTieneFilaUSD(t) && !desactivadasEmulacion.has(keyUSD);
      if (!usaRD && !usaUSD) continue;
      const b = ensureBucket("rubro:tarjetas-min", "Tarjetas (pagos/mínimos)", "tarjeta", "#c05621");
      for (let m = 1; m <= 12; m++) {
        if (usaRD) b.values[m - 1] += totalMesTarjetaMinimo(t, m, "RD");
        if (usaUSD) b.values[m - 1] += totalMesTarjetaMinimo(t, m, "USD");
      }
    }

    if (!desactivadasEmulacion.has("tarjeta-pendiente")) {
      let sumaTP = 0;
      const valsTP = Array(12).fill(0);
      for (let m = 1; m <= 12; m++) {
        const v = totalMesTarjetaPendiente(m);
        valsTP[m - 1] = v;
        sumaTP += v;
      }
      if (sumaTP > 0) {
        const b = ensureBucket("rubro:tarjeta-pendiente", "Tarjetas (consumos)", "tarjeta-pendiente", "#d97706");
        for (let m = 0; m < 12; m++) b.values[m] += valsTP[m];
      }
    }

    for (const meta of metasActivas) {
      if (desactivadasEmulacion.has(`meta:${meta.id}`)) continue;
      const b = ensureBucket("rubro:metas", "Metas de ahorro", "meta", "#2b6cb0");
      for (let m = 1; m <= 12; m++) {
        b.values[m - 1] += totalMesMeta(meta, m);
      }
    }

    for (const catNombre of categoriasEventosUnicas) {
      if (desactivadasEmulacion.has(`evento:${catNombre}`)) continue;
      const b = ensureBucket(`evento:${catNombre}`, catNombre, "evento");
      for (let m = 1; m <= 12; m++) {
        b.values[m - 1] += totalMesEventoCategoria(catNombre, m);
      }
    }

    for (const orden of ordenesConGasto) {
      if (desactivadasEmulacion.has(`orden:${orden.id}`)) continue;
      const b = ensureBucket("rubro:ordenes", "Órdenes de compra", "orden", "#6b46c1");
      for (let m = 1; m <= 12; m++) {
        b.values[m - 1] += totalMesOrden(orden, m);
      }
    }

    for (const vacacion of vacacionesConGasto) {
      if (desactivadasEmulacion.has(`vacacion:${vacacion.categoriaGasto}`)) continue;
      const b = ensureBucket("rubro:vacaciones", "Vacaciones", "vacacion", "#0f766e");
      for (let m = 1; m <= 12; m++) {
        b.values[m - 1] += getCeldaVacacion(vacacion, m, "Q1") + getCeldaVacacion(vacacion, m, "Q2");
      }
    }

    for (const renovacion of renovacionesConGasto) {
      if (desactivadasEmulacion.has(`renovacion:${renovacion.categoriaGasto}`)) continue;
      const b = ensureBucket("rubro:renovaciones", "Renovaciones", "renovacion", "#975a16");
      for (let m = 1; m <= 12; m++) {
        b.values[m - 1] += getCeldaRenovacion(renovacion, m, "Q1") + getCeldaRenovacion(renovacion, m, "Q2");
      }
    }

    for (const seg of segurosConCuotas) {
      if (desactivadasEmulacion.has(`seguro:${seg.id}`)) continue;
      const b = ensureBucket("rubro:seguros", "Seguros en cuotas", "seguro", "#2e8b57");
      for (let m = 1; m <= 12; m++) {
        b.values[m - 1] += getCeldaSeguroCuota(seg, m, "Q1") + getCeldaSeguroCuota(seg, m, "Q2");
      }
    }

    if (diezmoMensual > 0 && !desactivadasEmulacion.has("diezmo")) {
      const b = ensureBucket("rubro:diezmo", "Diezmo", "diezmo", "#5b7a5b");
      for (let m = 0; m < 12; m++) b.values[m] += diezmoMensual;
    }

    if (ahorroMensual > 0 && !desactivadasEmulacion.has("ahorro")) {
      const b = ensureBucket("rubro:ahorro", "Modo Ahorro", "ahorro", "#4a6a8a");
      for (let m = 0; m < 12; m++) b.values[m] += ahorroMensual;
    }

    const rawSeries = [...buckets.values()]
      .map((item) => ({
        ...item,
        total: item.values.reduce((s, v) => s + v, 0),
      }))
      .filter((item) => item.total > 0)
      .sort((a, b) => b.total - a.total);

    const series = rawSeries.map((item, idx) => ({
      id: item.id,
      category: item.category,
      kind: item.kind,
      values: item.values,
      total: item.total,
      color: item.preferredColor || PRESUPUESTO_LINE_COLORS[idx % PRESUPUESTO_LINE_COLORS.length],
    }));

    return { months, series };
  }, [
    presupuestoIngresosAnual,
    totalPorQuincenaGlobal,
    categorias,
    desactivadasEmulacion,
    presupuestoEfectivo,
    prestamosActivos,
    contratosActivos,
    tarjetasConPagoMinimo,
    tipoCambio,
    metasActivas,
    eventosConGasto,
    categoriasEventosUnicas,
    nombresCategoriasManuales,
    ordenesConGasto,
    vacacionesConGasto,
    renovacionesConGasto,
    segurosConCuotas,
    diezmoMensual,
    ahorroMensual,
    year,
    ingresoMensual,
    aportadoPorCuenta,
    movimientos,
    diasCobro,
  ]);

  const ingresoQuincenal = ingresoMensual / 2;

  const getIngresoEsperadoQuincena = (mes, q) => {
    const totalQ = presupuestoIngresosAnual?.ingresosPorQuincena?.[`${mes}-${q}`]?.total;
    return Number.isFinite(totalQ) && totalQ > 0 ? totalQ : ingresoQuincenal;
  };

  const asignacionesGastoPorCelda = useMemo(() => {
    const map = {};
    for (const a of asignacionesExtraordinarias || []) {
      if (!a || Number(a.year) !== Number(year)) continue;
      if (a.destinoTipo !== "gasto" || !a.categoriaGasto || !a.quincena) continue;
      const key = `${a.categoriaGasto}-${a.quincena}`;
      if (!map[key]) map[key] = { total: 0, sinMerge: 0, items: [] };
      const monto = Number(a.montoDOP ?? a.montoOriginal) || 0;
      map[key].total += monto;
      if (!a.aplicadoAPresupuesto) map[key].sinMerge += monto;
      map[key].items.push(a);
    }
    return map;
  }, [asignacionesExtraordinarias, year]);

  const asignacionesDeudaPorCelda = useMemo(() => {
    const map = {};
    for (const a of asignacionesExtraordinarias || []) {
      if (!a || Number(a.year) !== Number(year) || !a.destinoId || !a.quincena) continue;
      if (a.destinoTipo === "tarjeta") {
        const monKey = a.moneda === "USD" ? "USD" : "RD";
        const key = `tarjeta-${a.destinoId}-${monKey}-${a.quincena}`;
        if (!map[key]) map[key] = { total: 0, items: [] };
        map[key].total += Number(a.montoDOP ?? a.montoOriginal) || 0;
        map[key].items.push(a);
      } else if (a.destinoTipo === "prestamo") {
        const key = `prestamo-${a.destinoId}-${a.quincena}`;
        if (!map[key]) map[key] = { total: 0, items: [] };
        map[key].total += Number(a.montoDOP ?? a.montoOriginal) || 0;
        map[key].items.push(a);
      }
    }
    return map;
  }, [asignacionesExtraordinarias, year]);

  const totalAsignacionesYear = useMemo(() => {
    let count = 0;
    let total = 0;
    for (const a of asignacionesExtraordinarias || []) {
      if (!a || Number(a.year) !== Number(year)) continue;
      count += 1;
      total += Number(a.montoDOP ?? a.montoOriginal) || 0;
    }
    return { count, total };
  }, [asignacionesExtraordinarias, year]);

  const excedeQuincena = (mes, q) => {
    const ingQ = getIngresoEsperadoQuincena(mes, q);
    return ingQ > 0 && (totalPorQuincenaGlobal[`${mes}-${q}`] || 0) > ingQ;
  };

  const hoy = new Date();
  const { year: yearActualConfig, month: mesActual, quincena: quincenaActual } = useMemo(() => periodoActualConfigurado(diasCobro, hoy), [diasCobro]);
  const ingresoQuincenaActualEsperado = getIngresoEsperadoQuincena(mesActual, quincenaActual);
  const excesoActual =
    yearActualConfig === year && ingresoQuincenaActualEsperado > 0
      ? (totalPorQuincenaGlobal[`${mesActual}-${quincenaActual}`] || 0) - ingresoQuincenaActualEsperado
      : 0;
  const quincenasExcedidas = useMemo(() => {
    let count = 0;
    for (let m = 1; m <= 12; m++) {
      if (excedeQuincena(m, "Q1")) count++;
      if (excedeQuincena(m, "Q2")) count++;
    }
    return count;
  }, [totalPorQuincenaGlobal, ingresoQuincenal, presupuestoIngresosAnual]);

  const comparacionActual = useMemo(() => {
    if (year !== yearActualConfig) return [];
    return categorias
      .map((cat) => {
        const resultado = consumoPresupuesto({
          presupuesto: presupuestoEfectivo,
          movimientos: movimientos || [],
          categoria: cat.nombre,
          year,
          month: mesActual,
          quincena: quincenaActual,
          diasCobro,
        });
        if (!resultado) return null;
        return { nombre: cat.nombre, ...resultado };
      })
      .filter(Boolean)
      .sort((a, b) => b.pct - a.pct);
  }, [categorias, presupuestoEfectivo, movimientos, year, mesActual, quincenaActual, yearActualConfig, diasCobro]);


  if (categorias.length === 0 && prestamosActivos.length === 0 && metasActivas.length === 0 && eventosConGasto.length === 0 && ordenesConGasto.length === 0 && vacacionesConGasto.length === 0 && renovacionesConGasto.length === 0 && segurosConCuotas.length === 0) {
    return (
      <div style={{ textAlign: "center", padding: "2.5rem 1rem", color: "var(--ink-soft)", fontSize: 13 }}>
        Todavía no has creado ninguna categoría propia. Ve a{" "}
        <strong style={{ color: "var(--ink)" }}>Presupuesto → Categoría de gasto</strong> y usa "Nueva
        categoría" para agregar las que quieras presupuestar aquí.
      </div>
    );
  }

  const handleBlur = async (categoria, mes, quincena, value) => {
    // Protección extra: si esta categoría está bloqueada para asignación
    // manual (solo canjeable por puntos), no se guarda nada aunque llegue
    // a dispararse el evento — el input ya es de solo lectura, esto es un
    // respaldo por si acaso.
    const catInfo = categorias.find((c) => c.nombre === categoria);
    if (catInfo?.soloAsignablePorPuntos || esCategoriaNoEsencial(categorias, categoria)) return;

    const key = `${categoria}-${mes}-${quincena}`;
    const cleanStr = String(value ?? "").replace(/,/g, "").trim();
    const num = parseFloat(cleanStr);
    const validNum = Number.isFinite(num) && num > 0 ? num : 0;
    setSavingKey(key);
    try {
      if (esVistaCompartida && infoCompartido?.titularEmail) {
        await setPresupuestoCeldaCompartida(
          year,
          categoria,
          mes,
          quincena,
          validNum,
          infoCompartido.titularEmail,
          infoCompartido.titularUid
        );
      } else {
        await setPresupuestoCelda(year, categoria, mes, quincena, validNum);
      }
    } finally {
      setSavingKey(null);
    }
  };

  const handleBlurPrestamo = async (prestamo, mes, quincena, value) => {
    if (!prestamo?.id || esVistaCompartida) return;
    const cleanStr = String(value ?? "").replace(/,/g, "").trim();
    const num = parseFloat(cleanStr);
    const validNum = Number.isFinite(num) && num > 0 ? num : 0;
    const baseVal = getCeldaPrestamoBase(prestamo, mes, quincena);
    const key = `prestamo-${prestamo.id}-${mes}-${quincena}`;
    setSavingKey(key);
    try {
      if (Math.abs(validNum - baseVal) < 0.005) {
        await quitarPrestamoPresupuestoCelda(prestamo.id, year, mes, quincena);
      } else {
        await setPrestamoPresupuestoCelda(prestamo.id, year, mes, quincena, validNum);
      }
    } finally {
      setSavingKey(null);
    }
  };

  const handleBlurContrato = async (contrato, mes, quincena, value) => {
    if (!contrato?.id || esVistaCompartida) return;
    const cleanStr = String(value ?? "").replace(/,/g, "").trim();
    const num = parseFloat(cleanStr);
    const validNum = Number.isFinite(num) && num > 0 ? num : 0;
    const baseVal = getCeldaContratoBase(contrato, mes, quincena);
    const key = `contrato-${contrato.id}-${mes}-${quincena}`;
    setSavingKey(key);
    try {
      if (Math.abs(validNum - baseVal) < 0.005) {
        await quitarContratoPresupuestoCelda(contrato.id, year, mes, quincena);
      } else {
        await setContratoPresupuestoCelda(contrato.id, year, mes, quincena, validNum);
      }
    } finally {
      setSavingKey(null);
    }
  };

  const handleBlurTarjeta = async (tarjeta, mes, quincena, moneda, value) => {
    if (!tarjeta?.id || esVistaCompartida) return;
    const cleanStr = String(value ?? "").replace(/,/g, "").trim();
    const num = parseFloat(cleanStr);
    const validNum = Number.isFinite(num) && num > 0 ? num : 0;
    const baseVal = getCeldaTarjetaMinimoBase(tarjeta, mes, quincena, moneda);
    const key = `tarjeta-${tarjeta.id}-${moneda}-${mes}-${quincena}`;
    setSavingKey(key);
    try {
      if (Math.abs(validNum - baseVal) < 0.005) {
        await quitarTarjetaPresupuestoCelda(tarjeta.id, year, mes, quincena, moneda);
      } else {
        await setTarjetaPresupuestoCelda(tarjeta.id, year, mes, quincena, moneda, validNum);
      }
    } finally {
      setSavingKey(null);
    }
  };

  const cellStyle = {
    border: "none",
    background: "transparent",
    textAlign: "right",
    padding: "6px 4px",
    fontSize: 11,
    fontFamily: "IBM Plex Mono, monospace",
    color: "var(--ink)",
    width: "100%",
    minWidth: 52,
    height: "100%",
    minHeight: 28,
    display: "block",
    boxSizing: "border-box",
  };
  const columnaQuincena = (mes, quincena) => 2 + (mes - 1) * 2 + (quincena === "Q2" ? 1 : 0);

  const mostrarVistaMovil = esMovil;

  const getCeldaTarjetasMinimoTodos = (mes, quincena) => {
    let total = 0;
    for (let idx = 0; idx < tarjetasConPagoMinimo.length; idx++) {
      const t = tarjetasConPagoMinimo[idx];
      const keyRD = `tarjeta:${t.id || idx}-rd`;
      const keyUSD = `tarjeta:${t.id || idx}-usd`;
      if (tarjetaTieneFilaRD(t) && !desactivadasEmulacion.has(keyRD)) {
        total += getCeldaTarjetaMinimo(t, mes, quincena, "RD");
      }
      if (tarjetaTieneFilaUSD(t) && !desactivadasEmulacion.has(keyUSD)) {
        total += getCeldaTarjetaMinimo(t, mes, quincena, "USD");
      }
    }
    if (!desactivadasEmulacion.has("tarjeta-pendiente")) {
      total += getCeldaTarjetaPendiente(mes, quincena);
    }
    return total;
  };

  const getCeldaMetasTodos = (mes, quincena) =>
    metasActivas
      .filter((meta) => !desactivadasEmulacion.has(`meta:${meta.id}`))
      .reduce((s, meta) => s + getCeldaMeta(meta, mes, quincena), 0);

  const getCeldaDiezmoMes = (_mes, alcance) => {
    if (diezmoMensual <= 0 || desactivadasEmulacion.has("diezmo")) return 0;
    return alcance === "MES" ? getCeldaDiezmo() * 2 : getCeldaDiezmo();
  };

  const getCeldaAhorroMes = (_mes, alcance) => {
    if (ahorroMensual <= 0 || desactivadasEmulacion.has("ahorro")) return 0;
    return alcance === "MES" ? getCeldaAhorroAuto() * 2 : getCeldaAhorroAuto();
  };

  const getCeldaOrdenesSupermercado = (mes, quincena) =>
    ordenesConGasto
      .filter((orden) => !desactivadasEmulacion.has(`orden:${orden.id}`))
      .reduce((s, orden) => s + getCeldaOrden(orden, mes, quincena), 0);

  const getCeldaSegurosTodos = (mes, quincena) =>
    segurosConCuotas
      .filter((seg) => !desactivadasEmulacion.has(`seguro:${seg.id}`))
      .reduce((s, seg) => s + getCeldaSeguroCuota(seg, mes, quincena), 0);

  const getEntidadOrdenesSupermercado = (mes, alcance) => {
    const quincenas = alcance === "MES" ? ["Q1", "Q2"] : [alcance];
    const activasEnPeriodo = ordenesConGasto.filter((orden) => {
      if (desactivadasEmulacion.has(`orden:${orden.id}`)) return false;
      const p = periodoProximoOrdenCompra(orden, diasCobro);
      return Boolean(p && p.year === year && p.month === mes && quincenas.includes(p.quincena));
    });
    if (activasEnPeriodo.length === 0) return null;
    const preferida =
      activasEnPeriodo.find((o) => o.estado !== "Completada") || activasEnPeriodo[0];
    const tienda = resolverTiendaOrdenCompra(preferida, entidades, products);
    return tienda?.entidad || null;
  };

  const getIngresoMesMovil = (mes, alcance) => {
    if (alcance === "MES") {
      return (getIngresoEsperadoQuincena(mes, "Q1") || 0) + (getIngresoEsperadoQuincena(mes, "Q2") || 0);
    }
    return getIngresoEsperadoQuincena(mes, alcance) || 0;
  };

  const getIngresoReportadoMovil = (mes, alcance) => {
    if (alcance === "MES") {
      const q1 = presupuestoIngresosAnual.ingresosPorQuincena[`${mes}-Q1`];
      const q2 = presupuestoIngresosAnual.ingresosPorQuincena[`${mes}-Q2`];
      const count = (q1?.reportado ? 1 : 0) + (q2?.reportado ? 1 : 0);
      return { reportado: count > 0, parcial: count === 1 };
    }
    const info = presupuestoIngresosAnual.ingresosPorQuincena[`${mes}-${alcance}`];
    return { reportado: Boolean(info?.reportado), parcial: false };
  };

  // Desglose por entidad para la hoja de detalle móvil: muestra exactamente
  // cuánto corresponde pagar a cada banco/entidad/servicio que conforma el total.
  const getDesgloseEntidadesMovil = (itemId, mes, alcance) => {
    const quincenas = alcance === "MES" ? ["Q1", "Q2"] : [alcance];
    const buscarEntidad = (entidadId, nombreFallback) => {
      if (entidadId) {
        const porId = (entidades || []).find((e) => e.docId === entidadId || e.id === entidadId);
        if (porId) return porId;
      }
      const n = String(nombreFallback || "").trim().toLowerCase();
      if (n) {
        const porNombre = (entidades || []).find((e) => String(e.name || "").trim().toLowerCase() === n);
        if (porNombre) return porNombre;
      }
      return nombreFallback ? { name: String(nombreFallback).trim() } : null;
    };

    const etiquetaQuincena = (q1Val, q2Val) => {
      if (alcance !== "MES") return null;
      if (q1Val > 0 && q2Val > 0) {
        return `Q1 $${Math.round(q1Val).toLocaleString("es")} · Q2 $${Math.round(q2Val).toLocaleString("es")}`;
      }
      if (q1Val > 0) return "1ra quincena";
      if (q2Val > 0) return "2da quincena";
      return null;
    };

    // Movimientos dentro del periodo (mes + alcance) para verificar pagos ya realizados
    const movsPeriodo = (movimientos || []).filter((m) => {
      if (!m?.date) return false;
      const esEgreso =
        m.type === "Gasto" ||
        m.type === "Pago de préstamo" ||
        m.type === "Pago de tarjeta" ||
        m.type === "Pago de membresía" ||
        m.type === "Pago de servicio";
      if (!esEgreso) return false;
      const info = clasificarFecha(m.date, diasCobro);
      if (!info || info.year !== year || info.month !== mes) return false;
      return quincenas.includes(info.quincena);
    });

    if (itemId === "sys:prestamos") {
      const rows = [];
      for (const p of prestamosActivos) {
        if (desactivadasEmulacion.has(`prestamo:${p.id}`)) continue;
        const q1 = quincenas.includes("Q1") ? getCeldaPrestamo(p, mes, "Q1") : 0;
        const q2 = quincenas.includes("Q2") ? getCeldaPrestamo(p, mes, "Q2") : 0;
        const monto = q1 + q2;
        if (monto <= 0) continue;

        const entidadObj = buscarEntidad(p.entidadId, p.entidadName);
        const entidadNombre = entidadObj?.name || p.entidadName || "Entidad sin asignar";
        const diaInicio =
          p.fechaInicio && typeof p.fechaInicio === "string" ? Number(p.fechaInicio.split("-")[2]) || null : null;
        const pagado = movsPeriodo
          .filter(
            (m) =>
              (m.category === "Pago de préstamo" || m.type === "Pago de préstamo") &&
              ((p.id && m.prestamoId === p.id) || (p.numero && m.prestamoNumero === p.numero))
          )
          .reduce((s, m) => s + (Number(m.amount) || 0), 0);

        const subPartes = [
          p.numero ? `Préstamo ${p.numero}` : "Préstamo",
          diaInicio ? `Día ${diaInicio}` : null,
          etiquetaQuincena(q1, q2),
        ].filter(Boolean);

        rows.push({
          id: `prestamo:${p.id}`,
          entidad: entidadObj || { name: entidadNombre },
          titulo: entidadNombre,
          subtitulo: subPartes.join(" · "),
          monto,
          pagado,
        });
      }
      rows.sort((a, b) => b.monto - a.monto);
      return { tituloSeccion: "Cuotas por entidad", items: rows };
    }

    if (itemId === "sys:contratos") {
      const rows = [];
      for (const c of contratosActivos) {
        if (desactivadasEmulacion.has(`contrato:${c.id}`)) continue;
        const q1 = quincenas.includes("Q1") ? getCeldaContrato(c, mes, "Q1") : 0;
        const q2 = quincenas.includes("Q2") ? getCeldaContrato(c, mes, "Q2") : 0;
        const monto = q1 + q2;
        if (monto <= 0) continue;

        const entidadObj = buscarEntidad(c.entidadId, c.entidadName || c.nombre);
        const entidadNombre = entidadObj?.name || c.entidadName || c.nombre || "Servicio";
        const pagado = movsPeriodo
          .filter(
            (m) =>
              (m.category === "Pago de servicio" || m.type === "Pago de servicio" || /contrato/i.test(m.category || "")) &&
              c.id &&
              m.contratoId === c.id
          )
          .reduce((s, m) => s + (Number(m.amount) || 0), 0);

        const subPartes = [
          c.nombre && c.nombre.toLowerCase() !== entidadNombre.toLowerCase() ? c.nombre : null,
          c.diaPago ? `Día ${c.diaPago}` : null,
          etiquetaQuincena(q1, q2),
        ].filter(Boolean);

        rows.push({
          id: `contrato:${c.id}`,
          entidad: entidadObj || { name: entidadNombre },
          titulo: entidadNombre,
          subtitulo: subPartes.join(" · ") || "Contrato activo",
          monto,
          pagado,
        });
      }
      rows.sort((a, b) => b.monto - a.monto);
      return { tituloSeccion: "Cuotas por entidad", items: rows };
    }

    if (itemId === "sys:tarjetas") {
      const mapTarjetas = new Map();
      for (let idx = 0; idx < tarjetasConPagoMinimo.length; idx++) {
        const t = tarjetasConPagoMinimo[idx];
        const keyRD = `tarjeta:${t.id || idx}-rd`;
        const keyUSD = `tarjeta:${t.id || idx}-usd`;
        let q1 = 0;
        let q2 = 0;
        let usaRD = false;
        let usaUSD = false;

        if (tarjetaTieneFilaRD(t) && !desactivadasEmulacion.has(keyRD)) {
          const v1 = quincenas.includes("Q1") ? getCeldaTarjetaMinimo(t, mes, "Q1", "RD") : 0;
          const v2 = quincenas.includes("Q2") ? getCeldaTarjetaMinimo(t, mes, "Q2", "RD") : 0;
          if (v1 + v2 > 0) usaRD = true;
          q1 += v1;
          q2 += v2;
        }
        if (tarjetaTieneFilaUSD(t) && !desactivadasEmulacion.has(keyUSD)) {
          const v1 = quincenas.includes("Q1") ? getCeldaTarjetaMinimo(t, mes, "Q1", "USD") : 0;
          const v2 = quincenas.includes("Q2") ? getCeldaTarjetaMinimo(t, mes, "Q2", "USD") : 0;
          if (v1 + v2 > 0) usaUSD = true;
          q1 += v1;
          q2 += v2;
        }

        if (q1 + q2 > 0) {
          const k = t.id || `idx-${idx}`;
          const entidadObj = buscarEntidad(t.entidadId, t.entidadName || t.banco || t.nombre);
          const entidadNombre = entidadObj?.name || t.entidadName || t.banco || t.nombre || "Tarjeta";
          mapTarjetas.set(k, {
            id: `tarjeta:${k}`,
            tarjeta: t,
            entidad: entidadObj || { name: entidadNombre },
            entidadNombre,
            titulo: t.alias || t.nombre || entidadNombre,
            q1,
            q2,
            usaRD,
            usaUSD,
            consumosPendientes: 0,
          });
        }
      }

      // Consumos con tarjeta cuya fecha de pago cae en este periodo
      if (!desactivadasEmulacion.has("tarjeta-pendiente")) {
        for (const q of quincenas) {
          const { fechaInicio, fechaFin } = rangoFechasQuincenaConfigurado(year, mes, q, diasCobro);
          for (const m of movimientos || []) {
            if (!esMovimientoConsumoTarjeta(m)) continue;
            const fechaPago = fechaPagoEfectivaMovimientoTarjeta(m, tarjetas);
            if (!fechaPago || fechaPago < fechaInicio || fechaPago > fechaFin) continue;
            const amt = Number(m.amount) || 0;
            if (amt <= 0) continue;
            const tRef =
              (m.tarjetaId && (tarjetas || []).find((x) => x.id === m.tarjetaId)) ||
              (m.tarjetaNombre &&
                (tarjetas || []).find(
                  (x) =>
                    String(x.nombre || "").trim().toLowerCase() === String(m.tarjetaNombre).trim().toLowerCase() ||
                    String(x.alias || "").trim().toLowerCase() === String(m.tarjetaNombre).trim().toLowerCase()
                )) ||
              null;
            const k = tRef?.id || m.tarjetaId || m.tarjetaNombre || "sin-tarjeta";
            if (!mapTarjetas.has(k)) {
              const entidadObj = buscarEntidad(tRef?.entidadId, tRef?.entidadName || tRef?.banco || m.tarjetaNombre || "Tarjeta");
              const entidadNombre = entidadObj?.name || tRef?.entidadName || tRef?.banco || m.tarjetaNombre || "Tarjeta";
              const tituloBase = tRef?.alias || tRef?.nombre || m.tarjetaNombre || "Tarjeta de crédito";
              mapTarjetas.set(k, {
                id: `tarjeta:${k}`,
                tarjeta: tRef || null,
                entidad: entidadObj || { name: entidadNombre },
                entidadNombre,
                titulo: tRef?.ultimos4 ? `${tituloBase} •••• ${tRef.ultimos4}` : tituloBase,
                q1: 0,
                q2: 0,
                usaRD: false,
                usaUSD: false,
                consumosPendientes: 0,
                conceptos: [],
              });
            }
            const entry = mapTarjetas.get(k);
            if (!entry.conceptos) entry.conceptos = [];
            const concepto = String(m.description || m.category || "Consumo").trim();
            if (concepto && !entry.conceptos.includes(concepto)) {
              entry.conceptos.push(concepto);
            }
            if (q === "Q1") entry.q1 += amt;
            else entry.q2 += amt;
            entry.consumosPendientes += amt;
          }
        }
      }

      const rows = [...mapTarjetas.values()].map((entry) => {
        const monto = entry.q1 + entry.q2;
        const pagado = movsPeriodo
          .filter(
            (m) =>
              (m.category === "Pago de tarjeta" || m.type === "Pago de tarjeta") &&
              entry.tarjeta?.id &&
              m.tarjetaId === entry.tarjeta.id
          )
          .reduce((s, m) => s + (Number(m.amount) || 0), 0);
        const monedas = [entry.usaRD ? "RD$" : null, entry.usaUSD ? "USD" : null].filter(Boolean).join(" + ");
        const conceptosTexto =
          entry.conceptos && entry.conceptos.length > 0
            ? `Incluye: ${entry.conceptos.slice(0, 2).join(", ")}${entry.conceptos.length > 2 ? ` (+${entry.conceptos.length - 2})` : ""}`
            : null;
        const subPartes = [
          entry.entidadNombre && entry.entidadNombre.toLowerCase() !== entry.titulo.toLowerCase()
            ? entry.entidadNombre
            : null,
          entry.tarjeta?.fechaPago ? `Pago día ${entry.tarjeta.fechaPago}` : null,
          conceptosTexto || monedas || (entry.consumosPendientes > 0 ? "Consumos del ciclo" : null),
          etiquetaQuincena(entry.q1, entry.q2),
        ].filter(Boolean);

        return {
          id: entry.id,
          entidad: entry.entidad,
          titulo: entry.titulo,
          subtitulo: subPartes.join(" · ") || "Tarjeta de crédito",
          monto,
          pagado,
        };
      });
      rows.sort((a, b) => b.monto - a.monto);
      return { tituloSeccion: "Pagos por tarjeta / entidad", items: rows };
    }

    if (itemId === "sys:ahorro") {
      const rows = [];
      for (const meta of metasActivas) {
        if (desactivadasEmulacion.has(`meta:${meta.id}`)) continue;
        const q1 = quincenas.includes("Q1") ? getCeldaMeta(meta, mes, "Q1") : 0;
        const q2 = quincenas.includes("Q2") ? getCeldaMeta(meta, mes, "Q2") : 0;
        const monto = q1 + q2;
        if (monto <= 0) continue;
        const cta = (cuentas || []).find((c) => c.id === meta.cuentaId);
        const entidadObj = buscarEntidad(cta?.entidadId, cta?.entidadName || cta?.banco || meta.nombre);
        const destino = entidadObj?.name || cta?.nombre || "Meta de ahorro";
        const subPartes = [
          cta?.nombre && cta.nombre.toLowerCase() !== destino.toLowerCase() ? cta.nombre : destino,
          etiquetaQuincena(q1, q2),
        ].filter(Boolean);
        rows.push({
          id: `meta:${meta.id}`,
          entidad: entidadObj || { name: meta.nombre || "Meta" },
          titulo: meta.nombre || "Meta de ahorro",
          subtitulo: subPartes.join(" · "),
          monto,
          pagado: 0,
        });
      }
      const ahorroAuto = getCeldaAhorroMes(mes, alcance);
      if (ahorroAuto > 0) {
        rows.push({
          id: "ahorro-auto",
          entidad: { name: "Ahorro" },
          titulo: "Ahorro automático",
          subtitulo: ahorroConfig?.porcentaje ? `${ahorroConfig.porcentaje}% del ingreso` : "Reserva automática",
          monto: ahorroAuto,
          pagado: 0,
        });
      }
      rows.sort((a, b) => b.monto - a.monto);
      return { tituloSeccion: "Destino del ahorro", items: rows };
    }

    if (itemId === "sys:supermercado") {
      const rows = [];
      for (const orden of ordenesConGasto) {
        if (desactivadasEmulacion.has(`orden:${orden.id}`)) continue;
        const p = periodoProximoOrdenCompra(orden, diasCobro);
        if (!p || p.year !== year || p.month !== mes || !quincenas.includes(p.quincena)) continue;
        const q1 = quincenas.includes("Q1") ? getCeldaOrden(orden, mes, "Q1") : 0;
        const q2 = quincenas.includes("Q2") ? getCeldaOrden(orden, mes, "Q2") : 0;
        const monto = q1 + q2;

        const tienda = resolverTiendaOrdenCompra(orden, entidades, products);
        const cant = Array.isArray(orden.items) ? orden.items.length : 0;
        const comprados = Array.isArray(orden.items) ? orden.items.filter((x) => x?.comprado).length : 0;
        const completada = orden.estado === "Completada";
        const pagadoOrden = completada
          ? (orden.movimientoId
              ? Number((movimientos || []).find((m) => m.id === orden.movimientoId)?.amount) || monto
              : monto)
          : 0;
        const subPartes = [
          orden.folio || null,
          comprados > 0 && !completada ? `${comprados}/${cant} en carrito` : `${cant} ${cant === 1 ? "producto" : "productos"}`,
          completada ? "Completada" : orden.estado || "Activa",
          etiquetaQuincena(q1, q2),
        ].filter(Boolean);

        rows.push({
          id: `orden:${orden.id}`,
          ordenId: orden.id,
          completada,
          entidad: tienda.entidad,
          titulo: tienda.entidadName || CATEGORIA_ORDEN_SUPERMERCADO,
          subtitulo: subPartes.join(" · "),
          monto,
          pagado: pagadoOrden,
        });
      }
      rows.sort((a, b) => b.monto - a.monto);
      return { tituloSeccion: "Órdenes de compra activas", items: rows };
    }

    if (itemId === "sys:seguros") {
      const rows = [];
      for (const seg of segurosConCuotas) {
        if (desactivadasEmulacion.has(`seguro:${seg.id}`)) continue;
        const q1 = quincenas.includes("Q1") ? getCeldaSeguroCuota(seg, mes, "Q1") : 0;
        const q2 = quincenas.includes("Q2") ? getCeldaSeguroCuota(seg, mes, "Q2") : 0;
        const monto = q1 + q2;
        if (monto <= 0) continue;

        const cuotasSeg = obtenerCuotasSeguroActivas(seg);
        const cuotasPeriodo = cuotasSeg.filter((c) => {
          const info = periodoDeFechaCuota(c.fechaVencimiento, diasCobro);
          return info && info.year === year && info.month === mes && quincenas.includes(info.quincena);
        });
        const pagadoSeg = cuotasPeriodo
          .filter((c) => c.pagada)
          .reduce((s, c) => s + (Number(c.monto) || 0), 0);
        const entidadObj = buscarEntidad(seg.entidadId, seg.entidadName || seg.nombre);
        const plan = seg.planCuotas || {};
        const subPartes = [
          cuotasPeriodo.length > 0
            ? cuotasPeriodo.map((c) => `Cuota ${c.numero}/${cuotasSeg.length}`).join(", ")
            : null,
          plan.tarjetaNombre ? `Tarjeta ${plan.tarjetaNombre}` : plan.metodoPago || null,
          etiquetaQuincena(q1, q2),
        ].filter(Boolean);

        rows.push({
          id: `seguro:${seg.id}`,
          entidad: entidadObj || { name: seg.entidadName || seg.nombre || "Seguro" },
          titulo: seg.nombre || seg.entidadName || "Seguro",
          subtitulo: subPartes.join(" · "),
          monto,
          pagado: pagadoSeg,
        });
      }
      rows.sort((a, b) => b.monto - a.monto);
      return { tituloSeccion: "Cuotas de seguro del periodo", items: rows };
    }

    if (typeof itemId === "string" && itemId.startsWith("cat:")) {
      const catNombre = itemId.slice(4);
      const target = catNombre.trim().toLowerCase();
      const rows = [];

      // 1. Eventos del calendario con entidad/monto en esta categoría y periodo
      for (const ev of eventosConGasto) {
        if (String(ev.categoriaGasto || "").trim().toLowerCase() !== target) continue;
        const q1 = quincenas.includes("Q1") ? getCeldaEvento(ev, mes, "Q1") : 0;
        const q2 = quincenas.includes("Q2") ? getCeldaEvento(ev, mes, "Q2") : 0;
        const monto = q1 + q2;
        if (monto <= 0) continue;
        const entidadObj = buscarEntidad(ev.entidadId, ev.entidadName || ev.titulo || catNombre);
        const entidadNombre = entidadObj?.name || ev.entidadName || ev.titulo || catNombre;
        const fechaParts = typeof ev.fecha === "string" ? ev.fecha.split("-") : [];
        const fechaCorta = fechaParts.length === 3 ? `${fechaParts[2]}/${fechaParts[1]}` : "";
        const subPartes = [
          ev.titulo && ev.titulo.toLowerCase() !== entidadNombre.toLowerCase() ? ev.titulo : null,
          fechaCorta ? `Agendado ${fechaCorta}` : null,
          etiquetaQuincena(q1, q2),
        ].filter(Boolean);
        rows.push({
          id: `ev:${ev.id}`,
          entidad: entidadObj || { name: entidadNombre },
          titulo: entidadNombre,
          subtitulo: subPartes.join(" · ") || "Evento agendado",
          monto,
          pagado: 0,
        });
      }

      if (rows.length > 0) {
        rows.sort((a, b) => b.monto - a.monto);
        return { tituloSeccion: "Detalle por entidad", items: rows };
      }

      // 2. Si hay movimientos con entidad en esta categoría durante el periodo, agrupar por entidad
      const porEntidad = new Map();
      for (const m of movsPeriodo) {
        if (String(m.category || "").trim().toLowerCase() !== target) continue;
        const nombreEnt = String(m.entidadName || "").trim();
        if (!nombreEnt) continue;
        const key = nombreEnt.toLowerCase();
        if (!porEntidad.has(key)) {
          const entidadObj = buscarEntidad(m.entidadId, nombreEnt);
          porEntidad.set(key, {
            id: `ent:${key}`,
            entidad: entidadObj || { name: nombreEnt },
            titulo: entidadObj?.name || nombreEnt,
            count: 0,
            monto: 0,
          });
        }
        const entry = porEntidad.get(key);
        entry.count += 1;
        entry.monto += Number(m.amount) || 0;
      }

      if (porEntidad.size > 0) {
        const entRows = [...porEntidad.values()]
          .sort((a, b) => b.monto - a.monto)
          .map((e) => ({
            id: e.id,
            entidad: e.entidad,
            titulo: e.titulo,
            subtitulo: `${e.count} ${e.count === 1 ? "registro" : "registros"} en el periodo`,
            monto: e.monto,
            pagado: e.monto,
          }));
        return { tituloSeccion: "Gastado por entidad", items: entRows };
      }
    }

    return { tituloSeccion: "", items: [] };
  };

  return (
    <div>
      {mostrarVistaMovil ? (
        <PresupuestoMovil
          year={year}
          initialMonth={mesActual}
          initialQuincena={quincenaActual}
          categorias={categorias}
          movimientos={movimientos}
          diasCobro={diasCobro}
          getCelda={getCelda}
          getCeldaEventoCategoria={getCeldaEventoCategoria}
          getCeldaPrestamosTodos={getCeldaPrestamosTodos}
          getCeldaContratosTodos={getCeldaContratosTodos}
          getCeldaTarjetasMinimoTodos={getCeldaTarjetasMinimoTodos}
          getCeldaMetasTodos={getCeldaMetasTodos}
          getCeldaDiezmoMes={getCeldaDiezmoMes}
          getCeldaAhorroMes={getCeldaAhorroMes}
          getCeldaOrdenesSupermercado={getCeldaOrdenesSupermercado}
          getEntidadOrdenesSupermercado={getEntidadOrdenesSupermercado}
          getCeldaSegurosTodos={getCeldaSegurosTodos}
          getIngresoMes={getIngresoMesMovil}
          getIngresoReportado={getIngresoReportadoMovil}
          getDesgloseEntidades={getDesgloseEntidadesMovil}
          onSaveCelda={handleBlur}
          onChangeYear={onChangeYear}
          onOpenChecklist={onOpenChecklist}
          onOpenOrden={onOpenOrden}
          esVistaCompartida={esVistaCompartida}
          savingKey={savingKey}
        />
      ) : (
        <>
      <style>{`
        ${mesActivo ? `.presupuesto-grid tbody tr > td:nth-child(${columnaQuincena(mesActivo, quincenaActiva)}) { box-shadow: inset 0 0 0 999px var(--sage-bg) !important; }` : ""}
        ${mesProximo ? `.presupuesto-grid tbody tr > td:nth-child(${columnaQuincena(mesProximo, quincenaProxima)}) { box-shadow: inset 0 0 0 999px var(--amber-bg) !important; }` : ""}
        .presupuesto-grid td:first-child,
        .presupuesto-grid th:first-child {
          position: sticky !important;
          left: 0 !important;
          z-index: 3 !important;
          background-clip: padding-box !important;
          box-shadow: 2px 0 6px rgba(0, 0, 0, 0.45) !important;
          opacity: 1 !important;
        }
        .presupuesto-grid th:first-child {
          z-index: 5 !important;
          background-color: var(--card) !important;
        }
        .presupuesto-grid tfoot td:first-child {
          z-index: 4 !important;
          background-color: var(--card) !important;
        }
      `}</style>

      {/* Barra compacta de Configuración, Alertas y Metodología (retraída por defecto para ver primero el desglose) */}
      <div style={{ marginBottom: 14 }}>
        <button
          type="button"
          onClick={togglePanelSuperior}
          style={{
            width: "100%",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            padding: "8px 14px",
            background: "var(--card)",
            border: "1px solid var(--line)",
            borderRadius: 10,
            cursor: "pointer",
            textAlign: "left",
            transition: "all 0.15s ease",
            boxShadow: "var(--shadow-sm)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", minWidth: 0, flex: 1 }}>
            <div
              style={{
                width: 26,
                height: 26,
                borderRadius: 7,
                background: "var(--sage-bg)",
                color: "var(--sage)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <Sliders size={14} />
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 12 }}>
              <span style={{ fontWeight: 700, color: "var(--ink)" }}>
                Configuración y Modelo:
              </span>
              <span style={{ color: "var(--ink-soft)" }}>
                {METODOLOGIAS[configMetodologia.metodologia]?.nombre || "Regla 50 / 30 / 20"}
              </span>

              {esVistaCompartida && (
                <span
                  style={{
                    fontSize: 10.5,
                    fontWeight: 700,
                    padding: "1px 7px",
                    borderRadius: 8,
                    background: "rgba(139, 92, 246, 0.16)",
                    color: "#8b5cf6",
                    border: "1px solid rgba(139, 92, 246, 0.3)",
                  }}
                >
                  💜 Plan Dúo
                </span>
              )}

              {ahorroSeSalta && (
                <span
                  style={{
                    fontSize: 10.5,
                    fontWeight: 700,
                    padding: "1px 7px",
                    borderRadius: 8,
                    background: "var(--amber-bg)",
                    color: "var(--amber)",
                    border: "1px solid rgba(245, 158, 11, 0.3)",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 3,
                  }}
                >
                  <AlertTriangle size={10} />
                  Endeudamiento {Math.round(nivelEndeudamiento)}%
                </span>
              )}

              {ingresoQuincenaActualEsperado > 0 && excesoActual > 0 && (
                <span
                  style={{
                    fontSize: 10.5,
                    fontWeight: 700,
                    padding: "1px 7px",
                    borderRadius: 8,
                    background: "var(--stamp-bg)",
                    color: "var(--stamp)",
                    border: "1px solid rgba(239, 68, 68, 0.3)",
                  }}
                >
                  Exceso en quincena
                </span>
              )}
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 6, color: "var(--ink-soft)", fontSize: 11.5, flexShrink: 0 }}>
            <span>{panelSuperiorAbierto ? "Ocultar panel superior" : "Desplegar configuración y alertas"}</span>
            {panelSuperiorAbierto ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </div>
        </button>

        {/* Contenido desplegable (retraído por defecto) */}
        {panelSuperiorAbierto && (
          <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 12 }} className="fade-in-quick">
            {ingresoQuincenaActualEsperado > 0 && excesoActual > 0 && (
        <div
          style={{
            display: "flex",
            alignItems: "flex-start",
            gap: 10,
            background: "var(--stamp-bg)",
            border: "1px solid var(--stamp)",
            borderRadius: 10,
            padding: "10px 12px",
            marginBottom: 14,
          }}
        >
          <AlertTriangle size={16} style={{ color: "var(--stamp)", flexShrink: 0, marginTop: 1 }} />
          <div style={{ fontSize: 12.5, color: "var(--stamp)", lineHeight: 1.5 }}>
            Tu presupuesto de esta quincena ({formatMoney(totalPorQuincenaGlobal[`${mesActual}-${quincenaActual}`])}) supera tu
            ingreso quincenal esperado ({formatMoney(ingresoQuincenaActualEsperado)}) por{" "}
            <strong>{formatMoney(excesoActual)}</strong>. Deberías reducir la distribución de esta quincena.
          </div>
        </div>
      )}

      {ahorroSeSalta && (
        <div
          style={{
            display: "flex",
            alignItems: "flex-start",
            gap: 10,
            background: "var(--amber-bg)",
            border: "1px solid var(--amber)",
            borderRadius: 10,
            padding: "10px 12px",
            marginBottom: 14,
          }}
        >
          <AlertTriangle size={16} style={{ color: "var(--amber)", flexShrink: 0, marginTop: 1 }} />
          <div style={{ fontSize: 12.5, color: "var(--amber)", lineHeight: 1.5 }}>
            Tu ahorro automático no se aplicó este mes: tu nivel de endeudamiento está en{" "}
            <strong>{Math.round(nivelEndeudamiento)}%</strong> (Alto/Crítico). Prioriza gastos fijos y deudas
            primero. Puedes cambiar esto en Configuración → Modo Ahorro.
          </div>
        </div>
      )}

      {/* Banner de alerta de Gastos No Presupuestados */}
      {resumenNoPresupuestadosQuincena.totalNoPresupuestado > 0 && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            background: "linear-gradient(135deg, rgba(245, 158, 11, 0.12) 0%, rgba(239, 68, 68, 0.08) 100%)",
            border: "1px solid rgba(245, 158, 11, 0.4)",
            borderRadius: 12,
            padding: "10px 16px",
            marginBottom: 14,
            flexWrap: "wrap",
            gap: 10,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div
              style={{
                width: 34,
                height: 34,
                borderRadius: 8,
                background: "var(--amber-bg)",
                color: "var(--amber)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <AlertTriangle size={18} />
            </div>
            <div>
              <div style={{ fontSize: 13, fontWeight: 700, color: "var(--ink)" }}>
                Gastos no presupuestados en {periodoActualConfig.quincena === "Q1" ? "1ra" : "2da"} quincena:{" "}
                <span className="despensa-mono" style={{ color: "var(--amber)" }}>
                  ${Number(resumenNoPresupuestadosQuincena.totalNoPresupuestado).toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>{" "}
                ({resumenNoPresupuestadosQuincena.cantidadGastos} gasto{resumenNoPresupuestadosQuincena.cantidadGastos !== 1 ? "s" : ""})
              </div>
              <div style={{ fontSize: 11.5, color: "var(--ink-soft)" }}>
                Tienes movimientos registrados en rubros sin monto asignado en este período.
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setModalNoPresupuestadosAbierto(true)}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
              padding: "6px 12px",
              fontSize: 12,
              fontWeight: 600,
              background: "var(--amber)",
              color: "#fff",
              border: "none",
              borderRadius: 8,
              cursor: "pointer",
              boxShadow: "0 1px 3px rgba(0,0,0,0.1)",
            }}
          >
            <Receipt size={14} />
            <span>Ver resumen de gastos no presupuestados</span>
          </button>
        </div>
      )}

      {/* Banner / Selector de Metodología de Presupuesto */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          background: "linear-gradient(135deg, rgba(16, 185, 129, 0.08) 0%, rgba(59, 130, 246, 0.08) 100%)",
          border: "1px solid var(--sage)",
          borderRadius: 12,
          padding: "10px 16px",
          marginBottom: 14,
          flexWrap: "wrap",
          gap: 10,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div
            style={{
              width: 34,
              height: 34,
              borderRadius: 8,
              background: "var(--sage-bg)",
              color: "var(--sage)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <PieChart size={18} />
          </div>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span style={{ fontSize: 13, fontWeight: 700, color: "var(--ink)" }}>
                Modelo Activo: {METODOLOGIAS[configMetodologia.metodologia]?.nombre || "Regla 50 / 30 / 20"}
              </span>
              <span
                style={{
                  fontSize: 10.5,
                  fontWeight: 600,
                  padding: "1px 7px",
                  borderRadius: 10,
                  background: "var(--card)",
                  border: "1px solid var(--line)",
                  color: "var(--ink-soft)",
                }}
              >
                {METODOLOGIAS[configMetodologia.metodologia]?.badge || "50% Necesidades · 30% Deseos · 20% Ahorro"}
              </span>
            </div>
            <p style={{ fontSize: 11.5, color: "var(--ink-soft)", margin: 0 }}>
              Aplica configuraciones automáticas (50/30/20, Base Cero, 70/20/10, etc.) o ajusta los pilares de tus categorías
            </p>
          </div>
        </div>

        <button
          onClick={() => setModalMetodologiaAbierto(true)}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            padding: "8px 14px",
            borderRadius: 8,
            background: "var(--sage)",
            color: "#ffffff",
            border: "none",
            fontSize: 12,
            fontWeight: 700,
            cursor: "pointer",
            boxShadow: "0 2px 8px rgba(16, 185, 129, 0.25)",
          }}
        >
          <Sliders size={14} />
          Configurar / Aplicar Tipo de Presupuesto
        </button>
      </div>

      {/* Selector de Vista: Mi Presupuesto Personal vs Presupuesto Plan Dúo (Compartido) */}
      {(infoCompartido?.tieneAcceso || planActual?.planId === "duo" || isOwner) && (
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: 14,
            flexWrap: "wrap",
            gap: 10,
          }}
        >
          {infoCompartido?.tieneAcceso ? (
            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                background: "var(--paper)",
                padding: "3px 4px",
                borderRadius: 10,
                border: "1px solid var(--line)",
                gap: 4,
              }}
            >
              <button
                type="button"
                onClick={() => {
                  setVistaPresupuesto("personal");
                  try {
                    localStorage.setItem(`smart-finance-vista-presupuesto-${user?.uid}`, "personal");
                  } catch (e) {}
                }}
                style={{
                  padding: "6px 14px",
                  borderRadius: 8,
                  border: "none",
                  background: vistaPresupuesto === "personal" ? "var(--card)" : "transparent",
                  color: vistaPresupuesto === "personal" ? "var(--ink)" : "var(--ink-soft)",
                  fontWeight: vistaPresupuesto === "personal" ? 700 : 500,
                  fontSize: 12,
                  cursor: "pointer",
                  boxShadow: vistaPresupuesto === "personal" ? "0 1px 4px rgba(0,0,0,0.12)" : "none",
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  transition: "all 0.15s ease",
                }}
              >
                👤 Mi Presupuesto Personal
              </button>
              <button
                type="button"
                onClick={() => {
                  setVistaPresupuesto("compartido");
                  try {
                    localStorage.setItem(`smart-finance-vista-presupuesto-${user?.uid}`, "compartido");
                  } catch (e) {}
                }}
                style={{
                  padding: "6px 14px",
                  borderRadius: 8,
                  border: "none",
                  background: vistaPresupuesto === "compartido" ? "#8b5cf6" : "transparent",
                  color: vistaPresupuesto === "compartido" ? "#ffffff" : "var(--ink-soft)",
                  fontWeight: vistaPresupuesto === "compartido" ? 700 : 500,
                  fontSize: 12,
                  cursor: "pointer",
                  boxShadow: vistaPresupuesto === "compartido" ? "0 2px 8px rgba(139, 92, 246, 0.35)" : "none",
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  transition: "all 0.15s ease",
                }}
              >
                <Heart size={14} fill={vistaPresupuesto === "compartido" ? "#ffffff" : "none"} />
                Presupuesto Plan Dúo ({infoCompartido.titularEmail?.split("@")[0] || "Titular"})
              </button>
            </div>
          ) : <div />}

          {(planActual?.planId === "duo" || isOwner) && (
            <button
              type="button"
              onClick={() => setModalCompartirAbierto(true)}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "7px 14px",
                borderRadius: 8,
                background: "rgba(139, 92, 246, 0.1)",
                color: "#8b5cf6",
                border: "1px solid rgba(139, 92, 246, 0.35)",
                fontSize: 12,
                fontWeight: 700,
                cursor: "pointer",
                transition: "all 0.15s ease",
              }}
            >
              <Share2 size={14} />
              Compartir Presupuesto (Plan Dúo)
            </button>
          )}
        </div>
      )}

      {/* Banner cuando se visualiza el Presupuesto Compartido del Plan Dúo */}
      {esVistaCompartida && infoCompartido?.titularEmail && (
        <div
          style={{
            background: "linear-gradient(135deg, rgba(139, 92, 246, 0.12) 0%, rgba(236, 72, 153, 0.05) 100%)",
            border: "1.5px solid rgba(139, 92, 246, 0.4)",
            borderRadius: 12,
            padding: "12px 16px",
            marginBottom: 16,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 12,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: 10,
                background: "#8b5cf6",
                color: "#fff",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                boxShadow: "0 2px 8px rgba(139, 92, 246, 0.35)",
                flexShrink: 0,
              }}
            >
              <Eye size={19} />
            </div>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <span style={{ fontSize: 13.5, fontWeight: 700, color: "var(--ink)" }}>
                  Estás viendo el Presupuesto del Plan Dúo
                </span>
                <span
                  style={{
                    fontSize: 10.5,
                    fontWeight: 700,
                    padding: "2px 8px",
                    borderRadius: 10,
                    background: "rgba(139, 92, 246, 0.2)",
                    color: "#8b5cf6",
                  }}
                >
                  ✓ Sincronizado en tiempo real
                </span>
              </div>
              <p style={{ fontSize: 12, color: "var(--ink-soft)", margin: "3px 0 0" }}>
                Compartido por <strong>{infoCompartido.titularEmail}</strong>. Tu cuenta mantiene su <strong>Plan Individual</strong> y tus cuentas, tarjetas y movimientos personales siguen 100% privados.
              </p>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <button
              onClick={() => {
                setVistaPresupuesto("personal");
                try {
                  localStorage.setItem(`smart-finance-vista-presupuesto-${user?.uid}`, "personal");
                } catch (e) {}
              }}
              style={{
                padding: "6px 12px",
                borderRadius: 8,
                border: "1px solid var(--line)",
                background: "var(--card)",
                color: "var(--ink)",
                fontSize: 11.5,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Ver Mi Presupuesto Personal
            </button>
          </div>
        </div>
      )}

      {/* Banner para el titular o usuario en Plan Dúo */}
      {!esVistaCompartida && (planActual?.planId === "duo" || duoInfo?.esDuo) && (() => {
        const parejaMiembro = Array.isArray(planActual?.miembros)
          ? planActual.miembros.find((m) => m.rol === "pareja" || m.rol === "miembro")
          : null;
        const titularEmail = duoInfo?.titularEmail || planActual?.titularEmail || "Titular";
        const esTitular = isOwner || user?.email?.toLowerCase() === titularEmail.toLowerCase();

        return (
          <div
            style={{
              background: "linear-gradient(135deg, rgba(139, 92, 246, 0.08) 0%, rgba(236, 72, 153, 0.04) 100%)",
              border: "1.5px solid rgba(139, 92, 246, 0.35)",
              borderRadius: 12,
              padding: "12px 16px",
              marginBottom: 16,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: 10,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <div
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: "50%",
                  background: "#8b5cf6",
                  color: "#fff",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  boxShadow: "0 2px 6px rgba(139, 92, 246, 0.3)",
                  flexShrink: 0,
                }}
              >
                <Heart size={18} fill="#fff" />
              </div>
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ fontSize: 13, fontWeight: 700, color: "var(--ink)" }}>
                    Presupuesto Familiar Compartido · Plan Dúo
                  </span>
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      padding: "2px 7px",
                      borderRadius: 10,
                      background: "rgba(139, 92, 246, 0.18)",
                      color: "#8b5cf6",
                    }}
                  >
                    ✓ Sincronizado en tiempo real
                  </span>
                </div>
                <p style={{ fontSize: 11.5, color: "var(--ink-soft)", margin: "2px 0 0", lineHeight: 1.4 }}>
                  {esTitular
                    ? `Este presupuesto está compartido con ${parejaMiembro?.email ? `tu pareja (${parejaMiembro.email})` : "otro usuario"}. Pueden ver y planificar juntos (incluso si tiene Plan Individual).`
                    : `Estás viendo el presupuesto compartido con el titular (${titularEmail}). Cualquier cambio se refleja para ambos en tiempo real.`}
                </p>
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              {esTitular && (
                <button
                  type="button"
                  onClick={() => setModalCompartirAbierto(true)}
                  style={{
                    padding: "5px 11px",
                    borderRadius: 7,
                    background: "#8b5cf6",
                    color: "#fff",
                    border: "none",
                    fontSize: 11.5,
                    fontWeight: 600,
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    gap: 5,
                  }}
                >
                  <Share2 size={13} />
                  Gestionar Acceso
                </button>
              )}
              <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: "var(--ink-soft)" }}>
                <Users size={13} style={{ color: "#8b5cf6" }} />
                <span>2 usuarios en sincronía</span>
              </div>
            </div>
          </div>
        );
      })()}
          </div>
        )}
      </div>

      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 12, marginBottom: 14 }}>
        <button
          onClick={() => onChangeYear && onChangeYear(year - 1)}
          disabled={!onChangeYear}
          title="Año anterior"
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: 32,
            height: 32,
            borderRadius: "50%",
            border: "1px solid var(--line)",
            background: "var(--blue-bg)",
            color: "var(--blue)",
            cursor: onChangeYear ? "pointer" : "default",
            boxShadow: "none",
            transition: "all 0.15s ease",
          }}
        >
          <ChevronLeft size={18} strokeWidth={2.5} />
        </button>
        <span className="despensa-tab-font" style={{ fontSize: 17, fontWeight: 700, minWidth: 56, textAlign: "center" }}>
          {year}
        </span>
        <button
          onClick={() => onChangeYear && onChangeYear(year + 1)}
          disabled={!onChangeYear}
          title="Año siguiente"
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: 32,
            height: 32,
            borderRadius: "50%",
            border: "1px solid var(--line)",
            background: "var(--blue-bg)",
            color: "var(--blue)",
            cursor: onChangeYear ? "pointer" : "default",
            boxShadow: "none",
            transition: "all 0.15s ease",
          }}
        >
          <ChevronRight size={18} strokeWidth={2.5} />
        </button>
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, flexWrap: "wrap", gap: 8 }}>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "stretch" }}>
          {/* Presupuesto Total Gastos */}
          <div style={{ background: "var(--card)", border: "1px solid var(--line)", borderRadius: 10, padding: "8px 12px", display: "inline-flex", flexDirection: "column", gap: 2 }}>
            <span style={{ fontSize: 10.5, color: "var(--ink-soft)", display: "inline-flex", alignItems: "center", gap: 5 }}>
              Presupuesto total {year}:
              <InfoTooltip
                variant="inline"
                size={15}
                title={`Presupuesto total ${year}`}
                content="Suma anual de todas las categorías de gasto, préstamos activos, contratos, metas de ahorro, eventos y vacaciones presupuestados en las 24 quincenas."
              />
            </span>
            <span className="despensa-mono" style={{ fontSize: 15, fontWeight: 700, color: "var(--ink)" }}>${totalAnual.toLocaleString("es")}</span>
          </div>

          {/* Presupuesto Total Ingresos Anual */}
          <AppTooltip
            title={`Ingresos presupuestados ${year}`}
            content="Incluye tus sueldos netos regulares (descontando deducciones de ley) más ingresos extraordinarios como regalía pascual, bonificación y bono vacacional. Haz clic para ver el desglose completo."
            placement="bottom"
          >
            <div
              onClick={() => setModalDesgloseIngresosAbierto(true)}
              style={{
                background: "linear-gradient(135deg, rgba(16, 185, 129, 0.12) 0%, rgba(16, 185, 129, 0.04) 100%)",
                border: "1px solid rgba(16, 185, 129, 0.45)",
                borderRadius: 10,
                padding: "8px 12px",
                display: "inline-flex",
                flexDirection: "column",
                gap: 2,
                cursor: "pointer",
                boxShadow: "0 1px 4px rgba(16, 185, 129, 0.15)",
                transition: "transform 0.15s ease",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                <span style={{ fontSize: 10.5, color: "var(--sage)", fontWeight: 700 }}>Presupuesto ingresos {year}:</span>
                <span style={{ fontSize: 9.5, padding: "1px 6px", borderRadius: 4, background: "var(--sage)", color: "#fff", fontWeight: 700 }}>
                  Ver desglose ➔
                </span>
              </div>
              <div style={{ display: "flex", alignItems: "baseline", gap: 6 }}>
                <span className="despensa-mono" style={{ fontSize: 15, fontWeight: 700, color: "var(--sage)" }}>
                  ${presupuestoIngresosAnual.totalIngresoAnual.toLocaleString("es")}
                </span>
                <span style={{ fontSize: 10, color: "var(--ink-soft)" }}>
                  (12m + Regalía + Bonific. + Vac.)
                </span>
              </div>
            </div>
          </AppTooltip>

          {/* Balance Neto Anual (Superávit / Déficit) */}
          <div
            style={{
              background: (presupuestoIngresosAnual.totalIngresoAnual - totalAnual) >= 0 ? "rgba(16, 185, 129, 0.08)" : "rgba(239, 68, 68, 0.08)",
              border: `1px solid ${(presupuestoIngresosAnual.totalIngresoAnual - totalAnual) >= 0 ? "rgba(16, 185, 129, 0.35)" : "rgba(239, 68, 68, 0.35)"}`,
              borderRadius: 10,
              padding: "8px 12px",
              display: "inline-flex",
              flexDirection: "column",
              gap: 2,
            }}
          >
            <span style={{ fontSize: 10.5, color: (presupuestoIngresosAnual.totalIngresoAnual - totalAnual) >= 0 ? "var(--sage)" : "var(--stamp)", fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 5 }}>
              Balance neto {year}:
              <InfoTooltip
                variant="inline"
                size={15}
                title="Balance neto anual"
                content="Diferencia proyectada entre todos tus ingresos presupuestados del año y el total de gastos y compromisos. Un valor positivo indica superávit disponible."
                formula="Balance neto = Ingresos año − Presupuesto total"
              />
            </span>
            <span
              className="despensa-mono"
              style={{
                fontSize: 15,
                fontWeight: 700,
                color: (presupuestoIngresosAnual.totalIngresoAnual - totalAnual) >= 0 ? "var(--sage)" : "var(--stamp)",
              }}
            >
              {(presupuestoIngresosAnual.totalIngresoAnual - totalAnual) >= 0 ? "+" : ""}${(presupuestoIngresosAnual.totalIngresoAnual - totalAnual).toLocaleString("es")}
            </span>
          </div>

          {/* Sueldo Regular Quincenal */}
          {presupuestoIngresosAnual.regularNetoQuincenal > 0 && (
            <div style={{ background: "var(--card)", border: "1px solid var(--line)", borderRadius: 10, padding: "8px 12px", display: "inline-flex", flexDirection: "column", gap: 2 }}>
              <span style={{ fontSize: 10.5, color: "var(--ink-soft)", display: "inline-flex", alignItems: "center", gap: 5 }}>
                Sueldo neto regular:
                <InfoTooltip
                  variant="inline"
                  size={15}
                  title="Sueldo neto por quincena"
                  content="Ingreso base recurrente que recibes cada quincena después de deducciones legales (AFP, SFS, ISR). Sirve de límite de referencia para alertar quincenas excedidas."
                />
              </span>
              <div style={{ display: "flex", alignItems: "baseline", gap: 6 }}>
                <span className="despensa-mono" style={{ fontSize: 14.5, fontWeight: 600, color: "var(--ink)" }}>
                  {formatMoney(presupuestoIngresosAnual.regularNetoQuincenal)}
                </span>
                <span style={{ fontSize: 9.5, color: "var(--ink-soft)" }}>/quincena</span>
                {quincenasExcedidas > 0 && (
                  <span className="despensa-tab-font" style={{ fontSize: 9.5, fontWeight: 600, padding: "1px 6px", borderRadius: 10, background: "var(--stamp-bg)", color: "var(--stamp)" }}>
                    {quincenasExcedidas} q. excedida(s)
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Distribución / Refuerzo por Ingresos de Quincena */}
          <AppTooltip
            title="Distribución por Quincena"
            content="Asigna presupuesto extra a categorías, deudas o ahorro usando los ingresos regulares y extraordinarios de cada quincena."
            placement="bottom"
          >
            <button
              type="button"
              onClick={() => {
                if (!panelSegmentadorAbierto) abrirDistribucionQuincena();
                else setPanelSegmentadorAbierto(false);
              }}
              style={{
                background: panelSegmentadorAbierto ? "var(--sage-bg)" : "var(--card)",
                border: `1.5px solid ${panelSegmentadorAbierto ? "var(--sage)" : "rgba(16, 185, 129, 0.45)"}`,
                borderRadius: 10,
                padding: "8px 12px",
                display: "inline-flex",
                flexDirection: "column",
                alignItems: "flex-start",
                gap: 2,
                cursor: "pointer",
                textAlign: "left",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <Wallet size={13} style={{ color: "var(--sage)" }} />
                <span style={{ fontSize: 11, fontWeight: 700, color: "var(--sage)" }}>
                  Distribución por Quincena
                </span>
              </div>
              <div style={{ fontSize: 12, fontWeight: 600, color: "var(--ink)" }}>
                {totalAsignacionesYear.count > 0
                  ? `${totalAsignacionesYear.count} apartado(s) · ${formatMoney(totalAsignacionesYear.total)}`
                  : "Reforzar categorías / deudas"}
              </div>
              <span style={{ fontSize: 10, color: "var(--ink-soft)" }}>
                {panelSegmentadorAbierto ? "Ocultar panel ▲" : "Planificar con ingresos futuros ▼"}
              </span>
            </button>
          </AppTooltip>
        </div>
        <div style={{ fontSize: 11, color: "var(--ink-soft)" }}>
          Cada mes tiene 2 columnas: Q1 (primera quincena) y Q2 (segunda quincena)
          {prestamosActivos.length > 0 && " · Las cuotas de préstamos (🏦) se calculan solas"}
          {metasActivas.length > 0 && " · Las metas de ahorro (🐷) también"}
          {eventosConGasto.length > 0 && " · Los eventos del calendario (📅) también"}
          {vacacionesConGasto.length > 0 && " · Tus vacaciones (🌴) también"}
        </div>
      </div>

      {/* Banner de Emulación / Simulación activa */}
      {desactivadasEmulacion.size > 0 && (
        <div
          style={{
            marginBottom: 14,
            padding: "10px 14px",
            borderRadius: 10,
            background: "linear-gradient(135deg, rgba(139, 92, 246, 0.12) 0%, rgba(59, 130, 246, 0.08) 100%)",
            border: "1.5px dashed rgba(139, 92, 246, 0.45)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 10,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <div
              style={{
                width: 32,
                height: 32,
                borderRadius: 8,
                background: "#8b5cf6",
                color: "#fff",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
                boxShadow: "0 2px 6px rgba(139, 92, 246, 0.3)",
              }}
            >
              <Sliders size={16} />
            </div>
            <div>
              <div style={{ fontSize: 13, fontWeight: 700, color: "var(--ink)", display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                <span>Simulación de presupuesto {year} activa</span>
                <span
                  style={{
                    fontSize: 10.5,
                    fontWeight: 700,
                    padding: "2px 7px",
                    borderRadius: 8,
                    background: "rgba(139, 92, 246, 0.2)",
                    color: "#8b5cf6",
                  }}
                >
                  {desactivadasEmulacion.size} {desactivadasEmulacion.size === 1 ? "concepto desactivado" : "conceptos desactivados"}
                </span>
              </div>
              <div style={{ fontSize: 11.5, color: "var(--ink-soft)", marginTop: 2 }}>
                Gasto reducido: <strong style={{ color: "var(--sage)" }}>-${formatMoney(reduccionTotalAnual)} / año</strong> (unos <strong style={{ color: "var(--sage)" }}>-${formatMoney(Math.round(reduccionTotalAnual / 24))} / quincena</strong>).
              </div>
            </div>

            {/* Selector rápido de año de aplicación para los switches */}
            <div style={{ display: "flex", alignItems: "center", gap: 4, marginLeft: 6, padding: "4px 8px", borderRadius: 8, background: "rgba(139, 92, 246, 0.12)", border: "1px solid rgba(139, 92, 246, 0.3)" }}>
              <span style={{ fontSize: 10.5, fontWeight: 700, color: "#8b5cf6" }}>Alcance switches:</span>
              <button
                type="button"
                onClick={() => cambiarModoAnioEmulacion("a_partir_de_2027")}
                style={{
                  fontSize: 10,
                  fontWeight: modoAnioEmulacion === "a_partir_de_2027" ? 700 : 500,
                  padding: "2px 6px",
                  borderRadius: 5,
                  background: modoAnioEmulacion === "a_partir_de_2027" ? "#8b5cf6" : "transparent",
                  color: modoAnioEmulacion === "a_partir_de_2027" ? "#fff" : "var(--ink)",
                  border: "none",
                  cursor: "pointer",
                }}
                title="Dejar 2026 igual y aplicar reducciones en 2027 en adelante"
              >
                Desde 2027+
              </button>
              <button
                type="button"
                onClick={() => cambiarModoAnioEmulacion("este_anio")}
                style={{
                  fontSize: 10,
                  fontWeight: modoAnioEmulacion === "este_anio" ? 700 : 500,
                  padding: "2px 6px",
                  borderRadius: 5,
                  background: modoAnioEmulacion === "este_anio" ? "#8b5cf6" : "transparent",
                  color: modoAnioEmulacion === "este_anio" ? "#fff" : "var(--ink)",
                  border: "none",
                  cursor: "pointer",
                }}
                title={`Aplicar switches únicamente al presupuesto del año ${year}`}
              >
                Solo {year}
              </button>
              <button
                type="button"
                onClick={() => cambiarModoAnioEmulacion("todos")}
                style={{
                  fontSize: 10,
                  fontWeight: modoAnioEmulacion === "todos" ? 700 : 500,
                  padding: "2px 6px",
                  borderRadius: 5,
                  background: modoAnioEmulacion === "todos" ? "#8b5cf6" : "transparent",
                  color: modoAnioEmulacion === "todos" ? "#fff" : "var(--ink)",
                  border: "none",
                  cursor: "pointer",
                }}
                title="Aplicar en todos los años presupuestados"
              >
                Todos
              </button>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <button
              type="button"
              onClick={() => restablecerEmulacion(false)}
              style={{
                padding: "6px 10px",
                borderRadius: 8,
                border: "1px solid rgba(139, 92, 246, 0.4)",
                background: "var(--card)",
                color: "#8b5cf6",
                fontWeight: 600,
                fontSize: 11,
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
                transition: "all 0.15s ease",
              }}
              title={`Restablecer solo el presupuesto de ${year}`}
            >
              <Repeat size={11} />
              Restablecer ({year})
            </button>
            <button
              type="button"
              onClick={() => restablecerEmulacion(true)}
              style={{
                padding: "6px 10px",
                borderRadius: 8,
                border: "1px solid var(--line)",
                background: "var(--card)",
                color: "var(--ink-soft)",
                fontWeight: 500,
                fontSize: 11,
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
                transition: "all 0.15s ease",
              }}
              title="Restablecer todos los años al presupuesto base"
            >
              Restablecer todos
            </button>
          </div>
        </div>
      )}

      {comparacionActual.length > 0 && (
        <div style={{ marginBottom: 16 }}>
          <button
            type="button"
            onClick={toggleMostrarComparacion}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              fontSize: 12.5,
              fontWeight: 600,
              color: "var(--ink)",
              background: "transparent",
              border: "none",
              cursor: "pointer",
              padding: 0,
              marginBottom: mostrarComparacion ? 10 : 0,
            }}
          >
            Presupuestado vs. gastado real (quincena actual)
            <span style={{ fontSize: 11, color: "var(--ink-soft)", fontWeight: 500 }}>
              ({mostrarComparacion ? "ocultar" : "ver progreso"})
            </span>
            {mostrarComparacion ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>

          {mostrarComparacion && (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {comparacionActual.map((c) => {
                const barColor = c.pct >= 100 ? "var(--stamp)" : c.pct >= 80 ? "var(--amber)" : "var(--sage)";
                return (
                  <div key={c.nombre} style={{ background: "var(--card)", border: "1px solid var(--line)", borderRadius: 10, padding: "9px 12px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 5 }}>
                      <span style={{ fontSize: 12.5, fontWeight: 500 }}>{c.nombre}</span>
                      <span className="despensa-mono" style={{ fontSize: 11.5, color: barColor, fontWeight: 600 }}>
                        {formatMoney(c.gastado)} / {formatMoney(c.presupuestado)} ({Math.round(c.pct)}%)
                      </span>
                    </div>
                    <div style={{ height: 5, borderRadius: 4, background: "var(--line-soft)", overflow: "hidden" }}>
                      <div style={{ height: "100%", width: `${Math.min(100, c.pct)}%`, background: barColor, borderRadius: 4 }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Panel de Distribución y Refuerzo por Ingresos de Quincena */}
      {panelSegmentadorAbierto && (
        <div ref={segmentadorPresupuestoRef} style={{ marginBottom: 16 }}>
          <SegmentadorExtraordinario
            year={year}
            fuentesIngreso={fuentesIngreso}
            ingresosPuntuales={ingresosPuntuales}
            vacaciones={vacaciones}
            diasCobro={diasCobro}
            tarjetas={tarjetas}
            prestamos={prestamos}
            metasAhorro={metasAhorro}
            cuentas={cuentas}
            categoriasGasto={categoriasPersonalizadasEfectivas}
            movimientos={movimientos}
            tipoCambio={tipoCambio}
            asignacionesExtraordinarias={asignacionesExtraordinarias}
            presupuesto={presupuestoEfectivo}
            esVistaCompartida={esVistaCompartida}
            infoCompartido={infoCompartido}
            permitirTodasLasQuincenas={true}
            quincenaInicial={quincenaSegmentoFocus}
            onOpenChecklist={onOpenChecklist}
            onClose={() => setPanelSegmentadorAbierto(false)}
          />
        </div>
      )}

      <div ref={tablaPresupuestoRef} className="despensa-presupuesto-tabla-wrap">
        <table className="despensa-mono presupuesto-grid" style={{ borderCollapse: "separate", borderSpacing: 0, fontSize: 11, minWidth: 1500, width: "100%" }}>
          <thead>
            {/* Fila 1: Grupos de Trimestres con colores distintivos */}
            <tr>
              <th
                rowSpan={3}
                className="presupuesto-col-sticky"
                style={{
                  position: "sticky",
                  left: 0,
                  background: "var(--card)",
                  zIndex: 10,
                  textAlign: "left",
                  padding: "8px 10px",
                  borderBottom: "1px solid var(--line)",
                  borderRight: "1px solid var(--line)",
                  fontFamily: "Inter, sans-serif",
                  fontWeight: 600,
                  fontSize: 12,
                  minWidth: COL_CATEGORIA_WIDTH,
                  width: COL_CATEGORIA_WIDTH,
                  maxWidth: COL_CATEGORIA_WIDTH,
                  boxSizing: "border-box",
                  whiteSpace: "nowrap",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 4 }}>
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>Categoría</span>
                  <div style={{ display: "flex", alignItems: "center", gap: 4, flexShrink: 0 }}>
                    <button
                      type="button"
                      onClick={() => {
                        if (gruposExpandidos.size > 0) {
                          colapsarTodosLosGrupos();
                        } else {
                          expandirTodosLosGrupos();
                        }
                      }}
                      style={{
                        fontSize: 9.5,
                        color: gruposExpandidos.size > 0 ? "var(--sage)" : "var(--ink-soft)",
                        fontWeight: 700,
                        cursor: "pointer",
                        background: gruposExpandidos.size > 0 ? "rgba(16, 185, 129, 0.12)" : "var(--card)",
                        border: "1px solid var(--line-soft)",
                        padding: "1px 5px",
                        borderRadius: 4,
                      }}
                      title={gruposExpandidos.size > 0 ? "Recoger todas las categorías principales" : "Desplegar todas las categorías principales"}
                    >
                      {gruposExpandidos.size > 0 ? "Recoger" : "Desplegar"}
                    </button>
                    <span
                      onClick={() => {
                        const nuevo = modoAnioEmulacion === "a_partir_de_2027" ? "este_anio" : modoAnioEmulacion === "este_anio" ? "todos" : "a_partir_de_2027";
                        cambiarModoAnioEmulacion(nuevo);
                      }}
                      style={{ fontSize: 9.5, color: "#8b5cf6", fontWeight: 700, cursor: "pointer", background: "rgba(139, 92, 246, 0.14)", padding: "1px 6px", borderRadius: 4 }}
                      title={`Modo de simulación actual: ${modoAnioEmulacion === "a_partir_de_2027" ? "Desde 2027+" : modoAnioEmulacion === "este_anio" ? `Solo ${year}` : "Todos los años"}. Clic para alternar.`}
                    >
                      {modoAnioEmulacion === "a_partir_de_2027" ? "2027+" : modoAnioEmulacion === "este_anio" ? `${year}` : "Todos"} ▾
                    </span>
                  </div>
                </div>
              </th>
              {CONFIG_TRIMESTRES.map((t, tIdx) => (
                <th
                  key={t.trimestre}
                  colSpan={6}
                  style={{
                    padding: "6px 8px",
                    borderBottom: `2.5px solid ${t.bordeColor}`,
                    borderLeft: tIdx > 0 ? `2.5px solid ${t.bordeColor}` : "1px solid var(--line-soft)",
                    textAlign: "center",
                    fontWeight: 800,
                    fontFamily: "Inter, sans-serif",
                    fontSize: 11,
                    background: t.headerBg,
                    color: t.color,
                    letterSpacing: "0.03em",
                  }}
                >
                  <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                    <span style={{ padding: "1px 6px", borderRadius: 6, background: t.color, color: "#ffffff", fontSize: 9.5, fontWeight: 900 }}>
                      {t.trimestre}
                    </span>
                    <span>{t.label} ({t.periodo})</span>
                  </div>
                </th>
              ))}
              <th
                rowSpan={3}
                style={{
                  padding: "8px 10px",
                  borderBottom: "1px solid var(--line)",
                  borderLeft: "1px solid var(--line)",
                  textAlign: "right",
                  fontWeight: 600,
                  background: "var(--sage-bg)",
                  color: "var(--sage)",
                }}
              >
                Total
              </th>
            </tr>

            {/* Fila 2: Meses con subrayado de color por trimestre */}
            <tr>
              {MESES.map((m, i) => {
                const mesNum = i + 1;
                const esActivo = mesActivo === mesNum;
                const esProximo = !esActivo && mesProximo === mesNum;
                const trimestre = obtenerTrimestreMes(i);
                const esInicioTrimestre = i % 3 === 0;

                return (
                  <th
                    key={m}
                    data-mes-presupuesto={mesNum}
                    colSpan={2}
                    style={{
                      padding: "6px 4px",
                      borderBottom: `3.5px solid ${trimestre.bordeColor}`,
                      borderLeft: esInicioTrimestre ? `2.5px solid ${trimestre.bordeColor}` : "1px solid var(--line-soft)",
                      textAlign: "center",
                      fontWeight: 700,
                      fontFamily: "Inter, sans-serif",
                      fontSize: 11.5,
                      background: esActivo ? "var(--sage-bg)" : esProximo ? "var(--amber-bg)" : trimestre.bgSoft,
                      color: esActivo ? "var(--sage)" : esProximo ? "var(--amber)" : "var(--ink)",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 4 }}>
                      <span
                        style={{
                          fontSize: 9.5,
                          fontWeight: 800,
                          padding: "0 4px",
                          borderRadius: 4,
                          background: `${trimestre.color}22`,
                          color: trimestre.color,
                          letterSpacing: "0.02em",
                        }}
                        title={`Mes ${mesNum} - ${m}`}
                      >
                        {String(mesNum).padStart(2, "0")}
                      </span>
                      <span>{m}</span>
                    </div>
                  </th>
                );
              })}
            </tr>

            {/* Fila 3: Quincenas Q1 y Q2 */}
            <tr>
              {MESES.map((m, i) =>
                QUINCENAS.map((q) => {
                  const mesNum = i + 1;
                  const esActivo = mesActivo === mesNum && quincenaActiva === q;
                  const esProximo = !esActivo && mesProximo === mesNum && quincenaProxima === q;
                  const trimestre = obtenerTrimestreMes(i);
                  const esInicioTrimestre = i % 3 === 0 && q === "Q1";

                  return (
                    <th
                      key={`${m}-${q}`}
                      style={{
                        padding: "4px 4px",
                        borderBottom: "1px solid var(--line)",
                        borderLeft: esInicioTrimestre
                          ? `2.5px solid ${trimestre.bordeColor}`
                          : q === "Q1"
                          ? "1px solid var(--line-soft)"
                          : "none",
                        textAlign: "right",
                        fontWeight: esActivo || esProximo ? 700 : 500,
                        color: esActivo ? "var(--sage)" : esProximo ? "var(--amber)" : "var(--ink-soft)",
                        fontSize: 9.5,
                        minWidth: 52,
                        background: esActivo
                          ? "var(--sage-bg)"
                          : esProximo
                          ? "var(--amber-bg)"
                          : "transparent",
                      }}
                    >
                      {q}
                    </th>
                  );
                })
              )}
            </tr>
          </thead>
          <tbody>
            {tarjetaPendienteAnual > 0 && (() => {
              const desactivadaTarjeta = desactivadasEmulacion.has("tarjeta-pendiente");
              return (
                <tr
                  style={{
                    background: "var(--card)",
                    borderTop: "2px solid var(--line)",
                    opacity: desactivadaTarjeta ? 0.45 : 1,
                  }}
                >
                  <td
                    className="presupuesto-col-sticky"
                    style={{
                      position: "sticky",
                      left: 0,
                      background: "var(--card)",
                      padding: "6px 8px",
                      borderRight: "1px solid var(--line)",
                      borderBottom: "1.5px solid var(--line)",
                      fontFamily: "Inter, sans-serif",
                      fontSize: 12.5,
                      fontWeight: 700,
                      color: "var(--amber)",
                      minWidth: COL_CATEGORIA_WIDTH,
                      width: COL_CATEGORIA_WIDTH,
                      maxWidth: COL_CATEGORIA_WIDTH,
                      boxSizing: "border-box",
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                    title="Pago de tarjeta calculado automáticamente según la fecha de corte y fecha de pago de cada tarjeta"
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      <MiniSwitch
                        checked={!desactivadaTarjeta}
                        onChange={() => toggleEmulacion("tarjeta-pendiente")}
                        title={desactivadaTarjeta ? "Activar en presupuesto" : "Desactivar de presupuesto (simulación)"}
                      />
                      <CreditCard size={12} style={{ flexShrink: 0 }} />
                      <span
                        style={{
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                          textDecoration: desactivadaTarjeta ? "line-through" : "none",
                        }}
                        title="Pago de tarjeta (consumos por fecha de corte y pago)"
                      >
                        Pago de tarjeta
                      </span>
                      {desactivadaTarjeta && (
                        <span style={{ fontSize: 9.5, opacity: 0.65, fontWeight: 700, color: "var(--stamp)", flexShrink: 0 }}>
                          (Off)
                        </span>
                      )}
                    </div>
                  </td>
                  {MESES.map((_, i) => {
                    const mes = i + 1;
                    const trimestre = obtenerTrimestreMes(i);
                    return QUINCENAS.map((q) => {
                      const val = getCeldaTarjetaPendiente(mes, q);
                      const detalle = val > 0 ? getDetalleTarjetaPendiente(mes, q) : "";
                      const esInicioTrimestre = i % 3 === 0 && q === "Q1";
                      return (
                        <td
                          key={`tarjeta-pendiente-${mes}-${q}`}
                          title={detalle || undefined}
                          style={{
                            borderBottom: "1.5px solid var(--line)",
                            borderLeft: esInicioTrimestre
                              ? `2.5px solid ${trimestre.bordeColor}55`
                              : q === "Q1"
                              ? "1px solid var(--line-soft)"
                              : "none",
                            padding: "6px 4px",
                            textAlign: "right",
                            fontWeight: val > 0 ? 700 : 400,
                            color: "var(--amber)",
                            opacity: desactivadaTarjeta ? 0.3 : val ? 1 : 0.35,
                            textDecoration: desactivadaTarjeta ? "line-through" : "none",
                          }}
                        >
                          {formatMoney(val) || "—"}
                        </td>
                      );
                    });
                  })}
                  <td
                    style={{
                      borderLeft: "1px solid var(--line)",
                      borderBottom: "1.5px solid var(--line)",
                      padding: "7px 10px",
                      textAlign: "right",
                      fontWeight: 700,
                      background: "var(--amber-bg)",
                      color: "var(--amber)",
                      opacity: desactivadaTarjeta ? 0.45 : 1,
                      textDecoration: desactivadaTarjeta ? "line-through" : "none",
                    }}
                    title={desactivadaTarjeta ? "Excluido del presupuesto (simulación en $0)" : undefined}
                  >
                    {formatMoney(tarjetaPendienteAnual)}
                  </td>
                </tr>
              );
            })()}
            {gruposSuperiores.grupos.map((grupo) => {
              const expandido = gruposExpandidos.has(grupo.nombre);
              const algunActivo = grupo.categorias.some((c) => !desactivadasEmulacion.has(`cat:${c.nombre}`));
              const totalGrupo = totalGrupoSuperior(grupo.categorias);

              return (
                <React.Fragment key={`grupo-sup-${grupo.nombre}`}>
                  {/* Fila Encabezado de Segmento / Categoría Principal (Vehículo, Hogar, Alimentación, etc.) */}
                  <tr
                    style={{
                      background: "var(--card)",
                      borderTop: "2px solid var(--line)",
                    }}
                  >
                    <td
                      className="presupuesto-col-sticky"
                      style={{
                        position: "sticky",
                        left: 0,
                        background: "var(--card)",
                        padding: "6px 8px",
                        borderRight: "1px solid var(--line)",
                        borderBottom: "1.5px solid var(--line)",
                        fontFamily: "Inter, sans-serif",
                        fontSize: 12.5,
                        fontWeight: 700,
                        color: "var(--ink)",
                        minWidth: COL_CATEGORIA_WIDTH,
                        width: COL_CATEGORIA_WIDTH,
                        maxWidth: COL_CATEGORIA_WIDTH,
                        boxSizing: "border-box",
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                      title={`Categoría Principal: ${grupo.nombre} (${grupo.categorias.length} categorías). Clic para ${expandido ? "recoger" : "desplegar"}.`}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 5, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        <div
                          onClick={() => toggleExpandirGrupo(grupo.nombre)}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 5,
                            cursor: "pointer",
                            minWidth: 0,
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            userSelect: "none",
                            flex: 1,
                          }}
                        >
                          {expandido ? (
                            <ChevronDown size={12} style={{ flexShrink: 0, color: "var(--sage)" }} />
                          ) : (
                            <ChevronRight size={12} style={{ flexShrink: 0, color: "var(--ink-soft)" }} />
                          )}
                          <IconoSuperior nombre={grupo.nombre} size={13} style={{ flexShrink: 0, color: "var(--sage)" }} />
                          <span
                            style={{
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                              fontWeight: 700,
                              textDecoration: !algunActivo ? "line-through" : "none",
                              opacity: !algunActivo ? 0.6 : 1,
                              color: expandido ? "var(--sage)" : "var(--ink)",
                            }}
                          >
                            {grupo.nombre}
                          </span>
                          <span
                            style={{
                              fontSize: 9.5,
                              fontWeight: 700,
                              padding: "1px 5px",
                              borderRadius: 8,
                              background: expandido ? "rgba(16, 185, 129, 0.14)" : "rgba(255, 255, 255, 0.06)",
                              border: `1px solid ${expandido ? "rgba(16, 185, 129, 0.3)" : "var(--line-soft)"}`,
                              color: expandido ? "var(--sage)" : "var(--ink-soft)",
                              flexShrink: 0,
                              marginLeft: 2,
                            }}
                          >
                            {grupo.categorias.length}
                          </span>
                        </div>
                      </div>
                    </td>
                    {MESES.map((_, i) => {
                      const mes = i + 1;
                      const trimestre = obtenerTrimestreMes(i);
                      return QUINCENAS.map((q) => {
                        const val = getCeldaGrupoSuperior(grupo.categorias, mes, q);
                        const esInicioTrimestre = i % 3 === 0 && q === "Q1";
                        return (
                          <td
                            key={`grupo-${grupo.nombre}-${mes}-${q}`}
                            onClick={() => toggleExpandirGrupo(grupo.nombre)}
                            title={expandido ? `Clic para recoger ${grupo.nombre}` : `Clic para desplegar las categorías de ${grupo.nombre} y editar sus celdas`}
                            style={{
                              borderBottom: "1.5px solid var(--line)",
                              borderLeft: esInicioTrimestre
                                ? `2.5px solid ${trimestre.bordeColor}55`
                                : q === "Q1"
                                ? "1px solid var(--line-soft)"
                                : "none",
                              padding: "6px 5px",
                              textAlign: "right",
                              fontWeight: 700,
                              color: val > 0 ? "var(--ink)" : "var(--ink-soft)",
                              fontSize: 11,
                              background: "var(--card)",
                              opacity: val > 0 ? (algunActivo ? 1 : 0.45) : 0.35,
                              cursor: "pointer",
                            }}
                          >
                            {val > 0 ? formatMoney(val) : "—"}
                          </td>
                        );
                      });
                    })}
                    <td
                      style={{
                        borderLeft: "1px solid var(--line)",
                        borderBottom: "1.5px solid var(--line)",
                        padding: "7px 10px",
                        textAlign: "right",
                        fontWeight: 700,
                        background: "var(--card)",
                        color: "var(--sage)",
                        fontSize: 12,
                        textDecoration: !algunActivo ? "line-through" : "none",
                        opacity: !algunActivo ? 0.5 : 1,
                      }}
                    >
                      {formatMoney(totalGrupo) || "0"}
                    </td>
                  </tr>

                  {/* Subcategorías dentro del segmento (ocultas por defecto, sólo visibles al expandir) */}
                  {expandido &&
                    grupo.categorias.map((cat, rowIdx) => {
                      const desactivada = desactivadasEmulacion.has(`cat:${cat.nombre}`);
                      return (
                        <tr
                          key={cat.nombre}
                          style={{
                            background: rowIdx % 2 === 0 ? "transparent" : "var(--paper)",
                            opacity: desactivada ? 0.45 : 1,
                            transition: "opacity 0.2s ease",
                          }}
                        >
                          <td
                            className="presupuesto-col-sticky"
                            style={{
                              position: "sticky",
                              left: 0,
                              background: rowIdx % 2 === 0 ? "var(--card)" : "var(--paper)",
                              padding: "6px 8px 6px 22px",
                              borderRight: "1px solid var(--line)",
                              borderBottom: "1px solid var(--line-soft)",
                              fontFamily: "Inter, sans-serif",
                              fontSize: 12.5,
                              color: cat.color || (cat.clasificacion === "Fijo" ? "var(--stamp)" : "var(--sage)"),
                              minWidth: COL_CATEGORIA_WIDTH,
                              width: COL_CATEGORIA_WIDTH,
                              maxWidth: COL_CATEGORIA_WIDTH,
                              boxSizing: "border-box",
                              whiteSpace: "nowrap",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                            }}
                            title={`${cat.nombre} (${cat.clasificacion || "Categoría"})${desactivada ? " — Desactivada en la simulación" : ""}`}
                          >
                            <div style={{ display: "flex", alignItems: "center", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                              <MiniSwitch
                                checked={!desactivada}
                                onChange={() => toggleEmulacion(`cat:${cat.nombre}`)}
                                title={desactivada ? `Activar ${cat.nombre} en el presupuesto` : `Desactivar ${cat.nombre} de la simulación`}
                              />
                              {(() => {
                                const IconoCategoria = ICONOS_CATEGORIA[iconoParaCategoria(cat.nombre)] || Receipt;
                                return <IconoCategoria size={13} style={{ display: "inline-block", flexShrink: 0, marginRight: 6, color: cat.color || "var(--ink-soft)" }} />;
                              })()}
                              <span
                                style={{
                                  overflow: "hidden",
                                  textOverflow: "ellipsis",
                                  whiteSpace: "nowrap",
                                  textDecoration: desactivada ? "line-through" : "none",
                                }}
                                title={cat.nombre}
                              >
                                {abreviarNombreCategoria(cat.nombre)}
                              </span>
                              {desactivada ? (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    abrirModalConfigurar(`cat:${cat.nombre}`, cat.nombre, cat.clasificacion);
                                  }}
                                  style={{
                                    background: "rgba(139, 92, 246, 0.16)",
                                    border: "1px solid rgba(139, 92, 246, 0.3)",
                                    borderRadius: 4,
                                    padding: "0 4px",
                                    fontSize: 8.5,
                                    fontWeight: 700,
                                    marginLeft: 4,
                                    color: "#8b5cf6",
                                    cursor: "pointer",
                                    flexShrink: 0,
                                  }}
                                  title="Clic para cambiar el año de la simulación"
                                >
                                  Off · Año
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    abrirModalConfigurar(`cat:${cat.nombre}`, cat.nombre, cat.clasificacion);
                                  }}
                                  style={{
                                    background: "transparent",
                                    border: "none",
                                    padding: "0 2px",
                                    color: "var(--ink-soft)",
                                    opacity: 0.45,
                                    cursor: "pointer",
                                    display: "inline-flex",
                                    alignItems: "center",
                                    marginLeft: 2,
                                    flexShrink: 0,
                                  }}
                                  title={`Configurar año de simulación para ${cat.nombre}`}
                                >
                                  <Sliders size={8.5} />
                                </button>
                              )}
                              {eventosConGasto.some((e) => String(e.categoriaGasto || "").trim().toLowerCase() === String(cat.nombre || "").trim().toLowerCase()) && (
                                <span title="Esta categoría tiene eventos vinculados en el Calendario" style={{ marginLeft: 4, opacity: 0.7, flexShrink: 0 }}>
                                  <CalendarIcon size={10} style={{ display: "inline-block" }} />
                                </span>
                              )}
                              {cat.agruparConCompromisos && (
                                <span title="Agrupada junto a Compromisos financieros" style={{ marginLeft: 4, opacity: 0.7, flexShrink: 0 }}>
                                  <Landmark size={10} style={{ display: "inline-block" }} />
                                </span>
                              )}
                              {cat.soloAsignablePorPuntos && (
                                <span title="Solo se puede asignar presupuesto canjeando puntos" style={{ marginLeft: 4, opacity: 0.7, flexShrink: 0 }}>
                                  <Lock size={10} style={{ display: "inline-block" }} />
                                </span>
                              )}
                            </div>
                          </td>
                          {MESES.map((_, i) => {
                            const mes = i + 1;
                            const trimestre = obtenerTrimestreMes(i);
                            return QUINCENAS.map((q) => {
                              const key = `${cat.nombre}-${mes}-${q}`;
                              const val = getCelda(cat.nombre, mes, q);
                              const montoEvento = getCeldaEventoCategoria(cat.nombre, mes, q);
                              const tieneManual = (val || 0) > 0;
                              const asigCat = asignacionesGastoPorCelda[key];
                              const nota = notasPorCelda[key];
                              const bloqueada = cat.soloAsignablePorPuntos;
                              const tooltipTexto = bloqueada
                                ? "Categoría no esencial (Deseo): solo se puede habilitar usando puntos generados en Puntos o al registrar el gasto."
                                : [
                                    montoEvento > 0
                                      ? tieneManual
                                        ? `Presupuesto asignado: ${formatMoney(val)} · Agendado en Calendario: ${formatMoney(montoEvento)} (ya incluido en el monto asignado)`
                                        : `Agendado en Calendario: ${formatMoney(montoEvento)} (escribe un monto si deseas reemplazarlo)`
                                      : null,
                                    asigCat?.total > 0
                                      ? `Refuerzo por quincena/extraordinario: ${formatMoney(asigCat.total)} (${asigCat.items.map((it) => it.eventoTipo || "Quincena").join(", ")})`
                                      : null,
                                    nota || null,
                                  ]
                                    .filter(Boolean)
                                    .join(" · ") || undefined;
                              const esInicioTrimestre = i % 3 === 0 && q === "Q1";
                              return (
                                <td
                                  key={key}
                                  style={{
                                    borderBottom: "1px solid var(--line-soft)",
                                    borderLeft: esInicioTrimestre
                                      ? `2.5px solid ${trimestre.bordeColor}55`
                                      : q === "Q1"
                                      ? "1px solid var(--line-soft)"
                                      : "none",
                                    padding: 0,
                                    position: "relative",
                                    background: asigCat?.total > 0 ? "rgba(16, 185, 129, 0.06)" : undefined,
                                  }}
                                  title={tooltipTexto}
                                >
                                  <CeldaPresupuestoInput
                                    val={val}
                                    montoEvento={tieneManual ? 0 : montoEvento}
                                    bloqueada={bloqueada}
                                    tooltipTexto={tooltipTexto}
                                    savingKey={savingKey}
                                    cellKey={key}
                                    cellStyle={{
                                      ...cellStyle,
                                      textDecoration: desactivada ? "line-through" : "none",
                                    }}
                                    nota={nota}
                                    onSave={(num) => handleBlur(cat.nombre, mes, q, num)}
                                  />
                                  {montoEvento > 0 && (
                                    <div
                                      style={{
                                        position: "absolute",
                                        bottom: 1,
                                        right: 2,
                                        fontSize: 8.5,
                                        fontWeight: 700,
                                        color: "var(--amber)",
                                        display: "flex",
                                        alignItems: "center",
                                        gap: 1,
                                        pointerEvents: "none",
                                        lineHeight: 1,
                                      }}
                                      title={
                                        tieneManual
                                          ? `Evento en Calendario (${formatMoney(montoEvento)}) cubierto por el presupuesto asignado`
                                          : `Agendado en Calendario: ${formatMoney(montoEvento)}`
                                      }
                                    >
                                      <CalendarIcon size={8} />
                                      {!tieneManual && Math.round(montoEvento).toLocaleString()}
                                    </div>
                                  )}
                                  {asigCat?.total > 0 && (
                                    <div
                                      style={{
                                        position: "absolute",
                                        top: 1,
                                        left: 2,
                                        fontSize: 8,
                                        fontWeight: 700,
                                        color: "var(--sage)",
                                        pointerEvents: "none",
                                        lineHeight: 1,
                                      }}
                                    >
                                      ★Extra
                                    </div>
                                  )}
                                </td>
                              );
                            });
                          })}
                          <td
                            style={{
                              borderLeft: "1px solid var(--line)",
                              borderBottom: "1px solid var(--line-soft)",
                              padding: "7px 10px",
                              textAlign: "right",
                              fontWeight: 600,
                              background: "var(--sage-bg)",
                              color: "var(--sage)",
                              textDecoration: desactivada ? "line-through" : "none",
                              opacity: desactivada ? 0.45 : 1,
                            }}
                            title={desactivada ? "Excluido de la suma de presupuesto (simulación en $0)" : undefined}
                          >
                            {formatMoney(totalPorCategoria(cat.nombre)) || "0"}
                          </td>
                        </tr>
                      );
                    })}
                </React.Fragment>
              );
            })}
            {gruposSuperiores.categoriasCompromisos && gruposSuperiores.categoriasCompromisos.length > 0 && (
              gruposSuperiores.categoriasCompromisos.map((cat, rowIdx) => {
                const desactivada = desactivadasEmulacion.has(`cat:${cat.nombre}`);
                return (
                  <tr
                    key={cat.nombre}
                    style={{
                      background: rowIdx % 2 === 0 ? "transparent" : "var(--paper)",
                      opacity: desactivada ? 0.45 : 1,
                      transition: "opacity 0.2s ease",
                    }}
                  >
                    <td
                      className="presupuesto-col-sticky"
                      style={{
                        position: "sticky",
                        left: 0,
                        background: rowIdx % 2 === 0 ? "var(--card)" : "var(--paper)",
                        padding: "6px 8px 6px 22px",
                        borderRight: "1px solid var(--line)",
                        borderBottom: "1px solid var(--line-soft)",
                        fontFamily: "Inter, sans-serif",
                        fontSize: 12.5,
                        color: cat.color || "var(--stamp)",
                        minWidth: COL_CATEGORIA_WIDTH,
                        width: COL_CATEGORIA_WIDTH,
                        maxWidth: COL_CATEGORIA_WIDTH,
                        boxSizing: "border-box",
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                      title={`${cat.nombre} (${cat.clasificacion || "Categoría"})${desactivada ? " — Desactivada en la simulación" : ""}`}
                    >
                      <div style={{ display: "flex", alignItems: "center", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        <MiniSwitch
                          checked={!desactivada}
                          onChange={() => toggleEmulacion(`cat:${cat.nombre}`)}
                          title={desactivada ? `Activar ${cat.nombre} en el presupuesto` : `Desactivar ${cat.nombre} de la simulación`}
                        />
                        {(() => {
                          const IconoCategoria = ICONOS_CATEGORIA[iconoParaCategoria(cat.nombre)] || Receipt;
                          return <IconoCategoria size={13} style={{ display: "inline-block", flexShrink: 0, marginRight: 6, color: cat.color || "var(--ink-soft)" }} />;
                        })()}
                        <span
                          style={{
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                            textDecoration: desactivada ? "line-through" : "none",
                          }}
                          title={cat.nombre}
                        >
                          {abreviarNombreCategoria(cat.nombre)}
                        </span>
                        {desactivada ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              abrirModalConfigurar(`cat:${cat.nombre}`, cat.nombre, cat.clasificacion);
                            }}
                            style={{
                              background: "rgba(139, 92, 246, 0.16)",
                              border: "1px solid rgba(139, 92, 246, 0.3)",
                              borderRadius: 4,
                              padding: "0 4px",
                              fontSize: 8.5,
                              fontWeight: 700,
                              marginLeft: 4,
                              color: "#8b5cf6",
                              cursor: "pointer",
                              flexShrink: 0,
                            }}
                            title="Clic para cambiar el año de la simulación"
                          >
                            Off · Año
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              abrirModalConfigurar(`cat:${cat.nombre}`, cat.nombre, cat.clasificacion);
                            }}
                            style={{
                              background: "transparent",
                              border: "none",
                              padding: "0 2px",
                              color: "var(--ink-soft)",
                              opacity: 0.45,
                              cursor: "pointer",
                              display: "inline-flex",
                              alignItems: "center",
                              marginLeft: 2,
                              flexShrink: 0,
                            }}
                            title={`Configurar año de simulación para ${cat.nombre}`}
                          >
                            <Sliders size={8.5} />
                          </button>
                        )}
                        <span title="Agrupada junto a Compromisos financieros" style={{ marginLeft: 4, opacity: 0.7, flexShrink: 0 }}>
                          <Landmark size={10} style={{ display: "inline-block" }} />
                        </span>
                      </div>
                    </td>
                    {MESES.map((_, i) => {
                      const mes = i + 1;
                      const trimestre = obtenerTrimestreMes(i);
                      return QUINCENAS.map((q) => {
                        const key = `${cat.nombre}-${mes}-${q}`;
                        const val = getCelda(cat.nombre, mes, q);
                        const montoEvento = getCeldaEventoCategoria(cat.nombre, mes, q);
                        const nota = notasPorCelda[key];
                        const esInicioTrimestre = i % 3 === 0 && q === "Q1";
                        return (
                          <td
                            key={key}
                            style={{
                              borderBottom: "1px solid var(--line-soft)",
                              borderLeft: esInicioTrimestre
                                ? `2.5px solid ${trimestre.bordeColor}55`
                                : q === "Q1"
                                ? "1px solid var(--line-soft)"
                                : "none",
                              padding: 0,
                              position: "relative",
                            }}
                          >
                            <CeldaPresupuestoInput
                              val={val}
                              montoEvento={(val || 0) > 0 ? 0 : montoEvento}
                              savingKey={savingKey}
                              cellKey={key}
                              cellStyle={{
                                ...cellStyle,
                                textDecoration: desactivada ? "line-through" : "none",
                              }}
                              nota={nota}
                              onSave={(num) => handleBlur(cat.nombre, mes, q, num)}
                            />
                          </td>
                        );
                      });
                    })}
                    <td
                      style={{
                        borderLeft: "1px solid var(--line)",
                        borderBottom: "1px solid var(--line-soft)",
                        padding: "7px 10px",
                        textAlign: "right",
                        fontWeight: 600,
                        background: "var(--sage-bg)",
                        color: "var(--sage)",
                        textDecoration: desactivada ? "line-through" : "none",
                        opacity: desactivada ? 0.45 : 1,
                      }}
                    >
                      {formatMoney(totalPorCategoria(cat.nombre)) || "0"}
                    </td>
                  </tr>
                );
              })
            )}
            {(prestamosActivos.length > 0 || tarjetasConPagoMinimo.length > 0) && (
              <tr style={{ background: "transparent" }}>
                <td
                  className="presupuesto-col-sticky"
                  style={{
                    position: "sticky",
                    left: 0,
                    background: "var(--stamp-bg)",
                    padding: "6px 8px",
                    borderRight: "1px solid var(--line)",
                    borderBottom: "1px solid var(--line-soft)",
                    fontFamily: "Inter, sans-serif",
                    fontSize: 12.5,
                    fontWeight: 600,
                    color: "var(--stamp)",
                    minWidth: COL_CATEGORIA_WIDTH,
                    width: COL_CATEGORIA_WIDTH,
                    maxWidth: COL_CATEGORIA_WIDTH,
                    boxSizing: "border-box",
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                  title="Compromisos financieros (usa el switch para activar o desactivar todos juntos, o despliega para elegir individualmente)"
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 5, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    <MiniSwitch
                      checked={algunCompromisoActivo}
                      onChange={toggleTodosCompromisos}
                      title={algunCompromisoActivo ? "Desactivar todos los compromisos financieros de la simulación" : "Activar todos los compromisos financieros"}
                    />
                    <div
                      onClick={() => setMostrarPrestamos((s) => !s)}
                      style={{ display: "flex", alignItems: "center", gap: 5, cursor: "pointer", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" }}
                    >
                      {mostrarPrestamos ? <ChevronUp size={12} style={{ flexShrink: 0 }} /> : <ChevronDown size={12} style={{ flexShrink: 0 }} />}
                      <Landmark size={11} style={{ flexShrink: 0 }} />
                      <span
                        style={{
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                          textDecoration: !algunCompromisoActivo ? "line-through" : "none",
                        }}
                        title="Compromisos financieros"
                      >
                        {abreviarNombreCategoria("Compromisos financieros")}
                      </span>
                    </div>
                  </div>
                </td>
                {MESES.map((_, i) => {
                  const mes = i + 1;
                  const trimestre = obtenerTrimestreMes(i);
                  return QUINCENAS.map((q) => {
                    const val = getCeldaPrestamosTodos(mes, q) + getCeldaTarjetasTodas(mes, q);
                    const esInicioTrimestre = i % 3 === 0 && q === "Q1";
                    return (
                      <td
                        key={`prestamos-resumen-${mes}-${q}`}
                        onClick={() => setMostrarPrestamos((s) => !s)}
                        title={mostrarPrestamos ? "Clic para recoger Compromisos financieros" : "Clic para desplegar préstamos y tarjetas y editar sus montos"}
                        style={{
                          borderBottom: "1px solid var(--line-soft)",
                          borderLeft: esInicioTrimestre
                            ? `2.5px solid ${trimestre.bordeColor}55`
                            : q === "Q1"
                            ? "1px solid var(--line-soft)"
                            : "none",
                          padding: "6px 4px",
                          textAlign: "right",
                          fontWeight: 600,
                          color: "var(--stamp)",
                          opacity: !algunCompromisoActivo ? 0.25 : (val ? 1 : 0.35),
                          textDecoration: !algunCompromisoActivo ? "line-through" : "none",
                          cursor: "pointer",
                        }}
                      >
                        {formatMoney(val) || "—"}
                      </td>
                    );
                  });
                })}
                <td
                  style={{
                    borderLeft: "1px solid var(--line)",
                    borderBottom: "1px solid var(--line-soft)",
                    padding: "7px 10px",
                    textAlign: "right",
                    fontWeight: 700,
                    background: "var(--stamp-bg)",
                    color: "var(--stamp)",
                    opacity: !algunCompromisoActivo ? 0.45 : 1,
                    textDecoration: !algunCompromisoActivo ? "line-through" : "none",
                  }}
                >
                  {formatMoney(totalPrestamosTodos() + totalTarjetasTodas()) || "0"}
                </td>
              </tr>
            )}
            {mostrarPrestamos &&
              prestamosActivos.map((p, idx) => {
              const rowIdx = categorias.length + idx;
              const desactivada = desactivadasEmulacion.has(`prestamo:${p.id}`);
              const entidad = entidades.find((e) => e.docId === p.entidadId);
              const entidadNombre = entidad?.name || p.entidadName || "";
              const labelPrestamo = entidadNombre ? `Préstamo ${p.numero} · ${entidadNombre}` : `Préstamo ${p.numero}`;
              return (
                <tr
                  key={`prestamo-${p.id}`}
                  style={{
                    background: rowIdx % 2 === 0 ? "transparent" : "var(--paper)",
                    opacity: desactivada ? 0.45 : 1,
                    transition: "opacity 0.2s ease",
                  }}
                >
                  <td
                    className="presupuesto-col-sticky"
                    style={{
                      position: "sticky",
                      left: 0,
                      background: rowIdx % 2 === 0 ? "var(--card)" : "var(--paper)",
                      padding: "6px 8px 6px 14px",
                      borderRight: "1px solid var(--line)",
                      borderBottom: "1px solid var(--line-soft)",
                      fontFamily: "Inter, sans-serif",
                      fontSize: 12,
                      color: "var(--stamp)",
                      minWidth: COL_CATEGORIA_WIDTH,
                      width: COL_CATEGORIA_WIDTH,
                      maxWidth: COL_CATEGORIA_WIDTH,
                      boxSizing: "border-box",
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                    title={`${labelPrestamo} — Calculado automáticamente desde Préstamos; haz clic en cualquier quincena para presupuestar un monto específico${desactivada ? " — Desactivado en la simulación" : ""}`}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 5, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      <MiniSwitch
                        checked={!desactivada}
                        onChange={() => toggleEmulacion(`prestamo:${p.id}`)}
                        title={desactivada ? `Activar ${labelPrestamo} en el presupuesto` : `Desactivar ${labelPrestamo} de la simulación`}
                      />
                      <Landmark size={10} style={{ flexShrink: 0 }} />
                      <span
                        style={{
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                          textDecoration: desactivada ? "line-through" : "none",
                        }}
                      >
                        {labelPrestamo}
                      </span>
                      {p.dividirEnQuincenas && !desactivada && (
                        <span
                          title={`Cuota dividida en 2 quincenas (${describirEscenarioDivision(p)}): Q1 RD$ ${(p.cuotaQ1 != null ? Number(p.cuotaQ1) : (Number(p.cuota) || 0) / 2).toLocaleString("es")} / Q2 RD$ ${(p.cuotaQ2 != null ? Number(p.cuotaQ2) : (Number(p.cuota) || 0) / 2).toLocaleString("es")}`}
                          style={{
                            fontSize: 9,
                            fontWeight: 700,
                            padding: "1px 5px",
                            borderRadius: 4,
                            background: "rgba(16, 185, 129, 0.15)",
                            color: "var(--sage)",
                            flexShrink: 0,
                          }}
                        >
                          ½+½ {p.escenarioDivision === "semestral" ? "Sem" : p.escenarioDivision === "trimestral" ? "Trim" : p.escenarioDivision === "personalizado" ? "Meses" : "Anual"}
                        </span>
                      )}
                      {desactivada ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            abrirModalConfigurar(`prestamo:${p.id}`, `Préstamo ${p.numero}`, "Préstamo");
                          }}
                          style={{
                            fontSize: 8.5,
                            fontWeight: 700,
                            padding: "1px 4px",
                            borderRadius: 3,
                            background: "rgba(239, 68, 68, 0.2)",
                            color: "var(--crimson)",
                            border: "1px solid rgba(239, 68, 68, 0.35)",
                            cursor: "pointer",
                            marginLeft: 3,
                            flexShrink: 0,
                          }}
                          title="Clic para cambiar el año de la simulación"
                        >
                          Off · Año
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            abrirModalConfigurar(`prestamo:${p.id}`, `Préstamo ${p.numero}`, "Préstamo");
                          }}
                          style={{
                            background: "transparent",
                            border: "none",
                            padding: "0 2px",
                            color: "var(--ink-soft)",
                            opacity: 0.45,
                            cursor: "pointer",
                            display: "inline-flex",
                            alignItems: "center",
                            marginLeft: 2,
                            flexShrink: 0,
                          }}
                          title={`Configurar año de simulación para Préstamo ${p.numero}`}
                        >
                          <Sliders size={8.5} />
                        </button>
                      )}
                    </div>
                  </td>
                  {MESES.map((_, i) => {
                    const mes = i + 1;
                    const trimestre = obtenerTrimestreMes(i);
                    return QUINCENAS.map((q) => {
                      const val = getCeldaPrestamo(p, mes, q);
                      const baseAuto = getCeldaPrestamoBase(p, mes, q);
                      const overrideKey = `${year}-${mes}-${q}`;
                      const tieneOverride = Boolean(
                        p.presupuestoOverrides &&
                        Object.prototype.hasOwnProperty.call(p.presupuestoOverrides, overrideKey)
                      );
                      const cellKey = `prestamo-${p.id}-${mes}-${q}`;
                      const esInicioTrimestre = i % 3 === 0 && q === "Q1";
                      const asigPrest = asignacionesDeudaPorCelda[`prestamo-${p.id}-${mes}-${q}`];
                      const tooltipPrestamo = [
                        tieneOverride
                          ? `Editado manualmente: ${formatMoney(val)} (cálculo automático: ${baseAuto > 0 ? formatMoney(baseAuto) : "$0"})`
                          : `Préstamo ${p.numero}: clic para editar o presupuestar en esta quincena`,
                        asigPrest?.total > 0
                          ? `Asignación extraordinaria planificada: ${formatMoney(asigPrest.total)} (${asigPrest.items.map((it) => it.eventoTipo || "Extra").join(", ")})`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(" · ");
                      return (
                        <td
                          key={`${p.id}-${mes}-${q}`}
                          style={{
                            borderBottom: "1px solid var(--line-soft)",
                            borderLeft: esInicioTrimestre
                              ? `2.5px solid ${trimestre.bordeColor}55`
                              : q === "Q1"
                              ? "1px solid var(--line-soft)"
                              : "none",
                            padding: 0,
                            position: "relative",
                            background: tieneOverride
                              ? "rgba(217, 119, 6, 0.08)"
                              : asigPrest?.total > 0
                              ? "rgba(16, 185, 129, 0.06)"
                              : "transparent",
                          }}
                          title={tooltipPrestamo}
                        >
                          <CeldaPresupuestoInput
                            val={val}
                            montoEvento={0}
                            bloqueada={esVistaCompartida}
                            tooltipTexto={tooltipPrestamo}
                            savingKey={savingKey}
                            cellKey={cellKey}
                            cellStyle={{
                              ...cellStyle,
                              color: "var(--stamp)",
                              fontWeight: tieneOverride ? 700 : 500,
                              opacity: desactivada ? 0.35 : (val ? 1 : 0.65),
                              textDecoration: desactivada ? "line-through" : "none",
                            }}
                            nota={null}
                            onSave={(num) => handleBlurPrestamo(p, mes, q, num)}
                          />
                          {asigPrest?.total > 0 && (
                            <div
                              style={{
                                position: "absolute",
                                bottom: 1,
                                left: 2,
                                fontSize: 8,
                                fontWeight: 700,
                                color: "var(--sage)",
                                pointerEvents: "none",
                                lineHeight: 1,
                              }}
                              title={`Asignado de ingreso extra: ${formatMoney(asigPrest.total)}`}
                            >
                              ★Extra
                            </div>
                          )}
                          {tieneOverride && !esVistaCompartida && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                quitarPrestamoPresupuestoCelda(p.id, year, mes, q);
                              }}
                              title={`Restaurar valor automático (${baseAuto > 0 ? formatMoney(baseAuto) : "$0"})`}
                              style={{
                                position: "absolute",
                                top: 1,
                                left: 2,
                                zIndex: 2,
                                width: 11,
                                height: 11,
                                padding: 0,
                                border: "none",
                                borderRadius: 3,
                                background: "rgba(217, 119, 6, 0.22)",
                                color: "var(--amber)",
                                fontSize: 8.5,
                                fontWeight: 800,
                                lineHeight: 1,
                                cursor: "pointer",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                              }}
                            >
                              ↺
                            </button>
                          )}
                        </td>
                      );
                    });
                  })}
                  <td
                    style={{
                      borderLeft: "1px solid var(--line)",
                      borderBottom: "1px solid var(--line-soft)",
                      padding: "7px 10px",
                      textAlign: "right",
                      fontWeight: 600,
                      background: "var(--stamp-bg)",
                      color: "var(--stamp)",
                      opacity: desactivada ? 0.45 : 1,
                      textDecoration: desactivada ? "line-through" : "none",
                    }}
                    title={desactivada ? "Excluido del presupuesto (simulación en $0)" : undefined}
                  >
                    {formatMoney(totalPorPrestamo(p)) || "0"}
                  </td>
                </tr>
              );
            })}
            {contratosActivos.length > 0 && (
              <tr style={{ background: "transparent" }}>
                <td
                  className="presupuesto-col-sticky"
                  style={{
                    position: "sticky",
                    left: 0,
                    background: "var(--card)",
                    padding: "6px 8px",
                    borderRight: "1px solid var(--line)",
                    borderBottom: "1px solid var(--line-soft)",
                    fontFamily: "Inter, sans-serif",
                    fontSize: 12.5,
                    fontWeight: 600,
                    color: "var(--amber)",
                    minWidth: COL_CATEGORIA_WIDTH,
                    width: COL_CATEGORIA_WIDTH,
                    maxWidth: COL_CATEGORIA_WIDTH,
                    boxSizing: "border-box",
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                  title="Contratos y servicios activos (clic para desplegar o recoger)"
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 5, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    <MiniSwitch
                      checked={algunContratoActivo}
                      onChange={toggleTodosContratos}
                      title={algunContratoActivo ? "Desactivar todos los contratos de la simulación" : "Activar todos los contratos"}
                    />
                    <div
                      onClick={() => setMostrarContratos((s) => !s)}
                      style={{ display: "flex", alignItems: "center", gap: 5, cursor: "pointer", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" }}
                    >
                      {mostrarContratos ? <ChevronUp size={12} style={{ flexShrink: 0 }} /> : <ChevronDown size={12} style={{ flexShrink: 0 }} />}
                      <FileText size={11} style={{ flexShrink: 0 }} />
                      <span
                        style={{
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                          textDecoration: !algunContratoActivo ? "line-through" : "none",
                        }}
                      >
                        Contratos y servicios
                      </span>
                    </div>
                  </div>
                </td>
                {MESES.map((_, i) => {
                  const mes = i + 1;
                  const trimestre = obtenerTrimestreMes(i);
                  return QUINCENAS.map((q) => {
                    const val = getCeldaContratosTodos(mes, q);
                    const esInicioTrimestre = i % 3 === 0 && q === "Q1";
                    return (
                      <td
                        key={`contratos-resumen-${mes}-${q}`}
                        onClick={() => setMostrarContratos((s) => !s)}
                        title={mostrarContratos ? "Clic para recoger Contratos y servicios" : "Clic para desplegar contratos y servicios"}
                        style={{
                          borderBottom: "1px solid var(--line-soft)",
                          borderLeft: esInicioTrimestre
                            ? `2.5px solid ${trimestre.bordeColor}55`
                            : q === "Q1"
                            ? "1px solid var(--line-soft)"
                            : "none",
                          padding: "6px 4px",
                          textAlign: "right",
                          fontWeight: 600,
                          color: "var(--amber)",
                          opacity: !algunContratoActivo ? 0.25 : (val ? 1 : 0.35),
                          textDecoration: !algunContratoActivo ? "line-through" : "none",
                          cursor: "pointer",
                        }}
                      >
                        {formatMoney(val) || "—"}
                      </td>
                    );
                  });
                })}
                <td
                  style={{
                    borderLeft: "1px solid var(--line)",
                    borderBottom: "1px solid var(--line-soft)",
                    padding: "7px 10px",
                    textAlign: "right",
                    fontWeight: 700,
                    background: "var(--amber-bg)",
                    color: "var(--amber)",
                    opacity: !algunContratoActivo ? 0.45 : 1,
                    textDecoration: !algunContratoActivo ? "line-through" : "none",
                  }}
                >
                  {formatMoney(totalContratosTodos()) || "0"}
                </td>
              </tr>
            )}
            {mostrarContratos &&
              contratosActivos.map((c, idx) => {
              const rowIdx = categorias.length + prestamosActivos.length + idx;
              const desactivada = desactivadasEmulacion.has(`contrato:${c.id}`);
              return (
                <tr
                  key={`contrato-${c.id}`}
                  style={{
                    background: rowIdx % 2 === 0 ? "transparent" : "var(--paper)",
                    opacity: desactivada ? 0.45 : 1,
                    transition: "opacity 0.2s ease",
                  }}
                >
                  <td
                    className="presupuesto-col-sticky"
                    style={{
                      position: "sticky",
                      left: 0,
                      background: rowIdx % 2 === 0 ? "var(--card)" : "var(--paper)",
                      padding: "6px 8px 6px 14px",
                      borderRight: "1px solid var(--line)",
                      borderBottom: "1px solid var(--line-soft)",
                      fontFamily: "Inter, sans-serif",
                      fontSize: 12,
                      color: "var(--stamp)",
                      minWidth: COL_CATEGORIA_WIDTH,
                      width: COL_CATEGORIA_WIDTH,
                      maxWidth: COL_CATEGORIA_WIDTH,
                      boxSizing: "border-box",
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                    title={`Calculado automáticamente desde Contratos (día ${c.diaPago || "—"}${c.diasGracia ? ` + ${c.diasGracia} días de gracia` : ""})${c.entidadName ? ` — Entidad: ${c.entidadName}` : ""} · Haz clic en cualquier quincena para editar el monto${desactivada ? " — Desactivado en la simulación" : ""}`}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 5, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      <MiniSwitch
                        checked={!desactivada}
                        onChange={() => toggleEmulacion(`contrato:${c.id}`)}
                        title={desactivada ? `Activar Contrato ${c.nombre} en el presupuesto` : `Desactivar Contrato ${c.nombre} de la simulación`}
                      />
                      <FileText size={10} style={{ flexShrink: 0 }} />
                      <span
                        style={{
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                          textDecoration: desactivada ? "line-through" : "none",
                        }}
                        title={`Contrato ${c.nombre}`}
                      >
                        Contrato {abreviarNombreCategoria(c.nombre)}
                      </span>
                      {desactivada ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            abrirModalConfigurar(`contrato:${c.id}`, `Contrato ${c.nombre}`, "Contrato");
                          }}
                          style={{
                            fontSize: 8.5,
                            fontWeight: 700,
                            padding: "1px 4px",
                            borderRadius: 3,
                            background: "rgba(239, 68, 68, 0.2)",
                            color: "var(--crimson)",
                            border: "1px solid rgba(239, 68, 68, 0.35)",
                            cursor: "pointer",
                            marginLeft: 3,
                            flexShrink: 0,
                          }}
                          title="Clic para cambiar el año de la simulación"
                        >
                          Off · Año
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            abrirModalConfigurar(`contrato:${c.id}`, `Contrato ${c.nombre}`, "Contrato");
                          }}
                          style={{
                            background: "transparent",
                            border: "none",
                            padding: "0 2px",
                            color: "var(--ink-soft)",
                            opacity: 0.45,
                            cursor: "pointer",
                            display: "inline-flex",
                            alignItems: "center",
                            marginLeft: 2,
                            flexShrink: 0,
                          }}
                          title={`Configurar año de simulación para Contrato ${c.nombre}`}
                        >
                          <Sliders size={8.5} />
                        </button>
                      )}
                    </div>
                  </td>
                  {MESES.map((_, i) => {
                    const mes = i + 1;
                    const trimestre = obtenerTrimestreMes(i);
                    return QUINCENAS.map((q) => {
                      const val = getCeldaContrato(c, mes, q);
                      const baseAuto = getCeldaContratoBase(c, mes, q);
                      const overrideKey = `${year}-${mes}-${q}`;
                      const tieneOverride = Boolean(
                        c.presupuestoOverrides &&
                        Object.prototype.hasOwnProperty.call(c.presupuestoOverrides, overrideKey)
                      );
                      const cellKey = `contrato-${c.id}-${mes}-${q}`;
                      const esInicioTrimestre = i % 3 === 0 && q === "Q1";
                      const tooltipContrato = tieneOverride
                        ? `Editado manualmente: ${formatMoney(val)} (cálculo automático: ${baseAuto > 0 ? formatMoney(baseAuto) : "$0"})`
                        : `Contrato ${c.nombre}: clic para editar o presupuestar en esta quincena`;
                      return (
                        <td
                          key={`${c.id}-${mes}-${q}`}
                          style={{
                            borderBottom: "1px solid var(--line-soft)",
                            borderLeft: esInicioTrimestre
                              ? `2.5px solid ${trimestre.bordeColor}55`
                              : q === "Q1"
                              ? "1px solid var(--line-soft)"
                              : "none",
                            padding: 0,
                            position: "relative",
                            background: tieneOverride ? "rgba(217, 119, 6, 0.08)" : "transparent",
                          }}
                          title={tooltipContrato}
                        >
                          <CeldaPresupuestoInput
                            val={val}
                            montoEvento={0}
                            bloqueada={esVistaCompartida}
                            tooltipTexto={tooltipContrato}
                            savingKey={savingKey}
                            cellKey={cellKey}
                            cellStyle={{
                              ...cellStyle,
                              color: "var(--stamp)",
                              fontWeight: tieneOverride ? 700 : 500,
                              opacity: desactivada ? 0.35 : (val ? 1 : 0.65),
                              textDecoration: desactivada ? "line-through" : "none",
                            }}
                            nota={null}
                            onSave={(num) => handleBlurContrato(c, mes, q, num)}
                          />
                          {tieneOverride && !esVistaCompartida && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                quitarContratoPresupuestoCelda(c.id, year, mes, q);
                              }}
                              title={`Restaurar valor automático (${baseAuto > 0 ? formatMoney(baseAuto) : "$0"})`}
                              style={{
                                position: "absolute",
                                top: 1,
                                left: 2,
                                zIndex: 2,
                                width: 11,
                                height: 11,
                                padding: 0,
                                border: "none",
                                borderRadius: 3,
                                background: "rgba(217, 119, 6, 0.22)",
                                color: "var(--amber)",
                                fontSize: 8.5,
                                fontWeight: 800,
                                lineHeight: 1,
                                cursor: "pointer",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                              }}
                            >
                              ↺
                            </button>
                          )}
                        </td>
                      );
                    });
                  })}
                  <td
                    style={{
                      borderLeft: "1px solid var(--line)",
                      borderBottom: "1px solid var(--line-soft)",
                      padding: "7px 10px",
                      textAlign: "right",
                      fontWeight: 600,
                      background: "var(--stamp-bg)",
                      color: "var(--stamp)",
                      opacity: desactivada ? 0.45 : 1,
                      textDecoration: desactivada ? "line-through" : "none",
                    }}
                    title={desactivada ? "Excluido del presupuesto (simulación en $0)" : undefined}
                  >
                    {formatMoney(totalPorContrato(c)) || "0"}
                  </td>
                </tr>
              );
            })}
            {mostrarPrestamos &&
              tarjetasConPagoMinimo.map((t, idx) => {
                const diaPago = Number(t.fechaPago) || 20;
                const quincenaEfectiva = diaPago >= 15 ? "Q2" : "Q1";
                const rowIdx = categorias.length + prestamosActivos.length + contratosActivos.length + idx * 2;
                const tieneUSD = tarjetaTieneFilaUSD(t);
                const tieneRD = tarjetaTieneFilaRD(t);
                const desactivadaRD = desactivadasEmulacion.has(`tarjeta:${t.id || idx}-rd`);
                const desactivadaUSD = desactivadasEmulacion.has(`tarjeta:${t.id || idx}-usd`);
                const factorUSD = tipoCambio && tipoCambio > 0 ? tipoCambio : 60.3;

                return (
                  <React.Fragment key={`tarjeta-minimo-${t.id || idx}`}>
                    {tieneRD && (
                      <tr
                        style={{
                          background: rowIdx % 2 === 0 ? "transparent" : "var(--paper)",
                          opacity: desactivadaRD ? 0.45 : 1,
                          transition: "opacity 0.2s ease",
                        }}
                      >
                        <td
                          className="presupuesto-col-sticky"
                          style={{
                            position: "sticky",
                            left: 0,
                            background: rowIdx % 2 === 0 ? "var(--card)" : "var(--paper)",
                            padding: "6px 8px 6px 14px",
                            borderRight: "1px solid var(--line)",
                            borderBottom: "1px solid var(--line-soft)",
                            fontFamily: "Inter, sans-serif",
                            fontSize: 12,
                            color: "var(--stamp)",
                            minWidth: COL_CATEGORIA_WIDTH,
                            width: COL_CATEGORIA_WIDTH,
                            maxWidth: COL_CATEGORIA_WIDTH,
                            boxSizing: "border-box",
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                          }}
                          title={`Tarjeta de crédito: ${t.nombre || "Tarjeta"}${t.banco ? ` · ${t.banco}` : ""} (vence día ${diaPago} · ${quincenaEfectiva}) · Haz clic en cualquier quincena para editar el monto en pesos${desactivadaRD ? " — Desactivado en la simulación" : ""}`}
                        >
                          <div style={{ display: "flex", alignItems: "center", gap: 5, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            <MiniSwitch
                              checked={!desactivadaRD}
                              onChange={() => toggleEmulacion(`tarjeta:${t.id || idx}-rd`)}
                              title={desactivadaRD ? `Activar pago de ${t.nombre || "Tarjeta"} en el presupuesto` : `Desactivar pago de ${t.nombre || "Tarjeta"} de la simulación`}
                            />
                            <CreditCard size={10} style={{ flexShrink: 0 }} />
                            <span
                              style={{
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                                whiteSpace: "nowrap",
                                textDecoration: desactivadaRD ? "line-through" : "none",
                              }}
                              title={`Mín. ${t.nombre || "Tarjeta"}`}
                            >
                              Mín. {abreviarNombreCategoria(t.nombre || "Tarjeta")}
                            </span>
                            {desactivadaRD ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  abrirModalConfigurar(`tarjeta:${t.id || idx}-rd`, `Mín. ${t.nombre || "Tarjeta"} (RD$)`, "Tarjeta");
                                }}
                                style={{
                                  fontSize: 8.5,
                                  fontWeight: 700,
                                  padding: "1px 4px",
                                  borderRadius: 3,
                                  background: "rgba(239, 68, 68, 0.2)",
                                  color: "var(--crimson)",
                                  border: "1px solid rgba(239, 68, 68, 0.35)",
                                  cursor: "pointer",
                                  marginLeft: 3,
                                  flexShrink: 0,
                                }}
                                title="Clic para cambiar el año de la simulación"
                              >
                                Off · Año
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  abrirModalConfigurar(`tarjeta:${t.id || idx}-rd`, `Mín. ${t.nombre || "Tarjeta"} (RD$)`, "Tarjeta");
                                }}
                                style={{
                                  background: "transparent",
                                  border: "none",
                                  padding: "0 2px",
                                  color: "var(--ink-soft)",
                                  opacity: 0.45,
                                  cursor: "pointer",
                                  display: "inline-flex",
                                  alignItems: "center",
                                  marginLeft: 2,
                                  flexShrink: 0,
                                }}
                                title={`Configurar año de simulación para pago RD$ de ${t.nombre || "Tarjeta"}`}
                              >
                                <Sliders size={8.5} />
                              </button>
                            )}
                          </div>
                        </td>
                        {MESES.map((_, i) => {
                          const mes = i + 1;
                          const trimestre = obtenerTrimestreMes(i);
                          return QUINCENAS.map((q) => {
                            const val = getCeldaTarjetaMinimo(t, mes, q, "RD");
                            const baseAuto = getCeldaTarjetaMinimoBase(t, mes, q, "RD");
                            const tieneOverride = tieneOverrideTarjeta(t, mes, q, "RD");
                            const cellKey = `tarjeta-${t.id || idx}-RD-${mes}-${q}`;
                            const infoQ = presupuestoIngresosAnual?.ingresosPorQuincena?.[`${mes}-${q}`];
                            const tieneExtraQ = Boolean(
                              infoQ && ((infoQ.regalia || 0) > 0 || (infoQ.bonificacion || 0) > 0 || (infoQ.bonoVacacional || 0) > 0 || (infoQ.otrosPuntuales || 0) > 0)
                            );
                            const asigTarj = t.id ? asignacionesDeudaPorCelda[`tarjeta-${t.id}-RD-${mes}-${q}`] : null;
                            const tooltipTarjetaRD = [
                              tieneOverride
                                ? `Editado manualmente: ${formatMoney(val)} (mínimo automático: ${baseAuto > 0 ? formatMoney(baseAuto) : "$0"})`
                                : `${t.nombre || "Tarjeta"} (RD$): clic para editar o asignar monto en pesos en esta quincena`,
                              tieneExtraQ ? "Quincena con ingreso extraordinario disponible (ej. Doble Sueldo)" : null,
                              asigTarj?.total > 0
                                ? `Asignación planificada: ${formatMoney(asigTarj.total)} (${asigTarj.items.map((it) => it.eventoTipo || "Extra").join(", ")})`
                                : null,
                            ]
                              .filter(Boolean)
                              .join(" · ");
                            const esInicioTrimestre = i % 3 === 0 && q === "Q1";
                            return (
                              <td
                                key={`${t.id || idx}-rd-${mes}-${q}`}
                                style={{
                                  borderBottom: "1px solid var(--line-soft)",
                                  borderLeft: esInicioTrimestre
                                    ? `2.5px solid ${trimestre.bordeColor}55`
                                    : q === "Q1"
                                    ? "1px solid var(--line-soft)"
                                    : "none",
                                  padding: 0,
                                  position: "relative",
                                  background: tieneOverride
                                    ? "rgba(217, 119, 6, 0.08)"
                                    : asigTarj?.total > 0
                                    ? "rgba(16, 185, 129, 0.06)"
                                    : "transparent",
                                }}
                                title={tooltipTarjetaRD}
                              >
                                <CeldaPresupuestoInput
                                  val={val}
                                  montoEvento={0}
                                  bloqueada={esVistaCompartida || !t.id}
                                  tooltipTexto={tooltipTarjetaRD}
                                  savingKey={savingKey}
                                  cellKey={cellKey}
                                  cellStyle={{
                                    ...cellStyle,
                                    color: "var(--stamp)",
                                    fontWeight: tieneOverride ? 700 : 500,
                                    opacity: desactivadaRD ? 0.25 : (val ? 1 : 0.65),
                                    textDecoration: desactivadaRD ? "line-through" : "none",
                                  }}
                                  nota={null}
                                  onSave={(num) => handleBlurTarjeta(t, mes, q, "RD", num)}
                                />
                                {asigTarj?.total > 0 && (
                                  <div
                                    style={{
                                      position: "absolute",
                                      bottom: 1,
                                      left: 2,
                                      fontSize: 8,
                                      fontWeight: 700,
                                      color: "var(--sage)",
                                      pointerEvents: "none",
                                      lineHeight: 1,
                                    }}
                                    title={`Asignado desde ingreso extra: ${formatMoney(asigTarj.total)}`}
                                  >
                                    ★Extra
                                  </div>
                                )}
                                {tieneOverride && !esVistaCompartida && t.id && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      quitarTarjetaPresupuestoCelda(t.id, year, mes, q, "RD");
                                    }}
                                    title={`Restaurar valor automático (${baseAuto > 0 ? formatMoney(baseAuto) : "$0"})`}
                                    style={{
                                      position: "absolute",
                                      top: 1,
                                      left: 2,
                                      zIndex: 2,
                                      width: 11,
                                      height: 11,
                                      padding: 0,
                                      border: "none",
                                      borderRadius: 3,
                                      background: "rgba(217, 119, 6, 0.22)",
                                      color: "var(--amber)",
                                      fontSize: 8.5,
                                      fontWeight: 800,
                                      lineHeight: 1,
                                      cursor: "pointer",
                                      display: "flex",
                                      alignItems: "center",
                                      justifyContent: "center",
                                    }}
                                  >
                                    ↺
                                  </button>
                                )}
                              </td>
                            );
                          });
                        })}
                        <td
                          style={{
                            borderLeft: "1px solid var(--line)",
                            borderBottom: "1px solid var(--line-soft)",
                            padding: "7px 10px",
                            textAlign: "right",
                            fontWeight: 600,
                            background: "var(--stamp-bg)",
                            color: "var(--stamp)",
                            opacity: desactivadaRD ? 0.45 : 1,
                            textDecoration: desactivadaRD ? "line-through" : "none",
                          }}
                          title={desactivadaRD ? "Excluido del presupuesto (simulación en $0)" : undefined}
                        >
                          {formatMoney(totalPorTarjetaMinimo(t, "RD")) || "0"}
                        </td>
                      </tr>
                    )}
                    {tieneUSD && (
                      <tr
                        style={{
                          background: (rowIdx + 1) % 2 === 0 ? "transparent" : "var(--paper)",
                          opacity: desactivadaUSD ? 0.45 : 1,
                          transition: "opacity 0.2s ease",
                        }}
                      >
                        <td
                          className="presupuesto-col-sticky"
                          style={{
                            position: "sticky",
                            left: 0,
                            background: (rowIdx + 1) % 2 === 0 ? "var(--card)" : "var(--paper)",
                            padding: "6px 8px 6px 14px",
                            borderRight: "1px solid var(--line)",
                            borderBottom: "1px solid var(--line-soft)",
                            fontFamily: "Inter, sans-serif",
                            fontSize: 12,
                            color: "var(--stamp)",
                            minWidth: COL_CATEGORIA_WIDTH,
                            width: COL_CATEGORIA_WIDTH,
                            maxWidth: COL_CATEGORIA_WIDTH,
                            boxSizing: "border-box",
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                          }}
                          title={`Pago USD convertido a RD$ (mín. US$ ${Number(t.pagoMinimoUSD || 0).toFixed(2)} · tasa ~${factorUSD}) · vence día ${diaPago} (${quincenaEfectiva}) · Haz clic en cualquier celda para editar en pesos${desactivadaUSD ? " — Desactivado en la simulación" : ""}`}
                        >
                          <div style={{ display: "flex", alignItems: "center", gap: 5, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            <MiniSwitch
                              checked={!desactivadaUSD}
                              onChange={() => toggleEmulacion(`tarjeta:${t.id || idx}-usd`)}
                              title={desactivadaUSD ? `Activar pago USD de ${t.nombre || "Tarjeta"} en el presupuesto` : `Desactivar pago USD de ${t.nombre || "Tarjeta"} de la simulación`}
                            />
                            <CreditCard size={10} style={{ flexShrink: 0 }} />
                            <span
                              style={{
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                                whiteSpace: "nowrap",
                                textDecoration: desactivadaUSD ? "line-through" : "none",
                              }}
                              title={`Mín. ${t.nombre || "Tarjeta"} (USD)`}
                            >
                              Mín. {abreviarNombreCategoria(t.nombre || "Tarjeta")} (USD)
                            </span>
                            {desactivadaUSD ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  abrirModalConfigurar(`tarjeta:${t.id || idx}-usd`, `Mín. ${t.nombre || "Tarjeta"} (USD)`, "Tarjeta");
                                }}
                                style={{
                                  fontSize: 8.5,
                                  fontWeight: 700,
                                  padding: "1px 4px",
                                  borderRadius: 3,
                                  background: "rgba(239, 68, 68, 0.2)",
                                  color: "var(--crimson)",
                                  border: "1px solid rgba(239, 68, 68, 0.35)",
                                  cursor: "pointer",
                                  marginLeft: 3,
                                  flexShrink: 0,
                                }}
                                title="Clic para cambiar el año de la simulación"
                              >
                                Off · Año
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  abrirModalConfigurar(`tarjeta:${t.id || idx}-usd`, `Mín. ${t.nombre || "Tarjeta"} (USD)`, "Tarjeta");
                                }}
                                style={{
                                  background: "transparent",
                                  border: "none",
                                  padding: "0 2px",
                                  color: "var(--ink-soft)",
                                  opacity: 0.45,
                                  cursor: "pointer",
                                  display: "inline-flex",
                                  alignItems: "center",
                                  marginLeft: 2,
                                  flexShrink: 0,
                                }}
                                title={`Configurar año de simulación para pago USD de ${t.nombre || "Tarjeta"}`}
                              >
                                <Sliders size={8.5} />
                              </button>
                            )}
                          </div>
                        </td>
                        {MESES.map((_, i) => {
                          const mes = i + 1;
                          const trimestre = obtenerTrimestreMes(i);
                          return QUINCENAS.map((q) => {
                            const val = getCeldaTarjetaMinimo(t, mes, q, "USD");
                            const baseAuto = getCeldaTarjetaMinimoBase(t, mes, q, "USD");
                            const tieneOverride = tieneOverrideTarjeta(t, mes, q, "USD");
                            const cellKey = `tarjeta-${t.id || idx}-USD-${mes}-${q}`;
                            const infoQ = presupuestoIngresosAnual?.ingresosPorQuincena?.[`${mes}-${q}`];
                            const tieneExtraQ = Boolean(
                              infoQ && ((infoQ.regalia || 0) > 0 || (infoQ.bonificacion || 0) > 0 || (infoQ.bonoVacacional || 0) > 0 || (infoQ.otrosPuntuales || 0) > 0)
                            );
                            const asigTarj = t.id ? asignacionesDeudaPorCelda[`tarjeta-${t.id}-USD-${mes}-${q}`] : null;
                            const equivUSD = val > 0 ? val / factorUSD : 0;
                            const tooltipTarjetaUSD = [
                              tieneOverride
                                ? `Editado manualmente en pesos: ${formatMoney(val)} (≈ US$ ${equivUSD.toFixed(2)} · mínimo automático: ${baseAuto > 0 ? formatMoney(baseAuto) : "$0"})`
                                : val > 0
                                ? `Equivalente en RD$ de US$ ${equivUSD.toFixed(2)} — clic para editar el monto en pesos`
                                : `${t.nombre || "Tarjeta"} (USD en RD$): clic para asignar monto en pesos en esta quincena`,
                              tieneExtraQ ? "Quincena con ingreso extraordinario disponible (ej. Doble Sueldo)" : null,
                              asigTarj?.total > 0
                                ? `Asignación planificada: ${formatMoney(asigTarj.total)} (${asigTarj.items.map((it) => it.eventoTipo || "Extra").join(", ")})`
                                : null,
                            ]
                              .filter(Boolean)
                              .join(" · ");
                            const esInicioTrimestre = i % 3 === 0 && q === "Q1";
                            return (
                              <td
                                key={`${t.id || idx}-usd-${mes}-${q}`}
                                style={{
                                  borderBottom: "1px solid var(--line-soft)",
                                  borderLeft: esInicioTrimestre
                                    ? `2.5px solid ${trimestre.bordeColor}55`
                                    : q === "Q1"
                                    ? "1px solid var(--line-soft)"
                                    : "none",
                                  padding: 0,
                                  position: "relative",
                                  background: tieneOverride
                                    ? "rgba(217, 119, 6, 0.08)"
                                    : asigTarj?.total > 0
                                    ? "rgba(16, 185, 129, 0.06)"
                                    : "transparent",
                                }}
                                title={tooltipTarjetaUSD}
                              >
                                <CeldaPresupuestoInput
                                  val={val}
                                  montoEvento={0}
                                  bloqueada={esVistaCompartida || !t.id}
                                  tooltipTexto={tooltipTarjetaUSD}
                                  savingKey={savingKey}
                                  cellKey={cellKey}
                                  cellStyle={{
                                    ...cellStyle,
                                    color: "var(--stamp)",
                                    fontWeight: tieneOverride ? 700 : 500,
                                    opacity: desactivadaUSD ? 0.25 : (val ? 1 : 0.65),
                                    textDecoration: desactivadaUSD ? "line-through" : "none",
                                  }}
                                  nota={null}
                                  onSave={(num) => handleBlurTarjeta(t, mes, q, "USD", num)}
                                />
                                {asigTarj?.total > 0 && (
                                  <div
                                    style={{
                                      position: "absolute",
                                      bottom: 1,
                                      left: 2,
                                      fontSize: 8,
                                      fontWeight: 700,
                                      color: "var(--sage)",
                                      pointerEvents: "none",
                                      lineHeight: 1,
                                    }}
                                    title={`Asignado desde ingreso extra: ${formatMoney(asigTarj.total)}`}
                                  >
                                    ★Extra
                                  </div>
                                )}
                                {tieneOverride && !esVistaCompartida && t.id && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      quitarTarjetaPresupuestoCelda(t.id, year, mes, q, "USD");
                                    }}
                                    title={`Restaurar valor automático (${baseAuto > 0 ? formatMoney(baseAuto) : "$0"})`}
                                    style={{
                                      position: "absolute",
                                      top: 1,
                                      left: 2,
                                      zIndex: 2,
                                      width: 11,
                                      height: 11,
                                      padding: 0,
                                      border: "none",
                                      borderRadius: 3,
                                      background: "rgba(217, 119, 6, 0.22)",
                                      color: "var(--amber)",
                                      fontSize: 8.5,
                                      fontWeight: 800,
                                      lineHeight: 1,
                                      cursor: "pointer",
                                      display: "flex",
                                      alignItems: "center",
                                      justifyContent: "center",
                                    }}
                                  >
                                    ↺
                                  </button>
                                )}
                              </td>
                            );
                          });
                        })}
                        <td
                          style={{
                            borderLeft: "1px solid var(--line)",
                            borderBottom: "1px solid var(--line-soft)",
                            padding: "7px 10px",
                            textAlign: "right",
                            fontWeight: 600,
                            background: "var(--stamp-bg)",
                            color: "var(--stamp)",
                            opacity: desactivadaUSD ? 0.45 : 1,
                            textDecoration: desactivadaUSD ? "line-through" : "none",
                          }}
                          title={`≈ US$ ${(totalPorTarjetaMinimo(t, "USD") / factorUSD).toFixed(2)} / año${desactivadaUSD ? " (excluido en simulación)" : ""}`}
                        >
                          {formatMoney(totalPorTarjetaMinimo(t, "USD")) || "0"}
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            {metasActivas.map((meta, idx) => {
              const rowIdx = categorias.length + prestamosActivos.length + idx;
              const desactivada = desactivadasEmulacion.has(`meta:${meta.id}`);
              return (
                <tr
                  key={`meta-${meta.id}`}
                  style={{
                    background: rowIdx % 2 === 0 ? "transparent" : "var(--paper)",
                    opacity: desactivada ? 0.45 : 1,
                    transition: "opacity 0.2s ease",
                  }}
                >
                  <td
                    className="presupuesto-col-sticky"
                    style={{
                      position: "sticky",
                      left: 0,
                      background: rowIdx % 2 === 0 ? "var(--card)" : "var(--paper)",
                      padding: "6px 8px",
                      borderRight: "1px solid var(--line)",
                      borderBottom: "1px solid var(--line-soft)",
                      fontFamily: "Inter, sans-serif",
                      fontSize: 12.5,
                      color: "var(--sage)",
                      minWidth: COL_CATEGORIA_WIDTH,
                      width: COL_CATEGORIA_WIDTH,
                      maxWidth: COL_CATEGORIA_WIDTH,
                      boxSizing: "border-box",
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                    title={`Calculado automáticamente desde Ahorro${desactivada ? " — Desactivada en la simulación" : ""}`}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 5, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      <MiniSwitch
                        checked={!desactivada}
                        onChange={() => toggleEmulacion(`meta:${meta.id}`)}
                        title={desactivada ? `Activar Meta ${meta.nombre} en el presupuesto` : `Desactivar Meta ${meta.nombre} de la simulación`}
                      />
                      <PiggyBank size={11} style={{ flexShrink: 0 }} />
                      <span
                        style={{
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                          textDecoration: desactivada ? "line-through" : "none",
                        }}
                        title={`Meta: ${meta.nombre}`}
                      >
                        Meta: {abreviarNombreCategoria(meta.nombre)}
                      </span>
                      {desactivada && (
                        <span style={{ fontSize: 9, opacity: 0.75, marginLeft: 3, fontStyle: "italic", flexShrink: 0, color: "var(--ink-soft)" }}>
                          (Off)
                        </span>
                      )}
                    </div>
                  </td>
                  {MESES.map((_, i) => {
                    const mes = i + 1;
                    const trimestre = obtenerTrimestreMes(i);
                    return QUINCENAS.map((q) => {
                      const val = getCeldaMeta(meta, mes, q);
                      const esInicioTrimestre = i % 3 === 0 && q === "Q1";
                      return (
                        <td
                          key={`${meta.id}-${mes}-${q}`}
                          style={{
                            borderBottom: "1px solid var(--line-soft)",
                            borderLeft: esInicioTrimestre
                              ? `2.5px solid ${trimestre.bordeColor}55`
                              : q === "Q1"
                              ? "1px solid var(--line-soft)"
                              : "none",
                            padding: "6px 4px",
                            textAlign: "right",
                            color: "var(--sage)",
                            opacity: desactivada ? 0.25 : (val ? 1 : 0.35),
                            textDecoration: desactivada ? "line-through" : "none",
                          }}
                        >
                          {formatMoney(val) || "—"}
                        </td>
                      );
                    });
                  })}
                  <td
                    style={{
                      borderLeft: "1px solid var(--line)",
                      borderBottom: "1px solid var(--line-soft)",
                      padding: "7px 10px",
                      textAlign: "right",
                      fontWeight: 600,
                      background: "var(--sage-bg)",
                      color: "var(--sage)",
                      opacity: desactivada ? 0.45 : 1,
                      textDecoration: desactivada ? "line-through" : "none",
                    }}
                    title={desactivada ? "Excluido del presupuesto (simulación en $0)" : undefined}
                  >
                    {formatMoney(totalPorMeta(meta)) || "0"}
                  </td>
                </tr>
              );
            })}
            {categoriasEventosUnicas.map((catNombre, idx) => {
              const rowIdx = categorias.length + prestamosActivos.length + metasActivas.length + idx;
              const desactivada = desactivadasEmulacion.has(`evento:${catNombre}`);
              return (
                <tr
                  key={`evento-cat-${catNombre}`}
                  style={{
                    background: rowIdx % 2 === 0 ? "transparent" : "var(--paper)",
                    opacity: desactivada ? 0.45 : 1,
                    transition: "opacity 0.2s ease",
                  }}
                >
                  <td
                    className="presupuesto-col-sticky"
                    style={{
                      position: "sticky",
                      left: 0,
                      background: rowIdx % 2 === 0 ? "var(--card)" : "var(--paper)",
                      padding: "6px 8px",
                      borderRight: "1px solid var(--line)",
                      borderBottom: "1px solid var(--line-soft)",
                      fontFamily: "Inter, sans-serif",
                      fontSize: 12.5,
                      color: "var(--amber)",
                      minWidth: COL_CATEGORIA_WIDTH,
                      width: COL_CATEGORIA_WIDTH,
                      maxWidth: COL_CATEGORIA_WIDTH,
                      boxSizing: "border-box",
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                    title={`Evento: ${catNombre}${desactivada ? " — Desactivado en la simulación" : ""}`}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 5, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      <MiniSwitch
                        checked={!desactivada}
                        onChange={() => toggleEmulacion(`evento:${catNombre}`)}
                        title={desactivada ? `Activar Evento ${catNombre} en el presupuesto` : `Desactivar Evento ${catNombre} de la simulación`}
                      />
                      <CalendarIcon size={11} style={{ flexShrink: 0 }} />
                      <span
                        style={{
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                          textDecoration: desactivada ? "line-through" : "none",
                        }}
                        title={catNombre}
                      >
                        {abreviarNombreCategoria(catNombre)}
                      </span>
                      {desactivada && (
                        <span style={{ fontSize: 9, opacity: 0.75, marginLeft: 3, fontStyle: "italic", flexShrink: 0, color: "var(--ink-soft)" }}>
                          (Off)
                        </span>
                      )}
                    </div>
                  </td>
                  {MESES.map((_, i) => {
                    const mes = i + 1;
                    const trimestre = obtenerTrimestreMes(i);
                    return QUINCENAS.map((q) => {
                      const val = getCeldaEventoCategoria(catNombre, mes, q);
                      const esInicioTrimestre = i % 3 === 0 && q === "Q1";
                      return (
                        <td
                          key={`${catNombre}-${mes}-${q}`}
                          style={{
                            borderBottom: "1px solid var(--line-soft)",
                            borderLeft: esInicioTrimestre
                              ? `2.5px solid ${trimestre.bordeColor}55`
                              : q === "Q1"
                              ? "1px solid var(--line-soft)"
                              : "none",
                            padding: "6px 4px",
                            textAlign: "right",
                            color: "var(--amber)",
                            opacity: desactivada ? 0.25 : (val ? 1 : 0.35),
                            textDecoration: desactivada ? "line-through" : "none",
                          }}
                        >
                          {formatMoney(val) || "—"}
                        </td>
                      );
                    });
                  })}
                  <td
                    style={{
                      borderLeft: "1px solid var(--line)",
                      borderBottom: "1px solid var(--line-soft)",
                      padding: "7px 10px",
                      textAlign: "right",
                      fontWeight: 600,
                      background: "var(--amber-bg)",
                      color: "var(--amber)",
                      opacity: desactivada ? 0.45 : 1,
                      textDecoration: desactivada ? "line-through" : "none",
                    }}
                    title={desactivada ? "Excluido del presupuesto (simulación en $0)" : undefined}
                  >
                    {formatMoney(totalPorEventoCategoria(catNombre)) || "0"}
                  </td>
                </tr>
              );
            })}
            {ordenesConGasto.map((orden, idx) => {
              const rowIdx = categorias.length + prestamosActivos.length + metasActivas.length + categoriasEventosUnicas.length + idx;
              const emuKey = `orden:${orden.id}`;
              const desactivada = desactivadasEmulacion.has(emuKey);
              const tienda = resolverTiendaOrdenCompra(orden, entidades, products);
              const cantProd = Array.isArray(orden.items) ? orden.items.length : 0;
              const etiquetaOrden =
                tienda.entidadName && tienda.entidadName !== "Supermercado"
                  ? `${CATEGORIA_ORDEN_SUPERMERCADO} · ${tienda.entidadName}`
                  : `${CATEGORIA_ORDEN_SUPERMERCADO} (${orden.folio})`;
              return (
                <tr
                  key={`orden-${orden.id}`}
                  style={{
                    background: rowIdx % 2 === 0 ? "transparent" : "var(--paper)",
                    opacity: desactivada ? 0.45 : 1,
                  }}
                >
                  <td
                    className="presupuesto-col-sticky"
                    style={{
                      position: "sticky",
                      left: 0,
                      background: rowIdx % 2 === 0 ? "var(--card)" : "var(--paper)",
                      padding: "6px 8px",
                      borderRight: "1px solid var(--line)",
                      borderBottom: "1px solid var(--line-soft)",
                      fontFamily: "Inter, sans-serif",
                      fontSize: 12.5,
                      color: "#0f9d94",
                      minWidth: COL_CATEGORIA_WIDTH,
                      width: COL_CATEGORIA_WIDTH,
                      maxWidth: COL_CATEGORIA_WIDTH,
                      boxSizing: "border-box",
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                    title={`${etiquetaOrden} · ${orden.folio} (${cantProd} productos)`}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      <MiniSwitch
                        checked={!desactivada}
                        onChange={() => toggleEmulacion(emuKey)}
                        title={desactivada ? "Activar en presupuesto" : "Desactivar de presupuesto (simulación)"}
                      />
                      <EntidadLogoBadge entidad={tienda.entidad} size={18} borderColor="var(--line)" />
                      <span
                        onClick={() => onOpenOrden && onOpenOrden(orden.id)}
                        style={{
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                          textDecoration: desactivada ? "line-through" : "none",
                          cursor: onOpenOrden ? "pointer" : "default",
                          fontWeight: 600,
                        }}
                        title={`${etiquetaOrden} · ${orden.folio} (${cantProd} productos)${onOpenOrden ? " — clic para abrir orden" : ""}`}
                      >
                        {etiquetaOrden}
                      </span>
                      {desactivada && (
                        <span style={{ fontSize: 9.5, opacity: 0.65, fontWeight: 700, color: "var(--stamp)", flexShrink: 0 }}>
                          (Off)
                        </span>
                      )}
                    </div>
                  </td>
                  {MESES.map((_, i) => {
                    const mes = i + 1;
                    const trimestre = obtenerTrimestreMes(i);
                    return QUINCENAS.map((q) => {
                      const val = getCeldaOrden(orden, mes, q);
                      const esInicioTrimestre = i % 3 === 0 && q === "Q1";
                      return (
                        <td
                          key={`${orden.id}-${mes}-${q}`}
                          style={{
                            borderBottom: "1px solid var(--line-soft)",
                            borderLeft: esInicioTrimestre
                              ? `2.5px solid ${trimestre.bordeColor}55`
                              : q === "Q1"
                              ? "1px solid var(--line-soft)"
                              : "none",
                            padding: "6px 4px",
                            textAlign: "right",
                            color: "var(--amber)",
                            opacity: desactivada ? 0.3 : val ? 1 : 0.35,
                            textDecoration: desactivada ? "line-through" : "none",
                          }}
                        >
                          {formatMoney(val) || "—"}
                        </td>
                      );
                    });
                  })}
                  <td
                    style={{
                      borderLeft: "1px solid var(--line)",
                      borderBottom: "1px solid var(--line-soft)",
                      padding: "7px 10px",
                      textAlign: "right",
                      fontWeight: 600,
                      background: "var(--amber-bg)",
                      color: "var(--amber)",
                      opacity: desactivada ? 0.45 : 1,
                      textDecoration: desactivada ? "line-through" : "none",
                    }}
                    title={desactivada ? "Excluido del presupuesto (simulación en $0)" : undefined}
                  >
                    {formatMoney(totalPorOrden(orden)) || "0"}
                  </td>
                </tr>
              );
            })}
            {categoriasVacacionesUnicas.map((catNombre, idx) => {
              const rowIdx = categorias.length + prestamosActivos.length + metasActivas.length + categoriasEventosUnicas.length + ordenesConGasto.length + idx;
              const emuKey = `vacacion:${catNombre}`;
              const desactivada = !!desactivadasEmulacion[emuKey];
              return (
                <tr
                  key={`vacacion-${catNombre}`}
                  style={{
                    background: rowIdx % 2 === 0 ? "transparent" : "var(--paper)",
                    opacity: desactivada ? 0.45 : 1,
                  }}
                >
                  <td
                    className="presupuesto-col-sticky"
                    style={{
                      position: "sticky",
                      left: 0,
                      background: rowIdx % 2 === 0 ? "var(--card)" : "var(--paper)",
                      padding: "6px 8px",
                      borderRight: "1px solid var(--line)",
                      borderBottom: "1px solid var(--line-soft)",
                      fontFamily: "Inter, sans-serif",
                      fontSize: 12.5,
                      color: "var(--amber)",
                      minWidth: COL_CATEGORIA_WIDTH,
                      width: COL_CATEGORIA_WIDTH,
                      maxWidth: COL_CATEGORIA_WIDTH,
                      boxSizing: "border-box",
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                    title={`Vacaciones: ${catNombre}`}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      <MiniSwitch
                        checked={!desactivada}
                        onChange={() => toggleEmulacion(emuKey)}
                        title={desactivada ? "Activar en presupuesto" : "Desactivar de presupuesto (simulación)"}
                      />
                      <PalmtreeIcon size={11} style={{ flexShrink: 0 }} />
                      <span
                        style={{
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                          textDecoration: desactivada ? "line-through" : "none",
                        }}
                        title={catNombre}
                      >
                        {abreviarNombreCategoria(catNombre)}
                      </span>
                      {desactivada && (
                        <span style={{ fontSize: 9.5, opacity: 0.65, fontWeight: 700, color: "var(--stamp)", flexShrink: 0 }}>
                          (Off)
                        </span>
                      )}
                    </div>
                  </td>
                  {MESES.map((_, i) => {
                    const mes = i + 1;
                    const trimestre = obtenerTrimestreMes(i);
                    return QUINCENAS.map((q) => {
                      const val = getCeldaVacacionCategoria(catNombre, mes, q);
                      const esInicioTrimestre = i % 3 === 0 && q === "Q1";
                      return (
                        <td
                          key={`${catNombre}-${mes}-${q}`}
                          style={{
                            borderBottom: "1px solid var(--line-soft)",
                            borderLeft: esInicioTrimestre
                              ? `2.5px solid ${trimestre.bordeColor}55`
                              : q === "Q1"
                              ? "1px solid var(--line-soft)"
                              : "none",
                            padding: "6px 4px",
                            textAlign: "right",
                            color: "var(--amber)",
                            opacity: desactivada ? 0.3 : val ? 1 : 0.35,
                            textDecoration: desactivada ? "line-through" : "none",
                          }}
                        >
                          {formatMoney(val) || "—"}
                        </td>
                      );
                    });
                  })}
                  <td
                    style={{
                      borderLeft: "1px solid var(--line)",
                      borderBottom: "1px solid var(--line-soft)",
                      padding: "7px 10px",
                      textAlign: "right",
                      fontWeight: 600,
                      background: "var(--amber-bg)",
                      color: "var(--amber)",
                      opacity: desactivada ? 0.45 : 1,
                      textDecoration: desactivada ? "line-through" : "none",
                    }}
                    title={desactivada ? "Excluido del presupuesto (simulación en $0)" : undefined}
                  >
                    {formatMoney(totalPorVacacionCategoria(catNombre)) || "0"}
                  </td>
                </tr>
              );
            })}
            {categoriasRenovacionesUnicas.map((catNombre, idx) => {
              const rowIdx =
                categorias.length + prestamosActivos.length + metasActivas.length + categoriasEventosUnicas.length + ordenesConGasto.length + categoriasVacacionesUnicas.length + idx;
              const emuKey = `renovacion:${catNombre}`;
              const desactivada = !!desactivadasEmulacion[emuKey];
              return (
                <tr
                  key={`renovacion-${catNombre}`}
                  style={{
                    background: rowIdx % 2 === 0 ? "transparent" : "var(--paper)",
                    opacity: desactivada ? 0.45 : 1,
                  }}
                >
                  <td
                    className="presupuesto-col-sticky"
                    style={{
                      position: "sticky",
                      left: 0,
                      background: rowIdx % 2 === 0 ? "var(--card)" : "var(--paper)",
                      padding: "6px 8px",
                      borderRight: "1px solid var(--line)",
                      borderBottom: "1px solid var(--line-soft)",
                      fontFamily: "Inter, sans-serif",
                      fontSize: 12.5,
                      color: "var(--amber)",
                      minWidth: COL_CATEGORIA_WIDTH,
                      width: COL_CATEGORIA_WIDTH,
                      maxWidth: COL_CATEGORIA_WIDTH,
                      boxSizing: "border-box",
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                    title={`Trámite: ${catNombre}`}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      <MiniSwitch
                        checked={!desactivada}
                        onChange={() => toggleEmulacion(emuKey)}
                        title={desactivada ? "Activar en presupuesto" : "Desactivar de presupuesto (simulación)"}
                      />
                      <ScrollTextIcon size={11} style={{ flexShrink: 0 }} />
                      <span
                        style={{
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                          textDecoration: desactivada ? "line-through" : "none",
                        }}
                        title={catNombre}
                      >
                        {abreviarNombreCategoria(catNombre)}
                      </span>
                      {desactivada && (
                        <span style={{ fontSize: 9.5, opacity: 0.65, fontWeight: 700, color: "var(--stamp)", flexShrink: 0 }}>
                          (Off)
                        </span>
                      )}
                    </div>
                  </td>
                  {MESES.map((_, i) => {
                    const mes = i + 1;
                    const trimestre = obtenerTrimestreMes(i);
                    return QUINCENAS.map((q) => {
                      const val = getCeldaRenovacionCategoria(catNombre, mes, q);
                      const esInicioTrimestre = i % 3 === 0 && q === "Q1";
                      return (
                        <td
                          key={`${catNombre}-${mes}-${q}`}
                          style={{
                            borderBottom: "1px solid var(--line-soft)",
                            borderLeft: esInicioTrimestre
                              ? `2.5px solid ${trimestre.bordeColor}55`
                              : q === "Q1"
                              ? "1px solid var(--line-soft)"
                              : "none",
                            padding: "6px 4px",
                            textAlign: "right",
                            color: "var(--amber)",
                            opacity: desactivada ? 0.3 : val ? 1 : 0.35,
                            textDecoration: desactivada ? "line-through" : "none",
                          }}
                        >
                          {formatMoney(val) || "—"}
                        </td>
                      );
                    });
                  })}
                  <td
                    style={{
                      borderLeft: "1px solid var(--line)",
                      borderBottom: "1px solid var(--line-soft)",
                      padding: "7px 10px",
                      textAlign: "right",
                      fontWeight: 600,
                      background: "var(--amber-bg)",
                      color: "var(--amber)",
                      opacity: desactivada ? 0.45 : 1,
                      textDecoration: desactivada ? "line-through" : "none",
                    }}
                    title={desactivada ? "Excluido del presupuesto (simulación en $0)" : undefined}
                  >
                    {formatMoney(totalPorRenovacionCategoria(catNombre)) || "0"}
                  </td>
                </tr>
              );
            })}
            {segurosConCuotas.map((seg, idx) => {
              const rowIdx =
                categorias.length + prestamosActivos.length + metasActivas.length + categoriasEventosUnicas.length + ordenesConGasto.length + categoriasVacacionesUnicas.length + categoriasRenovacionesUnicas.length + idx;
              const emuKey = `seguro:${seg.id}`;
              const desactivada = desactivadasEmulacion.has(emuKey);
              const totalSeg = totalPorSeguroCuota(seg);
              const etiquetaSeg = seg.nombre || seg.entidadName || "Seguro";
              const tarjetaNota = seg.planCuotas?.tarjetaNombre
                ? ` · Tarjeta ${seg.planCuotas.tarjetaNombre}`
                : "";
              return (
                <tr
                  key={`seguro-${seg.id}`}
                  style={{
                    background: rowIdx % 2 === 0 ? "transparent" : "var(--paper)",
                    opacity: desactivada ? 0.45 : 1,
                  }}
                >
                  <td
                    className="presupuesto-col-sticky"
                    style={{
                      position: "sticky",
                      left: 0,
                      background: rowIdx % 2 === 0 ? "var(--card)" : "var(--paper)",
                      padding: "6px 8px",
                      borderRight: "1px solid var(--line)",
                      borderBottom: "1px solid var(--line-soft)",
                      fontFamily: "Inter, sans-serif",
                      fontSize: 12.5,
                      color: "var(--sage)",
                      minWidth: COL_CATEGORIA_WIDTH,
                      width: COL_CATEGORIA_WIDTH,
                      maxWidth: COL_CATEGORIA_WIDTH,
                      boxSizing: "border-box",
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                    title={`Seguro en cuotas: ${etiquetaSeg}${tarjetaNota}`}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      <MiniSwitch
                        checked={!desactivada}
                        onChange={() => toggleEmulacion(emuKey)}
                        title={desactivada ? "Activar en presupuesto" : "Desactivar de presupuesto (simulación)"}
                      />
                      <Shield size={11} style={{ flexShrink: 0 }} />
                      <span
                        style={{
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                          textDecoration: desactivada ? "line-through" : "none",
                        }}
                        title={`${etiquetaSeg}${tarjetaNota}`}
                      >
                        {abreviarNombreCategoria(etiquetaSeg)}
                      </span>
                      {desactivada && (
                        <span style={{ fontSize: 9.5, opacity: 0.65, fontWeight: 700, color: "var(--stamp)", flexShrink: 0 }}>
                          (Off)
                        </span>
                      )}
                    </div>
                  </td>
                  {MESES.map((_, i) => {
                    const mes = i + 1;
                    const trimestre = obtenerTrimestreMes(i);
                    return QUINCENAS.map((q) => {
                      const val = getCeldaSeguroCuota(seg, mes, q);
                      const esInicioTrimestre = i % 3 === 0 && q === "Q1";
                      return (
                        <td
                          key={`seguro-${seg.id}-${mes}-${q}`}
                          style={{
                            borderBottom: "1px solid var(--line-soft)",
                            borderLeft: esInicioTrimestre
                              ? `2.5px solid ${trimestre.bordeColor}55`
                              : q === "Q1"
                              ? "1px solid var(--line-soft)"
                              : "none",
                            padding: "6px 4px",
                            textAlign: "right",
                            color: "var(--sage)",
                            opacity: desactivada ? 0.3 : val ? 1 : 0.35,
                            textDecoration: desactivada ? "line-through" : "none",
                          }}
                        >
                          {formatMoney(val) || "—"}
                        </td>
                      );
                    });
                  })}
                  <td
                    style={{
                      borderLeft: "1px solid var(--line)",
                      borderBottom: "1px solid var(--line-soft)",
                      padding: "7px 10px",
                      textAlign: "right",
                      fontWeight: 600,
                      background: "var(--sage-bg)",
                      color: "var(--sage)",
                      opacity: desactivada ? 0.45 : 1,
                      textDecoration: desactivada ? "line-through" : "none",
                    }}
                    title={desactivada ? "Excluido del presupuesto (simulación en $0)" : undefined}
                  >
                    {formatMoney(totalSeg) || "0"}
                  </td>
                </tr>
              );
            })}
            {diezmoMensual > 0 && (
              <tr
                style={{
                  background: "var(--paper)",
                  opacity: desactivadasEmulacion["diezmo"] ? 0.45 : 1,
                }}
              >
                <td
                  className="presupuesto-col-sticky"
                  style={{
                    position: "sticky",
                    left: 0,
                    background: "var(--paper)",
                    padding: "6px 8px",
                    borderRight: "1px solid var(--line)",
                    borderBottom: "1px solid var(--line-soft)",
                    fontFamily: "Inter, sans-serif",
                    fontSize: 12.5,
                    color: "var(--sage)",
                    minWidth: COL_CATEGORIA_WIDTH,
                    width: COL_CATEGORIA_WIDTH,
                    maxWidth: COL_CATEGORIA_WIDTH,
                    boxSizing: "border-box",
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                  title="Calculado automáticamente desde Configuración → Diezmo automático"
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    <MiniSwitch
                      checked={!desactivadasEmulacion["diezmo"]}
                      onChange={() => toggleEmulacion("diezmo")}
                      title={desactivadasEmulacion["diezmo"] ? "Activar en presupuesto" : "Desactivar de presupuesto (simulación)"}
                    />
                    <HandCoinsIcon size={11} style={{ flexShrink: 0 }} />
                    <span
                      style={{
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                        textDecoration: desactivadasEmulacion["diezmo"] ? "line-through" : "none",
                      }}
                    >
                      Diezmo ({diezmoConfig.porcentaje}%)
                    </span>
                    {desactivadasEmulacion["diezmo"] && (
                      <span style={{ fontSize: 9.5, opacity: 0.65, fontWeight: 700, color: "var(--stamp)", flexShrink: 0 }}>
                        (Off)
                      </span>
                    )}
                  </div>
                </td>
                {MESES.map((_, i) => {
                  const mes = i + 1;
                  const trimestre = obtenerTrimestreMes(i);
                  return QUINCENAS.map((q) => {
                    const esInicioTrimestre = i % 3 === 0 && q === "Q1";
                    return (
                      <td
                        key={`diezmo-${mes}-${q}`}
                        style={{
                          borderBottom: "1px solid var(--line-soft)",
                          borderLeft: esInicioTrimestre
                            ? `2.5px solid ${trimestre.bordeColor}55`
                            : q === "Q1"
                            ? "1px solid var(--line-soft)"
                            : "none",
                          padding: "6px 4px",
                          textAlign: "right",
                          color: "var(--sage)",
                          opacity: desactivadasEmulacion["diezmo"] ? 0.3 : 1,
                          textDecoration: desactivadasEmulacion["diezmo"] ? "line-through" : "none",
                        }}
                      >
                        {formatMoney(getCeldaDiezmo())}
                      </td>
                    );
                  });
                })}
                <td
                  style={{
                    borderLeft: "1px solid var(--line)",
                    borderBottom: "1px solid var(--line-soft)",
                    padding: "7px 10px",
                    textAlign: "right",
                    fontWeight: 600,
                    background: "var(--sage-bg)",
                    color: "var(--sage)",
                    opacity: desactivadasEmulacion["diezmo"] ? 0.45 : 1,
                    textDecoration: desactivadasEmulacion["diezmo"] ? "line-through" : "none",
                  }}
                  title={desactivadasEmulacion["diezmo"] ? "Excluido del presupuesto (simulación en $0)" : undefined}
                >
                  {formatMoney(diezmoMensual * 12)}
                </td>
              </tr>
            )}
            {ahorroMensual > 0 && (
              <tr
                style={{
                  background: "transparent",
                  opacity: desactivadasEmulacion["ahorro"] ? 0.45 : 1,
                }}
              >
                <td
                  className="presupuesto-col-sticky"
                  style={{
                    position: "sticky",
                    left: 0,
                    background: "var(--card)",
                    padding: "6px 8px",
                    borderRight: "1px solid var(--line)",
                    borderBottom: "1px solid var(--line-soft)",
                    fontFamily: "Inter, sans-serif",
                    fontSize: 12.5,
                    color: "var(--blue)",
                    minWidth: COL_CATEGORIA_WIDTH,
                    width: COL_CATEGORIA_WIDTH,
                    maxWidth: COL_CATEGORIA_WIDTH,
                    boxSizing: "border-box",
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                  title="Calculado automáticamente desde Configuración → Modo Ahorro"
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    <MiniSwitch
                      checked={!desactivadasEmulacion["ahorro"]}
                      onChange={() => toggleEmulacion("ahorro")}
                      title={desactivadasEmulacion["ahorro"] ? "Activar en presupuesto" : "Desactivar de presupuesto (simulación)"}
                    />
                    <PiggyBank size={11} style={{ flexShrink: 0 }} />
                    <span
                      style={{
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                        textDecoration: desactivadasEmulacion["ahorro"] ? "line-through" : "none",
                      }}
                    >
                      Modo Ahorro ({ahorroConfig.porcentaje}%)
                    </span>
                    {desactivadasEmulacion["ahorro"] && (
                      <span style={{ fontSize: 9.5, opacity: 0.65, fontWeight: 700, color: "var(--stamp)", flexShrink: 0 }}>
                        (Off)
                      </span>
                    )}
                  </div>
                </td>
                {MESES.map((_, i) => {
                  const mes = i + 1;
                  const trimestre = obtenerTrimestreMes(i);
                  return QUINCENAS.map((q) => {
                    const esInicioTrimestre = i % 3 === 0 && q === "Q1";
                    return (
                      <td
                        key={`ahorro-auto-${mes}-${q}`}
                        style={{
                          borderBottom: "1px solid var(--line-soft)",
                          borderLeft: esInicioTrimestre
                            ? `2.5px solid ${trimestre.bordeColor}55`
                            : q === "Q1"
                            ? "1px solid var(--line-soft)"
                            : "none",
                          padding: "6px 4px",
                          textAlign: "right",
                          color: "var(--blue)",
                          opacity: desactivadasEmulacion["ahorro"] ? 0.3 : 1,
                          textDecoration: desactivadasEmulacion["ahorro"] ? "line-through" : "none",
                        }}
                      >
                        {formatMoney(getCeldaAhorroAuto())}
                      </td>
                    );
                  });
                })}
                <td
                  style={{
                    borderLeft: "1px solid var(--line)",
                    borderBottom: "1px solid var(--line-soft)",
                    padding: "7px 10px",
                    textAlign: "right",
                    fontWeight: 600,
                    background: "var(--blue-bg)",
                    color: "var(--blue)",
                    opacity: desactivadasEmulacion["ahorro"] ? 0.45 : 1,
                    textDecoration: desactivadasEmulacion["ahorro"] ? "line-through" : "none",
                  }}
                  title={desactivadasEmulacion["ahorro"] ? "Excluido del presupuesto (simulación en $0)" : undefined}
                >
                  {formatMoney(ahorroMensual * 12)}
                </td>
              </tr>
            )}
          </tbody>
          <tfoot>
            {/* Fila 1: Total Gastos y Compromisos */}
            <tr>
              <td
                className="presupuesto-col-sticky"
                style={{
                  position: "sticky",
                  left: 0,
                  background: "var(--card)",
                  padding: "8px 10px",
                  borderRight: "1px solid var(--line)",
                  borderTop: "2px solid var(--line)",
                  fontFamily: "Inter, sans-serif",
                  fontWeight: 600,
                  fontSize: 12,
                  minWidth: COL_CATEGORIA_WIDTH,
                  width: COL_CATEGORIA_WIDTH,
                  maxWidth: COL_CATEGORIA_WIDTH,
                  boxSizing: "border-box",
                  whiteSpace: "nowrap",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                  <span>Total Gastos</span>
                  <InfoTooltip
                    variant="inline"
                    size={15}
                    title="Total de gastos y compromisos"
                    content="Suma de categorías de gasto, préstamos, contratos, tarjetas, metas y eventos programados en cada quincena. Si supera tu ingreso de la quincena se resalta en rojo."
                    placement="right"
                  />
                </div>
              </td>
              {MESES.map((_, i) => {
                const mes = i + 1;
                const trimestre = obtenerTrimestreMes(i);
                return QUINCENAS.map((q) => {
                  const excedido = excedeQuincena(mes, q);
                  const ingEsperadoQ = getIngresoEsperadoQuincena(mes, q);
                  const esInicioTrimestre = i % 3 === 0 && q === "Q1";
                  return (
                    <td
                      key={`gasto-${mes}-${q}`}
                      title={excedido ? `Supera tu ingreso esperado de esta quincena (${formatMoney(ingEsperadoQ)})` : undefined}
                      style={{
                        padding: "7px 4px",
                        borderTop: "2px solid var(--line)",
                        borderLeft: esInicioTrimestre
                          ? `2.5px solid ${trimestre.bordeColor}55`
                          : q === "Q1"
                          ? "1px solid var(--line-soft)"
                          : "none",
                        textAlign: "right",
                        fontWeight: 600,
                        fontSize: 10.5,
                        background: excedido ? "var(--stamp-bg)" : "transparent",
                        color: excedido ? "var(--stamp)" : "var(--ink)",
                      }}
                    >
                      {formatMoney(totalPorQuincenaGlobal[`${mes}-${q}`]) || "0"}
                    </td>
                  );
                });
              })}
              <td style={{ padding: "7px 10px", borderTop: "2px solid var(--line)", borderLeft: "1px solid var(--line)", textAlign: "right", fontWeight: 700, background: "var(--paper)", color: "var(--ink)" }}>
                {totalAnual.toLocaleString("es")}
              </td>
            </tr>

            {/* Fila 2: Total Ingresos Presupuestados */}
            <tr style={{ background: "rgba(16, 185, 129, 0.04)" }}>
              <td
                className="presupuesto-col-sticky"
                style={{
                  position: "sticky",
                  left: 0,
                  background: "var(--card)",
                  padding: "7px 10px",
                  borderRight: "1px solid var(--line)",
                  borderTop: "1px solid var(--line-soft)",
                  fontFamily: "Inter, sans-serif",
                  fontWeight: 600,
                  fontSize: 12,
                  minWidth: COL_CATEGORIA_WIDTH,
                  width: COL_CATEGORIA_WIDTH,
                  maxWidth: COL_CATEGORIA_WIDTH,
                  boxSizing: "border-box",
                  whiteSpace: "nowrap",
                  color: "var(--sage)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                  <span>Ingresos Presupuestados</span>
                  <InfoTooltip
                    variant="inline"
                    size={15}
                    title="Ingresos presupuestados por quincena"
                    content="Combina tu sueldo neto regular con ingresos extraordinarios (regalía, bonificación o vacaciones) del mes. Haz clic en cualquier celda de ingreso para reforzar categorías."
                    placement="right"
                  />
                </div>
              </td>
              {MESES.map((_, i) => {
                const mes = i + 1;
                const trimestre = obtenerTrimestreMes(i);
                return QUINCENAS.map((q) => {
                  const key = `${mes}-${q}`;
                  const infoQ = presupuestoIngresosAnual.ingresosPorQuincena[key] || { total: 0 };
                  const esInicioTrimestre = i % 3 === 0 && q === "Q1";
                  const tieneExtra = (infoQ.detallesPuntuales && infoQ.detallesPuntuales.length > 0);
                  const esReportado = Boolean(infoQ.reportado);
                  const tooltipText = esReportado
                    ? `Ingreso neto reportado y bloqueado (definitivo · no editable): ${formatMoney(infoQ.total)}${
                        tieneExtra ? ` (incluye extraordinarios)` : ""
                      } — Clic para distribuir recursos de esta quincena`
                    : tieneExtra
                    ? `Ingreso quincenal: ${formatMoney(infoQ.total)} (incluye: ${infoQ.detallesPuntuales.map((d) => `${d.tipo} ${formatMoney(d.monto)}`).join(", ")}) — Clic para distribuir recursos de esta quincena`
                    : `Sueldo neto regular: ${formatMoney(infoQ.total)} — Clic para distribuir recursos de esta quincena`;

                  return (
                    <td
                      key={`ingreso-${mes}-${q}`}
                      onClick={() => abrirDistribucionQuincena(mes, q)}
                      title={tooltipText}
                      style={{
                        padding: "7px 4px",
                        borderTop: "1px solid var(--line-soft)",
                        borderLeft: esInicioTrimestre
                          ? `2.5px solid ${trimestre.bordeColor}55`
                          : q === "Q1"
                          ? "1px solid var(--line-soft)"
                          : "none",
                        textAlign: "right",
                        fontWeight: esReportado || tieneExtra ? 700 : 500,
                        fontSize: 10.5,
                        background: esReportado
                          ? "rgba(5, 150, 105, 0.14)"
                          : tieneExtra
                          ? "rgba(16, 185, 129, 0.16)"
                          : "transparent",
                        color: "var(--sage)",
                        cursor: "pointer",
                        textDecoration: tieneExtra ? "underline" : "none",
                        textDecorationStyle: tieneExtra ? "dotted" : undefined,
                      }}
                    >
                      <span style={{ display: "inline-flex", alignItems: "center", justifyContent: "flex-end", gap: 3 }}>
                        {esReportado && <Lock size={9.5} style={{ flexShrink: 0, opacity: 0.9 }} />}
                        <span>{formatMoney(infoQ.total) || "0"}</span>
                      </span>
                    </td>
                  );
                });
              })}
              <td style={{ padding: "7px 10px", borderTop: "1px solid var(--line-soft)", borderLeft: "1px solid var(--line)", textAlign: "right", fontWeight: 700, background: "var(--sage-bg)", color: "var(--sage)" }}>
                {presupuestoIngresosAnual.totalIngresoAnual.toLocaleString("es")}
              </td>
            </tr>

            {/* Fila 3: Flujo Neto / Balance Quincenal (Ingreso - Gasto) */}
            <tr style={{ background: "var(--paper)" }}>
              <td
                className="presupuesto-col-sticky"
                style={{
                  position: "sticky",
                  left: 0,
                  background: "var(--card)",
                  padding: "7px 10px",
                  borderRight: "1px solid var(--line)",
                  borderTop: "1px solid var(--line-soft)",
                  borderBottom: "2px solid var(--line)",
                  fontFamily: "Inter, sans-serif",
                  fontWeight: 700,
                  fontSize: 11.5,
                  minWidth: COL_CATEGORIA_WIDTH,
                  width: COL_CATEGORIA_WIDTH,
                  maxWidth: COL_CATEGORIA_WIDTH,
                  boxSizing: "border-box",
                  whiteSpace: "nowrap",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                  <span>Balance Neto (Superávit)</span>
                  <InfoTooltip
                    variant="inline"
                    size={15}
                    title="Balance Neto Quincenal"
                    content="Resultado neto de cada quincena. Verde (+) indica superávit disponible para ahorro o amortización; rojo (−) indica déficit respecto al ingreso esperado."
                    formula="Balance Q = Ingreso Q − Total Gastos Q"
                    placement="right"
                  />
                </div>
              </td>
              {MESES.map((_, i) => {
                const mes = i + 1;
                const trimestre = obtenerTrimestreMes(i);
                return QUINCENAS.map((q) => {
                  const key = `${mes}-${q}`;
                  const ingresoQ = presupuestoIngresosAnual.ingresosPorQuincena[key]?.total || 0;
                  const gastoQ = totalPorQuincenaGlobal[key] || 0;
                  const balanceQ = ingresoQ - gastoQ;
                  const esInicioTrimestre = i % 3 === 0 && q === "Q1";
                  const positivo = balanceQ >= 0;

                  return (
                    <td
                      key={`balance-${mes}-${q}`}
                      title={`Ingreso ${formatMoney(ingresoQ)} - Gasto ${formatMoney(gastoQ)} = ${positivo ? "+" : ""}${formatMoney(balanceQ)}`}
                      style={{
                        padding: "7px 4px",
                        borderTop: "1px solid var(--line-soft)",
                        borderBottom: "2px solid var(--line)",
                        borderLeft: esInicioTrimestre
                          ? `2.5px solid ${trimestre.bordeColor}55`
                          : q === "Q1"
                          ? "1px solid var(--line-soft)"
                          : "none",
                        textAlign: "right",
                        fontWeight: 700,
                        fontSize: 10,
                        color: positivo ? "var(--sage)" : "var(--stamp)",
                        background: positivo ? "rgba(16, 185, 129, 0.05)" : "rgba(239, 68, 68, 0.08)",
                      }}
                    >
                      {positivo ? "+" : ""}{formatMoney(balanceQ)}
                    </td>
                  );
                });
              })}
              <td
                style={{
                  padding: "7px 10px",
                  borderTop: "1px solid var(--line-soft)",
                  borderBottom: "2px solid var(--line)",
                  borderLeft: "1px solid var(--line)",
                  textAlign: "right",
                  fontWeight: 800,
                  background: (presupuestoIngresosAnual.totalIngresoAnual - totalAnual) >= 0 ? "var(--sage-bg)" : "var(--stamp-bg)",
                  color: (presupuestoIngresosAnual.totalIngresoAnual - totalAnual) >= 0 ? "var(--sage)" : "var(--stamp)",
                }}
              >
                {(presupuestoIngresosAnual.totalIngresoAnual - totalAnual) >= 0 ? "+" : ""}{(presupuestoIngresosAnual.totalIngresoAnual - totalAnual).toLocaleString("es")}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      <PresupuestoPorMesChart
        year={year}
        onChangeYear={onChangeYear}
        months={datosGraficoAnual.months}
        series={datosGraficoAnual.series}
        simulacionActiva={desactivadasEmulacion.size > 0}
        reduccionTotalAnual={reduccionTotalAnual}
      />
        </>
      )}

      <MetodologiaPresupuestoModal
        isOpen={modalMetodologiaAbierto}
        onClose={() => {
          setModalMetodologiaAbierto(false);
          if (onCloseModalMetodologia) onCloseModalMetodologia();
        }}
        configActual={configMetodologia}
        categorias={categorias}
        presupuesto={presupuesto}
        year={year}
        ingresoMensual={ingresoMensual}
        presupuestoIngresosAnual={presupuestoIngresosAnual}
        prestamosActivos={prestamosActivos}
        contratosActivos={contratosActivos}
        tarjetasActivas={tarjetasConPagoMinimo}
        tipoCambio={tipoCambio}
        metasActivas={metasActivas}
        movimientos={movimientos}
        diezmoMensual={diezmoMensual}
        ahorroMensual={ahorroMensual}
        mesSeleccionado={mesActivo || (new Date().getMonth() + 1)}
      />

      <ModalResumenGastosNoPresupuestados
        isOpen={modalNoPresupuestadosAbierto}
        onClose={() => setModalNoPresupuestadosAbierto(false)}
        presupuesto={presupuestoEfectivo}
        movimientos={movimientos}
        categoriasGasto={categoriasPersonalizadasEfectivas}
        diasCobro={diasCobro}
        presupuestoYear={year}
        infoCompartido={infoCompartido}
      />

      <ModalDesgloseIngresosAnual
        isOpen={modalDesgloseIngresosAbierto}
        onClose={() => setModalDesgloseIngresosAbierto(false)}
        year={year}
        resumenIngresos={presupuestoIngresosAnual}
        totalGastosAnual={totalAnual}
        fuentesIngreso={fuentesIngreso}
        ingresosPuntuales={ingresosPuntuales}
        vacaciones={vacaciones}
        diasCobro={diasCobro}
        tarjetas={tarjetas}
        prestamos={prestamos}
        metasAhorro={metasAhorro}
        cuentas={cuentas}
        categoriasGasto={categoriasPersonalizadasEfectivas}
        movimientos={movimientos}
        tipoCambio={tipoCambio}
        asignacionesExtraordinarias={asignacionesExtraordinarias}
        onOpenChecklist={onOpenChecklist}
      />

      {modalEmulacionAnio && (
        <ModalConfigurarAnioEmulacion
          modalConfig={modalEmulacionAnio}
          onClose={() => setModalEmulacionAnio(null)}
          yearActual={year}
          onAplicar={aplicarEmulacionConAlcance}
        />
      )}
    </div>
  );
}
