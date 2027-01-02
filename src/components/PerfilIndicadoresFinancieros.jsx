import { esPagoDeTarjeta } from "../lib/tarjetaBalance";
import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Banknote,
  Briefcase,
  ChevronRight,
  CreditCard,
  Info,
  PiggyBank,
  TrendingUp,
} from "lucide-react";
import { watchTipoCambioCache } from "../lib/db";
import { ingresoMensualNeto } from "../lib/deduccionesLey";
import { calcularCompromisoPrestamosEndeudamiento } from "../lib/endeudamiento";
import { calcularDesgloseCuenta } from "../lib/cuentasSaldo";

function formatMoney(n) {
  const v = Number.isFinite(n) ? n : 0;
  return "$" + v.toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const CUENTA_TIPOS_MOVIMIENTO = new Set(["Ahorro", "Corriente", "Inversión", "Corretaje"]);

function esMovimientoGasto(m) {
  // El pago de la tarjeta no es un gasto nuevo: sus consumos ya se contaron.
  if (!m || !m.date || esPagoDeTarjeta(m)) return false;
  if (m.type === "Ingreso" || m.type === "Desembolso" || m.category === "Desembolso de préstamo") {
    return false;
  }
  if (CUENTA_TIPOS_MOVIMIENTO.has(m.category) && m.cuentaId) {
    return false;
  }
  return (
    m.type === "Gasto" ||
    m.type === "Pago de préstamo" ||
    m.type === "Pago de membresía" ||
    m.type === "Pago de servicio" ||
    m.category === "Pago de préstamo"
  );
}

const ZONES_DEUDA = [
  { from: 0, to: 20, color: "var(--sage)" },
  { from: 20, to: 35, color: "#c99a3f" },
  { from: 35, to: 50, color: "var(--stamp)" },
  { from: 50, to: 100, color: "#8a2a1d" },
];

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

function KpiGauge({ value, maxValue, zones, marks, ariaLabel }) {
  const cx = 110;
  const cy = 108;
  const r = 88;
  const strokeWidth = 16;
  const numValue = Number.isFinite(value) ? value : 0;
  const toPct = (v) => Math.max(0, Math.min((v / maxValue) * 100, 100));
  const needleAngle = -90 + toPct(numValue) * 1.8;
  const needleTargetRotation = needleAngle - 90;
  const firstZone = zones[0];
  const lastZone = zones[zones.length - 1];

  return (
    <svg
      viewBox="0 0 220 128"
      className="despensa-perfil-kpi-gauge"
      role="img"
      aria-label={ariaLabel}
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

function KpiCardShell({ title, subtitle, infoText, children }) {
  const [mostrarInfo, setMostrarInfo] = useState(false);

  return (
    <div className="despensa-perfil-card despensa-perfil-kpi-card">
      <div className="despensa-perfil-kpi-head">
        <div className="despensa-perfil-kpi-title-wrap">
          <div className="despensa-tab-font despensa-perfil-kpi-title">{title}</div>
          <div className="despensa-perfil-kpi-sub">{subtitle}</div>
        </div>
        <button
          type="button"
          className={`despensa-perfil-kpi-info-btn${mostrarInfo ? " is-open" : ""}`}
          onClick={() => setMostrarInfo((v) => !v)}
          aria-expanded={mostrarInfo}
          aria-label={`Cómo se calcula ${title}`}
          title="Cómo se calcula"
        >
          <Info size={15} />
        </button>
      </div>

      {mostrarInfo && <div className="despensa-perfil-kpi-info-box">{infoText}</div>}
      {children}
    </div>
  );
}

export default function PerfilIndicadoresFinancieros({
  prestamos = [],
  tarjetas = [],
  fuentesIngreso = [],
  movimientos = [],
  cuentas = [],
  presupuesto = null,
  tipoCambio = null,
  onNavigate,
}) {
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

  // 1. Nivel de endeudamiento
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
  const pctDeuda = ingresoMensual > 0 ? (deudaMensual / ingresoMensual) * 100 : null;
  const clasificacionDeuda = pctDeuda != null ? clasificarEndeudamiento(pctDeuda) : null;

  // 2. Fondo de emergencia
  const ahorroTotal = useMemo(() => {
    const cuentasAhorro = (cuentas || []).filter((c) => c.tipo === "Ahorro");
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
      if (!esMovimientoGasto(m)) continue;
      const [y] = String(m.date).slice(0, 10).split("-").map(Number);
      if (y !== year) continue;
      total += Number(m.amount) || 0;
    }
    return total / Math.max(currentMonth, 1);
  }, [movimientos]);

  const mesesCobertura = gastoMensualPromedio > 0 ? ahorroTotal / gastoMensualPromedio : null;
  const clasificacionFondo =
    mesesCobertura != null ? clasificarFondoEmergencia(mesesCobertura) : null;

  // 3. Capacidad de ahorro
  const gastoPresupuestadoMesActual = useMemo(() => {
    if (!presupuesto) return 0;
    const currentMonth = String(new Date().getMonth() + 1);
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

  const gastoMensualReferencia =
    gastoMensualPromedio > 0 ? gastoMensualPromedio : gastoPresupuestadoMesActual;
  const ahorroPotencialMensual =
    ingresoMensual > 0 ? ingresoMensual - gastoMensualReferencia : 0;
  const pctCapacidadAhorro =
    ingresoMensual > 0 ? (ahorroPotencialMensual / ingresoMensual) * 100 : 0;
  const clasificacionAhorro = clasificarCapacidadAhorro(pctCapacidadAhorro);

  return (
    <div className="despensa-perfil-kpi-stack">
      {/* KPI 1: Nivel de endeudamiento */}
      <KpiCardShell
        title="Nivel de endeudamiento"
        subtitle="Compromiso mensual de deudas frente a tus ingresos"
        infoText="(Cuotas de préstamos activos + pago mínimo de tarjetas activas) ÷ ingreso mensual neto. Saludable por debajo del 35% (óptimo ≤ 30%). No incluye membresías ni gastos variables."
      >
        {ingresoMensual === 0 ? (
          <div className="despensa-perfil-kpi-empty">
            <AlertTriangle size={16} />
            <span>
              Configura al menos una fuente de ingreso activa para calcular tu nivel de
              endeudamiento.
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
              <KpiGauge
                value={pctDeuda}
                maxValue={100}
                zones={ZONES_DEUDA}
                marks={[0, 20, 35, 50, 100]}
                ariaLabel={`Nivel de endeudamiento ${pctDeuda.toFixed(1)}%`}
              />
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
                  style={{ color: clasificacionDeuda.color }}
                >
                  {pctDeuda.toFixed(1)}%
                </span>
                <span className="despensa-perfil-kpi-status-meta">
                  <span style={{ color: clasificacionDeuda.color, fontWeight: 700 }}>
                    {clasificacionDeuda.label}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>Óptimo ≤ 30%</span>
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
                <span
                  className="despensa-mono despensa-perfil-kpi-cell-val"
                  style={{ color: "var(--sage)" }}
                >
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
                <span
                  className="despensa-mono despensa-perfil-kpi-cell-val"
                  style={{ color: "var(--stamp)" }}
                >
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
                <span
                  className="despensa-mono despensa-perfil-kpi-cell-val"
                  style={{ color: "var(--stamp)" }}
                >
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
                <span
                  className="despensa-mono despensa-perfil-kpi-cell-val"
                  style={{ color: "var(--stamp)" }}
                >
                  {formatMoney(deudaTotalTarjetas)}
                </span>
              </button>
            </div>
          </>
        )}
      </KpiCardShell>

      {/* KPI 2: Fondo de emergencia */}
      <KpiCardShell
        title="Fondo de emergencia"
        subtitle="Meses de gastos cubiertos con tus cuentas de ahorro"
        infoText="Saldo disponible en cuentas de Ahorro ÷ gasto mensual promedio de este año. Se recomienda mantener entre 3 y 6 meses de gastos cubiertos."
      >
        {mesesCobertura == null ? (
          <div className="despensa-perfil-kpi-empty">
            <AlertTriangle size={16} />
            <span>
              Registra gastos en Movimientos para calcular tu gasto mensual promedio y activar este
              indicador.
            </span>
            {onNavigate && (
              <button
                type="button"
                className="despensa-perfil-kpi-empty-btn"
                onClick={() => onNavigate("movimientos")}
              >
                <span>Ir a Movimientos</span>
                <ChevronRight size={14} />
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="despensa-perfil-kpi-body">
              <KpiGauge
                value={mesesCobertura}
                maxValue={12}
                zones={ZONES_FONDO}
                marks={[0, 3, 6, 9, 12]}
                ariaLabel={`Fondo de emergencia ${mesesCobertura.toFixed(1)} meses`}
              />
              <button
                type="button"
                className="despensa-perfil-kpi-readout"
                onClick={() => onNavigate && onNavigate("ahorro")}
                title="Ver ahorro y metas"
              >
                <span className="despensa-perfil-kpi-value-line">
                  <span
                    className="despensa-mono despensa-perfil-kpi-pct"
                    style={{ color: clasificacionFondo.color }}
                  >
                    {mesesCobertura.toFixed(1)}
                  </span>
                  <span className="despensa-perfil-kpi-unit">meses</span>
                </span>
                <span className="despensa-perfil-kpi-status-meta">
                  <span style={{ color: clasificacionFondo.color, fontWeight: 700 }}>
                    {clasificacionFondo.label}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>Meta 3–6 meses</span>
                </span>
              </button>
            </div>

            <div className="despensa-perfil-kpi-grid">
              <button
                type="button"
                className="despensa-perfil-kpi-cell"
                onClick={() => onNavigate && onNavigate("cuentas")}
                title="Ver cuentas de ahorro"
              >
                <span className="despensa-perfil-kpi-cell-top">
                  <PiggyBank size={13} style={{ color: "var(--sage)" }} />
                  <span>En ahorro</span>
                </span>
                <span
                  className="despensa-mono despensa-perfil-kpi-cell-val"
                  style={{ color: "var(--sage)" }}
                >
                  {formatMoney(ahorroTotal)}
                </span>
              </button>

              <button
                type="button"
                className="despensa-perfil-kpi-cell"
                onClick={() => onNavigate && onNavigate("movimientos")}
                title="Ver movimientos del año"
              >
                <span className="despensa-perfil-kpi-cell-top">
                  <Banknote size={13} style={{ color: "var(--stamp)" }} />
                  <span>Gasto mensual prom.</span>
                </span>
                <span
                  className="despensa-mono despensa-perfil-kpi-cell-val"
                  style={{ color: "var(--stamp)" }}
                >
                  {formatMoney(gastoMensualPromedio)}
                </span>
              </button>
            </div>
          </>
        )}
      </KpiCardShell>

      {/* KPI 3: Capacidad de ahorro */}
      <KpiCardShell
        title="Capacidad de ahorro"
        subtitle="Porcentaje de tu ingreso disponible tras gastos"
        infoText="(Ingreso mensual neto − Gasto mensual promedio) ÷ ingreso mensual neto. Representa el porcentaje disponible para ahorrar o invertir; la referencia saludable es ≥ 20%."
      >
        {ingresoMensual === 0 ? (
          <div className="despensa-perfil-kpi-empty">
            <AlertTriangle size={16} />
            <span>
              Configura al menos una fuente de ingreso activa para calcular tu capacidad de ahorro.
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
              <KpiGauge
                value={Math.max(0, Math.min(pctCapacidadAhorro, 100))}
                maxValue={100}
                zones={ZONES_AHORRO}
                marks={[0, 10, 20, 35, 50, 100]}
                ariaLabel={`Capacidad de ahorro ${pctCapacidadAhorro.toFixed(1)}%`}
              />
              <button
                type="button"
                className="despensa-perfil-kpi-readout"
                onClick={() => onNavigate && onNavigate("ahorro")}
                title="Ver sección de ahorro"
              >
                <span
                  className="despensa-mono despensa-perfil-kpi-pct"
                  style={{ color: clasificacionAhorro.color }}
                >
                  {pctCapacidadAhorro.toFixed(1)}%
                </span>
                <span className="despensa-perfil-kpi-status-meta">
                  <span style={{ color: clasificacionAhorro.color, fontWeight: 700 }}>
                    {clasificacionAhorro.label}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>Meta ≥ 20%</span>
                </span>
              </button>
            </div>

            <div className="despensa-perfil-kpi-grid despensa-perfil-kpi-grid--3">
              <button
                type="button"
                className="despensa-perfil-kpi-cell"
                onClick={() => onNavigate && onNavigate("ahorro")}
                title="Ver metas de ahorro"
              >
                <span className="despensa-perfil-kpi-cell-top">
                  <PiggyBank
                    size={13}
                    style={{ color: ahorroPotencialMensual >= 0 ? "var(--sage)" : "var(--stamp)" }}
                  />
                  <span>Remanente</span>
                </span>
                <span
                  className="despensa-mono despensa-perfil-kpi-cell-val"
                  style={{ color: ahorroPotencialMensual >= 0 ? "var(--sage)" : "var(--stamp)" }}
                >
                  {formatMoney(ahorroPotencialMensual)}
                </span>
              </button>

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
                <span
                  className="despensa-mono despensa-perfil-kpi-cell-val"
                  style={{ color: "var(--sage)" }}
                >
                  {formatMoney(ingresoMensual)}
                </span>
              </button>

              <button
                type="button"
                className="despensa-perfil-kpi-cell despensa-perfil-kpi-cell--span2"
                onClick={() => onNavigate && onNavigate("presupuesto-mensual")}
                title="Ver presupuesto mensual"
              >
                <span className="despensa-perfil-kpi-cell-top">
                  <TrendingUp size={13} style={{ color: "var(--ink-soft)" }} />
                  <span>Meta mensual sugerida (20%)</span>
                </span>
                <span
                  className="despensa-mono despensa-perfil-kpi-cell-val"
                  style={{ color: "var(--ink)" }}
                >
                  {formatMoney(ingresoMensual * 0.2)}
                </span>
              </button>
            </div>
          </>
        )}
      </KpiCardShell>
    </div>
  );
}
