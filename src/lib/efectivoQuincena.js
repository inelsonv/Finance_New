// Cuánto efectivo hay que retirar para los gastos de una quincena: partidas del
// checklist pendientes cuyo método es Efectivo. Se avisa el día antes del cobro,
// el día del cobro y los dos siguientes.
import { generarPlanChecklistPeriodo } from "./generadorChecklistItems";
import { clasificarFecha, fechaStrEnZona, rangoFechasQuincenaConfigurado, sumarDiasAFechaStr } from "./quincenaConfig";

const DIAS_AVISO_DESPUES = 2;

function esEfectivo(it, guardado) {
  if (it.esPrestamo || it.esTarjeta || it.montoUSD != null) return false;
  const metodo = String(guardado?.metodoPago || it.metodoDefault || "").trim().toLowerCase();
  // Una categoría sin método definido se muestra como Efectivo en la app.
  return metodo === "efectivo" || (!metodo && Boolean(it.categoriaPresupuestoKey));
}

export function evaluarEfectivoQuincena({
  hoyStr = fechaStrEnZona(new Date()),
  diasCobro = [15, 30],
  presupuesto = {},
  presupuestoYear,
  checklistTodos = {},
  ...datos
}) {
  // Con el cobro mañana ya interesa la quincena que empieza, no la que termina.
  const periodo = clasificarFecha(sumarDiasAFechaStr(hoyStr, 1), diasCobro);
  if (!periodo || (presupuestoYear && Number(presupuestoYear) !== periodo.year)) return null;
  const rango = rangoFechasQuincenaConfigurado(periodo.year, periodo.month, periodo.quincena, diasCobro);
  const inicio = rango?.fechaInicio;
  if (!inicio || hoyStr < sumarDiasAFechaStr(inicio, -1) || hoyStr > sumarDiasAFechaStr(inicio, DIAS_AVISO_DESPUES)) {
    return null;
  }

  const periodoKey = `${periodo.year}-${periodo.month}-${periodo.quincena}`;
  const checklist = checklistTodos?.[periodoKey] || {};
  const plan = generarPlanChecklistPeriodo({ ...datos, periodo, presupuesto, presupuestoYear, checklist, diasCobro });
  const partidas = [];
  for (const it of plan?.items || []) {
    const guardado = checklist.items?.[it.key] || {};
    if (guardado.pagado || it.bloqueadoPagado || it.pagadoPorMovimiento || !esEfectivo(it, guardado)) continue;
    const gastado = it.esConsumoGradual ? Number(it.gastadoReal) || 0 : 0;
    const monto = Math.round(((Number(it.monto) || 0) - gastado) * 100) / 100;
    if (monto > 0) partidas.push({ nombre: it.nombre, monto });
  }
  if (partidas.length === 0) return null;
  partidas.sort((a, b) => b.monto - a.monto);
  return {
    periodo: { year: periodo.year, month: periodo.month, quincena: periodo.quincena },
    periodoKey,
    fechaCobro: inicio,
    esManana: hoyStr < inicio,
    total: Math.round(partidas.reduce((s, p) => s + p.monto, 0) * 100) / 100,
    partidas,
  };
}

// ── Prueba manual: muestra el aviso como si hoy fuera el próximo día de cobro ──
// Solo vive en esta pestaña hasta recargar; no guarda nada.
export const EFECTIVO_PRUEBA_EVENT = "smart-finance-prueba-efectivo";
let pruebaActual = null;

export function leerPruebaEfectivo() {
  return pruebaActual;
}

export function simularEfectivoProximoCobro(datos) {
  const hoy = datos.hoyStr || fechaStrEnZona(new Date());
  for (let i = 0; i <= 62; i++) {
    const hoyStr = sumarDiasAFechaStr(hoy, i);
    const efectivo = evaluarEfectivoQuincena({ ...datos, hoyStr });
    if (efectivo && efectivo.fechaCobro === hoyStr) {
      pruebaActual = { efectivo, creadaEnMs: Date.now() };
      window.dispatchEvent(new CustomEvent(EFECTIVO_PRUEBA_EVENT));
      return efectivo;
    }
  }
  return null;
}
