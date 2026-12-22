// Helpers puros para la Lista de regalos (vinculada a contactos persona física,
// fechas especiales y la categoría "Regalos" del presupuesto).
import { clasificarFecha, periodoAdyacenteConfigurado } from "./quincenaConfig";

export const CATEGORIA_REGALOS_NOMBRE = "Regalos";
export const TARIFA_FIGIBOX_REGALO_DEFAULT = 3.98;
export const MARGEN_PRESUPUESTO_REGALO_DEFAULT = 30;

export const OPCIONES_MARGEN_REGALO = [
  { dias: 15, label: "Quincena anterior (15 días antes)" },
  { dias: 30, label: "1 mes antes (30 días — recomendado)" },
  { dias: 45, label: "45 días antes" },
  { dias: 60, label: "2 meses antes (60 días)" },
];

export const OCASIONES_REGALO = [
  "Cumpleaños",
  "Día de las Madres",
  "Día de los Padres",
  "Navidad",
  "San Valentín",
  "Aniversario",
  "Graduación",
  "Boda / Baby Shower",
  "Amigo secreto",
  "Otro",
];

export const PARENTESCOS_CONTACTO = [
  "Madre",
  "Padre",
  "Esposo/a",
  "Pareja",
  "Hijo",
  "Hija",
  "Hermano",
  "Hermana",
  "Abuelo/a",
  "Tío/a",
  "Primo/a",
  "Sobrino/a",
  "Suegro/a",
  "Cuñado/a",
  "Amigo/a",
  "Compañero/a",
  "Otro",
];

export function etiquetaContactoConParentesco(contacto) {
  if (!contacto) return "";
  const nombre = (contacto.nombre || "").trim();
  const parentesco = (contacto.parentesco || "").trim();
  if (!nombre) return "";
  return parentesco ? `${nombre} (${parentesco})` : nombre;
}

export const MESES_ES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

export const MESES_CAP_ES = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];

function pad2(n) {
  return String(n).padStart(2, "0");
}

function parseFechaPartes(fechaStr) {
  if (!fechaStr || typeof fechaStr !== "string") return null;
  const clean = fechaStr.trim();
  const fullMatch = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (fullMatch) {
    return {
      year: Number(fullMatch[1]),
      month: Number(fullMatch[2]),
      day: Number(fullMatch[3]),
    };
  }
  const mdMatch = clean.match(/^(\d{2})-(\d{2})$/);
  if (mdMatch) {
    return {
      year: null,
      month: Number(mdMatch[1]),
      day: Number(mdMatch[2]),
    };
  }
  return null;
}

function ultimoDomingoMes(year, month1Based) {
  const lastDay = new Date(year, month1Based, 0);
  const dow = lastDay.getDay(); // 0 = domingo
  const day = lastDay.getDate() - dow;
  return `${year}-${pad2(month1Based)}-${pad2(day)}`;
}

function fechaValidaEnAnio(year, month, day) {
  const maxDay = new Date(year, month, 0).getDate();
  return `${year}-${pad2(month)}-${pad2(Math.min(day, maxDay))}`;
}

export function hoyLocalISO(hoy = new Date()) {
  return `${hoy.getFullYear()}-${pad2(hoy.getMonth() + 1)}-${pad2(hoy.getDate())}`;
}

export function esContactoPersonaFisica(contacto) {
  if (!contacto) return false;
  if (contacto.tipoPersona === "fisica") return true;
  if (contacto.tipoPersona === "juridica") return false;
  return (contacto.categoria || "").toLowerCase() === "personal";
}

export function formatearCumpleanosCorto(fechaStr) {
  const p = parseFechaPartes(fechaStr);
  if (!p || p.month < 1 || p.month > 12 || p.day < 1 || p.day > 31) return "";
  return `${p.day} de ${MESES_ES[p.month - 1]}`;
}

export function formatearFechaRegalo(fechaStr) {
  const p = parseFechaPartes(fechaStr);
  if (!p || p.month < 1 || p.month > 12 || p.day < 1 || p.day > 31) return "";
  if (p.year) return `${p.day} ${MESES_ES[p.month - 1].slice(0, 3)} ${p.year}`;
  return `${p.day} de ${MESES_ES[p.month - 1]}`;
}

export function proximoCumpleanos(fechaStr, hoy = new Date()) {
  const p = parseFechaPartes(fechaStr);
  if (!p || p.month < 1 || p.month > 12 || p.day < 1 || p.day > 31) return "";
  const hoyISO = hoyLocalISO(hoy);
  const year = hoy.getFullYear();
  const esteAnio = fechaValidaEnAnio(year, p.month, p.day);
  if (esteAnio >= hoyISO) return esteAnio;
  return fechaValidaEnAnio(year + 1, p.month, p.day);
}

// Calcula la fecha próxima automática para ocasiones conocidas (calendario RD)
export function calcularFechaOcasion(ocasion, contacto = null, hoy = new Date()) {
  const hoyISO = hoyLocalISO(hoy);
  const year = hoy.getFullYear();

  if (ocasion === "Cumpleaños" && contacto?.cumpleanos) {
    return proximoCumpleanos(contacto.cumpleanos, hoy);
  }
  if (ocasion === "Día de las Madres") {
    // Último domingo de mayo en República Dominicana
    const d = ultimoDomingoMes(year, 5);
    return d >= hoyISO ? d : ultimoDomingoMes(year + 1, 5);
  }
  if (ocasion === "Día de los Padres") {
    // Último domingo de julio en República Dominicana
    const d = ultimoDomingoMes(year, 7);
    return d >= hoyISO ? d : ultimoDomingoMes(year + 1, 7);
  }
  if (ocasion === "Navidad") {
    const d = `${year}-12-25`;
    return d >= hoyISO ? d : `${year + 1}-12-25`;
  }
  if (ocasion === "San Valentín") {
    const d = `${year}-02-14`;
    return d >= hoyISO ? d : `${year + 1}-02-14`;
  }
  return "";
}

export function diasHastaFecha(fechaStr, hoy = new Date()) {
  const p = parseFechaPartes(fechaStr);
  if (!p || !p.year) return null;
  const target = new Date(p.year, p.month - 1, p.day);
  const hoyMid = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
  return Math.round((target.getTime() - hoyMid.getTime()) / (1000 * 60 * 60 * 24));
}

export function etiquetaDiasRestantes(fechaStr, hoy = new Date()) {
  const d = diasHastaFecha(fechaStr, hoy);
  if (d === null) return "";
  if (d === 0) return "¡Hoy!";
  if (d === 1) return "Mañana";
  if (d > 1) return `en ${d} días`;
  if (d === -1) return "ayer";
  return `hace ${Math.abs(d)} días`;
}

export function calcularEnvioRegaloUSD(pesoLb, tarifa = TARIFA_FIGIBOX_REGALO_DEFAULT) {
  const p = Math.max(Number(pesoLb) || 0, 0);
  const t = Number(tarifa) > 0 ? Number(tarifa) : TARIFA_FIGIBOX_REGALO_DEFAULT;
  return Number((p * t).toFixed(2));
}

export function calcularTotalRegaloUSD(item) {
  if (!item) return 0;
  const precio = Math.max(Number(item.precioOfertaUSD) || 0, 0);
  const envio =
    item.envioEstimadoUSD != null && Number.isFinite(Number(item.envioEstimadoUSD)) && Number(item.envioEstimadoUSD) >= 0
      ? Number(item.envioEstimadoUSD)
      : calcularEnvioRegaloUSD(item.pesoLb, item.tarifaFigiBox);
  return Number((precio + envio).toFixed(2));
}

export function calcularTotalRegaloDOP(item, tasaUSD = 60) {
  if (!item) return 0;
  if (item.moneda === "USD") {
    const tasa = Number(tasaUSD) > 0 ? Number(tasaUSD) : 60;
    return Math.round(calcularTotalRegaloUSD(item) * tasa);
  }
  return Math.round(Math.max(Number(item.precioDOP) || 0, 0));
}

export function restarDiasFechaStr(fechaStr, dias) {
  const p = parseFechaPartes(fechaStr);
  if (!p || !p.year) return "";
  const dt = new Date(Date.UTC(p.year, p.month - 1, p.day - (Number(dias) || 0)));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

export function esMismoPeriodo(a, b) {
  if (!a || !b) return false;
  return (
    Number(a.year) === Number(b.year) &&
    Number(a.month) === Number(b.month) &&
    String(a.quincena) === String(b.quincena)
  );
}

export function esPeriodoPosterior(a, b) {
  if (!a || !b) return false;
  const keyA = Number(a.year) * 10000 + Number(a.month) * 100 + Number(String(a.quincena || "Q1").replace("Q", ""));
  const keyB = Number(b.year) * 10000 + Number(b.month) * 100 + Number(String(b.quincena || "Q1").replace("Q", ""));
  return keyA > keyB;
}

/**
 * Calcula la quincena de presupuesto recomendada para un regalo, restando
 * un margen de anticipación (por defecto 30 días / 1 mes) a la fecha del evento
 * y asegurando que nunca caiga en la misma quincena del evento.
 */
export function calcularPeriodoPresupuestoRegalo(fechaEvento, diasCobro = null, margenDias = MARGEN_PRESUPUESTO_REGALO_DEFAULT) {
  if (!fechaEvento) return null;
  const margen = Math.max(Number(margenDias) || MARGEN_PRESUPUESTO_REGALO_DEFAULT, 1);
  const periodoEvento = clasificarFecha(fechaEvento, diasCobro);
  if (!periodoEvento) return null;
  const fechaObjetivo = restarDiasFechaStr(fechaEvento, margen);
  let periodo = fechaObjetivo ? clasificarFecha(fechaObjetivo, diasCobro) : null;
  if (!periodo || esMismoPeriodo(periodo, periodoEvento) || esPeriodoPosterior(periodo, periodoEvento)) {
    periodo = periodoAdyacenteConfigurado(periodoEvento, diasCobro, -1);
  }
  return {
    ...periodo,
    fechaObjetivo,
    margenDias: margen,
  };
}

export function proximosCumpleanosDeContactos(contactos = [], limite = 5, hoy = new Date()) {
  return (contactos || [])
    .filter((c) => esContactoPersonaFisica(c) && Boolean(c.cumpleanos))
    .map((c) => {
      const proximaFecha = proximoCumpleanos(c.cumpleanos, hoy);
      const dias = diasHastaFecha(proximaFecha, hoy);
      return {
        contacto: c,
        proximaFecha,
        dias: dias ?? 999,
        etiquetaCorto: formatearCumpleanosCorto(c.cumpleanos),
      };
    })
    .filter((x) => x.proximaFecha)
    .sort((a, b) => a.dias - b.dias)
    .slice(0, limite);
}
