// Calcula cuánto se presupuestó y cuánto se gastó realmente en un rango de
// fechas de una quincena específica (year, month, quincena). Reutilizado por
// la tarjeta "Quincena actual" y por la evaluación de cumplimiento de puntos.
import { esPagoDeTarjeta } from "./tarjetaBalance";
import { rangoFechasQuincenaConfigurado } from "./quincenaConfig";
import { calcularMontoPresupuestadoPrestamoEnPeriodo } from "./prestamoDivision";
import { contratoActivoEnMes, calcularQuincenaEfectivaContrato } from "../components/Contratos";

export function rangoFechasQuincena(year, month, quincena, diasCobro) {
  return rangoFechasQuincenaConfigurado(year, month, quincena, diasCobro);
}

export function calcularResumenQuincena({ year, month, quincena, presupuesto, categoriasGasto, prestamos, contratos, movimientos, diasCobro, eventos, tarjetas, tipoCambio, periodoHoy = undefined }) {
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
    const montoPrestamo = calcularMontoPresupuestadoPrestamoEnPeriodo(p, {
      year,
      month,
      quincena,
      movimientos,
      diasCobro,
      periodoHoy,
    });
    if (montoPrestamo > 0) {
      presupuestado += montoPrestamo;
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

  // Los pagos de tarjeta quedan fuera de lo presupuestado y de lo gastado: los
  // consumos ya cuentan en su categoría y se contarían dos veces.
  let gastado = 0;
  for (const m of movimientos || []) {
    const esEgresoPago =
      m.type === "Gasto" ||
      m.type === "Pago de préstamo" ||
      m.type === "Pago de membresía" ||
      m.type === "Pago de servicio";
    if (!esEgresoPago || esPagoDeTarjeta(m)) continue;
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
