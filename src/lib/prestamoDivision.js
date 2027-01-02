// Utilidades para la división de cuotas de préstamos entre quincenas (Q1 y Q2)
// con soporte para diversos escenarios: Anual, Semestral, Trimestral y Personalizado.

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
 * @param {object} prestamo - Objeto del préstamo
 * @param {number} mes - Mes a consultar (1 al 12)
 * @param {number} [anio] - Año opcional
 * @returns {boolean}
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

  // Filtrado por año del presupuesto (permite dejar el año en curso igual y variar en el 2do año o año específico)
  if (anio != null) {
    const numAnio = Number(anio);
    const modoAnio = prestamo.modoAnioDivision || "todos";
    const anioObj = Number(prestamo.anioDivision) || 2027;

    if (modoAnio === "a_partir_de" && numAnio < anioObj) {
      return false; // Deja los años previos intactos
    }
    if (modoAnio === "especifico" && numAnio !== anioObj) {
      return false; // Solo aplica en el año fijado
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
      : [1]; // Por defecto 1er semestre
    return semestres.includes(semestreActual);
  }

  if (escenario === "trimestral") {
    const trimestreActual = Math.ceil(numMes / 3);
    const trimestres = Array.isArray(prestamo.trimestresDivision) && prestamo.trimestresDivision.length > 0
      ? prestamo.trimestresDivision
      : [1]; // Por defecto T1
    return trimestres.includes(trimestreActual);
  }

  if (escenario === "personalizado") {
    const meses = Array.isArray(prestamo.mesesDivision) ? prestamo.mesesDivision : [];
    return meses.includes(numMes);
  }

  return true;
}

/**
 * Obtiene los montos correspondientes a Q1 y Q2 para un préstamo en un mes determinado.
 * @param {object} prestamo - Objeto del préstamo
 * @param {number} mes - Mes a evaluar (1 al 12)
 * @param {number} [anio] - Año a evaluar
 * @returns {{ dividida: boolean, q1: number, q2: number, total: number }}
 */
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

/**
 * Genera una descripción legible del alcance/escenario en español.
 * @param {object} prestamo
 * @returns {string}
 */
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

/**
 * Cuenta cuántos meses al año aplica la división para este préstamo.
 * @param {object} prestamo
 * @returns {number} 0 a 12
 */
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

/**
 * Determina si un préstamo con frecuencia "Quincenal" tiene una cuota activa
 * en (year, month, quincena). Cada quincena activa corresponde a exactamente
 * 1 pago de `prestamo.cuota` (nunca se duplica ni aplica `dividirEnQuincenas`).
 */
export function estaPrestamoQuincenalActivoEnPeriodo(prestamo, year, month, quincena) {
  if (!prestamo || prestamo.frecuenciaCuota !== "Quincenal") return false;
  if (!(Number(prestamo.cuota) > 0)) return false;

  const y = Number(year);
  const m = Number(month);
  if (!y || !m) return false;
  const qIdx = quincena === "Q2" ? 1 : 0;

  let totalCuotas = null;
  if (prestamo.cantidadCuotas != null && Number(prestamo.cantidadCuotas) > 0) {
    totalCuotas = Math.round(Number(prestamo.cantidadCuotas));
  } else if (prestamo.plazo != null && Number(prestamo.plazo) > 0) {
    const meses = prestamo.plazoUnidad === "años" ? Number(prestamo.plazo) * 12 : Number(prestamo.plazo);
    totalCuotas = Math.round(meses * 2);
  }

  if (prestamo.fechaInicio && typeof prestamo.fechaInicio === "string") {
    const parts = prestamo.fechaInicio.split("-").map(Number);
    if (parts.length >= 2 && parts[0] && parts[1]) {
      const [sy, sm, sd] = parts;
      const startQIdx = sd && sd >= 16 ? 1 : 0;
      const startIdx = sy * 24 + (sm - 1) * 2 + startQIdx;
      const targetIdx = y * 24 + (m - 1) * 2 + qIdx;
      const offset = targetIdx - startIdx;
      if (offset < 0) return false;
      if (totalCuotas != null && offset >= totalCuotas) return false;
      return true;
    }
  }

  return true;
}

/**
 * Devuelve el día real de pago en (year, month, quincena) para un préstamo quincenal,
 * usando diasPago ordenados y ajustando al último día real del mes si aplica.
 */
export function obtenerDiaPagoQuincenalEnMes(prestamo, year, month, quincena) {
  const dias = Array.isArray(prestamo?.diasPago)
    ? prestamo.diasPago
        .map((d) => parseInt(d, 10))
        .filter((d) => Number.isFinite(d) && d >= 1 && d <= 31)
        .sort((a, b) => a - b)
    : [];
  const rawDia = quincena === "Q2" ? (dias[1] ?? dias[0] ?? 30) : (dias[0] ?? 15);
  return ajustarDiaAlMes(year, month, rawDia);
}

