import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  TrendingUp,
  ChevronLeft,
  ChevronRight,
  Receipt,
  Landmark,
  FileText,
  CreditCard,
  PiggyBank,
  Calendar,
  ClipboardList,
  Palmtree,
  RefreshCw,
  HandCoins,
  Fuel,
  SquareParking,
  UtensilsCrossed,
  Coffee,
  Dumbbell,
  Church,
  Wrench,
  Car,
  Scissors,
  HeartPulse,
  Stethoscope,
  Pill,
  Repeat,
  Wifi,
  Home,
  ShoppingBag,
  Shirt,
  GraduationCap,
  Baby,
  Dog,
  Gift,
  Plane,
  Bus,
  Music,
  Film,
  Gamepad2,
  BookOpen,
  WashingMachine,
  Refrigerator,
  Tv,
  Fan,
  Flame,
  Zap,
  ArrowUpRight,
  ArrowDownRight,
} from "lucide-react";
import { iconoParaCategoria } from "../lib/categoriaIconos";

const MESES = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

export const PRESUPUESTO_LINE_COLORS = [
  "#a23e2e",
  "#b8892b",
  "#5b7a5b",
  "#4a6a8a",
  "#8a5b8a",
  "#2f855a",
  "#c05621",
  "#2b6cb0",
  "#975a16",
  "#6b46c1",
  "#0f766e",
  "#b83280",
];

const ICONOS_CATEGORIA_MAP = {
  fuel: Fuel,
  parking: SquareParking,
  utensils: UtensilsCrossed,
  coffee: Coffee,
  dumbbell: Dumbbell,
  church: Church,
  wrench: Wrench,
  car: Car,
  landmark: Landmark,
  scissors: Scissors,
  heartpulse: HeartPulse,
  stethoscope: Stethoscope,
  pill: Pill,
  repeat: Repeat,
  creditcard: CreditCard,
  wifi: Wifi,
  home: Home,
  shoppingbag: ShoppingBag,
  shirt: Shirt,
  graduationcap: GraduationCap,
  baby: Baby,
  dog: Dog,
  gift: Gift,
  plane: Plane,
  bus: Bus,
  music: Music,
  film: Film,
  gamepad: Gamepad2,
  book: BookOpen,
  receipt: Receipt,
  washingmachine: WashingMachine,
  refrigerator: Refrigerator,
  tv: Tv,
  fan: Fan,
  flame: Flame,
  zap: Zap,
};

function iconoParaSerie(item) {
  if (item.kind === "prestamo") return Landmark;
  if (item.kind === "contrato") return FileText;
  if (item.kind === "tarjeta" || item.kind === "tarjeta-pendiente") return CreditCard;
  if (item.kind === "meta" || item.kind === "ahorro") return PiggyBank;
  if (item.kind === "vacacion") return Palmtree;
  if (item.kind === "orden") return ClipboardList;
  if (item.kind === "renovacion") return RefreshCw;
  if (item.kind === "diezmo") return HandCoins;
  if (item.kind === "evento") return Calendar;
  return ICONOS_CATEGORIA_MAP[iconoParaCategoria(item.category)] || Receipt;
}

function formatMoneyFull(n) {
  const v = Number.isFinite(n) ? n : 0;
  const sign = v < 0 ? "-" : "";
  return `${sign}$${Math.abs(v).toLocaleString("es", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
}

function formatAxisTick(n) {
  const v = Number.isFinite(n) ? n : 0;
  const abs = Math.abs(v);
  const sign = v < 0 ? "-" : "";
  if (abs >= 1000000) return `${sign}${(abs / 1000000).toFixed(1).replace(/\.0$/, "")}M`;
  return `${sign}${Math.round(abs).toLocaleString("es")}`;
}

export default function PresupuestoPorMesChart({
  year,
  onChangeYear,
  months = [],
  series = [],
  simulacionActiva = false,
  reduccionTotalAnual = 0,
}) {
  const [modoVista, setModoVista] = useState("categorias"); // "categorias" | "flujo"
  const [serieFocada, setSerieFocada] = useState(null);
  const [activeMonth, setActiveMonth] = useState(null);
  const [tooltipMonth, setTooltipMonth] = useState(null);
  const [chartSize, setChartSize] = useState({ width: 780, height: 290 });
  const chartContainerRef = useRef(null);
  const hoverTimerRef = useRef(null);

  useEffect(() => () => clearTimeout(hoverTimerRef.current), []);

  // Limpiar serie focada si desaparece al cambiar de año
  useEffect(() => {
    if (serieFocada && !series.some((s) => s.id === serieFocada)) {
      setSerieFocada(null);
    }
  }, [series, serieFocada]);

  const seriesVisibles = useMemo(() => {
    if (!serieFocada) return series;
    return series.filter((s) => s.id === serieFocada);
  }, [series, serieFocada]);

  const { maxVal, minVal } = useMemo(() => {
    if (modoVista === "flujo") {
      let max = 0;
      let min = 0;
      for (const m of months) {
        max = Math.max(max, m.ingresos || 0, m.gastos || 0, m.balance || 0);
        min = Math.min(min, m.balance || 0, 0);
      }
      if (max === 0 && min === 0) max = 1;
      return { maxVal: max * 1.08, minVal: min < 0 ? min * 1.12 : 0 };
    }
    let max = 0;
    for (const s of seriesVisibles) {
      for (const v of s.values) {
        if (v > max) max = v;
      }
    }
    return { maxVal: max > 0 ? max * 1.06 : 1, minVal: 0 };
  }, [modoVista, months, seriesVisibles]);

  useEffect(() => {
    const el = chartContainerRef.current;
    if (!el) return undefined;
    const actualizar = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0) {
        setChartSize((prev) => {
          const w = Math.max(Math.round(rect.width), 360);
          const h = Math.max(Math.round(rect.height) || 290, 260);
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
  }, [modoVista, series.length]);

  const totalIngresosAnual = useMemo(
    () => months.reduce((sum, m) => sum + (m.ingresos || 0), 0),
    [months]
  );
  const totalGastosAnual = useMemo(
    () => months.reduce((sum, m) => sum + (m.gastos || 0), 0),
    [months]
  );
  const balanceAnual = totalIngresosAnual - totalGastosAnual;

  const tieneDatos = series.length > 0 || totalIngresosAnual > 0;

  const width = chartSize.width;
  const height = chartSize.height;
  const range = Math.max(maxVal - minVal, 1);
  const maxLabelChars = Math.max(
    formatAxisTick(maxVal).length,
    formatAxisTick(minVal).length,
    4
  );
  const padL = Math.max(58, Math.ceil(maxLabelChars * 6.8 + 14));
  const padR = 24;
  const padT = 18;
  const padB = 32;
  const plotW = Math.max(width - padL - padR, 200);
  const plotH = Math.max(height - padT - padB, 150);

  const xFor = (i) => padL + (i / 11) * plotW;
  const yFor = (v) => padT + plotH - ((v - minVal) / range) * plotH;

  const ticks = useMemo(() => {
    const fracs = [0, 0.25, 0.5, 0.75, 1];
    return fracs.map((f) => minVal + range * f);
  }, [minVal, range]);

  const puntosDeMayorPresupuesto = useMemo(() => {
    if (modoVista !== "categorias") return new Set();
    return new Set(
      seriesVisibles
        .flatMap((s) =>
          s.values.map((value, monthIndex) => ({ id: s.id, monthIndex, value }))
        )
        .filter((pt) => pt.value > 0)
        .sort((a, b) => b.value - a.value)
        .slice(0, 3)
        .map((pt) => `${pt.id}:${pt.monthIndex}`)
    );
  }, [modoVista, seriesVisibles]);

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
      }, 70);
    }
  };

  const toggleMesTouch = (monthIndex) => {
    cancelarTooltipMes();
    if (tooltipMonth === monthIndex) {
      setActiveMonth(null);
      setTooltipMonth(null);
    } else {
      setActiveMonth(monthIndex);
      setTooltipMonth(monthIndex);
    }
  };

  const limpiarTooltipMes = () => {
    cancelarTooltipMes();
    setActiveMonth(null);
    setTooltipMonth(null);
  };

  const detalleMesTooltip = useMemo(() => {
    if (tooltipMonth == null) return null;
    const mesResumen = months[tooltipMonth] || { ingresos: 0, gastos: 0, balance: 0 };
    const items = series
      .map((s) => ({
        id: s.id,
        category: s.category,
        kind: s.kind,
        color: s.color,
        amount: s.values[tooltipMonth] || 0,
      }))
      .filter((item) => item.amount > 0)
      .sort((a, b) => b.amount - a.amount);
    return {
      ...mesResumen,
      items,
    };
  }, [tooltipMonth, months, series]);

  const now = new Date();
  const mesActualIdx = now.getFullYear() === year ? now.getMonth() : -1;

  // Coordenadas para curva de Flujo
  const ingresosPoints = months.map((m, i) => `${xFor(i)},${yFor(m.ingresos || 0)}`).join(" ");
  const gastosPoints = months.map((m, i) => `${xFor(i)},${yFor(m.gastos || 0)}`).join(" ");
  const balancePoints = months.map((m, i) => `${xFor(i)},${yFor(m.balance || 0)}`).join(" ");
  const ingresosAreaPath =
    months.length > 0
      ? `M ${xFor(0)},${yFor(Math.max(minVal, 0))} ${months
          .map((m, i) => `L ${xFor(i)},${yFor(m.ingresos || 0)}`)
          .join(" ")} L ${xFor(months.length - 1)},${yFor(Math.max(minVal, 0))} Z`
      : "";
  const gastosAreaPath =
    months.length > 0
      ? `M ${xFor(0)},${yFor(Math.max(minVal, 0))} ${months
          .map((m, i) => `L ${xFor(i)},${yFor(m.gastos || 0)}`)
          .join(" ")} L ${xFor(months.length - 1)},${yFor(Math.max(minVal, 0))} Z`
      : "";

  return (
    <section
      className="presupuesto-chart-desktop-tablet"
      aria-label={`Gráfico de presupuesto por mes ${year}`}
    >
      <div
        className="despensa-dashboard-card"
        style={{
          padding: "1.25rem 1.35rem",
          minWidth: 0,
          display: "flex",
          flexDirection: "column",
        }}
      >
        {/* Cabecera de tarjeta */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 12,
            marginBottom: 14,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0, flexWrap: "wrap" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <TrendingUp size={17} style={{ color: "var(--sage)", flexShrink: 0 }} />
              <h3
                className="despensa-tab-font"
                style={{ fontSize: 14, fontWeight: 700, margin: 0, color: "var(--ink)" }}
              >
                Presupuesto × Mes
              </h3>
            </div>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                fontSize: 11.5,
                color: "var(--ink-soft)",
                fontVariantNumeric: "tabular-nums",
              }}
            >
              <span>Flujo proyectado {year}</span>
              <span aria-hidden="true">·</span>
              <span>
                Ingresos{" "}
                <strong className="despensa-mono" style={{ color: "var(--sage)" }}>
                  {formatMoneyFull(totalIngresosAnual)}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Gastos{" "}
                <strong className="despensa-mono" style={{ color: "var(--ink)" }}>
                  {formatMoneyFull(totalGastosAnual)}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 2,
                  color: balanceAnual >= 0 ? "var(--sage)" : "var(--stamp)",
                  fontWeight: 600,
                }}
              >
                {balanceAnual >= 0 ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />}
                <span className="despensa-mono">
                  {balanceAnual >= 0 ? "+" : ""}
                  {formatMoneyFull(balanceAnual)}
                </span>
              </span>
              {simulacionActiva && reduccionTotalAnual > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span style={{ color: "#8b5cf6", fontWeight: 600 }}>
                    Simulación (-{formatMoneyFull(reduccionTotalAnual)})
                  </span>
                </>
              )}
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 10, flexShrink: 0 }}>
            {/* Selector de vista */}
            <div
              role="tablist"
              aria-label="Modo del gráfico de presupuesto"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 2,
                padding: 3,
                borderRadius: 8,
                background: "var(--paper)",
                border: "1px solid var(--line)",
              }}
            >
              <button
                type="button"
                role="tab"
                aria-selected={modoVista === "categorias"}
                onClick={() => setModoVista("categorias")}
                style={{
                  padding: "4px 10px",
                  borderRadius: 6,
                  border: "none",
                  background: modoVista === "categorias" ? "var(--card)" : "transparent",
                  color: modoVista === "categorias" ? "var(--ink)" : "var(--ink-soft)",
                  boxShadow: modoVista === "categorias" ? "0 1px 2px rgba(0,0,0,0.12)" : "none",
                  fontSize: 11.5,
                  fontWeight: modoVista === "categorias" ? 600 : 500,
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                  flexShrink: 0,
                  transition: "all 0.15s ease",
                }}
              >
                Por categoría
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={modoVista === "flujo"}
                onClick={() => setModoVista("flujo")}
                style={{
                  padding: "4px 10px",
                  borderRadius: 6,
                  border: "none",
                  background: modoVista === "flujo" ? "var(--card)" : "transparent",
                  color: modoVista === "flujo" ? "var(--ink)" : "var(--ink-soft)",
                  boxShadow: modoVista === "flujo" ? "0 1px 2px rgba(0,0,0,0.12)" : "none",
                  fontSize: 11.5,
                  fontWeight: modoVista === "flujo" ? 600 : 500,
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                  flexShrink: 0,
                  transition: "all 0.15s ease",
                }}
              >
                Flujo (Ingreso vs. Gasto)
              </button>
            </div>

            {/* Selector de año */}
            {onChangeYear && (
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <button
                  type="button"
                  onClick={() => onChangeYear(year - 1)}
                  title="Año anterior"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    width: 24,
                    height: 24,
                    borderRadius: "50%",
                    border: "1px solid var(--line)",
                    background: "var(--card)",
                    color: "var(--ink-soft)",
                    cursor: "pointer",
                  }}
                >
                  <ChevronLeft size={13} />
                </button>
                <span
                  className="despensa-mono"
                  style={{ fontSize: 12, fontWeight: 700, minWidth: 38, textAlign: "center" }}
                >
                  {year}
                </span>
                <button
                  type="button"
                  onClick={() => onChangeYear(year + 1)}
                  title="Año siguiente"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    width: 24,
                    height: 24,
                    borderRadius: "50%",
                    border: "1px solid var(--line)",
                    background: "var(--card)",
                    color: "var(--ink-soft)",
                    cursor: "pointer",
                  }}
                >
                  <ChevronRight size={13} />
                </button>
              </div>
            )}
          </div>
        </div>

        {!tieneDatos ? (
          <div
            style={{
              textAlign: "center",
              padding: "2.25rem 1rem",
              color: "var(--ink-soft)",
              fontSize: 13,
            }}
          >
            Todavía no hay montos presupuestados ni ingresos proyectados para {year}.
          </div>
        ) : (
          <div
            className="despensa-chart-hover-area"
            onMouseLeave={limpiarTooltipMes}
            style={{
              display: "flex",
              flexDirection: "column",
              width: "100%",
              minHeight: 0,
            }}
          >
            <div
              ref={chartContainerRef}
              style={{
                position: "relative",
                width: "100%",
                height: 290,
                minHeight: 260,
                overflow: "hidden",
              }}
            >
              <svg
                viewBox={`0 0 ${width} ${height}`}
                style={{
                  position: "absolute",
                  inset: 0,
                  width: "100%",
                  height: "100%",
                  display: "block",
                }}
              >
                {/* Franja sutil del mes actual */}
                {mesActualIdx >= 0 && (
                  <rect
                    x={
                      mesActualIdx === 0
                        ? padL
                        : (xFor(mesActualIdx - 1) + xFor(mesActualIdx)) / 2
                    }
                    y={padT}
                    width={
                      (mesActualIdx === 11
                        ? width - padR
                        : (xFor(mesActualIdx) + xFor(mesActualIdx + 1)) / 2) -
                      (mesActualIdx === 0
                        ? padL
                        : (xFor(mesActualIdx - 1) + xFor(mesActualIdx)) / 2)
                    }
                    height={plotH}
                    fill="var(--sage-bg)"
                    opacity={0.45}
                    pointerEvents="none"
                  />
                )}

                {/* Líneas horizontales de escala */}
                {ticks.map((val, idx) => {
                  const y = yFor(val);
                  return (
                    <g key={`tick-${idx}`}>
                      <line
                        x1={padL}
                        x2={width - padR}
                        y1={y}
                        y2={y}
                        stroke="var(--line-soft)"
                        strokeWidth={1}
                      />
                      <text
                        x={padL - 8}
                        y={y + 3.5}
                        textAnchor="end"
                        fontSize="10"
                        fill="var(--ink-soft)"
                        fontFamily="IBM Plex Mono, monospace"
                      >
                        {formatAxisTick(val)}
                      </text>
                    </g>
                  );
                })}

                {/* Línea de referencia $0 si hay balance negativo */}
                {minVal < 0 && (
                  <line
                    x1={padL}
                    x2={width - padR}
                    y1={yFor(0)}
                    y2={yFor(0)}
                    stroke="var(--line)"
                    strokeWidth={1.2}
                    strokeDasharray="3 3"
                  />
                )}

                {/* Etiquetas del eje X (Ene - Dic) */}
                {MESES.map((mesLabel, i) => {
                  const esMesActual = i === mesActualIdx;
                  return (
                    <text
                      key={mesLabel}
                      x={xFor(i)}
                      y={height - padB + 16}
                      textAnchor="middle"
                      fontSize="10.5"
                      fontWeight={esMesActual || activeMonth === i ? 700 : 500}
                      fill={
                        activeMonth === i
                          ? "var(--ink)"
                          : esMesActual
                          ? "var(--sage)"
                          : "var(--ink-soft)"
                      }
                    >
                      {mesLabel}
                    </text>
                  );
                })}

                {/* Curvas de la vista seleccionada */}
                {modoVista === "flujo" ? (
                  <g>
                    {ingresosAreaPath && (
                      <path d={ingresosAreaPath} fill="rgba(22, 163, 74, 0.08)" stroke="none" />
                    )}
                    {gastosAreaPath && (
                      <path d={gastosAreaPath} fill="rgba(162, 62, 46, 0.06)" stroke="none" />
                    )}
                    <polyline
                      points={ingresosPoints}
                      fill="none"
                      stroke="#16a34a"
                      strokeWidth={2.5}
                      strokeLinejoin="round"
                      strokeLinecap="round"
                    />
                    <polyline
                      points={gastosPoints}
                      fill="none"
                      stroke="#a23e2e"
                      strokeWidth={2.5}
                      strokeLinejoin="round"
                      strokeLinecap="round"
                    />
                    <polyline
                      points={balancePoints}
                      fill="none"
                      stroke="#2563eb"
                      strokeWidth={2}
                      strokeDasharray="5 4"
                      strokeLinejoin="round"
                      strokeLinecap="round"
                    />
                    {months.map((m, i) => {
                      const balancePos = (m.balance || 0) >= 0;
                      return (
                        <g key={`flujo-pts-${i}`}>
                          <circle cx={xFor(i)} cy={yFor(m.ingresos || 0)} r={3} fill="#16a34a">
                            <title>{`${MESES[i]} · Ingresos: ${formatMoneyFull(m.ingresos)}`}</title>
                          </circle>
                          <circle cx={xFor(i)} cy={yFor(m.gastos || 0)} r={3} fill="#a23e2e">
                            <title>{`${MESES[i]} · Gastos: ${formatMoneyFull(m.gastos)}`}</title>
                          </circle>
                          <circle
                            cx={xFor(i)}
                            cy={yFor(m.balance || 0)}
                            r={3.5}
                            fill={balancePos ? "#2563eb" : "#dc2626"}
                            stroke="var(--card)"
                            strokeWidth={1.2}
                          >
                            <title>{`${MESES[i]} · Balance: ${balancePos ? "+" : ""}${formatMoneyFull(m.balance)}`}</title>
                          </circle>
                        </g>
                      );
                    })}
                  </g>
                ) : (
                  seriesVisibles.map((s) => {
                    const points = s.values.map((v, i) => `${xFor(i)},${yFor(v)}`).join(" ");
                    return (
                      <g key={s.id}>
                        <polyline
                          points={points}
                          fill="none"
                          stroke={s.color}
                          strokeWidth={serieFocada === s.id ? 2.8 : 2}
                          strokeLinejoin="round"
                          strokeLinecap="round"
                        />
                        {s.values.map((v, i) => {
                          const esPico = puntosDeMayorPresupuesto.has(`${s.id}:${i}`);
                          return (
                            <circle
                              key={`${s.id}-${i}`}
                              className={esPico ? "despensa-gasto-punto-pico" : undefined}
                              cx={xFor(i)}
                              cy={yFor(v)}
                              r={esPico ? 4 : 2.6}
                              fill={esPico ? "#ffd166" : s.color}
                              stroke={esPico ? "#6d4b0b" : "none"}
                              strokeWidth={esPico ? 1.2 : 0}
                            >
                              <title>{`${s.category} · ${MESES[i]}: ${formatMoneyFull(v)}`}</title>
                            </circle>
                          );
                        })}
                      </g>
                    );
                  })
                )}

                {/* Línea vertical del mes bajo el cursor */}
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

                {/* Áreas interactivas por mes (hover escritorio y toque en tablet) */}
                {MESES.map((mesLabel, monthIndex) => {
                  const left =
                    monthIndex === 0 ? padL : (xFor(monthIndex - 1) + xFor(monthIndex)) / 2;
                  const right =
                    monthIndex === 11
                      ? width - padR
                      : (xFor(monthIndex) + xFor(monthIndex + 1)) / 2;
                  return (
                    <rect
                      key={`hit-${mesLabel}`}
                      x={left}
                      y={padT}
                      width={Math.max(1, right - left)}
                      height={plotH}
                      fill="transparent"
                      pointerEvents="all"
                      style={{ cursor: "crosshair" }}
                      onMouseEnter={() => programarTooltipMes(monthIndex)}
                      onMouseLeave={cancelarTooltipMes}
                      onClick={() => toggleMesTouch(monthIndex)}
                    />
                  );
                })}
              </svg>
            </div>

            {/* Tooltip flotante */}
            {tooltipMonth != null && detalleMesTooltip && (
              <div
                className="despensa-chart-tooltip"
                role="tooltip"
                style={{
                  top: 10,
                  left: `${Math.min(Math.max((xFor(tooltipMonth) / width) * 100, 18), 82)}%`,
                  transform: "translateX(-50%)",
                  zIndex: 60,
                  maxHeight: 252,
                }}
              >
                <div className="despensa-chart-tooltip__header">
                  <span>
                    {MESES[tooltipMonth]} {year}
                  </span>
                  <strong className="despensa-mono">
                    {formatMoneyFull(detalleMesTooltip.gastos)}
                  </strong>
                </div>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    padding: "6px 0 4px",
                    borderBottom: "1px solid var(--line-soft)",
                    fontSize: 10.5,
                    color: "var(--ink-soft)",
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  <span>
                    Ingresos:{" "}
                    <strong className="despensa-mono" style={{ color: "var(--sage)" }}>
                      {formatMoneyFull(detalleMesTooltip.ingresos)}
                    </strong>
                  </span>
                  <span>
                    Balance:{" "}
                    <strong
                      className="despensa-mono"
                      style={{
                        color:
                          detalleMesTooltip.balance >= 0 ? "var(--sage)" : "var(--stamp)",
                      }}
                    >
                      {detalleMesTooltip.balance >= 0 ? "+" : ""}
                      {formatMoneyFull(detalleMesTooltip.balance)}
                    </strong>
                  </span>
                </div>
                <div className="despensa-chart-tooltip__list">
                  {detalleMesTooltip.items.length > 0 ? (
                    detalleMesTooltip.items.map((item) => {
                      const Icono = iconoParaSerie(item);
                      return (
                        <div className="despensa-chart-tooltip__row" key={item.id}>
                          <Icono size={13} style={{ color: item.color, flexShrink: 0 }} />
                          <span className="despensa-chart-tooltip__category">
                            {item.category}
                          </span>
                          <strong className="despensa-mono">
                            {formatMoneyFull(item.amount)}
                          </strong>
                        </div>
                      );
                    })
                  ) : (
                    <div className="despensa-chart-tooltip__empty">
                      Sin gastos presupuestados este mes.
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Leyenda interactiva */}
            {modoVista === "flujo" ? (
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: "8px 18px",
                  marginTop: 10,
                  alignItems: "center",
                }}
              >
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    fontSize: 11.5,
                    color: "var(--ink-soft)",
                  }}
                >
                  <span
                    style={{
                      width: 14,
                      height: 3,
                      borderRadius: 2,
                      background: "#16a34a",
                      flexShrink: 0,
                    }}
                  />
                  Ingresos presupuestados
                </span>
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    fontSize: 11.5,
                    color: "var(--ink-soft)",
                  }}
                >
                  <span
                    style={{
                      width: 14,
                      height: 3,
                      borderRadius: 2,
                      background: "#a23e2e",
                      flexShrink: 0,
                    }}
                  />
                  Gastos y compromisos presupuestados
                </span>
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    fontSize: 11.5,
                    color: "var(--ink-soft)",
                  }}
                >
                  <span
                    style={{
                      width: 14,
                      height: 0,
                      borderTop: "2.5px dashed #2563eb",
                      flexShrink: 0,
                    }}
                  />
                  Balance neto (Superávit / Déficit)
                </span>
              </div>
            ) : (
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: "6px 12px",
                  marginTop: 10,
                  justifyContent: "flex-start",
                  maxHeight: 82,
                  overflowY: "auto",
                  paddingBottom: 2,
                }}
              >
                {series.map((s) => {
                  const estaFocada = serieFocada === s.id;
                  const atenuada = serieFocada != null && !estaFocada;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() =>
                        setSerieFocada((prev) => (prev === s.id ? null : s.id))
                      }
                      title={
                        estaFocada
                          ? "Clic para mostrar todas las categorías"
                          : `Clic para aislar ${s.category} (${formatMoneyFull(s.total)} / año)`
                      }
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                        padding: "2px 6px",
                        borderRadius: 6,
                        border: estaFocada
                          ? `1px solid ${s.color}`
                          : "1px solid transparent",
                        background: estaFocada ? "var(--paper)" : "transparent",
                        fontSize: 11.5,
                        fontWeight: estaFocada ? 600 : 400,
                        color: estaFocada ? "var(--ink)" : "var(--ink-soft)",
                        opacity: atenuada ? 0.42 : 1,
                        cursor: "pointer",
                        whiteSpace: "nowrap",
                        flexShrink: 0,
                        transition: "opacity 0.15s ease",
                      }}
                    >
                      <span
                        style={{
                          width: 8,
                          height: 8,
                          borderRadius: "50%",
                          background: s.color,
                          flexShrink: 0,
                        }}
                      />
                      <span>{s.category}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
