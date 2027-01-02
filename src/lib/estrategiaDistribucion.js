import { calcularResumenQuincena } from "./quincenaResumen";
import { periodoActualConfigurado } from "./quincenaConfig";
import { ingresoMensualNeto } from "./deduccionesLey";
import { calcularSaldoPendientePrestamo } from "./cuentasSaldo";
import { pagadoDePrestamo, tituloPrestamo, esMicrocreditoPrestamo } from "./endeudamiento";
import { esCuotaDivididaEnMes, estaPrestamoQuincenalActivoEnPeriodo } from "./prestamoDivision";
import {
  calcularPresupuestoIngresosAnual,
  construirEventosExtraordinariosAnual,
  construirEventoDeQuincena,
} from "./presupuestoIngreso";

const MESES_NOMBRE = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

export function indiceQuincena(year, month, quincena) {
  return (Number(year) || 0) * 24 + ((Number(month) || 1) - 1) * 2 + (quincena === "Q2" ? 1 : 0);
}

export function etiquetaQuincena(year, month, quincena) {
  const mIdx = Math.min(Math.max((Number(month) || 1) - 1, 0), 11);
  return `${quincena === "Q2" ? "2da" : "1ra"} quincena de ${MESES_NOMBRE[mIdx]} ${year}`;
}

export function ordenarDeudasPorMetodo({ prestamos = [], tarjetas = [], movimientos = [], tipoCambio = 0, metodo = "bola" }) {
  const pagadoPorPrestamo = {};
  for (const m of movimientos || []) {
    if (m.category !== "Pago de préstamo" || !m.prestamoId) continue;
    pagadoPorPrestamo[m.prestamoId] = (pagadoPorPrestamo[m.prestamoId] || 0) + (Number(m.amount) || 0);
  }

  const list = [];
  const factorCambio = Number(tipoCambio) > 0 ? Number(tipoCambio) : 60.3;

  for (const p of prestamos || []) {
    if (esMicrocreditoPrestamo(p)) continue;
    if (p.estado !== "Activo" && p.estado !== "En mora") continue;
    const pagado = pagadoPorPrestamo[p.id] || 0;
    const saldo = calcularSaldoPendientePrestamo(p, pagado);
    if (saldo <= 0) continue;
    const tasaNum = p.tasaInteres != null && Number.isFinite(Number(p.tasaInteres)) ? Number(p.tasaInteres) : null;
    const tasaPeriodo = p.tasaPeriodo === "mensual" || p.tasaPeriodo === "anual" ? p.tasaPeriodo : null;
    const tasaAnualEquivalente =
      tasaNum != null ? (tasaPeriodo === "mensual" ? Math.round(tasaNum * 12 * 10000) / 10000 : tasaNum) : null;
    const cuotaMensualEquiv =
      p.frecuenciaCuota === "Fecha límite"
        ? null
        : p.frecuenciaCuota === "Quincenal" && p.cuota != null && Number(p.cuota) > 0
          ? Math.round(Number(p.cuota) * 2 * 100) / 100
          : p.cuota ?? null;
    list.push({
      id: `p-${p.id}`,
      tipo: "prestamo",
      prestamoId: p.id,
      prestamoObj: p,
      nombre: tituloPrestamo(p),
      subtitulo: esMicrocreditoPrestamo(p)
        ? (p.acreedor || p.entidadName || "Pago único")
        : (p.entidadName || "Sin entidad"),
      saldo,
      tasaInteres: tasaNum,
      tasaPeriodo,
      tasaAnualEquivalente,
      faltaConfirmarPeriodoTasa: Boolean(tasaNum != null && !tasaPeriodo),
      cuotaMinima: cuotaMensualEquiv,
    });
  }

  for (const t of tarjetas || []) {
    if (t.estado !== "Activa" || (t.tipoTarjeta || "Crédito") !== "Crédito") continue;
    const tasaTarjeta = t.tasaInteres ?? t.tasaTAE ?? null;

    if (t.saldoActual != null && t.saldoActual > 0) {
      list.push({
        id: `t-${t.id}`,
        tipo: "tarjeta",
        tarjetaId: t.id,
        tarjetaObj: t,
        nombre: t.nombre,
        subtitulo: t.entidadName || "Sin entidad",
        saldo: t.saldoActual,
        tasaInteres: tasaTarjeta,
        tasaPeriodo: "anual",
        tasaAnualEquivalente: tasaTarjeta != null && Number.isFinite(Number(tasaTarjeta)) ? Number(tasaTarjeta) : null,
        faltaConfirmarPeriodoTasa: false,
        cuotaMinima: t.pagoMinimo ?? null,
        esUSD: false,
      });
    }

    if (t.saldoActualUSD != null && t.saldoActualUSD > 0) {
      const saldoEnRDS = t.saldoActualUSD * factorCambio;
      list.push({
        id: `t-${t.id}-usd`,
        tipo: "tarjeta",
        tarjetaId: t.id,
        tarjetaObj: t,
        nombre: `${t.nombre} (USD)`,
        subtitulo: t.entidadName || "Sin entidad",
        saldo: saldoEnRDS,
        saldoOriginalUSD: t.saldoActualUSD,
        tasaInteres: tasaTarjeta,
        tasaPeriodo: "anual",
        tasaAnualEquivalente: tasaTarjeta != null && Number.isFinite(Number(tasaTarjeta)) ? Number(tasaTarjeta) : null,
        faltaConfirmarPeriodoTasa: false,
        cuotaMinima: t.pagoMinimoUSD ?? null,
        esUSD: true,
      });
    }
  }

  if (metodo === "bola") {
    return [...list].sort((a, b) => a.saldo - b.saldo);
  }

  // En método Avalancha prioriza la mayor tasa de interés anual equivalente
  // (tasa mensual × 12; si falta período en un préstamo, conserva el valor numérico
  // actual sin adivinar y marca faltaConfirmarPeriodoTasa).
  const tasaParaOrden = (d) => {
    if (d.tasaAnualEquivalente != null && Number.isFinite(Number(d.tasaAnualEquivalente))) {
      return Number(d.tasaAnualEquivalente);
    }
    if (d.tasaInteres != null && Number.isFinite(Number(d.tasaInteres))) {
      return Number(d.tasaInteres);
    }
    return d.tipo === "tarjeta" ? 60 : -1;
  };

  return [...list].sort((a, b) => {
    const diffTasa = tasaParaOrden(b) - tasaParaOrden(a);
    if (Math.abs(diffTasa) > 0.001) return diffTasa;
    if (a.tipo !== b.tipo) return a.tipo === "tarjeta" ? -1 : 1;
    return b.saldo - a.saldo;
  });
}

function calcularCuotaAutomaticaPrestamo(prestamo, year, month, quincena, movimientos = []) {
  if (!prestamo || esMicrocreditoPrestamo(prestamo) || (prestamo.estado !== "Activo" && prestamo.estado !== "En mora")) return 0;

  if (prestamo.frecuenciaCuota === "Fecha límite") {
    if (prestamo.fechaLimite) {
      const [fy, fm, fd] = String(prestamo.fechaLimite).split("-").map(Number);
      if (fy === year && fm === month && (fd >= 15 ? "Q2" : "Q1") === quincena) {
        const pagado = pagadoDePrestamo(prestamo, movimientos);
        return calcularSaldoPendientePrestamo(prestamo, pagado);
      }
    }
    return 0;
  }

  if (prestamo.frecuenciaCuota === "Personalizado") {
    const pagado = pagadoDePrestamo(prestamo, movimientos);
    const pend = calcularSaldoPendientePrestamo(prestamo, pagado);
    const rows = (prestamo.cuotasPersonalizadas || []).filter((c) => c && c.fecha);
    const sinMonto = rows.filter((c) => !(Number(c.monto) > 0)).length;
    const sumExp = rows.reduce((s, c) => s + (Number(c.monto) > 0 ? Number(c.monto) : 0), 0);
    const fallback = sinMonto > 0 ? Math.max(pend - Math.max(sumExp - pagado, 0), 0) / sinMonto : 0;
    let sum = 0;
    for (const c of rows) {
      const [cy, cm, cd] = String(c.fecha).split("-").map(Number);
      if (cy === year && cm === month && (cd >= 15 ? "Q2" : "Q1") === quincena) {
        sum += Number(c.monto) > 0 ? Number(c.monto) : Math.round(fallback * 100) / 100;
      }
    }
    return sum;
  }

  if (prestamo.frecuenciaCuota === "Quincenal") {
    return estaPrestamoQuincenalActivoEnPeriodo(prestamo, year, month, quincena)
      ? Number(prestamo.cuota) || 0
      : 0;
  }

  if (!prestamo.fechaInicio || !prestamo.cuota) return 0;
  const [sy, sm, sd] = String(prestamo.fechaInicio).split("-").map(Number);
  if (!sy || !sm) return 0;
  const mesesTotales = prestamo.plazoUnidad === "años" ? (prestamo.plazo || 0) * 12 : prestamo.plazo || 0;
  const offset = (year - sy) * 12 + (month - sm);
  const activo = offset >= 0 && offset < mesesTotales;
  const quincenaCuota = sd && sd >= 15 ? "Q2" : "Q1";

  const overrides = prestamo.quincenaOverrides || {};
  const overrideEsteMesRaw = overrides[`${month}-${year}`];
  const overrideEsteMes = overrideEsteMesRaw && typeof overrideEsteMesRaw === "object" ? overrideEsteMesRaw : null;

  let total = 0;
  if (esCuotaDivididaEnMes(prestamo, month, year)) {
    const q1 = prestamo.cuotaQ1 != null ? Number(prestamo.cuotaQ1) : Math.round((Number(prestamo.cuota) || 0) / 2);
    const q2 = prestamo.cuotaQ2 != null ? Number(prestamo.cuotaQ2) : (Number(prestamo.cuota) || 0) - q1;
    const montoQ = quincena === "Q1" ? q1 : q2;
    if (activo && !overrideEsteMes) total += montoQ;
    for (const destino of Object.values(overrides)) {
      if (destino && typeof destino === "object" && destino.year === year && destino.month === month && destino.quincena === quincena) {
        total += montoQ;
      }
    }
    return total;
  }

  if (activo && !overrideEsteMes && quincenaCuota === quincena) total += Number(prestamo.cuota) || 0;
  for (const destino of Object.values(overrides)) {
    if (destino && typeof destino === "object" && destino.year === year && destino.month === month && destino.quincena === quincena) {
      total += Number(prestamo.cuota) || 0;
    }
  }
  return total;
}

function calcularMinimoAutomaticoTarjeta(tarjeta, year, month, quincena, moneda, factorCambio) {
  if (!tarjeta || tarjeta.estado !== "Activa") return 0;
  const diaPago = Number(tarjeta.fechaPago) || 20;
  const quincenaEfectiva = diaPago >= 15 ? "Q2" : "Q1";
  if (quincena !== quincenaEfectiva) return 0;
  if (year < 2026 || (year === 2026 && month < 11)) return 0;

  if (moneda === "USD") {
    if (!tarjeta.tieneMonedaSecundaria) return 0;
    const minUSD = Number(tarjeta.pagoMinimoUSD) || 0;
    return minUSD > 0 && Number(tarjeta.saldoActualUSD) > 0 ? minUSD * factorCambio : 0;
  }

  const minRD = Number(tarjeta.pagoMinimo) || 0;
  return minRD > 0 && Number(tarjeta.saldoActual) > 0 ? minRD : 0;
}

export function obtenerValorBaseDeudaEnQuincena({
  deuda,
  year,
  month,
  quincena,
  movimientos = [],
  tipoCambio = 0,
  distribucionPrevia = null,
  ignorarOverridesLiquidacion = false,
}) {
  const factorCambio = Number(tipoCambio) > 0 ? Number(tipoCambio) : 60.3;
  const moneda = deuda.tipo === "tarjeta" ? (deuda.esUSD ? "USD" : "RD") : null;
  const targetId = deuda.tipo === "tarjeta" ? deuda.tarjetaId : deuda.prestamoId;

  if (
    distribucionPrevia &&
    Number(distribucionPrevia.year) === Number(year) &&
    Number(distribucionPrevia.month) === Number(month) &&
    distribucionPrevia.quincena === quincena &&
    Array.isArray(distribucionPrevia.celdas)
  ) {
    const snap = distribucionPrevia.celdas.find(
      (c) => c.tipo === deuda.tipo && c.id === targetId && (c.moneda || null) === moneda
    );
    if (snap) {
      if (snap.teniaOverridePrevio) {
        const ovSnap = Math.max(Number(snap.valorOverridePrevio) || 0, 0);
        const autoSnap =
          deuda.tipo === "tarjeta"
            ? calcularMinimoAutomaticoTarjeta(deuda.tarjetaObj, year, month, quincena, moneda, factorCambio)
            : calcularCuotaAutomaticaPrestamo(deuda.prestamoObj, year, month, quincena, movimientos);
        const saldoSnap = Math.round((Number(deuda.saldo) || 0) * 100) / 100;
        if (ignorarOverridesLiquidacion && saldoSnap > 1 && ovSnap >= saldoSnap - 1 && autoSnap < saldoSnap - 1) {
          return {
            montoBase: Math.round(autoSnap * 100) / 100,
            teniaOverridePrevio: true,
            valorOverridePrevio: ovSnap,
          };
        }
        return {
          montoBase: ovSnap,
          teniaOverridePrevio: true,
          valorOverridePrevio: ovSnap,
        };
      }
      const autoVal =
        deuda.tipo === "tarjeta"
          ? calcularMinimoAutomaticoTarjeta(deuda.tarjetaObj, year, month, quincena, moneda, factorCambio)
          : calcularCuotaAutomaticaPrestamo(deuda.prestamoObj, year, month, quincena, movimientos);
      return {
        montoBase: Math.round(autoVal * 100) / 100,
        teniaOverridePrevio: false,
        valorOverridePrevio: null,
      };
    }
  }

  if (deuda.tipo === "tarjeta") {
    const t = deuda.tarjetaObj;
    const keyMoneda = `${year}-${month}-${quincena}-${moneda}`;
    const autoVal = calcularMinimoAutomaticoTarjeta(t, year, month, quincena, moneda, factorCambio);
    const saldoCard =
      moneda === "USD"
        ? (Number(t?.saldoActualUSD) || 0) * factorCambio
        : Number(t?.saldoActual) || 0;
    if (t?.presupuestoOverrides && Object.prototype.hasOwnProperty.call(t.presupuestoOverrides, keyMoneda)) {
      const ovVal = Math.max(Number(t.presupuestoOverrides[keyMoneda]) || 0, 0);
      if (ignorarOverridesLiquidacion && saldoCard > 1 && ovVal >= saldoCard - 1 && autoVal < saldoCard - 1) {
        return { montoBase: Math.round(autoVal * 100) / 100, teniaOverridePrevio: true, valorOverridePrevio: ovVal };
      }
      return { montoBase: ovVal, teniaOverridePrevio: true, valorOverridePrevio: ovVal };
    }
    if (moneda === "RD") {
      const keyLegacy = `${year}-${month}-${quincena}`;
      if (t?.presupuestoOverrides && Object.prototype.hasOwnProperty.call(t.presupuestoOverrides, keyLegacy)) {
        const ovVal = Math.max(Number(t.presupuestoOverrides[keyLegacy]) || 0, 0);
        if (ignorarOverridesLiquidacion && saldoCard > 1 && ovVal >= saldoCard - 1 && autoVal < saldoCard - 1) {
          return { montoBase: Math.round(autoVal * 100) / 100, teniaOverridePrevio: true, valorOverridePrevio: ovVal };
        }
        return { montoBase: ovVal, teniaOverridePrevio: true, valorOverridePrevio: ovVal };
      }
    }
    return {
      montoBase: Math.round(autoVal * 100) / 100,
      teniaOverridePrevio: false,
      valorOverridePrevio: null,
    };
  }

  const p = deuda.prestamoObj;
  const ovKey = `${year}-${month}-${quincena}`;
  const autoVal = calcularCuotaAutomaticaPrestamo(p, year, month, quincena, movimientos);
  const saldoPres = calcularSaldoPendientePrestamo(p, pagadoDePrestamo(p, movimientos));
  if (p?.presupuestoOverrides && Object.prototype.hasOwnProperty.call(p.presupuestoOverrides, ovKey)) {
    const ovVal = Math.max(Number(p.presupuestoOverrides[ovKey]) || 0, 0);
    if (ignorarOverridesLiquidacion && saldoPres > 1 && ovVal >= saldoPres - 1 && autoVal < saldoPres - 1) {
      return { montoBase: Math.round(autoVal * 100) / 100, teniaOverridePrevio: true, valorOverridePrevio: ovVal };
    }
    return { montoBase: ovVal, teniaOverridePrevio: true, valorOverridePrevio: ovVal };
  }
  return {
    montoBase: Math.round(autoVal * 100) / 100,
    teniaOverridePrevio: false,
    valorOverridePrevio: null,
  };
}

export function seleccionarQuincenaPorDefecto({
  fuentesIngreso = [],
  ingresosPuntuales = [],
  vacaciones = [],
  diasCobro = [15, 30],
  estrategiaDeudas = null,
  hoy = new Date(),
}) {
  const distActiva = estrategiaDeudas?.activo ? estrategiaDeudas?.distribucionAplicada : null;
  if (distActiva && distActiva.year && distActiva.month && distActiva.quincena) {
    return {
      year: Number(distActiva.year),
      month: Number(distActiva.month),
      quincena: distActiva.quincena,
    };
  }

  const periodoHoy = periodoActualConfigurado(diasCobro, hoy);
  const idxHoy = indiceQuincena(periodoHoy.year, periodoHoy.month, periodoHoy.quincena);

  const { eventos } = construirEventosExtraordinariosAnual({
    fuentesIngreso,
    ingresosPuntuales,
    vacaciones,
    year: periodoHoy.year,
    diasCobro,
  });

  const parseEventoPeriodo = (ev) => {
    const [mStr, qStr] = String(ev?.quincena || "").split("-");
    const month = Number(mStr);
    const quincena = qStr === "Q2" ? "Q2" : "Q1";
    const year = Number(ev?.year) || periodoHoy.year;
    if (!month) return null;
    return { year, month, quincena };
  };

  const dobleSueldo = eventos.find((ev) => {
    if (ev.tipo !== "Doble Sueldo") return false;
    const p = parseEventoPeriodo(ev);
    return p && indiceQuincena(p.year, p.month, p.quincena) >= idxHoy;
  });
  if (dobleSueldo) return parseEventoPeriodo(dobleSueldo);

  const proximoExtra = eventos.find((ev) => {
    const p = parseEventoPeriodo(ev);
    return p && indiceQuincena(p.year, p.month, p.quincena) >= idxHoy;
  });
  if (proximoExtra) return parseEventoPeriodo(proximoExtra);

  return periodoHoy;
}

export function calcularDistribucionEstrategia({
  metodo = "avalancha",
  year,
  month,
  quincena,
  prestamos = [],
  tarjetas = [],
  movimientos = [],
  tipoCambio = 0,
  fuentesIngreso = [],
  ingresosPuntuales = [],
  vacaciones = [],
  categoriasGasto = [],
  presupuesto = {},
  contratos = [],
  eventos = [],
  diasCobro = [15, 30],
  asignacionesExtraordinarias = [],
  estrategiaDeudas = null,
  gastosNoDeudaOverride = null,
  deudasPagadasEnPeriodoIds = null,
  montoDeudasPagadasEnPeriodo = 0,
  deudasDeshabilitadasIds = null,
  ignorarOverridesLiquidacion = true,
}) {
  const targetYear = Number(year) || new Date().getFullYear();
  const targetMonth = Math.min(Math.max(Number(month) || 1, 1), 12);
  const targetQuincena = quincena === "Q2" ? "Q2" : "Q1";
  const qKey = `${targetMonth}-${targetQuincena}`;
  const factorCambio = Number(tipoCambio) > 0 ? Number(tipoCambio) : 60.3;

  const deudasOrdenadas = ordenarDeudasPorMetodo({
    prestamos,
    tarjetas,
    movimientos,
    tipoCambio: factorCambio,
    metodo,
  });

  const presupuestoIngresosAnual = calcularPresupuestoIngresosAnual({
    fuentesIngreso,
    ingresosPuntuales,
    vacaciones,
    year: targetYear,
    diasCobro,
  });

  const infoQ = presupuestoIngresosAnual?.ingresosPorQuincena?.[qKey] || null;
  const ingresoEsperado =
    infoQ && Number.isFinite(Number(infoQ.total)) && Number(infoQ.total) > 0
      ? Number(infoQ.total)
      : ingresoMensualNeto(fuentesIngreso || []) / 2;

  let gastosNoDeuda = 0;
  if (gastosNoDeudaOverride != null && Number.isFinite(Number(gastosNoDeudaOverride))) {
    gastosNoDeuda = Math.max(Number(gastosNoDeudaOverride), 0);
  } else {
    const resumenNoDeuda = calcularResumenQuincena({
      year: targetYear,
      month: targetMonth,
      quincena: targetQuincena,
      presupuesto,
      categoriasGasto,
      prestamos: [],
      contratos,
      eventos,
      movimientos,
      diasCobro,
      tarjetas: [],
      tipoCambio: factorCambio,
    });
    gastosNoDeuda = Number(resumenNoDeuda?.presupuestado) || 0;
  }

  const distribucionPrevia = estrategiaDeudas?.activo ? estrategiaDeudas.distribucionAplicada : null;

  const basesPorDeuda = {};
  const saldosPorDeuda = {};
  let sumaBasesDeudas = 0;
  for (const d of deudasOrdenadas) {
    const yaPagada = Boolean(deudasPagadasEnPeriodoIds && deudasPagadasEnPeriodoIds.has(d.id));
    const deshabilitada = !yaPagada && Boolean(deudasDeshabilitadasIds && deudasDeshabilitadasIds.has(d.id));
    const saldoRD =
      d.esUSD && d.saldoOriginalUSD != null
        ? Math.round(Number(d.saldoOriginalUSD) * factorCambio * 100) / 100
        : Math.round((Number(d.saldo) || 0) * 100) / 100;
    saldosPorDeuda[d.id] = saldoRD;

    if (yaPagada || deshabilitada) {
      basesPorDeuda[d.id] = {
        montoBase: 0,
        teniaOverridePrevio: false,
        valorOverridePrevio: null,
        yaPagada,
        deshabilitada,
      };
      continue;
    }

    const infoBase = obtenerValorBaseDeudaEnQuincena({
      deuda: d,
      year: targetYear,
      month: targetMonth,
      quincena: targetQuincena,
      movimientos,
      tipoCambio: factorCambio,
      distribucionPrevia,
      ignorarOverridesLiquidacion,
    });
    const baseAcotada = Math.min(Math.max(Number(infoBase.montoBase) || 0, 0), saldoRD);
    basesPorDeuda[d.id] = {
      ...infoBase,
      montoBase: Math.round(baseAcotada * 100) / 100,
      yaPagada: false,
      deshabilitada: false,
    };
    sumaBasesDeudas += basesPorDeuda[d.id].montoBase;
  }
  sumaBasesDeudas = Math.round(sumaBasesDeudas * 100) / 100;

  // Asignaciones extraordinarias manuales (no creadas por estrategia) en esta quincena
  let totalManualNoAplicadas = 0;
  const manualNoAplicadoPorDeuda = {};
  for (const a of asignacionesExtraordinarias || []) {
    if (!a || a.ejecutada || a.origenEstrategia) continue;
    if (Number(a.year) !== targetYear || a.quincena !== qKey) continue;
    if (a.aplicadoAPresupuesto) continue;
    const montoDOP = Number(a.montoDOP ?? a.montoOriginal) || 0;
    if (montoDOP <= 0) continue;
    totalManualNoAplicadas += montoDOP;
    if (a.destinoTipo === "prestamo" && a.destinoId) {
      const k = `p-${a.destinoId}`;
      manualNoAplicadoPorDeuda[k] = (manualNoAplicadoPorDeuda[k] || 0) + montoDOP;
    } else if (a.destinoTipo === "tarjeta" && a.destinoId) {
      const k = a.moneda === "USD" ? `t-${a.destinoId}-usd` : `t-${a.destinoId}`;
      manualNoAplicadoPorDeuda[k] = (manualNoAplicadoPorDeuda[k] || 0) + montoDOP;
    }
  }

  const yaPagadoDeudasNum = Math.max(Number(montoDeudasPagadasEnPeriodo) || 0, 0);
  const disponibleParaDeudas = Math.max(
    Math.round((ingresoEsperado - gastosNoDeuda - totalManualNoAplicadas - yaPagadoDeudasNum) * 100) / 100,
    0
  );
  const excedenteDisponible = Math.max(
    Math.round((disponibleParaDeudas - sumaBasesDeudas) * 100) / 100,
    0
  );
  const deficitMinimos = Math.max(
    Math.round((sumaBasesDeudas - disponibleParaDeudas) * 100) / 100,
    0
  );

  let restante = excedenteDisponible;
  let recursosParaMinimos = Math.min(disponibleParaDeudas, sumaBasesDeudas);
  let totalExtraAsignado = 0;
  let totalAsignadoDeudas = 0;
  const items = [];

  for (const d of deudasOrdenadas) {
    const infoBase = basesPorDeuda[d.id];
    const saldoRD = saldosPorDeuda[d.id] || 0;
    if (infoBase.yaPagada || infoBase.deshabilitada) {
      items.push({
        deuda: d,
        tipo: d.tipo,
        targetId: d.tipo === "tarjeta" ? d.tarjetaId : d.prestamoId,
        monedaCelda: d.tipo === "tarjeta" ? (d.esUSD ? "USD" : "RD") : null,
        base: 0,
        extra: 0,
        montoFinalCelda: 0,
        montoCubierto: 0,
        deficitRecursos: 0,
        estadoCobertura: infoBase.yaPagada ? "pagada" : "deshabilitada",
        saldoRD,
        quedaSaldada: false,
        porcentajeSaldo: 0,
        seModifica: false,
        yaPagadaEnPeriodo: Boolean(infoBase.yaPagada),
        deshabilitadaEnPeriodo: Boolean(infoBase.deshabilitada),
        teniaOverridePrevio: false,
        valorOverridePrevio: null,
      });
      continue;
    }

    const { montoBase, teniaOverridePrevio, valorOverridePrevio } = infoBase;
    const manualNoAplicado = manualNoAplicadoPorDeuda[d.id] || 0;
    const faltaPorCubrir = Math.max(Math.round((saldoRD - montoBase - manualNoAplicado) * 100) / 100, 0);
    const extra = Math.round(Math.min(restante, faltaPorCubrir) * 100) / 100;
    const montoFinalCelda = Math.round((montoBase + extra) * 100) / 100;

    restante = Math.max(Math.round((restante - extra) * 100) / 100, 0);
    totalExtraAsignado = Math.round((totalExtraAsignado + extra) * 100) / 100;
    totalAsignadoDeudas = Math.round((totalAsignadoDeudas + montoFinalCelda) * 100) / 100;

    const cubiertoBase = Math.round(Math.min(recursosParaMinimos, montoBase) * 100) / 100;
    recursosParaMinimos = Math.max(Math.round((recursosParaMinimos - cubiertoBase) * 100) / 100, 0);
    const montoCubierto = Math.round((cubiertoBase + extra) * 100) / 100;
    const deficitRecursos = Math.max(Math.round((montoFinalCelda - montoCubierto) * 100) / 100, 0);
    const estadoCobertura =
      montoFinalCelda <= 0.01
        ? "sin_cuota"
        : deficitRecursos <= 0.01
        ? "cubierto"
        : montoCubierto > 0.01
        ? "parcial"
        : "agotado";

    const quedaSaldada =
      estadoCobertura === "cubierto" &&
      saldoRD > 0 &&
      montoFinalCelda + manualNoAplicado >= saldoRD - 0.5;
    const porcentajeSaldo = saldoRD > 0 ? Math.min(Math.round(((montoFinalCelda + manualNoAplicado) / saldoRD) * 100), 100) : 0;

    items.push({
      deuda: d,
      tipo: d.tipo,
      targetId: d.tipo === "tarjeta" ? d.tarjetaId : d.prestamoId,
      monedaCelda: d.tipo === "tarjeta" ? (d.esUSD ? "USD" : "RD") : null,
      base: montoBase,
      extra,
      montoFinalCelda,
      montoCubierto,
      deficitRecursos,
      estadoCobertura,
      saldoRD,
      quedaSaldada,
      porcentajeSaldo,
      seModifica: extra > 0.009,
      yaPagadaEnPeriodo: false,
      deshabilitadaEnPeriodo: false,
      teniaOverridePrevio,
      valorOverridePrevio,
    });
  }

  const { eventos: eventosExtra } = construirEventosExtraordinariosAnual({
    fuentesIngreso,
    ingresosPuntuales,
    vacaciones,
    year: targetYear,
    diasCobro,
  });

  const eventoQuincena = construirEventoDeQuincena({
    presupuestoIngresosAnual,
    eventosExtraordinarios: eventosExtra,
    year: targetYear,
    mes: targetMonth,
    quincena: targetQuincena,
  });

  return {
    metodo,
    year: targetYear,
    month: targetMonth,
    quincena: targetQuincena,
    qKey,
    quincenaLabel: etiquetaQuincena(targetYear, targetMonth, targetQuincena),
    infoQ,
    eventoQuincena,
    factorCambio,
    ingresoEsperado,
    gastosNoDeuda,
    sumaBasesDeudas,
    totalManualNoAplicadas,
    montoDeudasPagadasEnPeriodo: yaPagadoDeudasNum,
    disponibleParaDeudas,
    totalAsignadoDeudas,
    deficitMinimos,
    excedenteDisponible,
    totalExtraAsignado,
    excedenteRestante: restante,
    items,
    modificaciones: items.filter((x) => x.seModifica),
  };
}
