import { clasificarFecha } from "./quincenaConfig";

// Categorías de gasto que corresponden por naturaleza a deseos o gastos no esenciales
// (a menos que el usuario las marque explícitamente como esenciales).
const REGEX_DESEO_NO_ESENCIAL =
  /\b(ropa|vestimenta|calzado|zapatos|tenis|moda|accesorios|entretenimiento|ocio|cine|teatro|concierto|salidas?|fiesta|bar|discoteca|restaurante|cafe|cafeteria|videojuegos?|juegos?|streaming|netflix|spotify|disney|viajes?|vacaciones|turismo|hotel|regalos?|capricho|gustos?|deseos?|belleza|peluqueria|estetica|salon|spa|joyeria|reloj|perfume|decoracion|hobby|hobbies)\b/i;

const REGEX_SIEMPRE_ESENCIAL_O_SISTEMA =
  /^(pago de pr[eé]stamo|pago de tarjeta|pago de membres[ií]a|pago de servicio|desembolso|salario|negocio propio|otro ingreso|ahorro|inversi[oó]n|emergencia|cuenta corriente)$/i;

export function esNombreDeseoNoEsencial(nombre) {
  const n = (nombre || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
  if (!n) return false;
  return REGEX_DESEO_NO_ESENCIAL.test(n);
}

/**
 * Determina si una categoría es "No esencial / Deseo" y por lo tanto
 * requiere obligatoriamente puntos generados para presupuestarla o gastar en ella.
 *
 * Precedencia:
 * 1. Categorías del sistema / compromisos (préstamos, tarjetas, servicios, ingresos) -> false.
 * 2. Si el objeto de categoría tiene `soloAsignablePorPuntos === true` o `esNoEsencial === true` -> true.
 * 3. Si el objeto de categoría tiene `esNoEsencial === false` (marcada explícitamente como Esencial) -> false.
 * 4. Si `clasificacion === "Deseo"` -> true.
 * 5. Si en la metodología de presupuesto está asignada al pilar `"deseo"` -> true.
 * 6. Si su nombre coincide con categorías de deseo/no esenciales (ej. Ropa, Entretenimiento, Cine, Salidas...) -> true.
 */
export function esCategoriaNoEsencial(categoriaObjOrList, categoryName = null, pilaresGuardados = {}) {
  let catObj = null;
  let nombre = categoryName;

  if (Array.isArray(categoriaObjOrList)) {
    const norm = (categoryName || "").trim().toLowerCase();
    catObj = categoriaObjOrList.find((c) => (c?.nombre || "").trim().toLowerCase() === norm) || null;
  } else if (categoriaObjOrList && typeof categoriaObjOrList === "object") {
    catObj = categoriaObjOrList;
    if (!nombre) nombre = catObj.nombre;
  }

  const nombreFinal = (nombre || "").trim();
  if (nombreFinal && REGEX_SIEMPRE_ESENCIAL_O_SISTEMA.test(nombreFinal)) {
    return false;
  }

  if (catObj) {
    if (catObj.soloAsignablePorPuntos === true || catObj.esNoEsencial === true) return true;
    if (catObj.esNoEsencial === false) return false;
    if (catObj.clasificacion === "Deseo") return true;
  }

  if (!nombreFinal) return false;

  if (pilaresGuardados && pilaresGuardados[nombreFinal]) {
    return pilaresGuardados[nombreFinal] === "deseo";
  }

  return esNombreDeseoNoEsencial(nombreFinal);
}

/**
 * Calcula en cliente si un gasto en una categoría no esencial cuenta con respaldo
 * suficiente de puntos (sumando cupo ya canjeado en la quincena + saldo de puntos disponible).
 */
export function evaluarCoberturaPuntosNoEsencial({
  categoria,
  monto,
  fecha,
  puntosDisponibles = 0,
  puntosHistorial = [],
  movimientos = [],
  diasCobro = null,
}) {
  const montoNum = Math.max(Number(monto) || 0, 0);
  const fechaEfectiva = fecha || new Date().toISOString().slice(0, 10);
  const q = clasificarFecha(fechaEfectiva, diasCobro);
  const normCat = (categoria || "").trim().toLowerCase();

  let cupoCanjeadoTotal = 0;
  for (const h of puntosHistorial || []) {
    if (!h || h.revertido) continue;
    if (h.tipo !== "canje" && h.tipo !== "usoNoEsencial") continue;
    if ((h.categoria || "").trim().toLowerCase() !== normCat) continue;
    if (Number(h.year) !== q.year || Number(h.month) !== q.month || h.quincena !== q.quincena) continue;
    cupoCanjeadoTotal += Math.abs(Number(h.monto ?? h.puntos) || 0);
  }

  let gastadoPrevio = 0;
  for (const m of movimientos || []) {
    if (!m || m.type !== "Gasto") continue;
    if ((m.category || "").trim().toLowerCase() !== normCat) continue;
    if (!m.date) continue;
    const mq = clasificarFecha(m.date, diasCobro);
    if (mq.year !== q.year || mq.month !== q.month || mq.quincena !== q.quincena) continue;
    gastadoPrevio += Number(m.amount) || 0;
  }

  const cupoCanjeadoDisponible = Math.max(cupoCanjeadoTotal - gastadoPrevio, 0);
  const puntosFaltantes = Math.max(Math.round(montoNum - cupoCanjeadoDisponible), 0);
  const ptsDisp = Math.max(Math.round(Number(puntosDisponibles) || 0), 0);
  const cubre = puntosFaltantes <= ptsDisp;
  const deficitPuntos = cubre ? 0 : puntosFaltantes - ptsDisp;

  return {
    quincena: q,
    cupoCanjeadoTotal,
    gastadoPrevio,
    cupoCanjeadoDisponible,
    puntosNecesarios: puntosFaltantes,
    puntosDisponibles: ptsDisp,
    cubre,
    deficitPuntos,
  };
}
