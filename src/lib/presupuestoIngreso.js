import { calcularDeduccionesLey } from "./deduccionesLey";
import { quincenaDeFecha } from "./presupuestoConsumo";

export const MESES_NOMBRES_INGRESO = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];

const FRECUENCIA_FACTOR_MENSUAL = {
  Semanal: 52 / 12,
  Quincenal: 2,
  Mensual: 1,
  Anual: 1 / 12,
  Único: 0,
};

function pad2(n) {
  return String(n).padStart(2, "0");
}

export function construirFechaEnMes(year, mes, dia) {
  const y = Number(year) || new Date().getFullYear();
  const m = Math.min(Math.max(Math.round(Number(mes) || 1), 1), 12);
  const maxDia = new Date(y, m, 0).getDate();
  const d = Math.min(Math.max(Math.round(Number(dia) || 1), 1), maxDia);
  return `${y}-${pad2(m)}-${pad2(d)}`;
}

export function formatearFechaCortaMes(mes, dia) {
  const m = Math.min(Math.max(Math.round(Number(mes) || 1), 1), 12);
  const d = Math.min(Math.max(Math.round(Number(dia) || 1), 1), 31);
  return `${d} de ${MESES_NOMBRES_INGRESO[m - 1]}`;
}

export function formatearQuincenaLegible(quincenaKey) {
  if (!quincenaKey || typeof quincenaKey !== "string") return "";
  const [mStr, q] = quincenaKey.split("-");
  const m = Number(mStr);
  const mesNombre = MESES_NOMBRES_INGRESO[(m || 1) - 1] || "";
  return `${mesNombre} ${q === "Q1" ? "1ra quincena (Q1)" : "2da quincena (Q2)"}`;
}

/**
 * Obtiene la configuración normalizada de beneficios anuales (Doble Sueldo / Regalía Pascual
 * y Bonificación Anual) para una fuente de ingreso.
 * - En RD el Doble Sueldo (Sueldo 13 / Ley 16-92) corresponde a 1 salario mensual ordinario
 *   exento de ITBIS, AFP, SFS e ISR, pagado por defecto el 15 de Diciembre.
 * - Para Bellon S.A.S (o si el usuario lo configura), la Bonificación se programa el 30 de Julio.
 */
export function obtenerConfigBeneficiosFuente(f = {}) {
  const tipoLower = (f.tipo || "").toLowerCase();
  const esSalario = tipoLower === "salario" || Boolean(f.aplicaDeduccionesLey);
  const esBellon = /bell[oó]n/i.test(f.nombre || "");

  const aplicaDobleSueldo = f.aplicaDobleSueldo !== undefined ? Boolean(f.aplicaDobleSueldo) : esSalario;
  const mesDobleSueldo = Math.min(Math.max(Math.round(Number(f.mesDobleSueldo) || 12), 1), 12);
  const diaDobleSueldo = Math.min(Math.max(Math.round(Number(f.diaDobleSueldo) || 15), 1), 31);
  const montoDobleSueldoCustom = Number(f.montoDobleSueldo) > 0 ? Number(f.montoDobleSueldo) : null;

  const aplicaBonificacion = f.aplicaBonificacion !== undefined ? Boolean(f.aplicaBonificacion) : esSalario;
  const mesBonificacionDefault = esBellon ? 7 : 4;
  const diaBonificacionDefault = esBellon ? 30 : 20;
  const mesBonificacion = Math.min(Math.max(Math.round(Number(f.mesBonificacion) || mesBonificacionDefault), 1), 12);
  const diaBonificacion = Math.min(Math.max(Math.round(Number(f.diaBonificacion) || diaBonificacionDefault), 1), 31);
  const diasBonificacion = Number(f.diasBonificacion) > 0 ? Number(f.diasBonificacion) : 45;
  const montoBonificacionCustom = Number(f.montoBonificacion) > 0 ? Number(f.montoBonificacion) : null;

  return {
    esSalario,
    esBellon,
    aplicaDobleSueldo,
    mesDobleSueldo,
    diaDobleSueldo,
    montoDobleSueldoCustom,
    aplicaBonificacion,
    mesBonificacion,
    diaBonificacion,
    diasBonificacion,
    montoBonificacionCustom,
  };
}

/**
 * Calcula el resumen salarial completo de una fuente individual:
 * sueldo bruto, deducciones de ley, neto regular por pago/quincena/mes,
 * Doble Sueldo (sin ITBIS ni retenciones) + salario normal en la fecha indicada,
 * y Bonificación Anual en la fecha indicada.
 */
export function calcularResumenFuenteIngreso(
  f = {},
  year = new Date().getFullYear(),
  diasCobro = [15, 30]
) {
  const montoRaw = Number(f.montoEsperado ?? f.monto ?? f.montoNeto ?? f.salario) || 0;
  const factor =
    FRECUENCIA_FACTOR_MENSUAL[f.frecuencia] ??
    (f.frecuencia === "quincenal" ? 2 : f.frecuencia === "semanal" ? 52 / 12 : 1);
  const brutoMensual = montoRaw * factor;

  const ded = f.aplicaDeduccionesLey
    ? calcularDeduccionesLey(brutoMensual)
    : { bruto: brutoMensual, afp: 0, sfs: 0, isr: 0, totalDeducciones: 0, neto: brutoMensual };

  const netoMensual = ded.neto;
  const netoPorPago = factor > 0 ? netoMensual / factor : netoMensual;
  const netoQuincenal = netoMensual / 2;
  const config = obtenerConfigBeneficiosFuente(f);

  // Doble Sueldo (Regalía Pascual): 1 mes ordinario exento 100% de ITBIS, TSS e ISR
  let dobleSueldo = null;
  if (config.esSalario && config.aplicaDobleSueldo && brutoMensual > 0) {
    const monto = config.montoDobleSueldoCustom ?? Math.round(brutoMensual * 100) / 100;
    const fecha = construirFechaEnMes(year, config.mesDobleSueldo, config.diaDobleSueldo);
    const qInfo = quincenaDeFecha(fecha, diasCobro);
    const salarioNormalPago = f.frecuencia === "Quincenal" || f.frecuencia === "quincenal" ? netoPorPago : netoQuincenal;
    dobleSueldo = {
      monto,
      mes: config.mesDobleSueldo,
      dia: config.diaDobleSueldo,
      fecha,
      fechaEtiqueta: formatearFechaCortaMes(config.mesDobleSueldo, config.diaDobleSueldo),
      quincena: qInfo ? `${qInfo.month}-${qInfo.quincena}` : "12-Q2",
      salarioNormal: Math.round(salarioNormalPago * 100) / 100,
      totalConSalarioNormal: Math.round((monto + salarioNormalPago) * 100) / 100,
      esEstimado: config.montoDobleSueldoCustom == null,
      sinImpuestosNiItbis: true,
    };
  }

  // Bonificación anual (Art. 223 CT RD, fecha editable — ej. 30 de Julio para Bellon S.A.S)
  let bonificacion = null;
  if (config.esSalario && config.aplicaBonificacion && brutoMensual > 0) {
    const monto =
      config.montoBonificacionCustom ??
      Math.round((brutoMensual * (config.diasBonificacion / 30)) * 100) / 100;
    const fecha = construirFechaEnMes(year, config.mesBonificacion, config.diaBonificacion);
    const qInfo = quincenaDeFecha(fecha, diasCobro);
    const salarioNormalPago = f.frecuencia === "Quincenal" || f.frecuencia === "quincenal" ? netoPorPago : netoQuincenal;
    bonificacion = {
      monto,
      diasBonificacion: config.diasBonificacion,
      mes: config.mesBonificacion,
      dia: config.diaBonificacion,
      fecha,
      fechaEtiqueta: formatearFechaCortaMes(config.mesBonificacion, config.diaBonificacion),
      quincena: qInfo ? `${qInfo.month}-${qInfo.quincena}` : `${config.mesBonificacion}-Q2`,
      salarioNormal: Math.round(salarioNormalPago * 100) / 100,
      totalConSalarioNormal: Math.round((monto + salarioNormalPago) * 100) / 100,
      esEstimado: config.montoBonificacionCustom == null,
    };
  }

  return {
    config,
    brutoMensual,
    netoMensual,
    netoPorPago,
    netoQuincenal,
    deducciones: ded,
    dobleSueldo,
    bonificacion,
  };
}

/**
 * Calcula de manera exhaustiva el Presupuesto de Ingresos Anual para un año determinado,
 * considerando:
 * 1. Ingresos regulares mensuales con o sin deducciones de ley (AFP, SFS, ISR).
 * 2. Doble Sueldo / Regalía Pascual (Sueldo 13 - Ley 16-92) 100% exento de ITBIS, TSS e ISR,
 *    sumado al salario normal en la fecha indicada (por defecto 15 de Diciembre).
 * 3. Bonificación anual (Art. 223 Código de Trabajo RD) en la fecha indicada
 *    (ej. 30 de Julio para Bellon S.A.S).
 * 4. Bono vacacional (compensación por vacaciones, Art. 177 Código de Trabajo RD).
 * 5. Otros ingresos puntuales programados para ese año.
 */
export function calcularPresupuestoIngresosAnual({
  fuentesIngreso = [],
  ingresosPuntuales = [],
  vacaciones = [],
  year = new Date().getFullYear(),
  diasCobro = [15, 30],
}) {
  const targetYear = Number(year) || new Date().getFullYear();

  // 1. ANÁLISIS DE FUENTES DE INGRESO REGULARES
  let regularBrutoMensual = 0;
  let regularNetoMensual = 0;
  let afpMensual = 0;
  let sfsMensual = 0;
  let isrMensual = 0;
  let totalDeduccionesMensual = 0;

  // Salario ordinario mensual específico de fuentes tipo "Salario"
  let salarioOrdinarioBrutoMensual = 0;
  let tieneFuentesSalario = false;
  let diasVacacionesTotales = 0;

  const dobleSueldoPorFuente = [];
  const bonificacionPorFuente = [];

  for (const f of fuentesIngreso || []) {
    if (f.estado === "Inactivo" || f.estado === "inactivo") continue;
    const montoRaw = Number(f.montoEsperado ?? f.monto ?? f.montoNeto ?? f.salario) || 0;
    if (montoRaw <= 0) continue;

    const resumenFuente = calcularResumenFuenteIngreso(f, targetYear, diasCobro);
    regularBrutoMensual += resumenFuente.brutoMensual;
    regularNetoMensual += resumenFuente.netoMensual;
    afpMensual += resumenFuente.deducciones.afp;
    sfsMensual += resumenFuente.deducciones.sfs;
    isrMensual += resumenFuente.deducciones.isr;
    totalDeduccionesMensual += resumenFuente.deducciones.totalDeducciones;

    if (resumenFuente.config.esSalario) {
      salarioOrdinarioBrutoMensual += resumenFuente.brutoMensual;
      tieneFuentesSalario = true;
      if (f.diasVacacionesAnuales) {
        diasVacacionesTotales += Number(f.diasVacacionesAnuales) || 0;
      }
      if (resumenFuente.dobleSueldo) {
        dobleSueldoPorFuente.push({
          ...resumenFuente.dobleSueldo,
          fuenteId: f.id,
          fuenteNombre: f.nombre || "Salario",
        });
      }
      if (resumenFuente.bonificacion) {
        bonificacionPorFuente.push({
          ...resumenFuente.bonificacion,
          fuenteId: f.id,
          fuenteNombre: f.nombre || "Salario",
        });
      }
    }
  }

  const regularBrutoAnual = regularBrutoMensual * 12;
  const regularNetoAnual = regularNetoMensual * 12;
  const afpAnual = afpMensual * 12;
  const sfsAnual = sfsMensual * 12;
  const isrAnual = isrMensual * 12;
  const totalDeduccionesAnual = totalDeduccionesMensual * 12;
  const regularNetoQuincenal = regularNetoMensual / 2;

  // 2. INGRESOS PUNTUALES REGISTRADOS DEL AÑO
  const puntualesDelAno = (ingresosPuntuales || []).filter((ip) => {
    if (!ip.fecha || typeof ip.fecha !== "string") return false;
    const y = parseInt(ip.fecha.slice(0, 4), 10);
    return y === targetYear;
  });

  // 3. CONSTRUCCIÓN DE LA MALLA QUINCENAL (24 quincenas: 1-Q1 a 12-Q2)
  const ingresosPorQuincena = {};
  for (let m = 1; m <= 12; m++) {
    for (const q of ["Q1", "Q2"]) {
      const key = `${m}-${q}`;
      ingresosPorQuincena[key] = {
        regularNeto: regularNetoQuincenal,
        regalia: 0,
        bonificacion: 0,
        bonoVacacional: 0,
        otrosPuntuales: 0,
        total: regularNetoQuincenal,
        detallesPuntuales: [],
      };
    }
  }

  // A) DOBLE SUELDO / REGALÍA PASCUAL (Ley 16-92: exento de ITBIS, AFP, SFS e ISR)
  const regaliasRegistradas = puntualesDelAno.filter((ip) => {
    const t = (ip.tipo || "").toLowerCase();
    return t.includes("regalía") || t.includes("regalia") || t.includes("navidad") || t.includes("sueldo 13") || t.includes("doble sueldo");
  });

  let regaliaPascualMonto = 0;
  let regaliaPascualQuincena = "12-Q2";
  let regaliaPascualFecha = construirFechaEnMes(targetYear, 12, 15);
  let regaliaPascualMes = 12;
  let regaliaPascualDia = 15;
  let regaliaEsEstimada = false;

  if (regaliasRegistradas.length > 0) {
    regaliaPascualMonto = regaliasRegistradas.reduce((sum, r) => sum + (Number(r.monto) || 0), 0);
    const primerReg = regaliasRegistradas[0];
    if (primerReg?.fecha) {
      regaliaPascualFecha = primerReg.fecha;
      const [, mStr, dStr] = primerReg.fecha.split("-");
      regaliaPascualMes = Number(mStr) || 12;
      regaliaPascualDia = Number(dStr) || 15;
    }
    for (const reg of regaliasRegistradas) {
      const monto = Number(reg.monto) || 0;
      if (monto <= 0) continue;
      const qInfo = quincenaDeFecha(reg.fecha, diasCobro);
      const key = qInfo ? `${qInfo.month}-${qInfo.quincena}` : "12-Q2";
      if (reg === primerReg) regaliaPascualQuincena = key;
      if (ingresosPorQuincena[key]) {
        ingresosPorQuincena[key].regalia += monto;
        ingresosPorQuincena[key].total += monto;
        ingresosPorQuincena[key].detallesPuntuales.push({
          tipo: reg.tipo || "Doble Sueldo / Regalía Pascual",
          monto,
          fecha: reg.fecha,
          fechaEtiqueta: formatearFechaCortaMes(
            Number(reg.fecha?.split("-")[1]) || 12,
            Number(reg.fecha?.split("-")[2]) || 15
          ),
          estimada: false,
          sinImpuestosNiItbis: true,
        });
      }
    }
  } else if (dobleSueldoPorFuente.length > 0) {
    regaliaPascualMonto = dobleSueldoPorFuente.reduce((sum, item) => sum + item.monto, 0);
    const primero = dobleSueldoPorFuente[0];
    regaliaPascualQuincena = primero.quincena;
    regaliaPascualFecha = primero.fecha;
    regaliaPascualMes = primero.mes;
    regaliaPascualDia = primero.dia;
    regaliaEsEstimada = dobleSueldoPorFuente.every((item) => item.esEstimado);

    for (const item of dobleSueldoPorFuente) {
      if (item.monto <= 0 || !ingresosPorQuincena[item.quincena]) continue;
      ingresosPorQuincena[item.quincena].regalia += item.monto;
      ingresosPorQuincena[item.quincena].total += item.monto;
      ingresosPorQuincena[item.quincena].detallesPuntuales.push({
        tipo: `Doble Sueldo (${item.fuenteNombre} · sin ITBIS/impuestos)`,
        monto: item.monto,
        fecha: item.fecha,
        fechaEtiqueta: item.fechaEtiqueta,
        fuenteNombre: item.fuenteNombre,
        estimada: item.esEstimado,
        sinImpuestosNiItbis: true,
      });
    }
  } else if (tieneFuentesSalario && salarioOrdinarioBrutoMensual > 0) {
    regaliaPascualMonto = salarioOrdinarioBrutoMensual;
    regaliaEsEstimada = true;
    const qInfo = quincenaDeFecha(regaliaPascualFecha, diasCobro);
    regaliaPascualQuincena = qInfo ? `${qInfo.month}-${qInfo.quincena}` : "12-Q2";
    if (ingresosPorQuincena[regaliaPascualQuincena]) {
      ingresosPorQuincena[regaliaPascualQuincena].regalia += regaliaPascualMonto;
      ingresosPorQuincena[regaliaPascualQuincena].total += regaliaPascualMonto;
      ingresosPorQuincena[regaliaPascualQuincena].detallesPuntuales.push({
        tipo: "Doble Sueldo / Regalía Pascual (sin ITBIS/impuestos)",
        monto: regaliaPascualMonto,
        fecha: regaliaPascualFecha,
        fechaEtiqueta: formatearFechaCortaMes(regaliaPascualMes, regaliaPascualDia),
        estimada: true,
        sinImpuestosNiItbis: true,
      });
    }
  }

  // B) BONIFICACIÓN ANUAL (Art. 223 Código de Trabajo RD · fecha configurable por fuente, ej. 30 de Julio Bellon S.A.S)
  const bonificacionesRegistradas = puntualesDelAno.filter((ip) => {
    const t = (ip.tipo || "").toLowerCase();
    return t.includes("bonific") || t.includes("utilidad");
  });

  let bonificacionMonto = 0;
  let bonificacionQuincena = "4-Q2";
  let bonificacionFecha = construirFechaEnMes(targetYear, 4, 20);
  let bonificacionMes = 4;
  let bonificacionDia = 20;
  let bonificacionDias = 45;
  let bonificacionEsEstimada = false;

  if (bonificacionesRegistradas.length > 0) {
    bonificacionMonto = bonificacionesRegistradas.reduce((sum, b) => sum + (Number(b.monto) || 0), 0);
    const primerB = bonificacionesRegistradas[0];
    if (primerB?.fecha) {
      bonificacionFecha = primerB.fecha;
      const [, mStr, dStr] = primerB.fecha.split("-");
      bonificacionMes = Number(mStr) || 4;
      bonificacionDia = Number(dStr) || 20;
    }
    for (const bon of bonificacionesRegistradas) {
      const monto = Number(bon.monto) || 0;
      if (monto <= 0) continue;
      const qInfo = quincenaDeFecha(bon.fecha, diasCobro);
      const key = qInfo ? `${qInfo.month}-${qInfo.quincena}` : "4-Q2";
      if (bon === primerB) bonificacionQuincena = key;
      if (ingresosPorQuincena[key]) {
        ingresosPorQuincena[key].bonificacion += monto;
        ingresosPorQuincena[key].total += monto;
        ingresosPorQuincena[key].detallesPuntuales.push({
          tipo: bon.tipo || "Bonificación Anual",
          monto,
          fecha: bon.fecha,
          fechaEtiqueta: formatearFechaCortaMes(
            Number(bon.fecha?.split("-")[1]) || bonificacionMes,
            Number(bon.fecha?.split("-")[2]) || bonificacionDia
          ),
          estimada: false,
        });
      }
    }
  } else if (bonificacionPorFuente.length > 0) {
    bonificacionMonto = bonificacionPorFuente.reduce((sum, item) => sum + item.monto, 0);
    const primero = bonificacionPorFuente[0];
    bonificacionQuincena = primero.quincena;
    bonificacionFecha = primero.fecha;
    bonificacionMes = primero.mes;
    bonificacionDia = primero.dia;
    bonificacionDias = primero.diasBonificacion;
    bonificacionEsEstimada = bonificacionPorFuente.every((item) => item.esEstimado);

    for (const item of bonificacionPorFuente) {
      if (item.monto <= 0 || !ingresosPorQuincena[item.quincena]) continue;
      ingresosPorQuincena[item.quincena].bonificacion += item.monto;
      ingresosPorQuincena[item.quincena].total += item.monto;
      ingresosPorQuincena[item.quincena].detallesPuntuales.push({
        tipo: `Bonificación Anual (${item.fuenteNombre})`,
        monto: item.monto,
        fecha: item.fecha,
        fechaEtiqueta: item.fechaEtiqueta,
        fuenteNombre: item.fuenteNombre,
        estimada: item.esEstimado,
      });
    }
  } else if (tieneFuentesSalario && salarioOrdinarioBrutoMensual > 0) {
    bonificacionMonto = Math.round(salarioOrdinarioBrutoMensual * 1.5);
    bonificacionEsEstimada = true;
    const qInfo = quincenaDeFecha(bonificacionFecha, diasCobro);
    bonificacionQuincena = qInfo ? `${qInfo.month}-${qInfo.quincena}` : "4-Q2";
    if (ingresosPorQuincena[bonificacionQuincena]) {
      ingresosPorQuincena[bonificacionQuincena].bonificacion += bonificacionMonto;
      ingresosPorQuincena[bonificacionQuincena].total += bonificacionMonto;
      ingresosPorQuincena[bonificacionQuincena].detallesPuntuales.push({
        tipo: "Bonificación Anual",
        monto: bonificacionMonto,
        fecha: bonificacionFecha,
        fechaEtiqueta: formatearFechaCortaMes(bonificacionMes, bonificacionDia),
        estimada: true,
      });
    }
  }

  // C) BONO VACACIONAL (Art. 177 Código de Trabajo RD)
  const bonosVacacionalesRegistrados = puntualesDelAno.filter((ip) => {
    const t = (ip.tipo || "").toLowerCase();
    return t.includes("vacacion") || t.includes("vacacional");
  });

  let bonoVacacionalMonto = 0;
  let bonoVacacionalQuincena = "7-Q1";
  let bonoVacacionalEsEstimado = false;

  if (bonosVacacionalesRegistrados.length > 0) {
    bonoVacacionalMonto = bonosVacacionalesRegistrados.reduce((sum, bv) => sum + (Number(bv.monto) || 0), 0);
    const primerBV = bonosVacacionalesRegistrados[0];
    const qInfo = quincenaDeFecha(primerBV.fecha, diasCobro);
    if (qInfo) bonoVacacionalQuincena = `${qInfo.month}-${qInfo.quincena}`;
  } else if (tieneFuentesSalario && salarioOrdinarioBrutoMensual > 0) {
    const dias = diasVacacionesTotales > 0 ? diasVacacionesTotales : 14;
    const salarioDiario = salarioOrdinarioBrutoMensual / 23.83;
    bonoVacacionalMonto = Math.round(salarioDiario * dias);
    bonoVacacionalEsEstimado = true;

    const vacacionEnAno = (vacaciones || []).find((v) => {
      if (!v.fechaInicio) return false;
      return parseInt(v.fechaInicio.slice(0, 4), 10) === targetYear;
    });
    if (vacacionEnAno) {
      const qInfo = quincenaDeFecha(vacacionEnAno.fechaInicio, diasCobro);
      if (qInfo) bonoVacacionalQuincena = `${qInfo.month}-${qInfo.quincena}`;
    }
  }

  if (bonoVacacionalMonto > 0 && ingresosPorQuincena[bonoVacacionalQuincena]) {
    ingresosPorQuincena[bonoVacacionalQuincena].bonoVacacional += bonoVacacionalMonto;
    ingresosPorQuincena[bonoVacacionalQuincena].total += bonoVacacionalMonto;
    ingresosPorQuincena[bonoVacacionalQuincena].detallesPuntuales.push({
      tipo: "Bono Vacacional",
      monto: bonoVacacionalMonto,
      estimada: bonoVacacionalEsEstimado,
    });
  }

  // D) OTROS INGRESOS PUNTUALES
  const otrosPuntualesRegistrados = puntualesDelAno.filter((ip) => {
    const t = (ip.tipo || "").toLowerCase();
    return (
      !t.includes("regalía") &&
      !t.includes("regalia") &&
      !t.includes("navidad") &&
      !t.includes("sueldo 13") &&
      !t.includes("doble sueldo") &&
      !t.includes("bonific") &&
      !t.includes("utilidad") &&
      !t.includes("vacacion")
    );
  });
  const otrosPuntualesMonto = otrosPuntualesRegistrados.reduce((sum, op) => sum + (Number(op.monto) || 0), 0);

  for (const op of otrosPuntualesRegistrados) {
    const qInfo = quincenaDeFecha(op.fecha, diasCobro);
    if (!qInfo) continue;
    const key = `${qInfo.month}-${qInfo.quincena}`;
    if (ingresosPorQuincena[key]) {
      const monto = Number(op.monto) || 0;
      ingresosPorQuincena[key].otrosPuntuales += monto;
      ingresosPorQuincena[key].total += monto;
      ingresosPorQuincena[key].detallesPuntuales.push({
        tipo: op.tipo || "Ingreso extraordinario",
        monto,
        notas: op.notas || "",
        fecha: op.fecha,
      });
    }
  }

  const totalIngresoAnual =
    regularNetoAnual +
    regaliaPascualMonto +
    bonificacionMonto +
    bonoVacacionalMonto +
    otrosPuntualesMonto;

  const regaliaTotalQuincena = ingresosPorQuincena[regaliaPascualQuincena]?.total ?? (regularNetoQuincenal + regaliaPascualMonto);
  const bonificacionTotalQuincena = ingresosPorQuincena[bonificacionQuincena]?.total ?? (regularNetoQuincenal + bonificacionMonto);

  return {
    year: targetYear,
    // Valores mensuales regulares
    regularBrutoMensual,
    regularNetoMensual,
    afpMensual,
    sfsMensual,
    isrMensual,
    totalDeduccionesMensual,
    regularNetoQuincenal,

    // Valores anuales
    regularBrutoAnual,
    afpAnual,
    sfsAnual,
    isrAnual,
    totalDeduccionesAnual,
    regularNetoAnual,

    // Ingresos extraordinarios y beneficios anuales
    regaliaPascual: {
      monto: regaliaPascualMonto,
      quincena: regaliaPascualQuincena,
      quincenaLabel: formatearQuincenaLegible(regaliaPascualQuincena),
      fecha: regaliaPascualFecha,
      mes: regaliaPascualMes,
      dia: regaliaPascualDia,
      fechaEtiqueta: formatearFechaCortaMes(regaliaPascualMes, regaliaPascualDia),
      salarioNormalEnQuincena: regularNetoQuincenal,
      totalCobroEnQuincena: regaliaTotalQuincena,
      esEstimada: regaliaEsEstimada,
      sinImpuestosNiItbis: true,
    },
    bonificacion: {
      monto: bonificacionMonto,
      quincena: bonificacionQuincena,
      quincenaLabel: formatearQuincenaLegible(bonificacionQuincena),
      fecha: bonificacionFecha,
      mes: bonificacionMes,
      dia: bonificacionDia,
      fechaEtiqueta: formatearFechaCortaMes(bonificacionMes, bonificacionDia),
      diasBonificacion: bonificacionDias,
      salarioNormalEnQuincena: regularNetoQuincenal,
      totalCobroEnQuincena: bonificacionTotalQuincena,
      esEstimada: bonificacionEsEstimada,
    },
    bonoVacacional: {
      monto: bonoVacacionalMonto,
      quincena: bonoVacacionalQuincena,
      quincenaLabel: formatearQuincenaLegible(bonoVacacionalQuincena),
      esEstimada: bonoVacacionalEsEstimado,
    },
    otrosPuntuales: {
      monto: otrosPuntualesMonto,
      items: otrosPuntualesRegistrados,
    },

    // Total general anual
    totalIngresoAnual,

    // Malla quincenal para la tabla
    ingresosPorQuincena,
  };
}
