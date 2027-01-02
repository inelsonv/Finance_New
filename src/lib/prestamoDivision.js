import { clasificarFecha, periodoActualConfigurado } from "./quincenaConfig";
import { calcularSaldoPendientePrestamo, evaluarSaldoPrestamo } from "./cuentasSaldo";
import { esMicrocreditoPrestamo } from "./endeudamiento";
import {
  esMovimientoPagoPrestamo,
  movimientoPerteneceAPrestamo,
  extraerMesCuotaCubiertaEnDescripcion,
} from "./prestamoEstado";

// Utilidades para la división de cuotas de préstamos entre quincenas (Q1 y Q2)
// con soporte para diversos escenarios: Anual, Semestral, Trimestral y Personalizado,
// además del motor unificado de programación de cuotas de préstamos por quincena.

export const ESCENARIOS_DIVISION = [
  { id: "anual", label: "Anual", descripcion: "Todo el año (los 12 meses)", icon: "📅" },
  { id: "semestral", label: "Semestral", descripcion: "Por semestres (1er o 2do semestre)", icon: "🌓" },
  { id: "trimestral", label: "Trimestral", descripcion: "Por trimestres (T1, T2, T3, T4)", icon: "📊" },
  { id: "personalizado", label: "Meses específicos", descripcion: "Elegir meses individualmente", icon: "🗓️" },
];

export const NOMBRES_MESES_CORTOS = [
  "Ene", "Feb", "Mar", "Abr", "May", "Jun",
  "Jul", "Ago", "Sep", "Oct", "Nov", "Dic",
];

export const TRIMESTRES_INFO = [
  { id: 1, label: "T1", nombre: "1er Trimestre", mesesTexto: "Ene - Mar", meses: [1, 2, 3] },
  { id: 2, label: "T2", nombre: "2do Trimestre", mesesTexto: "Abr - Jun", meses: [4, 5, 6] },
  { id: 3, label: "T3", nombre: "3er Trimestre", mesesTexto: "Jul - Sep", meses: [7, 8, 9] },
  { id: 4, label: "T4", nombre: "4to Trimestre", mesesTexto: "Oct - Dic", meses: [10, 11, 12] },
];

export const SEMESTRES_INFO = [
  { id: 1, label: "S1", nombre: "1er Semestre", mesesTexto: "Enero a Junio", meses: [1, 2, 3, 4, 5, 6] },
  { id: 2, label: "S2", nombre: "2do Semestre", mesesTexto: "Julio a Diciembre", meses: [7, 8, 9, 10, 11, 12] },
];

/**
 * Determina si un préstamo tiene activa la división de cuota en un mes específico.
 * Solo aplica a préstamos con frecuencia "Mensual" (nunca "Quincenal").
 */
export const MODOS_ANIO_DIVISION = [
  { id: "todos", label: "Todos los años", desc: "Aplica en 2026, 2027 y años futuros" },
  { id: "a_partir_de", label: "A partir del 2do año", desc: "Dejar este año igual y variar en el segundo año (ej. desde 2027)" },
  { id: "especifico", label: "Solo en un año específico", desc: "Aplica únicamente en el año elegido del presupuesto" },
];

export function esCuotaDivididaEnMes(prestamo, mes, anio) {
  if (!prestamo || !prestamo.dividirEnQuincenas) return false;
  if (prestamo.frecuenciaCuota && prestamo.frecuenciaCuota !== "Mensual") return false;

  const numMes = Number(mes);
  if (!numMes || numMes < 1 || numMes > 12) return false;

  if (anio != null) {
    const numAnio = Number(anio);
    const modoAnio = prestamo.modoAnioDivision || "todos";
    const anioObj = Number(prestamo.anioDivision) || 2027;

    if (modoAnio === "a_partir_de" && numAnio < anioObj) {
      return false;
    }
    if (modoAnio === "especifico" && numAnio !== anioObj) {
      return false;
    }
  }

  const escenario = prestamo.escenarioDivision || "anual";

  if (escenario === "anual") {
    return true;
  }

  if (escenario === "semestral") {
    const semestreActual = numMes <= 6 ? 1 : 2;
    const semestres = Array.isArray(prestamo.semestresDivision) && prestamo.semestresDivision.length > 0
      ? prestamo.semestresDivision
      : [1];
    return semestres.includes(semestreActual);
  }

  if (escenario === "trimestral") {
    const trimestreActual = Math.ceil(numMes / 3);
    const trimestres = Array.isArray(prestamo.trimestresDivision) && prestamo.trimestresDivision.length > 0
      ? prestamo.trimestresDivision
      : [1];
    return trimestres.includes(trimestreActual);
  }

  if (escenario === "personalizado") {
    const meses = Array.isArray(prestamo.mesesDivision) ? prestamo.mesesDivision : [];
    return meses.includes(numMes);
  }

  return true;
}

export function obtenerMontosQuincenaPrestamo(prestamo, mes, anio) {
  const cuotaTotal = Number(prestamo?.cuota) || 0;
  const dividida = esCuotaDivididaEnMes(prestamo, mes, anio);

  if (!dividida) {
    return {
      dividida: false,
      q1: cuotaTotal,
      q2: 0,
      total: cuotaTotal,
    };
  }

  const q1 = prestamo.cuotaQ1 != null ? Number(prestamo.cuotaQ1) : Math.round(cuotaTotal / 2);
  const q2 = prestamo.cuotaQ2 != null ? Number(prestamo.cuotaQ2) : cuotaTotal - q1;

  return {
    dividida: true,
    q1,
    q2,
    total: cuotaTotal,
  };
}

export function describirEscenarioDivision(prestamo) {
  if (!prestamo || !prestamo.dividirEnQuincenas) return "No dividida";

  let sufijoAnio = "";
  if (prestamo.modoAnioDivision === "a_partir_de") {
    sufijoAnio = ` · desde ${prestamo.anioDivision || 2027}`;
  } else if (prestamo.modoAnioDivision === "especifico") {
    sufijoAnio = ` · en ${prestamo.anioDivision || 2027}`;
  }

  const escenario = prestamo.escenarioDivision || "anual";

  if (escenario === "anual") {
    return `Anual (Todo el año · 12 meses${sufijoAnio})`;
  }

  if (escenario === "semestral") {
    const sem = Array.isArray(prestamo.semestresDivision) && prestamo.semestresDivision.length > 0
      ? prestamo.semestresDivision
      : [1];
    if (sem.length === 2) return `Semestral (Ambos semestres${sufijoAnio})`;
    if (sem.includes(1)) return `Semestral (1er Semestre · Ene a Jun${sufijoAnio})`;
    if (sem.includes(2)) return `Semestral (2do Semestre · Jul a Dic${sufijoAnio})`;
  }

  if (escenario === "trimestral") {
    const tri = Array.isArray(prestamo.trimestresDivision) && prestamo.trimestresDivision.length > 0
      ? prestamo.trimestresDivision
      : [1];
    if (tri.length === 4) return `Trimestral (Todo el año · 4 trimestres${sufijoAnio})`;
    return `Trimestral (${tri.map((t) => `T${t}`).join(", ")}${sufijoAnio})`;
  }

  if (escenario === "personalizado") {
    const meses = Array.isArray(prestamo.mesesDivision) ? prestamo.mesesDivision : [];
    if (meses.length === 0) return `Personalizado (Sin meses${sufijoAnio})`;
    if (meses.length === 12) return `Personalizado (Todos los meses${sufijoAnio})`;
    return `Meses específicos (${meses.length} de 12${sufijoAnio})`;
  }

  return `Anual${sufijoAnio}`;
}

export function contarMesesDivision(prestamo) {
  if (!prestamo || !prestamo.dividirEnQuincenas) return 0;
  let count = 0;
  for (let m = 1; m <= 12; m++) {
    if (esCuotaDivididaEnMes(prestamo, m)) count++;
  }
  return count;
}

/**
 * Ajusta un día del mes (1-31) al último día real del mes/año dado (ej. 30 en febrero → 28 o 29).
 */
export function ajustarDiaAlMes(year, month, day) {
  const maxDia = new Date(Number(year), Number(month), 0).getDate();
  const d = Math.max(1, Math.min(Number(day) || 1, 31));
  return Math.min(d, maxDia);
}

function round2(val) {
  return Math.round((Number(val) || 0) * 100) / 100;
}

function pad2(n) {
  return String(n).padStart(2, "0");
}

function fechaYmdEnMes(year, month, day) {
  const d = ajustarDiaAlMes(year, month, day);
  return `${Number(year)}-${pad2(Number(month))}-${pad2(d)}`;
}

export function indicePeriodoQ(year, month, quincena) {
  return Number(year) * 24 + (Number(month) - 1) * 2 + (quincena === "Q2" ? 1 : 0);
}

export function compararPeriodosQuincena(a, b) {
  if (!a || !b) return 0;
  return indicePeriodoQ(a.year, a.month, a.quincena) - indicePeriodoQ(b.year, b.month, b.quincena);
}

export function obtenerDiasPagoPrestamo(prestamo) {
  if (!prestamo) return [];
  if (Array.isArray(prestamo.diasPago) && prestamo.diasPago.length > 0) {
    const clean = [
      ...new Set(
        prestamo.diasPago
          .map((d) => parseInt(d, 10))
          .filter((d) => Number.isInteger(d) && d >= 1 && d <= 31)
      ),
    ].sort((a, b) => a - b);
    if (clean.length > 0) return clean;
  }
  const legacyDia = parseInt(prestamo.diaPago, 10);
  if (Number.isInteger(legacyDia) && legacyDia >= 1 && legacyDia <= 31) {
    return [legacyDia];
  }
  return [];
}

/**
 * Determina si una fecha (YYYY-MM-DD) coincide con el día programado de vencimiento
 * de un préstamo (por ejemplo, un pago hecho el 30 de enero para una cuota que vence el 30).
 */
export function fechaCoincideConDiaPagoPrestamo(fechaMov, prestamo) {
  if (!fechaMov || !prestamo) return false;
  const parts = String(fechaMov).slice(0, 10).split("-").map(Number);
  if (parts.length < 3 || !parts[0] || !parts[1] || !parts[2]) return false;
  const [my, mm, md] = parts;

  if (prestamo.frecuenciaCuota === "Quincenal") {
    return true;
  }
  if (prestamo.frecuenciaCuota === "Fecha límite") {
    return String(prestamo.fechaLimite || "").slice(0, 10) === String(fechaMov).slice(0, 10);
  }
  if (prestamo.frecuenciaCuota === "Personalizado") {
    const overrides = prestamo.cuotasPersonalizadasOverrides || {};
    return (prestamo.cuotasPersonalizadas || []).some((c) => {
      if (!c || !c.fecha) return false;
      const f = typeof overrides[c.fecha] === "string" && overrides[c.fecha] ? overrides[c.fecha] : c.fecha;
      return String(f).slice(0, 10) === String(fechaMov).slice(0, 10);
    });
  }

  const dias = obtenerDiasPagoPrestamo(prestamo);
  if (dias.length > 0) {
    return dias.some((d) => ajustarDiaAlMes(my, mm, d) === md);
  }
  return false;
}

/**
 * Determina si un movimiento de pago de préstamo pertenece a (year, month, quincena).
 * 1) Prioridad absoluta al enlace explícito (`origenChecklist.periodoKey`), nunca la fecha.
 * 2) Si no está enlazado pero la fecha coincide con el día de pago del préstamo (ej. día 30),
 *    usa el mes calendario del pago (Q1 si día <= 15, Q2 si día > 15; o corte Q1 en quincenal),
 *    evitando que un pago del 30 de enero caiga en febrero Q1.
 * 3) Fallback: `clasificarFecha(fechaMov, diasCobro)`.
 */
export function movimientoPerteneceAPeriodoPrestamo(mov, year, month, quincena, diasCobro = [15, 30], prestamo = null) {
  if (!mov) return false;
  const targetKey = `${Number(year)}-${Number(month)}-${quincena}`;
  if (mov.origenChecklist && typeof mov.origenChecklist.periodoKey === "string" && mov.origenChecklist.periodoKey) {
    return mov.origenChecklist.periodoKey === targetKey;
  }
  const fechaMov = String(mov.date || mov.fecha || "").slice(0, 10);
  if (!fechaMov) return false;
  if (prestamo && fechaCoincideConDiaPagoPrestamo(fechaMov, prestamo)) {
    const parts = fechaMov.split("-").map(Number);
    if (parts.length >= 3 && parts[0] && parts[1] && parts[2]) {
      const [my, mm, md] = parts;
      let movQ;
      if (prestamo.frecuenciaCuota === "Quincenal") {
        const dias = obtenerDiasPagoPrestamo(prestamo);
        const corteQ1 = dias.length >= 2 ? dias[0] : 15;
        movQ = md <= corteQ1 ? "Q1" : "Q2";
      } else {
        movQ = md <= 15 ? "Q1" : "Q2";
      }
      return my === Number(year) && mm === Number(month) && movQ === quincena;
    }
  }
  const info = clasificarFecha(fechaMov, diasCobro);
  return Boolean(
    info &&
    info.year === Number(year) &&
    info.month === Number(month) &&
    info.quincena === quincena
  );
}

export function obtenerPagosCuotasPrestamo(prestamo, movimientos = []) {
  if (!prestamo) {
    return { pagosCuota: [], count: 0, totalPagadoCuotas: 0, totalPagadoTodos: 0 };
  }
  const pagosCuota = [];
  let totalPagadoCuotas = 0;
  let totalPagadoTodos = 0;
  for (const m of movimientos || []) {
    if (!m || (m.category !== "Pago de préstamo" && m.type !== "Pago de préstamo")) continue;
    const coincide =
      m.prestamoId === prestamo.id ||
      (m.prestamoNumero && prestamo.numero && String(m.prestamoNumero) === String(prestamo.numero));
    if (!coincide) continue;
    const am = Number(m.amount) || 0;
    if (am <= 0) continue;
    totalPagadoTodos += am;
    if (m.esAbonoCapital !== true) {
      pagosCuota.push(m);
      totalPagadoCuotas += am;
    }
  }
  return {
    pagosCuota,
    count: pagosCuota.length,
    totalPagadoCuotas: round2(totalPagadoCuotas),
    totalPagadoTodos: round2(totalPagadoTodos),
  };
}

export function obtenerTotalCuotasPrestamo(prestamo) {
  if (!prestamo) return null;
  if (prestamo.frecuenciaCuota === "Fecha límite") return 1;
  if (prestamo.frecuenciaCuota === "Personalizado") {
    const validas = (prestamo.cuotasPersonalizadas || []).filter((c) => c && c.fecha).length;
    if (validas > 0) return validas;
  }
  if (prestamo.cantidadCuotas != null && Number(prestamo.cantidadCuotas) > 0) {
    return Math.round(Number(prestamo.cantidadCuotas));
  }
  if (prestamo.plazo != null && Number(prestamo.plazo) > 0) {
    const plazoNum = Number(prestamo.plazo);
    const unidad = prestamo.plazoUnidad || "meses";
    if (prestamo.frecuenciaCuota === "Quincenal") {
      if (unidad === "años") return Math.round(plazoNum * 24);
      if (unidad === "quincenas") return Math.round(plazoNum);
      return Math.round(plazoNum * 2);
    }
    return unidad === "años" ? Math.round(plazoNum * 12) : Math.round(plazoNum);
  }
  return null;
}

/**
 * Primer pago explícito (`fechaPrimerPago`, opcional) de un préstamo Mensual o Quincenal.
 * Devuelve null si está vacío o es inválido: en ese caso rige el cálculo por `fechaInicio`.
 */
export function obtenerPrimerPagoPrestamo(prestamo) {
  const frecuencia = prestamo?.frecuenciaCuota || "Mensual";
  if (frecuencia !== "Mensual" && frecuencia !== "Quincenal") return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(prestamo?.fechaPrimerPago || "").trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day !== ajustarDiaAlMes(year, month, day)) return null;
  const dias = obtenerDiasPagoPrestamo(prestamo);
  const corteQ1 = frecuencia === "Quincenal" && dias.length >= 2 ? dias[0] : 15;
  return { year, month, day, quincena: day <= corteQ1 ? "Q1" : "Q2", fecha: match[0] };
}

// Posición de una cuota en el calendario: quincenas corridas si es Quincenal, meses corridos si es Mensual.
function indiceCuotaCalendario(prestamo, year, month, quincena) {
  const idx = indicePeriodoQ(year, month, quincena);
  return prestamo.frecuenciaCuota === "Quincenal" ? idx : Math.floor(idx / 2);
}

/**
 * Con `fechaPrimerPago`, el calendario es fijo: empieza en esa fecha y tiene exactamente
 * el total de cuotas del préstamo. Sin ella, no impone ningún límite.
 */
export function cuotaDentroDeCalendarioPrestamo(prestamo, year, month, quincena) {
  const primer = obtenerPrimerPagoPrestamo(prestamo);
  if (!primer) return true;
  const offset =
    indiceCuotaCalendario(prestamo, year, month, quincena) -
    indiceCuotaCalendario(prestamo, primer.year, primer.month, primer.quincena);
  const total = obtenerTotalCuotasPrestamo(prestamo);
  return offset >= 0 && (total == null || offset < total);
}

// Origen de una cuota movida: "M-AAAA" (mensual) o "M-AAAA-Qn" (quincenal).
function parsearOrigenCuota(origenKey) {
  const match = /^(\d{1,2})-(\d{4})(?:-(Q[12]))?$/.exec(String(origenKey || ""));
  return match ? { year: Number(match[2]), month: Number(match[1]), quincena: match[3] || "Q1" } : null;
}

/**
 * Solo para préstamos con `fechaPrimerPago`: indica si la cuota existe en el calendario y sigue
 * vigente (pendiente o pagada en su lugar). Cada pago cuenta para su cuota de origen aunque se haya
 * movido; los pagos sin cuota propia (ej. adelantados) descuentan las últimas cuotas pendientes.
 */
function cuotaVigenteEnCalendario(prestamo, year, month, quincena, pagosCuota, diasCobro) {
  if (!cuotaDentroDeCalendarioPrestamo(prestamo, year, month, quincena)) return false;
  const total = obtenerTotalCuotasPrestamo(prestamo);
  if (total == null) return true;

  const primer = obtenerPrimerPagoPrestamo(prestamo);
  const inicio = indiceCuotaCalendario(prestamo, primer.year, primer.month, primer.quincena);
  const fin = inicio + total;
  const objetivo = indiceCuotaCalendario(prestamo, year, month, quincena);
  const montoCuota = Number(prestamo.cuota) || 0;

  const abonadoPorCuota = new Map();
  let pagosSueltos = 0;
  for (const mv of pagosCuota) {
    const itemKey = String(mv.origenChecklist?.itemKey || "");
    const origen = itemKey.includes("-mov-") ? parsearOrigenCuota(itemKey.split("-mov-").pop()) : null;
    let idx = null;
    if (origen) {
      idx = indiceCuotaCalendario(prestamo, origen.year, origen.month, origen.quincena);
    } else {
      const pIdx = indicePeriodoDeMovimientoPrestamo(mv, diasCobro, prestamo);
      if (pIdx !== null) idx = prestamo.frecuenciaCuota === "Quincenal" ? pIdx : Math.floor(pIdx / 2);
    }
    const abonado = abonadoPorCuota.get(idx) || 0;
    if (idx === null || idx < inicio || idx >= fin || abonado >= montoCuota - 0.01) {
      pagosSueltos += 1;
    } else {
      abonadoPorCuota.set(idx, abonado + (Number(mv.amount ?? mv.monto) || 0));
    }
  }
  if (abonadoPorCuota.has(objetivo)) return true;

  let pendientesDespues = 0;
  for (let idx = objetivo + 1; idx < fin; idx++) {
    if (!abonadoPorCuota.has(idx)) pendientesDespues += 1;
  }
  return pendientesDespues >= pagosSueltos;
}

function indicePeriodoDeMovimientoPrestamo(mv, diasCobro, prestamo) {
  if (!mv) return null;
  if (mv.origenChecklist && typeof mv.origenChecklist.periodoKey === "string") {
    const match = mv.origenChecklist.periodoKey.match(/^(\d{4})-(\d{1,2})-(Q[12])$/);
    if (match) return indicePeriodoQ(Number(match[1]), Number(match[2]), match[3]);
  }
  const fechaMov = String(mv.date || mv.fecha || "").slice(0, 10);
  if (!fechaMov) return null;
  if (prestamo && fechaCoincideConDiaPagoPrestamo(fechaMov, prestamo)) {
    const parts = fechaMov.split("-").map(Number);
    if (parts.length >= 3 && parts[0] && parts[1] && parts[2]) {
      let movQ;
      if (prestamo.frecuenciaCuota === "Quincenal") {
        const dias = obtenerDiasPagoPrestamo(prestamo);
        const corteQ1 = dias.length >= 2 ? dias[0] : 15;
        movQ = parts[2] <= corteQ1 ? "Q1" : "Q2";
      } else {
        movQ = parts[2] <= 15 ? "Q1" : "Q2";
      }
      return indicePeriodoQ(parts[0], parts[1], movQ);
    }
  }
  const info = clasificarFecha(fechaMov, diasCobro);
  return info ? indicePeriodoQ(info.year, info.month, info.quincena) : null;
}

/**
 * Verifica si la cuota regular del mes (y, m) ya fue cubierta en OTRO período mediante un
 * pago cuya descripción indica explícitamente ese mes (ej. "movida de enero" pagada en diciembre).
 * Nunca oculta cuotas movidas de otros meses (ej. `-mov-12-2026`).
 */
function cuotaMensualYaCubiertaEnOtroPeriodo(prestamo, movimientos, y, m, quincena, diasCobro) {
  for (const mv of movimientos || []) {
    if (!esMovimientoPagoPrestamo(mv)) continue;
    if (mv.esAbonoCapital === true) continue;
    if (!movimientoPerteneceAPrestamo(mv, prestamo)) continue;
    const refMes = extraerMesCuotaCubiertaEnDescripcion(mv);
    if (!refMes || refMes.year !== y || refMes.month !== m) continue;
    // Si el pago ya está enlazado a una cuota movida de otro mes, no cubre la regular de este mes
    const origKey = String(mv.origenChecklist?.itemKey || "");
    if (origKey && origKey.includes("-mov-") && !origKey.endsWith(`-mov-${m}-${y}`)) continue;
    // Si el pago pertenece a esta misma quincena, se emparejará directamente aquí (como pagado)
    if (movimientoPerteneceAPeriodoPrestamo(mv, y, m, quincena, diasCobro, prestamo)) continue;
    return true;
  }
  return false;
}

/**
 * Determina si un préstamo con frecuencia "Quincenal" tiene una cuota activa
 * en (year, month, quincena). Cada quincena activa corresponde a exactamente
 * 1 pago de `prestamo.cuota` (nunca se combina con `dividirEnQuincenas`).
 * Respeta `cantidadCuotas` descontando pagos reales registrados, sin ocultar
 * préstamos activos solo porque su `fechaInicio` sea anterior.
 */
export function estaPrestamoQuincenalActivoEnPeriodo(prestamo, year, month, quincena, opciones = {}) {
  if (!prestamo || prestamo.frecuenciaCuota !== "Quincenal") return false;
  if (!(Number(prestamo.cuota) > 0)) return false;

  const y = Number(year);
  const m = Number(month);
  if (!y || !m) return false;
  const targetIdx = indicePeriodoQ(y, m, quincena);

  const diasCobro = opciones.diasCobro || [15, 30];
  const hoyP = opciones.periodoHoy !== undefined ? opciones.periodoHoy : periodoActualConfigurado(diasCobro);
  const hoyIdx = hoyP ? indicePeriodoQ(hoyP.year, hoyP.month, hoyP.quincena) : null;

  if (obtenerPrimerPagoPrestamo(prestamo)) {
    if (!cuotaDentroDeCalendarioPrestamo(prestamo, y, m, quincena)) return false;
    if (hoyIdx !== null && targetIdx < hoyIdx) return true;
    const pagos = obtenerPagosCuotasPrestamo(prestamo, opciones.movimientos || []).pagosCuota;
    return cuotaVigenteEnCalendario(prestamo, y, m, quincena, pagos, diasCobro);
  }

  const totalCuotas = obtenerTotalCuotasPrestamo(prestamo);

  let startIdx = null;
  if (prestamo.fechaInicio && typeof prestamo.fechaInicio === "string") {
    const parts = prestamo.fechaInicio.split("-").map(Number);
    if (parts.length >= 2 && parts[0] && parts[1]) {
      const [sy, sm, sd] = parts;
      const startQIdx = sd && sd >= 16 ? 1 : 0;
      startIdx = sy * 24 + (sm - 1) * 2 + startQIdx;
    }
  }

  // Quincenas pasadas: conservar comportamiento histórico exacto por calendario
  if (hoyIdx !== null && targetIdx < hoyIdx) {
    if (startIdx != null) {
      const offset = targetIdx - startIdx;
      if (offset < 0) return false;
      if (totalCuotas != null && offset >= totalCuotas) return false;
    }
    return true;
  }

  // Periodo actual o futuro
  if (startIdx != null && targetIdx < startIdx) return false;

  const movimientos = opciones.movimientos;
  const { pagosCuota } = Array.isArray(movimientos)
    ? obtenerPagosCuotasPrestamo(prestamo, movimientos)
    : { pagosCuota: [] };
  const cuotasPagadas = pagosCuota.length;

  const periodIndicesPagados = new Set();
  for (const mv of pagosCuota) {
    const pIdx = indicePeriodoDeMovimientoPrestamo(mv, diasCobro, prestamo);
    if (pIdx !== null) periodIndicesPagados.add(pIdx);
  }

  if (periodIndicesPagados.has(targetIdx)) {
    return true;
  }

  if (totalCuotas != null && cuotasPagadas >= totalCuotas) {
    return false;
  }

  if (totalCuotas == null) {
    return true;
  }

  const restantes = Math.max(0, totalCuotas - cuotasPagadas);
  if (restantes <= 0) return false;

  const firstCandidate = hoyIdx !== null ? Math.max(startIdx ?? hoyIdx, hoyIdx) : (startIdx ?? targetIdx);
  if (targetIdx < firstCandidate) return false;

  let pagadosEnRango = 0;
  for (const pIdx of periodIndicesPagados) {
    if (pIdx >= firstCandidate && pIdx < targetIdx) pagadosEnRango += 1;
  }
  const unpaidBeforeTarget = (targetIdx - firstCandidate) - pagadosEnRango;
  return unpaidBeforeTarget >= 0 && unpaidBeforeTarget < restantes;
}

/**
 * Devuelve el día real de pago en (year, month, quincena) para un préstamo quincenal,
 * usando diasPago ordenados (ej. [15, 30] → 15 en Q1, 30 en Q2) y ajustando al último día real del mes.
 */
export function obtenerDiaPagoQuincenalEnMes(prestamo, year, month, quincena) {
  const primer = obtenerPrimerPagoPrestamo(prestamo);
  if (primer && primer.year === Number(year) && primer.month === Number(month) && primer.quincena === quincena) {
    return primer.day;
  }
  const dias = obtenerDiasPagoPrestamo(prestamo);
  const rawDia = quincena === "Q2" ? (dias[1] ?? dias[0] ?? 30) : (dias[0] ?? 15);
  return ajustarDiaAlMes(year, month, rawDia);
}

/**
 * Determina quincena y día efectivo para un préstamo mensual no dividido.
 * - Si es periodo actual/futuro y tiene `diasPago`: días 1–15 → Q1, días 16–31 → Q2.
 * - Si no tiene `diasPago` (o en periodos pasados): conserva la regla histórica de la app
 *   basada en `fechaInicio` (día >= 15 → Q2, < 15 → Q1), sin duplicar, marcando `diaSinRegistrar`
 *   cuando falta `diasPago`.
 */
export function obtenerQuincenaMensualPrestamo(prestamo, year, month, { esPasado = false } = {}) {
  const primer = obtenerPrimerPagoPrestamo(prestamo);
  if (primer && primer.year === Number(year) && primer.month === Number(month)) {
    return { quincena: primer.quincena, dia: primer.day, diaSinRegistrar: false, notaDiaPago: null };
  }
  const diasRegistrados = obtenerDiasPagoPrestamo(prestamo);
  const tieneDiaRegistrado = diasRegistrados.length > 0;

  if (!esPasado && tieneDiaRegistrado) {
    const rawDia = diasRegistrados[0];
    return {
      quincena: rawDia <= 15 ? "Q1" : "Q2",
      dia: ajustarDiaAlMes(year, month, rawDia),
      diaSinRegistrar: false,
      notaDiaPago: null,
    };
  }

  let sd = null;
  if (prestamo?.fechaInicio && typeof prestamo.fechaInicio === "string") {
    const parts = prestamo.fechaInicio.split("-").map(Number);
    if (parts.length >= 3 && Number.isFinite(parts[2])) sd = parts[2];
  }
  const quincenaHistorica = sd && sd >= 15 ? "Q2" : "Q1";
  return {
    quincena: quincenaHistorica,
    dia: ajustarDiaAlMes(year, month, sd || 1),
    diaSinRegistrar: !esPasado && !tieneDiaRegistrado,
    notaDiaPago: !esPasado && !tieneDiaRegistrado ? "día sin registrar" : null,
  };
}

/**
 * Motor unificado que devuelve las cuotas programadas/presupuestadas de un préstamo
 * en una quincena específica (year, month, quincena).
 * Reutilizado por Checklist, Presupuesto Anual, Resumen de Quincena, Reporte y Estrategia.
 */
export function resolverCuotasPrestamoEnPeriodo(
  prestamo,
  {
    year,
    month,
    quincena,
    movimientos = [],
    diasCobro = [15, 30],
    overridesLocales = null,
    periodoHoy = undefined,
  } = {}
) {
  if (!prestamo || esMicrocreditoPrestamo(prestamo)) return [];
  if (prestamo.estado !== "Activo" && prestamo.estado !== "En mora") return [];

  const y = Number(year);
  const m = Number(month);
  if (!y || !m || (quincena !== "Q1" && quincena !== "Q2")) return [];

  const hoyP = periodoHoy !== undefined ? periodoHoy : periodoActualConfigurado(diasCobro);
  const esPasado = Boolean(hoyP && compararPeriodosQuincena({ year: y, month: m, quincena }, hoyP) < 0);

  const baseKey = `prestamo-${prestamo.id}`;
  const ovKey = `${y}-${m}-${quincena}`;

  // 1. Override manual explícito en Presupuesto Anual (`presupuestoOverrides`)
  if (
    prestamo.presupuestoOverrides &&
    Object.prototype.hasOwnProperty.call(prestamo.presupuestoOverrides, ovKey)
  ) {
    const ovMonto = Number(prestamo.presupuestoOverrides[ovKey]);
    if (Number.isFinite(ovMonto) && ovMonto > 0) {
      const keyOv =
        prestamo.frecuenciaCuota === "Quincenal" || esCuotaDivididaEnMes(prestamo, m, y)
          ? `prestamo-${prestamo.id}-${quincena}`
          : baseKey;
      return [
        {
          key: keyOv,
          monto: round2(ovMonto),
          fechaCuota: null,
          diaCuota: null,
          diaSinRegistrar: false,
          notaDiaPago: null,
          esPresupuestoOverride: true,
          esCuotaDividida: esCuotaDivididaEnMes(prestamo, m, y),
          quincenaParte: esCuotaDivididaEnMes(prestamo, m, y) ? quincena : null,
          esCuotaQuincenal: prestamo.frecuenciaCuota === "Quincenal",
          cuotaPersonalizada: false,
          origenKey: null,
          tieneOverride: false,
        },
      ];
    }
    return [];
  }

  const { pagosCuota, totalPagadoTodos } = obtenerPagosCuotasPrestamo(prestamo, movimientos);
  const evalSaldo = evaluarSaldoPrestamo(prestamo, totalPagadoTodos);
  const saldoPendienteNum =
    evalSaldo.saldo !== null ? evalSaldo.saldo : calcularSaldoPendientePrestamo(prestamo, totalPagadoTodos);

  // Solo omitir por saldo en 0 cuando existe saldo registrado/calculado en 0 Y hubo pagos reales
  // (nunca cuando el saldo está vacío / sin registrar).
  if (!esPasado && evalSaldo.saldo !== null && evalSaldo.saldo <= 0.01 && totalPagadoTodos > 0.005) {
    return [];
  }

  const totalCuotas = obtenerTotalCuotasPrestamo(prestamo);
  const primerPago = obtenerPrimerPagoPrestamo(prestamo);

  // 2. Personalizado (fechas específicas)
  if (prestamo.frecuenciaCuota === "Personalizado") {
    if (!esPasado && totalCuotas != null && pagosCuota.length >= totalCuotas) {
      return [];
    }
    const rowsValidas = (prestamo.cuotasPersonalizadas || []).filter(
      (c) => c && typeof c.fecha === "string" && c.fecha
    );
    if (rowsValidas.length === 0) return [];

    const sinMontoCount = rowsValidas.filter((c) => !(Number(c.monto) > 0)).length;
    const sumExplicit = rowsValidas.reduce((s, c) => s + (Number(c.monto) > 0 ? Number(c.monto) : 0), 0);
    const montoFallback =
      sinMontoCount > 0
        ? Math.max(saldoPendienteNum - Math.max(sumExplicit - totalPagadoTodos, 0), 0) / sinMontoCount
        : 0;

    const overridesPers = {
      ...(prestamo.cuotasPersonalizadasOverrides || {}),
      ...(overridesLocales?.[prestamo.id]?.personalizadas || {}),
    };

    const out = [];
    rowsValidas.forEach((c, idx) => {
      const fechaOverride = overridesPers[c.fecha];
      const fechaEfectiva = typeof fechaOverride === "string" && fechaOverride ? fechaOverride : c.fecha;
      const parts = String(fechaEfectiva).split("-").map(Number);
      if (parts.length < 2 || isNaN(parts[0]) || isNaN(parts[1])) return;
      const [cy, cm, cd] = parts;
      const qFecha = esPasado ? (cd && cd >= 15 ? "Q2" : "Q1") : (cd && cd <= 15 ? "Q1" : "Q2");
      if (cy !== y || cm !== m || qFecha !== quincena) return;

      const montoRow = Number(c.monto) > 0 ? Number(c.monto) : round2(montoFallback);
      if (!(montoRow > 0)) return;
      const key = rowsValidas.length > 1 ? `prestamo-${prestamo.id}-c${idx}-${c.fecha}` : baseKey;
      out.push({
        key,
        monto: round2(montoRow),
        fechaCuota: fechaEfectiva,
        diaCuota: cd || 1,
        diaSinRegistrar: false,
        notaDiaPago: null,
        esPresupuestoOverride: false,
        esCuotaDividida: false,
        quincenaParte: null,
        esCuotaQuincenal: false,
        cuotaPersonalizada: true,
        origenKey: c.fecha,
        tieneOverride: Boolean(fechaOverride),
      });
    });
    return out;
  }

  // 3. Pago único ("Fecha límite")
  if (prestamo.frecuenciaCuota === "Fecha límite") {
    if (!prestamo.fechaLimite || typeof prestamo.fechaLimite !== "string") return [];
    const parts = prestamo.fechaLimite.split("-").map(Number);
    if (parts.length < 2 || isNaN(parts[0]) || isNaN(parts[1])) return [];
    const [cy, cm, cd] = parts;
    const qLim = esPasado ? (cd && cd >= 15 ? "Q2" : "Q1") : (cd && cd <= 15 ? "Q1" : "Q2");
    if (cy !== y || cm !== m || qLim !== quincena) return [];

    const montoUnico =
      evalSaldo.saldo !== null && evalSaldo.saldo > 0
        ? evalSaldo.saldo
        : Number(prestamo.montoAPagar) > 0
          ? Math.max(Number(prestamo.montoAPagar) - totalPagadoTodos, 0)
          : Number(prestamo.montoAprobado) > 0
            ? Math.max(Number(prestamo.montoAprobado) - totalPagadoTodos, 0)
            : Number(prestamo.cuota) || 0;

    if (!(montoUnico > 0)) return [];
    return [
      {
        key: baseKey,
        monto: round2(montoUnico),
        fechaCuota: prestamo.fechaLimite,
        diaCuota: cd || 1,
        diaSinRegistrar: false,
        notaDiaPago: null,
        esPresupuestoOverride: false,
        esCuotaDividida: false,
        quincenaParte: null,
        esCuotaQuincenal: false,
        cuotaPersonalizada: false,
        origenKey: null,
        tieneOverride: false,
      },
    ];
  }

  // 4. Quincenal (nunca se combina con dividirEnQuincenas; cuota completa en cada quincena según diasPago)
  if (prestamo.frecuenciaCuota === "Quincenal") {
    const cuotaVal = Number(prestamo.cuota) || 0;
    if (!(cuotaVal > 0)) return [];

    const overridesMensuales = {
      ...(prestamo.quincenaOverrides || {}),
      ...(overridesLocales?.[prestamo.id]?.mensuales || {}),
    };
    const origenKeyQ = `${m}-${y}-${quincena}`;
    const overrideEstaQRaw = overridesMensuales[origenKeyQ];
    const overrideEstaQ = overrideEstaQRaw && typeof overrideEstaQRaw === "object" ? overrideEstaQRaw : null;

    const out = [];
    const activo = estaPrestamoQuincenalActivoEnPeriodo(prestamo, y, m, quincena, {
      movimientos,
      diasCobro,
      periodoHoy: hoyP,
    });
    if (activo && !overrideEstaQ) {
      const diaQ = obtenerDiaPagoQuincenalEnMes(prestamo, y, m, quincena);
      out.push({
        key: `prestamo-${prestamo.id}-${quincena}`,
        monto: round2(cuotaVal),
        fechaCuota: fechaYmdEnMes(y, m, diaQ),
        diaCuota: diaQ,
        diaSinRegistrar: false,
        notaDiaPago: null,
        esPresupuestoOverride: false,
        esCuotaDividida: false,
        quincenaParte: quincena,
        esCuotaQuincenal: true,
        cuotaPersonalizada: false,
        origenKey: origenKeyQ,
        tieneOverride: false,
      });
    }

    // Cuotas movidas manualmente hacia esta quincena
    const sinCuotasRestantesQ = !esPasado && totalCuotas != null && pagosCuota.length >= totalCuotas;
    for (const [oKey, destino] of Object.entries(overridesMensuales)) {
      if (!destino || typeof destino !== "object") continue;
      if (destino.year !== y || destino.month !== m || destino.quincena !== quincena) continue;
      if (primerPago) {
        const origen = parsearOrigenCuota(oKey);
        if (origen && !cuotaVigenteEnCalendario(prestamo, origen.year, origen.month, origen.quincena, pagosCuota, diasCobro)) continue;
      } else if (sinCuotasRestantesQ) {
        const movKey = `prestamo-${prestamo.id}-mov-${oKey}`;
        const tienePagoEnPeriodo = pagosCuota.some(
          (mv) =>
            (mv.origenChecklist?.periodoKey === ovKey && mv.origenChecklist?.itemKey === movKey) ||
            movimientoPerteneceAPeriodoPrestamo(mv, y, m, quincena, diasCobro, prestamo)
        );
        if (!tienePagoEnPeriodo) continue;
      }
      const diaQ = obtenerDiaPagoQuincenalEnMes(prestamo, y, m, quincena);
      out.push({
        key: `prestamo-${prestamo.id}-mov-${oKey}`,
        monto: round2(cuotaVal),
        fechaCuota: destino.fecha || fechaYmdEnMes(y, m, diaQ),
        diaCuota: diaQ,
        diaSinRegistrar: false,
        notaDiaPago: null,
        esPresupuestoOverride: false,
        esCuotaDividida: false,
        quincenaParte: quincena,
        esCuotaQuincenal: true,
        cuotaPersonalizada: false,
        origenKey: oKey,
        tieneOverride: true,
      });
    }

    return out;
  }

  // 5. Mensual (por defecto)
  const cuotaVal = Number(prestamo.cuota) || 0;
  if (!(cuotaVal > 0)) return [];

  let sy = null;
  let sm = null;
  if (prestamo.fechaInicio && typeof prestamo.fechaInicio === "string") {
    const parts = prestamo.fechaInicio.split("-").map(Number);
    if (parts.length >= 2 && parts[0] && parts[1]) {
      sy = parts[0];
      sm = parts[1];
    }
  }

  let activo = false;
  if (primerPago) {
    activo = esPasado
      ? cuotaDentroDeCalendarioPrestamo(prestamo, y, m, quincena)
      : cuotaVigenteEnCalendario(prestamo, y, m, quincena, pagosCuota, diasCobro);
  } else if (esPasado) {
    // Quincena pasada: conservar exactamente la lógica histórica de la app (fechaInicio + plazo)
    const mesesHistoricos =
      prestamo.plazo != null && Number(prestamo.plazo) > 0
        ? prestamo.plazoUnidad === "años"
          ? Number(prestamo.plazo) * 12
          : Number(prestamo.plazo)
        : 0;
    if (sy && sm && mesesHistoricos > 0) {
      const offset = (y - sy) * 12 + (m - sm);
      activo = offset >= 0 && offset < mesesHistoricos;
    }
  } else {
    // Periodo actual o futuro: respetar cantidadCuotas y pagos registrados
    const cuotasPagadas = pagosCuota.length;
    const targetMonthIdx = y * 12 + (m - 1);
    const startMonthIdx = sy && sm ? sy * 12 + (sm - 1) : null;
    const hoyMonthIdx = hoyP ? hoyP.year * 12 + (hoyP.month - 1) : null;

    const monthIndicesPagados = new Set();
    for (const mv of pagosCuota) {
      const pIdx = indicePeriodoDeMovimientoPrestamo(mv, diasCobro, prestamo);
      if (pIdx !== null) monthIndicesPagados.add(Math.floor(pIdx / 2));
    }

    if (monthIndicesPagados.has(targetMonthIdx)) {
      activo = true;
    } else if (totalCuotas != null && cuotasPagadas >= totalCuotas) {
      activo = false;
    } else if (startMonthIdx !== null && targetMonthIdx < startMonthIdx) {
      activo = false;
    } else if (totalCuotas == null) {
      activo = true;
    } else {
      const offsetCalendario = startMonthIdx !== null ? targetMonthIdx - startMonthIdx : 0;
      const tieneCantidadCuotasExplicita =
        prestamo.cantidadCuotas != null && Number(prestamo.cantidadCuotas) > 0;
      if (startMonthIdx !== null && offsetCalendario >= totalCuotas && !tieneCantidadCuotasExplicita) {
        activo = false;
      } else {
        const restantes = Math.max(0, totalCuotas - cuotasPagadas);
        if (restantes <= 0) {
          activo = false;
        } else {
          const firstCandidateMonth =
            hoyMonthIdx !== null
              ? Math.max(startMonthIdx ?? hoyMonthIdx, hoyMonthIdx)
              : (startMonthIdx ?? targetMonthIdx);
          if (targetMonthIdx < firstCandidateMonth) {
            activo = false;
          } else {
            let pagadosEnRango = 0;
            for (const mIdx of monthIndicesPagados) {
              if (mIdx >= firstCandidateMonth && mIdx < targetMonthIdx) pagadosEnRango += 1;
            }
            const unpaidBeforeTarget = (targetMonthIdx - firstCandidateMonth) - pagadosEnRango;
            activo = unpaidBeforeTarget >= 0 && unpaidBeforeTarget < restantes;
          }
        }
      }
    }
  }

  const overridesMensuales = {
    ...(prestamo.quincenaOverrides || {}),
    ...(overridesLocales?.[prestamo.id]?.mensuales || {}),
  };
  const overrideEsteMesRaw = overridesMensuales[`${m}-${y}`];
  const overrideEsteMes = overrideEsteMesRaw && typeof overrideEsteMesRaw === "object" ? overrideEsteMesRaw : null;

  // Si el primer pago cae en la 2da quincena, ese mes no se divide: no hay cuota antes de esa fecha.
  const primerMesSoloQ2 =
    primerPago && primerPago.quincena === "Q2" && primerPago.year === y && primerPago.month === m;
  const dividida = esCuotaDivididaEnMes(prestamo, m, y) && !primerMesSoloQ2;
  const q1Monto = prestamo.cuotaQ1 != null ? Number(prestamo.cuotaQ1) : Math.round(cuotaVal / 2);
  const q2Monto = prestamo.cuotaQ2 != null ? Number(prestamo.cuotaQ2) : cuotaVal - q1Monto;

  const infoMensual = obtenerQuincenaMensualPrestamo(prestamo, y, m, { esPasado });
  const cubiertaEnOtroPeriodo = cuotaMensualYaCubiertaEnOtroPeriodo(
    prestamo,
    movimientos,
    y,
    m,
    quincena,
    diasCobro
  );
  const out = [];

  if (activo && !overrideEsteMes && !cubiertaEnOtroPeriodo) {
    if (dividida) {
      const montoQ = quincena === "Q1" ? q1Monto : q2Monto;
      if (montoQ > 0) {
        const diaDef = quincena === "Q1" ? 1 : 15;
        out.push({
          key: `prestamo-${prestamo.id}-${quincena}`,
          monto: round2(montoQ),
          fechaCuota: fechaYmdEnMes(y, m, diaDef),
          diaCuota: diaDef,
          diaSinRegistrar: false,
          notaDiaPago: null,
          esPresupuestoOverride: false,
          esCuotaDividida: true,
          quincenaParte: quincena,
          esCuotaQuincenal: false,
          cuotaPersonalizada: false,
          origenKey: `${m}-${y}`,
          tieneOverride: false,
        });
      }
    } else if (infoMensual.quincena === quincena) {
      out.push({
        key: baseKey,
        monto: round2(cuotaVal),
        fechaCuota: fechaYmdEnMes(y, m, infoMensual.dia),
        diaCuota: infoMensual.dia,
        diaSinRegistrar: infoMensual.diaSinRegistrar,
        notaDiaPago: infoMensual.notaDiaPago,
        esPresupuestoOverride: false,
        esCuotaDividida: false,
        quincenaParte: null,
        esCuotaQuincenal: false,
        cuotaPersonalizada: false,
        origenKey: `${m}-${y}`,
        tieneOverride: false,
      });
    }
  }

  // Cuotas movidas manualmente desde otros meses hacia esta quincena:
  // siempre independientes de la cuota regular, respetando la quincena con que fueron guardadas.
  const sinCuotasRestantes = !esPasado && totalCuotas != null && pagosCuota.length >= totalCuotas;
  for (const [oKey, destino] of Object.entries(overridesMensuales)) {
    if (!destino || typeof destino !== "object") continue;
    if (destino.year !== y || destino.month !== m || destino.quincena !== quincena) continue;
    const movKey = `prestamo-${prestamo.id}-mov-${oKey}`;
    if (primerPago) {
      const origen = parsearOrigenCuota(oKey);
      if (origen && !cuotaVigenteEnCalendario(prestamo, origen.year, origen.month, origen.quincena, pagosCuota, diasCobro)) continue;
    } else if (sinCuotasRestantes) {
      const tienePagoEnPeriodo = pagosCuota.some(
        (mv) =>
          (mv.origenChecklist?.periodoKey === `${y}-${m}-${quincena}` && mv.origenChecklist?.itemKey === movKey) ||
          movimientoPerteneceAPeriodoPrestamo(mv, y, m, quincena, diasCobro, prestamo)
      );
      if (!tienePagoEnPeriodo) continue;
    }
    const montoMov = dividida ? (quincena === "Q1" ? q1Monto : q2Monto) : cuotaVal;
    if (!(montoMov > 0)) continue;
    out.push({
      key: movKey,
      monto: round2(montoMov),
      fechaCuota: destino.fecha || fechaYmdEnMes(y, m, infoMensual.dia),
      diaCuota: infoMensual.dia,
      diaSinRegistrar: false,
      notaDiaPago: null,
      esPresupuestoOverride: false,
      esCuotaDividida: dividida,
      quincenaParte: dividida ? quincena : null,
      esCuotaQuincenal: false,
      cuotaPersonalizada: false,
      origenKey: oKey,
      tieneOverride: true,
    });
  }

  return out;
}

/**
 * Asigna movimientos reales de pago de préstamo a cuotas en un período dado,
 * aplicando estrictamente:
 *  - Una cuota solo se paga por un movimiento real (nunca por `fechaSaldado`, ni por fecha de hoy,
 *    ni por una marca vieja en `checklistPagos` sin movimiento).
 *  - Prioridad al enlace explícito (`origenChecklist: { periodoKey, itemKey }`), no a la fecha.
 *  - Un mismo pago nunca puede cubrir dos cuotas distintas.
 *  - Cuotas movidas y cuota normal se evalúan por separado por su propia clave.
 *  - Pagos inferiores al monto de la cuota dejan la cuota en estado `"parcial"` con su faltante.
 */
export function asignarPagosACuotasEnPeriodo(
  prestamo,
  movimientos = [],
  periodo,
  cuotasProgramadas = [],
  diasCobro = [15, 30],
  checklist = null
) {
  const porCuotaKey = new Map();
  const pagosSinCuota = [];
  if (!prestamo || !periodo) return { porCuotaKey, pagosSinCuota };

  const y = Number(periodo.year);
  const m = Number(periodo.month);
  const q = periodo.quincena;
  const periodoKey = `${y}-${m}-${q}`;

  // Inicializar estado de cada cuota programada
  for (const c of cuotasProgramadas || []) {
    porCuotaKey.set(c.key, {
      cuota: c,
      movimientos: [],
      montoAbonado: 0,
      ultimaFecha: null,
      ultimoMetodo: "",
      montoFaltante: round2(Number(c.monto) || 0),
      esPagadoCompleto: false,
      esPagoParcial: false,
      estadoPagoCuota: "pendiente",
    });
  }

  // Filtrar todos los movimientos reales de pago de este préstamo
  const pagosPrestamo = [];
  for (let i = 0; i < (movimientos || []).length; i++) {
    const mv = movimientos[i];
    if (!esMovimientoPagoPrestamo(mv)) continue;
    if (!movimientoPerteneceAPrestamo(mv, prestamo)) continue;
    pagosPrestamo.push({ mv, uid: mv.id ? `id:${mv.id}` : `idx:${i}` });
  }
  pagosPrestamo.sort((a, b) => {
    const fa = String(a.mv.date || a.mv.fecha || "").slice(0, 10);
    const fb = String(b.mv.date || b.mv.fecha || "").slice(0, 10);
    if (fa !== fb) return fa.localeCompare(fb);
    return a.uid.localeCompare(b.uid);
  });

  const usedUids = new Set();
  const addMovToEntry = (entry, item) => {
    if (usedUids.has(item.uid)) return;
    usedUids.add(item.uid);
    const mv = item.mv;
    const amt = Number(mv.amount ?? mv.monto) || 0;
    const fecha = String(mv.date || mv.fecha || "").slice(0, 10);
    entry.movimientos.push(mv);
    entry.montoAbonado = round2(entry.montoAbonado + amt);
    if (fecha && (!entry.ultimaFecha || fecha >= entry.ultimaFecha)) {
      entry.ultimaFecha = fecha;
      if (mv.metodoPago) entry.ultimoMetodo = mv.metodoPago;
    } else if (!entry.ultimoMetodo && mv.metodoPago) {
      entry.ultimoMetodo = mv.metodoPago;
    }
  };

  // Paso 1: Enlaces explícitos a cuotas programadas de este período
  for (const c of cuotasProgramadas || []) {
    const entry = porCuotaKey.get(c.key);
    const saved = checklist?.items?.[c.key] || null;
    const savedIds = new Set();
    if (saved?.movimientoId) savedIds.add(String(saved.movimientoId));
    if (Array.isArray(saved?.movimientoIds)) {
      for (const id of saved.movimientoIds) {
        if (id) savedIds.add(String(id));
      }
    }

    for (const item of pagosPrestamo) {
      if (usedUids.has(item.uid)) continue;
      const orig = item.mv.origenChecklist;
      const hasExplicitLink = Boolean(orig && typeof orig.periodoKey === "string" && orig.periodoKey && typeof orig.itemKey === "string" && orig.itemKey);

      if (hasExplicitLink) {
        if (orig.periodoKey === periodoKey && orig.itemKey === c.key) {
          addMovToEntry(entry, item);
        }
      } else if (item.mv.id && savedIds.has(String(item.mv.id))) {
        // Compatibilidad con registros que guardaron movimientoId en checklist sin origenChecklist
        addMovToEntry(entry, item);
      }
    }
  }

  // Paso 2: Movimientos enlazados explícitamente a ESTE período bajo una clave que no está en cuotasProgramadas
  // (por ejemplo, una cuota histórica ya saldada o movida).
  const sinCuotaMap = new Map();
  const getSinCuotaEntry = (key) => {
    if (!sinCuotaMap.has(key)) {
      sinCuotaMap.set(key, {
        key,
        movimientos: [],
        montoAbonado: 0,
        ultimaFecha: null,
        ultimoMetodo: "",
      });
    }
    return sinCuotaMap.get(key);
  };

  for (const item of pagosPrestamo) {
    if (usedUids.has(item.uid)) continue;
    const orig = item.mv.origenChecklist;
    if (orig && orig.periodoKey === periodoKey && typeof orig.itemKey === "string" && orig.itemKey) {
      const entry = getSinCuotaEntry(orig.itemKey);
      addMovToEntry(entry, item);
    }
  }

  // Paso 3: Movimientos SIN enlace explícito que pertenecen a este período
  const esPrestamoPagado = prestamo.estado === "Pagado";
  const inicioMesActual = `${y}-${pad2(m)}-01`;

  for (const item of pagosPrestamo) {
    if (usedUids.has(item.uid)) continue;
    const mv = item.mv;
    const orig = mv.origenChecklist;
    // Si tiene enlace explícito a otro período o a otra cuota, jamás entra aquí
    if (orig && ((typeof orig.periodoKey === "string" && orig.periodoKey) || (typeof orig.itemKey === "string" && orig.itemKey))) {
      continue;
    }
    // En préstamos activos, los abonos extraordinarios a capital no cubren una cuota del checklist
    // (en préstamos ya saldados sí se muestran en la quincena real donde se liquidó el préstamo).
    if (!esPrestamoPagado && mv.esAbonoCapital === true) continue;

    if (!movimientoPerteneceAPeriodoPrestamo(mv, y, m, q, diasCobro, prestamo)) continue;

    const fechaM = String(mv.date || mv.fecha || "").slice(0, 10);
    const montoM = Number(mv.amount ?? mv.monto) || 0;

    // Buscar la mejor cuota programada aún no cubierta completamente en este período
    let bestKey = null;
    let bestScore = -1;
    for (const c of cuotasProgramadas || []) {
      const entry = porCuotaKey.get(c.key);
      const montoCuota = Number(c.monto) || 0;
      if (entry.montoAbonado >= montoCuota - 0.01) continue;

      let score = 0;
      if (c.fechaCuota && fechaM && c.fechaCuota === fechaM) score += 4;
      if (montoCuota > 0 && Math.abs(montoM - montoCuota) <= Math.max(5, montoCuota * 0.05)) score += 2;
      if (c.tieneOverride && fechaM && fechaM < inicioMesActual) score += 3;
      if (!c.tieneOverride && fechaM && fechaM >= inicioMesActual) score += 1;

      if (score > bestScore) {
        bestScore = score;
        bestKey = c.key;
      }
    }

    if (bestKey) {
      addMovToEntry(porCuotaKey.get(bestKey), item);
    } else {
      const defaultKey =
        prestamo.frecuenciaCuota === "Quincenal"
          ? `prestamo-${prestamo.id}-${q}`
          : `prestamo-${prestamo.id}`;
      addMovToEntry(getSinCuotaEntry(defaultKey), item);
    }
  }

  // Calcular estados finales de cada cuota programada
  for (const entry of porCuotaKey.values()) {
    const montoCuota = round2(Number(entry.cuota?.monto) || 0);
    if (entry.montoAbonado > 0.005 && montoCuota > 0) {
      if (entry.montoAbonado >= montoCuota - 0.01) {
        entry.esPagadoCompleto = true;
        entry.esPagoParcial = false;
        entry.montoFaltante = 0;
        entry.estadoPagoCuota = "pagado";
      } else {
        entry.esPagadoCompleto = false;
        entry.esPagoParcial = true;
        entry.montoFaltante = round2(Math.max(montoCuota - entry.montoAbonado, 0));
        entry.estadoPagoCuota = "parcial";
      }
    } else if (entry.montoAbonado > 0.005) {
      entry.esPagadoCompleto = true;
      entry.esPagoParcial = false;
      entry.montoFaltante = 0;
      entry.estadoPagoCuota = "pagado";
    }
  }

  for (const entry of sinCuotaMap.values()) {
    if (entry.montoAbonado > 0.005) {
      pagosSinCuota.push(entry);
    }
  }

  return { porCuotaKey, pagosSinCuota };
}

export function calcularMontoPresupuestadoPrestamoEnPeriodo(prestamo, opciones = {}) {
  const cuotas = resolverCuotasPrestamoEnPeriodo(prestamo, opciones);
  return round2(cuotas.reduce((sum, c) => sum + (Number(c.monto) || 0), 0));
}

const NOMBRES_MESES_LARGOS = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

function etiquetaQuincenaLarga(year, month, quincena) {
  return `${quincena === "Q1" ? "1ra" : "2da"} quincena de ${NOMBRES_MESES_LARGOS[month - 1]} ${year}`;
}

function sinClave(obj, clave) {
  const copia = { ...(obj || {}) };
  delete copia[clave];
  return copia;
}

function combinarOverrides(guardados, locales) {
  return Object.fromEntries(
    Object.entries({ ...(guardados || {}), ...(locales || {}) }).filter(([, valor]) => valor != null)
  );
}

/**
 * Cuotas que aún se deben pero que un dato guardado saca de (year, month, quincena):
 * monto en 0, marca de eliminada o cambio a otra quincena. Solo informa: no suman al total
 * ni cambian las cuotas programadas. Cada una indica el dato exacto que la oculta y cómo
 * restaurarla (`restaurar`); `restaurable` es false si quitar el dato no la devolvería aquí.
 */
export function resolverCuotasOcultasPrestamoEnPeriodo(
  prestamo,
  {
    year,
    month,
    quincena,
    movimientos = [],
    diasCobro = [15, 30],
    overridesLocales = null,
    periodoHoy = undefined,
    checklist = null,
    nombres = [],
  } = {}
) {
  if (!prestamo || esMicrocreditoPrestamo(prestamo) || prestamo.cerradoSinPago === true) return [];
  if (prestamo.estado !== "Activo" && prestamo.estado !== "En mora") return [];
  const y = Number(year);
  const m = Number(month);
  if (!y || !m || (quincena !== "Q1" && quincena !== "Q2")) return [];

  const hoyP = periodoHoy !== undefined ? periodoHoy : periodoActualConfigurado(diasCobro);
  const esPasado = Boolean(hoyP && compararPeriodosQuincena({ year: y, month: m, quincena }, hoyP) < 0);
  const locales = overridesLocales?.[prestamo.id];
  const base = {
    ...prestamo,
    quincenaOverrides: combinarOverrides(prestamo.quincenaOverrides, locales?.mensuales),
    cuotasPersonalizadasOverrides: combinarOverrides(prestamo.cuotasPersonalizadasOverrides, locales?.personalizadas),
  };
  const ovKey = `${y}-${m}-${quincena}`;
  const aqui = etiquetaQuincenaLarga(y, m, quincena);
  const items = checklist?.items || {};
  const resolver = (p, per) =>
    resolverCuotasPrestamoEnPeriodo(p, { ...per, movimientos, diasCobro, periodoHoy: hoyP });
  const abonadoDe = (p, per, cuotas, check) => {
    const { porCuotaKey } = asignarPagosACuotasEnPeriodo(p, movimientos, per, cuotas, diasCobro, check);
    return (key) => porCuotaKey.get(key)?.montoAbonado || 0;
  };

  const ocultas = [];
  const agregar = (cuota, abonado, datos) => {
    const monto = round2(cuota.monto);
    if (!(monto > 0) || abonado >= monto - 0.01) return;
    ocultas.push({
      itemKey: cuota.key,
      fechaCuota: cuota.fechaCuota || null,
      monto,
      montoPagado: round2(abonado),
      montoFaltante: round2(monto - abonado),
      destino: null,
      restaurable: true,
      ...datos,
    });
  };

  const tieneOvMonto = Object.prototype.hasOwnProperty.call(base.presupuestoOverrides || {}, ovKey);
  const montoEnCero = tieneOvMonto && !(Number(base.presupuestoOverrides[ovKey]) > 0);
  const sinMonto = { ...base, presupuestoOverrides: sinClave(base.presupuestoOverrides, ovKey) };
  const periodo = { year: y, month: m, quincena };

  // 1) Monto en 0 en el presupuesto, o cuota eliminada / en 0 en el checklist
  const delPeriodo = montoEnCero ? sinMonto : base;
  const cuotasPeriodo = resolver(delPeriodo, periodo);
  const abonadoAqui = abonadoDe(delPeriodo, periodo, cuotasPeriodo, checklist);
  for (const c of cuotasPeriodo) {
    const abonado = abonadoAqui(c.key);
    const claveEliminada = [c.key, ...nombres].find((k) => k && items[k]?.eliminado === true);
    const montoCheck = items[c.key]?.montoOverride;
    if (montoEnCero) {
      agregar(c, abonado, {
        tipoOcultamiento: "monto_en_cero",
        motivo: `El presupuesto guarda un monto en 0 para la ${aqui}.`,
        datoGuardado: `presupuestoOverrides["${ovKey}"]`,
        restaurar: { tipo: "presupuesto" },
      });
    } else if (claveEliminada) {
      agregar(c, abonado, {
        tipoOcultamiento: "eliminada",
        motivo: `La cuota está marcada como eliminada en el checklist de la ${aqui}.`,
        datoGuardado: `checklistPagos["${ovKey}"].items["${claveEliminada}"].eliminado`,
        restaurar: { tipo: "eliminado", clave: claveEliminada },
      });
    } else if (montoCheck != null && !(Number(montoCheck) > 0) && abonado <= 0.005) {
      agregar(c, abonado, {
        tipoOcultamiento: "monto_en_cero",
        motivo: `El checklist guarda un monto en 0 para esta cuota en la ${aqui}.`,
        datoGuardado: `checklistPagos["${ovKey}"].items["${c.key}"].montoOverride`,
        restaurar: { tipo: "montoChecklist", clave: c.key },
      });
    }
  }
  // Un monto escrito a mano (> 0) ya representa la cuota de esta quincena
  if (tieneOvMonto && !montoEnCero) return ocultas;

  const frecuencia = base.frecuenciaCuota || "Mensual";
  const { pagosCuota } = obtenerPagosCuotasPrestamo(base, movimientos);
  const totalCuotas = obtenerTotalCuotasPrestamo(base);

  const agregarMovida = ({ origenKey, destino, natural, montoBase, fechaBase, campo, tipo }) => {
    // Fuera de quincenas pasadas, si la cuota no existe ni sin el cambio, es que ya no se debe.
    if (!natural && (!esPasado || (totalCuotas != null && pagosCuota.length >= totalCuotas))) return;
    const movKey =
      tipo === "quincena" ? `prestamo-${base.id}-mov-${origenKey}` : natural?.key || `prestamo-${base.id}`;
    let cuotaDestino = null;
    let abonado = 0;
    if (destino) {
      const cuotasDestino = resolver(base, destino);
      cuotaDestino = cuotasDestino.find((c) => c.origenKey === origenKey && c.tieneOverride) || null;
      if (cuotaDestino) abonado = abonadoDe(base, destino, cuotasDestino, null)(cuotaDestino.key);
    }
    if (!cuotaDestino) {
      abonado = pagosCuota
        .filter((mv) => mv.origenChecklist?.itemKey === movKey)
        .reduce((suma, mv) => suma + (Number(mv.amount ?? mv.monto) || 0), 0);
    }
    const fechaDestino = destino?.fecha ? ` (${destino.fecha})` : "";
    agregar(
      {
        key: cuotaDestino?.key || movKey,
        monto: cuotaDestino?.monto || natural?.monto || montoBase,
        fechaCuota: natural?.fechaCuota || fechaBase,
      },
      abonado,
      {
        tipoOcultamiento: "movida",
        motivo: destino
          ? `La cuota fue movida a la ${etiquetaQuincenaLarga(destino.year, destino.month, destino.quincena)}${fechaDestino}.`
          : "La cuota tiene guardado un cambio de quincena con un destino inválido.",
        datoGuardado: `${campo}["${origenKey}"]`,
        destino: destino
          ? { periodoKey: `${destino.year}-${destino.month}-${destino.quincena}`, fecha: destino.fecha || null }
          : null,
        restaurable: Boolean(natural),
        restaurar: { tipo, origenKey },
      }
    );
  };

  // 2) Cuota fija movida desde esta quincena hacia otra
  if (frecuencia === "Mensual" || frecuencia === "Quincenal") {
    const origenKey = frecuencia === "Quincenal" ? `${m}-${y}-${quincena}` : `${m}-${y}`;
    const guardado = base.quincenaOverrides[origenKey];
    if (guardado && typeof guardado === "object") {
      const valido =
        Number.isInteger(guardado.year) &&
        Number.isInteger(guardado.month) &&
        guardado.month >= 1 &&
        guardado.month <= 12 &&
        (guardado.quincena === "Q1" || guardado.quincena === "Q2");
      const sigueAqui =
        valido && guardado.year === y && guardado.month === m && guardado.quincena === quincena;
      const dividida = esCuotaDivididaEnMes(base, m, y);
      const info =
        frecuencia === "Quincenal"
          ? { quincena, dia: obtenerDiaPagoQuincenalEnMes(base, y, m, quincena) }
          : obtenerQuincenaMensualPrestamo(base, y, m);
      const inicio = String(base.fechaInicio || "").slice(0, 7);
      const antesDelInicio = Boolean(inicio) && `${y}-${pad2(m)}` < inicio;
      if (
        !sigueAqui &&
        !antesDelInicio &&
        (dividida || info.quincena === quincena) &&
        cuotaDentroDeCalendarioPrestamo(base, y, m, quincena)
      ) {
        const sinMover = { ...sinMonto, quincenaOverrides: sinClave(base.quincenaOverrides, origenKey) };
        agregarMovida({
          origenKey,
          destino: valido ? guardado : null,
          natural: resolver(sinMover, periodo).find((c) => c.origenKey === origenKey && !c.tieneOverride) || null,
          montoBase: Number(base.cuota) || 0,
          fechaBase: fechaYmdEnMes(y, m, info.dia),
          campo: "quincenaOverrides",
          tipo: "quincena",
        });
      }
    }
  }

  // 3) Cuota de fecha específica movida a una fecha de otra quincena
  if (frecuencia === "Personalizado") {
    for (const fila of base.cuotasPersonalizadas || []) {
      const fechaDestino = fila?.fecha ? base.cuotasPersonalizadasOverrides[fila.fecha] : null;
      if (typeof fechaDestino !== "string" || !fechaDestino) continue;
      const periodoDe = (fecha) => {
        const [fy, fm, fd] = String(fecha).split("-").map(Number);
        return fy && fm >= 1 && fm <= 12 ? { year: fy, month: fm, quincena: fd && fd <= 15 ? "Q1" : "Q2", fecha } : null;
      };
      const origen = periodoDe(fila.fecha);
      if (!origen || compararPeriodosQuincena(origen, periodo) !== 0) continue;
      const destino = periodoDe(fechaDestino);
      if (destino && compararPeriodosQuincena(destino, periodo) === 0) continue;
      const sinMover = {
        ...sinMonto,
        cuotasPersonalizadasOverrides: sinClave(base.cuotasPersonalizadasOverrides, fila.fecha),
      };
      agregarMovida({
        origenKey: fila.fecha,
        destino,
        natural: resolver(sinMover, periodo).find((c) => c.origenKey === fila.fecha) || null,
        montoBase: Number(fila.monto) || 0,
        fechaBase: fila.fecha,
        campo: "cuotasPersonalizadasOverrides",
        tipo: "personalizada",
      });
    }
  }

  return ocultas;
}
