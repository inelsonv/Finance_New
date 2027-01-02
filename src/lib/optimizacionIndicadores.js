import { esPagoDeTarjeta } from "./tarjetaBalance";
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
  // El pago de la tarjeta no es un gasto nuevo: sus consumos ya se contaron.
  if (!m || !m.date || esPagoDeTarjeta(m)) return false;
  if (m.type === "Gasto") return true;
  if (m.type === "Transferencia" && m.prestamoId) return true;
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

function fmtRD(n) {
  return `RD$ ${toNum(n).toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/**
 * Evalúa los indicadores financieros reales del usuario para detectar cuáles están
 * fuera de rango óptimo (endeudamiento > 30%, sobregiro/mora, presupuesto excedido,
 * capacidad de ahorro < 20% o fondo de emergencia < 3 meses).
 */
export function evaluarAlertasIndicadores({
  prestamos = [],
  tarjetas = [],
  fuentesIngreso = [],
  movimientos = [],
  cuentas = [],
  presupuesto = null,
  tipoCambio = null,
} = {}) {
  const ctx = construirContextoOptimizacion({
    indicador: "endeudamiento",
    metaObjetivo: 30,
    prestamos,
    tarjetas,
    fuentesIngreso,
    movimientos,
    cuentas,
    presupuesto,
    tipoCambio,
  });

  // Calcular gasto presupuestado mes actual (directamente del objeto presupuesto)
  const mAct = new Date().getMonth() + 1;
  let gastoPresupuestadoMes = 0;
  if (presupuesto && typeof presupuesto === "object") {
    const keyMes = String(mAct);
    for (const catData of Object.values(presupuesto)) {
      if (!catData || typeof catData !== "object") continue;
      const mData = catData[keyMes];
      if (mData) gastoPresupuestadoMes += toNum(mData.Q1) + toNum(mData.Q2);
    }
  }

  const alertas = [];

  // 1. Tarjetas en sobregiro o con cuotas vencidas
  const tarjetasCriticas = (ctx.deudasFormales || []).filter(
    (d) => d.origenTipo === "tarjeta" && (d.enSobregiro || d.cuotasVencidasUSD > 0)
  );
  if (tarjetasCriticas.length > 0) {
    const sobregiroTotal = tarjetasCriticas.reduce((s, t) => s + toNum(t.sobregiroRD), 0);
    alertas.push({
      id: "sobregiro_tarjeta",
      indicador: "endeudamiento",
      metaObjetivo: 30,
      severidad: "critica",
      titulo: "Sobregiro o cuota vencida en tarjeta",
      valorActualTexto: sobregiroTotal > 0 ? `Sobregiro ${fmtRD(sobregiroTotal)}` : `${tarjetasCriticas.length} tarjeta(s) en mora`,
      metaTexto: "RD$ 0 sobregiro y pagos al día",
      detalle: `${tarjetasCriticas.map((t) => t.nombre).join(", ")} presenta sobregiro o cuotas vencidas, generando cargos adicionales.`,
    });
  }

  // 2. Nivel de endeudamiento fuera del rango óptimo (meta <= 30%)
  if (ctx.ingresoMensual > 0 && ctx.pctEndeudamiento > 30.5) {
    const sev = ctx.pctEndeudamiento >= 50 ? "critica" : ctx.pctEndeudamiento >= 35 ? "alta" : "media";
    alertas.push({
      id: "endeudamiento_alto",
      indicador: "endeudamiento",
      metaObjetivo: 30,
      severidad: sev,
      titulo: "Nivel de endeudamiento fuera de rango",
      valorActualTexto: `${ctx.pctEndeudamiento.toFixed(1)}% (${fmtRD(ctx.compromisoMensual)}/mes)`,
      metaTexto: `≤ 30% (${fmtRD(ctx.compromisoObjetivo)}/mes)`,
      detalle: `Tus cuotas formales superan en ${fmtRD(ctx.excesoMensual)}/mes el óptimo recomendado de 30% sobre tu ingreso neto (${fmtRD(ctx.ingresoMensual)}).`,
    });
  }

  // 3. Presupuesto mensual excedido
  if (gastoPresupuestadoMes > 0 && ctx.gastoMesActual > gastoPresupuestadoMes * 1.02) {
    const excesoPres = ctx.gastoMesActual - gastoPresupuestadoMes;
    const pctPres = (ctx.gastoMesActual / gastoPresupuestadoMes) * 100;
    alertas.push({
      id: "presupuesto_excedido",
      indicador: "ahorro",
      metaObjetivo: 20,
      severidad: pctPres >= 115 ? "alta" : "media",
      titulo: "Gasto del mes sobre presupuesto",
      valorActualTexto: `${pctPres.toFixed(0)}% del presupuesto (${fmtRD(ctx.gastoMesActual)})`,
      metaTexto: `≤ ${fmtRD(gastoPresupuestadoMes)}`,
      detalle: `Has excedido tu presupuesto mensual en ${fmtRD(excesoPres)}. Conviene frenar gastos variables no esenciales.`,
    });
  }

  // 4. Capacidad de ahorro por debajo del 20%
  if (ctx.ingresoMensual > 0 && ctx.gastoReferencia > 0 && ctx.pctCapacidadAhorro < 20) {
    alertas.push({
      id: "ahorro_bajo",
      indicador: "ahorro",
      metaObjetivo: 20,
      severidad: ctx.pctCapacidadAhorro < 5 ? "alta" : "media",
      titulo: "Capacidad de ahorro por debajo de la meta",
      valorActualTexto: `${ctx.pctCapacidadAhorro.toFixed(1)}% (${fmtRD(ctx.ahorroPotencialMensual)}/mes)`,
      metaTexto: `≥ 20% (${fmtRD(ctx.ingresoMensual * 0.2)}/mes)`,
      detalle: `Faltan ${fmtRD(Math.max(ctx.ingresoMensual * 0.2 - ctx.ahorroPotencialMensual, 0))}/mes para alcanzar el 20% de ahorro mensual.`,
    });
  }

  // 5. Fondo de emergencia menor a 3 meses
  if (ctx.gastoMensualPromedio > 0 && ctx.mesesCobertura < 3) {
    alertas.push({
      id: "fondo_bajo",
      indicador: "fondo",
      metaObjetivo: 3,
      severidad: ctx.mesesCobertura < 1 ? "alta" : "media",
      titulo: "Fondo de emergencia insuficiente",
      valorActualTexto: `${ctx.mesesCobertura.toFixed(1)} meses (${fmtRD(ctx.ahorroTotal)})`,
      metaTexto: `≥ 3 meses (${fmtRD(ctx.gastoMensualPromedio * 3)})`,
      detalle: `Tu colchón actual cubre menos de 3 meses de gastos promedio.`,
    });
  }

  const severidadPeso = { critica: 3, alta: 2, media: 1 };
  alertas.sort((a, b) => (severidadPeso[b.severidad] || 0) - (severidadPeso[a.severidad] || 0));

  const tieneCritica = alertas.some((a) => a.severidad === "critica");
  const huella = alertas.length === 0
    ? "ok"
    : [
        `sob:${tarjetasCriticas.length}`,
        `deu:${ctx.pctEndeudamiento > 30.5 ? Math.round(ctx.pctEndeudamiento / 3) * 3 : "ok"}`,
        `pre:${gastoPresupuestadoMes > 0 && ctx.gastoMesActual > gastoPresupuestadoMes * 1.02 ? Math.round((ctx.gastoMesActual / gastoPresupuestadoMes) * 10) : "ok"}`,
        `aho:${ctx.pctCapacidadAhorro < 20 ? (ctx.pctCapacidadAhorro < 5 ? "crit" : "bajo") : "ok"}`,
        `fon:${ctx.gastoMensualPromedio > 0 && ctx.mesesCobertura < 3 ? (ctx.mesesCobertura < 1 ? "crit" : "bajo") : "ok"}`,
      ].join("|");

  return {
    alertas,
    tieneAlertas: alertas.length > 0,
    tieneCritica,
    huella,
    gastoPresupuestadoMes,
    contexto: ctx,
  };
}

/**
 * Construye un plan de optimización estructurado localmente a partir de los números reales
 * cuando el backend /api/agente no está disponible (ej. hosting estático o sin conexión).
 */
export function construirPlanLocalOptimizacion({
  indicador = "endeudamiento",
  metaObjetivo = 30,
  contextoFinanciero = {},
} = {}) {
  const ctx = contextoFinanciero || {};
  const metaNum = toNum(metaObjetivo) || (indicador === "ahorro" ? 20 : indicador === "fondo" ? 3 : 30);

  const palancasRecorte = (ctx.topCategoriasVariables || []).slice(0, 4).map((cat) => {
    const recorteSug = Math.round(toNum(cat.monto) * 0.25);
    return {
      categoria: cat.categoria,
      recomendacion: `Reducir un 25% este mes aplicando tope quincenal sobre ${cat.categoria} (gasto actual: ${fmtRD(cat.monto)}).`,
      ahorroMensualEstimado: recorteSug,
    };
  });

  if (indicador === "ahorro") {
    const brecha = toNum(ctx.brechaAhorroMensual);
    const yaCumple = toNum(ctx.pctCapacidadAhorro) >= metaNum;
    return {
      resumenEjecutivo: yaCumple
        ? `Tu capacidad de ahorro actual es de ${toNum(ctx.pctCapacidadAhorro).toFixed(1)}% (${fmtRD(ctx.ahorroPotencialMensual)}/mes), superando tu meta de ${metaNum}%.`
        : `Tu capacidad de ahorro actual es de ${toNum(ctx.pctCapacidadAhorro).toFixed(1)}% (${fmtRD(ctx.ahorroPotencialMensual)}/mes) frente a la meta de ${metaNum}% (${fmtRD(ctx.ahorroObjetivoMensual)}/mes). Necesitas liberar ${fmtRD(brecha)}/mes.`,
      estadoDiagnostico: yaCumple ? "Optimo" : brecha > toNum(ctx.ingresoMensual) * 0.15 ? "Critico" : "Requiere ajuste",
      metaObjetivoTexto: `${metaNum}% del ingreso mensual (${fmtRD(ctx.ahorroObjetivoMensual)}/mes)`,
      pasosEstrategicos: [
        {
          orden: 1,
          titulo: "Separar el ahorro el día de cobro",
          detalle: `Transfiere automáticamente al menos ${fmtRD(Math.max(Math.round(toNum(ctx.ahorroObjetivoMensual) / 2), 500))} cada quincena a tu cuenta de ahorro antes de gastar.`,
          impactoEstimado: `Protege hasta ${fmtRD(ctx.ahorroObjetivoMensual)}/mes`,
          prioridad: "Alta",
        },
        {
          orden: 2,
          titulo: "Aplicar tope a las categorías variables líderes",
          detalle: ctx.topCategoriasVariables?.length
            ? `Limita en un 20%-30% tus gastos en ${ctx.topCategoriasVariables.slice(0, 2).map((c) => c.categoria).join(" y ")} para liberar hasta ${fmtRD(ctx.recorte30)}/mes.`
            : "Registra tus gastos diarios para detectar fugas y fijar un tope semanal en gastos variables.",
          impactoEstimado: `+${fmtRD(ctx.recorte30 || brecha * 0.5)}/mes disponibles`,
          prioridad: "Alta",
        },
        {
          orden: 3,
          titulo: "Revisar suscripciones y gastos hormiga",
          detalle: "Audita membresías poco usadas y compras diarias en efectivo para cerrar la brecha mensual restante.",
          impactoEstimado: "Flujo recurrente más sano",
          prioridad: "Media",
        },
      ],
      palancasRecorte,
      escenarios: [
        {
          nombre: "Ritmo actual",
          descripcion: "Manteniendo el gasto mensual promedio vigente sin ajustes.",
          tiempoEstimado: "Continuo",
          nuevoIndicadorTexto: `${toNum(ctx.pctCapacidadAhorro).toFixed(1)}% ahorro`,
        },
        {
          nombre: "Con recorte del 20% en variables",
          descripcion: `Reduciendo gastos variables en ${fmtRD(ctx.recorte20)}/mes.`,
          tiempoEstimado: "Desde el próximo ciclo",
          nuevoIndicadorTexto: `${(toNum(ctx.ingresoMensual) > 0 ? ((toNum(ctx.ahorroPotencialMensual) + toNum(ctx.recorte20)) / toNum(ctx.ingresoMensual)) * 100 : 0).toFixed(1)}% ahorro`,
        },
      ],
      proximoPasoInmediato: `Fija un tope semanal a tus gastos variables y aparta ${fmtRD(Math.max(Math.round((toNum(ctx.ahorroPotencialMensual) + toNum(ctx.recorte20)) / 2), 500))} en tu próximo cobro.`,
    };
  }

  if (indicador === "fondo") {
    const yaCumple = toNum(ctx.mesesCobertura) >= metaNum;
    const aporteSug = Math.max(Math.round(toNum(ctx.ahorroPotencialMensual) + toNum(ctx.recorte20)), 1000);
    const mesesEst = toNum(ctx.brechaFondoMonto) > 0 && aporteSug > 0 ? Math.ceil(toNum(ctx.brechaFondoMonto) / aporteSug) : null;
    return {
      resumenEjecutivo: yaCumple
        ? `Tu fondo de emergencia cubre ${toNum(ctx.mesesCobertura).toFixed(1)} meses (${fmtRD(ctx.ahorroTotal)}), cumpliendo tu meta de ${metaNum} meses.`
        : `Tu fondo de emergencia actual es de ${fmtRD(ctx.ahorroTotal)} (${toNum(ctx.mesesCobertura).toFixed(1)} meses de cobertura). Para llegar a ${metaNum} meses (${fmtRD(ctx.fondoObjetivoMonto)}) faltan ${fmtRD(ctx.brechaFondoMonto)}.`,
      estadoDiagnostico: yaCumple ? "Optimo" : toNum(ctx.mesesCobertura) < 1 ? "Critico" : "Requiere ajuste",
      metaObjetivoTexto: `${metaNum} meses de gastos (${fmtRD(ctx.fondoObjetivoMonto)})`,
      pasosEstrategicos: [
        {
          orden: 1,
          titulo: "Blindar meta de ahorro quincenal",
          detalle: `Destina un aporte fijo cada 15 días hacia tu cuenta de ahorro hasta completar ${fmtRD(ctx.brechaFondoMonto)}.`,
          impactoEstimado: mesesEst ? `Meta en ~${mesesEst} meses` : "Construcción progresiva",
          prioridad: "Alta",
        },
        {
          orden: 2,
          titulo: "Canalizar ingresos extraordinarios",
          detalle: "Asigna al menos 50% de bonos, salario de navidad o ingresos puntuales al colchón de emergencia.",
          impactoEstimado: "Acelera cobertura en meses clave",
          prioridad: "Media",
        },
      ],
      palancasRecorte,
      escenarios: [
        {
          nombre: "Con ahorro + 20% recorte variable",
          descripcion: `Aportando ~${fmtRD(aporteSug)}/mes a cuenta de ahorro.`,
          tiempoEstimado: mesesEst ? `~${mesesEst} meses` : "Por definir",
          nuevoIndicadorTexto: `${metaNum} meses cubiertos`,
        },
      ],
      proximoPasoInmediato: `Transfiere hoy o en tu próximo cobro un aporte inicial hacia tu cuenta de ahorro para acercarte a ${fmtRD(ctx.fondoObjetivoMonto)}.`,
    };
  }

  // Endeudamiento (default, meta 30%)
  const pctAct = toNum(ctx.pctEndeudamiento);
  const yaCumple = pctAct <= metaNum + 0.05;
  const ruta = Array.isArray(ctx.rutaOptimaDeudas) ? ctx.rutaOptimaDeudas : [];
  const pasosEstrategicos = [];

  if (yaCumple) {
    pasosEstrategicos.push({
      orden: 1,
      titulo: "Mantener blindaje por debajo del 30%",
      detalle: `Tu nivel actual (${pctAct.toFixed(1)}%) está dentro de la zona saludable. Evita asumir nuevas cuotas que eleven el compromiso sobre ${fmtRD(ctx.compromisoObjetivo)}/mes.`,
      impactoEstimado: "Estabilidad financiera garantizada",
      prioridad: "Alta",
    });
  } else {
    const tarjetaSobregiro = (ctx.deudasFormales || []).find((d) => d.enSobregiro);
    if (tarjetaSobregiro) {
      pasosEstrategicos.push({
        orden: pasosEstrategicos.length + 1,
        titulo: `Eliminar sobregiro en ${tarjetaSobregiro.nombre}`,
        detalle: `Paga de inmediato el exceso de ${fmtRD(tarjetaSobregiro.sobregiroRD)} para frenar cargos por sobregiro e intereses punitivos.`,
        impactoEstimado: `Evita comisiones y libera límite`,
        montoObjetivo: tarjetaSobregiro.sobregiroRD,
        prioridad: "Critica",
      });
    }
    ruta.slice(0, 3).forEach((d) => {
      pasosEstrategicos.push({
        orden: pasosEstrategicos.length + 1,
        titulo: `Liquidar ${d.nombre}`,
        detalle: `Saldo actual ${fmtRD(d.saldoPendiente)}. Al saldarlo por completo liberas ${fmtRD(d.cuotaMensual)}/mes en cuota fija y bajas tu endeudamiento a ${toNum(d.pctResultante).toFixed(1)}%.`,
        impactoEstimado: `-${fmtRD(d.cuotaMensual)}/mes en cuotas`,
        montoObjetivo: d.saldoPendiente,
        prioridad: "Alta",
      });
    });
    if (pasosEstrategicos.length === 0) {
      pasosEstrategicos.push({
        orden: 1,
        titulo: "Reducir compromisos mensuales excedentes",
        detalle: `Necesitas liberar ${fmtRD(ctx.excesoMensual)}/mes en cuotas o generar +${fmtRD(ctx.ingresoNecesarioSoloIngresos)}/mes en ingresos netos para llegar al ${metaNum}%.`,
        impactoEstimado: `-${fmtRD(ctx.excesoMensual)}/mes objetivo`,
        prioridad: "Alta",
      });
    }
    if (toNum(ctx.recorte30) > 0) {
      pasosEstrategicos.push({
        orden: pasosEstrategicos.length + 1,
        titulo: "Reasignar recorte del 30% en gastos variables",
        detalle: `Frenar gastos variables no esenciales libera ~${fmtRD(ctx.recorte30)}/mes para acelerar la liquidación de la deuda prioritaria.`,
        impactoEstimado: `+${fmtRD(ctx.recorte30)}/mes para amortizar`,
        prioridad: "Media",
      });
    }
  }

  return {
    resumenEjecutivo: yaCumple
      ? `Tu nivel de endeudamiento actual es ${pctAct.toFixed(1)}% (${fmtRD(ctx.compromisoMensual)}/mes de ${fmtRD(ctx.ingresoMensual)}), cumpliendo la meta óptima de ≤ ${metaNum}%.`
      : `Tu nivel de endeudamiento está en ${pctAct.toFixed(1)}% (${fmtRD(ctx.compromisoMensual)}/mes), superando en ${fmtRD(ctx.excesoMensual)}/mes el óptimo de ${metaNum}% (${fmtRD(ctx.compromisoObjetivo)}/mes). ${ruta.length > 0 ? `Saldar ${ruta.map((r) => r.nombre).join(" + ")} requiere ${fmtRD(ctx.capitalRequeridoMeta)} y normaliza tu ratio.` : ""}`,
    estadoDiagnostico: yaCumple ? "Optimo" : pctAct >= 50 ? "Critico" : pctAct >= 35 ? "Requiere ajuste" : "En camino",
    metaObjetivoTexto: `≤ ${metaNum}% del ingreso neto (máx. ${fmtRD(ctx.compromisoObjetivo)}/mes)`,
    pasosEstrategicos,
    palancasRecorte,
    escenarios: [
      {
        nombre: "Flujo libre actual",
        descripcion: `Destinando tu excedente mensual (${fmtRD(Math.max(ctx.ahorroPotencialMensual, 0))}/mes) a la ruta óptima.`,
        tiempoEstimado: ctx.mesesConFlujoActual ? `~${ctx.mesesConFlujoActual} mes(es)` : "Requiere liberar flujo",
        nuevoIndicadorTexto: ruta.length > 0 ? `${toNum(ruta[ruta.length - 1]?.pctResultante).toFixed(1)}%` : `≤ ${metaNum}%`,
      },
      {
        nombre: "Plan acelerado (-30% variables)",
        descripcion: `Sumando ${fmtRD(ctx.recorte30)}/mes de recorte variable al abono de deuda.`,
        tiempoEstimado: ctx.mesesConRecorte30 ? `~${ctx.mesesConRecorte30} mes(es)` : "Más rápido",
        nuevoIndicadorTexto: `≤ ${metaNum}%`,
      },
    ],
    proximoPasoInmediato:
      pasosEstrategicos[0]?.titulo || `Prioriza tu deuda de mayor liberación mensual de cuota para acercarte al ${metaNum}%.`,
  };
}

/**
 * Construye una alerta y estrategia táctica local si el backend de Gemini no responde.
 */
export function construirAlertaEstrategicaLocal(evaluacion) {
  const alertas = evaluacion?.alertas || [];
  const ctx = evaluacion?.contexto || {};
  const principal = alertas[0];
  const topCat = ctx.topCategoriasVariables?.[0];
  const primeraDeuda = ctx.rutaOptimaDeudas?.[0];

  const acciones = [];
  if (principal?.id === "sobregiro_tarjeta") {
    acciones.push("Congela compras no esenciales con tarjeta hasta cubrir el sobregiro.");
  }
  if (ctx.pctEndeudamiento > 30.5 && primeraDeuda) {
    acciones.push(
      `Enfoca tu próximo abono extra en ${primeraDeuda.nombre} (saldo ${fmtRD(primeraDeuda.saldoPendiente)}), ya que al saldarla liberas ${fmtRD(primeraDeuda.cuotaMensual)}/mes en cuota fija.`
    );
  }
  if (topCat) {
    acciones.push(
      `Aplica un recorte temporal de 25%-30% en ${topCat.categoria} (llevas ${fmtRD(topCat.monto)} este mes) para liberar ~${fmtRD(toNum(topCat.monto) * 0.25)}/mes.`
    );
  }
  if (ctx.pctCapacidadAhorro < 20 && ctx.ingresoMensual > 0) {
    acciones.push(
      `Reserva al menos ${fmtRD(Math.max(Math.round((ctx.ingresoMensual * 0.2) / 2), 500))} cada quincena antes de gastos variables.`
    );
  }
  if (acciones.length === 0) {
    acciones.push("Mantén el registro diario de gastos y prioriza tus compromisos fijos antes de compras discrecionales.");
  }

  return {
    tituloAlerta: principal ? `Guardián: ${principal.titulo}` : "Alerta del Guardián Financiero",
    mensajePrincipal:
      alertas.length > 0
        ? `Detecté ${alertas.length} indicador(es) fuera de rango óptimo. El punto prioritario es **${principal.titulo}** (${principal.valorActualTexto} vs meta ${principal.metaTexto}).`
        : "Tus indicadores principales están dentro de rango óptimo.",
    estrategiaGasto: acciones,
    indicadorPrioritario: principal?.indicador || "endeudamiento",
    metaObjetivo: principal?.metaObjetivo || 30,
  };
}

