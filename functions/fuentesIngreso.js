// Lectura de la configuración de nómina y otras fuentes de ingreso para el
// conector MCP. Solo cálculos: este módulo nunca escribe en Firestore.
//
// Réplica de src/lib/deduccionesLey.js y src/lib/presupuestoIngreso.js, porque
// las Cloud Functions no pueden importar desde src/. Si cambian las tasas, los
// tramos del ISR o los valores por defecto allá, hay que cambiarlos aquí.

const TASA_AFP = 0.0287;
const TASA_SFS = 0.0304;
const TRAMOS_ISR_ANUAL = [
  { desde: 0, hasta: 416220, tasa: 0, base: 0 },
  { desde: 416220, hasta: 624329, tasa: 0.15, base: 0 },
  { desde: 624329, hasta: 867123, tasa: 0.2, base: 31216 },
  { desde: 867123, hasta: Infinity, tasa: 0.25, base: 79776 },
];
const FACTOR_MENSUAL = { semanal: 52 / 12, quincenal: 2, mensual: 1, anual: 1 / 12, "único": 0 };

const redondear = (n) => Math.round((Number(n) || 0) * 100) / 100;
const entre = (valor, defecto, max) => Math.min(Math.max(Math.round(Number(valor) || defecto), 1), max);
const esInactiva = (f) => String(f.estado || "").toLowerCase() === "inactivo";

function calcularDeducciones(bruto) {
  if (!(bruto > 0)) return { afp: 0, sfs: 0, isr: 0, total: 0, neto: 0 };
  const afp = redondear(bruto * TASA_AFP);
  const sfs = redondear(bruto * TASA_SFS);
  const anual = bruto * 12;
  const gravable = anual - anual * TASA_AFP - anual * TASA_SFS;
  const tramo = TRAMOS_ISR_ANUAL.find((t) => gravable <= t.hasta);
  const isr = redondear((tramo.tasa === 0 ? 0 : tramo.base + (gravable - tramo.desde) * tramo.tasa) / 12);
  const total = redondear(afp + sfs + isr);
  return { afp, sfs, isr, total, neto: redondear(bruto - total) };
}

function fechaEnAnio(year, mes, dia) {
  const d = Math.min(dia, new Date(year, mes, 0).getDate());
  return `${year}-${String(mes).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function formatearFuenteIngresoMcp(f, year) {
  const montoPorPago = Number(f.montoEsperado ?? f.monto ?? f.montoNeto ?? f.salario) || 0;
  const registrado = montoPorPago > 0;
  const factor = FACTOR_MENSUAL[String(f.frecuencia || "").toLowerCase()] ?? 1;
  const bruto = montoPorPago * factor;
  const aplicaLey = Boolean(f.aplicaDeduccionesLey);
  const ded = aplicaLey ? calcularDeducciones(bruto) : null;
  const neto = ded ? ded.neto : bruto;

  const esSalario = String(f.tipo || "").toLowerCase() === "salario" || aplicaLey;
  const esBellon = /bell[oó]n/i.test(f.nombre || "");
  const beneficio = (aplica, mes, dia, montoFijo, montoEstimado) => {
    if (!esSalario || !(aplica === undefined ? true : aplica)) return { aplica: false };
    const fijo = Number(montoFijo) > 0;
    return {
      aplica: true,
      fecha: fechaEnAnio(year, mes, dia),
      monto: fijo ? Number(montoFijo) : registrado && bruto > 0 ? redondear(montoEstimado) : "sin registrar",
      origenMonto: fijo ? "registrado por el usuario" : "estimado según el sueldo bruto",
    };
  };
  const diasBonificacion = Number(f.diasBonificacion) > 0 ? Number(f.diasBonificacion) : 45;
  const bonificacion = beneficio(
    f.aplicaBonificacion,
    entre(f.mesBonificacion, esBellon ? 7 : 4, 12),
    entre(f.diaBonificacion, esBellon ? 30 : 20, 31),
    f.montoBonificacion,
    bruto * (diasBonificacion / 30)
  );
  if (bonificacion.aplica) bonificacion.dias = diasBonificacion;

  // codigoEmpleado y notas se omiten a propósito: no hacen falta para planificar.
  return {
    id: f.id,
    nombre: f.nombre || "Fuente de ingreso",
    tipo: f.tipo || "",
    entidad: f.entidadName || "",
    estado: esInactiva(f) ? "Inactivo" : f.estado || "Activo",
    frecuencia: f.frecuencia || "sin registrar",
    diasPago: f.diaPago || "sin registrar",
    montoPorPago: registrado ? redondear(montoPorPago) : "sin registrar",
    brutoMensual: registrado ? redondear(bruto) : "sin registrar",
    aplicaDeduccionesLey: aplicaLey,
    deduccionesMensuales: registrado && ded ? { afp: ded.afp, sfs: ded.sfs, isr: ded.isr, total: ded.total } : null,
    netoMensual: registrado ? redondear(neto) : "sin registrar",
    netoPorPago: registrado ? redondear(factor > 0 ? neto / factor : montoPorPago) : "sin registrar",
    diasVacacionesAnuales: f.diasVacacionesAnuales ?? "sin registrar",
    dobleSueldo: beneficio(
      f.aplicaDobleSueldo,
      entre(f.mesDobleSueldo, 12, 12),
      entre(f.diaDobleSueldo, 15, 31),
      f.montoDobleSueldo,
      bruto
    ),
    bonificacion,
  };
}

function construirFuentesIngresoMcp(fuentes, { year, incluirInactivas = false } = {}) {
  const lista = (fuentes || [])
    .filter((f) => incluirInactivas || !esInactiva(f))
    .sort((a, b) => String(a.nombre || "").localeCompare(String(b.nombre || "")))
    .map((f) => formatearFuenteIngresoMcp(f, year));
  const activas = lista.filter((f) => f.estado !== "Inactivo");
  const sumar = (campo) =>
    redondear(activas.reduce((s, f) => s + (typeof f[campo] === "number" ? f[campo] : 0), 0));
  return {
    anio: year,
    totalBrutoMensual: sumar("brutoMensual"),
    totalNetoMensual: sumar("netoMensual"),
    fuentesSinMonto: activas.filter((f) => f.montoPorPago === "sin registrar").map((f) => f.nombre),
    nota: "Ingreso configurado (esperado), no cobrado. El neto descuenta solo AFP, SFS e ISR calculados por la app; no incluye préstamos ni otros descuentos de nómina.",
    fuentes: lista,
  };
}

module.exports = { construirFuentesIngresoMcp };
