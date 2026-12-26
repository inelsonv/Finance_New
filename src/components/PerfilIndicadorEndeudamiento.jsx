import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Banknote,
  Briefcase,
  CreditCard,
  Info,
  ChevronRight,
} from "lucide-react";
import { watchTipoCambioCache } from "../lib/db";
import { ingresoMensualNeto } from "../lib/deduccionesLey";
import { calcularCompromisoPrestamosEndeudamiento } from "../lib/endeudamiento";

function formatMoney(n) {
  const v = Number.isFinite(n) ? n : 0;
  return "$" + v.toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function clasificarEndeudamiento(pct) {
  if (pct <= 20) return { label: "Saludable", color: "var(--sage)", bg: "var(--sage-bg)", tone: "is-sage" };
  if (pct <= 35) return { label: "Moderado", color: "var(--amber)", bg: "var(--amber-bg)", tone: "is-amber" };
  if (pct <= 50) return { label: "Alto", color: "var(--stamp)", bg: "var(--stamp-bg)", tone: "is-danger" };
  return { label: "Crítico", color: "#8a2a1d", bg: "var(--stamp-bg)", tone: "is-danger" };
}

const ZONES_DEUDA = [
  { from: 0, to: 20, color: "var(--sage)" },
  { from: 20, to: 35, color: "#c99a3f" },
  { from: 35, to: 50, color: "var(--stamp)" },
  { from: 50, to: 100, color: "#8a2a1d" },
];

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

function DebtGauge({ value }) {
  const cx = 110;
  const cy = 108;
  const r = 88;
  const strokeWidth = 16;
  const maxValue = 100;
  const marks = [0, 20, 35, 50, 100];
  const numValue = Number.isFinite(value) ? value : 0;
  const toPct = (v) => Math.max(0, Math.min((v / maxValue) * 100, 100));
  const needleAngle = -90 + toPct(numValue) * 1.8;
  const needleTargetRotation = needleAngle - 90;
  const firstZone = ZONES_DEUDA[0];
  const lastZone = ZONES_DEUDA[ZONES_DEUDA.length - 1];

  return (
    <svg
      viewBox="0 0 220 128"
      className="despensa-perfil-kpi-gauge"
      role="img"
      aria-label={`Nivel de endeudamiento ${numValue.toFixed(1)}%`}
    >
      <path
        d={arcPath(cx, cy, r, 0, 100)}
        fill="none"
        stroke="var(--line-soft)"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        opacity={0.55}
      />
      <circle cx={cx - r} cy={cy} r={strokeWidth / 2} fill={firstZone.color} />
      <circle cx={cx + r} cy={cy} r={strokeWidth / 2} fill={lastZone.color} />
      {ZONES_DEUDA.map((z, idx) => {
        const p1 = toPct(z.from);
        const p2 = idx < ZONES_DEUDA.length - 1 ? toPct(z.to) + 0.1 : toPct(z.to);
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
          <text
            key={mark}
            x={p.x}
            y={p.y}
            fontSize="8.5"
            textAnchor="middle"
            fill="var(--ink-soft)"
            fontFamily="IBM Plex Mono, monospace"
            fontWeight="600"
          >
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

export default function PerfilIndicadorEndeudamiento({
  prestamos = [],
  tarjetas = [],
  fuentesIngreso = [],
  movimientos = [],
  tipoCambio = null,
  onNavigate,
}) {
  const [mostrarInfo, setMostrarInfo] = useState(false);
  const [cachedUSD, setCachedUSD] = useState(null);

  useEffect(() => {
    const unsub = watchTipoCambioCache(
      (cache) => {
        if (cache?.rates?.USD) setCachedUSD(cache.rates.USD);
      },
      () => {}
    );
    return () => unsub && unsub();
  }, []);

  const tipoCambioUSD =
    tipoCambio?.rates?.USD ??
    (typeof tipoCambio?.USD === "number" ? tipoCambio.USD : null) ??
    cachedUSD;

  const cuotaPrestamos = useMemo(
    () => calcularCompromisoPrestamosEndeudamiento(prestamos, movimientos).total,
    [prestamos, movimientos]
  );

  const pagoTarjetas = useMemo(
    () =>
      (tarjetas || [])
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

  const deudaTotalTarjetas = useMemo(
    () =>
      (tarjetas || [])
        .filter((t) => t.estado === "Activa")
        .reduce((s, t) => {
          let deuda = Number(t.saldoActual) || 0;
          if (t.tieneMonedaSecundaria && t.saldoActualUSD && tipoCambioUSD) {
            deuda += Number(t.saldoActualUSD) * tipoCambioUSD;
          }
          return s + deuda;
        }, 0),
    [tarjetas, tipoCambioUSD]
  );

  const ingresoMensual = useMemo(
    () => ingresoMensualNeto(fuentesIngreso || []),
    [fuentesIngreso]
  );

  const deudaMensual = cuotaPrestamos + pagoTarjetas;
  const pct = ingresoMensual > 0 ? (deudaMensual / ingresoMensual) * 100 : null;
  const clasificacion = pct != null ? clasificarEndeudamiento(pct) : null;

  return (
    <div className="despensa-perfil-card despensa-perfil-kpi-card">
      <div className="despensa-perfil-kpi-head">
        <div className="despensa-perfil-kpi-title-wrap">
          <div className="despensa-tab-font despensa-perfil-kpi-title">
            Nivel de endeudamiento
          </div>
          <div className="despensa-perfil-kpi-sub">
            Compromiso mensual de deudas frente a tus ingresos
          </div>
        </div>
        <button
          type="button"
          className={`despensa-perfil-kpi-info-btn${mostrarInfo ? " is-open" : ""}`}
          onClick={() => setMostrarInfo((v) => !v)}
          aria-expanded={mostrarInfo}
          aria-label="Cómo se calcula el nivel de endeudamiento"
          title="Cómo se calcula"
        >
          <Info size={15} />
        </button>
      </div>

      {mostrarInfo && (
        <div className="despensa-perfil-kpi-info-box">
          (Cuotas de préstamos activos + pago mínimo de tarjetas activas) ÷ ingreso mensual neto.
          Saludable por debajo del 35% (óptimo ≤ 30%). No incluye membresías ni gastos variables.
        </div>
      )}

      {ingresoMensual === 0 ? (
        <div className="despensa-perfil-kpi-empty">
          <AlertTriangle size={16} />
          <span>
            Configura al menos una fuente de ingreso activa para calcular tu nivel de endeudamiento.
          </span>
          {onNavigate && (
            <button
              type="button"
              className="despensa-perfil-kpi-empty-btn"
              onClick={() => onNavigate("ingresos")}
            >
              <span>Ir a Ingresos</span>
              <ChevronRight size={14} />
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="despensa-perfil-kpi-body">
            <DebtGauge value={pct} />
            <button
              type="button"
              className="despensa-perfil-kpi-readout"
              onClick={
                onNavigate
                  ? () => onNavigate("prestamos", { soloCuotasEndeudamiento: true })
                  : undefined
              }
              title="Ver detalle de préstamos y deudas"
            >
              <span
                className="despensa-mono despensa-perfil-kpi-pct"
                style={{ color: clasificacion.color }}
              >
                {pct.toFixed(1)}%
              </span>
              <span className="despensa-perfil-kpi-status-row">
                <span
                  className="despensa-tab-font despensa-perfil-kpi-badge"
                  style={{ background: clasificacion.bg, color: clasificacion.color }}
                >
                  {clasificacion.label}
                </span>
                <span className="despensa-perfil-kpi-target">Óptimo ≤ 30%</span>
              </span>
            </button>
          </div>

          <div className="despensa-perfil-kpi-grid">
            <button
              type="button"
              className="despensa-perfil-kpi-cell"
              onClick={() => onNavigate && onNavigate("ingresos")}
              title="Ver fuentes de ingreso"
            >
              <span className="despensa-perfil-kpi-cell-top">
                <Briefcase size={13} style={{ color: "var(--sage)" }} />
                <span>Ingreso neto</span>
              </span>
              <span className="despensa-mono despensa-perfil-kpi-cell-val" style={{ color: "var(--sage)" }}>
                {formatMoney(ingresoMensual)}
              </span>
            </button>

            <button
              type="button"
              className="despensa-perfil-kpi-cell"
              onClick={() =>
                onNavigate && onNavigate("prestamos", { soloCuotasEndeudamiento: true })
              }
              title="Ver préstamos incluidos en endeudamiento"
            >
              <span className="despensa-perfil-kpi-cell-top">
                <Banknote size={13} style={{ color: "var(--stamp)" }} />
                <span>Cuotas préstamos</span>
              </span>
              <span className="despensa-mono despensa-perfil-kpi-cell-val" style={{ color: "var(--stamp)" }}>
                {formatMoney(cuotaPrestamos)}
              </span>
            </button>

            <button
              type="button"
              className="despensa-perfil-kpi-cell"
              onClick={() => onNavigate && onNavigate("tarjetas")}
              title="Ver detalle de tarjetas"
            >
              <span className="despensa-perfil-kpi-cell-top">
                <CreditCard size={13} style={{ color: "var(--stamp)" }} />
                <span>Pago mín. tarjetas</span>
              </span>
              <span className="despensa-mono despensa-perfil-kpi-cell-val" style={{ color: "var(--stamp)" }}>
                {formatMoney(pagoTarjetas)}
              </span>
            </button>

            <button
              type="button"
              className="despensa-perfil-kpi-cell"
              onClick={() => onNavigate && onNavigate("tarjetas")}
              title="Ver detalle de tarjetas"
            >
              <span className="despensa-perfil-kpi-cell-top">
                <CreditCard size={13} style={{ color: "var(--stamp)" }} />
                <span>Deuda tarjetas</span>
              </span>
              <span className="despensa-mono despensa-perfil-kpi-cell-val" style={{ color: "var(--stamp)" }}>
                {formatMoney(deudaTotalTarjetas)}
              </span>
            </button>
          </div>
        </>
      )}
    </div>
  );
}
