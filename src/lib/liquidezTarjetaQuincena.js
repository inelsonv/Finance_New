import { generarPlanChecklistPeriodo } from "./generadorChecklistItems";
import { calcularPresupuestoIngresosAnual, MESES_NOMBRES_INGRESO } from "./presupuestoIngreso";
import {
  clasificarFecha,
  fechaStrEnZona,
  rangoFechasQuincenaConfigurado,
} from "./quincenaConfig";
import {
  calcularPeriodoPagoTarjeta,
  esMovimientoConsumoTarjeta,
  fechaPagoEfectivaMovimientoTarjeta,
} from "./tarjetaCiclos";

export const CONTROL_LIQUIDEZ_TARJETA_DEFAULT = {
  activo: true,
  // "presupuesto_efectivo" (recomendado) | "monto_fijo" | "porcentaje"
  modoReserva: "presupuesto_efectivo",
  // En modo presupuesto_efectivo, trata partidas sin método definido como efectivo/transferencia por seguridad
  incluirSinMetodoEnReserva: true,
  // Colchón adicional opcional (RD$) encima de lo presupuestado en efectivo/transferencia
  margenExtraEfectivo: 0,
  // Usado cuando modoReserva === "monto_fijo"
  montoFijoReserva: 10000,
  // Usado cuando modoReserva === "porcentaje"
  porcentajeReserva: 30,
  // % del techo seguro a partir del cual se muestra advertencia preventiva (ámbar)
  umbralAlertaPct: 80,
  // Si es true, impide registrar nuevos consumos con tarjeta que excedan el techo seguro
  bloquearExcesoGasto: false,
};

const MODOS_VALIDOS = new Set(["presupuesto_efectivo", "monto_fijo", "porcentaje"]);

export function normalizarConfigLiquidezTarjeta(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const modo = MODOS_VALIDOS.has(src.modoReserva)
    ? src.modoReserva
    : CONTROL_LIQUIDEZ_TARJETA_DEFAULT.modoReserva;
  const margenExtra = Number(src.margenExtraEfectivo);
  const montoFijo = Number(src.montoFijoReserva);
  const pctReserva = Number(src.porcentajeReserva);
  const umbral = Number(src.umbralAlertaPct);

  return {
    activo: src.activo !== false,
    modoReserva: modo,
    incluirSinMetodoEnReserva: src.incluirSinMetodoEnReserva !== false,
    margenExtraEfectivo:
      Number.isFinite(margenExtra) && margenExtra >= 0 ? Math.round(margenExtra * 100) / 100 : 0,
    montoFijoReserva:
      Number.isFinite(montoFijo) && montoFijo >= 0
        ? Math.round(montoFijo * 100) / 100
        : CONTROL_LIQUIDEZ_TARJETA_DEFAULT.montoFijoReserva,
    porcentajeReserva:
      Number.isFinite(pctReserva) && pctReserva >= 0
        ? Math.min(Math.max(Math.round(pctReserva), 0), 95)
        : CONTROL_LIQUIDEZ_TARJETA_DEFAULT.porcentajeReserva,
    umbralAlertaPct:
      Number.isFinite(umbral) && umbral >= 40
        ? Math.min(Math.max(Math.round(umbral), 40), 100)
        : CONTROL_LIQUIDEZ_TARJETA_DEFAULT.umbralAlertaPct,
    bloquearExcesoGasto: Boolean(src.bloquearExcesoGasto),
  };
}

/**
 * Determina si un método de pago requiere liquidez real en cuenta/efectivo
 * (Efectivo, Transferencia, Débito, Cheque, Otro).
 * Excluye explícitamente Tarjeta de crédito (evita doble conteo) y
 * Descuento Nómina (ya descontado del ingreso neto).
 */
export function esMetodoLiquidezEfectivo(metodoRaw, incluirSinMetodo = true) {
  const m = String(metodoRaw || "").trim().toLowerCase();
  if (!m || m === "sin definir" || m === "sin método") {
    return Boolean(incluirSinMetodo);
  }
  if (m.includes("tarjeta") && m.includes("cr")) return false;
  if (m.includes("nómina") || m.includes("nomina")) return false;
  return true;
}

export function formatearPeriodoCorto(periodo) {
  if (!periodo?.month || !periodo?.quincena) return "";
  const mes = MESES_NOMBRES_INGRESO[(Number(periodo.month) || 1) - 1] || "";
  const mesCorto = mes.slice(0, 3);
  return `${mesCorto} ${periodo.quincena} ${periodo.year || ""}`.trim();
}

export function formatearFechaCortaEs(fechaStr) {
  if (!fechaStr || typeof fechaStr !== "string") return "";
  const parts = fechaStr.slice(0, 10).split("-").map(Number);
  if (parts.length < 3 || parts.some((n) => !Number.isFinite(n))) return fechaStr;
  const [, m, d] = parts;
  const mes = (MESES_NOMBRES_INGRESO[(m || 1) - 1] || "").slice(0, 3).toLowerCase();
  return `${d} ${mes}`;
}

function resolverIngresoNetoQuincena({
  periodo,
  fuentesIngreso = [],
  ingresosPuntuales = [],
  ingresosReportados = [],
  vacaciones = [],
  diasCobro = [15, 30],
}) {
  if (!periodo?.year || !periodo?.month || !periodo?.quincena) return 0;
  try {
    const anual = calcularPresupuestoIngresosAnual({
      fuentesIngreso,
      ingresosPuntuales,
      ingresosReportados,
      vacaciones,
      year: periodo.year,
      diasCobro,
    });
    const qKey = `${periodo.month}-${periodo.quincena}`;
    const qData = anual?.ingresosPorQuincena?.[qKey];
    if (qData && Number(qData.total) > 0) {
      return Math.round(Number(qData.total) * 100) / 100;
    }
    const regQ = Number(anual?.regularNetoQuincenal) || 0;
    return Math.round(regQ * 100) / 100;
  } catch {
    return 0;
  }
}

/**
 * Evalúa la liquidez de la quincena objetivo donde tocará pagar una tarjeta de crédito:
 *   Techo seguro de tarjetas = Ingreso neto de la quincena de pago − Reserva de efectivo/transferencia
 *
 * También calcula cuánto ya está acumulado en consumos pendientes de tarjetas que vencen
 * en esa misma quincena y cuál es el impacto de agregar un nuevo consumo (`montoAdicional`).
 */
export function evaluarLiquidezTarjetaParaPeriodo({
  periodo,
  fechaPagoStr = "",
  tarjeta = null,
  tarjetas = [],
  movimientos = [],
  fuentesIngreso = [],
  ingresosPuntuales = [],
  ingresosReportados = [],
  vacaciones = [],
  presupuesto = {},
  presupuestoYear,
  categoriasGasto = [],
  prestamos = [],
  contratos = [],
  eventos = [],
  metasAhorro = [],
  renovaciones = [],
  diezmoConfig = null,
  cuentas = [],
  entidades = [],
  ordenesCompra = [],
  products = [],
  checklistTodos = {},
  diasCobro = [15, 30],
  tipoCambio,
  config = null,
  montoAdicional = 0,
}) {
  const cfg = normalizarConfigLiquidezTarjeta(config);
  if (!periodo?.year || !periodo?.month || !periodo?.quincena) return null;

  const periodoKey = `${periodo.year}-${periodo.month}-${periodo.quincena}`;
  const checklistPeriodo = checklistTodos?.[periodoKey] || {};

  // 1. Ingreso neto esperado en la quincena en que vencerá el pago de la tarjeta
  const ingresoQuincena = resolverIngresoNetoQuincena({
    periodo,
    fuentesIngreso,
    ingresosPuntuales,
    ingresosReportados,
    vacaciones,
    diasCobro,
  });

  // 2. Partidas presupuestadas de esa quincena que requieren Efectivo, Transferencia o Débito
  const presupuestoAplicable =
    !presupuestoYear || Number(periodo.year) === Number(presupuestoYear) ? presupuesto || {} : {};

  let presupuestadoEfectivoTransferencia = 0;
  let presupuestadoTarjeta = 0;
  const partidasReservadas = [];

  try {
    const plan = generarPlanChecklistPeriodo({
      periodo,
      categoriasGasto,
      presupuesto: presupuestoAplicable,
      prestamos,
      tarjetas,
      contratos,
      eventos,
      presupuestoYear: periodo.year,
      movimientos,
      tipoCambio,
      fuentesIngreso,
      ingresosPuntuales,
      vacaciones,
      metasAhorro,
      renovaciones,
      diezmoConfig,
      cuentas,
      entidades,
      ordenesCompra,
      products,
      checklist: checklistPeriodo,
      diasCobro,
    });

    for (const it of plan?.items || []) {
      const monto = Number(it?.monto) || 0;
      if (monto <= 0) continue;

      // Excluir ítems que representan pago de tarjeta de crédito para no hacer doble conteo
      if (it.esTarjeta) continue;

      const estadoGuardado = checklistPeriodo?.items?.[it.key] || {};
      const metodoEfectivo = estadoGuardado.metodoPago || it.metodoDefault || "";

      if (esMetodoLiquidezEfectivo(metodoEfectivo, cfg.incluirSinMetodoEnReserva)) {
        presupuestadoEfectivoTransferencia += monto;
        partidasReservadas.push({
          key: it.key,
          nombre: it.nombre,
          monto: Math.round(monto * 100) / 100,
          metodo: metodoEfectivo || "Sin definir",
        });
      } else if (String(metodoEfectivo).toLowerCase().includes("tarjeta")) {
        presupuestadoTarjeta += monto;
      }
    }
  } catch {
    // Si falla el cálculo detallado, continuamos con 0 en partidas
  }

  presupuestadoEfectivoTransferencia = Math.round(presupuestadoEfectivoTransferencia * 100) / 100;
  presupuestadoTarjeta = Math.round(presupuestadoTarjeta * 100) / 100;
  partidasReservadas.sort((a, b) => b.monto - a.monto);

  // 3. Reserva de efectivo protegido según la modalidad elegida en Configuración
  let reservaEfectivo = 0;
  let etiquetaReserva = "";
  if (cfg.modoReserva === "monto_fijo") {
    reservaEfectivo = cfg.montoFijoReserva;
    etiquetaReserva = "Monto fijo protegido";
  } else if (cfg.modoReserva === "porcentaje") {
    reservaEfectivo = Math.round(ingresoQuincena * (cfg.porcentajeReserva / 100) * 100) / 100;
    etiquetaReserva = `${cfg.porcentajeReserva}% del ingreso protegido`;
  } else {
    reservaEfectivo =
      Math.round((presupuestadoEfectivoTransferencia + cfg.margenExtraEfectivo) * 100) / 100;
    etiquetaReserva =
      cfg.margenExtraEfectivo > 0
        ? "Presupuestado efectivo/transf. + colchón"
        : "Presupuestado efectivo y transf.";
  }

  // 4. Techo seguro disponible para pagos de tarjeta en esa quincena
  const techoSeguroTarjetas = Math.max(0, Math.round((ingresoQuincena - reservaEfectivo) * 100) / 100);

  // 5. Consumos pendientes con tarjetas cuya fecha de pago cae dentro de esa quincena
  const rangoQ = rangoFechasQuincenaConfigurado(
    periodo.year,
    periodo.month,
    periodo.quincena,
    diasCobro
  );

  let consumidoTarjetasQuincena = 0;
  let consumidoEstaTarjeta = 0;
  let cantidadConsumos = 0;
  const tarjetasInvolucradasMap = new Map();

  if (rangoQ?.fechaInicio && rangoQ?.fechaFin) {
    for (const m of movimientos || []) {
      if (!esMovimientoConsumoTarjeta(m)) continue;
      if (m.pagado === true) continue;
      const fechaPagoMov = fechaPagoEfectivaMovimientoTarjeta(m, tarjetas);
      if (!fechaPagoMov) continue;
      if (fechaPagoMov < rangoQ.fechaInicio || fechaPagoMov > rangoQ.fechaFin) continue;
      const amt = Number(m.amount) || 0;
      if (amt <= 0) continue;

      consumidoTarjetasQuincena += amt;
      cantidadConsumos += 1;

      const tId = m.tarjetaId || m.tarjetaNombre || "otra";
      if (tarjeta && (m.tarjetaId === tarjeta.id || m.tarjetaNombre === tarjeta.nombre)) {
        consumidoEstaTarjeta += amt;
      }
      tarjetasInvolucradasMap.set(tId, (tarjetasInvolucradasMap.get(tId) || 0) + amt);
    }
  }

  consumidoTarjetasQuincena = Math.round(consumidoTarjetasQuincena * 100) / 100;
  consumidoEstaTarjeta = Math.round(consumidoEstaTarjeta * 100) / 100;

  const extraNum = Number.isFinite(Number(montoAdicional)) && Number(montoAdicional) > 0
    ? Math.round(Number(montoAdicional) * 100) / 100
    : 0;
  const totalProyectado = Math.round((consumidoTarjetasQuincena + extraNum) * 100) / 100;
  const margenDisponibleActual = Math.round((techoSeguroTarjetas - consumidoTarjetasQuincena) * 100) / 100;
  const margenDisponibleProyectado = Math.round((techoSeguroTarjetas - totalProyectado) * 100) / 100;
  const excesoProyectado = Math.max(0, Math.round((totalProyectado - techoSeguroTarjetas) * 100) / 100);
  const efectivoRestanteEstimado = Math.round((ingresoQuincena - totalProyectado) * 100) / 100;
  const porcentajeUso =
    techoSeguroTarjetas > 0
      ? Math.round((totalProyectado / techoSeguroTarjetas) * 1000) / 10
      : totalProyectado > 0
        ? 100
        : 0;

  const sinDatosIngreso = ingresoQuincena <= 0;
  let nivel = "saludable";
  if (!sinDatosIngreso) {
    if (excesoProyectado > 0.01) {
      nivel = "critico";
    } else if (porcentajeUso >= cfg.umbralAlertaPct) {
      nivel = "alerta";
    }
  }

  return {
    config: cfg,
    periodo,
    periodoKey,
    periodoLabel: formatearPeriodoCorto(periodo),
    fechaPagoStr,
    fechaPagoCorta: formatearFechaCortaEs(fechaPagoStr),
    rangoQuincena: rangoQ,
    sinDatosIngreso,
    ingresoQuincena,
    presupuestadoEfectivoTransferencia,
    presupuestadoTarjeta,
    partidasReservadas,
    reservaEfectivo,
    etiquetaReserva,
    techoSeguroTarjetas,
    consumidoTarjetasQuincena,
    consumidoEstaTarjeta,
    cantidadConsumos,
    montoAdicional: extraNum,
    totalProyectado,
    margenDisponibleActual,
    margenDisponibleProyectado,
    excesoProyectado,
    efectivoRestanteEstimado,
    porcentajeUso,
    nivel, // "saludable" | "alerta" | "critico"
    excedeTecho: !sinDatosIngreso && excesoProyectado > 0.01,
    debeBloquear: Boolean(cfg.activo && cfg.bloquearExcesoGasto && !sinDatosIngreso && excesoProyectado > 0.01),
  };
}

/**
 * Evalúa el impacto de un consumo realizado en `fechaConsumo` con una tarjeta específica.
 */
export function evaluarConsumoConTarjeta({
  tarjeta,
  fechaConsumo,
  montoAdicional = 0,
  diasCobro = [15, 30],
  ...resto
}) {
  if (!tarjeta || (tarjeta.tipoTarjeta || "Crédito") !== "Crédito") return null;
  const fechaRef = fechaConsumo || fechaStrEnZona(new Date());
  const ciclo = calcularPeriodoPagoTarjeta(tarjeta, fechaRef, diasCobro);
  if (!ciclo?.periodoPago) return null;

  return evaluarLiquidezTarjetaParaPeriodo({
    periodo: ciclo.periodoPago,
    fechaPagoStr: ciclo.fechaPagoStr,
    tarjeta,
    diasCobro,
    montoAdicional,
    ...resto,
  });
}

/**
 * Resume el estado de liquidez de TODAS las tarjetas de crédito activas si se
 * consumiera hoy, agrupado por quincena objetivo de pago (y manteniendo el detalle
 * de qué tarjetas vencen en cada quincena).
 */
export function evaluarResumenLiquidezTarjetasHoy({
  tarjetas = [],
  fechaReferencia,
  diasCobro = [15, 30],
  ...resto
}) {
  const fechaRef = fechaReferencia || fechaStrEnZona(new Date());
  const activas = (tarjetas || []).filter(
    (t) => t && t.estado === "Activa" && (t.tipoTarjeta || "Crédito") === "Crédito" && Number(t.fechaCorte) >= 1
  );

  const grupos = new Map();

  for (const t of activas) {
    const ciclo = calcularPeriodoPagoTarjeta(t, fechaRef, diasCobro);
    if (!ciclo?.periodoPago) continue;
    const pKey = `${ciclo.periodoPago.year}-${ciclo.periodoPago.month}-${ciclo.periodoPago.quincena}`;

    if (!grupos.has(pKey)) {
      const evaluacion = evaluarLiquidezTarjetaParaPeriodo({
        periodo: ciclo.periodoPago,
        fechaPagoStr: ciclo.fechaPagoStr,
        tarjeta: t,
        tarjetas,
        diasCobro,
        ...resto,
      });
      if (!evaluacion) continue;
      grupos.set(pKey, {
        ...evaluacion,
        tarjetas: [
          {
            id: t.id,
            nombre: t.alias || t.nombre,
            ultimos4: t.ultimos4 || "",
            fechaCierreStr: ciclo.fechaCierreStr,
            fechaPagoStr: ciclo.fechaPagoStr,
            fechaPagoCorta: formatearFechaCortaEs(ciclo.fechaPagoStr),
          },
        ],
      });
    } else {
      const g = grupos.get(pKey);
      g.tarjetas.push({
        id: t.id,
        nombre: t.alias || t.nombre,
        ultimos4: t.ultimos4 || "",
        fechaCierreStr: ciclo.fechaCierreStr,
        fechaPagoStr: ciclo.fechaPagoStr,
        fechaPagoCorta: formatearFechaCortaEs(ciclo.fechaPagoStr),
      });
      if (ciclo.fechaPagoStr && (!g.fechaPagoStr || ciclo.fechaPagoStr < g.fechaPagoStr)) {
        g.fechaPagoStr = ciclo.fechaPagoStr;
        g.fechaPagoCorta = formatearFechaCortaEs(ciclo.fechaPagoStr);
      }
    }
  }

  // Además, incluir cualquier quincena futura cercana con consumos pendientes de tarjeta
  // que caigan antes de los ciclos de hoy (por ejemplo, consumos del corte recién cerrado que vencen pronto).
  const hoyPeriodo = clasificarFecha(fechaRef, diasCobro);
  const rangoHoy = hoyPeriodo
    ? rangoFechasQuincenaConfigurado(hoyPeriodo.year, hoyPeriodo.month, hoyPeriodo.quincena, diasCobro)
    : null;
  const inicioVentana = rangoHoy?.fechaInicio || fechaRef;

  for (const m of resto.movimientos || []) {
    if (!esMovimientoConsumoTarjeta(m) || m.pagado === true) continue;
    const fp = fechaPagoEfectivaMovimientoTarjeta(m, tarjetas);
    if (!fp || fp < inicioVentana) continue;
    const pMov = clasificarFecha(fp, diasCobro);
    if (!pMov) continue;
    const pKey = `${pMov.year}-${pMov.month}-${pMov.quincena}`;
    if (grupos.has(pKey)) continue;

    const evaluacion = evaluarLiquidezTarjetaParaPeriodo({
      periodo: pMov,
      fechaPagoStr: fp,
      tarjetas,
      diasCobro,
      ...resto,
    });
    if (!evaluacion) continue;
    grupos.set(pKey, {
      ...evaluacion,
      esCicloCerradoPendiente: true,
      tarjetas: [],
    });
  }

  return Array.from(grupos.values()).sort((a, b) =>
    String(a.fechaPagoStr || "").localeCompare(String(b.fechaPagoStr || ""))
  );
}
