// Planificador semanal de abastecimiento de combustible (viajes rutinarios al trabajo)
// con calendario oficial de feriados de República Dominicana (Ley 139-97),
// proyección por fecha de corte y pago de tarjeta de crédito, y alertas hasta agotar presupuesto.

import { calcularPeriodoPagoTarjeta } from "./tarjetaCiclos";
import { fechaStrEnZona } from "./quincenaConfig";

export const PLAN_COMBUSTIBLE_DEFAULT = {
  activo: false,
  presupuestoMensual: 10000,
  cargasPorMes: 4,
  diaSemanaObjetivo: 1, // 1 = Lunes
  moverSiFeriadoRD: true,
  tarjetaId: "",
  categoriaNombre: "Combustible",
  notificarHastaAgotar: true,
  notificarDiaAntes: true,
  feriadosExtra: [], // ["YYYY-MM-DD"]
};

const DIAS_SEMANA_CORTOS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const DIAS_SEMANA_LARGOS = [
  "Domingo",
  "Lunes",
  "Martes",
  "Miércoles",
  "Jueves",
  "Viernes",
  "Sábado",
];
const MESES_CORTOS = [
  "Ene",
  "Feb",
  "Mar",
  "Abr",
  "May",
  "Jun",
  "Jul",
  "Ago",
  "Sep",
  "Oct",
  "Nov",
  "Dic",
];
const MESES_LARGOS = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
];

function pad2(n) {
  return String(n).padStart(2, "0");
}

function toYMD(date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function parseYMD(str) {
  if (!str || typeof str !== "string") return null;
  const [y, m, d] = str.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
}

function addDays(date, days) {
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  next.setDate(next.getDate() + days);
  return next;
}

function addDaysYMD(ymd, days) {
  const d = parseYMD(ymd);
  if (!d) return ymd || "";
  return toYMD(addDays(d, days));
}

function diffDaysYMD(aStr, bStr) {
  const a = parseYMD(aStr);
  const b = parseYMD(bStr);
  if (!a || !b) return 999;
  return Math.round((a.getTime() - b.getTime()) / 86400000);
}

export function formatearFechaCortaRD(ymd) {
  const d = parseYMD(ymd);
  if (!d) return ymd || "";
  return `${DIAS_SEMANA_CORTOS[d.getDay()]} ${d.getDate()} ${MESES_CORTOS[d.getMonth()]}`;
}

export function formatearDiaMesRD(ymd) {
  const d = parseYMD(ymd);
  if (!d) return ymd || "";
  return `${d.getDate()} ${MESES_CORTOS[d.getMonth()]}`;
}

export function nombreMesAnioRD(year, month) {
  return `${MESES_LARGOS[(Number(month) || 1) - 1] || ""} ${year}`;
}

export function nombreDiaSemanaRD(diaNum) {
  return DIAS_SEMANA_LARGOS[Number(diaNum) % 7] || "Lunes";
}

// Algoritmo gregoriano (Meeus/Jones/Butcher) para calcular el Domingo de Resurrección
function calcularPascua(year) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month - 1, day);
}

// Ley 139-97 de República Dominicana para feriados trasladables:
// - Si cae Martes (2) o Miércoles (3) -> se traslada al Lunes anterior.
// - Si cae Jueves (4) o Viernes (5) -> se traslada al Lunes siguiente.
// - Si cae Lunes (1), Sábado (6) o Domingo (0) -> no se mueve.
function aplicarLey139RD(date) {
  const dow = date.getDay();
  if (dow === 2) return addDays(date, -1);
  if (dow === 3) return addDays(date, -2);
  if (dow === 4) return addDays(date, 4);
  if (dow === 5) return addDays(date, 3);
  return date;
}

/**
 * Devuelve un Map<"YYYY-MM-DD", string> con todos los días feriados oficiales
 * de República Dominicana para un año dado (incluyendo traslados de Ley 139-97).
 */
export function obtenerFeriadosRDAnio(year) {
  const map = new Map();
  const y = Number(year);
  if (!Number.isFinite(y)) return map;

  const setF = (d, nombre) => {
    map.set(toYMD(d), nombre);
  };

  // Feriados fijos inamovibles en RD
  setF(new Date(y, 0, 1), "Año Nuevo");
  setF(new Date(y, 0, 21), "Día de la Altagracia");
  setF(new Date(y, 1, 27), "Día de la Independencia");
  setF(new Date(y, 7, 16), "Día de la Restauración");
  setF(new Date(y, 8, 24), "Día de las Mercedes");
  setF(new Date(y, 11, 25), "Día de Navidad");

  // Feriados trasladables por Ley 139-97
  setF(aplicarLey139RD(new Date(y, 0, 6)), "Día de los Santos Reyes");
  setF(aplicarLey139RD(new Date(y, 0, 26)), "Día de Duarte");
  setF(aplicarLey139RD(new Date(y, 4, 1)), "Día del Trabajo");
  setF(aplicarLey139RD(new Date(y, 10, 6)), "Día de la Constitución");

  // Feriados ligados a Semana Santa
  const pascua = calcularPascua(y);
  setF(addDays(pascua, -2), "Viernes Santo");
  setF(addDays(pascua, 60), "Corpus Christi");

  return map;
}

/**
 * Retorna el nombre del feriado en RD (o personalizado) si `ymd` es feriado; si no, null.
 */
export function obtenerFeriadoRD(ymd, feriadosExtra = []) {
  const d = parseYMD(ymd);
  if (!d) return null;
  const clean = toYMD(d);

  if (Array.isArray(feriadosExtra) && feriadosExtra.includes(clean)) {
    return "Día libre / feriado configurado";
  }

  const feriadosAnio = obtenerFeriadosRDAnio(d.getFullYear());
  if (feriadosAnio.has(clean)) return feriadosAnio.get(clean);

  // También revisa si un traslado de fin de diciembre/inicio de enero cruzó año
  if (d.getMonth() === 0 && d.getDate() <= 4) {
    const prev = obtenerFeriadosRDAnio(d.getFullYear() - 1);
    if (prev.has(clean)) return prev.get(clean);
  }
  return null;
}

export function esMovimientoCombustible(m, categoriaNombre = "Combustible") {
  if (!m || m.type !== "Gasto") return false;
  const cat = String(m.category || "").trim().toLowerCase();
  const target = String(categoriaNombre || "Combustible").trim().toLowerCase();
  if (cat === target) return true;
  return /^(combustible|gasolina|gasoil|di[eé]sel)$/i.test(cat);
}

/**
 * Genera el arreglo de fechas base + fechas recomendadas (ajustadas por feriados RD)
 * para las N cargas semanales de un mes específico.
 */
function generarFechasSemanalesMes(year, month, config) {
  const cargasPorMes = Math.max(1, Math.min(5, Number(config?.cargasPorMes) || 4));
  const diaObj = Number.isInteger(Number(config?.diaSemanaObjetivo))
    ? Number(config.diaSemanaObjetivo)
    : 1; // Lunes por defecto
  const moverFeriado = config?.moverSiFeriadoRD !== false;
  const feriadosExtra = Array.isArray(config?.feriadosExtra) ? config.feriadosExtra : [];

  const diasEnMes = new Date(year, month, 0).getDate();
  const candidatos = [];
  for (let day = 1; day <= diasEnMes; day++) {
    const d = new Date(year, month - 1, day);
    if (d.getDay() === diaObj) {
      candidatos.push(d);
    }
  }

  const seleccionadas = candidatos.slice(0, cargasPorMes);
  return seleccionadas.map((fechaBaseDate, idx) => {
    const fechaBase = toYMD(fechaBaseDate);
    let fechaRecDate = new Date(fechaBaseDate.getTime());
    let movidaPorFeriado = false;
    let motivoFeriado = null;

    if (moverFeriado) {
      const feriadoInicial = obtenerFeriadoRD(fechaBase, feriadosExtra);
      if (feriadoInicial) {
        movidaPorFeriado = true;
        motivoFeriado = feriadoInicial;
        let guard = 0;
        while (guard < 7) {
          fechaRecDate = addDays(fechaRecDate, 1);
          const dow = fechaRecDate.getDay();
          const ymdCand = toYMD(fechaRecDate);
          if (dow !== 0 && dow !== 6 && !obtenerFeriadoRD(ymdCand, feriadosExtra)) {
            break;
          }
          guard += 1;
        }
      }
    }

    return {
      numero: idx + 1,
      semanaKey: `${year}-${pad2(month)}-S${idx + 1}`,
      fechaBase,
      fechaRecomendada: toYMD(fechaRecDate),
      movidaPorFeriado,
      motivoFeriado,
    };
  });
}

function periodoPagoLabel(periodoPago, fechaPagoStr) {
  if (periodoPago) {
    const mesC = MESES_CORTOS[(periodoPago.month || 1) - 1] || "";
    const diaPago = fechaPagoStr ? Number(fechaPagoStr.slice(8, 10)) : null;
    return diaPago
      ? `${diaPago} ${mesC} (${periodoPago.quincena})`
      : `${mesC} ${periodoPago.year} (${periodoPago.quincena})`;
  }
  return fechaPagoStr ? formatearDiaMesRD(fechaPagoStr) : "Sin fecha de corte";
}

/**
 * Calcula el plan semanal completo de combustible para un mes (year, month):
 * - Cargas semanales divididas del presupuesto mensual (solo rutina de trabajo)
 * - Ajuste por feriados de RD (Lunes feriado -> Martes, semana siguiente vuelve a Lunes)
 * - Proyección exacta de corte y pago de tarjeta (identificando cuáles cargas caen en el
 *   próximo pago y cuáles pasan al siguiente corte/mes)
 * - Emparejamiento con los movimientos reales de combustible de trabajo vs viajes extra
 * - Cargas arrastradas desde el mes anterior que cayeron después del corte
 */
export function generarPlanMensualCombustible({
  config,
  year,
  month,
  tarjetas = [],
  movimientos = [],
  diasCobro = [15, 30],
  hoyStr = null,
}) {
  const cfg = { ...PLAN_COMBUSTIBLE_DEFAULT, ...(config || {}) };
  const hoy = hoyStr || fechaStrEnZona(new Date());
  const presupuestoMensual = Math.max(0, Number(cfg.presupuestoMensual) || 0);
  const cargasPorMes = Math.max(1, Math.min(5, Number(cfg.cargasPorMes) || 4));
  const montoBasePorCarga =
    cargasPorMes > 0 ? Math.round((presupuestoMensual / cargasPorMes) * 100) / 100 : 0;

  const tarjetasCreditoActivas = (tarjetas || []).filter(
    (t) => t.estado !== "Cancelada" && (t.tipoTarjeta || "Crédito") !== "Débito"
  );
  const tarjeta =
    (cfg.tarjetaId && tarjetasCreditoActivas.find((t) => t.id === cfg.tarjetaId)) ||
    tarjetasCreditoActivas[0] ||
    null;

  const prefijoMes = `${year}-${pad2(month)}-`;
  const movsCombustibleMes = (movimientos || [])
    .filter(
      (m) =>
        esMovimientoCombustible(m, cfg.categoriaNombre) &&
        typeof m.date === "string" &&
        m.date.startsWith(prefijoMes)
    )
    .sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")));

  const movsTrabajo = movsCombustibleMes.filter((m) => m.combustibleTipo !== "extra");
  const movsExtra = movsCombustibleMes.filter((m) => m.combustibleTipo === "extra");

  const gastadoTrabajo =
    Math.round(movsTrabajo.reduce((acc, m) => acc + (Number(m.amount) || 0), 0) * 100) / 100;
  const gastadoExtra =
    Math.round(movsExtra.reduce((acc, m) => acc + (Number(m.amount) || 0), 0) * 100) / 100;
  const restantePresupuesto = Math.max(
    0,
    Math.round((presupuestoMensual - gastadoTrabajo) * 100) / 100
  );
  const presupuestoAgotado = presupuestoMensual > 0 && restantePresupuesto <= 0.01;
  const porcentajeUsado =
    presupuestoMensual > 0 ? Math.min(100, Math.round((gastadoTrabajo / presupuestoMensual) * 100)) : 0;

  const fechasBase = generarFechasSemanalesMes(year, month, cfg);

  // Empareja movimientos de combustible de trabajo con cada semana planificada
  const movsUsados = new Set();
  const matchPorSemana = new Map();

  // 1) Coincidencia exacta por combustibleSemanaKey si el movimiento fue registrado desde el plan
  for (const sem of fechasBase) {
    const exacto = movsTrabajo.find(
      (m) => !movsUsados.has(m.id) && m.combustibleSemanaKey === sem.semanaKey
    );
    if (exacto) {
      movsUsados.add(exacto.id);
      matchPorSemana.set(sem.semanaKey, exacto);
    }
  }

  // 2) Coincidencia por cercanía de fecha (±3 días de la fecha recomendada)
  for (const sem of fechasBase) {
    if (matchPorSemana.has(sem.semanaKey)) continue;
    let mejor = null;
    let mejorDist = 999;
    for (const m of movsTrabajo) {
      if (movsUsados.has(m.id)) continue;
      const dist = Math.abs(diffDaysYMD(m.date, sem.fechaRecomendada));
      if (dist <= 3 && dist < mejorDist) {
        mejor = m;
        mejorDist = dist;
      }
    }
    if (mejor) {
      movsUsados.add(mejor.id);
      matchPorSemana.set(sem.semanaKey, mejor);
    }
  }

  // 3) Si quedaron movimientos de trabajo en el mes sin asignar, asociarlos en orden a semanas vacías
  for (const sem of fechasBase) {
    if (matchPorSemana.has(sem.semanaKey)) continue;
    const libre = movsTrabajo.find((m) => !movsUsados.has(m.id));
    if (libre) {
      movsUsados.add(libre.id);
      matchPorSemana.set(sem.semanaKey, libre);
    }
  }

  const semanasPendientesCount = fechasBase.filter((s) => !matchPorSemana.has(s.semanaKey)).length;
  const montoSugeridoPendiente =
    semanasPendientesCount > 0 && restantePresupuesto > 0
      ? Math.round(Math.min(montoBasePorCarga, restantePresupuesto) * 100) / 100
      : 0;

  // Primer ciclo de pago de tarjeta del mes (para detectar cuáles cargas caen DESPUÉS del corte)
  const ciclosFechas = fechasBase.map((s) =>
    tarjeta ? calcularPeriodoPagoTarjeta(tarjeta, s.fechaRecomendada, diasCobro) : null
  );
  const primerFechaPagoStr = ciclosFechas.find((c) => c?.fechaPagoStr)?.fechaPagoStr || null;

  const semanas = fechasBase.map((sem, idx) => {
    const mov = matchPorSemana.get(sem.semanaKey) || null;
    const fechaReferenciaCiclo = mov?.date || sem.fechaRecomendada;
    const ciclo = tarjeta
      ? calcularPeriodoPagoTarjeta(tarjeta, fechaReferenciaCiclo, diasCobro)
      : null;
    const pasaAlSiguienteCorte = Boolean(
      primerFechaPagoStr &&
        ciclo?.fechaPagoStr &&
        ciclo.fechaPagoStr > primerFechaPagoStr
    );

    const diffHoy = diffDaysYMD(sem.fechaRecomendada, hoy);
    let estado = "pendiente";
    if (mov) {
      estado = "completada";
    } else if (presupuestoAgotado) {
      estado = "presupuesto_agotado";
    } else if (diffHoy === 0) {
      estado = "hoy";
    } else if (diffHoy < 0) {
      estado = "atrasada";
    } else if (diffHoy === 1) {
      estado = "manana";
    }

    const montoPlan = montoBasePorCarga;
    const montoEfectivo = mov ? Number(mov.amount) || 0 : montoSugeridoPendiente || montoPlan;

    return {
      ...sem,
      movimiento: mov,
      completada: Boolean(mov),
      estado,
      diffHoy,
      montoPlan,
      montoReal: mov ? Number(mov.amount) || 0 : 0,
      montoSugerido: mov ? Number(mov.amount) || 0 : montoSugeridoPendiente,
      montoEfectivo,
      cicloTarjeta: ciclo,
      fechaCierreStr: ciclo?.fechaCierreStr || null,
      fechaPagoStr: ciclo?.fechaPagoStr || null,
      periodoPago: ciclo?.periodoPago || null,
      periodoPagoLabel: periodoPagoLabel(ciclo?.periodoPago, ciclo?.fechaPagoStr),
      pasaAlSiguienteCorte,
    };
  });

  // Agrupación por ciclo / fecha de pago de la tarjeta de crédito
  const gruposPagoMap = new Map();
  for (const sem of semanas) {
    const key = sem.fechaPagoStr || "sin-tarjeta";
    if (!gruposPagoMap.has(key)) {
      gruposPagoMap.set(key, {
        key,
        fechaPagoStr: sem.fechaPagoStr,
        fechaCierreStr: sem.fechaCierreStr,
        periodoPago: sem.periodoPago,
        label: sem.periodoPagoLabel,
        esSiguienteCorte: sem.pasaAlSiguienteCorte,
        cargas: [],
        totalPlan: 0,
        totalReal: 0,
      });
    }
    const g = gruposPagoMap.get(key);
    g.cargas.push(sem);
    g.totalPlan = Math.round((g.totalPlan + sem.montoPlan) * 100) / 100;
    g.totalReal = Math.round((g.totalReal + (sem.completada ? sem.montoReal : sem.montoPlan)) * 100) / 100;
  }
  const resumenPorPagoTarjeta = Array.from(gruposPagoMap.values()).sort((a, b) =>
    String(a.fechaPagoStr || "9999").localeCompare(String(b.fechaPagoStr || "9999"))
  );

  // Calcula también cargas del mes ANTERIOR que cayeron después del corte y aterrizan en el primer pago de este mes
  const prevMonth = month === 1 ? 12 : month - 1;
  const prevYear = month === 1 ? year - 1 : year;
  let arrastreMesAnterior = [];
  if (tarjeta && primerFechaPagoStr) {
    const fechasPrev = generarFechasSemanalesMes(prevYear, prevMonth, cfg);
    arrastreMesAnterior = fechasPrev
      .map((s) => {
        const c = calcularPeriodoPagoTarjeta(tarjeta, s.fechaRecomendada, diasCobro);
        return {
          ...s,
          cicloTarjeta: c,
          fechaPagoStr: c?.fechaPagoStr || null,
          montoPlan: montoBasePorCarga,
        };
      })
      .filter((s) => s.fechaPagoStr === primerFechaPagoStr);
  }

  return {
    config: cfg,
    year,
    month,
    hoy,
    tarjeta,
    presupuestoMensual,
    cargasPorMes,
    montoBasePorCarga,
    montoSugeridoPendiente,
    gastadoTrabajo,
    gastadoExtra,
    restantePresupuesto,
    presupuestoAgotado,
    porcentajeUsado,
    semanas,
    resumenPorPagoTarjeta,
    arrastreMesAnterior,
    movimientosTrabajo: movsTrabajo,
    movimientosExtra: movsExtra,
  };
}

/**
 * Revisa una carga de trabajo ANTES de registrarla, para que el presupuesto
 * alcance todo el mes. El ritmo es lo que suman las cargas programadas hasta esa
 * fecha (con 1 día de margen): se puede partir en varias cargas dentro de la
 * semana, pero si con esta se adelanta dinero de las siguientes, avisa.
 */
export function evaluarCargaCombustible({
  config,
  monto,
  fecha,
  conTarjeta = true,
  tarjetas = [],
  movimientos = [],
  diasCobro = [15, 30],
}) {
  const d = parseYMD(fecha);
  if (!config?.activo || !(Number(config.presupuestoMensual) > 0) || !d) return null;
  const plan = generarPlanMensualCombustible({
    config,
    year: d.getFullYear(),
    month: d.getMonth() + 1,
    tarjetas,
    movimientos,
    diasCobro,
    hoyStr: fecha,
  });
  const r2 = (n) => Math.round(n * 100) / 100;
  const montoNum = Math.max(0, Number(monto) || 0);
  const limite = addDaysYMD(fecha, 1);
  const siguientes = plan.semanas.filter((s) => s.fechaRecomendada > limite);
  const hastaHoy = plan.semanas.length - siguientes.length;
  // La última carga programada completa el presupuesto, sin residuos de redondeo.
  const ritmo = siguientes.length === 0 ? plan.presupuestoMensual : r2(plan.montoBasePorCarga * hastaHoy);
  const llevaria = r2(plan.gastadoTrabajo + montoNum);
  const disponibleAhora = Math.max(0, r2(ritmo - plan.gastadoTrabajo));
  const quedaria = r2(plan.presupuestoMensual - llevaria);
  const proxima = siguientes[0] || null;

  const ciclo = conTarjeta && plan.tarjeta ? calcularPeriodoPagoTarjeta(plan.tarjeta, fecha, diasCobro) : null;
  const notas = [];
  if (ciclo?.fechaPagoStr) {
    notas.push(`La pagas con la tarjeta el ${formatearDiaMesRD(ciclo.fechaPagoStr)}.`);
    const faltaCorte = ciclo.fechaCierreStr ? diffDaysYMD(ciclo.fechaCierreStr, fecha) : 999;
    if (faltaCorte >= 0 && faltaCorte <= 3) {
      const despues = calcularPeriodoPagoTarjeta(plan.tarjeta, addDaysYMD(ciclo.fechaCierreStr, 1), diasCobro);
      if (despues?.fechaPagoStr) {
        notas.push(
          `Si cargas después del corte del ${formatearDiaMesRD(ciclo.fechaCierreStr)}, la pagas el ${formatearDiaMesRD(despues.fechaPagoStr)}.`
        );
      }
    }
  }

  let alerta = null;
  if (montoNum > 0 && quedaria < -0.01) {
    alerta = `Con esta carga te pasas ${formatRD(-quedaria)} de los ${formatRD(plan.presupuestoMensual)} del mes.`;
  } else if (montoNum > 0 && llevaria - ritmo > 0.01) {
    const porCarga = Math.max(0, quedaria) / Math.max(1, siguientes.length);
    alerta =
      `Te adelantas ${formatRD(llevaria - ritmo)} al plan: hasta ahora te tocan ${formatRD(ritmo)} y llevarías ${formatRD(llevaria)}.` +
      ` Te quedarían ${formatRD(quedaria)} para ${siguientes.length} ${siguientes.length === 1 ? "carga" : "cargas"}, ${formatRD(porCarga)} cada una.`;
  }

  const resumen =
    `Puedes cargar ${formatRD(disponibleAhora)} ahora.` +
    ` Mes: ${formatRD(plan.gastadoTrabajo)} de ${formatRD(plan.presupuestoMensual)}.` +
    (proxima ? ` Próxima carga: ${formatearFechaCortaRD(proxima.fechaRecomendada)}.` : "");
  return { alerta, resumen, notas, disponibleAhora, quedaria, proxima: proxima?.fechaRecomendada || null, plan };
}

function formatRD(n) {
  const v = Number.isFinite(Number(n)) ? Number(n) : 0;
  return `RD$${v.toLocaleString("es", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
}

/**
 * Genera notificaciones proactivas de abastecimiento semanal de combustible (trabajo)
 * hasta que el presupuesto mensual rutinario se haya agotado.
 */
export function generarNotificacionesCombustible({
  config,
  tarjetas = [],
  movimientos = [],
  diasCobro = [15, 30],
  hoyStr = null,
}) {
  if (!config?.activo || !config?.notificarHastaAgotar) return [];
  if (!(Number(config.presupuestoMensual) > 0)) return [];

  const hoy = hoyStr || fechaStrEnZona(new Date());
  const hoyDate = parseYMD(hoy) || new Date();
  const year = hoyDate.getFullYear();
  const month = hoyDate.getMonth() + 1;

  const plan = generarPlanMensualCombustible({
    config,
    year,
    month,
    tarjetas,
    movimientos,
    diasCobro,
    hoyStr: hoy,
  });

  if (plan.presupuestoAgotado) {
    return [];
  }

  const alertas = [];
  const tarjetaLabel = plan.tarjeta
    ? plan.tarjeta.alias || plan.tarjeta.nombre || "tu tarjeta"
    : "tu tarjeta";

  // 1) ¿Hoy toca abastecer?
  const semHoy = plan.semanas.find((s) => s.estado === "hoy");
  if (semHoy) {
    const notaFeriado = semHoy.movidaPorFeriado
      ? ` (movida por feriado RD: ${semHoy.motivoFeriado})`
      : "";
    const notaCorte = semHoy.fechaPagoStr
      ? semHoy.pasaAlSiguienteCorte
        ? ` · Cae después del corte de ${tarjetaLabel}: se paga el ${semHoy.periodoPagoLabel}`
        : ` · Con ${tarjetaLabel} se paga el ${semHoy.periodoPagoLabel}`
      : "";
    alertas.push({
      id: `combustible-hoy-${semHoy.semanaKey}`,
      tipo: "alerta",
      tipoNotif: "recordatorio",
      dias: 0,
      titulo: `Hoy toca abastecer combustible · Sem. ${semHoy.numero}`,
      subtitulo: `Sugerido trabajo: ${formatRD(semHoy.montoSugerido)}${notaFeriado}${notaCorte}. Disponible mensual (trabajo): ${formatRD(plan.restantePresupuesto)} de ${formatRD(plan.presupuestoMensual)}.`,
      tab: "combustible",
    });
  }

  // 2) ¿Hay una carga semanal atrasada (de los últimos 6 días) sin registrar y aún hay presupuesto?
  const semAtrasada = [...plan.semanas]
    .reverse()
    .find((s) => s.estado === "atrasada" && s.diffHoy >= -6);
  if (semAtrasada && !semHoy) {
    const notaCorte = semAtrasada.fechaPagoStr
      ? semAtrasada.pasaAlSiguienteCorte
        ? ` · Post-corte: paga el ${semAtrasada.periodoPagoLabel}`
        : ` · Paga el ${semAtrasada.periodoPagoLabel}`
      : "";
    alertas.push({
      id: `combustible-pendiente-${semAtrasada.semanaKey}`,
      tipo: "alerta",
      tipoNotif: "advertencia",
      dias: semAtrasada.diffHoy,
      titulo: `Abastecimiento semanal pendiente · Sem. ${semAtrasada.numero}`,
      subtitulo: `Programada para ${formatearFechaCortaRD(semAtrasada.fechaRecomendada)} (${formatRD(semAtrasada.montoSugerido)})${notaCorte}. Te quedan ${formatRD(plan.restantePresupuesto)} del presupuesto de trabajo.`,
      tab: "combustible",
    });
  }

  // 3) ¿Mañana toca abastecer (o hoy es Lunes feriado en RD y se movió a mañana Martes)?
  if (config.notificarDiaAntes !== false) {
    const semManana = plan.semanas.find((s) => s.estado === "manana");
    if (semManana) {
      const esFeriadoHoy = semManana.movidaPorFeriado && semManana.fechaBase === hoy;
      const notaCorte = semManana.fechaPagoStr
        ? semManana.pasaAlSiguienteCorte
          ? ` Cae después del corte de ${tarjetaLabel} y se paga el ${semManana.periodoPagoLabel}.`
          : ` Con ${tarjetaLabel} se paga el ${semManana.periodoPagoLabel}.`
        : "";
      alertas.push({
        id: `combustible-manana-${semManana.semanaKey}`,
        tipo: "info",
        tipoNotif: "recordatorio",
        dias: 1,
        titulo: esFeriadoHoy
          ? `Feriado RD (${semManana.motivoFeriado}): gasolina movida a mañana`
          : `Mañana toca abastecer combustible · Sem. ${semManana.numero}`,
        subtitulo: `Carga de trabajo recomendada para ${formatearFechaCortaRD(semManana.fechaRecomendada)}: ${formatRD(semManana.montoSugerido)}.${notaCorte} Restante mensual: ${formatRD(plan.restantePresupuesto)}.`,
        tab: "combustible",
      });
    }
  }

  return alertas;
}

/**
 * Calcula el estado actual y la curva diaria progresiva de consumo del tanque
 * del vehículo entre una carga semanal de trabajo y la próxima fecha programada.
 * - Sube al 100% el día del abastecimiento (ej. RD$2,500 el martes)
 * - Baja progresivamente día a día (y por hora dentro del día) con mayor peso
 *   en días laborables (lun–vie no feriados en RD) hasta llegar a reserva (~12%)
 *   el próximo día de abastecimiento.
 */
export function calcularEstadoTanqueCombustible({
  config,
  tarjetas = [],
  movimientos = [],
  diasCobro = [15, 30],
  ahoraDate = null,
}) {
  const cfg = { ...PLAN_COMBUSTIBLE_DEFAULT, ...(config || {}) };
  const ahora = ahoraDate instanceof Date ? ahoraDate : new Date();
  const hoy = fechaStrEnZona(ahora);
  const hoyDate = parseYMD(hoy) || ahora;
  const year = hoyDate.getFullYear();
  const month = hoyDate.getMonth() + 1;

  const prevMonth = month === 1 ? 12 : month - 1;
  const prevYear = month === 1 ? year - 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  const nextYear = month === 12 ? year + 1 : year;

  const planActual = generarPlanMensualCombustible({
    config: cfg,
    year,
    month,
    tarjetas,
    movimientos,
    diasCobro,
    hoyStr: hoy,
  });

  const planPrev = generarPlanMensualCombustible({
    config: cfg,
    year: prevYear,
    month: prevMonth,
    tarjetas,
    movimientos,
    diasCobro,
    hoyStr: hoy,
  });

  const planNext = generarPlanMensualCombustible({
    config: cfg,
    year: nextYear,
    month: nextMonth,
    tarjetas,
    movimientos,
    diasCobro,
    hoyStr: hoy,
  });

  const todasSemanas = [
    ...planPrev.semanas,
    ...planActual.semanas,
    ...planNext.semanas,
  ].sort((a, b) => String(a.fechaRecomendada).localeCompare(String(b.fechaRecomendada)));

  // Buscar la carga real más reciente de combustible (trabajo) <= hoy
  const movsTrabajoRecientes = (movimientos || [])
    .filter(
      (m) =>
        esMovimientoCombustible(m, cfg.categoriaNombre) &&
        m.combustibleTipo !== "extra" &&
        typeof m.date === "string" &&
        m.date.slice(0, 10) <= hoy &&
        diffDaysYMD(hoy, m.date.slice(0, 10)) <= 21
    )
    .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));

  const ultimaCargaReal = movsTrabajoRecientes[0] || null;
  const RESERVA_PCT = 12;

  let esReal = false;
  let fechaInicioCiclo = null;
  let fechaFinCiclo = null;
  let montoCarga = planActual.montoSugeridoPendiente || planActual.montoBasePorCarga || 2500;
  let semanaInicio = null;
  let proximaCargaSemana = null;

  if (ultimaCargaReal) {
    const fechaCarga = ultimaCargaReal.date.slice(0, 10);
    // Próxima carga programada estrictamente después del día en que se abasteció
    const sig = todasSemanas.find(
      (s) => s.fechaRecomendada > fechaCarga && diffDaysYMD(s.fechaRecomendada, fechaCarga) >= 3
    );
    const fin = sig ? sig.fechaRecomendada : addDaysYMD(fechaCarga, 7);
    // Consideramos activo el ciclo real si todavía no pasaron más de 4 días desde la fecha fin
    if (diffDaysYMD(hoy, fin) <= 4) {
      esReal = true;
      fechaInicioCiclo = fechaCarga;
      fechaFinCiclo = fin;
      montoCarga = Number(ultimaCargaReal.amount) || montoCarga;
      proximaCargaSemana = sig || null;
    }
  }

  if (!esReal) {
    // Ciclo planificado actual o próximo (para vista previa / antes de registrar la 1ª carga)
    const semEnCurso = [...todasSemanas]
      .reverse()
      .find((s) => s.fechaRecomendada <= hoy && diffDaysYMD(hoy, s.fechaRecomendada) <= 7);
    const semProxima = todasSemanas.find((s) => s.fechaRecomendada >= hoy) || planActual.semanas[0];
    semanaInicio = semEnCurso || semProxima;
    fechaInicioCiclo = semanaInicio?.fechaRecomendada || hoy;
    const sig = todasSemanas.find(
      (s) =>
        s.fechaRecomendada > fechaInicioCiclo &&
        diffDaysYMD(s.fechaRecomendada, fechaInicioCiclo) >= 3
    );
    proximaCargaSemana = sig || null;
    fechaFinCiclo = sig ? sig.fechaRecomendada : addDaysYMD(fechaInicioCiclo, 7);
  }

  // Semana que correspondería registrar si el usuario pulsa "Abastecer ahora"
  const semanaActualPendiente =
    planActual.semanas.find((s) => !s.completada && (s.estado === "hoy" || s.estado === "atrasada")) ||
    planActual.semanas.find((s) => !s.completada) ||
    null;

  const totalDias = Math.max(1, diffDaysYMD(fechaFinCiclo, fechaInicioCiclo));

  // Construye pesos de consumo diario (laborables consumen más que fines de semana / feriados RD)
  const pesosPaso = [];
  for (let i = 0; i < totalDias; i++) {
    const dStr = addDaysYMD(fechaInicioCiclo, i);
    const dObj = parseYMD(dStr);
    const dow = dObj ? dObj.getDay() : 1;
    const feriado = cfg.moverSiFeriadoRD
      ? obtenerFeriadoRD(dStr, cfg.feriadosExtra)
      : null;
    const esLaborable = dow >= 1 && dow <= 5 && !feriado;
    pesosPaso.push(esLaborable ? 1.0 : 0.35);
  }
  const sumaPesos = pesosPaso.reduce((a, b) => a + b, 0) || totalDias;

  const cumPesos = [0];
  for (let i = 0; i < totalDias; i++) {
    cumPesos.push(cumPesos[i] + pesosPaso[i]);
  }

  const diasCiclo = [];
  for (let i = 0; i <= totalDias; i++) {
    const dateStr = addDaysYMD(fechaInicioCiclo, i);
    const dObj = parseYMD(dateStr);
    const dow = dObj ? dObj.getDay() : 1;
    const feriado = cfg.moverSiFeriadoRD
      ? obtenerFeriadoRD(dateStr, cfg.feriadosExtra)
      : null;
    const esLaborable = dow >= 1 && dow <= 5 && !feriado;
    const progreso = Math.min(1, Math.max(0, cumPesos[i] / sumaPesos));
    const fraccionRestante = Math.max(0, 1 - progreso);
    const nivelPct = Math.round(RESERVA_PCT + (100 - RESERVA_PCT) * fraccionRestante);
    const montoRestante = Math.round(montoCarga * fraccionRestante);
    diasCiclo.push({
      index: i,
      dateStr,
      diaCorto: DIAS_SEMANA_CORTOS[dow],
      diaLargo: DIAS_SEMANA_LARGOS[dow],
      fechaCorta: formatearFechaCortaRD(dateStr),
      diaMes: formatearDiaMesRD(dateStr),
      esInicio: i === 0,
      esFin: i === totalDias,
      esHoy: dateStr === hoy,
      esLaborable,
      feriado,
      progreso,
      nivelPct,
      montoRestante,
    });
  }

  // Cálculo del nivel EN VIVO ahora mismo
  const diffDesdeInicio = diffDaysYMD(hoy, fechaInicioCiclo);
  const horaActual = ahora.getHours() + ahora.getMinutes() / 60;
  // Entre 6:30am y 8:30pm se va consumiendo la fracción correspondiente al día de hoy
  const fraccionDiaHoy = Math.min(1, Math.max(0, (horaActual - 6.5) / 14));

  let nivelPctVivo = RESERVA_PCT;
  let montoRestanteVivo = 0;
  let indiceDiaHoy = 0;

  if (!esReal) {
    // Todavía no ha registrado la carga del ciclo: aguja en reserva lista para abastecer
    nivelPctVivo = RESERVA_PCT;
    montoRestanteVivo = 0;
    indiceDiaHoy = Math.max(0, Math.min(totalDias, diffDesdeInicio));
  } else if (diffDesdeInicio < 0) {
    nivelPctVivo = 100;
    montoRestanteVivo = Math.round(montoCarga);
    indiceDiaHoy = 0;
  } else if (diffDesdeInicio >= totalDias) {
    nivelPctVivo = RESERVA_PCT;
    montoRestanteVivo = 0;
    indiceDiaHoy = totalDias;
  } else {
    indiceDiaHoy = diffDesdeInicio;
    // Si cargó HOY, mostramos casi lleno (bajando suave durante el día tras la carga)
    const pesoBase = cumPesos[diffDesdeInicio];
    const pesoHoy = pesosPaso[diffDesdeInicio] * (diffDesdeInicio === 0 ? fraccionDiaHoy * 0.45 : fraccionDiaHoy);
    const progresoVivo = Math.min(1, Math.max(0, (pesoBase + pesoHoy) / sumaPesos));
    const fraccionRestanteVivo = Math.max(0, 1 - progresoVivo);
    nivelPctVivo = Math.round(RESERVA_PCT + (100 - RESERVA_PCT) * fraccionRestanteVivo);
    montoRestanteVivo = Math.round(montoCarga * fraccionRestanteVivo);
  }

  const diasRestantes = Math.max(0, diffDaysYMD(fechaFinCiclo, hoy));
  const diasTranscurridos = Math.max(0, Math.min(totalDias, diffDesdeInicio));

  return {
    activo: Boolean(cfg.activo),
    esReal,
    hoy,
    ultimaCargaReal,
    fechaInicioCiclo,
    fechaFinCiclo,
    proximaCargaSemana,
    semanaActualPendiente,
    montoCarga,
    nivelPctVivo,
    montoRestanteVivo,
    reservaPct: RESERVA_PCT,
    diasTranscurridos,
    diasRestantes,
    totalDias,
    indiceDiaHoy,
    diasCiclo,
    planActual,
  };
}

