Warning: truncated output (original token count: 60020)
Total output lines: 5971

import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { DndContext, closestCenter, PointerSensor, useSensor, useSensors } from "@dnd-kit/core";
import { SortableContext, rectSortingStrategy, useSortable, arrayMove } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Banknote, CreditCard, Briefcase, AlertTriangle, TrendingUp, TrendingDown, DollarSign, RefreshCw, LineChart, Settings, Plus, Trash2, X, PiggyBank, GripVertical, PieChart as PieChartIcon, ChevronLeft as ChevronLeftIcon, ChevronRight as ChevronRightIcon, Sun, Cloud, CloudRain, CloudLightning, CloudFog, CloudSnow, Fuel, Pencil, Receipt, SquareParking, UtensilsCrossed, Sparkles, Clock, ChefHat, CheckCircle2, Coffee, Dumbbell, Church, Wrench, Car, Scissors, HeartPulse, Stethoscope, Pill, Repeat, Wifi, Home, ShoppingBag, Shirt, GraduationCap, Baby, Dog, Gift, Plane, Bus, Music, Film, Gamepad2, BookOpen, Calendar, Target, SlidersHorizontal, Eye, EyeOff, LayoutGrid, Check, Shield, WashingMachine, Refrigerator, Tv, Fan, Flame, Zap, ExternalLink, Droplet, Moon, Salad, Heart, Wallet, Landmark, Vault, ArrowRight, Columns2 } from "lucide-react";
import { watchAcciones, addAccion, deleteAccion, watchAccionesConfig, saveAccionesConfig, watchAccionesPrecios, saveAccionesPrecios, watchCombustibleConfig, saveCombustibleConfig, watchInicioOrden, saveInicioOrden, watchTipoCambioCache, saveTipoCambioCache, addMovimiento, addHabito, toggleHabitoRegistro, watchPagoRapido, watchBankBalances } from "../lib/db";
import { calcularRachaHabito, periodoDeFecha } from "../lib/rachaHabito";
import { periodoActualConfigurado } from "../lib/quincenaConfig";
import { fetchInflacionRD } from "../lib/inflacionRD";
import { confirm } from "../lib/confirm";
import { ingresoMensualNeto } from "../lib/deduccionesLey";
import { iconoParaCategoria } from "../lib/categoriaIconos";
import { obtenerIconoYDetalleMeta } from "../lib/metaIconos";
import { calcularSaldosCuentas, calcularDesgloseCuenta, prestamoApuntaACuenta, obtenerTemaBanco, ordenarCuentas } from "../lib/cuentasSaldo";
import { generarItemsPeriodo } from "../lib/generadorChecklistItems";
import { evaluarEstadoIndicador } from "../lib/saludCalculos";
import { Skeleton } from "./Skeleton";
import AumentoPctInline from "./AumentoPctInline.jsx";
import { calcularCompromisoPrestamosEndeudamiento, esMicrocreditoPrestamo, tituloPrestamo } from "../lib/endeudamiento";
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
  const r = 74;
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
  const iconKey = iconoParaCategoria(activeArc.category);
  const CatIcon = ICONOS_CATEGORIA_GASTO[iconKey] || Receipt;
  const pctDisplay = activeArc.pct * 100;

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
      {slices.length > 1 && (
        <div style={{ position: "absolute", top: 12, left: 12, display: "flex", alignItems: "center", gap: 3, zIndex: 2 }}>
          <button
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

      {/* Botón "Ver todas" e InfoTooltip (arriba a la derecha) */}
      <div style={{ position: "absolute", top: 12, right: 12, display: "flex", alignItems: "center", gap: 6, zIndex: 2 }}>
        <button
          onClick={() => onNavigate && onNavigate("presupuesto-categoria-gasto")}
          title="Ver categorías en Presupuesto"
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
        <InfoTooltip>
          Distribución de gastos del mes actual por categoría. Pasa el cursor o pulsa en cualquier segmento o flecha para ver el importe y porcentaje de cada rubro.
        </InfoTooltip>
      </div>

      {/* Título de la tarjeta e indicador de categoría activa */}
      <div>
        <div className="despensa-tab-font" style={{ fontSize: 14, fontWeight: 600, marginBottom: 2 }}>
          Gastos por categoría
        </div>
        <div style={{ fontSize: 11.5, color: "var(--ink-soft)", marginBottom: 8, display: "flex", alignItems: "center", justifyContent: "center", gap: 6, flexWrap: "wrap" }}>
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
            }}
          >
            <CatIcon size={11} /> {activeArc.category}
          </span>
          <span>· {formatMoney(activeArc.value)}</span>
        </div>
      </div>

      {/* Gráfico circular con el disco e ícono temático en el centro exacto */}
      <div style={{ position: "relative", width: 175, height: 175, margin: "0 auto" }}>
        <svg
          width={175}
          height={175}
          viewBox="0 0 180 180"
          style={{ display: "block" }}
        >
          {/* Pista de fondo con el mismo tono que el gráfico de Metas / Fondo de emergencia */}
          <circle
            cx={cx}
            cy={cy}
            r={r}
            fill="none"
            stroke="var(--line-soft)"
            strokeWidth={strokeWidth}
          />

          {/* Segmentos de categoría: el activo se resalta y los demás permanecen con opacidad sutil */}
          {arcs.map((a, idx) => {
            const isSelected = idx === safeIndex;
            return (
              <path
                key={a.category}
                d={a.pathD}
                fill="none"
                stroke={a.color}
                strokeWidth={isSelected ? 16 : 13}
                strokeLinecap="butt"
                opacity={isSelected ? 1 : 0.38}
                style={{
                  cursor: "pointer",
                  transition: "stroke-width 0.2s ease, opacity 0.2s ease",
                }}
                onClick={() => setSlideIndex(idx)}
              />
            );
          })}
        </svg>

        {/* Disco interior con ícono temático idéntico al diseño de la captura */}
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
              width: 86,
              height: 86,
              borderRadius: "50%",
              background: `${activeArc.color}15`,
              border: `1.5px solid ${activeArc.color}45`,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: activeArc.color,
              boxShadow: "0 2px 10px rgba(0,0,0,0.06)",
              transition: "all 0.25s ease",
            }}
          >
            <CatIcon size={40} />
          </div>
        </div>
      </div>

      {/* Porcentaje en tamaño grande idéntico a la captura (32px, bold, despensa-mono) */}
      <div style={{ marginTop: 8, marginBottom: 6 }}>
        <span className="despensa-mono" style={{ fontSize: 32, fontWeight: 700, color: activeArc.color }}>
          {pctDisplay.toFixed(1)}%
        </span>
      </div>

      {/* Badge de estado del progreso */}
      <span
        className="despensa-tab-font"
        style={{
          fontSize: 12,
          fontWeight: 600,
          padding: "3px 12px",
          borderRadius: 20,
          background: `${activeArc.color}20`,
          color: activeArc.color,
          display: "inline-block",
          margin: "0 auto",
        }}
      >
        {safeIndex === 0
          ? "Mayor gasto"
          : safeIndex === 1
          ? "Segundo gasto"
          : safeIndex === 2
          ? "Tercer gasto"
          : `Gasto #${safeIndex + 1}`}
      </span>

      {/* Paginación de puntos idéntica a la captura */}
      {slices.length > 1 && (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6, marginTop: 10 }}>
          {slices.map((s, idx) => (
            <button
              key={s.category || idx}
              onClick={() => setSlideIndex(idx)}
              title={`Ver ${s.category}`}
              style={{
                width: idx === safeIndex ? 18 : 6,
                height: 6,
                borderRadius: 3,
                background: idx === safeIndex ? activeArc.color : "var(--line)",
                border: "none",
                padding: 0,
                cursor: "pointer",
                transition: "all 0.25s ease",
              }}
            />
          ))}
        </div>
      )}

      {/* Fila de 4 MiniStats en cuadrícula inferior idéntica a la captura */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(4, 1fr)",
          gap: 6,
          borderTop: "1px solid var(--line-soft)",
          marginTop: 20,
          paddingTop: 16,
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
          icon={TrendingDown}
          label="% Mes"
          value={`${pctDisplay.toFixed(1)}%`}
          color="var(--sage)"
          compact
        />
        <MiniStat
          icon={Banknote}
          label="Total Mes"
          value={formatMoney(total)}
          color="var(--ink)"
          compact
        />
        <MiniStat
          icon={PieChartIcon}
          label="Categorías"
          value={`${slices.length}`}
          color="var(--blue)"
          compact
        />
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
     …30020 tokens truncated…ding: "2px 7px",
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
  const [bankBalances, setBankBalances] = useState(null);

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
        const yaMigradoCuentas = localStorage.getItem("smart-finance-disponible-cuentas-v1") === "1";
        if (!yaMigradoCuentas) {
          localStorage.setItem("smart-finance-disponible-cuentas-v1", "1");
          if (Array.isArray(o) && o.length > 0 && !normalizado.includes("disponibleCuentas")) {
            normalizado = ["disponibleCuentas", ...normalizado];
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

  const SECTION_CONTENT = {
    disponibleCuentas: disponibleCuentasContent,
    endeudamiento: endeudamientoContent,
    fondoEmergencia: fondoEmergenciaContent,
    capacidadAhorro: capacidadAhorroContent,
    salud: saludContent,
    habitos: habitosContent,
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

      {bankBalances?.items?.length > 0 && (
        <section
          aria-label="Balances bancarios"
          style={{
            marginBottom: 16,
            padding: "16px 18px",
            borderRadius: 14,
            border: "1px solid var(--line)",
            background: "var(--card)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, color: "var(--ink)", fontWeight: 700 }}>
              <Landmark size={16} style={{ color: "var(--sage)" }} /> Balances Banco Popular
            </div>
            <span style={{ color: "var(--ink-soft)", fontSize: 11.5 }}>
              A la fecha: {bankBalances.asOf?.toDate ? bankBalances.asOf.toDate().toLocaleDateString("es-DO") : "—"}
            </span>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 8 }}>
            {bankBalances.items.map((item) => (
              <div key={item.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, padding: "9px 11px", borderRadius: 9, background: "var(--paper)" }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 12, color: "var(--ink)", fontWeight: 600 }}>{item.nombre}</div>
                  <div style={{ fontSize: 10.5, color: "var(--ink-soft)", textTransform: "capitalize" }}>{item.tipo}</div>
                </div>
                <strong style={{ whiteSpace: "nowrap", fontSize: 12.5, color: "var(--ink)" }}>
                  {item.moneda === "USD" ? "US$" : "RD$"} {Number(item.saldo).toLocaleString("es-DO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </strong>
              </div>
            ))}
          </div>
        </section>
      )}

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

