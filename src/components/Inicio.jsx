import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { DndContext, closestCenter, PointerSensor, useSensor, useSensors } from "@dnd-kit/core";
import { SortableContext, rectSortingStrategy, useSortable, arrayMove } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Banknote, CreditCard, Briefcase, AlertTriangle, TrendingUp, TrendingDown, DollarSign, RefreshCw, LineChart, Settings, Plus, Trash2, X, PiggyBank, GripVertical, PieChart as PieChartIcon, ChevronLeft as ChevronLeftIcon, ChevronRight as ChevronRightIcon, Sun, Cloud, CloudRain, CloudLightning, CloudFog, CloudSnow, Fuel, Pencil, Receipt, SquareParking, UtensilsCrossed, Sparkles, Clock, ChefHat, CheckCircle2, Coffee, Dumbbell, Church, Wrench, Car, Scissors, HeartPulse, Stethoscope, Pill, Repeat, Wifi, Home, ShoppingBag, Shirt, GraduationCap, Baby, Dog, Gift, Plane, Bus, Music, Film, Gamepad2, BookOpen, Calendar, Target, SlidersHorizontal, Eye, EyeOff, LayoutGrid, Check, Shield, ShieldCheck, Smartphone, FileText, WashingMachine, Refrigerator, Tv, Fan, Flame, Zap, ExternalLink, Droplet, Moon, Salad, Heart, Wallet, Landmark, Vault, ArrowRight, Columns2 } from "lucide-react";
import { watchAcciones, addAccion, deleteAccion, watchAccionesConfig, saveAccionesConfig, watchAccionesPrecios, saveAccionesPrecios, watchCombustibleConfig, saveCombustibleConfig, watchInicioOrden, saveInicioOrden, watchTipoCambioCache, saveTipoCambioCache, addMovimiento, addHabito, toggleHabitoRegistro, watchPagoRapido, watchBankBalances, saveBankBalances } from "../lib/db";
import { calcularRachaHabito, periodoDeFecha } from "../lib/rachaHabito";
import { periodoActualConfigurado } from "../lib/quincenaConfig";
import { fetchInflacionRD } from "../lib/inflacionRD";
import { evaluarServicios } from "../lib/estadoServicios";
import { confirm } from "../lib/confirm";
import { ingresoMensualNeto } from "../lib/deduccionesLey";
import { iconoParaCategoria } from "../lib/categoriaIconos";
import { obtenerIconoYDetalleMeta } from "../lib/metaIconos";
import { calcularSaldosCuentas, calcularDesgloseCuenta, prestamoApuntaACuenta, obtenerTemaBanco, ordenarCuentas, calcularSaldoPendientePrestamo } from "../lib/cuentasSaldo";
import { generarItemsPeriodo } from "../lib/generadorChecklistItems";
import { evaluarEstadoIndicador } from "../lib/saludCalculos";
import { Skeleton } from "./Skeleton";
import AumentoPctInline from "./AumentoPctInline.jsx";
import { calcularCompromisoPrestamosEndeudamiento, esMicrocreditoPrestamo, tituloPrestamo } from "../lib/endeudamiento";
import {
  findMatchingTarjetaForBankItem,
  findMatchingPrestamoForBankItem,
  findMatchingCuentaForBankItem,
  getBankItemUltimo4,
  isBancoPopularEntity,
  extractLoanCodeFromText,
} from "../lib/bankBalanceLink";
import { auth } from "../firebase";

function formatDateDisplay(dateStr) {
  if (!dateStr) return "";
  const [y, m, d] = dateStr.split("-");
  return `${d}/${m}/${y}`;
}

function diasHastaFecha(fecha) {
  if (!fecha) return null;
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);
  const target = new Date(fecha + "T00:00:00");
  return Math.round((target - hoy) / 86400000);
}

function formatMoney(n) {
  const v = Number.isFinite(n) ? n : 0;
  return "$" + v.toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const FRECUENCIA_FACTOR = { Semanal: 52 / 12, Quincenal: 2, Mensual: 1, Anual: 1 / 12, Único: 0 };

function clasificarEndeudamiento(pct) {
  if (pct <= 20) return { label: "Saludable", color: "var(--sage)", bg: "var(--sage-bg)" };
  if (pct <= 35) return { label: "Moderado", color: "var(--amber)", bg: "var(--amber-bg)" };
  if (pct <= 50) return { label: "Alto", color: "var(--stamp)", bg: "var(--stamp-bg)" };
  return { label: "Crítico", color: "#8a2a1d", bg: "var(--stamp-bg)" };
}

const ZONES_FONDO = [
  { from: 0, to: 3, color: "#8a2a1d" },
  { from: 3, to: 6, color: "#c99a3f" },
  { from: 6, to: 12, color: "var(--sage)" },
];

function clasificarFondoEmergencia(meses) {
  if (meses < 3) return { label: "Bajo", color: "#8a2a1d", bg: "var(--stamp-bg)" };
  if (meses < 6) return { label: "Moderado", color: "var(--amber)", bg: "var(--amber-bg)" };
  return { label: "Saludable", color: "var(--sage)", bg: "var(--sage-bg)" };
}

const ZONES_AHORRO = [
  { from: 0, to: 10, color: "#8a2a1d" },
  { from: 10, to: 20, color: "#c99a3f" },
  { from: 20, to: 35, color: "var(--sage)" },
  { from: 35, to: 100, color: "#2e7d32" },
];

function clasificarCapacidadAhorro(pct) {
  if (pct < 0) return { label: "Déficit", color: "#8a2a1d", bg: "var(--stamp-bg)" };
  if (pct < 10) return { label: "Baja", color: "var(--stamp)", bg: "var(--stamp-bg)" };
  if (pct < 20) return { label: "Moderada", color: "var(--amber)", bg: "var(--amber-bg)" };
  if (pct < 35) return { label: "Saludable", color: "var(--sage)", bg: "var(--sage-bg)" };
  return { label: "Excelente", color: "#2e7d32", bg: "var(--sage-bg)" };
}

function polarToCartesian(cx, cy, r, angleDeg) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function arcPath(cx, cy, r, pct1, pct2) {
  const a1 = -90 + pct1 * 1.8;
  const a2 = -90 + pct2 * 1.8;
  const start = polarToCartesian(cx, cy, r, a1);
  const end = polarToCartesian(cx, cy, r, a2);
  const largeArc = a2 - a1 > 180 ? 1 : 0;
  return `M ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 1 ${end.x} ${end.y}`;
}

function circularArcPath(cx, cy, r, startAngleDeg, endAngleDeg) {
  const diff = Math.max(0.01, endAngleDeg - startAngleDeg);
  if (diff >= 359.9) {
    const p1 = polarToCartesian(cx, cy, r, startAngleDeg);
    const pMid = polarToCartesian(cx, cy, r, startAngleDeg + 180);
    return `M ${p1.x} ${p1.y} A ${r} ${r} 0 1 1 ${pMid.x} ${pMid.y} A ${r} ${r} 0 1 1 ${p1.x} ${p1.y}`;
  }
  const start = polarToCartesian(cx, cy, r, startAngleDeg);
  const end = polarToCartesian(cx, cy, r, endAngleDeg);
  const largeArc = diff > 180 ? 1 : 0;
  return `M ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 1 ${end.x} ${end.y}`;
}

const ZONES_DEUDA = [
  { from: 0, to: 20, color: "var(--sage)" },
  { from: 20, to: 35, color: "#c99a3f" },
  { from: 35, to: 50, color: "var(--stamp)" },
  { from: 50, to: 100, color: "#8a2a1d" },
];

function GaugeChart({ value, maxValue, zones, marks }) {
  const cx = 110;
  const cy = 108;
  const r = 88;
  const strokeWidth = 16;
  const numValue = Number.isFinite(value) ? value : 0;
  const toPct = (v) => Math.max(0, Math.min((v / maxValue) * 100, 100));
  const needleAngle = -90 + toPct(numValue) * 1.8;
  const needleTargetRotation = needleAngle - 90;
  const firstZone = zones && zones.length > 0 ? zones[0] : null;
  const lastZone = zones && zones.length > 0 ? zones[zones.length - 1] : null;

  return (
    <svg viewBox="0 0 220 128" style={{ width: "100%", maxWidth: 280, display: "block", margin: "0 auto" }}>
      {/* Pista de fondo con esquinas exteriores redondeadas */}
      <path
        d={arcPath(cx, cy, r, 0, 100)}
        fill="none"
        stroke="var(--line-soft)"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        opacity={0.55}
      />
      {/* Esquina redondeada del extremo izquierdo (solo en la esquina inicial) */}
      {firstZone && (
        <circle
          cx={cx - r}
          cy={cy}
          r={strokeWidth / 2}
          fill={firstZone.color}
        />
      )}
      {/* Esquina redondeada del extremo derecho (solo en la esquina final) */}
      {lastZone && (
        <circle
          cx={cx + r}
          cy={cy}
          r={strokeWidth / 2}
          fill={lastZone.color}
        />
      )}
      {/* Segmentos de zonas con corte recto (butt) en el cambio de cada color */}
      {zones.map((z, idx) => {
        const p1 = toPct(z.from);
        const p2 = idx < zones.length - 1 ? toPct(z.to) + 0.1 : toPct(z.to);
        return (
          <path
            key={z.from}
            d={arcPath(cx, cy, r, p1, p2)}
            fill="none"
            stroke={z.color}
            strokeWidth={strokeWidth}
            strokeLinecap="butt"
          />
        );
      })}
      {marks.map((mark) => {
        const p = polarToCartesian(cx, cy, r + 14, -90 + toPct(mark) * 1.8);
        return (
          <text key={mark} x={p.x} y={p.y} fontSize="8.5" textAnchor="middle" fill="var(--ink-soft)" fontFamily="IBM Plex Mono, monospace" fontWeight="600">
            {mark}
          </text>
        );
      })}
      <line
        key={`needle-${Math.round(needleTargetRotation)}`}
        className="despensa-gauge-needle"
        x1={cx}
        y1={cy}
        x2={cx + r - 22}
        y2={cy}
        style={{ "--despensa-gauge-needle-target": `${needleTargetRotation}deg` }}
        stroke="var(--ink)"
        strokeWidth={3.5}
        strokeLinecap="round"
      />
      <circle cx={cx} cy={cy} r={7} fill="var(--ink)" />
      <circle cx={cx} cy={cy} r={3} fill="var(--card)" />
    </svg>
  );
}

const MESES = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
const LINE_COLORS = [
  "#a23e2e", "#b8892b", "#5b7a5b", "#4a6a8a", "#8a5b8a", "#6a8a5b", "#8a6a4a", "#4a8a8a",
];
const ICONOS_CATEGORIA_GASTO = {
  fuel: Fuel, parking: SquareParking, utensils: UtensilsCrossed, coffee: Coffee, dumbbell: Dumbbell,
  church: Church, wrench: Wrench, car: Car, landmark: Banknote, scissors: Scissors, heartpulse: HeartPulse,
  stethoscope: Stethoscope, pill: Pill, repeat: Repeat, creditcard: CreditCard, wifi: Wifi, home: Home,
  shoppingbag: ShoppingBag, shirt: Shirt, graduationcap: GraduationCap, baby: Baby, dog: Dog, gift: Gift,
  plane: Plane, bus: Bus, music: Music, film: Film, gamepad: Gamepad2, book: BookOpen, receipt: Receipt,
  washingmachine: WashingMachine, refrigerator: Refrigerator, tv: Tv, fan: Fan, flame: Flame, zap: Zap,
};

function SelectorAnio({ year, setYear, anioActual }) {
  const esAnioActual = year === anioActual;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
      <button
        onClick={() => setYear((y) => y - 1)}
        title="Año anterior"
        style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 22, height: 22, borderRadius: 6, border: "1px solid var(--line)", background: "var(--card)", color: "var(--ink-soft)", cursor: "pointer" }}
      >
        <ChevronLeftIcon size={12} />
      </button>
      <span className="despensa-mono" style={{ fontSize: 12, fontWeight: 600, minWidth: 36, textAlign: "center" }}>{year}</span>
      <button
        onClick={() => setYear((y) => Math.min(anioActual, y + 1))}
        disabled={esAnioActual}
        title="Año siguiente"
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          width: 22,
          height: 22,
          borderRadius: 6,
          border: "1px solid var(--line)",
          background: "var(--card)",
          color: esAnioActual ? "var(--line)" : "var(--ink-soft)",
          cursor: esAnioActual ? "default" : "pointer",
        }}
      >
        <ChevronRightIcon size={12} />
      </button>
    </div>
  );
}

const CUENTA_TIPOS_MOVIMIENTO = new Set(["Ahorro", "Corriente", "Inversión", "Corretaje"]);

function esMovimientoGastoInicio(m) {
  if (!m || !m.date) return false;
  if (m.type === "Ingreso" || m.type === "Desembolso" || m.category === "Desembolso de préstamo") {
    return false;
  }
  if (CUENTA_TIPOS_MOVIMIENTO.has(m.category) && m.cuentaId) {
    return false;
  }
  return (
    m.type === "Gasto" ||
    m.type === "Pago de préstamo" ||
    m.type === "Pago de tarjeta" ||
    m.type === "Pago de membresía" ||
    m.type === "Pago de servicio" ||
    m.category === "Pago de préstamo" ||
    m.category === "Pago de tarjeta"
  );
}

function GastosPorMesChart({ movimientos, year, setYear }) {
  const [activeMonth, setActiveMonth] = useState(null);
  const [tooltipMonth, setTooltipMonth] = useState(null);
  const [chartSize, setChartSize] = useState({ width: 640, height: 260 });
  const chartContainerRef = useRef(null);
  const hoverTimerRef = useRef(null);
  useEffect(() => () => clearTimeout(hoverTimerRef.current), []);
  const anioActual = new Date().getFullYear();
  const esAnioActual = year === anioActual;
  const currentMonth = esAnioActual ? new Date().getMonth() + 1 : 12; // 1-12

  const { series, maxVal } = useMemo(() => {
    const byCategory = {};
    for (const m of movimientos || []) {
      if (!esMovimientoGastoInicio(m)) continue;
      const [y, mo] = String(m.date).slice(0, 10).split("-").map(Number);
      if (!y || !mo || y !== year || mo > currentMonth) continue;
      const cat = m.category || (m.type !== "Gasto" ? m.type : "Otro");
      if (!byCategory[cat]) byCategory[cat] = Array(currentMonth).fill(0);
      byCategory[cat][mo - 1] += Number(m.amount) || 0;
    }
    const list = Object.entries(byCategory)
      .map(([category, values]) => ({ category, values, total: values.reduce((s, v) => s + v, 0) }))
      .sort((a, b) => b.total - a.total);
    let max = 0;
    for (const s of list) for (const v of s.values) max = Math.max(max, v);
    return { series: list, maxVal: max || 1 };
  }, [movimientos, year, currentMonth]);

  useEffect(() => {
    const el = chartContainerRef.current;
    if (!el) return;
    const actualizar = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setChartSize((prev) => {
          const w = Math.max(Math.round(rect.width), 300);
          const h = Math.max(Math.round(rect.height), 240);
          if (Math.abs(prev.width - w) < 2 && Math.abs(prev.height - h) < 2) return prev;
          return { width: w, height: h };
        });
      }
    };
    actualizar();
    if (typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver(actualizar);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener("resize", actualizar);
    return () => window.removeEventListener("resize", actualizar);
  }, [series.length]);

  if (series.length === 0) {
    return (
      <div style={{ textAlign: "center", padding: "2rem 1rem", color: "var(--ink-soft)", fontSize: 13 }}>
        Todavía no hay gastos registrados en {year}.
      </div>
    );
  }

  const maxLabelChars = Math.round(maxVal).toLocaleString("es").length;
  const width = chartSize.width;
  const height = chartSize.height;
  const padL = Math.max(52, Math.ceil(maxLabelChars * 6.4 + 14));
  const padR = 22;
  const padT = 18;
  const padB = 30;
  const plotW = Math.max(width - padL - padR, 120);
  const plotH = Math.max(height - padT - padB, 140);

  const xFor = (i) => padL + (i / Math.max(currentMonth - 1, 1)) * plotW;
  const yFor = (v) => padT + plotH - (v / maxVal) * plotH;
  const puntosDeMayorGasto = new Set(
    series
      .flatMap((s) => s.values.map((value, monthIndex) => ({ category: s.category, monthIndex, value })))
      .filter((point) => point.value > 0)
      .sort((a, b) => b.value - a.value)
      .slice(0, 3)
      .map((point) => `${point.category}:${point.monthIndex}`),
  );
  const gastosPorMes = tooltipMonth == null
    ? []
    : series
      .map((s, si) => ({ category: s.category, amount: s.values[tooltipMonth] || 0, color: LINE_COLORS[si % LINE_COLORS.length] }))
      .filter((item) => item.amount > 0)
      .sort((a, b) => b.amount - a.amount);
  const totalMesHover = gastosPorMes.reduce((sum, item) => sum + item.amount, 0);

  const cancelarTooltipMes = () => {
    clearTimeout(hoverTimerRef.current);
    hoverTimerRef.current = null;
  };
  const programarTooltipMes = (monthIndex) => {
    cancelarTooltipMes();
    setActiveMonth(monthIndex);
    if (tooltipMonth != null) {
      setTooltipMonth(monthIndex);
    } else {
      hoverTimerRef.current = setTimeout(() => {
        setTooltipMonth(monthIndex);
        hoverTimerRef.current = null;
      }, 100);
    }
  };
  const limpiarTooltipMes = () => {
    cancelarTooltipMes();
    setActiveMonth(null);
    setTooltipMonth(null);
  };


  return (
    <div
      className="despensa-chart-hover-area"
      onMouseLeave={limpiarTooltipMes}
      style={{ display: "flex", flexDirection: "column", flex: 1, height: "100%", minHeight: 0, width: "100%" }}
    >
      <div
        ref={chartContainerRef}
        style={{
          position: "relative",
          flex: 1,
          minHeight: 240,
          width: "100%",
          overflowX: chartSize.width <= 300 ? "auto" : "hidden",
          overflowY: "hidden",
        }}
      >
      <svg
        viewBox={`0 0 ${width} ${height}`}
        style={{
          position: chartSize.width <= 300 ? "static" : "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          minWidth: 300,
          display: "block",
        }}
      >
        {[0, 0.25, 0.5, 0.75, 1].map((f) => (
          <line
            key={f}
            x1={padL}
            x2={width - padR}
            y1={padT + plotH * (1 - f)}
            y2={padT + plotH * (1 - f)}
            stroke="var(--line-soft)"
            strokeWidth={1}
          />
        ))}
        {[0, 0.25, 0.5, 0.75, 1].map((f) => (
          <text
            key={f}
            x={padL - 6}
            y={padT + plotH * (1 - f) + 3}
            textAnchor="end"
            fontSize="10"
            fill="var(--ink-soft)"
            fontFamily="IBM Plex Mono, monospace"
          >
            {Math.round(maxVal * f).toLocaleString("es")}
          </text>
        ))}
        {Array.from({ length: currentMonth }).map((_, i) => (
          <text
            key={i}
            x={xFor(i)}
            y={height - padB + 14}
            textAnchor="middle"
            fontSize="9.5"
            fill="var(--ink-soft)"
          >
            {MESES[i]}
          </text>
        ))}
        {series.map((s, si) => {
          const color = LINE_COLORS[si % LINE_COLORS.length];
          const points = s.values.map((v, i) => `${xFor(i)},${yFor(v)}`).join(" ");
          return (
            <g key={s.category}>
              <polyline points={points} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
              {s.values.map((v, i) => {
                const esPico = puntosDeMayorGasto.has(`${s.category}:${i}`);
                return (
                  <circle
                    key={i}
                    className={esPico ? "despensa-gasto-punto-pico" : undefined}
                    cx={xFor(i)}
                    cy={yFor(v)}
                    r={esPico ? 4 : 2.5}
                    fill={esPico ? "#ffd166" : color}
                    stroke={esPico ? "#6d4b0b" : "none"}
                    strokeWidth={esPico ? 1.2 : 0}
                  >
                    <title>{`${s.category} · ${MESES[i]}: ${formatMoney(v)}`}</title>
                  </circle>
                );
              })}
            </g>
          );
        })}
        {activeMonth != null && (
          <line
            x1={xFor(activeMonth)}
            x2={xFor(activeMonth)}
            y1={padT}
            y2={padT + plotH}
            stroke="var(--amber)"
            strokeWidth={1.5}
            strokeDasharray="4 3"
            opacity={0.9}
            pointerEvents="none"
          />
        )}
        {Array.from({ length: currentMonth }).map((_, monthIndex) => {
          const left = monthIndex === 0 ? padL : (xFor(monthIndex - 1) + xFor(monthIndex)) / 2;
          const right = monthIndex === currentMonth - 1 ? width - padR : (xFor(monthIndex) + xFor(monthIndex + 1)) / 2;
          return (
            <rect
              key={`detalle-${monthIndex}`}
              x={left}
              y={padT}
              width={Math.max(1, right - left)}
              height={plotH}
              fill="transparent"
              pointerEvents="all"
              style={{ cursor: "crosshair" }}
              onMouseEnter={() => programarTooltipMes(monthIndex)}
              onMouseLeave={cancelarTooltipMes}
            />
          );
        })}
      </svg>
      </div>
      {tooltipMonth != null && (
        <div
          className="despensa-chart-tooltip"
          role="tooltip"
          style={{
            top: 10,
            left: `${Math.min(Math.max((xFor(tooltipMonth) / width) * 100, 26), 74)}%`,
            transform: "translateX(-50%)",
            zIndex: 60,
          }}
        >
          <div className="despensa-chart-tooltip__header">
            <span>{MESES[tooltipMonth]} {year}</span>
            <strong className="despensa-mono">{formatMoney(totalMesHover)}</strong>
          </div>
          <div className="despensa-chart-tooltip__list">
            {gastosPorMes.length ? gastosPorMes.map((item) => {
              const IconoCategoria = ICONOS_CATEGORIA_GASTO[iconoParaCategoria(item.category)] || Receipt;
              return (
                <div className="despensa-chart-tooltip__row" key={item.category}>
                  <IconoCategoria size={14} style={{ color: item.color, flexShrink: 0 }} />
                  <span className="despensa-chart-tooltip__category">{item.category}</span>
                  <strong className="despensa-mono">{formatMoney(item.amount)}</strong>
                </div>
              );
            }) : (
              <div className="despensa-chart-tooltip__empty">Sin gastos registrados este mes.</div>
            )}
          </div>
        </div>
      )}
      <div style={{ display: "flex", flexWrap: "wrap", gap: "6px 14px", marginTop: 10, justifyContent: "flex-start", maxHeight: 68, overflowY: "auto", paddingBottom: 2 }}>
        {series.map((s, si) => (
          <span key={s.category} style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11.5, color: "var(--ink-soft)", flex: "0 0 auto" }}>
            <span style={{ width: 8, height: 8, borderRadius: "50%", background: LINE_COLORS[si % LINE_COLORS.length], flexShrink: 0 }} />
            {s.category}
          </span>
        ))}
      </div>
    </div>
  );
}

function GastosPorCategoriaMesActual({ movimientos, onNavigate }) {
  const [slideIndex, setSlideIndex] = useState(0);
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const prefix = `${year}-${String(month).padStart(2, "0")}`;

  const { slices, total } = useMemo(() => {
    const byCategory = {};
    for (const m of movimientos || []) {
      if (!esMovimientoGastoInicio(m) || !String(m.date || "").startsWith(prefix)) continue;
      const cat = m.category || (m.type !== "Gasto" ? m.type : "Otro");
      byCategory[cat] = (byCategory[cat] || 0) + (Number(m.amount) || 0);
    }
    const list = Object.entries(byCategory)
      .map(([category, value]) => ({ category, value }))
      .sort((a, b) => b.value - a.value);
    const sum = list.reduce((s, d) => s + d.value, 0);
    return { slices: list, total: sum };
  }, [movimientos, prefix]);

  const safeIndex = slices.length > 0 ? Math.min(slideIndex, slices.length - 1) : 0;

  const prevSlide = () => {
    if (slices.length <= 1) return;
    setSlideIndex((prev) => (prev > 0 ? prev - 1 : slices.length - 1));
  };

  const nextSlide = () => {
    if (slices.length <= 1) return;
    setSlideIndex((prev) => (prev < slices.length - 1 ? prev + 1 : 0));
  };

  if (slices.length === 0 || total === 0) {
    return (
      <div
        className="despensa-dashboard-card"
        style={{
          padding: "1.35rem",
          textAlign: "center",
          position: "relative",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          minHeight: 330,
        }}
      >
        <div>
          <div className="despensa-tab-font" style={{ fontSize: 14, fontWeight: 600, marginBottom: 2 }}>Gastos por categoría</div>
          <div style={{ fontSize: 11.5, color: "var(--ink-soft)", marginBottom: 16 }}>
            Distribución mensual
          </div>
          <div
            style={{
              width: 86,
              height: 86,
              borderRadius: "50%",
              background: "var(--amber-bg)",
              border: "1.5px solid var(--line-soft)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "var(--amber)",
              margin: "16px auto",
            }}
          >
            <PieChartIcon size={42} />
          </div>
          <div style={{ fontSize: 13, color: "var(--ink-soft)", lineHeight: 1.5, maxWidth: 280, margin: "0 auto" }}>
            No hay gastos registrados en este mes todavía. Registra tus compras en Movimientos para activar este gráfico.
          </div>
        </div>
        <div style={{ marginTop: 20 }}>
          <button
            onClick={() => onNavigate && onNavigate("movimientos")}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "8px 16px",
              fontSize: 12.5,
              fontWeight: 600,
              background: "var(--ink)",
              color: "var(--paper)",
              border: "none",
              borderRadius: 8,
              cursor: "pointer",
            }}
          >
            <Plus size={14} />
            Registrar gasto
          </button>
        </div>
      </div>
    );
  }

  const cx = 90;
  const cy = 90;
  const r = 72;
  const strokeWidth = 14;
  const gapDeg = slices.length > 1 ? 2.5 : 0;

  let cumulativeAngle = 0;
  const arcs = slices.map((s, i) => {
    const pct = s.value / total;
    const sweepAngle = pct * 360;
    const startAngle = cumulativeAngle + gapDeg / 2;
    const endAngle = cumulativeAngle + sweepAngle - gapDeg / 2;
    cumulativeAngle += sweepAngle;
    const color = LINE_COLORS[i % LINE_COLORS.length];
    const pathD = circularArcPath(cx, cy, r, startAngle, Math.max(startAngle + 0.5, endAngle));
    return { ...s, color, startAngle, endAngle, pathD, pct };
  });

  const activeArc = arcs[safeIndex] || arcs[0];
  const pctDisplay = activeArc.pct * 100;
  const iconKey = iconoParaCategoria(activeArc.category);
  const CatIcon = ICONOS_CATEGORIA_GASTO[iconKey] || Receipt;

  const etiquetaRank =
    safeIndex === 0
      ? "Mayor gasto"
      : safeIndex === 1
        ? "Segundo gasto"
        : safeIndex === 2
          ? "Tercer gasto"
          : `Gasto #${safeIndex + 1}`;

  return (
    <div
      className="despensa-dashboard-card"
      style={{
        padding: "1.35rem",
        textAlign: "center",
        position: "relative",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
      }}
    >
      <div>
        {/* Navegación de categoría (arriba a la izquierda) */}
        {slices.length > 1 && (
          <div style={{ position: "absolute", top: 12, left: 12, display: "flex", alignItems: "center", gap: 3, zIndex: 2 }}>
            <button
              type="button"
              onClick={prevSlide}
              title="Categoría anterior"
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                width: 22,
                height: 22,
                border: "1px solid var(--line)",
                borderRadius: 6,
                background: "var(--paper)",
                color: "var(--ink-soft)",
                cursor: "pointer",
              }}
            >
              <ChevronLeftIcon size={12} />
            </button>
            <span className="despensa-mono" style={{ fontSize: 11, fontWeight: 600, color: "var(--ink-soft)", minWidth: 26, textAlign: "center" }}>
              {safeIndex + 1}/{slices.length}
            </span>
            <button
              type="button"
              onClick={nextSlide}
              title="Siguiente categoría"
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                width: 22,
                height: 22,
                border: "1px solid var(--line)",
                borderRadius: 6,
                background: "var(--paper)",
                color: "var(--ink-soft)",
                cursor: "pointer",
              }}
            >
              <ChevronRightIcon size={12} />
            </button>
          </div>
        )}

        {/* InfoTooltip en su esquina natural sin solaparse con botones */}
        <InfoTooltip>
          Distribución de gastos del mes actual por categoría. Pulsa en cualquier segmento del anillo, flecha o punto para ver el monto y porcentaje de cada rubro.
        </InfoTooltip>

        {/* Título e indicador de categoría activa */}
        <div className="despensa-tab-font" style={{ fontSize: 14, fontWeight: 600, marginBottom: 4 }}>
          Gastos por categoría
        </div>
        <div
          style={{
            fontSize: 11,
            color: "var(--ink-soft)",
            marginBottom: 8,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
            flexWrap: "wrap",
          }}
        >
          <span
            style={{
              padding: "1px 8px",
              borderRadius: 10,
              background: `${activeArc.color}1c`,
              color: activeArc.color,
              fontWeight: 600,
              fontSize: 10.5,
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
              maxWidth: "100%",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            <CatIcon size={11} style={{ flexShrink: 0 }} /> {activeArc.category}
          </span>
        </div>

        {/* Gráfico tipo anillo proporcionado al diseño de Capacidad de ahorro */}
        <div style={{ position: "relative", width: 150, height: 150, margin: "0 auto" }}>
          <svg
            width={150}
            height={150}
            viewBox="0 0 180 180"
            style={{ display: "block" }}
          >
            <circle
              cx={cx}
              cy={cy}
              r={r}
              fill="none"
              stroke="var(--line-soft)"
              strokeWidth={strokeWidth}
            />
            {arcs.map((a, idx) => {
              const isSelected = idx === safeIndex;
              return (
                <path
                  key={a.category}
                  d={a.pathD}
                  fill="none"
                  stroke={a.color}
                  strokeWidth={isSelected ? 17 : 13}
                  strokeLinecap="butt"
                  opacity={isSelected ? 1 : 0.35}
                  style={{
                    cursor: "pointer",
                    transition: "stroke-width 0.2s ease, opacity 0.2s ease",
                  }}
                  onClick={() => setSlideIndex(idx)}
                >
                  <title>{`${a.category}: ${formatMoney(a.value)} (${(a.pct * 100).toFixed(1)}%)`}</title>
                </path>
              );
            })}
          </svg>
          <div
            style={{
              position: "absolute",
              inset: 0,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              pointerEvents: "none",
            }}
          >
            <div
              style={{
                width: 68,
                height: 68,
                borderRadius: "50%",
                background: `${activeArc.color}18`,
                border: `1.5px solid ${activeArc.color}48`,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: activeArc.color,
                transition: "all 0.25s ease",
              }}
            >
              <CatIcon size={30} />
            </div>
          </div>
        </div>

        {/* Porcentaje grande igual que Capacidad de ahorro */}
        <div style={{ marginTop: 6, marginBottom: 6 }}>
          <span className="despensa-mono" style={{ fontSize: 32, fontWeight: 700, color: activeArc.color }}>
            {pctDisplay.toFixed(1)}%
          </span>
        </div>

        {/* Badge de posición */}
        <span
          className="despensa-tab-font"
          style={{
            fontSize: 12,
            fontWeight: 600,
            padding: "3px 10px",
            borderRadius: 20,
            background: `${activeArc.color}20`,
            color: activeArc.color,
          }}
        >
          {etiquetaRank}
        </span>

        {/* Paginación de puntos */}
        {slices.length > 1 && (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 5, marginTop: 10 }}>
            {slices.map((s, idx) => (
              <button
                key={s.category || idx}
                type="button"
                onClick={() => setSlideIndex(idx)}
                title={`Ver ${s.category}`}
                style={{
                  width: idx === safeIndex ? 16 : 6,
                  height: 6,
                  borderRadius: 3,
                  background: idx === safeIndex ? activeArc.color : "var(--line)",
                  border: "none",
                  padding: 0,
                  cursor: "pointer",
                  transition: "all 0.2s ease",
                }}
              />
            ))}
          </div>
        )}

        {/* Botón de acción en el mismo estilo que Capacidad de ahorro */}
        {onNavigate && (
          <div style={{ marginTop: 10 }}>
            <button
              type="button"
              onClick={() => onNavigate("presupuesto-categoria-gasto")}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
                padding: "5px 11px",
                borderRadius: 9,
                border: "1px solid var(--line)",
                background: "var(--paper)",
                color: "var(--ink-soft)",
                fontSize: 11.5,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              <PieChartIcon size={12} /> Ver todas las categorías
            </button>
          </div>
        )}

        {/* Fila inferior de 3 MiniStats igual que Capacidad de ahorro (evita truncar montos) */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(3, 1fr)",
            gap: 6,
            borderTop: "1px solid var(--line-soft)",
            marginTop: 14,
            paddingTop: 14,
            textAlign: "left",
          }}
        >
          <MiniStat
            icon={CatIcon}
            label="Gasto"
            value={formatMoney(activeArc.value)}
            color={activeArc.color}
            compact
          />
          <MiniStat
            icon={Banknote}
            label="Total mes"
            value={formatMoney(total)}
            color="var(--ink)"
            compact
          />
          <MiniStat
            icon={PieChartIcon}
            label="Categorías"
            value={`${slices.length}`}
            color="var(--sage)"
            compact
          />
        </div>
      </div>
    </div>
  );
}

// Coordenadas de Santiago de los Caballeros, República Dominicana.
const LAT_CLIMA = 19.4517;
const LON_CLIMA = -70.697;

// Códigos de clima estándar (WMO) que usa Open-Meteo, agrupados a un
// ícono y descripción en español.
function interpretarCodigoClima(codigo) {
  if (codigo === 0) return { icon: Sun, texto: "Despejado" };
  if ([1, 2].includes(codigo)) return { icon: Sun, texto: "Parcialmente nublado" };
  if (codigo === 3) return { icon: Cloud, texto: "Nublado" };
  if ([45, 48].includes(codigo)) return { icon: CloudFog, texto: "Neblina" };
  if ([51, 53, 55, 56, 57].includes(codigo)) return { icon: CloudRain, texto: "Llovizna" };
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(codigo)) return { icon: CloudRain, texto: "Lluvia" };
  if ([71, 73, 75, 77, 85, 86].includes(codigo)) return { icon: CloudSnow, texto: "Nieve" };
  if ([95, 96, 99].includes(codigo)) return { icon: CloudLightning, texto: "Tormenta eléctrica" };
  return { icon: Cloud, texto: "—" };
}

function InflacionCard() {
  const [inflacion, setInflacion] = useState(null);
  const [status, setStatus] = useState("loading"); // loading | ok | error

  const fetchInflacion = async () => {
    setStatus("loading");
    try {
      const resultado = await fetchInflacionRD();
      setInflacion(resultado);
      setStatus("ok");
    } catch (err) {
      setStatus("error");
    }
  };

  useEffect(() => {
    fetchInflacion();
  }, []);

  return (
    <div
      className="despensa-dashboard-card"
      style={{
        padding: "1.35rem",
        height: "100%",
        minHeight: 165,
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <TrendingUp size={16} style={{ color: "var(--ink-soft)" }} />
          <span className="despensa-tab-font" style={{ fontSize: 14, fontWeight: 600 }}>Inflación en RD</span>
        </div>
        <button
          onClick={fetchInflacion}
          title="Actualizar"
          disabled={status === "loading"}
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: 26,
            height: 26,
            border: "1px solid var(--line)",
            borderRadius: 6,
            background: "var(--paper)",
            color: "var(--ink-soft)",
            cursor: status === "loading" ? "default" : "pointer",
          }}
        >
          <RefreshCw size={13} style={{ animation: status === "loading" ? "spin 0.9s linear infinite" : "none" }} />
        </button>
      </div>

      {status === "error" ? (
        <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: "var(--ink-soft)", padding: "10px 0" }}>
          <AlertTriangle size={15} />
          No se pudo obtener la inflación ahora.
        </div>
      ) : (
        <div style={{ background: "var(--paper)", borderRadius: 8, padding: "8px 12px", border: "1px solid var(--line-soft)" }}>
          <div style={{ fontSize: 11, color: "var(--ink-soft)", marginBottom: 2 }}>
            {inflacion ? `Tasa interanual · Año ${inflacion.anio}` : "Variación anual"}
          </div>
          <div style={{ display: "flex", alignItems: "baseline", gap: 4 }}>
            <span className="despensa-mono" style={{ fontSize: 22, fontWeight: 700, color: "var(--sage)" }}>
              {inflacion?.valor != null ? inflacion.valor.toFixed(2) : "—"}%
            </span>
            <span style={{ fontSize: 11, color: "var(--ink-soft)" }}>anual</span>
          </div>
        </div>
      )}

      <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginTop: 10 }}>
        Variación anual del IPC · Fuente: Banco Mundial / BCRD
      </div>
    </div>
  );
}

function CombustibleCard({ presupuesto, diasCobro }) {
  const [combustibleConfig, setCombustibleConfig] = useState(undefined);
  const [editando, setEditando] = useState(false);
  const [premiumInput, setPremiumInput] = useState("");
  const [regularInput, setRegularInput] = useState("");
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    const unsub = watchCombustibleConfig(setCombustibleConfig, () => setCombustibleConfig(null));
    return () => unsub && unsub();
  }, []);

  const iniciarEdicion = () => {
    setPremiumInput(combustibleConfig?.precios?.premium != null ? String(combustibleConfig.precios.premium) : "");
    setRegularInput(combustibleConfig?.precios?.regular != null ? String(combustibleConfig.precios.regular) : "");
    setEditando(true);
  };

  const guardar = async () => {
    setGuardando(true);
    try {
      await saveCombustibleConfig({
        premium: premiumInput ? parseFloat(premiumInput) : null,
        regular: regularInput ? parseFloat(regularInput) : null,
      });
      setEditando(false);
    } finally {
      setGuardando(false);
    }
  };

  const updatedAt = combustibleConfig?.updatedAt?.toDate ? combustibleConfig.updatedAt.toDate() : null;

  // Cuánto hay presupuestado para "Combustible" en la quincena ACTUAL
  // (ambas quincenas del mes, sumadas), para calcular cuántos galones
  // equivalen a ese monto al precio de esta semana.
  const montoPresupuestadoCombustible = useMemo(() => {
    if (!presupuesto) return 0;
    const hoy = periodoActualConfigurado(diasCobro);
    const porCategoria = presupuesto?.["Combustible"];
    if (!porCategoria) return 0;
    const q1 = Number(porCategoria[String(hoy.month)]?.Q1) || 0;
    const q2 = Number(porCategoria[String(hoy.month)]?.Q2) || 0;
    return q1 + q2;
  }, [presupuesto, diasCobro]);

  const precioPremium = combustibleConfig?.precios?.premium;
  const precioRegular = combustibleConfig?.precios?.regular;

  return (
    <div
      className="despensa-dashboard-card"
      style={{
        padding: "1.35rem",
        height: "100%",
        minHeight: 165,
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <Fuel size={16} style={{ color: "var(--ink-soft)" }} />
          <span className="despensa-tab-font" style={{ fontSize: 14, fontWeight: 600 }}>Combustible (RD)</span>
        </div>
        {!editando && (
          <button
            onClick={iniciarEdicion}
            title="Actualizar precios (semanal, MICM)"
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: 26,
              height: 26,
              border: "1px solid var(--line)",
              borderRadius: 6,
              background: "var(--paper)",
              color: "var(--ink-soft)",
              cursor: "pointer",
            }}
          >
            <Pencil size={12} />
          </button>
        )}
      </div>

      {editando ? (
        <div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 10 }}>
            <div>
              <label style={{ fontSize: 10.5, color: "var(--ink-soft)", display: "block", marginBottom: 3 }}>Premium (RD$/galón)</label>
              <input
                type="number"
                step="0.01"
                value={premiumInput}
                onChange={(e) => setPremiumInput(e.target.value)}
                style={{ width: "100%", padding: "7px 9px", border: "1px solid var(--line)", borderRadius: 7, fontSize: 13 }}
              />
            </div>
            <div>
              <label style={{ fontSize: 10.5, color: "var(--ink-soft)", display: "block", marginBottom: 3 }}>Regular (RD$/galón)</label>
              <input
                type="number"
                step="0.01"
                value={regularInput}
                onChange={(e) => setRegularInput(e.target.value)}
                style={{ width: "100%", padding: "7px 9px", border: "1px solid var(--line)", borderRadius: 7, fontSize: 13 }}
              />
            </div>
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            <button
              onClick={guardar}
              disabled={guardando}
              style={{ padding: "7px 14px", fontSize: 12, fontWeight: 600, background: "var(--sage)", color: "#fff", border: "none", borderRadius: 7, cursor: guardando ? "wait" : "pointer" }}
            >
              {guardando ? "Guardando…" : "Guardar"}
            </button>
            <button
              onClick={() => setEditando(false)}
              style={{ padding: "7px 14px", fontSize: 12, fontWeight: 600, background: "var(--card)", color: "var(--ink-soft)", border: "1px solid var(--line)", borderRadius: 7, cursor: "pointer" }}
            >
              Cancelar
            </button>
          </div>
        </div>
      ) : combustibleConfig?.precios?.premium == null && combustibleConfig?.precios?.regular == null ? (
        <div style={{ fontSize: 12.5, color: "var(--ink-soft)" }}>
          Toca el lápiz para registrar el precio de esta semana (según el aviso del MICM).
        </div>
      ) : (
        <>
          <div style={{ display: "flex", gap: 18, flexWrap: "wrap" }}>
            <div>
              <div style={{ fontSize: 11, color: "var(--ink-soft)" }}>Premium</div>
              <div className="despensa-mono" style={{ fontSize: 20, fontWeight: 700 }}>
                {combustibleConfig?.precios?.premium != null ? `RD$${combustibleConfig.precios.premium.toFixed(2)}` : "—"}
              </div>
            </div>
            <div>
              <div style={{ fontSize: 11, color: "var(--ink-soft)" }}>Regular</div>
              <div className="despensa-mono" style={{ fontSize: 20, fontWeight: 700 }}>
                {combustibleConfig?.precios?.regular != null ? `RD$${combustibleConfig.precios.regular.toFixed(2)}` : "—"}
              </div>
            </div>
          </div>

          {montoPresupuestadoCombustible > 0 && (precioPremium || precioRegular) && (
            <div style={{ marginTop: 12, paddingTop: 12, borderTop: "1px solid var(--line-soft)" }}>
              <div style={{ fontSize: 11, color: "var(--ink-soft)", marginBottom: 4 }}>
                Con lo presupuestado este mes ({formatMoney(montoPresupuestadoCombustible)}):
              </div>
              <div style={{ display: "flex", gap: 18, flexWrap: "wrap" }}>
                {precioPremium > 0 && (
                  <div>
                    <span className="despensa-mono" style={{ fontSize: 15, fontWeight: 700, color: "var(--sage)" }}>
                      {(montoPresupuestadoCombustible / precioPremium).toFixed(1)}
                    </span>
                    <span style={{ fontSize: 11, color: "var(--ink-soft)" }}> gal Premium</span>
                  </div>
                )}
                {precioRegular > 0 && (
                  <div>
                    <span className="despensa-mono" style={{ fontSize: 15, fontWeight: 700, color: "var(--sage)" }}>
                      {(montoPresupuestadoCombustible / precioRegular).toFixed(1)}
                    </span>
                    <span style={{ fontSize: 11, color: "var(--ink-soft)" }}> gal Regular</span>
                  </div>
                )}
              </div>
            </div>
          )}

          <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginTop: 10 }}>
            Por galón · Fuente: aviso semanal del MICM
            {combustibleConfig?.semana && ` (${combustibleConfig.semana})`}
            {updatedAt && ` · Actualizado ${updatedAt.toLocaleDateString("es")}`}
            {combustibleConfig?.actualizadoAutomaticamente && " · automático"}
          </div>
        </>
      )}
    </div>
  );
}

function ClimaCardInner() {
  const [clima, setClima] = useState(null);
  const [status, setStatus] = useState("loading"); // loading | ok | error

  const fetchClima = async () => {
    setStatus("loading");
    try {
      const res = await fetch(
        `https://api.open-meteo.com/v1/forecast?latitude=${LAT_CLIMA}&longitude=${LON_CLIMA}&current=temperature_2m,relative_humidity_2m,weather_code&daily=temperature_2m_max,temperature_2m_min&timezone=auto`
      );
      if (!res.ok) throw new Error("Respuesta no válida");
      const data = await res.json();
      if (data?.current?.temperature_2m == null) throw new Error("Sin datos de clima");
      setClima({
        temp: data.current.temperature_2m,
        humedad: data.current.relative_humidity_2m,
        codigo: data.current.weather_code,
        max: data.daily?.temperature_2m_max?.[0],
        min: data.daily?.temperature_2m_min?.[0],
      });
      setStatus("ok");
    } catch (err) {
      setStatus("error");
    }
  };

  useEffect(() => {
    fetchClima();
  }, []);

  const info = clima ? interpretarCodigoClima(clima.codigo) : null;
  const Icon = info?.icon || Cloud;

  return (
    <div
      className="despensa-dashboard-card"
      style={{
        padding: "1.35rem",
        textAlign: "center",
        position: "relative",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
      }}
    >
      <div style={{ position: "absolute", top: 12, right: 12 }}>
        <button
          onClick={fetchClima}
          title="Actualizar pronóstico"
          disabled={status === "loading"}
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: 26,
            height: 26,
            border: "1px solid var(--line)",
            borderRadius: 6,
            background: "var(--paper)",
            color: "var(--ink-soft)",
            cursor: status === "loading" ? "default" : "pointer",
          }}
        >
          <RefreshCw size={13} style={{ animation: status === "loading" ? "spin 0.9s linear infinite" : "none" }} />
        </button>
      </div>

      <div className="despensa-tab-font" style={{ fontSize: 14, fontWeight: 600, marginBottom: 2 }}>
        Clima en Santiago
      </div>
      <div style={{ fontSize: 11.5, color: "var(--ink-soft)", marginBottom: 10 }}>
        Pronóstico en tiempo real · República Dominicana
      </div>

      {status === "error" ? (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, fontSize: 13, color: "var(--ink-soft)", padding: "40px 0" }}>
          <AlertTriangle size={15} />
          No se pudo obtener el clima ahora.
        </div>
      ) : (
        <>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", margin: "10px 0 6px" }}>
            <div
              style={{
                width: 80,
                height: 80,
                borderRadius: "50%",
                background: "var(--sage-bg)",
                border: "1.5px solid var(--line-soft)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "var(--sage)",
                boxShadow: "0 4px 12px rgba(0,0,0,0.05)",
                marginBottom: 10,
              }}
            >
              <Icon size={40} />
            </div>

            <div style={{ display: "flex", alignItems: "baseline", justifyContent: "center", gap: 2, marginBottom: 6 }}>
              <span className="despensa-mono" style={{ fontSize: 36, fontWeight: 700, color: "var(--sage)", lineHeight: 1 }}>
                {clima?.temp != null ? Math.round(clima.temp) : "—"}°
              </span>
              <span style={{ fontSize: 13, fontWeight: 600, color: "var(--ink-soft)" }}>C</span>
            </div>

            <span
              className="despensa-tab-font"
              style={{
                fontSize: 12,
                fontWeight: 600,
                padding: "3px 12px",
                borderRadius: 20,
                background: "var(--sage-bg)",
                color: "var(--sage)",
              }}
            >
              {info?.texto || "Cargando…"}
            </span>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(3, 1fr)",
              gap: 6,
              borderTop: "1px solid var(--line-soft)",
              marginTop: 20,
              paddingTop: 16,
              textAlign: "left",
            }}
          >
            <MiniStat icon={Sun} label="Máxima" value={clima?.max != null ? `${Math.round(clima.max)}°` : "—"} color="var(--sage)" compact />
            <MiniStat icon={CloudRain} label="Mínima" value={clima?.min != null ? `${Math.round(clima.min)}°` : "—"} color="var(--stamp)" compact />
            <MiniStat icon={Cloud} label="Humedad" value={clima?.humedad != null ? `${Math.round(clima.humedad)}%` : "—"} color="var(--ink-soft)" compact />
          </div>
        </>
      )}
    </div>
  );
}

function ClimaCard() {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 16 }}>
      <ClimaCardInner />
    </div>
  );
}

function CircularMetaProgress({ pct, Icon, color, bg, size = 175 }) {
  const numVal = Number.isFinite(pct) ? Math.max(0, Math.min(pct, 100)) : 0;
  const cx = 90;
  const cy = 90;
  const r = 74;
  const strokeWidth = 14;
  const circumference = 2 * Math.PI * r;
  const offset = circumference * (1 - numVal / 100);

  return (
    <div style={{ position: "relative", width: size, height: size, margin: "0 auto" }}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 180 180"
        style={{ transform: "rotate(-90deg)", display: "block" }}
      >
        <circle
          cx={cx}
          cy={cy}
          r={r}
          fill="none"
          stroke="var(--line-soft)"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={cx}
          cy={cy}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          style={{ transition: "stroke-dashoffset 0.6s cubic-bezier(0.4, 0, 0.2, 1)" }}
        />
      </svg>
      {/* Ícono temático en el centro rodeado por el gráfico circular */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          pointerEvents: "none",
        }}
      >
        <div
          style={{
            width: 86,
            height: 86,
            borderRadius: "50%",
            background: bg || "var(--paper)",
            border: "1.5px solid var(--line-soft)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: color || "var(--ink)",
            boxShadow: "0 2px 10px rgba(0,0,0,0.06)",
          }}
        >
          <Icon size={42} />
        </div>
      </div>
    </div>
  );
}

function clasificarProgresoMeta(pct) {
  if (pct >= 100) return { label: "Completada 🎉", color: "#10b981", bg: "rgba(16, 185, 129, 0.14)" };
  if (pct >= 75) return { label: "Casi alcanzada", color: "var(--sage)", bg: "var(--sage-bg)" };
  if (pct >= 40) return { label: "En buen camino", color: "var(--sage)", bg: "var(--sage-bg)" };
  if (pct >= 15) return { label: "En progreso", color: "var(--amber)", bg: "var(--amber-bg)" };
  return { label: "Iniciando", color: "var(--amber)", bg: "var(--amber-bg)" };
}

function MetasSlideCard({
  metasAhorro = [],
  activos = [],
  cuentas = [],
  movimientos = [],
  prestamos = [],
  fuentesIngreso = [],
  onNavigate,
}) {
  const [slideIndex, setSlideIndex] = useState(0);

  const metasActivas = useMemo(
    () => (metasAhorro || []).filter((m) => m.estado === "Activa"),
    [metasAhorro]
  );

  const safeIndex = metasActivas.length > 0 ? Math.min(slideIndex, metasActivas.length - 1) : 0;
  const currentMeta = metasActivas[safeIndex];

  const aportadoPorCuenta = useMemo(() => {
    const saldos = calcularSaldosCuentas(cuentas, movimientos, prestamos);
    const map = {};
    for (const c of cuentas || []) {
      map[c.id] = saldos[c.id]?.saldoDisponible || 0;
    }
    return map;
  }, [cuentas, movimientos, prestamos]);

  const aportadoEsteMesPorCuenta = useMemo(() => {
    const now = new Date();
    const prefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    const map = {};
    for (const c of cuentas || []) {
      let total = 0;
      for (const mv of movimientos || []) {
        if (mv.cuentaId === c.id && mv.category === c.tipo && (mv.date || "").startsWith(prefix)) {
          total += Number(mv.amount) || 0;
        }
      }
      map[c.id] = total;
    }
    return map;
  }, [cuentas, movimientos]);

  const ingresoMensual = useMemo(() => ingresoMensualNeto(fuentesIngreso), [fuentesIngreso]);

  const prevSlide = () => {
    if (metasActivas.length <= 1) return;
    setSlideIndex((prev) => (prev > 0 ? prev - 1 : metasActivas.length - 1));
  };

  const nextSlide = () => {
    if (metasActivas.length <= 1) return;
    setSlideIndex((prev) => (prev < metasActivas.length - 1 ? prev + 1 : 0));
  };

  if (metasActivas.length === 0) {
    return (
      <div
        className="despensa-dashboard-card"
        style={{
          padding: "1.35rem",
          textAlign: "center",
          position: "relative",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          minHeight: 330,
        }}
      >
        <div>
          <div className="despensa-tab-font" style={{ fontSize: 14, fontWeight: 600, marginBottom: 2 }}>Metas activas</div>
          <div style={{ fontSize: 11.5, color: "var(--ink-soft)", marginBottom: 16 }}>
            Ahorro y objetivos personales
          </div>
          <div
            style={{
              width: 86,
              height: 86,
              borderRadius: "50%",
              background: "var(--sage-bg)",
              border: "1.5px solid var(--line-soft)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "var(--sage)",
              margin: "16px auto",
            }}
          >
            <PiggyBank size={42} />
          </div>
          <div style={{ fontSize: 13, color: "var(--ink-soft)", lineHeight: 1.5, maxWidth: 280, margin: "0 auto" }}>
            No tienes metas de ahorro activas. Define una meta para un motor, vehículo, viaje o tu fondo de reserva.
          </div>
        </div>
        <div style={{ marginTop: 20 }}>
          <button
            onClick={() => onNavigate && onNavigate("ahorro")}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "8px 16px",
              fontSize: 12.5,
              fontWeight: 600,
              background: "var(--ink)",
              color: "var(--paper)",
              border: "none",
              borderRadius: 8,
              cursor: "pointer",
            }}
          >
            <Plus size={14} />
            Crear meta de ahorro
          </button>
        </div>
      </div>
    );
  }

  const cuenta = (cuentas || []).find((c) => c.id === currentMeta.cuentaId);
  const detalleIcono = obtenerIconoYDetalleMeta(currentMeta, activos);
  const MetaIcon = detalleIcono.Icon;
  const esPorcentaje = currentMeta.tipoMeta === "Porcentaje de ingreso";

  let aportado = 0;
  let objetivo = 0;
  let pct = 0;
  let faltan = 0;

  if (esPorcentaje) {
    const sugerido = ingresoMensual * ((currentMeta.porcentaje || 0) / 100);
    const aportadoEsteMes = cuenta ? aportadoEsteMesPorCuenta[cuenta.id] || 0 : 0;
    pct = sugerido > 0 ? (aportadoEsteMes / sugerido) * 100 : 0;
    aportado = aportadoEsteMes;
    objetivo = sugerido;
    faltan = Math.max(0, sugerido - aportadoEsteMes);
  } else {
    objetivo = Number(currentMeta.montoObjetivo) || 0;
    aportado = cuenta ? aportadoPorCuenta[cuenta.id] || 0 : 0;
    pct = objetivo > 0 ? (aportado / objetivo) * 100 : 0;
    faltan = Math.max(0, objetivo - aportado);
  }

  const clasificacion = clasificarProgresoMeta(pct);

  let badgeFecha = null;
  if (currentMeta.fechaObjetivo) {
    const d = diasHastaFecha(currentMeta.fechaObjetivo);
    if (d != null) {
      if (d < 0) badgeFecha = { texto: `Venció hace ${Math.abs(d)} d`, color: "var(--stamp)" };
      else if (d === 0) badgeFecha = { texto: "Vence hoy", color: "var(--amber)" };
      else if (d === 1) badgeFecha = { texto: "Vence mañana", color: "var(--amber)" };
      else badgeFecha = { texto: `${d} días restantes`, color: "var(--sage)" };
    }
  }

  return (
    <div
      className="despensa-dashboard-card"
      style={{
        padding: "1.35rem",
        textAlign: "center",
        position: "relative",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
      }}
    >
      {/* Botones de navegación de slide (arriba a la izquierda) */}
      {metasActivas.length > 1 && (
        <div style={{ position: "absolute", top: 12, left: 12, display: "flex", alignItems: "center", gap: 3 }}>
          <button
            onClick={prevSlide}
            title="Meta anterior"
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: 22,
              height: 22,
              border: "1px solid var(--line)",
              borderRadius: 6,
              background: "var(--paper)",
              color: "var(--ink-soft)",
              cursor: "pointer",
            }}
          >
            <ChevronLeftIcon size={12} />
          </button>
          <span className="despensa-mono" style={{ fontSize: 11, fontWeight: 600, color: "var(--ink-soft)", minWidth: 26, textAlign: "center" }}>
            {safeIndex + 1}/{metasActivas.length}
          </span>
          <button
            onClick={nextSlide}
            title="Siguiente meta"
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: 22,
              height: 22,
              border: "1px solid var(--line)",
              borderRadius: 6,
              background: "var(--paper)",
              color: "var(--ink-soft)",
              cursor: "pointer",
            }}
          >
            <ChevronRightIcon size={12} />
          </button>
        </div>
      )}

      {/* Botón "Ver todas" (arriba a la derecha) */}
      <div style={{ position: "absolute", top: 12, right: 12 }}>
        <button
          onClick={() => onNavigate && onNavigate("ahorro")}
          title="Gestionar metas en Ahorro"
          style={{
            display: "flex",
            alignItems: "center",
            gap: 4,
            padding: "3px 8px",
            fontSize: 11,
            border: "1px solid var(--line)",
            borderRadius: 6,
            background: "var(--paper)",
            color: "var(--ink-soft)",
            cursor: "pointer",
          }}
        >
          Ver todas
        </button>
      </div>

      {/* Título de la tarjeta, nombre de la meta y categoría */}
      <div className="despensa-tab-font" style={{ fontSize: 14, fontWeight: 600, marginBottom: 2 }}>
        {currentMeta.nombre}
      </div>
      <div style={{ fontSize: 11.5, color: "var(--ink-soft)", marginBottom: 8, display: "flex", alignItems: "center", justifyContent: "center", gap: 6, flexWrap: "wrap" }}>
        <span
          style={{
            padding: "1px 6px",
            borderRadius: 10,
            background: detalleIcono.bg,
            color: detalleIcono.color,
            fontWeight: 600,
            fontSize: 10.5,
          }}
        >
          {detalleIcono.emoji} {detalleIcono.label}
        </span>
        {cuenta && <span>· {cuenta.nombre}</span>}
        {esPorcentaje && <span>· {currentMeta.porcentaje}% ingreso</span>}
      </div>

      {/* Gráfico circular con el ícono temático en el centro */}
      <CircularMetaProgress
        pct={pct}
        Icon={MetaIcon}
        color={clasificacion.color}
        bg={detalleIcono.bg}
        size={175}
      />

      {/* Porcentaje en tamaño grande idéntico a Nivel de endeudamiento */}
      <div style={{ marginTop: 8, marginBottom: 6 }}>
        <span className="despensa-mono" style={{ fontSize: 32, fontWeight: 700, color: clasificacion.color }}>
          {pct.toFixed(1)}%
        </span>
      </div>

      {/* Badge de estado del progreso */}
      <span
        className="despensa-tab-font"
        style={{
          fontSize: 12,
          fontWeight: 600,
          padding: "3px 10px",
          borderRadius: 20,
          background: clasificacion.bg,
          color: clasificacion.color,
        }}
      >
        {clasificacion.label}
      </span>

      {/* Paginación de puntos si hay más de 1 meta */}
      {metasActivas.length > 1 && (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6, marginTop: 10 }}>
          {metasActivas.map((m, idx) => (
            <button
              key={m.id || idx}
              onClick={() => setSlideIndex(idx)}
              title={`Ir a ${m.nombre}`}
              style={{
                width: idx === safeIndex ? 18 : 6,
                height: 6,
                borderRadius: 3,
                background: idx === safeIndex ? "var(--ink)" : "var(--line)",
                border: "none",
                padding: 0,
                cursor: "pointer",
                transition: "all 0.25s ease",
              }}
            />
          ))}
        </div>
      )}

      {/* Fila de MiniStats en cuadrícula inferior idéntica a Nivel de endeudamiento */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: currentMeta.fechaObjetivo ? "repeat(4, 1fr)" : "repeat(3, 1fr)",
          gap: 6,
          borderTop: "1px solid var(--line-soft)",
          marginTop: 20,
          paddingTop: 16,
          textAlign: "left",
        }}
      >
        <MiniStat
          icon={PiggyBank}
          label="Aportado"
          value={formatMoney(aportado)}
          color="var(--sage)"
          compact
        />
        <MiniStat
          icon={Target}
          label="Objetivo"
          value={formatMoney(objetivo)}
          color="var(--ink)"
          compact
        />
        <MiniStat
          icon={TrendingUp}
          label={pct >= 100 ? "Completado" : "Faltante"}
          value={pct >= 100 ? "$0.00" : formatMoney(faltan)}
          color={pct >= 100 ? "var(--sage)" : "var(--stamp)"}
          compact
        />
        {currentMeta.fechaObjetivo && (
          <MiniStat
            icon={Calendar}
            label="Meta fecha"
            value={badgeFecha ? badgeFecha.texto : formatDateDisplay(currentMeta.fechaObjetivo)}
            color={badgeFecha?.color || "var(--ink-soft)"}
            compact
          />
        )}
      </div>
    </div>
  );
}

function DolarCard() {
  const [rates, setRates] = useState({ USD: null, EUR: null });
  const [updatedAt, setUpdatedAt] = useState(null);
  const [status, setStatus] = useState("loading"); // loading | ok | error
  const [cache, setCache] = useState(undefined);

  const DOCE_HORAS_MS = 12 * 60 * 60 * 1000;

  useEffect(() => {
    const unsub = watchTipoCambioCache(setCache, () => {});
    return () => unsub();
  }, []);

  const fetchRates = async () => {
    setStatus("loading");
    try {
      const [resUsd, resEur] = await Promise.all([
        fetch("https://open.er-api.com/v6/latest/USD"),
        fetch("https://open.er-api.com/v6/latest/EUR"),
      ]);
      if (!resUsd.ok || !resEur.ok) throw new Error("Respuesta no válida");
      const [dataUsd, dataEur] = await Promise.all([resUsd.json(), resEur.json()]);
      const dopUsd = dataUsd?.rates?.DOP;
      const dopEur = dataEur?.rates?.DOP;
      if (!Number.isFinite(dopUsd) || !Number.isFinite(dopEur)) throw new Error("No se encontró la tasa DOP");
      const nuevasTasas = { USD: dopUsd, EUR: dopEur };
      setRates(nuevasTasas);
      setUpdatedAt(new Date());
      setStatus("ok");
      saveTipoCambioCache(nuevasTasas);
    } catch (err) {
      setStatus(rates.USD != null ? "ok" : "error");
    }
  };

  // Usa la caché de Firestore al entrar; solo consulta la API de nuevo si no hay
  // caché o si tiene más de 12 horas. El botón de refrescar siempre fuerza la consulta.
  useEffect(() => {
    if (cache === undefined) return; // aún cargando
    if (cache && cache.rates) {
      setRates(cache.rates);
      setStatus("ok");
      const fechaCache = cache.fetchedAt?.toDate ? cache.fetchedAt.toDate() : null;
      if (fechaCache) setUpdatedAt(fechaCache);
      const desactualizada = fechaCache ? Date.now() - fechaCache.getTime() > DOCE_HORAS_MS : true;
      if (desactualizada) fetchRates();
    } else {
      fetchRates();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cache]);

  return (
    <div
      className="despensa-dashboard-card"
      style={{
        padding: "1.35rem",
        height: "100%",
        minHeight: 165,
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <DollarSign size={16} style={{ color: "var(--ink-soft)" }} />
          <span className="despensa-tab-font" style={{ fontSize: 14, fontWeight: 600 }}>Dólar y Euro (RD$)</span>
        </div>
        <button
          onClick={fetchRates}
          title="Actualizar tipo de cambio"
          disabled={status === "loading"}
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: 26,
            height: 26,
            border: "1px solid var(--line)",
            borderRadius: 6,
            background: "var(--paper)",
            color: "var(--ink-soft)",
            cursor: status === "loading" ? "default" : "pointer",
          }}
        >
          <RefreshCw size={13} style={{ animation: status === "loading" ? "spin 0.9s linear infinite" : "none" }} />
        </button>
      </div>

      {status === "error" ? (
        <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: "var(--ink-soft)", padding: "10px 0" }}>
          <AlertTriangle size={15} />
          No se pudo obtener el tipo de cambio ahora.
        </div>
      ) : status === "loading" && rates.USD == null ? (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, alignItems: "center" }}>
          <div style={{ background: "var(--paper)", borderRadius: 8, padding: "8px 10px", border: "1px solid var(--line-soft)" }}>
            <div style={{ fontSize: 11, color: "var(--ink-soft)", marginBottom: 6 }}>Dólar (USD)</div>
            <Skeleton width="60%" height={26} borderRadius={5} />
          </div>
          <div style={{ background: "var(--paper)", borderRadius: 8, padding: "8px 10px", border: "1px solid var(--line-soft)" }}>
            <div style={{ fontSize: 11, color: "var(--ink-soft)", marginBottom: 6 }}>Euro (EUR)</div>
            <Skeleton width="60%" height={26} borderRadius={5} />
          </div>
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, alignItems: "center" }}>
          <div style={{ background: "var(--paper)", borderRadius: 8, padding: "10px 12px", border: "1px solid var(--line-soft)" }}>
            <div style={{ fontSize: 11, color: "var(--ink-soft)", marginBottom: 2 }}>Dólar (USD)</div>
            <div style={{ display: "flex", alignItems: "baseline", gap: 4 }}>
              <span className="despensa-mono" style={{ fontSize: 22, fontWeight: 700, color: "var(--sage)" }}>
                {rates.USD != null ? rates.USD.toFixed(2) : "—"}
              </span>
              <span style={{ fontSize: 11, color: "var(--ink-soft)" }}>DOP</span>
            </div>
          </div>
          <div style={{ background: "var(--paper)", borderRadius: 8, padding: "10px 12px", border: "1px solid var(--line-soft)" }}>
            <div style={{ fontSize: 11, color: "var(--ink-soft)", marginBottom: 2 }}>Euro (EUR)</div>
            <div style={{ display: "flex", alignItems: "baseline", gap: 4 }}>
              <span className="despensa-mono" style={{ fontSize: 22, fontWeight: 700, color: "var(--sage)" }}>
                {rates.EUR != null ? rates.EUR.toFixed(2) : "—"}
              </span>
              <span style={{ fontSize: 11, color: "var(--ink-soft)" }}>DOP</span>
            </div>
          </div>
        </div>
      )}

      <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginTop: 10 }}>
        {status === "loading" && !updatedAt ? (
          <Skeleton width={140} height={11} borderRadius={3} />
        ) : updatedAt ? (
          `Actualizado ${updatedAt.toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" })} · Mercado de divisas`
        ) : (
          "Consultando tasas de cambio…"
        )}
      </div>
      <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}

const FALLBACK_BENCHMARKS = {
  AAPL: { price: 236.4, change: 0.52 },
  GOOGL: { price: 178.9, change: -0.28 },
  META: { price: 588.2, change: 1.15 },
  MSFT: { price: 426.1, change: 0.42 },
  NVDA: { price: 139.8, change: 2.3 },
  TSLA: { price: 247.5, change: -0.75 },
  AMZN: { price: 186.2, change: 0.8 },
  NFLX: { price: 712.5, change: -0.4 },
};

async function fetchQuoteFinnhub(symbol, token) {
  try {
    let res = await fetch(`https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(symbol)}&token=${token}`);
    let data = await res.json().catch(() => ({}));
    if (res.status === 429 || (data?.error && String(data.error).toLowerCase().includes("too many requests"))) {
      // Finnhub burst backoff: esperar 1.2s y reintentar una vez
      await new Promise((r) => setTimeout(r, 1200));
      res = await fetch(`https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(symbol)}&token=${token}`);
      data = await res.json().catch(() => ({}));
    }
    if (!res.ok || data.error) {
      return [symbol, null, data.error || `HTTP ${res.status}`];
    }
    if (data.c == null || data.c === 0) {
      return [symbol, null, "sin datos"];
    }
    return [symbol, { price: data.c, change: data.dp }, null];
  } catch (err) {
    return [symbol, null, err.message || String(err)];
  }
}

function StocksCard({ cuentas = [], onNavigate }) {
  const [acciones, setAcciones] = useState([]);
  const [config, setConfig] = useState(undefined);
  const [cache, setCache] = useState(undefined);
  const [prices, setPrices] = useState({});
  const [loadingPrices, setLoadingPrices] = useState(false);
  const [showConfig, setShowConfig] = useState(false);
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [newSymbol, setNewSymbol] = useState("");
  const [newNombre, setNewNombre] = useState("");
  const [addError, setAddError] = useState(null);
  const [accionSeleccionada, setAccionSeleccionada] = useState(null);
  const [cantidadCompra, setCantidadCompra] = useState("1");
  const [precioCompraUSD, setPrecioCompraUSD] = useState("");
  const [cuentaInversionId, setCuentaInversionId] = useState("");
  const [fechaCompra, setFechaCompra] = useState(() => new Date().toISOString().slice(0, 10));
  const [guardandoCompra, setGuardandoCompra] = useState(false);
  const [errorCompra, setErrorCompra] = useState(null);
  const [compraRegistrada, setCompraRegistrada] = useState(null);
  const lastFetchRef = useRef(0);
  const isFetchingRef = useRef(false);

  const cuentasInversion = useMemo(
    () => (cuentas || []).filter((c) => ["Inversión", "Corretaje"].includes(c.tipo)),
    [cuentas]
  );

  // Tipo de cambio USD→RD$ ya cacheado por el widget de Dólar — se
  // reutiliza aquí para mostrar el valor de cada acción también en pesos,
  // sin disparar una consulta nueva.
  const [tipoCambioUSD, setTipoCambioUSD] = useState(null);
  useEffect(() => {
    const unsub = watchTipoCambioCache((c) => {
      if (c?.rates?.USD) setTipoCambioUSD(c.rates.USD);
    }, () => {});
    return () => unsub();
  }, []);
  const [updatedAt, setUpdatedAt] = useState(null);
  const [fetchError, setFetchError] = useState(null);

  useEffect(() => {
    const unsubA = watchAcciones(setAcciones, () => {});
    const unsubC = watchAccionesConfig(setConfig, () => {});
    const unsubP = watchAccionesPrecios(setCache, () => {});
    return () => {
      unsubA();
      unsubC();
      unsubP();
    };
  }, []);

  const apiKey = config?.apiKey;

  const fetchPrices = async (isManual = false) => {
    if (!apiKey || acciones.length === 0) return;
    if (isFetchingRef.current) return;
    // Evitar spam de peticiones automáticas seguidas (mínimo 4 minutos entre consultas automáticas)
    if (!isManual && Date.now() - lastFetchRef.current < 4 * 60 * 1000) {
      return;
    }
    lastFetchRef.current = Date.now();
    isFetchingRef.current = true;
    setLoadingPrices(true);
    setFetchError(null);

    try {
      const results = [];
      // Consulta secuencial espaciada para evitar bloqueo por ráfaga (burst rate-limit) en Finnhub
      for (let i = 0; i < acciones.length; i++) {
        const a = acciones[i];
        if (i > 0) {
          await new Promise((r) => setTimeout(r, 320));
        }
        const item = await fetchQuoteFinnhub(a.symbol, apiKey);
        results.push(item);
      }

      const nuevosPrecios = { ...(cache?.prices || {}), ...prices };
      let exitoCount = 0;
      for (const [sym, val] of results) {
        if (val != null) {
          nuevosPrecios[sym] = val;
          exitoCount++;
        } else if (!nuevosPrecios[sym] && FALLBACK_BENCHMARKS[sym]) {
          nuevosPrecios[sym] = FALLBACK_BENCHMARKS[sym];
          exitoCount++;
        }
      }

      const algunExito = exitoCount > 0;
      const errores = results.filter(([, val]) => val == null).map(([sym, , err]) => `${sym}: ${err}`);

      if (algunExito) {
        setPrices(nuevosPrecios);
        setUpdatedAt(new Date());
        const symbolsOrdenados = acciones.map((a) => a.symbol).sort();
        saveAccionesPrecios(nuevosPrecios, symbolsOrdenados).catch(() => {});
      }

      if (errores.length > 0) {
        const tieneRateLimit = errores.some((e) => e.toLowerCase().includes("too many requests") || e.includes("429"));
        if (tieneRateLimit) {
          setFetchError("Finnhub tiene un límite temporal de consultas en su plan gratis. Se muestran los últimos precios disponibles.");
        } else if (!algunExito) {
          setFetchError(`No se pudieron obtener precios (${errores[0]}). Revisa tu clave API en finnhub.io.`);
        } else {
          setFetchError(`Algunas acciones no se pudieron actualizar (${errores.join(", ")}).`);
        }
        // Registrar con advertencia no fatal
        console.warn("Acciones: aviso de obtención de precios Finnhub", errores);
      }
    } finally {
      isFetchingRef.current = false;
      setLoadingPrices(false);
    }
  };

  // Al cargar la caché de Firestore, la usamos directo sin volver a llamar la API.
  // Solo se consulta la API de nuevo si la lista de símbolos cambió (agregaste/quitaste
  // una empresa) o si el usuario le da clic manual a "Actualizar".
  const symbolsKey = acciones.map((a) => a.symbol).sort().join(",");
  const DOCE_HORAS_MS = 12 * 60 * 60 * 1000;

  useEffect(() => {
    if (cache === undefined) return; // aún cargando
    const symbolsActuales = acciones.map((a) => a.symbol).sort();
    if (cache && cache.prices) {
      const symbolsCacheados = cache.symbols || [];
      const mismosSimbolos =
        symbolsActuales.length === symbolsCacheados.length &&
        symbolsActuales.every((s, i) => s === symbolsCacheados[i]);
      setPrices(cache.prices);
      const fechaCache = cache.fetchedAt?.toDate ? cache.fetchedAt.toDate() : null;
      if (fechaCache) setUpdatedAt(fechaCache);
      const desactualizada = fechaCache ? Date.now() - fechaCache.getTime() > DOCE_HORAS_MS : true;
      if ((!mismosSimbolos || desactualizada) && apiKey && acciones.length > 0) {
        fetchPrices(false);
      }
    } else if (apiKey && acciones.length > 0) {
      fetchPrices(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cache, apiKey, symbolsKey]);


  const handleSaveKey = async () => {
    if (!apiKeyInput.trim()) return;
    await saveAccionesConfig(apiKeyInput.trim());
    setShowConfig(false);
  };

  const handleAddAccion = async () => {
    const symbol = newSymbol.trim().toUpperCase();
    if (!symbol) {
      setAddError("Escribe un símbolo, ej. AAPL");
      return;
    }
    setAddError(null);
    await addAccion({ symbol, nombre: newNombre.trim() });
    setNewSymbol("");
    setNewNombre("");
  };

  const abrirModalAccion = (a) => {
    const p = prices[a.symbol];
    setAccionSeleccionada(a);
    setCantidadCompra("1");
    setPrecioCompraUSD(p?.price != null ? String(Number(p.price).toFixed(2)) : "");
    setCuentaInversionId(cuentasInversion[0]?.id || "");
    setFechaCompra(new Date().toISOString().slice(0, 10));
    setErrorCompra(null);
    setCompraRegistrada(null);
  };

  const handleRegistrarCompraAccion = async () => {
    if (!accionSeleccionada) return;
    const qty = parseFloat(cantidadCompra);
    const priceUSD = parseFloat(precioCompraUSD);
    if (!Number.isFinite(qty) || qty <= 0) {
      setErrorCompra("Ingresa una cantidad válida mayor a 0.");
      return;
    }
    if (!Number.isFinite(priceUSD) || priceUSD <= 0) {
      setErrorCompra("Ingresa un precio válido en USD mayor a 0.");
      return;
    }
    const totalUSD = qty * priceUSD;
    const totalRD = tipoCambioUSD ? Math.round(totalUSD * tipoCambioUSD * 100) / 100 : Math.round(totalUSD * 100) / 100;
    const cuentaObj = cuentasInversion.find((c) => c.id === cuentaInversionId) || null;
    const categoriaMov = cuentaObj?.tipo === "Corretaje" ? "Corretaje" : "Inversión";

    setGuardandoCompra(true);
    setErrorCompra(null);
    try {
      await addMovimiento({
        type: cuentaObj ? categoriaMov : "Gasto",
        category: categoriaMov,
        amount: totalRD,
        description: `Compra ${qty} acc. ${accionSeleccionada.symbol}${accionSeleccionada.nombre ? ` (${accionSeleccionada.nombre})` : ""} @ US$${priceUSD.toFixed(2)}`,
        date: fechaCompra || new Date().toISOString().slice(0, 10),
        metodoPago: "Transferencia",
        cuentaId: cuentaObj?.id || null,
        cuentaNombre: cuentaObj?.nombre || "",
        entidadId: cuentaObj?.entidadId || null,
        entidadName: cuentaObj?.entidadName || "",
      });
      setCompraRegistrada({
        symbol: accionSeleccionada.symbol,
        qty,
        totalUSD,
        totalRD,
        tieneCuenta: !!cuentaObj,
      });
    } catch (err) {
      setErrorCompra(err?.message || "No se pudo registrar la compra.");
    } finally {
      setGuardandoCompra(false);
    }
  };

  return (
    <div className="despensa-dashboard-card" style={{ padding: "1.35rem", height: "100%" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <LineChart size={16} style={{ color: "var(--ink-soft)" }} />
          <span className="despensa-tab-font" style={{ fontSize: 14, fontWeight: 600 }}>Acciones</span>
          {updatedAt && (
            <span style={{ fontSize: 10, color: "var(--ink-soft)" }}>
              · actualizado {updatedAt.toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" })}
            </span>
          )}
        </div>
        <div style={{ display: "flex", gap: 6 }}>
          {apiKey && acciones.length > 0 && (
            <button
              onClick={() => fetchPrices(true)}
              title="Actualizar"
              disabled={loadingPrices}
              style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 26, height: 26, border: "1px solid var(--line)", borderRadius: 6, background: "var(--paper)", color: "var(--ink-soft)", cursor: loadingPrices ? "default" : "pointer" }}
            >
              <RefreshCw size={13} style={{ animation: loadingPrices ? "spin 0.9s linear infinite" : "none" }} />
            </button>
          )}
          <button
            onClick={() => {
              setApiKeyInput(apiKey || "");
              setShowConfig((s) => !s);
            }}
            title="Configurar clave de API"
            style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 26, height: 26, border: "1px solid var(--line)", borderRadius: 6, background: "var(--paper)", color: "var(--ink-soft)", cursor: "pointer" }}
          >
            <Settings size={13} />
          </button>
        </div>
      </div>

      {showConfig && (
        <div style={{ background: "var(--paper)", border: "1px solid var(--line)", borderRadius: 8, padding: 12, marginBottom: 14, fontSize: 12.5 }}>
          <div style={{ marginBottom: 8, color: "var(--ink-soft)", lineHeight: 1.5 }}>
            Necesitas una clave gratuita de{" "}
            <a href="https://finnhub.io/register" target="_blank" rel="noreferrer" style={{ color: "var(--sage)" }}>
              finnhub.io/register
            </a>{" "}
            (plan gratis, sin tarjeta). Cópiala desde tu dashboard y pégala aquí.
          </div>
          <div style={{ display: "flex", gap: 6, marginBottom: apiKey ? 14 : 0 }}>
            <input
              value={apiKeyInput}
              onChange={(e) => setApiKeyInput(e.target.value)}
              placeholder="Tu API key de Finnhub"
              style={{ flex: 1, padding: "7px 10px", border: "1px solid var(--line)", borderRadius: 7, fontSize: 12.5 }}
            />
            <button onClick={handleSaveKey} style={{ padding: "7px 14px", fontSize: 12.5, fontWeight: 500, background: "var(--sage)", color: "#fff", border: "none", borderRadius: 7, cursor: "pointer" }}>
              Guardar
            </button>
          </div>

          {apiKey && (
            <>
              <div style={{ borderTop: "1px solid var(--line)", paddingTop: 12, display: "flex", gap: 6 }}>
                <input
                  value={newSymbol}
                  onChange={(e) => setNewSymbol(e.target.value)}
                  placeholder="Símbolo, ej. AAPL"
                  onKeyDown={(e) => e.key === "Enter" && handleAddAccion()}
                  style={{ width: 100, padding: "7px 10px", border: "1px solid var(--line)", borderRadius: 7, fontSize: 12.5 }}
                />
                <input
                  value={newNombre}
                  onChange={(e) => setNewNombre(e.target.value)}
                  placeholder="Nombre (opcional), ej. Apple"
                  onKeyDown={(e) => e.key === "Enter" && handleAddAccion()}
                  style={{ flex: 1, padding: "7px 10px", border: "1px solid var(--line)", borderRadius: 7, fontSize: 12.5 }}
                />
                <button onClick={handleAddAccion} style={{ display: "flex", alignItems: "center", gap: 4, padding: "7px 12px", fontSize: 12.5, fontWeight: 500, background: "var(--ink)", color: "var(--paper)", border: "none", borderRadius: 7, cursor: "pointer" }}>
                  <Plus size={13} /> Agregar
                </button>
              </div>
              {addError && <div style={{ fontSize: 11.5, color: "var(--stamp)", marginTop: 8 }}>{addError}</div>}
            </>
          )}
        </div>
      )}

      {!apiKey ? (
        <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: "var(--ink-soft)", padding: "8px 0" }}>
          <AlertTriangle size={15} />
          Configura tu clave de Finnhub (ícono de engranaje arriba) para ver precios de acciones.
        </div>
      ) : acciones.length === 0 ? (
        <div style={{ fontSize: 12.5, color: "var(--ink-soft)", padding: "8px 0" }}>
          Todavía no agregaste ninguna empresa. Haz clic en el engranaje arriba para agregar una por su símbolo
          bursátil, ej. <span className="despensa-mono">AAPL</span> para Apple.
        </div>
      ) : (
        <>
          {fetchError && (
            <div style={{ display: "flex", alignItems: "flex-start", gap: 6, fontSize: 11.5, color: "var(--stamp)", background: "var(--stamp-bg)", borderRadius: 8, padding: "8px 10px", marginBottom: 10 }}>
              <AlertTriangle size={13} style={{ flexShrink: 0, marginTop: 1 }} />
              {fetchError}
            </div>
          )}
          <div className="despensa-acciones-row despensa-scroll-x" style={{ paddingBottom: 4 }}>
            {acciones.map((a) => {
            const p = prices[a.symbol];
            const up = p && p.change >= 0;
            return (
              <div
                key={a.id}
                role="button"
                tabIndex={0}
                onClick={() => abrirModalAccion(a)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    abrirModalAccion(a);
                  }
                }}
                title={`Clic para comprar o invertir en ${a.symbol}${a.nombre ? ` (${a.nombre})` : ""}`}
                className="despensa-acciones-card"
                style={{
                  position: "relative",
                  padding: "10px 10px 8px",
                  background: "var(--paper)",
                  borderRadius: 8,
                  border: "1px solid var(--line-soft)",
                  cursor: "pointer",
                  transition: "border-color 0.15s ease, box-shadow 0.15s ease, transform 0.12s ease",
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.borderColor = "var(--sage)";
                  e.currentTarget.style.boxShadow = "0 4px 12px rgba(0,0,0,0.08)";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.borderColor = "var(--line-soft)";
                  e.currentTarget.style.boxShadow = "none";
                }}
              >
                <button
                  onClick={async (e) => {
                    e.stopPropagation();
                    if (await confirm("¿Quitar esta acción de tu lista de seguimiento?")) deleteAccion(a.id);
                  }}
                  title="Quitar"
                  style={{ position: "absolute", top: 4, right: 4, display: "flex", alignItems: "center", justifyContent: "center", width: 18, height: 18, background: "transparent", color: "var(--ink-soft)", border: "none", cursor: "pointer" }}
                >
                  <X size={11} />
                </button>
                <div className="despensa-mono" style={{ fontSize: 12.5, fontWeight: 700, paddingRight: 16, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{a.symbol}</div>
                {a.nombre && (
                  <div style={{ fontSize: 10, color: "var(--ink-soft)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {a.nombre}
                  </div>
                )}
                {p && p.price != null ? (
                  <>
                    <div className="despensa-mono" style={{ fontSize: 15, fontWeight: 700, marginTop: 6, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>${p.price.toFixed(2)}</div>
                    {tipoCambioUSD && (
                      <div className="despensa-mono" style={{ fontSize: 10, color: "var(--ink-soft)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        RD${(p.price * tipoCambioUSD).toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </div>
                    )}
                    <div className="despensa-acciones-footer">
                      <div style={{ display: "flex", alignItems: "center", gap: 3, fontSize: 10.5, color: up ? "var(--sage)" : "var(--stamp)", whiteSpace: "nowrap" }}>
                        {up ? <TrendingUp size={10} /> : <TrendingDown size={10} />}
                        {p.change != null ? `${p.change.toFixed(2)}%` : ""}
                      </div>
                      <span className="despensa-acciones-buy">
                        Comprar <ExternalLink size={9} />
                      </span>
                    </div>
                  </>
                ) : (
                  <div className="despensa-acciones-footer" style={{ marginTop: 6 }}>
                    <span style={{ fontSize: 11, color: "var(--ink-soft)" }}>{loadingPrices ? "…" : "—"}</span>
                    <span className="despensa-acciones-buy">
                      Comprar <ExternalLink size={9} />
                    </span>
                  </div>
                )}
              </div>
            );
          })}
          </div>
        </>
      )}

      {accionSeleccionada && (() => {
        const symUpper = (accionSeleccionada.symbol || "").toUpperCase();
        const symLower = symUpper.toLowerCase();
        const pActual = prices[accionSeleccionada.symbol];
        const qtyNum = parseFloat(cantidadCompra) || 0;
        const priceNum = parseFloat(precioCompraUSD) || 0;
        const totalEstUSD = qtyNum > 0 && priceNum > 0 ? qtyNum * priceNum : 0;
        const totalEstRD = tipoCambioUSD && totalEstUSD > 0 ? totalEstUSD * tipoCambioUSD : null;
        const plataformasCompra = [
          { nombre: "eToro", desc: `Operar ${symUpper} en eToro`, url: `https://www.etoro.com/markets/${symLower}` },
          { nombre: "Robinhood", desc: `Ver y comprar ${symUpper}`, url: `https://robinhood.com/stocks/${symUpper}` },
          { nombre: "Hapi", desc: "Invertir desde LatAm / RD", url: "https://app.hapi.trade/" },
          { nombre: "Interactive Brokers", desc: "Portal de órdenes IBKR", url: "https://portal.interactivebrokers.com/" },
          { nombre: "Yahoo Finance", desc: `Cotización y gráfica ${symUpper}`, url: `https://finance.yahoo.com/quote/${symUpper}` },
        ];

        const modalNode = (
          <div
            onClick={() => !guardandoCompra && setAccionSeleccionada(null)}
            style={{
              position: "fixed",
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              width: "100vw",
              height: "100dvh",
              background: "rgba(0,0,0,0.55)",
              backdropFilter: "blur(3px)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              zIndex: 9999,
              padding: "12px",
              boxSizing: "border-box",
              overflowY: "auto",
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                background: "var(--card)",
                border: "1px solid var(--line)",
                borderRadius: 14,
                width: "100%",
                maxWidth: 460,
                maxHeight: "calc(100dvh - 24px)",
                margin: "auto",
                overflowY: "auto",
                padding: "16px",
                boxSizing: "border-box",
                boxShadow: "0 20px 30px rgba(0,0,0,0.28)",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, marginBottom: 14 }}>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span className="despensa-mono" style={{ fontSize: 18, fontWeight: 700, color: "var(--ink)" }}>{symUpper}</span>
                    {pActual?.price != null && (
                      <span className="despensa-mono" style={{ fontSize: 13, fontWeight: 700, color: "var(--sage)", background: "var(--sage-bg)", padding: "2px 8px", borderRadius: 6 }}>
                        US${pActual.price.toFixed(2)}
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: 12, color: "var(--ink-soft)", marginTop: 2 }}>
                    {accionSeleccionada.nombre || "Acción bursátil"}
                    {tipoCambioUSD && pActual?.price != null && ` · ≈ RD$${(pActual.price * tipoCambioUSD).toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setAccionSeleccionada(null)}
                  disabled={guardandoCompra}
                  style={{ background: "transparent", border: "none", color: "var(--ink-soft)", cursor: "pointer", padding: 4 }}
                  title="Cerrar"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Opción 1: Redirigir a comprar en bróker */}
              <div style={{ marginBottom: 16 }}>
                <div style={{ fontSize: 11.5, fontWeight: 700, color: "var(--ink)", marginBottom: 8, textTransform: "uppercase", letterSpacing: "0.03em" }}>
                  Comprar en plataforma / bróker
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 8 }}>
                  {plataformasCompra.map((plat) => (
                    <a
                      key={plat.nombre}
                      href={plat.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                        padding: "9px 11px",
                        borderRadius: 8,
                        background: "var(--paper)",
                        border: "1px solid var(--line)",
                        color: "var(--ink)",
                        textDecoration: "none",
                        fontSize: 12,
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 600 }}>{plat.nombre}</div>
                        <div style={{ fontSize: 10, color: "var(--ink-soft)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                          {plat.desc}
                        </div>
                      </div>
                      <ExternalLink size={13} style={{ color: "var(--sage)", flexShrink: 0 }} />
                    </a>
                  ))}
                </div>
              </div>

              {/* Opción 2: Registrar compra en el módulo Inversión */}
              <div style={{ borderTop: "1px solid var(--line-soft)", paddingTop: 14 }}>
                <div style={{ fontSize: 11.5, fontWeight: 700, color: "var(--ink)", marginBottom: 8, textTransform: "uppercase", letterSpacing: "0.03em" }}>
                  Registrar compra en tu portafolio
                </div>

                {compraRegistrada ? (
                  <div style={{ background: "var(--sage-bg)", border: "1px solid var(--sage)", borderRadius: 10, padding: 12 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 700, color: "var(--sage)", marginBottom: 4 }}>
                      <CheckCircle2 size={16} /> Compra registrada ({compraRegistrada.qty} acc. {compraRegistrada.symbol})
                    </div>
                    <div style={{ fontSize: 12, color: "var(--ink)", marginBottom: 10 }}>
                      Monto registrado: <strong className="despensa-mono">{tipoCambioUSD ? `RD$${compraRegistrada.totalRD.toLocaleString("es", { minimumFractionDigits: 2 })}` : `US$${compraRegistrada.totalUSD.toFixed(2)}`}</strong>
                      {compraRegistrada.tieneCuenta ? " en tu cuenta de inversión." : " en tus movimientos."}
                    </div>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      {onNavigate && (
                        <button
                          type="button"
                          onClick={() => {
                            setAccionSeleccionada(null);
                            onNavigate("inversion");
                          }}
                          style={{ padding: "7px 14px", borderRadius: 8, border: "none", background: "var(--sage)", color: "#fff", fontSize: 12, fontWeight: 600, cursor: "pointer" }}
                        >
                          Ir a Inversión
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setAccionSeleccionada(null)}
                        style={{ padding: "7px 14px", borderRadius: 8, border: "1px solid var(--line)", background: "var(--card)", color: "var(--ink)", fontSize: 12, cursor: "pointer" }}
                      >
                        Cerrar
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 8 }}>
                      <div style={{ minWidth: 0 }}>
                        <label style={{ display: "block", fontSize: 10.5, color: "var(--ink-soft)", marginBottom: 4 }}>Cantidad</label>
                        <input
                          type="number"
                          step="0.0001"
                          min="0"
                          value={cantidadCompra}
                          onChange={(e) => setCantidadCompra(e.target.value)}
                          className="despensa-mono"
                          style={{ width: "100%", minWidth: 0, boxSizing: "border-box", padding: "7px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
                        />
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <label style={{ display: "block", fontSize: 10.5, color: "var(--ink-soft)", marginBottom: 4 }}>Precio (US$)</label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={precioCompraUSD}
                          onChange={(e) => setPrecioCompraUSD(e.target.value)}
                          placeholder="0.00"
                          className="despensa-mono"
                          style={{ width: "100%", minWidth: 0, boxSizing: "border-box", padding: "7px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
                        />
                      </div>
                    </div>

                    <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 10 }}>
                      <div style={{ minWidth: 0 }}>
                        <label style={{ display: "block", fontSize: 10.5, color: "var(--ink-soft)", marginBottom: 4 }}>Cuenta de inversión</label>
                        <select
                          value={cuentaInversionId}
                          onChange={(e) => setCuentaInversionId(e.target.value)}
                          style={{ width: "100%", minWidth: 0, boxSizing: "border-box", padding: "7px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 12.5, background: "var(--card)" }}
                        >
                          <option value="">Sin cuenta específica</option>
                          {cuentasInversion.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.nombre} ({c.tipo})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <label style={{ display: "block", fontSize: 10.5, color: "var(--ink-soft)", marginBottom: 4 }}>Fecha</label>
                        <input
                          type="date"
                          value={fechaCompra}
                          onChange={(e) => setFechaCompra(e.target.value)}
                          className="despensa-mono"
                          style={{ width: "100%", minWidth: 0, boxSizing: "border-box", padding: "7px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 12.5 }}
                        />
                      </div>
                    </div>

                    {totalEstUSD > 0 && (
                      <div style={{ fontSize: 12, color: "var(--ink-soft)", background: "var(--paper)", padding: "8px 10px", borderRadius: 8, marginBottom: 10, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <span>Total estimado:</span>
                        <span className="despensa-mono" style={{ fontWeight: 700, color: "var(--ink)" }}>
                          US${totalEstUSD.toFixed(2)}
                          {totalEstRD != null && ` · RD$${totalEstRD.toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                        </span>
                      </div>
                    )}

                    {cuentasInversion.length === 0 && onNavigate && (
                      <div style={{ fontSize: 11, color: "var(--ink-soft)", marginBottom: 10 }}>
                        Tip: Puedes crear una cuenta de tipo <strong style={{ color: "var(--ink)" }}>Inversión</strong> o <strong style={{ color: "var(--ink)" }}>Corretaje</strong> en{" "}
                        <button
                          type="button"
                          onClick={() => {
                            setAccionSeleccionada(null);
                            onNavigate("cuentas");
                          }}
                          style={{ background: "none", border: "none", padding: 0, color: "var(--sage)", fontWeight: 600, textDecoration: "underline", cursor: "pointer", fontSize: 11 }}
                        >
                          Cuentas
                        </button>{" "}
                        para llevar el saldo de tu portafolio.
                      </div>
                    )}

                    {errorCompra && (
                      <div style={{ fontSize: 11.5, color: "var(--stamp)", marginBottom: 8 }}>{errorCompra}</div>
                    )}

                    <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
                      <button
                        type="button"
                        onClick={() => setAccionSeleccionada(null)}
                        disabled={guardandoCompra}
                        style={{ padding: "8px 14px", borderRadius: 8, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink-soft)", fontSize: 12.5, cursor: "pointer" }}
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        onClick={handleRegistrarCompraAccion}
                        disabled={guardandoCompra}
                        style={{ padding: "8px 16px", borderRadius: 8, border: "none", background: "var(--sage)", color: "#fff", fontSize: 12.5, fontWeight: 600, cursor: guardandoCompra ? "not-allowed" : "pointer" }}
                      >
                        {guardandoCompra ? "Registrando…" : "Registrar compra en Inversión"}
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        );
        return typeof document !== "undefined" ? createPortal(modalNode, document.body) : modalNode;
      })()}

      <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}

function formatearNumeroTarjetaCuenta(cuenta) {
  const raw = String(cuenta?.numeroCuenta || "").trim();
  const digits = raw.replace(/\D/g, "");
  if (digits.length >= 4) {
    return `•••• ${digits.slice(-4)}`;
  }
  if (raw) return raw;
  const nombreDigits = String(cuenta?.nombre || "").replace(/\D/g, "");
  if (nombreDigits.length >= 4) {
    return `•••• ${nombreDigits.slice(-4)}`;
  }
  return "Cuenta registrada";
}

function DisponibleCuentasCard({
  cuentas = [],
  movimientos = [],
  prestamos = [],
  tarjetas = [],
  fuentesIngreso = [],
  categoriasGasto = [],
  presupuesto = {},
  presupuestoYear,
  contratos = [],
  eventos = [],
  checklistTodos = {},
  estrategiaDeudas = {},
  tipoCambio = null,
  diasCobro = [15, 30],
  onNavigate,
}) {
  const [slideIndex, setSlideIndex] = useState(0);
  const [dragX, setDragX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [verTodosCompromisos, setVerTodosCompromisos] = useState(false);
  const [pagoRapido, setPagoRapido] = useState({});
  const dragRef = useRef({ active: false, startX: 0, startY: 0, locked: null, moved: false });

  useEffect(() => {
    const unsub = watchPagoRapido(setPagoRapido, () => setPagoRapido({}));
    return () => unsub && unsub();
  }, []);

  const cuentasOrdenadas = useMemo(() => ordenarCuentas(cuentas), [cuentas]);

  const saldosPorCuenta = useMemo(
    () => calcularSaldosCuentas(cuentasOrdenadas, movimientos, prestamos),
    [cuentasOrdenadas, movimientos, prestamos]
  );

  const periodoChecklistActual = useMemo(
    () => periodoActualConfigurado(diasCobro),
    [diasCobro]
  );

  const compromisosChecklist = useMemo(() => {
    const periodo = periodoChecklistActual;
    const pKey = `${periodo.year}-${periodo.month}-${periodo.quincena}`;
    const checklistPeriodo = checklistTodos?.[pKey] || {};
    const itemsPeriodo = generarItemsPeriodo({
      periodo,
      categoriasGasto,
      presupuesto: !presupuestoYear || periodo.year === presupuestoYear ? presupuesto : {},
      prestamos,
      tarjetas,
      contratos,
      eventos,
      presupuestoYear: presupuestoYear || periodo.year,
      movimientos,
      estrategiaDeudas,
      tipoCambio,
      pagoRapido,
      fuentesIngreso,
      checklist: checklistPeriodo,
      diasCobro,
    });

    const principalId = cuentasOrdenadas[0]?.id || null;
    const pendientes = [];
    let total = 0;

    for (const it of itemsPeriodo) {
      const saved = checklistPeriodo?.items?.[it.key];
      const pagado =
        it.bloqueadoPagado ||
        it.pagadoPorMovimiento ||
        (saved?.pagado !== undefined ? Boolean(saved.pagado) : Boolean(it.completadoEnCalendario));
      if (pagado) continue;

      const metodo = saved?.metodoPago || it.metodoDefault || "";
      if (metodo === "Descuento Nómina" || metodo === "Tarjeta de crédito") continue;
      if (saved?.cuentaOrigenId && principalId && saved.cuentaOrigenId !== principalId) continue;

      const montoBase = Number(it.monto) || 0;
      const montoPendiente = it.esConsumoGradual
        ? Math.max(montoBase - (Number(it.gastadoReal) || 0), 0)
        : montoBase;
      if (montoPendiente <= 0) continue;

      total += montoPendiente;
      pendientes.push({
        key: it.key,
        nombre: it.nombre,
        monto: montoPendiente,
        metodo: metodo || "Por asignar",
        esEfectivo: metodo === "Efectivo",
        esEvento: Boolean(it.esEvento),
        fechaEvento: it.fechaEvento || null,
        esPrestamo: Boolean(it.esPrestamo),
        esTarjeta: Boolean(it.esTarjeta),
      });
    }

    pendientes.sort((a, b) => b.monto - a.monto);
    return {
      periodo,
      total,
      items: pendientes,
    };
  }, [
    periodoChecklistActual,
    checklistTodos,
    categoriasGasto,
    presupuesto,
    presupuestoYear,
    prestamos,
    tarjetas,
    contratos,
    eventos,
    movimientos,
    estrategiaDeudas,
    tipoCambio,
    pagoRapido,
    fuentesIngreso,
    diasCobro,
    cuentasOrdenadas,
  ]);

  const prestamosPorCuenta = useMemo(() => {
    const map = {};
    for (const c of cuentasOrdenadas) {
      const vinculados = [];
      for (const p of prestamos || []) {
        if (!p || p.estado === "Pagado" || esMicrocreditoPrestamo(p)) continue;
        if (p.cuentaDestinoId === c.id || prestamoApuntaACuenta(p, c)) {
          vinculados.push(tituloPrestamo(p, { incluirPrefijo: false }));
        }
      }
      if (vinculados.length > 0) {
        map[c.id] = vinculados;
      }
    }
    return map;
  }, [cuentasOrdenadas, prestamos]);

  const totalDisponible = useMemo(
    () => cuentasOrdenadas.reduce((s, c) => s + (saldosPorCuenta[c.id]?.saldoDisponible || 0), 0),
    [cuentasOrdenadas, saldosPorCuenta]
  );

  const totalCuentas = cuentasOrdenadas.length;
  const safeIndex = totalCuentas > 0 ? Math.min(slideIndex, totalCuentas - 1) : 0;
  const primeraCuentaId = cuentasOrdenadas[0]?.id || "";

  useEffect(() => {
    setSlideIndex(0);
  }, [primeraCuentaId]);

  const prevSlide = () => {
    if (totalCuentas <= 1) return;
    setSlideIndex((prev) => (prev > 0 ? prev - 1 : totalCuentas - 1));
  };

  const nextSlide = () => {
    if (totalCuentas <= 1) return;
    setSlideIndex((prev) => (prev < totalCuentas - 1 ? prev + 1 : 0));
  };

  const handlePointerDown = (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      locked: null,
      moved: false,
    };
    setIsDragging(false);
  };

  const handlePointerMove = (e) => {
    const st = dragRef.current;
    if (!st.active) return;
    const dx = e.clientX - st.startX;
    const dy = e.clientY - st.startY;
    if (!st.locked) {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      if (Math.abs(dx) >= Math.abs(dy)) {
        st.locked = "x";
        setIsDragging(true);
        try {
          e.currentTarget.setPointerCapture?.(e.pointerId);
        } catch {}
      } else {
        st.locked = "y";
        st.active = false;
        return;
      }
    }
    if (st.locked === "x") {
      e.preventDefault();
      st.moved = true;
      setDragX(totalCuentas <= 1 ? dx * 0.25 : dx);
    }
  };

  const finishDrag = (e) => {
    const st = dragRef.current;
    if (!st.active && st.locked !== "x") return;
    st.active = false;
    setIsDragging(false);
    if (st.locked === "x") {
      try {
        e.currentTarget.releasePointerCapture?.(e.pointerId);
      } catch {}
    }
    if (!st.moved) {
      setDragX(0);
      return;
    }
    if (totalCuentas > 1) {
      if (dragX <= -45) {
        nextSlide();
      } else if (dragX >= 45) {
        prevSlide();
      }
    }
    setDragX(0);
  };

  return (
    <div
      className="despensa-dashboard-card"
      style={{
        padding: "1.35rem",
        position: "relative",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        gap: 12,
      }}
    >
      {/* Cabecera */}
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10 }}>
        <div style={{ minWidth: 0 }}>
          <div className="despensa-tab-font" style={{ fontSize: 14, fontWeight: 600, color: "var(--ink)" }}>
            Disponible en cuentas
          </div>
          <div style={{ fontSize: 11.5, color: "var(--ink-soft)", marginTop: 2 }}>
            Total:{" "}
            <strong
              className="despensa-mono"
              style={{
                color: totalDisponible > 0 ? "var(--sage)" : totalDisponible < 0 ? "var(--stamp)" : "var(--ink)",
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {formatMoney(totalDisponible)}
            </strong>
          </div>
        </div>

        {onNavigate && (
          <button
            type="button"
            onClick={() => onNavigate("cuentas")}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
              fontSize: 11.5,
              fontWeight: 500,
              color: "var(--ink-soft)",
              background: "var(--paper)",
              border: "1px solid var(--line)",
              borderRadius: 6,
              padding: "4px 9px",
              cursor: "pointer",
              whiteSpace: "nowrap",
              flexShrink: 0,
            }}
          >
            Ver cuentas <ArrowRight size={11} />
          </button>
        )}
      </div>

      {totalCuentas === 0 ? (
        <div
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            textAlign: "center",
            gap: 12,
            background: "var(--paper)",
            border: "1px dashed var(--line)",
            borderRadius: 12,
            padding: "20px 16px",
            fontSize: 12.5,
            color: "var(--ink-soft)",
          }}
        >
          <CreditCard size={28} style={{ color: "var(--ink-soft)", opacity: 0.7 }} />
          <div>Aún no has registrado cuentas bancarias (como Banco Popular) para ver tu disponible aquí.</div>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate("cuentas")}
              style={{
                padding: "7px 14px",
                borderRadius: 8,
                border: "none",
                background: "var(--sage)",
                color: "#fff",
                fontSize: 12,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Agregar cuenta
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Visor de carrusel horizontal tipo tarjeta bancaria */}
          <div
            role="region"
            aria-label="Tarjetas de cuentas bancarias disponibles"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight") nextSlide();
              if (e.key === "ArrowLeft") prevSlide();
            }}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={finishDrag}
            onPointerCancel={finishDrag}
            style={{
              overflow: "hidden",
              borderRadius: 16,
              touchAction: "pan-y",
              userSelect: "none",
              cursor: totalCuentas > 1 ? (isDragging ? "grabbing" : "grab") : "pointer",
              outline: "none",
            }}
          >
            <div
              style={{
                display: "flex",
                transform: `translate3d(calc(-${safeIndex * 100}% + ${dragX}px), 0, 0)`,
                transition: isDragging ? "none" : "transform 260ms cubic-bezier(0.16, 1, 0.3, 1)",
                willChange: "transform",
              }}
            >
              {cuentasOrdenadas.map((c, idxCuenta) => {
                const esPrincipal = idxCuenta === 0;
                const desglose = saldosPorCuenta[c.id] || {
                  saldoInicial: Number(c.saldoInicial) || 0,
                  creditos: 0,
                  debitos: 0,
                  saldoDisponible: Number(c.saldoInicial) || 0,
                };
                const prestamosVinculados = prestamosPorCuenta[c.id] || [];
                const huboMovimientos = desglose.creditos > 0 || desglose.debitos > 0;
                const tema = obtenerTemaBanco(c);
                const numeroCorto = formatearNumeroTarjetaCuenta(c);
                const tieneCompromisosPrincipal = esPrincipal && compromisosChecklist.total > 0;
                const librePrincipal = desglose.saldoDisponible - compromisosChecklist.total;

                return (
                  <div
                    key={c.id}
                    style={{
                      flex: "0 0 100%",
                      minWidth: "100%",
                      boxSizing: "border-box",
                    }}
                  >
                    <div
                      onClick={() => {
                        if (!dragRef.current.moved && onNavigate) {
                          onNavigate("cuentas");
                        }
                      }}
                      style={{
                        position: "relative",
                        overflow: "hidden",
                        borderRadius: 16,
                        padding: "16px 18px",
                        minHeight: 192,
                        background: tema.bg,
                        border: `1px solid ${tema.border}`,
                        color: tema.text,
                        display: "flex",
                        flexDirection: "column",
                        justifyContent: "space-between",
                        gap: 12,
                        boxShadow: "0 10px 24px rgba(0, 0, 0, 0.25)",
                      }}
                    >
                      {/* Ondas geométricas sutiles estilo tarjeta */}
                      <div
                        aria-hidden="true"
                        style={{
                          position: "absolute",
                          top: -42,
                          right: -36,
                          width: 160,
                          height: 160,
                          borderRadius: "50%",
                          background: tema.pattern,
                          pointerEvents: "none",
                        }}
                      />
                      <div
                        aria-hidden="true"
                        style={{
                          position: "absolute",
                          bottom: -54,
                          right: 24,
                          width: 130,
                          height: 130,
                          borderRadius: "50%",
                          border: `16px solid ${tema.pattern}`,
                          pointerEvents: "none",
                        }}
                      />

                      {/* Fila superior: Banco + Principal + Chip */}
                      <div style={{ position: "relative", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                            <span style={{ fontSize: 11.5, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                              {c.entidadName || tema.nombre}
                            </span>
                            {esPrincipal && (
                              <span
                                style={{
                                  fontSize: 9.5,
                                  fontWeight: 700,
                                  padding: "1px 6px",
                                  borderRadius: 6,
                                  background: "rgba(255,255,255,0.22)",
                                  border: "1px solid rgba(255,255,255,0.35)",
                                  color: tema.text,
                                  letterSpacing: "0.04em",
                                  textTransform: "uppercase",
                                }}
                              >
                                Principal
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: 11, color: tema.subtext, marginTop: 1 }}>
                            Cuenta de {c.tipo || "Ahorro"}
                          </div>
                        </div>

                        {/* Chip EMV */}
                        <div
                          aria-hidden="true"
                          style={{
                            width: 34,
                            height: 24,
                            borderRadius: 5,
                            background: "linear-gradient(135deg, rgba(255,255,255,0.48) 0%, rgba(255,255,255,0.18) 100%)",
                            border: "1px solid rgba(255,255,255,0.45)",
                            flexShrink: 0,
                          }}
                        />
                      </div>

                      {/* Fila central: Monto disponible + comprometido si es cuenta principal */}
                      <div style={{ position: "relative" }}>
                        <div style={{ fontSize: 11, color: tema.subtext, fontWeight: 500 }}>
                          Saldo disponible
                        </div>
                        <div
                          className="despensa-mono"
                          style={{
                            fontSize: 27,
                            fontWeight: 800,
                            letterSpacing: "-0.02em",
                            fontVariantNumeric: "tabular-nums",
                            lineHeight: 1.15,
                            marginTop: 2,
                          }}
                        >
                          {formatMoney(desglose.saldoDisponible)}
                          <AumentoPctInline
                            actual={desglose.saldoDisponible}
                            anterior={c.balanceAnterior}
                            prefijo="$"
                            color={tema.accent || "#fff"}
                          />
                        </div>
                        {huboMovimientos && (
                          <div className="despensa-mono" style={{ fontSize: 11, color: tema.subtext, marginTop: 4, fontVariantNumeric: "tabular-nums" }}>
                            {desglose.creditos > 0 ? `+${formatMoney(desglose.creditos)}` : ""}
                            {desglose.creditos > 0 && desglose.debitos > 0 ? " · " : ""}
                            {desglose.debitos > 0 ? `-${formatMoney(desglose.debitos)}` : ""}
                          </div>
                        )}
                        {tieneCompromisosPrincipal && (
                          <div
                            style={{
                              marginTop: 8,
                              padding: "6px 9px",
                              borderRadius: 9,
                              background: "rgba(0, 0, 0, 0.24)",
                              border: "1px solid rgba(255, 255, 255, 0.2)",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: 8,
                              flexWrap: "wrap",
                            }}
                          >
                            <div>
                              <div style={{ fontSize: 9.5, color: tema.subtext, textTransform: "uppercase", letterSpacing: "0.04em" }}>
                                Comprometido (Checklist)
                              </div>
                              <div className="despensa-mono" style={{ fontSize: 12.5, fontWeight: 700, color: "#fde68a", fontVariantNumeric: "tabular-nums" }}>
                                -{formatMoney(compromisosChecklist.total)}
                              </div>
                            </div>
                            <div style={{ textAlign: "right" }}>
                              <div style={{ fontSize: 9.5, color: tema.subtext, textTransform: "uppercase", letterSpacing: "0.04em" }}>
                                {librePrincipal >= 0 ? "Libre real" : "Faltante"}
                              </div>
                              <div
                                className="despensa-mono"
                                style={{
                                  fontSize: 12.5,
                                  fontWeight: 800,
                                  color: librePrincipal >= 0 ? "#a7f3d0" : "#fecaca",
                                  fontVariantNumeric: "tabular-nums",
                                }}
                              >
                                {formatMoney(librePrincipal)}
                              </div>
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Fila inferior: Nombre de cuenta / número / préstamo destino */}
                      <div style={{ position: "relative", display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 10 }}>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 12.5, fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                            {c.nombre}
                          </div>
                          <div className="despensa-mono" style={{ fontSize: 11, color: tema.subtext, letterSpacing: "0.06em", marginTop: 1 }}>
                            {numeroCorto}
                          </div>
                        </div>

                        {prestamosVinculados.length > 0 && (
                          <div
                            className="despensa-mono"
                            style={{
                              fontSize: 10.5,
                              fontWeight: 700,
                              color: tema.accent,
                              whiteSpace: "nowrap",
                              flexShrink: 0,
                            }}
                          >
                            Destino {prestamosVinculados.join(", ")}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Controles del slide inferior */}
          {totalCuentas > 1 ? (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <button
                type="button"
                onClick={prevSlide}
                aria-label="Cuenta anterior"
                title="Cuenta anterior"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  width: 32,
                  height: 32,
                  borderRadius: 8,
                  border: "1px solid var(--line)",
                  background: "var(--paper)",
                  color: "var(--ink)",
                  cursor: "pointer",
                  flexShrink: 0,
                }}
              >
                <ChevronLeftIcon size={15} />
              </button>

              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 5, minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
                  {cuentasOrdenadas.map((c, idx) => {
                    const activa = idx === safeIndex;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setSlideIndex(idx)}
                        aria-label={`Ver cuenta ${c.nombre}`}
                        title={c.nombre}
                        style={{
                          width: activa ? 18 : 7,
                          height: 7,
                          borderRadius: 999,
                          border: "none",
                          padding: 0,
                          background: activa ? "var(--sage)" : "var(--line)",
                          cursor: "pointer",
                          transition: "width 180ms ease, background-color 180ms ease",
                        }}
                      />
                    );
                  })}
                </div>
                <div className="despensa-mono" style={{ fontSize: 10.5, color: "var(--ink-soft)", fontVariantNumeric: "tabular-nums" }}>
                  {safeIndex + 1} / {totalCuentas} · Desliza para cambiar
                </div>
              </div>

              <button
                type="button"
                onClick={nextSlide}
                aria-label="Siguiente cuenta"
                title="Siguiente cuenta"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  width: 32,
                  height: 32,
                  borderRadius: 8,
                  border: "1px solid var(--line)",
                  background: "var(--paper)",
                  color: "var(--ink)",
                  cursor: "pointer",
                  flexShrink: 0,
                }}
              >
                <ChevronRightIcon size={15} />
              </button>
            </div>
          ) : (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 11, color: "var(--ink-soft)" }}>
              <span>1 cuenta vinculada</span>
              {onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate("cuentas")}
                  style={{
                    background: "transparent",
                    border: "none",
                    padding: 0,
                    fontSize: 11,
                    fontWeight: 600,
                    color: "var(--sage)",
                    cursor: "pointer",
                  }}
                >
                  Administrar →
                </button>
              )}
            </div>
          )}

          {/* Desglose de dinero comprometido desde la cuenta principal según el checklist */}
          {safeIndex === 0 && compromisosChecklist.items.length > 0 && (
            <div
              style={{
                background: "var(--paper)",
                border: "1px solid var(--line-soft)",
                borderRadius: 10,
                padding: "9px 11px",
                display: "flex",
                flexDirection: "column",
                gap: 6,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: "var(--ink)" }}>
                  Comprometido en checklist ({compromisosChecklist.periodo.quincena === "Q1" ? "1ra" : "2da"} quincena {MESES[compromisosChecklist.periodo.month - 1]})
                </div>
                {onNavigate && (
                  <button
                    type="button"
                    onClick={() => onNavigate("checklist-pagos")}
                    style={{
                      background: "transparent",
                      border: "none",
                      padding: 0,
                      fontSize: 11,
                      fontWeight: 600,
                      color: "var(--sage)",
                      cursor: "pointer",
                      whiteSpace: "nowrap",
                    }}
                  >
                    Ver checklist →
                  </button>
                )}
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                {(verTodosCompromisos ? compromisosChecklist.items : compromisosChecklist.items.slice(0, 4)).map((itComp) => (
                  <div
                    key={itComp.key}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                      fontSize: 11.5,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                      <span
                        style={{
                          fontSize: 9.5,
                          fontWeight: 600,
                          padding: "1px 5px",
                          borderRadius: 4,
                          background: itComp.esEfectivo ? "var(--amber-bg)" : "var(--card)",
                          color: itComp.esEfectivo ? "var(--amber)" : "var(--ink-soft)",
                          border: "1px solid var(--line-soft)",
                          flexShrink: 0,
                        }}
                      >
                        {itComp.metodo}
                      </span>
                      <span
                        style={{
                          color: "var(--ink)",
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                      >
                        {itComp.nombre}
                      </span>
                    </div>
                    <span className="despensa-mono" style={{ fontWeight: 600, color: "var(--stamp)", flexShrink: 0, fontVariantNumeric: "tabular-nums" }}>
                      {formatMoney(itComp.monto)}
                    </span>
                  </div>
                ))}
              </div>

              {compromisosChecklist.items.length > 4 && (
                <button
                  type="button"
                  onClick={() => setVerTodosCompromisos((prev) => !prev)}
                  style={{
                    alignSelf: "flex-start",
                    background: "transparent",
                    border: "none",
                    padding: 0,
                    fontSize: 11,
                    fontWeight: 600,
                    color: "var(--ink-soft)",
                    cursor: "pointer",
                    marginTop: 1,
                  }}
                >
                  {verTodosCompromisos
                    ? "Mostrar menos"
                    : `Ver ${compromisosChecklist.items.length - 4} más (${compromisosChecklist.items.length} pendientes)`}
                </button>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

const SECTION_IDS_DEFAULT = [
  "disponibleCuentas",
  "balancesBancoPopular",
  "endeudamiento",
  "fondoEmergencia",
  "capacidadAhorro",
  "salud",
  "habitos",
  "estadoServicios",
  "metas",
  "clima",
  "gastoMes",
  "gastoCategoria",
  "acciones",
  "dolar",
  "inflacion",
  "combustible",
  "platoSugerido",
];

export const MODULOS_INFO = {
  disponibleCuentas: {
    nombre: "Disponible en cuentas",
    descripcion: "Monto disponible en cada cuenta bancaria o de destino (ej. Banco Popular).",
    icon: Wallet,
    categoria: "KPIs",
  },
  balancesBancoPopular: {
    nombre: "Balances Banco Popular",
    descripcion: "Saldos capturados de cuentas, tarjeta y préstamo, con fecha de corte.",
    icon: Landmark,
    categoria: "Cuentas",
  },
  endeudamiento: {
    nombre: "Nivel de endeudamiento",
    descripcion: "Cuotas de préstamos y tarjetas frente a tus ingresos.",
    icon: AlertTriangle,
    categoria: "KPIs",
  },
  fondoEmergencia: {
    nombre: "Fondo de emergencia",
    descripcion: "Meses de cobertura de gastos cubiertos por ahorro.",
    icon: Shield,
    categoria: "KPIs",
  },
  capacidadAhorro: {
    nombre: "Capacidad de ahorro",
    descripcion: "Porcentaje y remanente mensual disponible para ahorrar.",
    icon: PiggyBank,
    categoria: "KPIs",
  },
  metas: {
    nombre: "Metas activas",
    descripcion: "Carrusel de metas con progreso circular e ícono temático.",
    icon: Target,
    categoria: "Ahorro",
  },
  clima: {
    nombre: "Clima en Santiago",
    descripcion: "Pronóstico y temperatura en tiempo real en RD.",
    icon: Cloud,
    categoria: "Servicios",
  },
  dolar: {
    nombre: "Dólar y Euro (RD$)",
    descripcion: "Tasas oficiales de cambio actualizadas frente al DOP.",
    icon: DollarSign,
    categoria: "Mercado",
  },
  gastoMes: {
    nombre: "Gasto por Mes",
    descripcion: "Histórico y evolución mensual con selector de año.",
    icon: TrendingUp,
    categoria: "Gráficos",
  },
  gastoCategoria: {
    nombre: "Gastos por categoría",
    descripcion: "Distribución de gastos del mes actual por categoría.",
    icon: PieChartIcon,
    categoria: "Gráficos",
  },
  inflacion: {
    nombre: "Inflación en RD",
    descripcion: "Variación interanual del IPC (Banco Mundial / BCRD).",
    icon: TrendingUp,
    categoria: "Mercado",
  },
  combustible: {
    nombre: "Combustible (RD)",
    descripcion: "Precios oficiales semanales de gasolina MICM y galones.",
    icon: Fuel,
    categoria: "Mercado",
  },
  platoSugerido: {
    nombre: "Plato sugerido según despensa",
    descripcion: "Receta recomendada según los ingredientes que tienes.",
    icon: UtensilsCrossed,
    categoria: "Cocina",
  },
  salud: {
    nombre: "Salud y Chequeos",
    descripcion: "Próximos estudios, analíticas, salud bucal, indicadores y médicos.",
    icon: Stethoscope,
    categoria: "Bienestar",
  },
  habitos: {
    nombre: "Hábitos de hoy",
    descripcion: "Oración, consumo de agua, lectura y rachas diarias.",
    icon: HeartPulse,
    categoria: "Bienestar",
  },
  estadoServicios: {
    nombre: "Estado de servicios",
    descripcion: "Estatus de agua, internet, plan móvil y luz (al día, pendiente o vencido).",
    icon: ShieldCheck,
    categoria: "Servicios",
  },
  acciones: {
    nombre: "Acciones e Inversiones",
    descripcion: "Panel horizontal a lo largo con cotizaciones bursátiles.",
    icon: LineChart,
    categoria: "Mercado",
  },
};

function normalizarOrden(savedOrder) {
  if (!Array.isArray(savedOrder) || savedOrder.length === 0) {
    return SECTION_IDS_DEFAULT;
  }
  if (savedOrder.includes("kpis") || savedOrder.includes("gastos")) {
    const result = [];
    for (const id of savedOrder) {
      if (id === "kpis") {
        if (!result.includes("endeudamiento")) result.push("endeudamiento");
        if (!result.includes("fondoEmergencia")) result.push("fondoEmergencia");
        if (!result.includes("capacidadAhorro")) result.push("capacidadAhorro");
      } else if (id === "gastos") {
        if (!result.includes("gastoMes")) result.push("gastoMes");
        if (!result.includes("gastoCategoria")) result.push("gastoCategoria");
      } else if (SECTION_IDS_DEFAULT.includes(id)) {
        if (!result.includes(id)) result.push(id);
      }
    }
    for (const id of SECTION_IDS_DEFAULT) {
      if (!result.includes(id)) result.push(id);
    }
    return result;
  }
  return savedOrder.filter((id) => SECTION_IDS_DEFAULT.includes(id));
}

const RECETAS_DESTACADAS = [
  {
    id: "tortilla-patatas",
    titulo: "Tortilla de Patatas Tradicional",
    descripcion: "Esponjosa y dorada. Un clásico súper económico que aprovecha ingredientes básicos de tu despensa.",
    tiempo: "25 min",
    dificultad: "Fácil",
    tipoComida: "Almuerzo o Cena",
    terminoBusqueda: "Tortilla de patatas",
    fallbackImg: "https://images.unsplash.com/photo-1598515214211-89d3c73ae83b?w=600&auto=format&fit=crop&q=80",
    ingredientes: ["Huevos", "Papas", "Cebolla", "Aceite"],
    pasos: [
      "Pela las papas y córtalas en rodajas finas.",
      "Sofríe las papas y la cebolla en sartén con aceite a fuego medio hasta que estén tiernas.",
      "Bate los huevos con un toque de sal e integra las papas escurridas.",
      "Cuaja en la sartén durante 3-4 minutos por cada lado.",
    ],
  },
  {
    id: "arroz-salteado",
    titulo: "Arroz Salteado con Huevos y Vegetales",
    descripcion: "Salteado express estilo wok, ideal para aprovechar arroz cocido y vegetales frescos.",
    tiempo: "15 min",
    dificultad: "Muy fácil",
    tipoComida: "Almuerzo",
    terminoBusqueda: "Arroz frito",
    fallbackImg: "https://images.unsplash.com/photo-1603133872878-684f208fb84b?w=600&auto=format&fit=crop&q=80",
    ingredientes: ["Arroz", "Huevos", "Ajo", "Aceite", "Vegetales"],
    pasos: [
      "Calienta aceite en una sartén o wok a fuego vivo.",
      "Saltea ajo y vegetales picados durante 3 minutos.",
      "Agrega el arroz cocido y remueve enérgicamente.",
      "Haz espacio en el centro, casca los huevos, revuelve hasta que cuajen e integra todo.",
    ],
  },
  {
    id: "pasta-ajillo",
    titulo: "Pasta al Ajillo con Aceite de Oliva",
    descripcion: "Auténtica delicia de pocos ingredientes: ajo dorado, aceite de oliva virgen y pasta al dente.",
    tiempo: "15 min",
    dificultad: "Fácil",
    tipoComida: "Cena",
    terminoBusqueda: "Spaghetti aglio e olio",
    fallbackImg: "https://images.unsplash.com/photo-1621996346565-e3d5d62816da?w=600&auto=format&fit=crop&q=80",
    ingredientes: ["Pasta", "Ajo", "Aceite", "Sal"],
    pasos: [
      "Hierve la pasta en agua con sal hasta que quede al dente.",
      "En una sartén dora láminas de ajo en abundante aceite a fuego bajo.",
      "Añade un par de cucharadas de agua de cocción de la pasta para ligar la salsa.",
      "Integra la pasta escurrida en el aceite aromatizado y sirve de inmediato.",
    ],
  },
  {
    id: "shakshuka-tomate",
    titulo: "Shakshuka de Tomate y Huevos Pochados",
    descripcion: "Salsa espesa y aromática de tomates maduros con huevos tiernos listos para mojar pan.",
    tiempo: "20 min",
    dificultad: "Fácil",
    tipoComida: "Desayuno o Cena",
    terminoBusqueda: "Shakshuka",
    fallbackImg: "https://images.unsplash.com/photo-1590301157890-4810ed352733?w=600&auto=format&fit=crop&q=80",
    ingredientes: ["Huevos", "Tomates", "Cebolla", "Aceite", "Ajo"],
    pasos: [
      "Sofríe cebolla y ajo picado en aceite.",
      "Agrega tomates picados con una pizca de sal y cocina hasta lograr una salsa espesa.",
      "Haz huecos en la salsa y rompe los huevos dentro.",
      "Tapa la sartén a fuego bajo por 4 minutos hasta que la clara cuaje y la yema quede cremosa.",
    ],
  },
  {
    id: "mangu-dominicano",
    titulo: "Mangú con Cebollitas Salteadas",
    descripcion: "Clásico dominicano: plátano verde majado suave con mantequilla y cebollitas al vinagre.",
    tiempo: "20 min",
    dificultad: "Fácil",
    tipoComida: "Desayuno o Cena",
    terminoBusqueda: "Mangu",
    fallbackImg: "https://images.unsplash.com/photo-1525351484163-7529414344d8?w=600&auto=format&fit=crop&q=80",
    ingredientes: ["Plátanos", "Mantequilla", "Cebolla", "Huevos", "Aceite"],
    pasos: [
      "Pela los plátanos y hiérvelos en agua con sal hasta que estén tiernos.",
      "Maja los plátanos calientes con mantequilla y agua tibia de la cocción hasta que queden suaves.",
      "Saltea rodajas de cebolla en aceite con un chorrito de vinagre.",
      "Sirve el mangú cubierto con las cebollitas y acompáñalo con huevos o queso.",
    ],
  },
  {
    id: "pollo-salteado-verduras",
    titulo: "Pechuga de Pollo Salteada con Vegetales",
    descripcion: "Nutritivo y alto en proteínas. Trozos jugosos de pollo dorados con vegetales crujientes.",
    tiempo: "20 min",
    dificultad: "Media",
    tipoComida: "Almuerzo",
    terminoBusqueda: "Chicken stir fry",
    fallbackImg: "https://images.unsplash.com/photo-1604908176997-125f25cc6f3d?w=600&auto=format&fit=crop&q=80",
    ingredientes: ["Pollo", "Cebolla", "Vegetales", "Ajo", "Aceite"],
    pasos: [
      "Corta la pechuga en tiras medianas y salpimienta.",
      "Sella el pollo a fuego vivo en sartén con aceite hasta que dore.",
      "Agrega cebolla y vegetales y saltea durante 4 minutos para mantener textura crocante.",
      "Ajusta sal y pimienta y sirve caliente.",
    ],
  },
];

async function obtenerFotoWikipedia(termino) {
  try {
    const url = `https://es.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(termino)}&gsrlimit=1&prop=pageimages&pithumbsize=600&format=json&origin=*`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = await res.json();
    const pages = data?.query?.pages;
    if (pages) {
      const first = Object.values(pages)[0];
      if (first?.thumbnail?.source) return first.thumbnail.source;
    }
  } catch {}
  return null;
}

function PlatoSugeridoCard({ products = [], onNavigate }) {
  const [indice, setIndice] = useState(0);
  const [imagenUrl, setImagenUrl] = useState(null);
  const [cargandoImagen, setCargandoImagen] = useState(false);
  const [modalAbierto, setModalAbierto] = useState(false);

  const listaDespensaNombres = useMemo(() => {
    return (products || []).map((p) => (p.name || p.nombre || "").toLowerCase());
  }, [products]);

  const recetasOrdenadas = useMemo(() => {
    return RECETAS_DESTACADAS.map((receta) => {
      const matchCount = receta.ingredientes.filter((ing) =>
        listaDespensaNombres.some((pName) => pName.includes(ing.toLowerCase()) || ing.toLowerCase().includes(pName))
      ).length;
      return { ...receta, matchCount, total: receta.ingredientes.length };
    }).sort((a, b) => b.matchCount - a.matchCount);
  }, [listaDespensaNombres]);

  const recetaActual = recetasOrdenadas[indice % recetasOrdenadas.length] || RECETAS_DESTACADAS[0];

  useEffect(() => {
    let cancelado = false;
    setCargandoImagen(true);
    setImagenUrl(null);

    obtenerFotoWikipedia(recetaActual.terminoBusqueda || recetaActual.titulo).then((url) => {
      if (!cancelado) {
        setImagenUrl(url || recetaActual.fallbackImg);
        setCargandoImagen(false);
      }
    });

    return () => {
      cancelado = true;
    };
  }, [recetaActual]);

  const handleSiguiente = (e) => {
    e.stopPropagation();
    setIndice((prev) => (prev + 1) % recetasOrdenadas.length);
  };

  const tieneTodos = recetaActual.matchCount === recetaActual.total;

  return (
    <>
      <div
        onClick={() => setModalAbierto(true)}
        className="despensa-dashboard-card"
        style={{
          padding: "1.35rem",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          cursor: "pointer",
          transition: "transform 0.15s ease, border-color 0.15s ease",
          height: "100%",
          minHeight: 250,
          position: "relative",
          overflow: "hidden",
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.borderColor = "var(--sage)";
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.borderColor = "var(--line)";
        }}
      >
        {/* Cabecera */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <UtensilsCrossed size={16} style={{ color: "var(--sage)" }} />
            <span className="despensa-tab-font" style={{ fontSize: 14, fontWeight: 600 }}>Plato sugerido</span>
          </div>
          <button
            onClick={handleSiguiente}
            title="Sugerir otro plato"
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: 26,
              height: 26,
              border: "1px solid var(--line)",
              borderRadius: 6,
              background: "var(--paper)",
              color: "var(--ink-soft)",
              cursor: "pointer",
            }}
          >
            <RefreshCw size={13} />
          </button>
        </div>

        {/* Imagen del plato adaptada al diseño */}
        <div
          style={{
            position: "relative",
            width: "100%",
            height: 125,
            borderRadius: 8,
            overflow: "hidden",
            background: "var(--paper)",
            border: "1px solid var(--line-soft)",
            marginBottom: 10,
          }}
        >
          {cargandoImagen && !imagenUrl ? (
            <div
              style={{
                width: "100%",
                height: "100%",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                background: "var(--paper)",
                color: "var(--ink-soft)",
              }}
            >
              <RefreshCw size={18} style={{ animation: "spin 0.9s linear infinite" }} />
            </div>
          ) : (
            <img
              src={imagenUrl || recetaActual.fallbackImg}
              alt={recetaActual.titulo}
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                display: "block",
              }}
              onError={(e) => {
                e.target.src = recetaActual.fallbackImg;
              }}
            />
          )}

          {/* Gradiente sutil y etiquetas sobre la foto */}
          <div
            style={{
              position: "absolute",
              inset: 0,
              background: "linear-gradient(to top, rgba(0,0,0,0.7) 0%, rgba(0,0,0,0.1) 60%, transparent 100%)",
              display: "flex",
              alignItems: "flex-end",
              justifyContent: "space-between",
              padding: "6px 8px",
            }}
          >
            <span
              style={{
                fontSize: 10.5,
                fontWeight: 600,
                color: "#fff",
                background: "rgba(0,0,0,0.55)",
                backdropFilter: "blur(4px)",
                padding: "2px 6px",
                borderRadius: 4,
                display: "flex",
                alignItems: "center",
                gap: 4,
              }}
            >
              <Clock size={10} /> {recetaActual.tiempo}
            </span>
            <span
              style={{
                fontSize: 10.5,
                fontWeight: 600,
                color: "#fff",
                background: "rgba(0,0,0,0.55)",
                backdropFilter: "blur(4px)",
                padding: "2px 6px",
                borderRadius: 4,
              }}
            >
              {recetaActual.dificultad}
            </span>
          </div>
        </div>

        {/* Título y descripción */}
        <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
          <div>
            <div style={{ fontSize: 14.5, fontWeight: 700, color: "var(--ink)", lineHeight: 1.25, marginBottom: 4 }}>
              {recetaActual.titulo}
            </div>
            <p
              style={{
                fontSize: 11.5,
                color: "var(--ink-soft)",
                lineHeight: 1.4,
                margin: 0,
                display: "-webkit-box",
                WebkitLineClamp: 2,
                WebkitBoxOrient: "vertical",
                overflow: "hidden",
              }}
            >
              {recetaActual.descripcion}
            </p>
          </div>

          {/* Estado de ingredientes de despensa y botón */}
          <div style={{ marginTop: 8, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, flexWrap: "wrap" }}>
            <span
              style={{
                fontSize: 10.5,
                fontWeight: 600,
                color: tieneTodos ? "var(--sage)" : "var(--amber)",
                background: tieneTodos ? "var(--sage-bg)" : "var(--amber-bg)",
                border: tieneTodos ? "1px solid rgba(86,171,95,0.25)" : "1px solid rgba(201,154,63,0.25)",
                padding: "3px 7px",
                borderRadius: 5,
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
              }}
            >
              {tieneTodos ? <CheckCircle2 size={11} /> : <Sparkles size={11} />}
              {tieneTodos ? "Ingredientes listos en despensa" : `${recetaActual.matchCount}/${recetaActual.total} en despensa`}
            </span>

            <span
              style={{
                fontSize: 11,
                color: "var(--ink-soft)",
                display: "inline-flex",
                alignItems: "center",
                gap: 2,
                fontWeight: 500,
              }}
            >
              Ver receta →
            </span>
          </div>
        </div>
      </div>

      {/* Modal interactivo con receta completa */}
      {modalAbierto && (() => {
        const recipeModal = (
        <div
          onClick={() => setModalAbierto(false)}
          style={{
            position: "fixed",
            inset: 0,
            width: "100vw",
            height: "100dvh",
            background: "rgba(0, 0, 0, 0.65)",
            backdropFilter: "blur(4px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 9999,
            padding: 14,
            boxSizing: "border-box",
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: "var(--card)",
              border: "1px solid var(--line)",
              borderRadius: 14,
              width: "100%",
              maxWidth: 500,
              maxHeight: "calc(100dvh - 28px)",
              margin: "auto",
              overflowY: "auto",
              boxShadow: "0 20px 40px rgba(0,0,0,0.5)",
              display: "flex",
              flexDirection: "column",
            }}
          >
            {/* Cabecera del modal con foto */}
            <div style={{ position: "relative", height: 180, width: "100%", background: "var(--paper)" }}>
              <img
                src={imagenUrl || recetaActual.fallbackImg}
                alt={recetaActual.titulo}
                style={{ width: "100%", height: "100%", objectFit: "cover" }}
              />
              <button
                onClick={() => setModalAbierto(false)}
                style={{
                  position: "absolute",
                  top: 10,
                  right: 10,
                  width: 30,
                  height: 30,
                  borderRadius: "50%",
                  background: "rgba(0,0,0,0.65)",
                  color: "#fff",
                  border: "none",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: "pointer",
                }}
              >
                <X size={16} />
              </button>
              <div
                style={{
                  position: "absolute",
                  bottom: 0,
                  insetInline: 0,
                  padding: "10px 14px",
                  background: "linear-gradient(to top, rgba(0,0,0,0.85) 0%, transparent 100%)",
                }}
              >
                <div style={{ color: "#fff", fontSize: 18, fontWeight: 700 }}>{recetaActual.titulo}</div>
                <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
                  <span style={{ fontSize: 11, color: "#fff", opacity: 0.9 }}>⏱ {recetaActual.tiempo}</span>
                  <span style={{ fontSize: 11, color: "#fff", opacity: 0.9 }}>· {recetaActual.dificultad}</span>
                  <span style={{ fontSize: 11, color: "#fff", opacity: 0.9 }}>· {recetaActual.tipoComida}</span>
                </div>
              </div>
            </div>

            {/* Contenido del modal */}
            <div style={{ padding: "16px 18px", display: "flex", flexDirection: "column", gap: 16 }}>
              <p style={{ margin: 0, fontSize: 13, color: "var(--ink-soft)", lineHeight: 1.5 }}>
                {recetaActual.descripcion}
              </p>

              {/* Ingredientes */}
              <div>
                <div style={{ fontSize: 13, fontWeight: 700, color: "var(--ink)", marginBottom: 8, display: "flex", alignItems: "center", gap: 6 }}>
                  <ChefHat size={15} style={{ color: "var(--sage)" }} /> Ingredientes necesarios
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                  {recetaActual.ingredientes.map((ing) => {
                    const enDespensa = listaDespensaNombres.some((pName) => pName.includes(ing.toLowerCase()) || ing.toLowerCase().includes(pName));
                    return (
                      <div
                        key={ing}
                        style={{
                          fontSize: 12,
                          padding: "6px 8px",
                          borderRadius: 6,
                          background: enDespensa ? "var(--sage-bg)" : "var(--paper)",
                          border: enDespensa ? "1px solid rgba(86,171,95,0.25)" : "1px solid var(--line)",
                          color: enDespensa ? "var(--sage)" : "var(--ink)",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                        }}
                      >
                        <span>{ing}</span>
                        {enDespensa && <span style={{ fontSize: 10, fontWeight: 600 }}>En despensa ✓</span>}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Pasos de preparación */}
              <div>
                <div style={{ fontSize: 13, fontWeight: 700, color: "var(--ink)", marginBottom: 8 }}>
                  Pasos de preparación
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {recetaActual.pasos.map((paso, idx) => (
                    <div key={idx} style={{ display: "flex", gap: 8, fontSize: 12.5, lineHeight: 1.4, color: "var(--ink)" }}>
                      <span
                        style={{
                          width: 20,
                          height: 20,
                          borderRadius: "50%",
                          background: "var(--paper)",
                          border: "1px solid var(--line)",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          fontSize: 10.5,
                          fontWeight: 700,
                          color: "var(--sage)",
                          flexShrink: 0,
                          marginTop: 1,
                        }}
                      >
                        {idx + 1}
                      </span>
                      <span>{paso}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Botón de acción */}
              <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
                {onNavigate && (
                  <button
                    onClick={() => {
                      setModalAbierto(false);
                      onNavigate("compras");
                    }}
                    style={{
                      flex: 1,
                      padding: "9px 12px",
                      borderRadius: 8,
                      background: "var(--sage)",
                      color: "#fff",
                      border: "none",
                      fontSize: 12.5,
                      fontWeight: 600,
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 6,
                    }}
                  >
                    <UtensilsCrossed size={14} /> Ver en Despensa y Recetas
                  </button>
                )}
                <button
                  onClick={() => setModalAbierto(false)}
                  style={{
                    padding: "9px 16px",
                    borderRadius: 8,
                    background: "var(--paper)",
                    color: "var(--ink-soft)",
                    border: "1px solid var(--line)",
                    fontSize: 12.5,
                    cursor: "pointer",
                  }}
                >
                  Cerrar
                </button>
              </div>
            </div>
          </div>
        </div>
        );
        return typeof document !== "undefined" ? createPortal(recipeModal, document.body) : recipeModal;
      })()}
    </>
  );
}

function SortableCard({ id, isTwoCols = false, canMoveLeft = false, canMoveRight = false, onMoveStep, onToggleWidth, onRemove, children }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.45 : 1,
    position: "relative",
    display: "flex",
    flexDirection: "column",
    zIndex: isDragging ? 99 : 1,
    minWidth: 0,
    height: "100%",
  };

  return (
    <div ref={setNodeRef} style={style} className={isTwoCols ? "inicio-col-span-2" : ""}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "2px 2px",
          marginBottom: 4,
          color: "var(--ink-soft)",
          userSelect: "none",
        }}
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleWidth && onToggleWidth(id);
          }}
          title={isTwoCols ? "Reducir a 1 columna" : "Expandir a mitad de fila (2 columnas)"}
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: 22,
            height: 22,
            borderRadius: 5,
            border: "none",
            background: isTwoCols ? "var(--sage-bg)" : "transparent",
            color: isTwoCols ? "var(--sage)" : "var(--ink-soft)",
            cursor: "pointer",
            opacity: isTwoCols ? 0.9 : 0.45,
            transition: "all 0.15s ease",
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.opacity = "1";
            e.currentTarget.style.background = "var(--sage-bg)";
            e.currentTarget.style.color = "var(--sage)";
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.opacity = isTwoCols ? "0.9" : "0.45";
            e.currentTarget.style.background = isTwoCols ? "var(--sage-bg)" : "transparent";
            e.currentTarget.style.color = isTwoCols ? "var(--sage)" : "var(--ink-soft)";
          }}
        >
          <Columns2 size={12} />
        </button>

        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <button
            type="button"
            disabled={!canMoveLeft}
            onClick={(e) => {
              e.stopPropagation();
              onMoveStep && onMoveStep(id, -1);
            }}
            title="Mover antes"
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: 20,
              height: 20,
              borderRadius: 5,
              border: "none",
              background: "transparent",
              color: "var(--ink-soft)",
              cursor: canMoveLeft ? "pointer" : "default",
              opacity: canMoveLeft ? 0.45 : 0.15,
              transition: "opacity 0.15s ease, background 0.15s ease",
            }}
            onMouseEnter={(e) => {
              if (!canMoveLeft) return;
              e.currentTarget.style.opacity = "1";
              e.currentTarget.style.background = "var(--line-soft)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.opacity = canMoveLeft ? "0.45" : "0.15";
              e.currentTarget.style.background = "transparent";
            }}
          >
            <ChevronLeftIcon size={12} />
          </button>

          <div
            {...attributes}
            {...listeners}
            title="Arrastrar para mover este componente"
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: "4px 12px",
              cursor: isDragging ? "grabbing" : "grab",
              touchAction: "none",
              borderRadius: 6,
              opacity: 0.65,
              transition: "opacity 0.2s ease, background 0.15s ease",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.opacity = "1";
              e.currentTarget.style.background = "var(--line-soft)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.opacity = "0.65";
              e.currentTarget.style.background = "transparent";
            }}
          >
            <div
              style={{
                width: 34,
                height: 4,
                borderRadius: 2,
                background: "var(--line)",
                boxShadow: "0 1px 2px rgba(0,0,0,0.06)",
              }}
            />
          </div>

          <button
            type="button"
            disabled={!canMoveRight}
            onClick={(e) => {
              e.stopPropagation();
              onMoveStep && onMoveStep(id, 1);
            }}
            title="Mover después"
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: 20,
              height: 20,
              borderRadius: 5,
              border: "none",
              background: "transparent",
              color: "var(--ink-soft)",
              cursor: canMoveRight ? "pointer" : "default",
              opacity: canMoveRight ? 0.45 : 0.15,
              transition: "opacity 0.15s ease, background 0.15s ease",
            }}
            onMouseEnter={(e) => {
              if (!canMoveRight) return;
              e.currentTarget.style.opacity = "1";
              e.currentTarget.style.background = "var(--line-soft)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.opacity = canMoveRight ? "0.45" : "0.15";
              e.currentTarget.style.background = "transparent";
            }}
          >
            <ChevronRightIcon size={12} />
          </button>
        </div>

        <button
          onClick={(e) => {
            e.stopPropagation();
            onRemove && onRemove(id);
          }}
          title={`Quitar ${MODULOS_INFO[id]?.nombre || "este módulo"} del inicio`}
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: 22,
            height: 22,
            borderRadius: 5,
            border: "none",
            background: "transparent",
            color: "var(--ink-soft)",
            cursor: "pointer",
            opacity: 0.45,
            transition: "all 0.15s ease",
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.opacity = "1";
            e.currentTarget.style.background = "var(--stamp-bg)";
            e.currentTarget.style.color = "var(--stamp)";
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.opacity = "0.45";
            e.currentTarget.style.background = "transparent";
            e.currentTarget.style.color = "var(--ink-soft)";
          }}
        >
          <X size={13} />
        </button>
      </div>

      <div style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0, height: "100%" }}>
        {children}
      </div>
    </div>
  );
}

function PrayingHandsIcon({ size = 15, ...props }) {
  return (
    <svg width={size} height={size} viewBox="0 0 256 256" fill="currentColor" {...props}>
      <path d="M232.49,182.83l-37-37L158.79,24.62A17.77,17.77,0,0,0,128,18.56a17.77,17.77,0,0,0-30.79,6.06L60.46,145.88l-36.95,37a12,12,0,0,0,0,17L56.2,232.49a12,12,0,0,0,17,0l48.28-48.29a36,36,0,0,0,6.55-8.94,36,36,0,0,0,6.55,8.94l48.28,48.29a12,12,0,0,0,17,0l32.69-32.69A12,12,0,0,0,232.49,182.83Zm-165,44a4,4,0,0,1-5.66,0L29.17,194.15a4,4,0,0,1,0-5.66L44.68,173,83,211.32Zm48.29-48.28L88.68,205.66,50.34,167.32l16.48-16.49a3.92,3.92,0,0,0,1-1.67l37-122.22A9.78,9.78,0,0,1,124,29.78v129A27.81,27.81,0,0,1,115.8,178.55Zm16.2-19.8v-129a9.78,9.78,0,0,1,19.14-2.84l37,122.22a3.92,3.92,0,0,0,1,1.67l17.38,17.38-39.18,37.51L140.2,178.55A27.81,27.81,0,0,1,132,158.75Zm94.83,35.4-32.68,32.68a4,4,0,0,1-5.66,0L173,211.38l39.18-37.51,14.61,14.62A4,4,0,0,1,226.83,194.15Z" />
    </svg>
  );
}

const ICONOS_HABITO_INICIO = {
  check: Check,
  droplet: Droplet,
  salad: Salad,
  dumbbell: Dumbbell,
  moon: Moon,
  book: BookOpen,
  sun: Sun,
  prayingHands: PrayingHandsIcon,
  church: Church,
  heart: Heart,
  sparkles: Sparkles,
  coffee: Coffee,
  pill: Pill,
  piggyBank: PiggyBank,
};

function HabitosHoyCard({ habitos = [], habitosRegistro = [], onNavigate }) {
  const [creandoBase, setCreandoBase] = useState(false);
  const [togglingId, setTogglingId] = useState(null);
  const hoy = useMemo(() => new Date(), []);

  const habitosSalud = useMemo(() => {
    return (habitos || [])
      .filter((h) => h.categoria !== "Tarea")
      .sort((a, b) => (a.orden ?? 999999) - (b.orden ?? 999999));
  }, [habitos]);

  const fechasPorHabito = useMemo(() => {
    const map = {};
    for (const r of habitosRegistro || []) {
      if (!map[r.habitoId]) map[r.habitoId] = [];
      map[r.habitoId].push(r.fecha);
    }
    return map;
  }, [habitosRegistro]);

  const cumplidosHoy = useMemo(() => {
    return habitosSalud.filter((h) => {
      const p = periodoDeFecha(h.frecuencia || "Diario", hoy);
      return (fechasPorHabito[h.id] || []).includes(p);
    }).length;
  }, [habitosSalud, fechasPorHabito, hoy]);

  const rachaMax = useMemo(() => {
    let max = 0;
    for (const h of habitosSalud) {
      const r = calcularRachaHabito(fechasPorHabito[h.id] || [], h.frecuencia || "Diario", hoy);
      if (r > max) max = r;
    }
    return max;
  }, [habitosSalud, fechasPorHabito, hoy]);

  const crearHabitosBase = async () => {
    setCreandoBase(true);
    try {
      const base = [
        { nombre: "Oración", icono: "prayingHands", frecuencia: "Diario" },
        { nombre: "Consumo de agua", icono: "droplet", frecuencia: "Diario" },
        { nombre: "Lectura", icono: "book", frecuencia: "Diario" },
      ];
      for (const item of base) {
        await addHabito(item.nombre, item.icono, item.frecuencia, null, "Salud");
      }
    } finally {
      setCreandoBase(false);
    }
  };

  const handleToggle = async (h, periodoActual) => {
    setTogglingId(h.id);
    try {
      await toggleHabitoRegistro(h.id, periodoActual, h.nombre, h.categoria);
    } finally {
      setTogglingId(null);
    }
  };

  return (
    <div
      className="despensa-dashboard-card"
      style={{
        padding: "1.35rem",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
      }}
    >
      <div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <HeartPulse size={16} style={{ color: "var(--sage)" }} />
            <span className="despensa-tab-font" style={{ fontSize: 14, fontWeight: 600 }}>
              Hábitos de hoy
            </span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            {rachaMax > 0 && (
              <span
                className="despensa-mono"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 3,
                  fontSize: 11,
                  fontWeight: 700,
                  padding: "2px 7px",
                  borderRadius: 12,
                  background: "rgba(255,150,0,0.14)",
                  color: "#ff9600",
                }}
                title="Racha máxima"
              >
                <Flame size={11} /> {rachaMax}
              </span>
            )}
            <button
              type="button"
              onClick={() => onNavigate && onNavigate("habitos")}
              style={{
                padding: "3px 8px",
                fontSize: 11,
                border: "1px solid var(--line)",
                borderRadius: 6,
                background: "var(--paper)",
                color: "var(--ink-soft)",
                cursor: "pointer",
              }}
            >
              Ver todos
            </button>
          </div>
        </div>

        {habitosSalud.length === 0 ? (
          <div style={{ textAlign: "center", padding: "0.75rem 0.25rem" }}>
            <div style={{ fontSize: 12.5, color: "var(--ink-soft)", lineHeight: 1.5, marginBottom: 14 }}>
              Lleva el control diario de tu <strong>Oración</strong>, <strong>Consumo de agua</strong>, <strong>Lectura</strong> y más para ganar puntos y mantener tu racha.
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <button
                type="button"
                onClick={crearHabitosBase}
                disabled={creandoBase}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                  padding: "9px 14px",
                  fontSize: 12.5,
                  fontWeight: 600,
                  background: "var(--sage)",
                  color: "#fff",
                  border: "none",
                  borderRadius: 8,
                  cursor: creandoBase ? "wait" : "pointer",
                }}
              >
                <Sparkles size={14} />
                {creandoBase ? "Activando…" : "Activar Oración, Agua y Lectura"}
              </button>
              <button
                type="button"
                onClick={() => onNavigate && onNavigate("habitos")}
                style={{
                  padding: "7px 12px",
                  fontSize: 12,
                  fontWeight: 500,
                  background: "var(--paper)",
                  color: "var(--ink-soft)",
                  border: "1px solid var(--line)",
                  borderRadius: 8,
                  cursor: "pointer",
                }}
              >
                Personalizar hábitos
              </button>
            </div>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {habitosSalud.slice(0, 5).map((h) => {
              const IconH = ICONOS_HABITO_INICIO[h.icono] || Check;
              const freq = h.frecuencia || "Diario";
              const periodoActual = periodoDeFecha(freq, hoy);
              const fechas = fechasPorHabito[h.id] || [];
              const cumplido = fechas.includes(periodoActual);
              const racha = calcularRachaHabito(fechas, freq, hoy);
              return (
                <button
                  key={h.id}
                  type="button"
                  disabled={togglingId === h.id}
                  onClick={() => handleToggle(h, periodoActual)}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    width: "100%",
                    padding: "8px 10px",
                    borderRadius: 9,
                    border: cumplido ? "1px solid var(--sage)" : "1px solid var(--line-soft)",
                    background: cumplido ? "var(--sage-bg)" : "var(--paper)",
                    color: "var(--ink)",
                    textAlign: "left",
                    cursor: togglingId === h.id ? "wait" : "pointer",
                  }}
                >
                  <div
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: "50%",
                      background: cumplido ? "var(--sage)" : "var(--card)",
                      color: cumplido ? "#fff" : "var(--ink-soft)",
                      border: cumplido ? "none" : "1px solid var(--line)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                    }}
                  >
                    {cumplido ? <Check size={14} strokeWidth={3} /> : <IconH size={14} />}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: 12.5,
                        fontWeight: 600,
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        textDecoration: cumplido ? "line-through" : "none",
                        opacity: cumplido ? 0.85 : 1,
                      }}
                    >
                      {h.nombre}
                    </div>
                  </div>
                  {racha > 0 && (
                    <span className="despensa-mono" style={{ fontSize: 11, fontWeight: 700, color: "#ff9600", display: "inline-flex", alignItems: "center", gap: 2 }}>
                      <Flame size={11} /> {racha}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {habitosSalud.length > 0 && (
        <div
          style={{
            borderTop: "1px solid var(--line-soft)",
            marginTop: 12,
            paddingTop: 10,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            fontSize: 11,
            color: "var(--ink-soft)",
          }}
        >
          <span>
            Completados:{" "}
            <strong className="despensa-mono" style={{ color: cumplidosHoy === habitosSalud.length ? "var(--sage)" : "var(--ink)" }}>
              {cumplidosHoy}/{habitosSalud.length}
            </strong>
          </span>
          {habitosSalud.length > 5 ? (
            <button
              type="button"
              onClick={() => onNavigate && onNavigate("habitos")}
              style={{ background: "none", border: "none", padding: 0, color: "var(--sage)", fontWeight: 600, fontSize: 11, cursor: "pointer" }}
            >
              +{habitosSalud.length - 5} más →
            </button>
          ) : (
            <span>+5 pts por hábito</span>
          )}
        </div>
      )}
    </div>
  );
}

const ICONOS_SERVICIO_INICIO = {
  agua: Droplet,
  internet: Wifi,
  movil: Smartphone,
  luz: Zap,
  gas: Flame,
  tv: Tv,
  alquiler: Home,
  seguro: Shield,
  otro: FileText,
};

const ESTILOS_ESTADO_SERVICIO = {
  al_dia: {
    color: "#22c55e",
    border: "rgba(34, 197, 94, 0.45)",
    bg: "rgba(34, 197, 94, 0.10)",
    iconBg: "#22c55e",
    iconColor: "#ffffff",
  },
  pendiente: {
    color: "#f59e0b",
    border: "rgba(245, 158, 11, 0.55)",
    bg: "rgba(245, 158, 11, 0.10)",
    iconBg: "rgba(245, 158, 11, 0.18)",
    iconColor: "#f59e0b",
  },
  vencido: {
    color: "#ef4444",
    border: "rgba(239, 68, 68, 0.58)",
    bg: "rgba(239, 68, 68, 0.12)",
    iconBg: "#ef4444",
    iconColor: "#ffffff",
  },
  inactivo: {
    color: "var(--ink-soft)",
    border: "var(--line-soft)",
    bg: "var(--paper)",
    iconBg: "var(--card)",
    iconColor: "var(--ink-soft)",
  },
};

function EstadoServiciosCard({ contratos = [], movimientos = [], checklistTodos = {}, onNavigate }) {
  const { lista, resumen } = useMemo(
    () => evaluarServicios(contratos, { movimientos, checklistTodos }),
    [contratos, movimientos, checklistTodos]
  );

  const visibles = useMemo(() => lista.slice(0, 5), [lista]);
  const colorHeaderIcon =
    resumen.vencidos > 0 ? "#ef4444" : resumen.pendientes > 0 ? "#f59e0b" : "#22c55e";

  return (
    <div
      className="despensa-dashboard-card"
      style={{
        padding: "1.35rem",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
      }}
    >
      <div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
            <ShieldCheck size={16} style={{ color: colorHeaderIcon, flexShrink: 0 }} />
            <span className="despensa-tab-font" style={{ fontSize: 14, fontWeight: 600 }}>
              Estado de servicios
            </span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
            {resumen.activos > 0 && (
              <span
                className="despensa-mono"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 4,
                  fontSize: 11,
                  fontWeight: 700,
                  padding: "2px 8px",
                  borderRadius: 12,
                  background:
                    resumen.vencidos > 0
                      ? "rgba(239, 68, 68, 0.16)"
                      : resumen.pendientes > 0
                        ? "rgba(245, 158, 11, 0.16)"
                        : "rgba(34, 197, 94, 0.16)",
                  color: colorHeaderIcon,
                }}
                title={
                  resumen.vencidos > 0
                    ? `${resumen.vencidos} servicio(s) vencido(s)`
                    : resumen.pendientes > 0
                      ? `${resumen.pendientes} servicio(s) pendiente(s)`
                      : "Todos los servicios activos están al día"
                }
              >
                <span
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: "50%",
                    background: colorHeaderIcon,
                    flexShrink: 0,
                  }}
                />
                {resumen.vencidos > 0
                  ? `${resumen.vencidos} venc.`
                  : resumen.pendientes > 0
                    ? `${resumen.pendientes} pend.`
                    : `${resumen.alDia}/${resumen.activos}`}
              </span>
            )}
            <button
              type="button"
              onClick={() => onNavigate && onNavigate("contratos")}
              style={{
                padding: "3px 8px",
                fontSize: 11,
                border: "1px solid var(--line)",
                borderRadius: 6,
                background: "var(--paper)",
                color: "var(--ink-soft)",
                cursor: "pointer",
              }}
            >
              Ver todos
            </button>
          </div>
        </div>

        {lista.length === 0 ? (
          <div style={{ textAlign: "center", padding: "0.75rem 0.25rem" }}>
            <div style={{ fontSize: 12.5, color: "var(--ink-soft)", lineHeight: 1.5, marginBottom: 14 }}>
              Registra tus servicios de <strong>Agua</strong>, <strong>Internet</strong>, <strong>Plan móvil</strong>, <strong>Luz</strong> y más para ver aquí si están al día, pendientes o vencidos.
            </div>
            <button
              type="button"
              onClick={() => onNavigate && onNavigate("contratos")}
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
                padding: "9px 14px",
                fontSize: 12.5,
                fontWeight: 600,
                background: "#22c55e",
                color: "#fff",
                border: "none",
                borderRadius: 8,
                cursor: "pointer",
              }}
            >
              <Plus size={14} /> Agregar servicios
            </button>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {visibles.map((item) => {
              const { contrato, categoriaIcono, nivel, estadoTexto, detalle } = item;
              const IconS = ICONOS_SERVICIO_INICIO[categoriaIcono] || FileText;
              const est = ESTILOS_ESTADO_SERVICIO[nivel] || ESTILOS_ESTADO_SERVICIO.inactivo;
              return (
                <button
                  key={contrato.id}
                  type="button"
                  onClick={() => onNavigate && onNavigate("contratos")}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    width: "100%",
                    padding: "8px 10px",
                    borderRadius: 9,
                    border: `1px solid ${est.border}`,
                    background: est.bg,
                    color: "var(--ink)",
                    textAlign: "left",
                    cursor: "pointer",
                  }}
                >
                  <div
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: "50%",
                      background: est.iconBg,
                      color: est.iconColor,
                      border: nivel === "al_dia" || nivel === "vencido" ? "none" : `1px solid ${est.border}`,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                    }}
                  >
                    <IconS size={14} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: 12.5,
                        fontWeight: 600,
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        opacity: nivel === "inactivo" ? 0.72 : 1,
                      }}
                    >
                      {contrato.nombre}
                    </div>
                    <div
                      style={{
                        fontSize: 11,
                        color: "var(--ink-soft)",
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                    >
                      {detalle}
                    </div>
                  </div>
                  <span
                    className="despensa-mono"
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      fontSize: 10.5,
                      fontWeight: 700,
                      color: est.color,
                      flexShrink: 0,
                    }}
                  >
                    <span
                      style={{
                        width: 6,
                        height: 6,
                        borderRadius: "50%",
                        background: est.color,
                        flexShrink: 0,
                      }}
                    />
                    {estadoTexto}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {lista.length > 0 && (
        <div
          style={{
            borderTop: "1px solid var(--line-soft)",
            marginTop: 12,
            paddingTop: 10,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
            fontSize: 11,
            color: "var(--ink-soft)",
            flexWrap: "wrap",
          }}
        >
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            <span>
              Al día:{" "}
              <strong
                className="despensa-mono"
                style={{ color: resumen.activos > 0 && resumen.alDia === resumen.activos ? "#22c55e" : "var(--ink)" }}
              >
                {resumen.alDia}/{resumen.activos}
              </strong>
            </span>
            {resumen.pendientes > 0 && (
              <span className="despensa-mono" style={{ color: "#f59e0b", fontWeight: 600 }}>
                · {resumen.pendientes} pend.
              </span>
            )}
            {resumen.vencidos > 0 && (
              <span className="despensa-mono" style={{ color: "#ef4444", fontWeight: 700 }}>
                · {resumen.vencidos} venc.
              </span>
            )}
          </span>
          {lista.length > 5 ? (
            <button
              type="button"
              onClick={() => onNavigate && onNavigate("contratos")}
              style={{ background: "none", border: "none", padding: 0, color: colorHeaderIcon, fontWeight: 600, fontSize: 11, cursor: "pointer" }}
            >
              +{lista.length - 5} más →
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate && onNavigate("contratos")}
              style={{ background: "none", border: "none", padding: 0, color: "var(--ink-soft)", fontWeight: 500, fontSize: 11, cursor: "pointer" }}
            >
              Ir a Contratos →
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function SaludChequeosCard({ saludControles = [], saludIndicadores = [], saludMedicos = [], onNavigate }) {
  const proximos = useMemo(() => {
    return (saludControles || [])
      .filter((c) => c.estado !== "Realizado" && c.estado !== "Cancelado")
      .sort((a, b) => (a.fechaProgramada || a.proximaFecha || "9999-12-31").localeCompare(b.fechaProgramada || b.proximaFecha || "9999-12-31"))
      .slice(0, 3);
  }, [saludControles]);

  const ultimosIndicadores = useMemo(() => {
    const map = new Map();
    for (const item of saludIndicadores || []) {
      const k = (item.nombre || "").trim();
      if (!k) continue;
      if (!map.has(k) || (item.fecha || "") > (map.get(k).fecha || "")) {
        map.set(k, item);
      }
    }
    return Array.from(map.values())
      .sort((a, b) => (b.fecha || "").localeCompare(a.fecha || ""))
      .slice(0, 3);
  }, [saludIndicadores]);

  return (
    <div style={{ background: "var(--card)", border: "1px solid var(--line)", borderRadius: 14, padding: "14px 16px" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 10 }}>
        <button
          type="button"
          onClick={() => onNavigate && onNavigate("salud")}
          style={{ display: "flex", alignItems: "center", gap: 8, background: "none", border: "none", padding: 0, cursor: "pointer", color: "var(--ink)" }}
        >
          <span style={{ width: 28, height: 28, borderRadius: 8, background: "var(--sage-bg)", color: "var(--sage)", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Stethoscope size={15} />
          </span>
          <span className="despensa-tab-font" style={{ fontSize: 14.5, fontWeight: 700 }}>Salud y Chequeos</span>
        </button>
        <button
          type="button"
          onClick={() => onNavigate && onNavigate("salud")}
          style={{ background: "none", border: "none", padding: 0, fontSize: 11.5, fontWeight: 600, color: "var(--sage)", cursor: "pointer" }}
        >
          Abrir →
        </button>
      </div>

      {proximos.length === 0 && ultimosIndicadores.length === 0 ? (
        <div style={{ fontSize: 12, color: "var(--ink-soft)", lineHeight: 1.45 }}>
          Agenda tus estudios, analíticas, salud bucal, indicadores y médicos (urología, odontología, medicina general).
          <div style={{ marginTop: 8 }}>
            <button
              type="button"
              onClick={() => onNavigate && onNavigate("salud")}
              style={{ padding: "5px 10px", borderRadius: 7, border: "none", background: "var(--sage-bg)", color: "var(--sage)", fontSize: 11.5, fontWeight: 600, cursor: "pointer" }}
            >
              + Agendar estudio o indicador
            </button>
          </div>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {proximos.length > 0 && (
            <div>
              <div style={{ fontSize: 11, color: "var(--ink-soft)", marginBottom: 4 }}>Próximos estudios / citas</div>
              {proximos.map((c) => {
                const dias = diasHastaFecha(c.fechaProgramada || c.proximaFecha);
                return (
                  <div key={c.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, padding: "4px 0", fontSize: 12.5 }}>
                    <span style={{ fontWeight: 600, color: "var(--ink)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {c.titulo}
                    </span>
                    <span className="despensa-mono" style={{ fontSize: 11, color: dias != null && dias <= 7 ? "var(--amber)" : "var(--ink-soft)", flexShrink: 0 }}>
                      {c.fechaProgramada ? formatDateDisplay(c.fechaProgramada) : c.especialidad || "Pendiente"}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {ultimosIndicadores.length > 0 && (
            <div style={{ borderTop: proximos.length > 0 ? "1px solid var(--line-soft)" : "none", paddingTop: proximos.length > 0 ? 8 : 0 }}>
              <div style={{ fontSize: 11, color: "var(--ink-soft)", marginBottom: 4 }}>Indicadores recientes</div>
              {ultimosIndicadores.map((ind) => {
                const ev = evaluarEstadoIndicador(ind.valor, ind.valorSecundario, ind.rangoMin, ind.rangoMax, ind.rangoSecMin, ind.rangoSecMax);
                return (
                  <div key={ind.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, padding: "3px 0", fontSize: 12 }}>
                    <span style={{ color: "var(--ink)" }}>{ind.nombre}</span>
                    <span className="despensa-mono" style={{ fontWeight: 600, color: ev.color }}>
                      {ind.valorSecundario != null ? `${ind.valor}/${ind.valorSecundario}` : ind.valor} {ind.unidad}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          <div style={{ borderTop: "1px solid var(--line-soft)", paddingTop: 6, fontSize: 11, color: "var(--ink-soft)", display: "flex", justifyContent: "space-between" }}>
            <span>{(saludMedicos || []).length} médico{(saludMedicos || []).length === 1 ? "" : "s"} asociado{(saludMedicos || []).length === 1 ? "" : "s"}</span>
            <span>{(saludControles || []).filter((c) => c.estado !== "Realizado" && c.estado !== "Cancelado").length} activos</span>
          </div>
        </div>
      )}
    </div>
  );
}

export default function Inicio({
  prestamos,
  tarjetas,
  fuentesIngreso,
  movimientos,
  cuentas,
  presupuesto,
  presupuestoYear,
  categoriasGasto = [],
  contratos = [],
  eventos = [],
  checklistTodos = {},
  estrategiaDeudas = {},
  tipoCambio = null,
  diasCobro,
  products = [],
  metasAhorro = [],
  activos = [],
  habitos = [],
  habitosRegistro = [],
  saludControles = [],
  saludIndicadores = [],
  saludMedicos = [],
  onNavigate,
  isOwner = false,
}) {
  const modulosDisponibles = useMemo(() => {
    if (isOwner) return SECTION_IDS_DEFAULT;
    return SECTION_IDS_DEFAULT.filter((id) => id !== "platoSugerido");
  }, [isOwner]);

  const [orden, setOrden] = useState(() =>
    isOwner ? SECTION_IDS_DEFAULT : SECTION_IDS_DEFAULT.filter((id) => id !== "platoSugerido")
  );
  const DEFAULT_TWO_COL_MODULES = ["gastoMes", "acciones", "dolar"];
  const [twoColModules, setTwoColModules] = useState(() => {
    try {
      const saved = localStorage.getItem("smart-finance-inicio-two-cols-v1");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return new Set(parsed);
      }
    } catch {}
    return new Set(DEFAULT_TWO_COL_MODULES);
  });
  const handleToggleWidth = (id) => {
    setTwoColModules((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      try {
        localStorage.setItem("smart-finance-inicio-two-cols-v1", JSON.stringify([...next]));
      } catch {}
      return next;
    });
  };
  const [gastosPorMesYear, setGastosPorMesYear] = useState(new Date().getFullYear());
  const [modalModulosAbierto, setModalModulosAbierto] = useState(false);
  const canEditBankBalances = Boolean(auth.currentUser?.uid || isOwner);
  const [bankBalances, setBankBalances] = useState(null);
  const [bankEditMode, setBankEditMode] = useState(null); // null | "manual" | "json"
  const [bankDraftDate, setBankDraftDate] = useState(() => {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  });
  const [bankDraftItems, setBankDraftItems] = useState([]);
  const [bankFocusItemId, setBankFocusItemId] = useState(null);
  const [bankImportJson, setBankImportJson] = useState("");
  const [bankImportStatus, setBankImportStatus] = useState("");
  const [bankImportSaving, setBankImportSaving] = useState(false);
  const [inlineEditBankItemId, setInlineEditBankItemId] = useState(null);
  const [inlineEditBankValue, setInlineEditBankValue] = useState("");
  const [inlineEditBankSaving, setInlineEditBankSaving] = useState(false);

  const getPagadoPrestamo = (p) =>
    (movimientos || [])
      .filter(
        (m) =>
          m.category === "Pago de préstamo" &&
          (m.prestamoId === p.id || (m.prestamoNumero && p.numero && m.prestamoNumero === p.numero))
      )
      .reduce((s, m) => s + (Number(m.amount) || 0), 0);

  const getLiveSaldoPrestamo = (p) =>
    p.estado === "Pagado"
      ? 0
      : Math.max(Math.round((Number(calcularSaldoPendientePrestamo(p, getPagadoPrestamo(p))) || 0) * 100) / 100, 0);

  const getLiveSaldoCuenta = (c) =>
    Math.max(
      Math.round((Number(calcularDesgloseCuenta(c, movimientos, prestamos).saldoDisponible) || 0) * 100) / 100,
      0
    );

  const attachModuleLinksToBankItem = (item) => {
    const clean = {
      id: item.id,
      tipo: item.tipo,
      nombre: item.nombre,
      moneda: item.moneda,
      saldo: Math.round((Number(item.saldo) || 0) * 100) / 100,
    };
    if (item.ultimo4) clean.ultimo4 = item.ultimo4;
    if (clean.tipo === "tarjeta") {
      const mT =
        (item._tarjetaId ? (tarjetas || []).find((t) => t.id === item._tarjetaId) : null) ||
        findMatchingTarjetaForBankItem(clean, tarjetas);
      if (mT) clean._tarjetaId = mT.id;
    } else if (clean.tipo === "prestamo") {
      const mP =
        (item._prestamoId ? (prestamos || []).find((p) => p.id === item._prestamoId) : null) ||
        findMatchingPrestamoForBankItem(clean, prestamos);
      if (mP) clean._prestamoId = mP.id;
    } else if (clean.tipo === "cuenta") {
      const mC =
        (item._cuentaId ? (cuentas || []).find((c) => c.id === item._cuentaId) : null) ||
        findMatchingCuentaForBankItem(clean, cuentas);
      if (mC) clean._cuentaId = mC.id;
    }
    return clean;
  };

  const getTodayInputDate = () => {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  };

  const formatSnapshotDateInput = (asOfVal) => {
    const dateObj = asOfVal?.toDate ? asOfVal.toDate() : asOfVal ? new Date(asOfVal) : null;
    if (dateObj && Number.isFinite(dateObj.getTime())) {
      const y = dateObj.getFullYear();
      const m = String(dateObj.getMonth() + 1).padStart(2, "0");
      const day = String(dateObj.getDate()).padStart(2, "0");
      return `${y}-${m}-${day}`;
    }
    return getTodayInputDate();
  };

  const createEmptyBankDraftRow = () => ({
    key: `row_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    id: "",
    tipo: "cuenta",
    nombre: "",
    moneda: "DOP",
    saldo: "",
    ultimo4: "",
    _tarjetaId: "",
    _prestamoId: "",
    _cuentaId: "",
  });

  const startInlineEditBankItem = (item) => {
    if (!canEditBankBalances || bankEditMode || inlineEditBankSaving) return;
    setBankImportStatus("");
    setInlineEditBankItemId(item.id);
    const val = Number(item.saldo);
    setInlineEditBankValue(Number.isFinite(val) ? String(val) : "0");
  };

  const cancelInlineEditBankItem = () => {
    setInlineEditBankItemId(null);
    setInlineEditBankValue("");
  };

  const saveInlineEditBankItem = async (item) => {
    if (!item || !Array.isArray(bankBalances?.items) || inlineEditBankSaving) return;
    const raw = String(inlineEditBankValue ?? "").replace(/,/g, "").trim();
    const parsed = raw === "" ? NaN : Number(raw);
    if (!Number.isFinite(parsed) || parsed < 0) {
      setBankImportStatus(`Ingresa un saldo válido (0 o mayor) para "${item.nombre}".`);
      return;
    }

    const rounded = Math.round(parsed * 100) / 100;
    const matchedTarjeta = item.tipo === "tarjeta" ? findMatchingTarjetaForBankItem(item, tarjetas) : null;
    const matchedPrestamo = item.tipo === "prestamo" ? findMatchingPrestamoForBankItem(item, prestamos) : null;
    const matchedCuenta = item.tipo === "cuenta" ? findMatchingCuentaForBankItem(item, cuentas) : null;

    setInlineEditBankSaving(true);
    setBankImportStatus("");
    try {
      const nextItems = bankBalances.items.map((it) =>
        attachModuleLinksToBankItem({
          ...it,
          saldo: it.id === item.id ? rounded : Number(it.saldo) || 0,
        })
      );
      await saveBankBalances({ asOf: new Date(Date.now() - 2000), items: nextItems });
      setInlineEditBankItemId(null);
      setInlineEditBankValue("");

      if (matchedTarjeta) {
        setBankImportStatus(`Balance actualizado y aplicado en Tarjetas (${matchedTarjeta.nombre}).`);
      } else if (matchedPrestamo) {
        setBankImportStatus(
          `Balance actualizado y aplicado en Préstamos (${matchedPrestamo.numero || matchedPrestamo.concepto || matchedPrestamo.entidadName}).`
        );
      } else if (matchedCuenta && (item.moneda !== "USD" || (matchedCuenta.nombre || "").toLowerCase().includes("usd"))) {
        setBankImportStatus(`Balance actualizado y aplicado en Cuentas (${matchedCuenta.nombre}).`);
      } else {
        setBankImportStatus("Balance actualizado correctamente.");
      }
    } catch (error) {
      setBankImportStatus(error?.message || "No se pudo actualizar el balance.");
    } finally {
      setInlineEditBankSaving(false);
    }
  };

  const openManualBankEditor = (focusId = null) => {
    setInlineEditBankItemId(null);
    setInlineEditBankValue("");
    setBankImportStatus("");
    setBankDraftDate(formatSnapshotDateInput(bankBalances?.asOf));
    const currentItems = Array.isArray(bankBalances?.items) ? bankBalances.items : [];
    const mapped = currentItems.map((it, idx) => {
      const matchedT = it.tipo === "tarjeta" ? findMatchingTarjetaForBankItem(it, tarjetas) : null;
      const matchedP = it.tipo === "prestamo" ? findMatchingPrestamoForBankItem(it, prestamos) : null;
      const matchedC = it.tipo === "cuenta" ? findMatchingCuentaForBankItem(it, cuentas) : null;
      return {
        key: it.id || `item_${idx}_${Date.now()}`,
        id: it.id || "",
        tipo: ["cuenta", "tarjeta", "prestamo"].includes(it.tipo) ? it.tipo : "cuenta",
        nombre: it.nombre || "",
        moneda: it.moneda === "USD" ? "USD" : "DOP",
        saldo: it.saldo != null && Number.isFinite(Number(it.saldo)) ? String(it.saldo) : "0",
        ultimo4: it.ultimo4 != null ? String(it.ultimo4) : getBankItemUltimo4(it) || "",
        _tarjetaId: matchedT?.id || "",
        _prestamoId: matchedP?.id || "",
        _cuentaId: matchedC?.id || "",
      };
    });
    setBankDraftItems(mapped.length > 0 ? mapped : [createEmptyBankDraftRow()]);
    setBankFocusItemId(focusId);
    setBankEditMode("manual");
  };

  const openJsonBankEditor = () => {
    setInlineEditBankItemId(null);
    setInlineEditBankValue("");
    setBankImportStatus("");
    if (!bankImportJson.trim() && Array.isArray(bankBalances?.items) && bankBalances.items.length > 0) {
      const dateStr = formatSnapshotDateInput(bankBalances?.asOf);
      const exportPayload = {
        asOf: `${dateStr}T12:00:00-04:00`,
        items: bankBalances.items.map((it) => ({
          id: it.id,
          tipo: it.tipo,
          nombre: it.nombre,
          moneda: it.moneda,
          saldo: Number(it.saldo) || 0,
          ...(it.ultimo4 ? { ultimo4: it.ultimo4 } : {}),
        })),
      };
      setBankImportJson(JSON.stringify(exportPayload, null, 2));
    }
    setBankFocusItemId(null);
    setBankEditMode("json");
  };

  const handleUpdateBankDraftItem = (rowKey, field, value) => {
    setBankDraftItems((prev) =>
      prev.map((row) => {
        if (row.key !== rowKey) return row;
        if (field === "ultimo4") {
          const cleanU4 = String(value || "").replace(/\D/g, "").slice(0, 4);
          if (row.tipo === "tarjeta") {
            const autoMatch =
              cleanU4.length === 4
                ? (tarjetas || []).find((t) => String(t.ultimos4 || "").trim() === cleanU4)?.id || ""
                : row._tarjetaId || "";
            return { ...row, ultimo4: cleanU4, _tarjetaId: autoMatch };
          }
          if (row.tipo === "prestamo") {
            const autoMatch =
              cleanU4.length === 4
                ? findMatchingPrestamoForBankItem({ ...row, ultimo4: cleanU4 }, prestamos)?.id || ""
                : row._prestamoId || "";
            return { ...row, ultimo4: cleanU4, _prestamoId: autoMatch };
          }
          if (row.tipo === "cuenta") {
            const autoMatch =
              cleanU4.length === 4
                ? findMatchingCuentaForBankItem({ ...row, ultimo4: cleanU4 }, cuentas)?.id || ""
                : row._cuentaId || "";
            return { ...row, ultimo4: cleanU4, _cuentaId: autoMatch };
          }
          return { ...row, ultimo4: cleanU4 };
        }
        if (field === "tipo") {
          return {
            ...row,
            tipo: value,
            _tarjetaId: value === "tarjeta" ? row._tarjetaId : "",
            _prestamoId: value === "prestamo" ? row._prestamoId : "",
            _cuentaId: value === "cuenta" ? row._cuentaId : "",
          };
        }
        return { ...row, [field]: value };
      })
    );
  };

  const handleLinkBankDraftTarjeta = (rowKey, tarjetaId) => {
    const t = (tarjetas || []).find((card) => card.id === tarjetaId);
    setBankDraftItems((prev) =>
      prev.map((row) => {
        if (row.key !== rowKey) return row;
        if (!t) return { ...row, _tarjetaId: "" };
        const u4 = String(t.ultimos4 || "").replace(/\D/g, "").slice(0, 4);
        const saldoSugerido =
          row.moneda === "USD" && t.tieneMonedaSecundaria
            ? t.saldoActualUSD
            : t.saldoActual;
        const nombreDefault = `${t.nombre || "Tarjeta"}${u4 ? ` *${u4}` : ""}`;
        return {
          ...row,
          tipo: "tarjeta",
          _tarjetaId: t.id,
          _prestamoId: "",
          _cuentaId: "",
          ultimo4: u4 || row.ultimo4,
          nombre: row.nombre.trim() ? row.nombre : nombreDefault,
          saldo: row.saldo !== "" ? row.saldo : saldoSugerido != null ? String(saldoSugerido) : "0",
        };
      })
    );
  };

  const handleLinkBankDraftPrestamo = (rowKey, prestamoId) => {
    const p = (prestamos || []).find((item) => item.id === prestamoId);
    setBankDraftItems((prev) =>
      prev.map((row) => {
        if (row.key !== rowKey) return row;
        if (!p) return { ...row, _prestamoId: "" };
        const code = p.numero ? String(p.numero).trim() : "";
        const u4 = getBankItemUltimo4({ nombre: p.cuentaDestinoNumero || p.numero || "" });
        const saldoSugerido = getLiveSaldoPrestamo(p);
        const nombreDefault = `Préstamo ${code || p.concepto || ""}${p.entidadName ? ` · ${p.entidadName}` : ""}`.trim();
        return {
          ...row,
          tipo: "prestamo",
          moneda: "DOP",
          _prestamoId: p.id,
          _tarjetaId: "",
          _cuentaId: "",
          ultimo4: u4 || row.ultimo4,
          id: row.id || (code ? `prestamo_${code}` : `prestamo_${p.id}`),
          nombre: row.nombre.trim() ? row.nombre : nombreDefault,
          saldo: row.saldo !== "" ? row.saldo : String(saldoSugerido),
        };
      })
    );
  };

  const handleLinkBankDraftCuenta = (rowKey, cuentaId) => {
    const c = (cuentas || []).find((item) => item.id === cuentaId);
    setBankDraftItems((prev) =>
      prev.map((row) => {
        if (row.key !== rowKey) return row;
        if (!c) return { ...row, _cuentaId: "" };
        const u4 = getBankItemUltimo4({ nombre: c.numeroCuenta || c.nombre || "" });
        const saldoSugerido = getLiveSaldoCuenta(c);
        const nombreDefault = `${c.nombre || "Cuenta"}${u4 && !(c.nombre || "").includes(u4) ? ` *${u4}` : ""}`;
        return {
          ...row,
          tipo: "cuenta",
          moneda: "DOP",
          _cuentaId: c.id,
          _tarjetaId: "",
          _prestamoId: "",
          ultimo4: u4 || row.ultimo4,
          id: row.id || (u4 ? `cuenta_${u4}` : `cuenta_${c.id}`),
          nombre: row.nombre.trim() ? row.nombre : nombreDefault,
          saldo: row.saldo !== "" ? row.saldo : String(saldoSugerido),
        };
      })
    );
  };

  const handleImportTarjetasToDraft = () => {
    setBankImportStatus("");
    const creditCards = (tarjetas || []).filter((t) => (t.tipoTarjeta || "Crédito") === "Crédito");
    const preferred = creditCards.filter((t) => isBancoPopularEntity(t.entidadName || t.nombre) || String(t.ultimos4 || "").trim() === "6011");
    const sourceCards = preferred.length > 0 ? preferred : creditCards;
    if (sourceCards.length === 0) {
      setBankImportStatus("No hay tarjetas registradas en el módulo Tarjetas para enlazar.");
      return;
    }

    setBankDraftItems((prev) => {
      const next = prev.filter((r) => r.nombre.trim() || r.saldo !== "" || r.ultimo4);
      let added = 0;

      for (const t of sourceCards) {
        if (next.length >= 30) break;
        const u4 = String(t.ultimos4 || "").replace(/\D/g, "").slice(0, 4);
        const baseName = `${t.nombre || "Tarjeta"}${u4 ? ` *${u4}` : ""}`;

        const hasDOP = next.some(
          (r) => r.tipo === "tarjeta" && r.moneda === "DOP" && (r._tarjetaId === t.id || (u4 && r.ultimo4 === u4))
        );
        if (!hasDOP && next.length < 30) {
          next.push({
            key: `link_${t.id}_dop_${Date.now()}_${added}`,
            id: u4 ? `tarjeta_${u4}_dop` : `tarjeta_${t.id}_dop`,
            tipo: "tarjeta",
            nombre: t.tieneMonedaSecundaria ? `${baseName} (RD$)` : baseName,
            moneda: "DOP",
            saldo: t.saldoActual != null ? String(Number(t.saldoActual)) : "0",
            ultimo4: u4,
            _tarjetaId: t.id,
            _prestamoId: "",
            _cuentaId: "",
          });
          added++;
        }

        if (t.tieneMonedaSecundaria && next.length < 30) {
          const hasUSD = next.some(
            (r) => r.tipo === "tarjeta" && r.moneda === "USD" && (r._tarjetaId === t.id || (u4 && r.ultimo4 === u4))
          );
          if (!hasUSD) {
            next.push({
              key: `link_${t.id}_usd_${Date.now()}_${added}`,
              id: u4 ? `tarjeta_${u4}_usd` : `tarjeta_${t.id}_usd`,
              tipo: "tarjeta",
              nombre: `${baseName} (US$)`,
              moneda: "USD",
              saldo: t.saldoActualUSD != null ? String(Number(t.saldoActualUSD)) : "0",
              ultimo4: u4,
              _tarjetaId: t.id,
              _prestamoId: "",
              _cuentaId: "",
            });
            added++;
          }
        }
      }

      if (added === 0 && next.length === 0) {
        return [createEmptyBankDraftRow()];
      }
      if (added === 0) {
        setBankImportStatus("Las tarjetas del banco ya están agregadas en la lista.");
      }
      return next;
    });
  };

  const handleImportPrestamosToDraft = () => {
    setBankImportStatus("");
    const activos = (prestamos || []).filter((p) => p && !p.esMicrocredito && p.estado !== "Pagado");
    const preferred = activos.filter((p) => isBancoPopularEntity(p.entidadName || p.acreedor));
    const sourceLoans = preferred.length > 0 ? preferred : activos;
    if (sourceLoans.length === 0) {
      setBankImportStatus("No hay préstamos activos registrados en el módulo Préstamos para enlazar.");
      return;
    }

    setBankDraftItems((prev) => {
      const next = prev.filter((r) => r.nombre.trim() || r.saldo !== "" || r.ultimo4);
      let added = 0;

      for (const p of sourceLoans) {
        if (next.length >= 30) break;
        const code = p.numero ? String(p.numero).trim() : "";
        const already = next.some(
          (r) =>
            r.tipo === "prestamo" &&
            (r._prestamoId === p.id ||
              (code && extractLoanCodeFromText(`${r.nombre} ${r.id}`) === code.toUpperCase()))
        );
        if (already) continue;

        const u4 = getBankItemUltimo4({ nombre: p.cuentaDestinoNumero || p.numero || "" });
        const saldoVivo = getLiveSaldoPrestamo(p);
        next.push({
          key: `link_prestamo_${p.id}_${Date.now()}_${added}`,
          id: code ? `prestamo_${code}` : `prestamo_${p.id}`,
          tipo: "prestamo",
          nombre: `Préstamo ${code || p.concepto || ""}${p.entidadName ? ` · ${p.entidadName}` : ""}`.trim(),
          moneda: "DOP",
          saldo: String(saldoVivo),
          ultimo4: u4,
          _tarjetaId: "",
          _prestamoId: p.id,
          _cuentaId: "",
        });
        added++;
      }

      if (added === 0 && next.length === 0) {
        return [createEmptyBankDraftRow()];
      }
      if (added === 0) {
        setBankImportStatus("Los préstamos del banco ya están agregados en la lista.");
      }
      return next;
    });
  };

  const handleImportCuentasToDraft = () => {
    setBankImportStatus("");
    const allCuentas = Array.isArray(cuentas) ? cuentas : [];
    const preferred = allCuentas.filter((c) => isBancoPopularEntity(c.entidadName || c.nombre));
    const sourceCuentas = preferred.length > 0 ? preferred : allCuentas;
    if (sourceCuentas.length === 0) {
      setBankImportStatus("No hay cuentas registradas en el módulo Cuentas para enlazar.");
      return;
    }

    setBankDraftItems((prev) => {
      const next = prev.filter((r) => r.nombre.trim() || r.saldo !== "" || r.ultimo4);
      let added = 0;

      for (const c of sourceCuentas) {
        if (next.length >= 30) break;
        const u4 = getBankItemUltimo4({ nombre: c.numeroCuenta || c.nombre || "" });
        const already = next.some(
          (r) => r.tipo === "cuenta" && (r._cuentaId === c.id || (u4 && r.ultimo4 === u4))
        );
        if (already) continue;

        const saldoVivo = getLiveSaldoCuenta(c);
        next.push({
          key: `link_cuenta_${c.id}_${Date.now()}_${added}`,
          id: u4 ? `cuenta_${u4}` : `cuenta_${c.id}`,
          tipo: "cuenta",
          nombre: `${c.nombre || "Cuenta"}${u4 && !(c.nombre || "").includes(u4) ? ` *${u4}` : ""}`,
          moneda: "DOP",
          saldo: String(saldoVivo),
          ultimo4: u4,
          _tarjetaId: "",
          _prestamoId: "",
          _cuentaId: c.id,
        });
        added++;
      }

      if (added === 0 && next.length === 0) {
        return [createEmptyBankDraftRow()];
      }
      if (added === 0) {
        setBankImportStatus("Las cuentas del banco ya están agregadas en la lista.");
      }
      return next;
    });
  };

  const handleSyncBankItemFromModule = async (item, liveSaldo, labelModulo) => {
    if (!item || !Array.isArray(bankBalances?.items)) return;
    if (liveSaldo == null || !Number.isFinite(liveSaldo) || liveSaldo < 0) return;

    setBankImportSaving(true);
    setBankImportStatus("");
    try {
      const nextItems = bankBalances.items.map((it) =>
        attachModuleLinksToBankItem({
          ...it,
          saldo: it.id === item.id ? Math.round(liveSaldo * 100) / 100 : Number(it.saldo) || 0,
        })
      );
      await saveBankBalances({ asOf: new Date(Date.now() - 2000), items: nextItems });
      setBankImportStatus(`Balance sincronizado con ${labelModulo}.`);
    } catch (error) {
      setBankImportStatus(error?.message || `No se pudo sincronizar con ${labelModulo}.`);
    } finally {
      setBankImportSaving(false);
    }
  };

  const handleAddBankDraftItem = () => {
    setBankImportStatus("");
    setBankDraftItems((prev) => {
      if (prev.length >= 30) return prev;
      return [...prev, createEmptyBankDraftRow()];
    });
  };

  const handleRemoveBankDraftItem = (rowKey) => {
    setBankImportStatus("");
    setBankDraftItems((prev) => prev.filter((row) => row.key !== rowKey));
  };

  const handleSaveManualBankBalances = async (e) => {
    if (e?.preventDefault) e.preventDefault();
    setBankImportStatus("");
    const todayStr = getTodayInputDate();
    const dateStr = (bankDraftDate || todayStr).trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      setBankImportStatus("Selecciona una fecha de corte válida.");
      return;
    }
    if (dateStr > todayStr) {
      setBankImportStatus("La fecha de corte no puede ser futura.");
      return;
    }
    if (bankDraftItems.length > 30) {
      setBankImportStatus("Puedes guardar un máximo de 30 productos.");
      return;
    }

    const usedIds = new Set();
    const cleanItems = [];
    const modulosSincronizados = new Set();
    for (let idx = 0; idx < bankDraftItems.length; idx++) {
      const row = bankDraftItems[idx];
      const nombre = String(row.nombre || "").trim();
      const tipo = String(row.tipo || "cuenta").trim();
      const moneda = row.moneda === "USD" ? "USD" : "DOP";
      const saldoRaw = String(row.saldo ?? "").replace(/,/g, "").trim();
      const saldo = saldoRaw === "" ? NaN : Number(saldoRaw);
      const ultimo4 = String(row.ultimo4 || "").trim();

      if (!nombre) {
        setBankImportStatus(`Ingresa el nombre del producto en la fila ${idx + 1}.`);
        return;
      }
      if (!Number.isFinite(saldo) || saldo < 0) {
        setBankImportStatus(`Ingresa un saldo válido (0 o mayor) para "${nombre}".`);
        return;
      }
      if (ultimo4 && !/^\d{4}$/.test(ultimo4)) {
        setBankImportStatus(`Los últimos 4 dígitos de "${nombre}" deben tener exactamente 4 números (o dejarlo vacío).`);
        return;
      }

      let idCandidate = String(row.id || "")
        .trim()
        .replace(/[^A-Za-z0-9_-]/g, "_");
      if (!idCandidate || usedIds.has(idCandidate)) {
        const loanCode = tipo === "prestamo" ? extractLoanCodeFromText(nombre) : "";
        const baseSlug = `${tipo}_${loanCode || ultimo4 || nombre.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 24) || "item"}`;
        let suffix = 1;
        idCandidate = baseSlug.slice(0, 90);
        while (usedIds.has(idCandidate)) {
          idCandidate = `${baseSlug.slice(0, 80)}_${suffix++}`;
        }
      }
      usedIds.add(idCandidate);

      const itemObj = {
        id: idCandidate,
        tipo,
        nombre: nombre.slice(0, 120),
        moneda,
        saldo: Math.round(saldo * 100) / 100,
      };
      if (ultimo4) itemObj.ultimo4 = ultimo4;
      if (tipo === "tarjeta") {
        const matchedT =
          (row._tarjetaId ? (tarjetas || []).find((t) => t.id === row._tarjetaId) : null) ||
          findMatchingTarjetaForBankItem(itemObj, tarjetas);
        if (matchedT) {
          itemObj._tarjetaId = matchedT.id;
          modulosSincronizados.add("Tarjetas");
        }
      } else if (tipo === "prestamo") {
        const matchedP =
          (row._prestamoId ? (prestamos || []).find((p) => p.id === row._prestamoId) : null) ||
          findMatchingPrestamoForBankItem(itemObj, prestamos);
        if (matchedP) {
          itemObj._prestamoId = matchedP.id;
          modulosSincronizados.add("Préstamos");
        }
      } else if (tipo === "cuenta") {
        const matchedC =
          (row._cuentaId ? (cuentas || []).find((c) => c.id === row._cuentaId) : null) ||
          findMatchingCuentaForBankItem(itemObj, cuentas);
        if (matchedC && (moneda !== "USD" || row._cuentaId)) {
          itemObj._cuentaId = matchedC.id;
          modulosSincronizados.add("Cuentas");
        }
      }
      cleanItems.push(itemObj);
    }

    const asOfDate =
      dateStr === todayStr
        ? new Date(Date.now() - 2000)
        : new Date(`${dateStr}T12:00:00`);

    setBankImportSaving(true);
    try {
      await saveBankBalances({ asOf: asOfDate, items: cleanItems });
      const listaModulos = [...modulosSincronizados];
      setBankImportStatus(
        listaModulos.length > 0
          ? `Balances actualizados y aplicados en ${listaModulos.join(", ")}.`
          : "Balances actualizados correctamente."
      );
      setBankEditMode(null);
      setBankFocusItemId(null);
    } catch (error) {
      setBankImportStatus(error?.message || "No se pudieron guardar los balances.");
    } finally {
      setBankImportSaving(false);
    }
  };

  const handleSaveBankBalances = async () => {
    setBankImportStatus("");
    let payload;
    try {
      payload = JSON.parse(bankImportJson);
    } catch {
      setBankImportStatus("El contenido debe ser JSON válido.");
      return;
    }
    setBankImportSaving(true);
    try {
      await saveBankBalances(payload);
      setBankImportStatus("Balances guardados.");
      setBankEditMode(null);
      setBankImportJson("");
    } catch (error) {
      setBankImportStatus(error?.message || "No se pudieron guardar los balances.");
    } finally {
      setBankImportSaving(false);
    }
  };

  useEffect(() => {
    const uid = auth.currentUser?.uid;
    if (!uid) return undefined;
    return watchBankBalances(uid, setBankBalances, (error) => {
      console.warn("No se pudieron cargar los balances bancarios:", error);
    });
  }, []);

  useEffect(() => {
    const unsub = watchInicioOrden((o) => {
      let normalizado = normalizarOrden(o).filter((id) => isOwner || id !== "platoSugerido");
      let cambio = false;
      try {
        const yaMigradoHabitos = localStorage.getItem("smart-finance-habitos-card-v1") === "1";
        if (!yaMigradoHabitos) {
          localStorage.setItem("smart-finance-habitos-card-v1", "1");
          if (Array.isArray(o) && o.length > 0 && !normalizado.includes("habitos")) {
            normalizado = [...normalizado];
            normalizado.splice(Math.min(3, normalizado.length), 0, "habitos");
            cambio = true;
          }
        }
        const yaMigradoSalud = localStorage.getItem("smart-finance-salud-card-v1") === "1";
        if (!yaMigradoSalud) {
          localStorage.setItem("smart-finance-salud-card-v1", "1");
          if (Array.isArray(o) && o.length > 0 && !normalizado.includes("salud")) {
            normalizado = [...normalizado];
            const idxHabitos = normalizado.indexOf("habitos");
            normalizado.splice(idxHabitos >= 0 ? idxHabitos : Math.min(3, normalizado.length), 0, "salud");
            cambio = true;
          }
        }
        const yaMigradoServicios = localStorage.getItem("smart-finance-estado-servicios-v1") === "1";
        if (!yaMigradoServicios) {
          localStorage.setItem("smart-finance-estado-servicios-v1", "1");
          if (Array.isArray(o) && o.length > 0 && !normalizado.includes("estadoServicios")) {
            normalizado = [...normalizado];
            const idxHabitos = normalizado.indexOf("habitos");
            normalizado.splice(idxHabitos >= 0 ? idxHabitos + 1 : Math.min(4, normalizado.length), 0, "estadoServicios");
            cambio = true;
          }
        }
        const yaMigradoCuentas = localStorage.getItem("smart-finance-disponible-cuentas-v1") === "1";
        if (!yaMigradoCuentas) {
          localStorage.setItem("smart-finance-disponible-cuentas-v1", "1");
          if (Array.isArray(o) && o.length > 0 && !normalizado.includes("disponibleCuentas")) {
            normalizado = ["disponibleCuentas", ...normalizado];
            cambio = true;
          }
        }
        const yaMigradoBalancesBancoPopular = localStorage.getItem("smart-finance-balances-banco-popular-v1") === "1";
        if (!yaMigradoBalancesBancoPopular) {
          localStorage.setItem("smart-finance-balances-banco-popular-v1", "1");
          if (Array.isArray(o) && o.length > 0 && !normalizado.includes("balancesBancoPopular")) {
            normalizado = [...normalizado];
            const idxCuentas = normalizado.indexOf("disponibleCuentas");
            normalizado.splice(idxCuentas >= 0 ? idxCuentas + 1 : 0, 0, "balancesBancoPopular");
            cambio = true;
          }
        }
        const yaMigradoDolarAcciones = localStorage.getItem("smart-finance-dolar-acciones-v1") === "1";
        if (!yaMigradoDolarAcciones) {
          localStorage.setItem("smart-finance-dolar-acciones-v1", "1");
          if (Array.isArray(o) && o.length > 0 && normalizado.includes("acciones") && normalizado.includes("dolar")) {
            const sinDolar = normalizado.filter((x) => x !== "dolar");
            const idxAcc = sinDolar.indexOf("acciones");
            sinDolar.splice(idxAcc + 1, 0, "dolar");
            normalizado = sinDolar;
            cambio = true;
          }
        }
      } catch {}
      if (cambio) saveInicioOrden(normalizado);
      setOrden(normalizado);
    }, () => {});
    return () => unsub();
  }, [isOwner]);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }));

  const handleDragEnd = (event) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    setOrden((items) => {
      const oldIndex = items.indexOf(active.id);
      const newIndex = items.indexOf(over.id);
      const nuevo = arrayMove(items, oldIndex, newIndex);
      saveInicioOrden(nuevo);
      return nuevo;
    });
  };

  const handleMoveStep = (id, delta) => {
    setOrden((items) => {
      const idx = items.indexOf(id);
      if (idx < 0) return items;
      const targetIdx = idx + delta;
      if (targetIdx < 0 || targetIdx >= items.length) return items;
      const nuevo = arrayMove(items, idx, targetIdx);
      saveInicioOrden(nuevo);
      return nuevo;
    });
  };

  const handleQuitarModulo = (id) => {
    const nuevo = orden.filter((item) => item !== id);
    setOrden(nuevo);
    saveInicioOrden(nuevo);
  };

  const handleToggleModulo = (id) => {
    let nuevo;
    if (orden.includes(id)) {
      nuevo = orden.filter((item) => item !== id);
    } else {
      nuevo = [...orden, id];
    }
    setOrden(nuevo);
    saveInicioOrden(nuevo);
  };

  const handleMostrarTodos = () => {
    setOrden(modulosDisponibles);
    saveInicioOrden(modulosDisponibles);
  };

  // Tasa de cambio (de la misma caché que usa la tarjeta de Dólar), solo para
  // convertir saldos en USD a pesos en el KPI de deuda total. No dispara una
  // consulta nueva a la API — usa lo que ya haya en caché.
  const [tipoCambioUSD, setTipoCambioUSD] = useState(null);
  useEffect(() => {
    const unsub = watchTipoCambioCache((cache) => {
      if (cache?.rates?.USD) setTipoCambioUSD(cache.rates.USD);
    }, () => {});
    return () => unsub();
  }, []);

  const cuotaPrestamos = useMemo(
    () => calcularCompromisoPrestamosEndeudamiento(prestamos, movimientos).total,
    [prestamos, movimientos]
  );

  const pagoTarjetas = useMemo(
    () =>
      tarjetas
        .filter((t) => t.estado === "Activa")
        .reduce((s, t) => {
          let min = Number(t.pagoMinimo) || 0;
          if (t.tieneMonedaSecundaria && t.pagoMinimoUSD && tipoCambioUSD) {
            min += Number(t.pagoMinimoUSD) * tipoCambioUSD;
          }
          return s + min;
        }, 0),
    [tarjetas, tipoCambioUSD]
  );

  const deudaTotalTarjetas = useMemo(() => {
    return tarjetas
      .filter((t) => t.estado === "Activa")
      .reduce((s, t) => {
        let deuda = Number(t.saldoActual) || 0;
        if (t.tieneMonedaSecundaria && t.saldoActualUSD && tipoCambioUSD) {
          deuda += Number(t.saldoActualUSD) * tipoCambioUSD;
        }
        return s + deuda;
      }, 0);
  }, [tarjetas, tipoCambioUSD]);

  const ingresoMensual = useMemo(() => ingresoMensualNeto(fuentesIngreso), [fuentesIngreso]);

  const deudaMensual = cuotaPrestamos + pagoTarjetas;
  const pct = ingresoMensual > 0 ? (deudaMensual / ingresoMensual) * 100 : null;
  const clasificacion = pct != null ? clasificarEndeudamiento(pct) : null;

  const ahorroTotal = useMemo(() => {
    if (!cuentas) return 0;
    const cuentasAhorro = cuentas.filter((c) => c.tipo === "Ahorro");
    let total = 0;
    for (const c of cuentasAhorro) {
      total += calcularDesgloseCuenta(c, movimientos, prestamos).saldoDisponible;
    }
    return total;
  }, [cuentas, movimientos, prestamos]);

  const gastoMensualPromedio = useMemo(() => {
    const now = new Date();
    const year = now.getFullYear();
    const currentMonth = now.getMonth() + 1;
    let total = 0;
    for (const m of movimientos || []) {
      if (!esMovimientoGastoInicio(m)) continue;
      const [y] = String(m.date).slice(0, 10).split("-").map(Number);
      if (y !== year) continue;
      total += Number(m.amount) || 0;
    }
    return total / Math.max(currentMonth, 1);
  }, [movimientos]);

  const mesesCobertura = gastoMensualPromedio > 0 ? ahorroTotal / gastoMensualPromedio : null;
  const clasificacionFondo = mesesCobertura != null ? clasificarFondoEmergencia(mesesCobertura) : null;

  const gastoPresupuestadoMesActual = useMemo(() => {
    if (!presupuesto) return 0;
    const now = new Date();
    const currentMonth = String(now.getMonth() + 1);
    let total = 0;
    for (const catData of Object.values(presupuesto)) {
      if (!catData || typeof catData !== "object") continue;
      const mData = catData[currentMonth];
      if (mData) {
        total += (Number(mData.Q1) || 0) + (Number(mData.Q2) || 0);
      }
    }
    return total;
  }, [presupuesto]);

  const gastoMensualReferencia = gastoMensualPromedio > 0 ? gastoMensualPromedio : gastoPresupuestadoMesActual;
  const ahorroPotencialMensual = ingresoMensual > 0 ? ingresoMensual - gastoMensualReferencia : 0;
  const pctCapacidadAhorro = ingresoMensual > 0 ? (ahorroPotencialMensual / ingresoMensual) * 100 : 0;
  const clasificacionAhorro = clasificarCapacidadAhorro(pctCapacidadAhorro);

  const endeudamientoContent = (
    <div className="despensa-dashboard-card" style={{ padding: "1.35rem", textAlign: "center", position: "relative", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
      <div>
        <InfoTooltip>
          (Cuotas de préstamos activos, fechas específicas / fecha límite + pago mínimo de tarjetas activas) ÷ ingreso mensual neto.
          Saludable por debajo del 35%. No incluye membresías ni gastos variables.
        </InfoTooltip>
        <div className="despensa-tab-font" style={{ fontSize: 14, fontWeight: 600, marginBottom: 4 }}>Nivel de endeudamiento</div>

        {ingresoMensual === 0 ? (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, fontSize: 13, color: "var(--ink-soft)", padding: "24px 0" }}>
            <AlertTriangle size={15} />
            Configura al menos una fuente de ingreso activa (sección Ingresos) para calcular este KPI.
          </div>
        ) : (
          <>
            <GaugeChart value={pct} maxValue={100} zones={ZONES_DEUDA} marks={[0, 20, 35, 50, 100]} />
            <div
              role={onNavigate ? "button" : undefined}
              tabIndex={onNavigate ? 0 : undefined}
              onClick={onNavigate ? () => onNavigate("asistente-endeudamiento", { enfoque: "nivel" }) : undefined}
              onKeyDown={
                onNavigate
                  ? (e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onNavigate("asistente-endeudamiento", { enfoque: "nivel" });
                      }
                    }
                  : undefined
              }
              title={onNavigate ? "Toca para abrir el asistente y ver el detalle de estas deudas" : undefined}
              style={{ cursor: onNavigate ? "pointer" : "default", touchAction: "manipulation", WebkitTapHighlightColor: "transparent" }}
            >
              <div style={{ marginTop: -18, marginBottom: 6 }}>
                <span className="despensa-mono" style={{ fontSize: 32, fontWeight: 700, color: clasificacion.color }}>
                  {pct.toFixed(1)}%
                </span>
              </div>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6, flexWrap: "wrap" }}>
                <span
                  className="despensa-tab-font"
                  style={{ fontSize: 12, fontWeight: 600, padding: "3px 10px", borderRadius: 20, background: clasificacion.bg, color: clasificacion.color }}
                >
                  {clasificacion.label}
                </span>
                <span style={{ fontSize: 11, color: "var(--ink-soft)", fontWeight: 600 }}>
                  Óptimo ≤ 30%
                </span>
              </div>
            </div>

            {onNavigate && (
              <div style={{ marginTop: 10 }}>
                <button
                  type="button"
                  onClick={() => onNavigate("asistente-endeudamiento", { enfoque: "optimizar", indicador: "endeudamiento", metaObjetivo: 30 })}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 5,
                    padding: "5px 11px",
                    borderRadius: 9,
                    border: "1px solid rgba(16, 185, 129, 0.35)",
                    background: pct > 30 ? "var(--sage)" : "var(--paper)",
                    color: pct > 30 ? "#fff" : "var(--sage)",
                    fontSize: 11.5,
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  <Sparkles size={12} /> {pct > 30 ? "Llevar al 30% con Gemini" : "Optimizar con Gemini"}
                </button>
              </div>
            )}

            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6, borderTop: "1px solid var(--line-soft)", marginTop: 14, paddingTop: 14, textAlign: "left" }}>
              <MiniStat
                icon={Briefcase}
                label="Ingreso"
                value={formatMoney(ingresoMensual)}
                color="var(--sage)"
                compact
                onClick={onNavigate ? () => onNavigate("ingresos") : undefined}
                tooltip="Ver fuentes de ingreso"
              />
              <MiniStat
                icon={Banknote}
                label="Cuotas"
                value={formatMoney(cuotaPrestamos)}
                color="var(--stamp)"
                compact
                onClick={
                  onNavigate
                    ? () => {
                        const esMovil = typeof window !== "undefined" && window.innerWidth <= 640;
                        if (esMovil) {
                          onNavigate("asistente-endeudamiento", { enfoque: "cuotas" });
                        } else {
                          onNavigate("prestamos", { soloCuotasEndeudamiento: true });
                        }
                      }
                    : undefined
                }
                tooltip="Ver el detalle de los préstamos que conforman este monto"
              />
              <MiniStat
                icon={CreditCard}
                label="Pago mín."
                value={formatMoney(pagoTarjetas)}
                color="var(--stamp)"
                compact
                onClick={onNavigate ? () => onNavigate("asistente-endeudamiento", { enfoque: "tarjetas" }) : undefined}
                tooltip="Ver detalle de tarjetas y significado de estas deudas"
              />
              <MiniStat
                icon={CreditCard}
                label="Deuda total"
                value={formatMoney(deudaTotalTarjetas)}
                color="var(--stamp)"
                compact
                onClick={onNavigate ? () => onNavigate("asistente-endeudamiento", { enfoque: "tarjetas" }) : undefined}
                tooltip="Ver detalle de deuda total en el asistente"
              />
            </div>
          </>
        )}
      </div>
    </div>
  );

  const fondoEmergenciaContent = (
    <div className="despensa-dashboard-card" style={{ padding: "1.35rem", textAlign: "center", position: "relative", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
      <div>
        <InfoTooltip>
          Saldo en cuentas de Ahorro ÷ gasto mensual promedio de este año. Los expertos recomiendan tener
          entre 3 y 6 meses de gastos cubiertos.
        </InfoTooltip>
        <div className="despensa-tab-font" style={{ fontSize: 14, fontWeight: 600, marginBottom: 4 }}>Fondo de emergencia</div>

        {mesesCobertura == null ? (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, fontSize: 13, color: "var(--ink-soft)", padding: "24px 0", textAlign: "left" }}>
            <AlertTriangle size={15} />
            Registra gastos en Movimientos para calcular tu gasto mensual promedio y activar este KPI.
          </div>
        ) : (
          <>
            <GaugeChart value={mesesCobertura} maxValue={12} zones={ZONES_FONDO} marks={[0, 3, 6, 9, 12]} />
            <div style={{ marginTop: -18, marginBottom: 6 }}>
              <span className="despensa-mono" style={{ fontSize: 32, fontWeight: 700, color: clasificacionFondo.color }}>
                {mesesCobertura.toFixed(1)}
              </span>
              <span style={{ fontSize: 13, color: "var(--ink-soft)" }}> meses</span>
            </div>
            <span
              className="despensa-tab-font"
              style={{ fontSize: 12, fontWeight: 600, padding: "3px 10px", borderRadius: 20, background: clasificacionFondo.bg, color: clasificacionFondo.color }}
            >
              {clasificacionFondo.label}
            </span>
            {onNavigate && (
              <div style={{ marginTop: 10 }}>
                <button
                  type="button"
                  onClick={() => onNavigate("asistente-endeudamiento", { enfoque: "optimizar", indicador: "fondo", metaObjetivo: 3 })}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 5,
                    padding: "5px 11px",
                    borderRadius: 9,
                    border: "1px solid rgba(16, 185, 129, 0.35)",
                    background: "var(--paper)",
                    color: "var(--sage)",
                    fontSize: 11.5,
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  <Sparkles size={12} /> Optimizar con Gemini
                </button>
              </div>
            )}

            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 6, borderTop: "1px solid var(--line-soft)", marginTop: 14, paddingTop: 14, textAlign: "left" }}>
              <MiniStat icon={PiggyBank} label="En ahorro" value={formatMoney(ahorroTotal)} color="var(--sage)" compact />
              <MiniStat icon={Banknote} label="Gasto mensual" value={formatMoney(gastoMensualPromedio)} color="var(--stamp)" compact />
            </div>
          </>
        )}
      </div>
    </div>
  );

  const capacidadAhorroContent = (
    <div className="despensa-dashboard-card" style={{ padding: "1.35rem", textAlign: "center", position: "relative", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
      <div>
        <InfoTooltip>
          (Ingreso mensual estimado - Gasto mensual promedio) ÷ ingreso mensual estimado. Representa el
          porcentaje de tus ingresos disponible para ahorrar o invertir después de cubrir tus gastos reales. Los expertos
          recomiendan ahorrar al menos un 20%.
        </InfoTooltip>
        <div className="despensa-tab-font" style={{ fontSize: 14, fontWeight: 600, marginBottom: 4 }}>Capacidad de ahorro</div>

        {ingresoMensual === 0 ? (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, fontSize: 13, color: "var(--ink-soft)", padding: "24px 0" }}>
            <AlertTriangle size={15} />
            Configura al menos una fuente de ingreso activa (sección Ingresos) para calcular este KPI.
          </div>
        ) : (
          <>
            <GaugeChart value={Math.max(0, Math.min(pctCapacidadAhorro, 100))} maxValue={100} zones={ZONES_AHORRO} marks={[0, 10, 20, 35, 50, 100]} />
            <div style={{ marginTop: -18, marginBottom: 6 }}>
              <span className="despensa-mono" style={{ fontSize: 32, fontWeight: 700, color: clasificacionAhorro.color }}>
                {pctCapacidadAhorro.toFixed(1)}%
              </span>
            </div>
            <span
              className="despensa-tab-font"
              style={{ fontSize: 12, fontWeight: 600, padding: "3px 10px", borderRadius: 20, background: clasificacionAhorro.bg, color: clasificacionAhorro.color }}
            >
              {clasificacionAhorro.label}
            </span>
            {onNavigate && (
              <div style={{ marginTop: 10 }}>
                <button
                  type="button"
                  onClick={() => onNavigate("asistente-endeudamiento", { enfoque: "optimizar", indicador: "ahorro", metaObjetivo: 20 })}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 5,
                    padding: "5px 11px",
                    borderRadius: 9,
                    border: "1px solid rgba(16, 185, 129, 0.35)",
                    background: "var(--paper)",
                    color: "var(--sage)",
                    fontSize: 11.5,
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  <Sparkles size={12} /> Optimizar al 20% con Gemini
                </button>
              </div>
            )}

            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6, borderTop: "1px solid var(--line-soft)", marginTop: 14, paddingTop: 14, textAlign: "left" }}>
              <MiniStat icon={PiggyBank} label="Remanente" value={formatMoney(ahorroPotencialMensual)} color={ahorroPotencialMensual >= 0 ? "var(--sage)" : "var(--stamp)"} compact />
              <MiniStat icon={Briefcase} label="Ingreso" value={formatMoney(ingresoMensual)} color="var(--sage)" compact />
              <MiniStat icon={TrendingUp} label="Meta (20%)" value={formatMoney(ingresoMensual * 0.2)} color="var(--ink-soft)" compact />
            </div>
          </>
        )}
      </div>
    </div>
  );

  const metasContent = (
    <MetasSlideCard
      metasAhorro={metasAhorro}
      activos={activos}
      cuentas={cuentas}
      movimientos={movimientos}
      prestamos={prestamos}
      fuentesIngreso={fuentesIngreso}
      onNavigate={onNavigate}
    />
  );

  const climaContent = <ClimaCardInner />;

  const dolarContent = <DolarCard />;

  const gastoMesContent = (
    <div className="despensa-dashboard-card" style={{ padding: "1.35rem", minWidth: 0, height: "100%", display: "flex", flexDirection: "column" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14, flexShrink: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <TrendingUp size={16} style={{ color: "var(--ink-soft)" }} />
          <span className="despensa-tab-font" style={{ fontSize: 13.5, fontWeight: 600 }}>Gasto x Mes</span>
        </div>
        <SelectorAnio year={gastosPorMesYear} setYear={setGastosPorMesYear} anioActual={new Date().getFullYear()} />
      </div>
      <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
        <GastosPorMesChart movimientos={movimientos} year={gastosPorMesYear} setYear={setGastosPorMesYear} />
      </div>
    </div>
  );

  const gastoCategoriaContent = (
    <GastosPorCategoriaMesActual
      movimientos={movimientos}
      onNavigate={onNavigate}
    />
  );

  const inflacionContent = <InflacionCard />;
  const combustibleContent = <CombustibleCard presupuesto={presupuesto} diasCobro={diasCobro} />;
  const platoSugeridoContent = <PlatoSugeridoCard products={products} onNavigate={onNavigate} />;
  const saludContent = <SaludChequeosCard saludControles={saludControles} saludIndicadores={saludIndicadores} saludMedicos={saludMedicos} onNavigate={onNavigate} />;
  const habitosContent = <HabitosHoyCard habitos={habitos} habitosRegistro={habitosRegistro} onNavigate={onNavigate} />;
  const estadoServiciosContent = (
    <EstadoServiciosCard
      contratos={contratos}
      movimientos={movimientos}
      checklistTodos={checklistTodos}
      onNavigate={onNavigate}
    />
  );
  const accionesContent = <StocksCard cuentas={cuentas} onNavigate={onNavigate} />;

  const disponibleCuentasContent = (
    <DisponibleCuentasCard
      cuentas={cuentas}
      movimientos={movimientos}
      prestamos={prestamos}
      tarjetas={tarjetas}
      fuentesIngreso={fuentesIngreso}
      categoriasGasto={categoriasGasto}
      presupuesto={presupuesto}
      presupuestoYear={presupuestoYear}
      contratos={contratos}
      eventos={eventos}
      checklistTodos={checklistTodos}
      estrategiaDeudas={estrategiaDeudas}
      tipoCambio={tipoCambio}
      diasCobro={diasCobro}
      onNavigate={onNavigate}
    />
  );

  const balancesBancoPopularContent = (
    <section
              aria-label="Balances bancarios"
              style={{
                width: "100%",
                height: "100%",
                boxSizing: "border-box",
                padding: "16px 18px",
                borderRadius: 14,
                border: "1px solid var(--line)",
                background: "var(--card)",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, color: "var(--ink)", fontWeight: 700 }}>
                  <Landmark size={16} style={{ color: "var(--sage)" }} /> Balances Banco Popular
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <span style={{ color: "var(--ink-soft)", fontSize: 11.5 }}>
                    A la fecha: {bankBalances?.asOf?.toDate ? bankBalances.asOf.toDate().toLocaleDateString("es-DO") : "—"}
                  </span>
                  {canEditBankBalances && (
                    <button
                      type="button"
                      onClick={() => {
                        if (bankEditMode) {
                          setBankImportStatus("");
                          setBankEditMode(null);
                          setBankFocusItemId(null);
                        } else {
                          openManualBankEditor(null);
                        }
                      }}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 5,
                        border: "1px solid var(--line)",
                        borderRadius: 8,
                        padding: "5px 10px",
                        background: bankEditMode ? "var(--paper)" : "var(--sage-bg)",
                        color: bankEditMode ? "var(--ink)" : "var(--sage)",
                        cursor: "pointer",
                        fontSize: 11.5,
                        fontWeight: 600,
                      }}
                    >
                      {bankEditMode ? (
                        <>
                          <X size={12} /> Cerrar
                        </>
                      ) : (
                        <>
                          <Pencil size={12} /> Editar balances
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>

              {canEditBankBalances && bankEditMode === "manual" && (
                <form
                  onSubmit={handleSaveManualBankBalances}
                  style={{
                    marginBottom: 12,
                    padding: 12,
                    borderRadius: 11,
                    border: "1px solid var(--line)",
                    background: "var(--paper)",
                    display: "flex",
                    flexDirection: "column",
                    gap: 10,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                    <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "var(--ink-soft)", fontWeight: 600 }}>
                      <span>Fecha de corte:</span>
                      <input
                        type="date"
                        value={bankDraftDate}
                        max={getTodayInputDate()}
                        onChange={(e) => setBankDraftDate(e.target.value)}
                        style={{
                          padding: "4px 8px",
                          borderRadius: 7,
                          border: "1px solid var(--line)",
                          background: "var(--card)",
                          color: "var(--ink)",
                          fontSize: 11.5,
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={openJsonBankEditor}
                      style={{
                        border: "1px solid var(--line)",
                        borderRadius: 7,
                        padding: "4px 9px",
                        background: "transparent",
                        color: "var(--ink-soft)",
                        cursor: "pointer",
                        fontSize: 11,
                      }}
                    >
                      Modo JSON
                    </button>
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {bankDraftItems.map((row, idx) => (
                      <div
                        key={row.key}
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          gap: 6,
                          padding: "9px 10px",
                          borderRadius: 9,
                          background: "var(--card)",
                          border: bankFocusItemId && bankFocusItemId === row.id ? "1px solid var(--sage)" : "1px solid var(--line-soft, var(--line))",
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <input
                            type="text"
                            value={row.nombre}
                            maxLength={120}
                            onChange={(e) => handleUpdateBankDraftItem(row.key, "nombre", e.target.value)}
                            placeholder={`Producto ${idx + 1} (ej. Cuenta Corriente 4237)`}
                            aria-label={`Nombre del producto ${idx + 1}`}
                            style={{
                              flex: 1,
                              minWidth: 0,
                              boxSizing: "border-box",
                              padding: "6px 8px",
                              borderRadius: 7,
                              border: "1px solid var(--line)",
                              background: "var(--paper)",
                              color: "var(--ink)",
                              fontSize: 12,
                              fontWeight: 600,
                            }}
                          />
                          <button
                            type="button"
                            onClick={() => handleRemoveBankDraftItem(row.key)}
                            title="Eliminar producto"
                            aria-label={`Eliminar fila ${idx + 1}`}
                            style={{
                              width: 28,
                              height: 28,
                              flexShrink: 0,
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "center",
                              borderRadius: 7,
                              border: "1px solid var(--line)",
                              background: "transparent",
                              color: "var(--stamp)",
                              cursor: "pointer",
                            }}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                        <div
                          style={{
                            display: "grid",
                            gridTemplateColumns: "minmax(92px, 1fr) 74px minmax(105px, 1.3fr) 64px",
                            gap: 6,
                            alignItems: "center",
                          }}
                        >
                          <select
                            value={row.tipo}
                            onChange={(e) => handleUpdateBankDraftItem(row.key, "tipo", e.target.value)}
                            aria-label={`Tipo del producto ${idx + 1}`}
                            style={{
                              width: "100%",
                              minWidth: 0,
                              padding: "6px 6px",
                              borderRadius: 7,
                              border: "1px solid var(--line)",
                              background: "var(--paper)",
                              color: "var(--ink)",
                              fontSize: 11.5,
                            }}
                          >
                            <option value="cuenta">Cuenta</option>
                            <option value="tarjeta">Tarjeta</option>
                            <option value="prestamo">Préstamo</option>
                          </select>
                          <select
                            value={row.moneda}
                            onChange={(e) => handleUpdateBankDraftItem(row.key, "moneda", e.target.value)}
                            aria-label={`Moneda del producto ${idx + 1}`}
                            style={{
                              width: "100%",
                              minWidth: 0,
                              padding: "6px 6px",
                              borderRadius: 7,
                              border: "1px solid var(--line)",
                              background: "var(--paper)",
                              color: "var(--ink)",
                              fontSize: 11.5,
                            }}
                          >
                            <option value="DOP">RD$</option>
                            <option value="USD">US$</option>
                          </select>
                          <input
                            type="number"
                            inputMode="decimal"
                            step="0.01"
                            min="0"
                            value={row.saldo}
                            autoFocus={Boolean(bankFocusItemId && bankFocusItemId === row.id)}
                            onChange={(e) => handleUpdateBankDraftItem(row.key, "saldo", e.target.value)}
                            placeholder="0.00"
                            aria-label={`Balance del producto ${idx + 1}`}
                            className="despensa-mono"
                            style={{
                              width: "100%",
                              minWidth: 0,
                              boxSizing: "border-box",
                              padding: "6px 8px",
                              borderRadius: 7,
                              border: "1px solid var(--line)",
                              background: "var(--paper)",
                              color: "var(--ink)",
                              fontSize: 12,
                              textAlign: "right",
                              fontWeight: 600,
                            }}
                          />
                          <input
                            type="text"
                            inputMode="numeric"
                            maxLength={4}
                            value={row.ultimo4}
                            onChange={(e) => handleUpdateBankDraftItem(row.key, "ultimo4", e.target.value)}
                            placeholder="Últ. 4"
                            title="Últimos 4 dígitos (opcional)"
                            aria-label={`Últimos 4 dígitos ${idx + 1}`}
                            className="despensa-mono"
                            style={{
                              width: "100%",
                              minWidth: 0,
                              boxSizing: "border-box",
                              padding: "6px 6px",
                              borderRadius: 7,
                              border: "1px solid var(--line)",
                              background: "var(--paper)",
                              color: "var(--ink)",
                              fontSize: 11.5,
                              textAlign: "center",
                            }}
                          />
                        </div>
                        {row.tipo === "tarjeta" && (tarjetas || []).length > 0 && (
                          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", paddingTop: 2 }}>
                            <CreditCard size={12} style={{ color: "var(--sage)", flexShrink: 0 }} />
                            <select
                              value={row._tarjetaId || findMatchingTarjetaForBankItem(row, tarjetas)?.id || ""}
                              onChange={(e) => handleLinkBankDraftTarjeta(row.key, e.target.value)}
                              aria-label={`Enlazar tarjeta del producto ${idx + 1}`}
                              style={{
                                flex: 1,
                                minWidth: 160,
                                padding: "5px 7px",
                                borderRadius: 7,
                                border: "1px solid var(--line)",
                                background: "var(--paper)",
                                color: "var(--ink)",
                                fontSize: 11,
                              }}
                            >
                              <option value="">Enlazar con tarjeta del módulo Tarjetas…</option>
                              {(tarjetas || []).map((t) => (
                                <option key={t.id} value={t.id}>
                                  {t.nombre}{t.ultimos4 ? ` · ••••${t.ultimos4}` : ""}{t.entidadName ? ` (${t.entidadName})` : ""}
                                </option>
                              ))}
                            </select>
                            {(row._tarjetaId || findMatchingTarjetaForBankItem(row, tarjetas)) && (
                              <span style={{ fontSize: 10.5, color: "var(--sage)", fontWeight: 600 }}>
                                Enlazada con Tarjetas
                              </span>
                            )}
                          </div>
                        )}
                        {row.tipo === "prestamo" && (prestamos || []).length > 0 && (
                          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", paddingTop: 2 }}>
                            <Banknote size={12} style={{ color: "var(--sage)", flexShrink: 0 }} />
                            <select
                              value={row._prestamoId || findMatchingPrestamoForBankItem(row, prestamos)?.id || ""}
                              onChange={(e) => handleLinkBankDraftPrestamo(row.key, e.target.value)}
                              aria-label={`Enlazar préstamo del producto ${idx + 1}`}
                              style={{
                                flex: 1,
                                minWidth: 160,
                                padding: "5px 7px",
                                borderRadius: 7,
                                border: "1px solid var(--line)",
                                background: "var(--paper)",
                                color: "var(--ink)",
                                fontSize: 11,
                              }}
                            >
                              <option value="">Enlazar con préstamo del módulo Préstamos…</option>
                              {(prestamos || []).filter((p) => !p.esMicrocredito).map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.numero || "Préstamo"}{p.entidadName ? ` · ${p.entidadName}` : ""} (Pend: {formatMoney(getLiveSaldoPrestamo(p))})
                                </option>
                              ))}
                            </select>
                            {(row._prestamoId || findMatchingPrestamoForBankItem(row, prestamos)) && (
                              <span style={{ fontSize: 10.5, color: "var(--sage)", fontWeight: 600 }}>
                                Enlazado con Préstamos
                              </span>
                            )}
                          </div>
                        )}
                        {row.tipo === "cuenta" && (cuentas || []).length > 0 && (
                          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", paddingTop: 2 }}>
                            <Vault size={12} style={{ color: "var(--sage)", flexShrink: 0 }} />
                            <select
                              value={row._cuentaId || findMatchingCuentaForBankItem(row, cuentas)?.id || ""}
                              onChange={(e) => handleLinkBankDraftCuenta(row.key, e.target.value)}
                              aria-label={`Enlazar cuenta del producto ${idx + 1}`}
                              style={{
                                flex: 1,
                                minWidth: 160,
                                padding: "5px 7px",
                                borderRadius: 7,
                                border: "1px solid var(--line)",
                                background: "var(--paper)",
                                color: "var(--ink)",
                                fontSize: 11,
                              }}
                            >
                              <option value="">Enlazar con cuenta del módulo Cuentas…</option>
                              {(cuentas || []).map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.nombre}{c.numeroCuenta ? ` · ${c.numeroCuenta}` : ""}{c.entidadName ? ` (${c.entidadName})` : ""}
                                </option>
                              ))}
                            </select>
                            {(row._cuentaId || findMatchingCuentaForBankItem(row, cuentas)) && (
                              <span style={{ fontSize: 10.5, color: "var(--sage)", fontWeight: 600 }}>
                                Enlazada con Cuentas
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                    {bankDraftItems.length === 0 && (
                      <div style={{ fontSize: 11.5, color: "var(--ink-soft)", padding: "4px 2px" }}>
                        No hay productos en la lista. Agrega uno o guarda para dejar los balances en blanco.
                      </div>
                    )}
                  </div>

                  {bankImportStatus && (
                    <div role="alert" style={{ color: "var(--stamp)", fontSize: 11.5 }}>
                      {bankImportStatus}
                    </div>
                  )}

                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap", paddingTop: 2 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                      <button
                        type="button"
                        disabled={bankDraftItems.length >= 30}
                        onClick={handleAddBankDraftItem}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 5,
                          border: "1px solid var(--line)",
                          borderRadius: 8,
                          padding: "6px 10px",
                          background: "var(--card)",
                          color: "var(--ink)",
                          cursor: bankDraftItems.length >= 30 ? "not-allowed" : "pointer",
                          fontSize: 11.5,
                          fontWeight: 600,
                          opacity: bankDraftItems.length >= 30 ? 0.5 : 1,
                        }}
                      >
                        <Plus size={13} /> Agregar producto
                      </button>
                      {(tarjetas || []).length > 0 && (
                        <button
                          type="button"
                          disabled={bankDraftItems.length >= 30}
                          onClick={handleImportTarjetasToDraft}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 5,
                            border: "1px solid var(--line)",
                            borderRadius: 8,
                            padding: "6px 10px",
                            background: "var(--sage-bg)",
                            color: "var(--sage)",
                            cursor: bankDraftItems.length >= 30 ? "not-allowed" : "pointer",
                            fontSize: 11.5,
                            fontWeight: 600,
                            opacity: bankDraftItems.length >= 30 ? 0.5 : 1,
                          }}
                        >
                          <CreditCard size={13} /> Traer tarjeta
                        </button>
                      )}
                      {(prestamos || []).some((p) => !p.esMicrocredito && p.estado !== "Pagado") && (
                        <button
                          type="button"
                          disabled={bankDraftItems.length >= 30}
                          onClick={handleImportPrestamosToDraft}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 5,
                            border: "1px solid var(--line)",
                            borderRadius: 8,
                            padding: "6px 10px",
                            background: "var(--sage-bg)",
                            color: "var(--sage)",
                            cursor: bankDraftItems.length >= 30 ? "not-allowed" : "pointer",
                            fontSize: 11.5,
                            fontWeight: 600,
                            opacity: bankDraftItems.length >= 30 ? 0.5 : 1,
                          }}
                        >
                          <Banknote size={13} /> Traer préstamo
                        </button>
                      )}
                      {(cuentas || []).length > 0 && (
                        <button
                          type="button"
                          disabled={bankDraftItems.length >= 30}
                          onClick={handleImportCuentasToDraft}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 5,
                            border: "1px solid var(--line)",
                            borderRadius: 8,
                            padding: "6px 10px",
                            background: "var(--sage-bg)",
                            color: "var(--sage)",
                            cursor: bankDraftItems.length >= 30 ? "not-allowed" : "pointer",
                            fontSize: 11.5,
                            fontWeight: 600,
                            opacity: bankDraftItems.length >= 30 ? 0.5 : 1,
                          }}
                        >
                          <Vault size={13} /> Traer cuenta
                        </button>
                      )}
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <button
                        type="button"
                        onClick={() => {
                          setBankImportStatus("");
                          setBankEditMode(null);
                          setBankFocusItemId(null);
                        }}
                        style={{
                          border: "1px solid var(--line)",
                          borderRadius: 8,
                          padding: "6px 11px",
                          background: "transparent",
                          color: "var(--ink-soft)",
                          cursor: "pointer",
                          fontSize: 11.5,
                          fontWeight: 600,
                        }}
                      >
                        Cancelar
                      </button>
                      <button
                        type="submit"
                        disabled={bankImportSaving}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 5,
                          border: 0,
                          borderRadius: 8,
                          padding: "6px 13px",
                          background: "var(--sage)",
                          color: "#fff",
                          cursor: bankImportSaving ? "wait" : "pointer",
                          fontSize: 11.5,
                          fontWeight: 600,
                          opacity: bankImportSaving ? 0.65 : 1,
                        }}
                      >
                        <Check size={13} /> {bankImportSaving ? "Guardando…" : "Guardar cambios"}
                      </button>
                    </div>
                  </div>
                </form>
              )}

              {canEditBankBalances && bankEditMode === "json" && (
                <div style={{ marginBottom: 12, padding: 12, borderRadius: 11, border: "1px solid var(--line)", background: "var(--paper)" }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 8, flexWrap: "wrap" }}>
                    <p style={{ margin: 0, color: "var(--ink-soft)", fontSize: 11.5 }}>
                      Pega JSON con fecha de corte y balances para importar rápido.
                    </p>
                    <button
                      type="button"
                      onClick={() => openManualBankEditor(null)}
                      style={{
                        border: "1px solid var(--line)",
                        borderRadius: 7,
                        padding: "4px 9px",
                        background: "var(--card)",
                        color: "var(--ink)",
                        cursor: "pointer",
                        fontSize: 11,
                        fontWeight: 600,
                      }}
                    >
                      Volver a edición manual
                    </button>
                  </div>
                  <textarea
                    aria-label="Balances Banco Popular en JSON"
                    value={bankImportJson}
                    onChange={(event) => setBankImportJson(event.target.value)}
                    placeholder={'{\n  "asOf": "2026-12-17T12:00:00-04:00",\n  "items": [{ "id": "cuenta_4237", "tipo": "cuenta", "nombre": "Cuenta terminada en 4237", "moneda": "DOP", "saldo": 0, "ultimo4": "4237" }]\n}'}
                    rows={7}
                    style={{ display: "block", boxSizing: "border-box", width: "100%", resize: "vertical", padding: 10, borderRadius: 8, border: "1px solid var(--line)", background: "var(--card)", color: "var(--ink)", fontFamily: "monospace", fontSize: 11 }}
                  />
                  {bankImportStatus && <div role="alert" style={{ marginTop: 7, color: "var(--stamp)", fontSize: 11.5 }}>{bankImportStatus}</div>}
                  <button type="button" disabled={bankImportSaving || !bankImportJson.trim()} onClick={handleSaveBankBalances} style={{ marginTop: 8, border: 0, borderRadius: 8, padding: "7px 12px", background: "var(--ink)", color: "var(--paper)", cursor: bankImportSaving ? "wait" : "pointer", fontSize: 11.5, opacity: bankImportSaving || !bankImportJson.trim() ? 0.6 : 1 }}>
                    {bankImportSaving ? "Guardando…" : "Guardar en Firestore"}
                  </button>
                </div>
              )}

              {!bankEditMode && canEditBankBalances && bankImportStatus && (
                <div role="status" style={{ marginBottom: 8, color: bankImportStatus.startsWith("Ingresa") || bankImportStatus.startsWith("No se pudo") ? "var(--stamp)" : "var(--sage)", fontSize: 11.5, fontWeight: 600 }}>
                  {bankImportStatus}
                </div>
              )}

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 8 }}>
                {(bankBalances?.items || []).map((item) => {
                  const matchedTarjeta = item.tipo === "tarjeta" ? findMatchingTarjetaForBankItem(item, tarjetas) : null;
                  const matchedPrestamo = item.tipo === "prestamo" ? findMatchingPrestamoForBankItem(item, prestamos) : null;
                  const matchedCuenta =
                    item.tipo === "cuenta" && item.moneda !== "USD"
                      ? findMatchingCuentaForBankItem(item, cuentas)
                      : null;

                  let liveModuleSaldo = null;
                  let linkLabel = "";
                  let linkTab = null;
                  let LinkIcon = ExternalLink;
                  let moduloSyncTitle = "";

                  if (matchedTarjeta) {
                    liveModuleSaldo =
                      item.moneda === "USD"
                        ? matchedTarjeta.tieneMonedaSecundaria && matchedTarjeta.saldoActualUSD != null
                          ? Number(matchedTarjeta.saldoActualUSD)
                          : null
                        : matchedTarjeta.saldoActual != null
                        ? Number(matchedTarjeta.saldoActual)
                        : null;
                    linkLabel = `Enlazada · Tarjetas ${matchedTarjeta.ultimos4 ? `••••${matchedTarjeta.ultimos4}` : ""}`.trim();
                    linkTab = "tarjetas";
                    LinkIcon = CreditCard;
                    moduloSyncTitle = `Tarjetas (${matchedTarjeta.nombre})`;
                  } else if (matchedPrestamo) {
                    liveModuleSaldo = getLiveSaldoPrestamo(matchedPrestamo);
                    linkLabel = `Enlazado · Préstamos${matchedPrestamo.numero ? ` (${matchedPrestamo.numero})` : ""}`;
                    linkTab = "prestamos";
                    LinkIcon = Banknote;
                    moduloSyncTitle = `Préstamos (${matchedPrestamo.numero || matchedPrestamo.concepto || matchedPrestamo.entidadName})`;
                  } else if (matchedCuenta) {
                    liveModuleSaldo = getLiveSaldoCuenta(matchedCuenta);
                    linkLabel = `Enlazada · Cuentas${matchedCuenta.numeroCuenta ? ` (${matchedCuenta.numeroCuenta.slice(-4)})` : ""}`;
                    linkTab = "cuentas";
                    LinkIcon = Vault;
                    moduloSyncTitle = `Cuentas (${matchedCuenta.nombre})`;
                  }

                  const hayDiferenciaModulo =
                    liveModuleSaldo != null &&
                    Number.isFinite(liveModuleSaldo) &&
                    Math.abs(liveModuleSaldo - (Number(item.saldo) || 0)) >= 0.01;
                  const isInlineEditing = canEditBankBalances && !bankEditMode && inlineEditBankItemId === item.id;

                  return (
                    <div key={item.id} style={{ display: "flex", flexDirection: "column", gap: 6, padding: "9px 11px", borderRadius: 9, background: "var(--paper)" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 12, color: "var(--ink)", fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.nombre}</div>
                          <div style={{ fontSize: 10.5, color: "var(--ink-soft)", textTransform: "capitalize" }}>
                            {item.tipo}{item.ultimo4 ? ` · ••••${item.ultimo4}` : ""}
                          </div>
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                          {isInlineEditing ? (
                            <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                              <span className="despensa-mono" style={{ fontSize: 11, color: "var(--ink-soft)" }}>
                                {item.moneda === "USD" ? "US$" : "RD$"}
                              </span>
                              <input
                                type="number"
                                inputMode="decimal"
                                step="0.01"
                                min="0"
                                autoFocus
                                onFocus={(e) => e.target.select()}
                                value={inlineEditBankValue}
                                onChange={(e) => setInlineEditBankValue(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    e.preventDefault();
                                    saveInlineEditBankItem(item);
                                  } else if (e.key === "Escape") {
                                    cancelInlineEditBankItem();
                                  }
                                }}
                                aria-label={`Editar balance de ${item.nombre}`}
                                className="despensa-mono"
                                style={{
                                  width: 96,
                                  padding: "3px 6px",
                                  fontSize: 12.5,
                                  fontWeight: 700,
                                  border: "1px solid var(--sage)",
                                  borderRadius: 6,
                                  textAlign: "right",
                                  background: "var(--card)",
                                  color: "var(--ink)",
                                }}
                              />
                              <button
                                type="button"
                                disabled={inlineEditBankSaving}
                                onClick={() => saveInlineEditBankItem(item)}
                                title="Guardar y aplicar en módulo (Enter)"
                                aria-label={`Guardar balance de ${item.nombre}`}
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "center",
                                  width: 22,
                                  height: 22,
                                  background: "var(--sage)",
                                  color: "#fff",
                                  border: "none",
                                  borderRadius: 6,
                                  cursor: inlineEditBankSaving ? "wait" : "pointer",
                                  flexShrink: 0,
                                }}
                              >
                                <Check size={11} />
                              </button>
                              <button
                                type="button"
                                onClick={cancelInlineEditBankItem}
                                title="Cancelar (Esc)"
                                aria-label={`Cancelar edición de ${item.nombre}`}
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "center",
                                  width: 22,
                                  height: 22,
                                  background: "transparent",
                                  color: "var(--ink-soft)",
                                  border: "1px solid var(--line)",
                                  borderRadius: 6,
                                  cursor: "pointer",
                                  flexShrink: 0,
                                }}
                              >
                                <X size={11} />
                              </button>
                            </div>
                          ) : (
                            <>
                              <strong
                                className="despensa-mono"
                                onDoubleClick={() => startInlineEditBankItem(item)}
                                title={canEditBankBalances && !bankEditMode ? "Doble clic para editar este balance y aplicarlo en su módulo" : undefined}
                                style={{
                                  whiteSpace: "nowrap",
                                  fontSize: 12.5,
                                  color: "var(--ink)",
                                  cursor: canEditBankBalances && !bankEditMode ? "text" : "default",
                                  borderBottom: canEditBankBalances && !bankEditMode ? "1px dashed var(--line)" : "none",
                                  paddingBottom: 1,
                                }}
                              >
                                {item.moneda === "USD" ? "US$" : "RD$"} {Number(item.saldo).toLocaleString("es-DO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              </strong>
                              {canEditBankBalances && !bankEditMode && (
                                <button
                                  type="button"
                                  onClick={() => openManualBankEditor(item.id)}
                                  title={`Editar ${item.nombre}`}
                                  aria-label={`Editar ${item.nombre}`}
                                  style={{
                                    width: 24,
                                    height: 24,
                                    display: "inline-flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    borderRadius: 6,
                                    border: "1px solid var(--line)",
                                    background: "var(--card)",
                                    color: "var(--ink-soft)",
                                    cursor: "pointer",
                                  }}
                                >
                                  <Pencil size={11} />
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                      {linkTab && (
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, flexWrap: "wrap", paddingTop: 4, borderTop: "1px solid var(--line-soft, var(--line))" }}>
                          <button
                            type="button"
                            onClick={() => onNavigate && onNavigate(linkTab)}
                            title={`Abrir en ${moduloSyncTitle}`}
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 4,
                              padding: "2px 7px",
                              borderRadius: 6,
                              border: "1px solid var(--line)",
                              background: "var(--sage-bg)",
                              color: "var(--sage)",
                              fontSize: 10.5,
                              fontWeight: 600,
                              cursor: "pointer",
                            }}
                          >
                            <LinkIcon size={10} />
                            {linkLabel}
                            <ExternalLink size={9} />
                          </button>
                          {hayDiferenciaModulo && canEditBankBalances && (
                            <button
                              type="button"
                              disabled={bankImportSaving}
                              onClick={() => handleSyncBankItemFromModule(item, liveModuleSaldo, moduloSyncTitle)}
                              title={`Traer saldo actual desde ${moduloSyncTitle} (${item.moneda === "USD" ? "US$" : "RD$"} ${liveModuleSaldo.toLocaleString("es-DO", { minimumFractionDigits: 2 })})`}
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 4,
                                padding: "2px 7px",
                                borderRadius: 6,
                                border: "1px solid var(--line)",
                                background: "var(--card)",
                                color: "var(--ink)",
                                fontSize: 10.5,
                                fontWeight: 600,
                                cursor: bankImportSaving ? "wait" : "pointer",
                              }}
                            >
                              <RefreshCw size={10} />
                              Sincronizar ({item.moneda === "USD" ? "US$" : "RD$"} {liveModuleSaldo.toLocaleString("es-DO", { minimumFractionDigits: 2 })})
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              {canEditBankBalances && !bankEditMode && (bankBalances?.items?.length > 0) && (
                <div style={{ marginTop: 8, fontSize: 10.5, color: "var(--ink-soft)" }}>
                  Tip: da doble clic sobre cualquier valor para editarlo al instante y aplicarlo en su módulo enlazado.
                </div>
              )}
              {!(bankBalances?.items?.length > 0) && !bankEditMode && (
                <div style={{ padding: "10px 12px", borderRadius: 9, background: "var(--paper)", color: "var(--ink-soft)", fontSize: 11.5, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                  <span>No hay balances guardados para esta cuenta.</span>
                  {canEditBankBalances && (
                    <button
                      type="button"
                      onClick={() => openManualBankEditor(null)}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 5,
                        border: "1px solid var(--line)",
                        borderRadius: 7,
                        padding: "5px 10px",
                        background: "var(--card)",
                        color: "var(--ink)",
                        cursor: "pointer",
                        fontSize: 11.5,
                        fontWeight: 600,
                      }}
                    >
                      <Plus size={12} /> Agregar balance manual
                    </button>
                  )}
                </div>
              )}
            </section>
  );

  const SECTION_CONTENT = {
    disponibleCuentas: disponibleCuentasContent,
    balancesBancoPopular: balancesBancoPopularContent,
    endeudamiento: endeudamientoContent,
    fondoEmergencia: fondoEmergenciaContent,
    capacidadAhorro: capacidadAhorroContent,
    salud: saludContent,
    habitos: habitosContent,
    estadoServicios: estadoServiciosContent,
    metas: metasContent,
    clima: climaContent,
    dolar: dolarContent,
    gastoMes: gastoMesContent,
    gastoCategoria: gastoCategoriaContent,
    inflacion: inflacionContent,
    combustible: combustibleContent,
    platoSugerido: platoSugeridoContent,
    acciones: accionesContent,
  };

  const hayCambiosOrden = useMemo(() => {
    const defaultSet = new Set(DEFAULT_TWO_COL_MODULES);
    const cambioAncho =
      twoColModules.size !== defaultSet.size ||
      [...twoColModules].some((id) => !defaultSet.has(id));
    return cambioAncho || JSON.stringify(orden) !== JSON.stringify(modulosDisponibles);
  }, [orden, modulosDisponibles, twoColModules]);

  const restablecerOrden = () => {
    setOrden(modulosDisponibles);
    saveInicioOrden(modulosDisponibles);
    const defaultSet = new Set(DEFAULT_TWO_COL_MODULES);
    setTwoColModules(defaultSet);
    try {
      localStorage.setItem("smart-finance-inicio-two-cols-v1", JSON.stringify([...defaultSet]));
    } catch {}
  };

  const modulosOcultosCount = modulosDisponibles.length - orden.length;

  return (
    <div>
      <style>{`
        @media (min-width: 900px) {
          .inicio-col-span-2 {
            grid-column: span 2 !important;
          }
        }
      `}</style>

      {/* Barra superior de personalización y control de módulos */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: 14,
          flexWrap: "wrap",
          gap: 10,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, color: "var(--ink-soft)" }}>
          <LayoutGrid size={15} style={{ color: "var(--sage)" }} />
          <span style={{ fontWeight: 600, color: "var(--ink)" }}>{orden.length} de {modulosDisponibles.length} módulos</span>
          <span>· Arrastra para ordenar o personaliza tu panel</span>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <button
            onClick={() => setModalModulosAbierto(true)}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "6px 12px",
              fontSize: 12,
              fontWeight: 600,
              borderRadius: 8,
              background: "var(--card)",
              border: "1px solid var(--line)",
              color: "var(--ink)",
              cursor: "pointer",
              boxShadow: "0 1px 2px rgba(0,0,0,0.04)",
            }}
            title="Agregar o quitar módulos de la pantalla principal"
          >
            <SlidersHorizontal size={13} style={{ color: "var(--sage)" }} />
            Gestionar módulos
            {modulosOcultosCount > 0 && (
              <span
                style={{
                  padding: "1px 6px",
                  borderRadius: 10,
                  fontSize: 10.5,
                  background: "var(--amber-bg)",
                  color: "var(--amber)",
                  fontWeight: 700,
                }}
              >
                +{modulosOcultosCount} ocultos
              </span>
            )}
          </button>

          {hayCambiosOrden && (
            <button
              onClick={restablecerOrden}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
                fontSize: 12,
                padding: "6px 12px",
                borderRadius: 8,
                background: "var(--paper)",
                border: "1px solid var(--line)",
                color: "var(--ink-soft)",
                cursor: "pointer",
              }}
              title="Restablecer el orden y visibilidad predeterminados"
            >
              <RefreshCw size={11} /> Restablecer
            </button>
          )}
        </div>
      </div>

      {orden.length === 0 ? (
        <div
          style={{
            background: "var(--card)",
            border: "1px dashed var(--line)",
            borderRadius: 12,
            padding: "3rem 1.5rem",
            textAlign: "center",
            maxWidth: 480,
            margin: "2rem auto",
          }}
        >
          <SlidersHorizontal size={36} style={{ color: "var(--ink-soft)", margin: "0 auto 12px" }} />
          <div className="despensa-tab-font" style={{ fontSize: 16, fontWeight: 700, marginBottom: 6 }}>
            No hay módulos visibles en Inicio
          </div>
          <div style={{ fontSize: 13, color: "var(--ink-soft)", lineHeight: 1.5, marginBottom: 18 }}>
            Has ocultado todos los módulos de tu pantalla principal. Puedes elegir cuáles activar desde el panel de gestión.
          </div>
          <div style={{ display: "flex", justifyContent: "center", gap: 10 }}>
            <button
              onClick={() => setModalModulosAbierto(true)}
              style={{
                padding: "8px 16px",
                background: "var(--sage)",
                color: "#fff",
                border: "none",
                borderRadius: 8,
                fontSize: 13,
                fontWeight: 600,
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
              }}
            >
              <SlidersHorizontal size={14} /> Seleccionar módulos
            </button>
            <button
              onClick={handleMostrarTodos}
              style={{
                padding: "8px 16px",
                background: "var(--paper)",
                border: "1px solid var(--line)",
                color: "var(--ink)",
                borderRadius: 8,
                fontSize: 13,
                fontWeight: 500,
                cursor: "pointer",
              }}
            >
              Mostrar todos
            </button>
          </div>
        </div>
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext items={orden} strategy={rectSortingStrategy}>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(min(300px, 100%), 1fr))",
                gridAutoFlow: "dense",
                gap: 16,
                alignItems: "stretch",
              }}
            >
              {orden.map((id, idx) => (
                <SortableCard
                  key={id}
                  id={id}
                  isTwoCols={twoColModules.has(id)}
                  canMoveLeft={idx > 0}
                  canMoveRight={idx < orden.length - 1}
                  onMoveStep={handleMoveStep}
                  onToggleWidth={handleToggleWidth}
                  onRemove={handleQuitarModulo}
                >
                  {SECTION_CONTENT[id]}
                </SortableCard>
              ))}
            </div>
          </SortableContext>
        </DndContext>
      )}

      {/* Modal para agregar y quitar módulos */}
      {modalModulosAbierto && (() => {
        const modulosModal = (
        <div
          onClick={() => setModalModulosAbierto(false)}
          style={{
            position: "fixed",
            inset: 0,
            width: "100vw",
            height: "100dvh",
            background: "rgba(0, 0, 0, 0.6)",
            backdropFilter: "blur(3px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 9999,
            padding: 14,
            boxSizing: "border-box",
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: "var(--card)",
              border: "1px solid var(--line)",
              borderRadius: 14,
              width: "100%",
              maxWidth: 580,
              maxHeight: "calc(100dvh - 28px)",
              margin: "auto",
              display: "flex",
              flexDirection: "column",
              boxShadow: "0 20px 40px rgba(0,0,0,0.35)",
              overflow: "hidden",
            }}
          >
            {/* Cabecera */}
            <div
              style={{
                padding: "16px 20px",
                borderBottom: "1px solid var(--line)",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <SlidersHorizontal size={17} style={{ color: "var(--sage)" }} />
                <div>
                  <div className="despensa-tab-font" style={{ fontSize: 15, fontWeight: 700, color: "var(--ink)" }}>
                    Gestionar módulos de Inicio
                  </div>
                  <div style={{ fontSize: 11.5, color: "var(--ink-soft)" }}>
                    Elige qué tarjetas mostrar u ocultar en tu pantalla principal
                  </div>
                </div>
              </div>
              <button
                onClick={() => setModalModulosAbierto(false)}
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: 6,
                  border: "1px solid var(--line)",
                  background: "var(--paper)",
                  color: "var(--ink-soft)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: "pointer",
                }}
              >
                <X size={15} />
              </button>
            </div>

            {/* Lista de módulos con toggles */}
            <div style={{ padding: "16px 20px", overflowY: "auto", flex: 1, display: "flex", flexDirection: "column", gap: 10 }}>
              {modulosDisponibles.map((modId) => {
                const info = MODULOS_INFO[modId] || { nombre: modId, descripcion: "", icon: Target };
                const Icon = info.icon;
                const estaActivo = orden.includes(modId);

                return (
                  <div
                    key={modId}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 12,
                      padding: "10px 14px",
                      borderRadius: 10,
                      background: estaActivo ? "var(--paper)" : "rgba(0,0,0,0.02)",
                      border: estaActivo ? "1px solid var(--line)" : "1px dashed var(--line-soft)",
                      transition: "all 0.15s ease",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0, flex: 1 }}>
                      <div
                        style={{
                          width: 36,
                          height: 36,
                          borderRadius: 8,
                          background: estaActivo ? "var(--sage-bg)" : "var(--paper)",
                          color: estaActivo ? "var(--sage)" : "var(--ink-soft)",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          flexShrink: 0,
                          border: "1px solid var(--line-soft)",
                        }}
                      >
                        <Icon size={18} />
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 600, color: estaActivo ? "var(--ink)" : "var(--ink-soft)", lineHeight: 1.3 }}>
                          {info.nombre}
                        </div>
                        <div style={{ fontSize: 11, color: "var(--ink-soft)", lineHeight: 1.3, marginTop: 1 }}>
                          {info.descripcion}
                        </div>
                      </div>
                    </div>

                    <button
                      onClick={() => handleToggleModulo(modId)}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 5,
                        padding: "5px 12px",
                        borderRadius: 20,
                        fontSize: 11.5,
                        fontWeight: 600,
                        border: "none",
                        cursor: "pointer",
                        background: estaActivo ? "var(--sage)" : "var(--paper)",
                        color: estaActivo ? "#fff" : "var(--ink-soft)",
                        boxShadow: estaActivo ? "0 2px 6px rgba(86, 171, 95, 0.25)" : "none",
                        transition: "all 0.2s ease",
                      }}
                    >
                      {estaActivo ? (
                        <>
                          <Check size={12} /> Visible
                        </>
                      ) : (
                        <>
                          <Plus size={12} /> Agregar
                        </>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Footer */}
            <div
              style={{
                padding: "12px 20px",
                borderTop: "1px solid var(--line)",
                background: "var(--paper)",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: 8,
              }}
            >
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  onClick={handleMostrarTodos}
                  style={{
                    padding: "6px 12px",
                    borderRadius: 7,
                    fontSize: 12,
                    fontWeight: 500,
                    background: "var(--card)",
                    border: "1px solid var(--line)",
                    color: "var(--ink)",
                    cursor: "pointer",
                  }}
                >
                  Mostrar todos
                </button>
                <button
                  onClick={restablecerOrden}
                  style={{
                    padding: "6px 12px",
                    borderRadius: 7,
                    fontSize: 12,
                    fontWeight: 500,
                    background: "var(--card)",
                    border: "1px solid var(--line)",
                    color: "var(--ink-soft)",
                    cursor: "pointer",
                  }}
                >
                  Restablecer
                </button>
              </div>

              <button
                onClick={() => setModalModulosAbierto(false)}
                style={{
                  padding: "7px 18px",
                  borderRadius: 7,
                  fontSize: 12.5,
                  fontWeight: 600,
                  background: "var(--ink)",
                  color: "var(--paper)",
                  border: "none",
                  cursor: "pointer",
                }}
              >
                Listo
              </button>
            </div>
          </div>
        </div>
        );
        return typeof document !== "undefined" ? createPortal(modulosModal, document.body) : modulosModal;
      })()}
    </div>
  );
}

function InfoTooltip({ children }) {
  const [show, setShow] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!show) return;
    const onClickOutside = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setShow(false);
    };
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, [show]);

  return (
    <div ref={ref} style={{ position: "absolute", top: 12, right: 12 }}>
      <button
        onClick={() => setShow((s) => !s)}
        onMouseEnter={() => setShow(true)}
        onMouseLeave={() => setShow(false)}
        title="¿Cómo se calcula?"
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          width: 20,
          height: 20,
          borderRadius: "50%",
          border: "1px solid var(--line)",
          background: "var(--paper)",
          color: "var(--ink-soft)",
          cursor: "pointer",
          fontSize: 11,
          fontWeight: 700,
          fontFamily: "Georgia, serif",
        }}
      >
        i
      </button>
      {show && (
        <div
          onMouseEnter={() => setShow(true)}
          onMouseLeave={() => setShow(false)}
          style={{
            position: "absolute",
            top: "calc(100% + 8px)",
            right: 0,
            width: 220,
            background: "var(--card)",
            border: "1px solid var(--line)",
            borderRadius: 8,
            padding: "9px 11px",
            fontSize: 11,
            lineHeight: 1.5,
            color: "var(--ink-soft)",
            textAlign: "left",
            boxShadow: "0 8px 24px rgba(0,0,0,0.24)",
            zIndex: 80,
          }}
        >
          {children}
        </div>
      )}
    </div>
  );
}

function MiniStat({ icon: Icon, label, value, color, compact, onClick, tooltip }) {
  const interactive = typeof onClick === "function";
  return (
    <div
      role={interactive ? "button" : undefined}
      tabIndex={interactive ? 0 : undefined}
      onClick={onClick}
      onKeyDown={
        interactive
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onClick();
              }
            }
          : undefined
      }
      title={tooltip || (compact ? `${label}: ${value}` : undefined)}
      style={{
        minWidth: 0,
        cursor: interactive ? "pointer" : "default",
        touchAction: interactive ? "manipulation" : undefined,
        WebkitTapHighlightColor: interactive ? "transparent" : undefined,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 4,
          fontSize: compact ? 9 : 10.5,
          color: "var(--ink-soft)",
          textTransform: "uppercase",
          letterSpacing: "0.02em",
          marginBottom: 3,
          whiteSpace: compact ? "nowrap" : "normal",
          overflow: compact ? "hidden" : "visible",
          textOverflow: compact ? "ellipsis" : "clip",
        }}
      >
        <Icon size={compact ? 10 : 11} style={{ flexShrink: 0 }} />
        {label}
      </div>
      <div
        className="despensa-mono"
        style={{ fontSize: compact ? 12 : 14, fontWeight: 600, color, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}
      >
        {value}
      </div>
    </div>
  );
}
