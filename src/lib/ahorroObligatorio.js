// Lógica central para Ahorro Obligatorio mínimo y Priorización de Deudas (>30% endeudamiento).
import { calcularCompromisoPrestamosEndeudamiento } from "./endeudamiento";
import { ingresoMensualNeto } from "./deduccionesLey";
import { rangoFechasQuincenaConfigurado } from "./quincenaConfig";

export const MONTO_MINIMO_AHORRO_DEFAULT = 1000;
export const UMBRAL_ENDEUDAMIENTO_DEFAULT = 30;

export function calcularIngresoMensualActivo(fuentesIngreso = []) {
  const activas = (Array.isArray(fuentesIngreso) ? fuentesIngreso : []).filter(
    (f) => f && f.estado !== "Inactivo" && f.estado !== "inactivo" && f.frecuencia !== "Puntual"
  );
  return Number(ingresoMensualNeto(activas)) || 0;
}

export function calcularNivelEndeudamientoActual({
  fuentesIngreso = [],
  prestamos = [],
  tarjetas = [],
  movimientos = [],
} = {}) {
  const ingresoMensual = calcularIngresoMensualActivo(fuentesIngreso);
  const cuotaPrestamosMensual = calcularCompromisoPrestamosEndeudamiento(prestamos, movimientos).total;
  const pagoTarjetasMensual = (tarjetas || [])
    .filter((t) => t && t.estado === "Activa")
    .reduce((s, t) => s + (Number(t.pagoMinimo) || 0), 0);
  const totalCompromiso = cuotaPrestamosMensual + pagoTarjetasMensual;
  const nivelEndeudamiento = ingresoMensual > 0 ? (totalCompromiso / ingresoMensual) * 100 : 0;

  return {
    ingresoMensual,
    cuotaPrestamosMensual,
    pagoTarjetasMensual,
    totalCompromiso,
    nivelEndeudamiento: Math.round(nivelEndeudamiento * 10) / 10,
  };
}

export function esMovimientoAhorro(mov) {
  if (!mov) return false;
  const cat = String(mov.category || "").toLowerCase().trim();
  const desc = String(mov.description || "").toLowerCase().trim();
  if (cat === "ahorro" || cat === "meta de ahorro" || cat === "aporte a ahorro") return true;
  if (cat.includes("ahorro") || desc.includes("ahorro obligatorio")) return true;
  return false;
}

export function esItemAhorro(item) {
  if (!item) return false;
  if (item.esMetaAhorro) return true;
  const nombre = String(item.nombre || item.key || "").toLowerCase().trim();
  return nombre === "ahorro" || nombre.startsWith("ahorro ") || nombre.startsWith("meta: ") || nombre.includes("ahorro obligatorio");
}

export function esItemDeuda(item) {
  if (!item) return false;
  return Boolean(item.esPrestamo || item.esTarjeta);
}

export function calcularAhorroEnPeriodo({ movimientos = [], periodo, diasCobro = [15, 30] } = {}) {
  if (!periodo?.year || !periodo?.month || !periodo?.quincena) return 0;
  const { fechaInicio, fechaFin } = rangoFechasQuincenaConfigurado(
    periodo.year,
    periodo.month,
    periodo.quincena,
    diasCobro
  );
  const periodoKey = `${periodo.year}-${periodo.month}-${periodo.quincena}`;

  return (movimientos || []).reduce((sum, m) => {
    if (!esMovimientoAhorro(m)) return sum;
    const am = Number(m.amount) || 0;
    if (am <= 0) return sum;
    const enRangoFecha = m.date && m.date >= fechaInicio && m.date <= fechaFin;
    const mismoPeriodoOrigen = m.origenChecklist?.periodoKey === periodoKey;
    if (enRangoFecha || mismoPeriodoOrigen) {
      return sum + am;
    }
    return sum;
  }, 0);
}

export function evaluarReglaAhorroObligatorio({
  ahorroConfig = null,
  fuentesIngreso = [],
  prestamos = [],
  tarjetas = [],
  movimientos = [],
  periodo = null,
  diasCobro = [15, 30],
} = {}) {
  const obligatorio = Boolean(ahorroConfig?.obligatorio);
  const montoMinimo =
    Number.isFinite(Number(ahorroConfig?.montoMinimoObligatorio)) && Number(ahorroConfig?.montoMinimoObligatorio) > 0
      ? Number(ahorroConfig.montoMinimoObligatorio)
      : MONTO_MINIMO_AHORRO_DEFAULT;
  const umbralMax =
    Number.isFinite(Number(ahorroConfig?.umbralEndeudamientoMax)) && Number(ahorroConfig?.umbralEndeudamientoMax) > 0
      ? Number(ahorroConfig.umbralEndeudamientoMax)
      : UMBRAL_ENDEUDAMIENTO_DEFAULT;
  const priorizarDeudasSobreUmbral = ahorroConfig?.priorizarDeudasSobreUmbral !== false;

  const endeudamiento = calcularNivelEndeudamientoActual({
    fuentesIngreso,
    prestamos,
    tarjetas,
    movimientos,
  });
  const endeudamientoAlto = endeudamiento.nivelEndeudamiento > umbralMax;

  const ahorradoPeriodo = periodo
    ? calcularAhorroEnPeriodo({ movimientos, periodo, diasCobro })
    : 0;
  const faltanteAhorro = Math.max(Math.round((montoMinimo - ahorradoPeriodo) * 100) / 100, 0);
  const ahorroCumplido = faltanteAhorro <= 0;

  // Regla principal: si ahorro obligatorio está activo y el endeudamiento está dentro del límite (<= 30%),
  // bloquea marcar cualquier gasto en el checklist hasta ahorrar el mínimo configurado.
  const bloqueaGastosChecklist = obligatorio && !endeudamientoAlto && !ahorroCumplido;

  // Si el endeudamiento supera el límite (> 30%), pausa el ahorro obligatorio y prioriza el pago de deudas.
  const priorizarDeudas = priorizarDeudasSobreUmbral && endeudamientoAlto;

  return {
    obligatorio,
    montoMinimo,
    umbralMax,
    priorizarDeudasSobreUmbral,
    ...endeudamiento,
    endeudamientoAlto,
    ahorradoPeriodo,
    faltanteAhorro,
    ahorroCumplido,
    bloqueaGastosChecklist,
    priorizarDeudas,
  };
}
