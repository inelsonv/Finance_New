// Calcula cuánto se presupuestó y cuánto se gastó realmente en un rango de
// fechas de una quincena específica (year, month, quincena). Reutilizado por
// la tarjeta "Quincena actual" y por la evaluación de cumplimiento de puntos.
import { rangoFechasQuincenaConfigurado } from "./quincenaConfig";
import { esCuotaDivididaEnMes, estaPrestamoQuincenalActivoEnPeriodo } from "./prestamoDivision";
import { calcularSaldoPendientePrestamo } from "./cuentasSaldo";
import { esMicrocreditoPrestamo, pagadoDePrestamo } from "./endeudamiento";
import { contratoActivoEnMes, calcularQuincenaEfectivaContrato } from "../components/Contratos";

export function rangoFechasQuincena(year, month, quincena, diasCobro) {
  return rangoFechasQuincenaConfigurado(year, month, quincena, diasCobro);
}

export function calcularResumenQuincena({ year, month, quincena, presupuesto, categoriasGasto, prestamos, contratos, movimientos, diasCobro, eventos, tarjetas, tipoCambio }) {
  const { fechaInicio, fechaFin } = rangoFechasQuincena(year, month, quincena, diasCobro);

  let presupuestado = 0;
  const categoriasManualesConMonto = new Set();
  for (const c of categoriasGasto || []) {
    const val = presupuesto?.[c.nombre]?.[String(month)]?.[quincena];
    if (typeof val === "number" && val > 0) {
      presupuestado += val;
      categoriasManualesConMonto.add(String(c.nombre || "").trim().toLowerCase());
    }
  }
  for (const e of eventos || []) {
    if (e.estado === "Cancelado" || !e.montoEstimado || !e.fecha) continue;
    if (e.categoriaGasto && categoriasManualesConMonto.has(String(e.categoriaGasto).trim().toLowerCase())) {
      continue;
    }
    if (e.fecha >= fechaInicio && e.fecha <= fechaFin) {
      presupuestado += Number(e.montoEstimado) || 0;
    }
  }
  for (const p of prestamos || []) {
    if (esMicrocreditoPrestamo(p)) continue;
    if (p.estado !== "Activo") continue;
    const ovKey = `${year}-${month}-${quincena}`;
    if (p.presupuestoOverrides && Object.prototype.hasOwnProperty.call(p.presupuestoOverrides, ovKey)) {
      const ovMonto = Number(p.presupuestoOverrides[ovKey]);
      if (Number.isFinite(ovMonto)) {
        presupuestado += ovMonto;
        continue;
      }
    }
    if (p.frecuenciaCuota === "Personalizado") {
      const pagadoPers = pagadoDePrestamo(p, movimientos);
      const pendPers = calcularSaldoPendientePrestamo(p, pagadoPers);
      const rowsValidas = (p.cuotasPersonalizadas || []).filter((c) => c && c.fecha);
      const sinMontoCount = rowsValidas.filter((c) => !(Number(c.monto) > 0)).length;
      const sumExplicit = rowsValidas.reduce((s, c) => s + (Number(c.monto) > 0 ? Number(c.monto) : 0), 0);
      const montoFallback = sinMontoCount > 0 ? Math.max(pendPers - Math.max(sumExplicit - pagadoPers, 0), 0) / sinMontoCount : 0;

      for (const c of rowsValidas) {
        const montoRow = Number(c.monto) > 0 ? Number(c.monto) : Math.round(montoFallback * 100) / 100;
        if (montoRow <= 0) continue;
        if (c.fecha >= fechaInicio && c.fecha <= fechaFin) presupuestado += montoRow;
      }
      continue;
    }
    if (p.frecuenciaCuota === "Fecha límite" && p.fechaLimite) {
      if (p.fechaLimite >= fechaInicio && p.fechaLimite <= fechaFin) {
        const pagadoLim = pagadoDePrestamo(p, movimientos);
        presupuestado += calcularSaldoPendientePrestamo(p, pagadoLim);
      }
      continue;
    }
    if (p.frecuenciaCuota === "Quincenal") {
      if (estaPrestamoQuincenalActivoEnPeriodo(p, year, month, quincena)) {
        presupuestado += Number(p.cuota) || 0;
      }
      continue;
    }
    if (!p.fechaInicio || typeof p.fechaInicio !== "string" || !p.cuota) continue;
    const parts = p.fechaInicio.split("-").map(Number);
    if (parts.length < 2 || isNaN(parts[0]) || isNaN(parts[1])) continue;
    const [sy, sm, sd] = parts;
    if (!sy || !sm) continue;
    const mesesTotales = p.plazoUnidad === "años" ? (p.plazo || 0) * 12 : p.plazo || 0;
    const offset = (year - sy) * 12 + (month - sm);
    const activo = offset >= 0 && offset < mesesTotales;
    const quincenaCuota = sd && sd >= 15 ? "Q2" : "Q1";

    const overrides = p.quincenaOverrides || {};
    const overrideEsteMesRaw = overrides[`${month}-${year}`];
    const overrideEsteMes = overrideEsteMesRaw && typeof overrideEsteMesRaw === "object" ? overrideEsteMesRaw : null;

    // Si la cuota está dividida entre ambas quincenas en este mes (según su escenario: anual, semestral, trimestral, etc.):
    if (esCuotaDivididaEnMes(p, month, year)) {
      const q1Monto = p.cuotaQ1 != null ? Number(p.cuotaQ1) : Math.round((Number(p.cuota) || 0) / 2);
      const q2Monto = p.cuotaQ2 != null ? Number(p.cuotaQ2) : (Number(p.cuota) || 0) - q1Monto;
      const montoQuincena = quincena === "Q1" ? q1Monto : q2Monto;
      if (activo && !overrideEsteMes) presupuestado += montoQuincena;
      for (const destino of Object.values(overrides)) {
        if (!destino || typeof destino !== "object") continue;
        if (destino.year === year && destino.month === month && destino.quincena === quincena) {
          presupuestado += montoQuincena;
        }
      }
      continue;
    }

    // Si esta cuota se movió manualmente a otra quincena ("Mover a otra
    // quincena" en el Checklist), no debe seguir contando en su posición
    // original — y si se movió una cuota de OTRO mes hacia esta quincena,
    // sí debe contar aquí.
    if (activo && !overrideEsteMes && quincenaCuota === quincena) presupuestado += Number(p.cuota) || 0;
    for (const destino of Object.values(overrides)) {
      if (!destino || typeof destino !== "object") continue;
      if (destino.year === year && destino.month === month && destino.quincena === quincena) {
        presupuestado += Number(p.cuota) || 0;
      }
    }
  }

  for (const c of contratos || []) {
    if (!c || c.estado !== "Activo") continue;
    const ovKey = `${year}-${month}-${quincena}`;
    if (c.presupuestoOverrides && Object.prototype.hasOwnProperty.call(c.presupuestoOverrides, ovKey)) {
      const ovMonto = Number(c.presupuestoOverrides[ovKey]);
      if (Number.isFinite(ovMonto)) {
        presupuestado += Math.max(ovMonto, 0);
        continue;
      }
    }
    if (!c.diaPago || !c.montoEstimado) continue;
    for (const offset of [0, -1]) {
      let mesFacturacion = month + offset;
      let yearFacturacion = year;
      if (mesFacturacion < 1) {
        mesFacturacion = 12;
        yearFacturacion -= 1;
      }
      if (!contratoActivoEnMes(c, yearFacturacion, mesFacturacion)) continue;
      const efectivo = calcularQuincenaEfectivaContrato(c.diaPago, c.diasGracia, yearFacturacion, mesFacturacion);
      if (efectivo && efectivo.year === year && efectivo.month === month && efectivo.quincena === quincena) {
        presupuestado += Number(c.montoEstimado) || 0;
        break;
      }
    }
  }

  // Pagos mínimos o abonos presupuestados de tarjetas de crédito correspondientes a esta quincena
  // Se consideran overrides manuales en cualquier quincena/año y el mínimo automático desde nov 2026 en adelante
  const aplicaTarjetas = year > 2026 || (year === 2026 && month >= 11);
  for (const t of tarjetas || []) {
    if (t.estado && t.estado !== "Activa") continue;
    const diaPago = Number(t.fechaPago) || 20;
    const quincenaTarjeta = diaPago >= 15 ? "Q2" : "Q1";

    const ovKeyRD = `${year}-${month}-${quincena}-RD`;
    const ovKeyLegacy = `${year}-${month}-${quincena}`;
    const tieneOvRD = Boolean(
      t.presupuestoOverrides &&
      (Object.prototype.hasOwnProperty.call(t.presupuestoOverrides, ovKeyRD) ||
        Object.prototype.hasOwnProperty.call(t.presupuestoOverrides, ovKeyLegacy))
    );
    if (tieneOvRD) {
      const ovValRD = Number(
        Object.prototype.hasOwnProperty.call(t.presupuestoOverrides, ovKeyRD)
          ? t.presupuestoOverrides[ovKeyRD]
          : t.presupuestoOverrides[ovKeyLegacy]
      );
      if (Number.isFinite(ovValRD)) presupuestado += Math.max(ovValRD, 0);
    } else if (aplicaTarjetas && quincenaTarjeta === quincena) {
      const saldoRD = Number(t.saldoActual) || 0;
      const minRD = Number(t.pagoMinimo) || 0;
      if (saldoRD > 0 && minRD > 0) {
        presupuestado += minRD;
      }
    }

    const ovKeyUSD = `${year}-${month}-${quincena}-USD`;
    const tieneOvUSD = Boolean(
      t.presupuestoOverrides &&
      Object.prototype.hasOwnProperty.call(t.presupuestoOverrides, ovKeyUSD)
    );
    if (tieneOvUSD) {
      const ovValUSD = Number(t.presupuestoOverrides[ovKeyUSD]);
      if (Number.isFinite(ovValUSD)) presupuestado += Math.max(ovValUSD, 0);
    } else if (aplicaTarjetas && t.tieneMonedaSecundaria && quincenaTarjeta === quincena) {
      const saldoUSD = Number(t.saldoActualUSD) || 0;
      const minUSD = Number(t.pagoMinimoUSD) || 0;
      if (saldoUSD > 0 && minUSD > 0) {
        presupuestado += tipoCambio ? minUSD * tipoCambio : minUSD;
      }
    }
  }

  let gastado = 0;
  for (const m of movimientos || []) {
    const esEgresoPago =
      m.type === "Gasto" ||
      m.type === "Pago de préstamo" ||
      m.type === "Pago de tarjeta" ||
      m.type === "Pago de membresía" ||
      m.type === "Pago de servicio";
    if (!esEgresoPago) continue;
    if (!m.date || m.date < fechaInicio || m.date > fechaFin) continue;
    gastado += Number(m.amount) || 0;
  }

  return { fechaInicio, fechaFin, presupuestado, gastado };
}

// Convierte el monto esperado de cada fuente de ingreso activa a un
// equivalente MENSUAL según su frecuencia, y lo divide entre 2 para obtener
// un estimado de ingreso fijo por quincena (aproximado cuando hay fuentes con
// distintas frecuencias mezcladas).
const FRECUENCIA_FACTOR = { Semanal: 52 / 12, Quincenal: 2, Mensual: 1, Anual: 1 / 12, Único: 0 };

export function calcularIngresoQuincenal(fuentesIngreso) {
  let mensual = 0;
  for (const f of fuentesIngreso || []) {
    if (f.estado !== "Activo" || f.montoEsperado == null) continue;
    mensual += f.montoEsperado * (FRECUENCIA_FACTOR[f.frecuencia] ?? 1);
  }
  return mensual / 2;
}
