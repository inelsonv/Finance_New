// Clasifica cualquier fecha en la quincena (periodo de pago) a la que
// realmente pertenece, según los días de cobro configurados por el usuario
// (por defecto 15 y 30).
//
// Regla, con días de cobro [15, 30] como ejemplo:
//   - Días 1 al 14   → "Q1" de ESTE mes (la quincena arrancó el día 30/31
//     del mes ANTERIOR, y llega hasta el día 14 de este mes).
//   - Días 15 al 29  → "Q2" de ESTE mes (arranca el día 15, financiada por
//     ese cobro).
//   - Días 30/31     → "Q1" del mes SIGUIENTE (el cobro de hoy financia los
//     gastos que vienen, no los de este mes).
//
// Esto se generaliza a cualquier cantidad de días de cobro que el usuario
// configure (no solo 2): con días de cobro [c1, c2, ..., cK], cada mes tiene
// quincenas Q1 (arranca en el último cobro del mes anterior) hasta QK
// (arranca en el penúltimo cobro de este mes) — y el ÚLTIMO cobro de cada
// mes siempre arranca la Q1 del mes SIGUIENTE.
//
// Si un mes no llega a tener el día de cobro configurado (ej. día 30 en
// febrero), se usa el último día real de ese mes en su lugar.

export const DIAS_COBRO_DEFAULT = [15, 30];

function diasEnMes(year, month) {
  return new Date(year, month, 0).getDate();
}

export function normalizarDiasCobro(diasCobroConfig) {
  const raw = Array.isArray(diasCobroConfig) && diasCobroConfig.length ? diasCobroConfig : DIAS_COBRO_DEFAULT;
  const norm = [...new Set(raw.map((d) => parseInt(d, 10)).filter((d) => Number.isFinite(d) && d >= 1 && d <= 31))].sort(
    (a, b) => a - b
  );
  return norm.length ? norm : DIAS_COBRO_DEFAULT;
}

// Días de cobro reales aplicables a un mes específico (ajustando los que no
// existan en meses cortos, ej. día 30 en febrero pasa a ser 28).
export function cortesDelMes(diasCobro, year, month) {
  const max = diasEnMes(year, month);
  const lista = normalizarDiasCobro(diasCobro);
  return [...new Set((lista.length ? lista : DIAS_COBRO_DEFAULT).map((d) => Math.min(d, max)))].sort((a, b) => a - b);
}

// Clasifica una fecha "YYYY-MM-DD" y devuelve { year, month, quincena }.
export function clasificarFecha(fechaStr, diasCobroConfig) {
  if (!fechaStr || typeof fechaStr !== "string") return null;
  const parts = fechaStr.split("-").map(Number);
  if (parts.length < 3 || isNaN(parts[0]) || isNaN(parts[1]) || isNaN(parts[2])) return null;
  const [year, month, day] = parts;
  let diasCobro = normalizarDiasCobro(diasCobroConfig);
  if (!diasCobro || diasCobro.length === 0) diasCobro = DIAS_COBRO_DEFAULT;
  const cortes = cortesDelMes(diasCobro, year, month);
  if (!cortes || cortes.length === 0) return { year, month, quincena: "Q1" };

  // Antes del primer corte del mes → Q1 de ESTE mes (arrancó en el último
  // corte del mes anterior).
  if (day < cortes[0]) {
    return { year, month, quincena: "Q1" };
  }

  // Tramos internos del mes: del corte i al corte (i+1)-1, etiquetados
  // Q2, Q3, ... (nunca incluye el último corte, ese se maneja aparte abajo).
  for (let i = 0; i < cortes.length - 1; i++) {
    const inicio = cortes[i];
    const fin = cortes[i + 1] - 1;
    if (day >= inicio && day <= fin) {
      return { year, month, quincena: `Q${i + 2}` };
    }
  }

  // Día igual o después del ÚLTIMO corte del mes → Q1 del mes SIGUIENTE.
  let mesSiguiente = month + 1;
  let yearSiguiente = year;
  if (mesSiguiente > 12) {
    mesSiguiente = 1;
    yearSiguiente += 1;
  }
  return { year: yearSiguiente, month: mesSiguiente, quincena: "Q1" };
}

// Fecha de hoy, clasificada con la misma regla.
export function periodoActualConfigurado(diasCobroConfig, hoy = new Date()) {
  const fechaStr = fechaStrEnZona(hoy);
  return clasificarFecha(fechaStr, diasCobroConfig);
}

// Cuántas quincenas tiene cada mes según la configuración (K días de cobro
// = K quincenas por mes).
export function cantidadQuincenas(diasCobroConfig) {
  const norm = normalizarDiasCobro(diasCobroConfig);
  return norm.length || DIAS_COBRO_DEFAULT.length;
}

function pad2(n) {
  return String(n).padStart(2, "0");
}

export function fechaStrEnZona(date = new Date(), timeZone = "America/Santo_Domingo") {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(date);
    const y = parts.find((p) => p.type === "year")?.value;
    const m = parts.find((p) => p.type === "month")?.value;
    const d = parts.find((p) => p.type === "day")?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // Fallback al reloj local si Intl no soporta la zona
  }
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function sumarDiasAFechaStr(fechaStr, dias) {
  const [y, m, d] = String(fechaStr).split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + dias));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

/**
 * Evalúa si HOY es exactamente 1 día antes de un día de cobro configurado,
 * y además devuelve la fecha del próximo envío programado (1 día antes del próximo cobro).
 */
export function evaluarEnvioUnDiaAntes(diasCobroConfig, referenciaDate = new Date()) {
  const diasCobro = normalizarDiasCobro(diasCobroConfig);
  const diasEfectivos = diasCobro.length ? diasCobro : DIAS_COBRO_DEFAULT;
  const hoyStr = fechaStrEnZona(referenciaDate);
  const mananaStr = sumarDiasAFechaStr(hoyStr, 1);
  const [my, mm, md] = mananaStr.split("-").map(Number);
  const cortesManana = cortesDelMes(diasEfectivos, my, mm);
  const esDiaPrevioACobro = cortesManana.includes(md);
  const periodoObjetivo = esDiaPrevioACobro ? clasificarFecha(mananaStr, diasEfectivos) : null;

  let proximaFechaEnvio = null;
  let proximaFechaCobro = null;
  let proximoPeriodoObjetivo = null;

  for (let offset = 0; offset <= 35; offset++) {
    const envioCandidato = sumarDiasAFechaStr(hoyStr, offset);
    const cobroCandidato = sumarDiasAFechaStr(envioCandidato, 1);
    const [cy, cm, cd] = cobroCandidato.split("-").map(Number);
    const cortes = cortesDelMes(diasEfectivos, cy, cm);
    if (cortes.includes(cd)) {
      proximaFechaEnvio = envioCandidato;
      proximaFechaCobro = cobroCandidato;
      proximoPeriodoObjetivo = clasificarFecha(cobroCandidato, diasEfectivos);
      break;
    }
  }

  return {
    diasCobro: diasEfectivos,
    hoyStr,
    mananaStr,
    esDiaPrevioACobro,
    fechaCobro: esDiaPrevioACobro ? mananaStr : null,
    periodoObjetivo,
    proximaFechaEnvio,
    proximaFechaCobro,
    proximoPeriodoObjetivo,
  };
}

// Operación inversa de clasificarFecha: dado un periodo { year, month,
// quincena }, devuelve el rango real de fechas que cubre — que puede
// empezar en el mes ANTERIOR cuando quincena es "Q1" (ver la nota al
// principio del archivo).
export function rangoFechasQuincenaConfigurado(year, month, quincena, diasCobroConfig) {
  const diasCobro = normalizarDiasCobro(diasCobroConfig);
  const cortes = cortesDelMes(diasCobro, year, month);
  const num = parseInt(quincena.replace("Q", ""), 10);

  if (num === 1) {
    const mesAnterior = month === 1 ? 12 : month - 1;
    const yearAnterior = month === 1 ? year - 1 : year;
    const cortesMesAnterior = cortesDelMes(diasCobro, yearAnterior, mesAnterior);
    const inicioDia = cortesMesAnterior[cortesMesAnterior.length - 1];
    const finDia = cortes[0] - 1;
    return {
      fechaInicio: `${yearAnterior}-${pad2(mesAnterior)}-${pad2(inicioDia)}`,
      fechaFin: `${year}-${pad2(month)}-${pad2(finDia)}`,
    };
  }

  const inicioDia = cortes[num - 2];
  const finDia = (cortes[num - 1] ?? cortes[cortes.length - 1]) - 1;
  return {
    fechaInicio: `${year}-${pad2(month)}-${pad2(inicioDia)}`,
    fechaFin: `${year}-${pad2(month)}-${pad2(finDia)}`,
  };
}

// Dado un periodo { year, month, quincena }, devuelve el periodo siguiente
// (o anterior, si dir=-1), respetando cuántas quincenas tiene cada mes según
// la configuración.
export function periodoAdyacenteConfigurado({ year, month, quincena }, diasCobroConfig, dir = 1) {
  const total = cantidadQuincenas(diasCobroConfig);
  const num = parseInt(quincena.replace("Q", ""), 10);
  if (dir > 0) {
    if (num < total) return { year, month, quincena: `Q${num + 1}` };
    let m = month + 1;
    let y = year;
    if (m > 12) {
      m = 1;
      y += 1;
    }
    return { year: y, month: m, quincena: "Q1" };
  } else {
    if (num > 1) return { year, month, quincena: `Q${num - 1}` };
    let m = month - 1;
    let y = year;
    if (m < 1) {
      m = 12;
      y -= 1;
    }
    return { year: y, month: m, quincena: `Q${total}` };
  }
}
