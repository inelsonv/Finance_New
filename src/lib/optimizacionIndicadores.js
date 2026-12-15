import { ingresoMensualNeto } from "./deduccionesLey";
import {
  evaluarCompromisoMensualPrestamo,
  pagadoDePrestamo,
  esMicrocreditoPrestamo,
  tituloPrestamo,
} from "./endeudamiento";
import { calcularDesgloseCuenta } from "./cuentasSaldo";

function toNum(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function esGastoReal(m) {
  if (!m || !m.date) return false;
  if (m.type === "Gasto") return true;
  const cat = String(m.category || "").toLowerCase();
  if (cat.includes("pago de tarjeta")) return true;
  if (m.type === "Transferencia" && (m.tarjetaId || m.prestamoId)) return true;
  return false;
}

/**
 * Construye el diagnóstico matemático completo y simulaciones de ruta óptima
 * para los indicadores clave (nivel de endeudamiento, capacidad de ahorro y
 * fondo de emergencia) a partir de los datos reales del usuario.
 */
export function construirContextoOptimizacion({
  indicador = "endeudamiento",
  metaObjetivo,
  prestamos = [],
  tarjetas = [],
  fuentesIngreso = [],
  movimientos = [],
  cuentas = [],
  presupuesto = null,
  tipoCambio = null,
} = {}) {
  const tasaUSD = toNum(tipoCambio) > 0 ? toNum(tipoCambio) : 60;
  const ingresoMensual = ingresoMensualNeto(fuentesIngreso);

  // 1. Deudas formales (préstamos incluidos en endeudamiento, excluyendo microcréditos)
  const prestamosFormales = [];
  const microcreditos = [];

  for (const p of prestamos || []) {
    const pagado = pagadoDePrestamo(p, movimientos);
    if (esMicrocreditoPrestamo(p)) {
      const total = toNum(p.montoAprobado) || toNum(p.saldoActual);
      const pend = Math.max(total - pagado, 0);
      if (pend > 0 && p.estado !== "Saldado") {
        microcreditos.push({
          id: p.id,
          nombre: tituloPrestamo(p),
          saldoPendiente: pend,
        });
      }
      continue;
    }

    const comp = evaluarCompromisoMensualPrestamo(p, pagado);
    if (!comp.incluido || comp.montoMensual <= 0 || comp.pendiente <= 0) continue;

    const saldoPendiente = toNum(comp.pendiente);
    const cuotaMensual = toNum(comp.montoMensual);
    const tasaInteres = toNum(p.tasaInteres);
    const eficienciaDTI = saldoPendiente > 0 ? (cuotaMensual / saldoPendiente) * 100 : 0;

    prestamosFormales.push({
      id: `prestamo:${p.id}`,
      rawId: p.id,
      origenTipo: "prestamo",
      codigo: p.numero || p.codigo || "Préstamo",
      nombre: tituloPrestamo(p),
      entidad: p.entidadName || p.entidad || "Entidad",
      cuotaMensual,
      saldoPendiente,
      tasaInteres,
      etiqueta: comp.etiqueta || "Cuota mensual",
      enSobregiro: false,
      eficienciaDTI, // % de cuota mensual liberada por cada RD$100 pagados
    });
  }

  // 2. Tarjetas activas de crédito
  const tarjetasFormales = [];
  for (const t of tarjetas || []) {
    if (t.estado !== "Activa") continue;
    const tipo = t.tipoTarjeta || "Crédito";
    if (tipo !== "Crédito") continue;

    const saldoRD = toNum(t.saldoActual);
    const limiteRD = toNum(t.limiteCredito ?? t.limite);
    const saldoUSD = t.tieneMonedaSecundaria ? toNum(t.saldoActualUSD) : 0;
    const pagoMinRD =
      toNum(t.pagoMinimo) +
      (t.tieneMonedaSecundaria && toNum(t.pagoMinimoUSD) > 0 ? toNum(t.pagoMinimoUSD) * tasaUSD : 0);
    const saldoTotalRD = saldoRD + (saldoUSD > 0 ? saldoUSD * tasaUSD : 0);
    const tasaInteres = toNum(t.tasaInteres) || 60;
    const enSobregiro = limiteRD > 0 && saldoRD > limiteRD;
    const sobregiroRD = enSobregiro ? saldoRD - limiteRD : 0;

    if (pagoMinRD <= 0 && saldoTotalRD <= 0) continue;

    const eficienciaDTI = saldoTotalRD > 0 ? (pagoMinRD / saldoTotalRD) * 100 : 0;

    tarjetasFormales.push({
      id: `tarjeta:${t.id}`,
      rawId: t.id,
      origenTipo: "tarjeta",
      codigo: t.ultimos4 ? `••••${t.ultimos4}` : "Tarjeta",
      nombre: t.nombre || t.banco || "Tarjeta de crédito",
      entidad: t.banco || t.nombre || "Banco",
      cuotaMensual: pagoMinRD,
      saldoPendiente: saldoTotalRD,
      saldoRD,
      limiteRD,
      saldoUSD,
      cuotasVencidasUSD: toNum(t.cuotasVencidasUSD),
      enSobregiro,
      sobregiroRD,
      tasaInteres,
      etiqueta: enSobregiro ? "Sobregiro activo" : "Pago mínimo mensual",
      eficienciaDTI,
    });
  }

  const deudasFormales = [...prestamosFormales, ...tarjetasFormales];

  // Ordenar por eficiencia para bajar el nivel de endeudamiento (mayor cuota liberada por peso pagado)
  const deudasPorEficiencia = [...deudasFormales].sort((a, b) => {
    if (a.enSobregiro !== b.enSobregiro) return a.enSobregiro ? -1 : 1;
    if (Math.abs(b.eficienciaDTI - a.eficienciaDTI) > 0.01) return b.eficienciaDTI - a.eficienciaDTI;
    return a.saldoPendiente - b.saldoPendiente;
  });

  // Ordenar por Avalancha (mayor tasa de interés primero)
  const deudasPorAvalancha = [...deudasFormales].sort((a, b) => {
    if (a.enSobregiro !== b.enSobregiro) return a.enSobregiro ? -1 : 1;
    return b.tasaInteres - a.tasaInteres;
  });

  const cuotaPrestamos = prestamosFormales.reduce((s, d) => s + d.cuotaMensual, 0);
  const pagoTarjetas = tarjetasFormales.reduce((s, d) => s + d.cuotaMensual, 0);
  const compromisoMensual = cuotaPrestamos + pagoTarjetas;
  const deudaTotalFormal = deudasFormales.reduce((s, d) => s + d.saldoPendiente, 0);
  const pctEndeudamiento = ingresoMensual > 0 ? (compromisoMensual / ingresoMensual) * 100 : 0;

  // 3. Gastos reales y variables del año / mes actual
  const now = new Date();
  const yAct = now.getFullYear();
  const mAct = now.getMonth() + 1;

  let gastoAnio = 0;
  let gastoMesActual = 0;
  let gastoVariableMes = 0;
  const mapaVariablesMes = new Map();

  for (const m of movimientos || []) {
    if (!esGastoReal(m)) continue;
    const [y, mo] = String(m.date).slice(0, 10).split("-").map(Number);
    const monto = toNum(m.amount);
    if (y === yAct) gastoAnio += monto;
    if (y === yAct && mo === mAct) {
      gastoMesActual += monto;
      const esFijo =
        m.clasificacion === "Fijo" ||
        String(m.category || "").toLowerCase().includes("préstamo") ||
        String(m.category || "").toLowerCase().includes("prestamo") ||
        String(m.category || "").toLowerCase().includes("tarjeta");
      if (!esFijo) {
        gastoVariableMes += monto;
        const cat = m.category || "Otros";
        mapaVariablesMes.set(cat, (mapaVariablesMes.get(cat) || 0) + monto);
      }
    }
  }

  const gastoMensualPromedio = gastoAnio / Math.max(mAct, 1);

  // Presupuesto mes actual como referencia si aún no hay gastos en el mes
  let gastoPresupuestadoMes = 0;
  if (presupuesto && typeof presupuesto === "object") {
    const keyMes = String(mAct);
    for (const catData of Object.values(presupuesto)) {
      if (!catData || typeof catData !== "object") continue;
      const mData = catData[keyMes];
      if (mData) gastoPresupuestadoMes += toNum(mData.Q1) + toNum(mData.Q2);
    }
  }

  const topCategoriasVariables = [...mapaVariablesMes.entries()]
    .map(([categoria, monto]) => ({ categoria, monto }))
    .sort((a, b) => b.monto - a.monto)
    .slice(0, 6);

  // 4. Ahorro total & Fondo de emergencia
  const ahorroTotal = (cuentas || [])
    .filter((c) => c.tipo === "Ahorro")
    .reduce((sum, c) => sum + calcularDesgloseCuenta(c, movimientos, prestamos).saldoDisponible, 0);

  const mesesCobertura = gastoMensualPromedio > 0 ? ahorroTotal / gastoMensualPromedio : 0;

  // 5. Capacidad de ahorro
  const gastoReferencia = gastoMensualPromedio > 0 ? gastoMensualPromedio : gastoPresupuestadoMes;
  const ahorroPotencialMensual = ingresoMensual > 0 ? ingresoMensual - gastoReferencia : 0;
  const pctCapacidadAhorro = ingresoMensual > 0 ? (ahorroPotencialMensual / ingresoMensual) * 100 : 0;

  // 6. Cálculos específicos según meta objetivo
  const metaNum = toNum(metaObjetivo) > 0
    ? toNum(metaObjetivo)
    : indicador === "ahorro"
    ? 20
    : indicador === "fondo"
    ? 3
    : 30;

  // Ruta para llevar Nivel de endeudamiento a metaNum% (default 30%)
  const compromisoObjetivo = ingresoMensual > 0 ? ingresoMensual * (metaNum / 100) : 0;
  const excesoMensual = Math.max(compromisoMensual - compromisoObjetivo, 0);
  const ingresoNecesarioSoloIngresos =
    metaNum > 0 && compromisoMensual > 0 ? Math.max((compromisoMensual / (metaNum / 100)) - ingresoMensual, 0) : 0;

  // Simular cuántas deudas hay que saldar (en orden de eficiencia DTI) para llegar <= metaNum%
  const rutaOptimaDeudas = [];
  let compromisoAcumulado = compromisoMensual;
  let capitalRequeridoMeta = 0;
  for (const d of deudasPorEficiencia) {
    if (ingresoMensual > 0 && (compromisoAcumulado / ingresoMensual) * 100 <= metaNum) {
      break;
    }
    compromisoAcumulado = Math.max(compromisoAcumulado - d.cuotaMensual, 0);
    capitalRequeridoMeta += d.saldoPendiente;
    const pctDespues = ingresoMensual > 0 ? (compromisoAcumulado / ingresoMensual) * 100 : 0;
    rutaOptimaDeudas.push({
      ...d,
      pctResultante: pctDespues,
      compromisoResultante: compromisoAcumulado,
      capitalAcumulado: capitalRequeridoMeta,
    });
  }

  // Simular tiempo estimado según excedente disponible + posible recorte del 20% o 30% en gastos variables
  const flujoLibreBase = Math.max(ahorroPotencialMensual, 0);
  const recorte20 = Math.round(gastoVariableMes * 0.2);
  const recorte30 = Math.round(gastoVariableMes * 0.3);
  const capacidadAcelerada30 = flujoLibreBase + recorte30;

  const mesesConFlujoActual =
    capitalRequeridoMeta > 0 && flujoLibreBase > 0 ? Math.ceil(capitalRequeridoMeta / flujoLibreBase) : null;
  const mesesConRecorte30 =
    capitalRequeridoMeta > 0 && capacidadAcelerada30 > 0 ? Math.ceil(capitalRequeridoMeta / capacidadAcelerada30) : null;

  // Ruta para Capacidad de ahorro -> metaNum%
  const ahorroObjetivoMensual = ingresoMensual * (metaNum / 100);
  const brechaAhorroMensual = Math.max(ahorroObjetivoMensual - ahorroPotencialMensual, 0);

  // Ruta para Fondo de emergencia -> metaNum meses
  const fondoObjetivoMonto = gastoReferencia * metaNum;
  const brechaFondoMonto = Math.max(fondoObjetivoMonto - ahorroTotal, 0);

  return {
    indicador,
    metaObjetivo: metaNum,
    tasaUSD,
    ingresoMensual,
    cuotaPrestamos,
    pagoTarjetas,
    compromisoMensual,
    compromisoObjetivo,
    excesoMensual,
    pctEndeudamiento,
    deudaTotalFormal,
    ingresoNecesarioSoloIngresos,
    capitalRequeridoMeta,
    rutaOptimaDeudas,
    deudasFormales: deudasPorEficiencia,
    deudasAvalancha: deudasPorAvalancha,
    microcreditos,
    gastoMensualPromedio,
    gastoMesActual,
    gastoVariableMes,
    gastoReferencia,
    topCategoriasVariables,
    ahorroTotal,
    mesesCobertura,
    fondoObjetivoMonto,
    brechaFondoMonto,
    ahorroPotencialMensual,
    pctCapacidadAhorro,
    ahorroObjetivoMensual,
    brechaAhorroMensual,
    recorte20,
    recorte30,
    mesesConFlujoActual,
    mesesConRecorte30,
  };
}

/**
 * Simula el impacto inmediato de liquidar un subconjunto de deudas y aplicar un recorte
 * de gastos variables sobre el nivel de endeudamiento proyectado.
 */
export function simularEscenarioEndeudamiento(contexto, selectedDebtIds = [], recorteVariablePct = 0, abonoExtraMensual = 0) {
  if (!contexto) return null;
  const seleccionadas = new Set(selectedDebtIds || []);
  let cuotaLiberada = 0;
  let capitalParaLiquidar = 0;

  for (const d of contexto.deudasFormales || []) {
    if (seleccionadas.has(d.id)) {
      cuotaLiberada += d.cuotaMensual;
      capitalParaLiquidar += d.saldoPendiente;
    }
  }

  const nuevoCompromiso = Math.max(contexto.compromisoMensual - cuotaLiberada, 0);
  const pctProyectado = contexto.ingresoMensual > 0 ? (nuevoCompromiso / contexto.ingresoMensual) * 100 : 0;
  const faltaParaMetaMensual = Math.max(nuevoCompromiso - contexto.compromisoObjetivo, 0);
  const ahorroPorRecorte = Math.round((contexto.gastoVariableMes || 0) * (toNum(recorteVariablePct) / 100));
  const aporteMensualTotal = Math.max(contexto.ahorroPotencialMensual, 0) + ahorroPorRecorte + toNum(abonoExtraMensual);
  const mesesParaMeta =
    capitalParaLiquidar > 0 && aporteMensualTotal > 0 ? Math.ceil(capitalParaLiquidar / aporteMensualTotal) : null;

  return {
    cuotaLiberada,
    capitalParaLiquidar,
    nuevoCompromiso,
    pctProyectado,
    cumpleMeta: pctProyectado <= contexto.metaObjetivo + 0.05,
    faltaParaMetaMensual,
    ahorroPorRecorte,
    aporteMensualTotal,
    mesesParaMeta,
  };
}
