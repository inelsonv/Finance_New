// Utilidades puras para planes de pago en cuotas de seguros (ej. 4 cuotas mensuales
// el día 30 de cada mes: 30 dic -> 30 ene -> 28 feb -> 30 mar) y seguimiento de
// renovación de carnet/marbete enviado por email tras cada pago.

import { clasificarFecha, DIAS_COBRO_DEFAULT } from "./quincenaConfig";

function parseFechaYMD(fechaStr) {
  if (!fechaStr || typeof fechaStr !== "string") return null;
  const parts = fechaStr.trim().split("-").map(Number);
  if (parts.length < 3 || parts.some((n) => !Number.isFinite(n))) return null;
  const [year, month, day] = parts;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { year, month, day };
}

function formatYMD(year, month, day) {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/**
 * Suma `mesesOffset` meses a `fechaBaseStr` manteniendo el mismo día del mes
 * original (ancla). Si el mes destino tiene menos días (ej. 30 de febrero),
 * se ajusta al último día de ese mes (28 o 29), pero al mes siguiente vuelve al día 30.
 */
export function sumarMesesMismoDia(fechaBaseStr, mesesOffset) {
  const base = parseFechaYMD(fechaBaseStr);
  if (!base) return "";
  const totalMeses = (base.year * 12 + (base.month - 1)) + Number(mesesOffset || 0);
  const targetYear = Math.floor(totalMeses / 12);
  const targetMonth = (totalMeses % 12) + 1;
  const maxDay = new Date(targetYear, targetMonth, 0).getDate();
  const targetDay = Math.min(base.day, maxDay);
  return formatYMD(targetYear, targetMonth, targetDay);
}

/**
 * Suma `diasOffset` días calendario a `fechaBaseStr`.
 */
export function sumarDiasFecha(fechaBaseStr, diasOffset) {
  const base = parseFechaYMD(fechaBaseStr);
  if (!base) return "";
  const d = new Date(base.year, base.month - 1, base.day + Number(diasOffset || 0));
  return formatYMD(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

/**
 * Calcula el período quincenal (year, month, quincena, periodoKey) para una fecha YYYY-MM-DD
 * respetando los días de cobro configurados (ej. [15, 30] -> día 30 de diciembre pertenece
 * a Q1 de Enero del año siguiente; día 30 de enero pertenece a Q1 de Febrero).
 */
export function periodoDeFechaCuota(fechaStr, diasCobro = DIAS_COBRO_DEFAULT) {
  const parsed = parseFechaYMD(fechaStr);
  if (!parsed) return null;
  const clasificado = clasificarFecha(fechaStr, diasCobro);
  if (!clasificado) return null;
  const { year, month, quincena } = clasificado;
  const periodoKey = `${year}-${String(month).padStart(2, "0")}-${quincena}`;
  return {
    year,
    month,
    day: parsed.day,
    quincena,
    periodoKey,
  };
}

/**
 * Genera el arreglo de cuotas de un seguro preservando estados previos de cuotas
 * ya pagadas cuando el usuario edita la póliza.
 */
export function generarCuotasSeguro({
  cantidad = 4,
  montoCuota = 0,
  fechaPrimera = "",
  frecuencia = "Mensual",
  primeraCuotaPagada = false,
  cuotasPrevias = [],
  renuevaCarnetPorCuota = true,
  tieneCarnetInicial = false,
}) {
  const n = Math.min(Math.max(parseInt(cantidad, 10) || 1, 1), 36);
  const monto = Math.round((Number(montoCuota) || 0) * 100) / 100;
  if (!fechaPrimera || monto <= 0) return [];

  const prevByNum = new Map(
    (Array.isArray(cuotasPrevias) ? cuotasPrevias : []).map((c) => [Number(c?.numero), c])
  );

  const list = [];
  for (let i = 0; i < n; i++) {
    const numero = i + 1;
    const prev = prevByNum.get(numero);
    const fechaVencimiento =
      frecuencia === "Quincenal"
        ? sumarDiasFecha(fechaPrimera, i * 15)
        : sumarMesesMismoDia(fechaPrimera, i);

    const pagadaInicial =
      prev != null
        ? Boolean(prev.pagada)
        : numero === 1 && Boolean(primeraCuotaPagada);

    const fechaPago =
      prev?.fechaPago || (pagadaInicial ? fechaVencimiento : null);

    const carnetActualizado =
      prev != null
        ? Boolean(prev.carnetActualizado)
        : Boolean(pagadaInicial && tieneCarnetInicial);

    const carnetPendienteEmail =
      prev != null
        ? Boolean(prev.carnetPendienteEmail)
        : Boolean(pagadaInicial && renuevaCarnetPorCuota && !tieneCarnetInicial);

    list.push({
      numero,
      fechaVencimiento,
      monto,
      pagada: pagadaInicial,
      fechaPago,
      metodoPago: prev?.metodoPago || null,
      tarjetaId: prev?.tarjetaId || null,
      tarjetaNombre: prev?.tarjetaNombre || "",
      movimientoId: prev?.movimientoId || null,
      carnetActualizado,
      carnetPendienteEmail,
      carnetActualizadoFecha: prev?.carnetActualizadoFecha || null,
    });
  }
  return list;
}

/**
 * Devuelve las cuotas válidas si el seguro tiene un plan de cuotas activo.
 */
export function obtenerCuotasSeguroActivas(seguro) {
  if (!seguro || seguro.estado === "Cancelado") return [];
  const plan = seguro.planCuotas;
  if (!plan || !plan.activo || !Array.isArray(plan.cuotas)) return [];
  return plan.cuotas.filter(
    (c) => c && c.fechaVencimiento && Number(c.monto) > 0
  );
}

/**
 * Resumen rápido de avance del plan de cuotas y estado del carnet/marbete por email.
 */
export function resumenCuotasSeguro(seguro) {
  const cuotas = obtenerCuotasSeguroActivas(seguro);
  if (cuotas.length === 0) return null;
  const pagadas = cuotas.filter((c) => c.pagada);
  const pendientes = cuotas.filter((c) => !c.pagada);
  const proximaCuota = pendientes[0] || null;
  const cuotaPendienteCarnet =
    [...pagadas].reverse().find((c) => c.carnetPendienteEmail && !c.carnetActualizado) || null;
  const montoTotal = cuotas.reduce((s, c) => s + (Number(c.monto) || 0), 0);
  const montoPagado = pagadas.reduce((s, c) => s + (Number(c.monto) || 0), 0);
  const montoPendiente = Math.max(0, Math.round((montoTotal - montoPagado) * 100) / 100);
  return {
    total: cuotas.length,
    pagadasCount: pagadas.length,
    pendientesCount: pendientes.length,
    proximaCuota,
    cuotaPendienteCarnet,
    montoTotal: Math.round(montoTotal * 100) / 100,
    montoPagado: Math.round(montoPagado * 100) / 100,
    montoPendiente,
    completado: pendientes.length === 0,
  };
}

/**
 * Devuelve un nuevo objeto `planCuotas` marcando la cuota `cuotaNumero` como pagada
 * (o desmarcándola si `pagada = false`).
 */
export function construirPlanCuotasActualizado(
  seguro,
  cuotaNumero,
  {
    pagada = true,
    fechaPago = null,
    metodoPago = null,
    tarjetaId = null,
    tarjetaNombre = "",
    movimientoId = null,
  } = {}
) {
  const plan = seguro?.planCuotas;
  if (!plan || !Array.isArray(plan.cuotas)) return null;
  const renuevaCarnet = Boolean(plan.renuevaCarnetPorCuota);
  const cuotasActualizadas = plan.cuotas.map((c) => {
    if (Number(c.numero) !== Number(cuotaNumero)) return c;
    if (!pagada) {
      return {
        ...c,
        pagada: false,
        fechaPago: null,
        movimientoId: null,
        carnetPendienteEmail: false,
      };
    }
    return {
      ...c,
      pagada: true,
      fechaPago: fechaPago || new Date().toISOString().slice(0, 10),
      metodoPago: metodoPago || plan.metodoPago || null,
      tarjetaId: tarjetaId || plan.tarjetaId || null,
      tarjetaNombre: tarjetaNombre || plan.tarjetaNombre || "",
      movimientoId: movimientoId || c.movimientoId || null,
      carnetPendienteEmail: renuevaCarnet ? true : false,
      carnetActualizado: renuevaCarnet ? false : Boolean(c.carnetActualizado),
    };
  });
  return {
    ...plan,
    cuotas: cuotasActualizadas,
  };
}

/**
 * Marca las cuotas pagadas que estaban esperando nuevo carnet por email como actualizadas.
 */
export function construirPlanCuotasCarnetActualizado(seguro, fechaStr = null) {
  const plan = seguro?.planCuotas;
  if (!plan || !Array.isArray(plan.cuotas)) return null;
  const hoy = fechaStr || new Date().toISOString().slice(0, 10);
  return {
    ...plan,
    ultimoCarnetActualizadoFecha: hoy,
    cuotas: plan.cuotas.map((c) => {
      if (!c.pagada) return c;
      if (c.carnetPendienteEmail || !c.carnetActualizado) {
        return {
          ...c,
          carnetPendienteEmail: false,
          carnetActualizado: true,
          carnetActualizadoFecha: hoy,
        };
      }
      return c;
    }),
  };
}

/**
 * Clave única del ítem en ChecklistPagos para una cuota de seguro.
 */
export function checklistKeyCuotaSeguro(seguroId, cuotaNumero) {
  return `seguro-cuota-${seguroId}-${cuotaNumero}`;
}
