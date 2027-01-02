import { clasificarFecha, rangoFechasQuincenaConfigurado } from "./quincenaConfig";
import { esCuotaDivididaEnMes, estaPrestamoQuincenalActivoEnPeriodo, obtenerDiaPagoQuincenalEnMes } from "./prestamoDivision";
import { calcularSaldoPendientePrestamo } from "./cuentasSaldo";
import { esMicrocreditoPrestamo, pagadoDePrestamo, tituloPrestamo } from "./endeudamiento";
import { contratoActivoEnMes, calcularQuincenaEfectivaContrato } from "../components/Contratos";

const MESES_LARGO = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];

function numSeguro(val) {
  if (typeof val === "number") return Number.isFinite(val) ? val : 0;
  const parsed = parseFloat(String(val ?? "").replace(/,/g, "").trim());
  return Number.isFinite(parsed) ? parsed : 0;
}

export function formatearFechaLargaEs(fechaStr) {
  if (!fechaStr || typeof fechaStr !== "string") return "";
  const parts = fechaStr.split("-").map(Number);
  if (parts.length < 3 || parts.some(isNaN)) return fechaStr;
  const [y, m, d] = parts;
  return `${d} de ${(MESES_LARGO[m - 1] || "").toLowerCase()} de ${y}`;
}

export function formatearEtiquetaPeriodo(periodo, diasCobro = [15, 30]) {
  if (!periodo) return "";
  const num = parseInt(String(periodo.quincena || "Q1").replace("Q", ""), 10) || 1;
  const ord = num === 1 ? "1ª" : num === 2 ? "2ª" : `${num}ª`;
  const nombreMes = MESES_LARGO[(periodo.month || 1) - 1] || "";
  const rango = rangoFechasQuincenaConfigurado(periodo.year, periodo.month, periodo.quincena, diasCobro);
  let rangoTxt = "";
  if (rango?.fechaInicio && rango?.fechaFin) {
    const [yi, mi, di] = rango.fechaInicio.split("-").map(Number);
    const [yf, mf, df] = rango.fechaFin.split("-").map(Number);
    const mesI = (MESES_LARGO[mi - 1] || "").slice(0, 3).toLowerCase();
    const mesF = (MESES_LARGO[mf - 1] || "").slice(0, 3).toLowerCase();
    rangoTxt =
      mi === mf && yi === yf
        ? ` (${di} al ${df} de ${mesF})`
        : ` (${di} ${mesI} al ${df} ${mesF})`;
  }
  return `${ord} Quincena · ${nombreMes} ${periodo.year}${rangoTxt}`;
}

/**
 * Construye el desglose COMPLETO de lo presupuestado para una quincena específica:
 * - Categorías de gasto presupuestadas (presupuestos/{year})
 * - Préstamos activos con cuota programada en la quincena (respetando overrides, división y fechas)
 * - Tarjetas de crédito (abonos/mínimos presupuestados)
 * - Contratos activos
 * - Eventos/citas agendados con monto estimado
 */
export function construirPresupuestoDetalladoQuincena({
  periodo,
  presupuesto = {},
  categoriasGasto = [],
  prestamos = [],
  tarjetas = [],
  contratos = [],
  movimientos = [],
  eventos = [],
  checklist = {},
  diasCobro = [15, 30],
  tipoCambio,
}) {
  if (!periodo) {
    return {
      items: [],
      totales: { total: 0, pagado: 0, pendiente: 0 },
      resumenPorMetodo: [],
      rango: null,
    };
  }

  const { year, month, quincena } = periodo;
  const rango = rangoFechasQuincenaConfigurado(year, month, quincena, diasCobro);
  const { fechaInicio, fechaFin } = rango;
  const items = [];

  const categoriasMap = new Map();
  for (const c of categoriasGasto || []) {
    if (c?.nombre) categoriasMap.set(c.nombre.trim().toLowerCase(), c);
  }

  const estaEliminado = (keys = []) =>
    keys.some((k) => k && checklist?.items?.[k]?.eliminado === true);

  // 1. Categorías de gasto presupuestadas
  const nombresCategorias = new Set();
  for (const c of categoriasGasto || []) {
    if (c?.nombre) nombresCategorias.add(c.nombre.trim());
  }
  for (const pk of Object.keys(presupuesto || {})) {
    if (pk && typeof pk === "string" && !pk.startsWith("_")) {
      nombresCategorias.add(pk.trim());
    }
  }

  const categoriasAgregadas = new Set();
  for (const nombreCat of nombresCategorias) {
    const lower = nombreCat.toLowerCase();
    if (categoriasAgregadas.has(lower)) continue;

    let catData = presupuesto?.[nombreCat];
    let catKeyPresup = nombreCat;
    if (!catData) {
      for (const [pk, pv] of Object.entries(presupuesto || {})) {
        if (pk.trim().toLowerCase() === lower) {
          catData = pv;
          catKeyPresup = pk;
          break;
        }
      }
    }

    const mesStr = String(month);
    const mesPad = mesStr.padStart(2, "0");
    const valMes = catData?.[mesStr] ?? catData?.[month] ?? catData?.[mesPad];
    const montoBase = numSeguro(valMes?.[quincena]);
    if (montoBase <= 0) continue;

    categoriasAgregadas.add(lower);
    const c = categoriasMap.get(lower) || { nombre: nombreCat, clasificacion: "Fijo" };
    const itemKey = c.nombre || nombreCat;
    if (estaEliminado([itemKey, nombreCat, c.nombre, catKeyPresup])) continue;

    const saved = checklist?.items?.[itemKey] || checklist?.items?.[catKeyPresup] || {};
    const montoFinal = saved?.montoOverride != null ? numSeguro(saved.montoOverride) : montoBase;
    if (montoFinal <= 0) continue;

    items.push({
      key: itemKey,
      nombre: c.nombre || nombreCat,
      monto: Math.round(montoFinal * 100) / 100,
      montoPresupuestado: Math.round(montoBase * 100) / 100,
      metodoDefault: saved?.metodoPago || c.metodoPagoDefault || "Sin definir",
      clasificacion: c.clasificacion || "Fijo",
      esPrestamo: false,
      esTarjeta: false,
      pagado: Boolean(saved?.pagado),
    });
  }

  // 2. Préstamos activos presupuestados para esta quincena
  for (const p of prestamos || []) {
    if (!p || esMicrocreditoPrestamo(p) || p.estado !== "Activo") continue;
    const baseKey = `prestamo-${p.id}`;
    if (estaEliminado([baseKey])) continue;

    let montoAbonado = 0;
    let ultimoMetodo = "";
    for (const m of movimientos || []) {
      if (!m || (m.category !== "Pago de préstamo" && m.type !== "Pago de préstamo")) continue;
      const coincide =
        m.prestamoId === p.id || (m.prestamoNumero && p.numero && m.prestamoNumero === p.numero);
      if (!coincide) continue;
      const fechaMov = String(m.date || "").slice(0, 10);
      const infoMov = fechaMov ? clasificarFecha(fechaMov, diasCobro) : null;
      if (infoMov && infoMov.year === year && infoMov.month === month && infoMov.quincena === quincena) {
        const am = Number(m.amount) || 0;
        if (am > 0) {
          montoAbonado += am;
          if (m.metodoPago) ultimoMetodo = m.metodoPago;
        }
      }
    }

    let montoPresupuestado = 0;
    let fechaCuotaRef = null;
    const ovKey = `${year}-${month}-${quincena}`;

    if (p.presupuestoOverrides && Object.prototype.hasOwnProperty.call(p.presupuestoOverrides, ovKey)) {
      const ovMonto = Number(p.presupuestoOverrides[ovKey]);
      if (Number.isFinite(ovMonto)) montoPresupuestado = Math.max(ovMonto, 0);
    } else if (p.frecuenciaCuota === "Personalizado") {
      const pagadoPers = pagadoDePrestamo(p, movimientos);
      const pendPers = calcularSaldoPendientePrestamo(p, pagadoPers);
      const rowsValidas = (p.cuotasPersonalizadas || []).filter((c) => c && c.fecha);
      const sinMontoCount = rowsValidas.filter((c) => !(Number(c.monto) > 0)).length;
      const sumExplicit = rowsValidas.reduce((s, c) => s + (Number(c.monto) > 0 ? Number(c.monto) : 0), 0);
      const montoFallback =
        sinMontoCount > 0 ? Math.max(pendPers - Math.max(sumExplicit - pagadoPers, 0), 0) / sinMontoCount : 0;

      for (const c of rowsValidas) {
        if (c.fecha >= fechaInicio && c.fecha <= fechaFin) {
          const montoRow = Number(c.monto) > 0 ? Number(c.monto) : Math.round(montoFallback * 100) / 100;
          if (montoRow > 0) {
            montoPresupuestado += montoRow;
            fechaCuotaRef = fechaCuotaRef || c.fecha;
          }
        }
      }
    } else if (p.frecuenciaCuota === "Fecha límite" && p.fechaLimite) {
      if (p.fechaLimite >= fechaInicio && p.fechaLimite <= fechaFin) {
        const pagadoLim = pagadoDePrestamo(p, movimientos);
        montoPresupuestado = Math.max(calcularSaldoPendientePrestamo(p, pagadoLim), 0);
        fechaCuotaRef = p.fechaLimite;
      }
    } else if (p.frecuenciaCuota === "Quincenal") {
      if (estaPrestamoQuincenalActivoEnPeriodo(p, year, month, quincena)) {
        montoPresupuestado = Number(p.cuota) || 0;
        const diaQ = obtenerDiaPagoQuincenalEnMes(p, year, month, quincena);
        fechaCuotaRef = `${year}-${String(month).padStart(2, "0")}-${String(diaQ).padStart(2, "0")}`;
      }
    } else if (p.fechaInicio && typeof p.fechaInicio === "string" && p.cuota) {
      const parts = p.fechaInicio.split("-").map(Number);
      const [sy, sm, sd] = parts;
      if (sy && sm) {
        const mesesTotales = p.plazoUnidad === "años" ? (p.plazo || 0) * 12 : p.plazo || 0;
        const offset = (year - sy) * 12 + (month - sm);
        const activo = offset >= 0 && offset < mesesTotales;
        const quincenaCuota = sd && sd >= 15 ? "Q2" : "Q1";

        const overrides = p.quincenaOverrides || {};
        const overrideEsteMesRaw = overrides[`${month}-${year}`];
        const overrideEsteMes =
          overrideEsteMesRaw && typeof overrideEsteMesRaw === "object" ? overrideEsteMesRaw : null;

        if (esCuotaDivididaEnMes(p, month, year)) {
          const q1Monto = p.cuotaQ1 != null ? Number(p.cuotaQ1) : Math.round((Number(p.cuota) || 0) / 2);
          const q2Monto = p.cuotaQ2 != null ? Number(p.cuotaQ2) : (Number(p.cuota) || 0) - q1Monto;
          const montoQ = quincena === "Q1" ? q1Monto : q2Monto;
          if (activo && !overrideEsteMes) montoPresupuestado += montoQ;
          for (const destino of Object.values(overrides)) {
            if (destino && typeof destino === "object" && destino.year === year && destino.month === month && destino.quincena === quincena) {
              montoPresupuestado += montoQ;
            }
          }
        } else {
          if (activo && !overrideEsteMes && quincenaCuota === quincena) {
            montoPresupuestado += Number(p.cuota) || 0;
          }
          for (const destino of Object.values(overrides)) {
            if (destino && typeof destino === "object" && destino.year === year && destino.month === month && destino.quincena === quincena) {
              montoPresupuestado += Number(p.cuota) || 0;
            }
          }
        }
      }
    }

    const savedLoan = checklist?.items?.[baseKey] || {};
    const montoOverride = savedLoan?.montoOverride != null ? Number(savedLoan.montoOverride) : null;
    const montoFinal =
      montoAbonado > 0
        ? Math.max(montoPresupuestado, montoAbonado)
        : montoOverride != null
          ? montoOverride
          : montoPresupuestado;

    if (montoFinal <= 0) continue;

    items.push({
      key: baseKey,
      nombre: tituloPrestamo(p),
      monto: Math.round(montoFinal * 100) / 100,
      montoPresupuestado: Math.round(montoPresupuestado * 100) / 100,
      metodoDefault: ultimoMetodo || savedLoan?.metodoPago || p.metodoPago || "Transferencia",
      clasificacion: "Fijo",
      esPrestamo: true,
      prestamoId: p.id,
      fechaCuota: fechaCuotaRef,
      pagado: montoAbonado > 0 || Boolean(savedLoan?.pagado),
    });
  }

  // 3. Contratos activos
  for (const c of contratos || []) {
    if (!c || c.estado !== "Activo") continue;
    const contractKey = `contrato-${c.id}`;
    if (estaEliminado([contractKey, `Contrato ${c.nombre}`])) continue;

    const ovKey = `${year}-${month}-${quincena}`;
    let monto = 0;
    if (c.presupuestoOverrides && Object.prototype.hasOwnProperty.call(c.presupuestoOverrides, ovKey)) {
      monto = Math.max(Number(c.presupuestoOverrides[ovKey]) || 0, 0);
    } else if (c.diaPago && c.montoEstimado) {
      for (const offset of [0, -1]) {
        let mesFac = month + offset;
        let yearFac = year;
        if (mesFac < 1) {
          mesFac = 12;
          yearFac -= 1;
        }
        if (!contratoActivoEnMes(c, yearFac, mesFac)) continue;
        const efectivo = calcularQuincenaEfectivaContrato(c.diaPago, c.diasGracia, yearFac, mesFac);
        if (efectivo && efectivo.year === year && efectivo.month === month && efectivo.quincena === quincena) {
          monto = Number(c.montoEstimado) || 0;
          break;
        }
      }
    }

    const saved = checklist?.items?.[contractKey] || {};
    const montoFinal = saved?.montoOverride != null ? Number(saved.montoOverride) : monto;
    if (montoFinal <= 0) continue;

    items.push({
      key: contractKey,
      nombre: `Contrato ${c.nombre}${c.entidadName ? " · " + c.entidadName : ""}`,
      monto: Math.round(montoFinal * 100) / 100,
      montoPresupuestado: Math.round(monto * 100) / 100,
      metodoDefault: saved?.metodoPago || c.metodoPago || "Sin definir",
      clasificacion: "Fijo",
      esContrato: true,
      pagado: Boolean(saved?.pagado),
    });
  }

  // 4. Tarjetas de crédito presupuestadas
  const aplicaTarjetas = year > 2026 || (year === 2026 && month >= 11);
  for (const t of tarjetas || []) {
    if (!t || (t.estado && t.estado !== "Activa")) continue;
    const diaPago = Number(t.fechaPago) || 20;
    const q = diaPago >= 15 ? "Q2" : "Q1";

    const ovKeyRD = `${year}-${month}-${quincena}-RD`;
    const ovKeyLegacy = `${year}-${month}-${quincena}`;
    const tieneOvRD = Boolean(
      t.presupuestoOverrides &&
        (Object.prototype.hasOwnProperty.call(t.presupuestoOverrides, ovKeyRD) ||
          Object.prototype.hasOwnProperty.call(t.presupuestoOverrides, ovKeyLegacy))
    );
    const montoOvRD = tieneOvRD
      ? Number(
          Object.prototype.hasOwnProperty.call(t.presupuestoOverrides, ovKeyRD)
            ? t.presupuestoOverrides[ovKeyRD]
            : t.presupuestoOverrides[ovKeyLegacy]
        )
      : null;

    if (tieneOvRD && Number.isFinite(montoOvRD) && montoOvRD > 0) {
      const k = `tarjeta-${t.id}-rd-${year}-${month}${q === quincena ? "" : `-${quincena}`}`;
      if (!estaEliminado([k])) {
        const saved = checklist?.items?.[k] || {};
        items.push({
          key: k,
          nombre: `Tarjeta ${t.alias || t.nombre} — abono presupuestado`,
          monto: Math.round(montoOvRD * 100) / 100,
          montoPresupuestado: Math.round(montoOvRD * 100) / 100,
          metodoDefault: saved?.metodoPago || t.metodoPago || "Transferencia",
          clasificacion: "Fijo",
          esTarjeta: true,
          pagado: Boolean(saved?.pagado),
        });
      }
    } else if (aplicaTarjetas && q === quincena) {
      const saldoRD = Number(t.saldoActual) || 0;
      const pagoMinRD = Number(t.pagoMinimo) || 0;
      if (saldoRD > 0 && pagoMinRD > 0) {
        const k = `tarjeta-${t.id}-rd-${year}-${month}`;
        if (!estaEliminado([k])) {
          const saved = checklist?.items?.[k] || {};
          items.push({
            key: k,
            nombre: `Tarjeta ${t.alias || t.nombre} — pago mínimo`,
            monto: Math.round(pagoMinRD * 100) / 100,
            montoPresupuestado: Math.round(pagoMinRD * 100) / 100,
            metodoDefault: saved?.metodoPago || t.metodoPago || "Transferencia",
            clasificacion: "Fijo",
            esTarjeta: true,
            pagado: Boolean(saved?.pagado),
          });
        }
      }
    }

    const ovKeyUSD = `${year}-${month}-${quincena}-USD`;
    const tieneOvUSD = Boolean(
      t.presupuestoOverrides && Object.prototype.hasOwnProperty.call(t.presupuestoOverrides, ovKeyUSD)
    );
    const montoOvUSD = tieneOvUSD ? Number(t.presupuestoOverrides[ovKeyUSD]) : null;
    if (tieneOvUSD && Number.isFinite(montoOvUSD) && montoOvUSD > 0) {
      const k = `tarjeta-${t.id}-usd-${year}-${month}${q === quincena ? "" : `-${quincena}`}`;
      if (!estaEliminado([k])) {
        const saved = checklist?.items?.[k] || {};
        items.push({
          key: k,
          nombre: `Tarjeta ${t.alias || t.nombre} — abono presupuestado (USD)`,
          monto: Math.round(montoOvUSD * 100) / 100,
          montoPresupuestado: Math.round(montoOvUSD * 100) / 100,
          metodoDefault: saved?.metodoPago || t.metodoPago || "Transferencia",
          clasificacion: "Fijo",
          esTarjeta: true,
          pagado: Boolean(saved?.pagado),
        });
      }
    } else if (aplicaTarjetas && t.tieneMonedaSecundaria && q === quincena) {
      const saldoUSD = Number(t.saldoActualUSD) || 0;
      const pagoMinUSD = Number(t.pagoMinimoUSD) || 0;
      if (saldoUSD > 0 && pagoMinUSD > 0) {
        const montoRD = tipoCambio ? Math.round(pagoMinUSD * tipoCambio * 100) / 100 : pagoMinUSD;
        const k = `tarjeta-${t.id}-usd-${year}-${month}`;
        if (!estaEliminado([k])) {
          const saved = checklist?.items?.[k] || {};
          items.push({
            key: k,
            nombre: `Tarjeta ${t.alias || t.nombre} — pago mínimo (USD)`,
            monto: montoRD,
            montoPresupuestado: montoRD,
            metodoDefault: saved?.metodoPago || t.metodoPago || "Transferencia",
            clasificacion: "Fijo",
            esTarjeta: true,
            pagado: Boolean(saved?.pagado),
          });
        }
      }
    }
  }

  // 5. Eventos agendados con presupuesto en la quincena
  for (const e of eventos || []) {
    if (!e || e.estado === "Cancelado" || !e.fecha) continue;
    const infoEv = clasificarFecha(e.fecha, diasCobro);
    if (!infoEv || infoEv.year !== year || infoEv.month !== month || infoEv.quincena !== quincena) continue;
    const montoEv = Number(e.montoEstimado) || 0;
    if (montoEv <= 0) continue;
    if (e.categoriaGasto && categoriasAgregadas.has(e.categoriaGasto.trim().toLowerCase())) continue;
    const eventKey = `evento-${e.id}`;
    if (estaEliminado([eventKey])) continue;
    const saved = checklist?.items?.[eventKey] || {};
    items.push({
      key: eventKey,
      nombre: e.titulo || e.tipo || "Evento agendado",
      monto: Math.round(montoEv * 100) / 100,
      montoPresupuestado: Math.round(montoEv * 100) / 100,
      metodoDefault: saved?.metodoPago || "Sin definir",
      clasificacion: "Variable",
      esEvento: true,
      fechaCuota: e.fecha,
      pagado: Boolean(saved?.pagado) || e.estado === "Completado",
    });
  }

  items.sort((a, b) => b.monto - a.monto);

  let total = 0;
  let pagado = 0;
  const metodoMap = {};

  for (const it of items) {
    total += it.monto || 0;
    if (it.pagado) {
      pagado += it.monto || 0;
    } else {
      const m = it.metodoDefault || "Sin definir";
      metodoMap[m] = (metodoMap[m] || 0) + (it.monto || 0);
    }
  }

  const resumenPorMetodo = Object.entries(metodoMap).sort((a, b) => b[1] - a[1]);

  return {
    items,
    totales: {
      total: Math.round(total * 100) / 100,
      pagado: Math.round(pagado * 100) / 100,
      pendiente: Math.round((total - pagado) * 100) / 100,
    },
    resumenPorMetodo,
    rango,
  };
}

export function construirAsuntoPresupuestoQuincena({ periodo, total, itemsCount, fechaCobro, diasCobro = [15, 30] }) {
  const etiqueta = formatearEtiquetaPeriodo(periodo, diasCobro);
  const totalStr = "$" + (Number.isFinite(total) ? total : 0).toLocaleString("es-DO", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const prefijo = fechaCobro ? `Recordatorio de cobro (${fechaCobro}) · ` : "";
  return `📊 ${prefijo}Presupuesto ${etiqueta} (${itemsCount} partida${itemsCount === 1 ? "" : "s"} · ${totalStr})`;
}
