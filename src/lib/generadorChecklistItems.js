import { Wallet, CreditCard, FileText, Calendar, Stethoscope, Wrench, Landmark, PiggyBank, Heart, RefreshCw, ShoppingCart, Shield } from "lucide-react";
import { obtenerCuotasSeguroActivas, checklistKeyCuotaSeguro, periodoDeFechaCuota } from "./seguroCuotas";
import { consumoPresupuesto } from "./presupuestoConsumo";
import { contratoActivoEnMes, calcularQuincenaEfectivaContrato } from "../components/Contratos";
import { clasificarFecha, rangoFechasQuincenaConfigurado } from "./quincenaConfig";
import { esMovimientoConsumoTarjeta, fechaPagoEfectivaMovimientoTarjeta } from "./tarjetaCiclos";
import {
  CATEGORIA_ORDEN_SUPERMERCADO,
  esOrdenCompraVisibleEnPresupuesto,
  totalEstimadoOrdenCompra,
  periodoProximoOrdenCompra,
  resolverTiendaOrdenCompra,
} from "./ordenesPresupuesto";
import { esCuotaDivididaEnMes, estaPrestamoQuincenalActivoEnPeriodo, obtenerDiaPagoQuincenalEnMes } from "./prestamoDivision";
import { calcularPresupuestoIngresosAnual } from "./presupuestoIngreso";
import { calcularSaldoPendientePrestamo } from "./cuentasSaldo";
import { esMicrocreditoPrestamo, pagadoDePrestamo, tituloPrestamo } from "./endeudamiento";

const TIPOS_CUENTA_AHORRO_CL = ["Ahorro", "Inversión", "Corretaje"];

function fechaEnMesChecklist(year, month, day) {
  const maxDia = new Date(year, month, 0).getDate();
  const d = Math.min(Math.max(Number(day) || 1, 1), maxDia);
  return `${year}-${String(month).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function periodoDeFechaStr(fechaStr) {
  if (!fechaStr || typeof fechaStr !== "string") return null;
  const parts = fechaStr.split("-").map(Number);
  if (parts.length < 2 || isNaN(parts[0]) || isNaN(parts[1])) return null;
  const [y, m, d] = parts;
  return { year: y, month: m, quincena: d && d >= 15 ? "Q2" : "Q1", day: d || 1 };
}

export function esCategoriaConsumoGradual(categoriaOItem) {
  if (!categoriaOItem) return false;

  // 1. Configuración explícita del usuario
  const tipo = categoriaOItem.tipoGastoChecklist || categoriaOItem.modoChecklist;
  if (tipo === "pago_unico") return false;
  if (tipo === "consumo_gradual") return true;

  // 2. Gastos fijos siempre son compromisos puntuales (factura, cuota, mensualidad)
  if (categoriaOItem.clasificacion === "Fijo") return false;

  const nombre = (
    typeof categoriaOItem === "string"
      ? categoriaOItem
      : categoriaOItem.nombre || categoriaOItem.category || ""
  ).trim();

  // 3. Gastos de mantenimiento (ej. mantenimiento de vehículo, del hogar), reparaciones,
  // talleres, repuestos: aunque sean variables, son gastos puntuales donde se hace un
  // solo pago, por lo que NO deben mostrarse como barra de consumo progresivo.
  if (/mantenimiento|reparaci[oó]n|taller|repuesto|mec[aá]nic|arreglo/i.test(nombre)) {
    return false;
  }

  // 4. Solo categorías de consumo continuo / frecuente durante la quincena
  // (como combustible/gasolina o supermercado/alimentos) se muestran por defecto como barra.
  if (/^(combustible|gasolina|gasoil|diesel|supermercado|alimentos?|alimentaci[oó]n|despensa|comida|mercado|v[ií]veres)$/i.test(nombre)) {
    return true;
  }

  // Por defecto, cualquier otro gasto variable presupuestado se trata como pago único
  return false;
}

const REGEX_COMBUSTIBLE_CL = /^(combustible|gasolina|gasoil|di[eé]sel)$/i;
const REGEX_DEUDA_CAT_CL = /^(pago de pr[eé]stamo|pr[eé]stamos?|pago de tarjeta|tarjetas?|deudas?)$/i;
const REGEX_AHORRO_CAT_CL = /^(ahorro|ahorros|diezmo|inversi[oó]n|inversiones|fondo de emergencia)$/i;

export const GRUPOS_CHECKLIST = [
  { id: "gastos_fijos", label: "Gastos fijos", orden: 0, tone: "muted" },
  { id: "pago_deudas", label: "Pago de deudas", orden: 1, tone: "amber" },
  { id: "ahorro_diezmo", label: "Ahorro y diezmo", orden: 2, tone: "sage" },
  { id: "gastos_variables", label: "Gastos variables", orden: 3, tone: "muted" },
  { id: "eventos_renovaciones", label: "Eventos y renovaciones", orden: 4, tone: "muted" },
];

const GRUPOS_CHECKLIST_BY_ID = Object.fromEntries(GRUPOS_CHECKLIST.map((g) => [g.id, g]));

export function clasificarGrupoChecklist(item) {
  if (!item) return GRUPOS_CHECKLIST_BY_ID.gastos_variables;
  const nombre = String(item.nombre || "").trim();

  // 1. Deudas: préstamos, tarjetas o categorías explícitas de deuda
  if (item.esPrestamo || item.esTarjeta || REGEX_DEUDA_CAT_CL.test(nombre)) {
    return GRUPOS_CHECKLIST_BY_ID.pago_deudas;
  }

  // 2. Ahorro y diezmo
  if (item.esDiezmo || item.esMetaAhorro || REGEX_AHORRO_CAT_CL.test(nombre)) {
    return GRUPOS_CHECKLIST_BY_ID.ahorro_diezmo;
  }

  // 3. Eventos agendados y renovaciones
  if (item.esEvento || item.esRenovacion) {
    return GRUPOS_CHECKLIST_BY_ID.eventos_renovaciones;
  }

  // 4. Gastos fijos (incluye Combustible/Gasolina y Contratos/Servicios fijos)
  if (item.esContrato || item.clasificacion === "Fijo" || REGEX_COMBUSTIBLE_CL.test(nombre)) {
    return GRUPOS_CHECKLIST_BY_ID.gastos_fijos;
  }

  // 5. Resto de gastos variables presupuestados
  return GRUPOS_CHECKLIST_BY_ID.gastos_variables;
}

function subOrdenDentroDeGrupo(item, grupoId) {
  const nombre = String(item?.nombre || "").trim();
  if (grupoId === "gastos_fijos") {
    if (REGEX_COMBUSTIBLE_CL.test(nombre)) return 0;
    if (!item.esContrato) return 1;
    return 2;
  }
  if (grupoId === "pago_deudas") {
    if (item.esPrestamo) return 0;
    if (item.esTarjeta) return 1;
    return 2;
  }
  if (grupoId === "ahorro_diezmo") {
    if (item.esDiezmo) return 0;
    return 1;
  }
  if (grupoId === "eventos_renovaciones") {
    if (item.esEvento) return 0;
    return 1;
  }
  if (grupoId === "gastos_variables") {
    if (item.esOrdenCompra) return 0;
    return 1;
  }
  return 0;
}

function compararItemsChecklist(a, b) {
  const grupoA = clasificarGrupoChecklist(a);
  const grupoB = clasificarGrupoChecklist(b);
  if (grupoA.orden !== grupoB.orden) return grupoA.orden - grupoB.orden;

  const subA = subOrdenDentroDeGrupo(a, grupoA.id);
  const subB = subOrdenDentroDeGrupo(b, grupoB.id);
  if (subA !== subB) return subA - subB;

  if (grupoA.id === "pago_deudas") {
    if (a.esPrestamo && b.esPrestamo) {
      const numA = String(a.prestamoNumero || "").trim();
      const numB = String(b.prestamoNumero || "").trim();
      if (numA && numB && numA !== numB) {
        return numA.localeCompare(numB, "es", { numeric: true, sensitivity: "base" });
      }
      if (numA && !numB) return -1;
      if (!numA && numB) return 1;

      const fechaA = String(a.fechaCuota || "");
      const fechaB = String(b.fechaCuota || "");
      if (fechaA && fechaB && fechaA !== fechaB) return fechaA.localeCompare(fechaB);

      const cmpNombre = String(a.nombre || "").localeCompare(String(b.nombre || ""), "es", {
        numeric: true,
        sensitivity: "base",
      });
      if (cmpNombre !== 0) return cmpNombre;
    }

    if (a.esTarjeta && b.esTarjeta) {
      const nomA = String(a.tarjetaNombre || a.nombre || "");
      const nomB = String(b.tarjetaNombre || b.nombre || "");
      const cmpTar = nomA.localeCompare(nomB, "es", { numeric: true, sensitivity: "base" });
      if (cmpTar !== 0) return cmpTar;
      const monA = a.monedaOriginal === "USD" ? 1 : 0;
      const monB = b.monedaOriginal === "USD" ? 1 : 0;
      if (monA !== monB) return monA - monB;
    }
  }

  if (grupoA.id === "gastos_fijos" && a.esContrato && b.esContrato) {
    const diaA = Number(a.diaPago) || 99;
    const diaB = Number(b.diaPago) || 99;
    if (diaA !== diaB) return diaA - diaB;
  }

  if (grupoA.id === "eventos_renovaciones") {
    const fechaA = String(a.fechaEvento || "");
    const fechaB = String(b.fechaEvento || "");
    if (fechaA && fechaB && fechaA !== fechaB) return fechaA.localeCompare(fechaB);
  }

  const diffMonto = (Number(b.monto) || 0) - (Number(a.monto) || 0);
  if (Math.abs(diffMonto) > 0.001) return diffMonto;

  return String(a.nombre || "").localeCompare(String(b.nombre || ""), "es", {
    numeric: true,
    sensitivity: "base",
  });
}

export function agruparItemsChecklist(items = []) {
  const buckets = new Map();
  for (const g of GRUPOS_CHECKLIST) {
    buckets.set(g.id, { ...g, items: [], total: 0 });
  }
  for (const it of items || []) {
    const grupo = clasificarGrupoChecklist(it);
    const bucket = buckets.get(grupo.id) || buckets.get("gastos_variables");
    bucket.items.push(it);
    bucket.total += Number(it?.monto) || 0;
  }
  return GRUPOS_CHECKLIST
    .map((g) => buckets.get(g.id))
    .filter((b) => b && b.items.length > 0);
}

export function generarPlanChecklistPeriodo({
  periodo,
  categoriasGasto = [],
  presupuesto = {},
  prestamos = [],
  tarjetas = [],
  contratos = [],
  eventos = [],
  presupuestoYear,
  movimientos = [],
  estrategiaDeudas,
  tipoCambio,
  pagoRapido = {},
  fuentesIngreso = [],
  ingresosPuntuales = [],
  vacaciones = [],
  asignacionesExtraordinarias = [],
  metasAhorro = [],
  renovaciones = [],
  seguros = [],
  diezmoConfig = null,
  ahorroConfig = null,
  cuentas = [],
  entidades = [],
  ordenesCompra = [],
  products = [],
  checklist = {},
  overridesLocales = {},
  diasCobro = [15, 30],
}) {
  const list = [];
  const categoriasMap = new Map();
  for (const c of categoriasGasto || []) {
    if (c?.nombre) {
      categoriasMap.set(c.nombre.trim().toLowerCase(), c);
    }
  }
  const presupuestoDisponible =
    (presupuesto && Object.keys(presupuesto).length > 0) ||
    !presupuestoYear ||
    periodo.year === presupuestoYear;

  const categoriasAgregadas = new Set();

  if (presupuestoDisponible) {
    // Reunir nombres únicos de categorias existentes en categoriasGasto y en las llaves del presupuesto
    const nombresCategoriasAProcesar = new Set();
    for (const c of categoriasGasto || []) {
      if (c?.nombre) nombresCategoriasAProcesar.add(c.nombre.trim());
    }
    for (const nombreKey of Object.keys(presupuesto || {})) {
      if (nombreKey && typeof nombreKey === "string" && !nombreKey.startsWith("_")) {
        nombresCategoriasAProcesar.add(nombreKey.trim());
      }
    }

    for (const nombreCat of nombresCategoriasAProcesar) {
      const lower = nombreCat.toLowerCase();
      if (categoriasAgregadas.has(lower)) continue;

      let catData = presupuesto?.[nombreCat];
      let catKeyEnPresupuesto = nombreCat;
      if (!catData) {
        for (const [pk, pv] of Object.entries(presupuesto || {})) {
          if (pk.trim().toLowerCase() === lower) {
            catData = pv;
            catKeyEnPresupuesto = pk;
            break;
          }
        }
      }

      const mesStr = String(periodo.month);
      const mesPad = mesStr.padStart(2, "0");
      const valMes = catData?.[mesStr] ?? catData?.[periodo.month] ?? catData?.[mesPad];
      const rawVal = valMes?.[periodo.quincena];

      const numVal =
        typeof rawVal === "number"
          ? rawVal
          : parseFloat(String(rawVal ?? "").replace(/,/g, "").trim());

      if (Number.isFinite(numVal) && numVal > 0) {
        categoriasAgregadas.add(lower);
        const c = categoriasMap.get(lower) || { nombre: nombreCat, clasificacion: "Fijo" };
        const itemKey = c.nombre || nombreCat;

        // Si el usuario eliminó este gasto de esta quincena en el checklist, no mostrarlo
        const estaEliminado =
          checklist?.items?.[itemKey]?.eliminado === true ||
          checklist?.items?.[nombreCat]?.eliminado === true ||
          (c.nombre && checklist?.items?.[c.nombre]?.eliminado === true) ||
          (catKeyEnPresupuesto && checklist?.items?.[catKeyEnPresupuesto]?.eliminado === true);
        if (estaEliminado) continue;

        const esVariable = c.clasificacion === "Variable";
        const esGradual = esCategoriaConsumoGradual(c);
        let gastadoReal = 0;
        try {
          const resultado = consumoPresupuesto({
            presupuesto,
            movimientos: movimientos || [],
            categoria: c.nombre || nombreCat,
            year: periodo.year,
            month: periodo.month,
            quincena: periodo.quincena,
            diasCobro,
          });
          gastadoReal = resultado?.gastado || 0;
        } catch {
          gastadoReal = 0;
        }

        list.push({
          key: itemKey,
          nombre: c.nombre || nombreCat,
          categoriaPresupuestoKey: catKeyEnPresupuesto || nombreCat,
          monto: numVal,
          icon: Wallet,
          metodoDefault: c.metodoPagoDefault || null,
          esPrestamo: false,
          categoriaId: c.id || null,
          entidadId: c.entidadId || null,
          entidadName: c.entidadName || "",
          urlPago: c.urlPago || "",
          clasificacion: c.clasificacion || "Fijo",
          tipoGastoChecklist: c.tipoGastoChecklist || (esGradual ? "consumo_gradual" : "pago_unico"),
          esVariable,
          esConsumoGradual: esGradual,
          gastadoReal,
        });
      }
    }
  }

  // Contratos activos que caen en este periodo según su día de pago, días de gracia o edición manual en el presupuesto
  for (const c of contratos || []) {
    if (c.estado !== "Activo") continue;
    const contractKey = `contrato-${c.id}`;
    const estaEliminadoChecklist =
      checklist?.items?.[contractKey]?.eliminado === true ||
      checklist?.items?.[`Contrato ${c.nombre}`]?.eliminado === true;

    const ovKey = `${periodo.year}-${periodo.month}-${periodo.quincena}`;
    const tienePresupuestoOverride = Boolean(
      c.presupuestoOverrides &&
      Object.prototype.hasOwnProperty.call(c.presupuestoOverrides, ovKey)
    );
    const montoPresupuestoOverride = tienePresupuestoOverride ? Number(c.presupuestoOverrides[ovKey]) : null;
    if (tienePresupuestoOverride && Number.isFinite(montoPresupuestoOverride)) {
      if (montoPresupuestoOverride <= 0 || estaEliminadoChecklist) {
        continue;
      }
      list.push({
        key: contractKey,
        nombre: `Contrato ${c.nombre}${c.entidadName ? " · " + c.entidadName : ""}`,
        monto: montoPresupuestoOverride,
        icon: FileText,
        metodoDefault: c.metodoPago || null,
        tarjetaDefaultId: c.tarjetaId || null,
        esContrato: true,
        contratoId: c.id,
        contratoNombre: c.nombre,
        entidadId: c.entidadId || null,
        entidadName: c.entidadName || "",
        clasificacion: "Fijo",
        diaPago: c.diaPago || null,
        esPresupuestoOverride: true,
      });
      continue;
    }

    if (!c.diaPago || !c.montoEstimado) continue;
    for (const offset of [0, -1]) {
      let mesFacturacion = periodo.month + offset;
      let yearFacturacion = periodo.year;
      if (mesFacturacion < 1) {
        mesFacturacion = 12;
        yearFacturacion -= 1;
      }
      if (!contratoActivoEnMes(c, yearFacturacion, mesFacturacion)) continue;
      const efectivo = calcularQuincenaEfectivaContrato(c.diaPago, c.diasGracia, yearFacturacion, mesFacturacion);
      if (efectivo && efectivo.year === periodo.year && efectivo.month === periodo.month && efectivo.quincena === periodo.quincena) {
        if (estaEliminadoChecklist) {
          break;
        }
        list.push({
          key: contractKey,
          nombre: `Contrato ${c.nombre}${c.entidadName ? " · " + c.entidadName : ""}`,
          monto: Number(c.montoEstimado) || 0,
          icon: FileText,
          metodoDefault: c.metodoPago || null,
          tarjetaDefaultId: c.tarjetaId || null,
          esContrato: true,
          contratoId: c.id,
          contratoNombre: c.nombre,
          entidadId: c.entidadId || null,
          entidadName: c.entidadName || "",
          clasificacion: "Fijo",
          diaPago: c.diaPago,
        });
        break;
      }
    }
  }

  // Eventos y citas agendadas en Calendario que corresponden a esta quincena
  for (const e of eventos || []) {
    if (!e || e.estado === "Cancelado" || !e.fecha) continue;
    const infoEvento = clasificarFecha(e.fecha, diasCobro);
    if (
      !infoEvento ||
      infoEvento.year !== periodo.year ||
      infoEvento.month !== periodo.month ||
      infoEvento.quincena !== periodo.quincena
    ) {
      continue;
    }

    const montoEvento = Number(e.montoEstimado) || 0;
    const esCitaOServicio =
      e.tipo === "Cita médica" ||
      e.tipo === "Mantenimiento de vehículo" ||
      /\b(cita|odontol[oó]g|dentist|m[eé]dic[ao]|consulta|terapia|examen|laboratorio|cirug[ií]a)\b/i.test(e.titulo || "");

    if (montoEvento <= 0 && !e.categoriaGasto && !esCitaOServicio) {
      continue;
    }
    // Si la categoría de gasto del evento ya tiene un monto asignado en el presupuesto
    // de esta quincena, no duplicarlo como una segunda partida con monto aparte.
    if (e.categoriaGasto && categoriasAgregadas.has(e.categoriaGasto.trim().toLowerCase())) {
      continue;
    }

    const eventKey = `evento-${e.id}`;
    if (checklist?.items?.[eventKey]?.eliminado === true) continue;

    const catVinculada = e.categoriaGasto
      ? categoriasMap.get(e.categoriaGasto.trim().toLowerCase())
      : null;

    const iconEvento =
      e.tipo === "Cita médica"
        ? Stethoscope
        : e.tipo === "Mantenimiento de vehículo"
          ? Wrench
          : Calendar;

    list.push({
      key: eventKey,
      nombre: e.titulo || e.tipo || "Evento agendado",
      monto: montoEvento,
      icon: iconEvento,
      metodoDefault: catVinculada?.metodoPagoDefault || null,
      esEvento: true,
      eventoId: e.id,
      evento: e,
      fechaEvento: e.fecha,
      horaEvento: e.hora || "",
      tipoEvento: e.tipo || "Evento",
      entidadId: e.entidadId || null,
      entidadName: e.entidadName || "",
      categoriaGasto: e.categoriaGasto || "",
      clasificacion: catVinculada?.clasificacion || "Variable",
      completadoEnCalendario: e.estado === "Completado",
    });
  }

  // Pagos mínimos o abonos presupuestados de tarjetas de crédito (incluye ediciones manuales en Presupuesto Anual)
  const aplicaTarjetas = periodo.year > 2026 || (periodo.year === 2026 && periodo.month >= 11);
  for (const t of tarjetas || []) {
    if (t.estado && t.estado !== "Activa") continue;
    const diasEnMes = new Date(periodo.year, periodo.month, 0).getDate();
    const diaPago = Math.min(Number(t.fechaPago) || 20, diasEnMes);
    const q = diaPago >= 15 ? "Q2" : "Q1";

    const ovKeyRD = `${periodo.year}-${periodo.month}-${periodo.quincena}-RD`;
    const ovKeyLegacy = `${periodo.year}-${periodo.month}-${periodo.quincena}`;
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

    if (tieneOvRD && Number.isFinite(montoOvRD)) {
      if (montoOvRD > 0) {
        const pagoMinRD = Number(t.pagoMinimo) || 0;
        list.push({
          key:
            q === periodo.quincena
              ? `tarjeta-${t.id}-rd-${periodo.year}-${periodo.month}`
              : `tarjeta-${t.id}-rd-${periodo.year}-${periodo.month}-${periodo.quincena}`,
          nombre:
            montoOvRD > pagoMinRD + 0.01
              ? `Tarjeta ${t.alias || t.nombre} — abono presupuestado`
              : `Tarjeta ${t.alias || t.nombre} — pago presupuestado`,
          monto: montoOvRD,
          icon: CreditCard,
          metodoDefault: t.metodoPago || "Transferencia",
          esTarjeta: true,
          esPresupuestoOverride: true,
          tarjetaId: t.id,
          tarjetaNombre: t.alias || t.nombre,
          entidadName: t.entidadName || "",
        });
      }
    } else if (aplicaTarjetas && q === periodo.quincena) {
      const saldoRD = Number(t.saldoActual) || 0;
      const pagoMinRD = Number(t.pagoMinimo) || 0;
      if (saldoRD > 0 && pagoMinRD > 0) {
        list.push({
          key: `tarjeta-${t.id}-rd-${periodo.year}-${periodo.month}`,
          nombre: `Tarjeta ${t.alias || t.nombre} — pago mínimo`,
          monto: pagoMinRD,
          icon: CreditCard,
          metodoDefault: t.metodoPago || "Transferencia",
          esTarjeta: true,
          tarjetaId: t.id,
          tarjetaNombre: t.alias || t.nombre,
          entidadName: t.entidadName || "",
        });
      }
    }

    const ovKeyUSD = `${periodo.year}-${periodo.month}-${periodo.quincena}-USD`;
    const tieneOvUSD = Boolean(
      t.presupuestoOverrides &&
      Object.prototype.hasOwnProperty.call(t.presupuestoOverrides, ovKeyUSD)
    );
    const montoOvUSD = tieneOvUSD ? Number(t.presupuestoOverrides[ovKeyUSD]) : null;

    if (tieneOvUSD && Number.isFinite(montoOvUSD)) {
      if (montoOvUSD > 0) {
        list.push({
          key:
            q === periodo.quincena
              ? `tarjeta-${t.id}-usd-${periodo.year}-${periodo.month}`
              : `tarjeta-${t.id}-usd-${periodo.year}-${periodo.month}-${periodo.quincena}`,
          nombre: `Tarjeta ${t.alias || t.nombre} — abono presupuestado (USD)`,
          monto: Math.round(montoOvUSD * 100) / 100,
          montoOriginalUSD: tipoCambio ? Math.round((montoOvUSD / tipoCambio) * 100) / 100 : montoOvUSD,
          monedaOriginal: "USD",
          icon: CreditCard,
          metodoDefault: t.metodoPago || "Transferencia",
          esTarjeta: true,
          esPresupuestoOverride: true,
          tarjetaId: t.id,
          tarjetaNombre: t.alias || t.nombre,
          entidadName: t.entidadName || "",
        });
      }
    } else if (aplicaTarjetas && t.tieneMonedaSecundaria && q === periodo.quincena) {
      const saldoUSD = Number(t.saldoActualUSD) || 0;
      const pagoMinUSD = Number(t.pagoMinimoUSD) || 0;
      if (saldoUSD > 0 && pagoMinUSD > 0) {
        list.push({
          key: `tarjeta-${t.id}-usd-${periodo.year}-${periodo.month}`,
          nombre: `Tarjeta ${t.alias || t.nombre} — pago mínimo (USD)`,
          monto: tipoCambio ? Math.round(pagoMinUSD * tipoCambio * 100) / 100 : pagoMinUSD,
          montoOriginalUSD: pagoMinUSD,
          monedaOriginal: "USD",
          icon: CreditCard,
          metodoDefault: t.metodoPago || "Transferencia",
          esTarjeta: true,
          tarjetaId: t.id,
          tarjetaNombre: t.alias || t.nombre,
          entidadName: t.entidadName || "",
        });
      }
    }
  }

  // Consumos hechos con tarjeta de crédito cuya fecha límite de pago (corte + fecha de pago)
  // cae dentro de esta quincena → se agregan automáticamente como "Pago de tarjeta" en el checklist.
  const rangoQuincenaActual = rangoFechasQuincenaConfigurado(
    periodo.year,
    periodo.month,
    periodo.quincena,
    diasCobro
  );
  if (rangoQuincenaActual?.fechaInicio && rangoQuincenaActual?.fechaFin) {
    const consumosPorTarjeta = new Map();
    for (const m of movimientos || []) {
      if (!esMovimientoConsumoTarjeta(m)) continue;
      const fechaPago = fechaPagoEfectivaMovimientoTarjeta(m, tarjetas);
      if (!fechaPago) continue;
      if (fechaPago < rangoQuincenaActual.fechaInicio || fechaPago > rangoQuincenaActual.fechaFin) {
        continue;
      }
      const amt = Number(m.amount) || 0;
      if (amt <= 0) continue;

      const tRef =
        (m.tarjetaId && (tarjetas || []).find((t) => t.id === m.tarjetaId)) ||
        (m.tarjetaNombre &&
          (tarjetas || []).find(
            (t) =>
              String(t.nombre || "").trim().toLowerCase() === String(m.tarjetaNombre).trim().toLowerCase() ||
              String(t.alias || "").trim().toLowerCase() === String(m.tarjetaNombre).trim().toLowerCase()
          )) ||
        null;

      const cardKey = tRef?.id || m.tarjetaId || m.tarjetaNombre || "sin-tarjeta";
      if (!consumosPorTarjeta.has(cardKey)) {
        const nombreBase = tRef?.alias || tRef?.nombre || m.tarjetaNombre || "Tarjeta de crédito";
        const ult4 = tRef?.ultimos4 ? ` •••• ${tRef.ultimos4}` : "";
        consumosPorTarjeta.set(cardKey, {
          cardKey,
          tRef,
          nombreTarjeta: `${nombreBase}${ult4}`,
          total: 0,
          fechaPagoMin: fechaPago,
          detalles: [],
        });
      }
      const bucket = consumosPorTarjeta.get(cardKey);
      bucket.total += amt;
      if (fechaPago < bucket.fechaPagoMin) bucket.fechaPagoMin = fechaPago;
      bucket.detalles.push({
        descripcion: String(m.description || m.category || "Consumo").trim(),
        monto: amt,
        fecha: m.date || "",
        fechaPago,
      });
    }

    for (const bucket of consumosPorTarjeta.values()) {
      const itemKey = `tarjeta-consumos-${bucket.cardKey}-${periodo.year}-${periodo.month}-${periodo.quincena}`;
      if (checklist?.items?.[itemKey]?.eliminado === true) continue;
      const conceptosUnicos = [];
      for (const d of bucket.detalles) {
        if (d.descripcion && !conceptosUnicos.includes(d.descripcion)) {
          conceptosUnicos.push(d.descripcion);
        }
      }
      const consumosResumen =
        conceptosUnicos.length <= 2
          ? conceptosUnicos.join(", ")
          : `${conceptosUnicos.slice(0, 2).join(", ")} (+${conceptosUnicos.length - 2})`;

      list.push({
        key: itemKey,
        nombre: `Pago de tarjeta · ${bucket.nombreTarjeta}`,
        monto: Math.round(bucket.total * 100) / 100,
        icon: CreditCard,
        metodoDefault: bucket.tRef?.metodoPago || "Transferencia",
        esTarjeta: true,
        esConsumoCicloTarjeta: true,
        tarjetaId: bucket.tRef?.id || null,
        tarjetaNombre: bucket.nombreTarjeta,
        entidadId: bucket.tRef?.entidadId || null,
        entidadName: bucket.tRef?.entidadName || bucket.tRef?.banco || "",
        fechaVencimientoTarjeta: bucket.fechaPagoMin,
        consumosDetalle: bucket.detalles,
        consumosResumen,
      });
    }
  }

  // Préstamos formales:
  // 1) Si ya tienen abono/saldado/marca pagada en esta quincena → mostrar como pagado/abonado (bloqueado).
  // 2) Si aún no se han pagado en esta quincena → proyectar la cuota presupuestada/programada
  //    (overrides manuales, cuotas personalizadas, fecha límite, cuotas divididas Q1/Q2 o cuotas mensuales,
  //    incluyendo cuotas movidas desde/hacia otros meses) para que también aparezcan en 2027 y meses futuros.
  for (const p of prestamos || []) {
    if (!p || esMicrocreditoPrestamo(p)) continue;

    let montoAbonadoEnPeriodo = 0;
    let ultimaFechaMov = "";
    let ultimoMetodoMov = "";

    for (const m of movimientos || []) {
      if (!m || (m.category !== "Pago de préstamo" && m.type !== "Pago de préstamo")) continue;
      if (m.esAbonoCapital === true) continue;
      const coincidePrestamo =
        m.prestamoId === p.id ||
        (m.prestamoNumero && p.numero && m.prestamoNumero === p.numero);
      if (!coincidePrestamo) continue;

      const fechaMov = String(m.date || "").slice(0, 10);
      const infoMov = fechaMov ? clasificarFecha(fechaMov, diasCobro) : null;
      if (
        !infoMov ||
        infoMov.year !== periodo.year ||
        infoMov.month !== periodo.month ||
        infoMov.quincena !== periodo.quincena
      ) {
        continue;
      }

      const am = Number(m.amount) || 0;
      if (am > 0) {
        montoAbonadoEnPeriodo += am;
        if (!ultimaFechaMov || fechaMov >= ultimaFechaMov) {
          ultimaFechaMov = fechaMov;
          if (m.metodoPago) ultimoMetodoMov = m.metodoPago;
        }
      }
    }

    const fechaSaldadoStr = p.estado === "Pagado" && p.fechaSaldado
      ? String(p.fechaSaldado).slice(0, 10)
      : "";
    const infoSaldado = fechaSaldadoStr ? clasificarFecha(fechaSaldadoStr, diasCobro) : null;
    const saldadoEnPeriodo = Boolean(
      infoSaldado &&
      infoSaldado.year === periodo.year &&
      infoSaldado.month === periodo.month &&
      infoSaldado.quincena === periodo.quincena
    );

    let matchedSavedKey = null;
    let matchedSavedVal = null;
    for (const [k, v] of Object.entries(checklist?.items || {})) {
      if ((k === `prestamo-${p.id}` || k.startsWith(`prestamo-${p.id}-`)) && v?.pagado === true && !v?.eliminado) {
        matchedSavedKey = k;
        matchedSavedVal = v;
        break;
      }
    }

    const pagadoTotal = pagadoDePrestamo(p, movimientos);
    const saldoPendiente = Math.max(calcularSaldoPendientePrestamo(p, pagadoTotal), 0);

    if (montoAbonadoEnPeriodo > 0 || saldadoEnPeriodo || matchedSavedKey) {
      const loanKey = matchedSavedKey || `prestamo-${p.id}`;
      if (checklist?.items?.[loanKey]?.eliminado === true) continue;

      const esSaldado = p.estado === "Pagado" || saldoPendiente <= 0.01;
      const montoItem =
        montoAbonadoEnPeriodo > 0
          ? montoAbonadoEnPeriodo
          : Number(matchedSavedVal?.montoPagado) > 0
            ? Number(matchedSavedVal.montoPagado)
            : Number(p.cuota) > 0
              ? Number(p.cuota)
              : Number(p.montoAprobado) || 0;

      list.push({
        key: loanKey,
        nombre: tituloPrestamo(p),
        monto: Math.round(montoItem * 100) / 100,
        icon: Landmark,
        metodoDefault: ultimoMetodoMov || matchedSavedVal?.metodoPago || p.metodoPago || "Transferencia",
        esPrestamo: true,
        prestamo: p,
        prestamoId: p.id,
        prestamoNumero: p.numero || "",
        entidadId: p.entidadId || null,
        entidadName: p.entidadName || "",
        clasificacion: "Fijo",
        pagadoPorMovimiento: montoAbonadoEnPeriodo > 0 || saldadoEnPeriodo,
        bloqueadoPagado: true,
        esSaldado,
        esAbonadoPrestamo: !esSaldado,
        montoAbonadoEnPeriodo: Math.round(montoAbonadoEnPeriodo * 100) / 100,
        saldoPendiente: Math.round(saldoPendiente * 100) / 100,
        fechaUltimoPago: ultimaFechaMov || (saldadoEnPeriodo ? fechaSaldadoStr : null),
        cuentaDestinoBanco: p.cuentaDestinoBanco || "",
        cuentaDestinoNumero: p.cuentaDestinoNumero || "",
        cuentaDestinoBeneficiario: p.cuentaDestinoBeneficiario || "",
      });
      continue;
    }

    // Préstamo pendiente/programado en esta quincena (ej. meses futuros como 2027)
    if (p.estado !== "Activo" && p.estado !== "En mora") continue;
    const baseLoanKey = `prestamo-${p.id}`;
    if (checklist?.items?.[baseLoanKey]?.eliminado === true) continue;

    const pushPendingLoan = (key, monto, extra = {}) => {
      if (!(Number(monto) > 0)) return;
      if (checklist?.items?.[key]?.eliminado === true) return;
      list.push({
        key,
        nombre: tituloPrestamo(p),
        monto: Math.round(Number(monto) * 100) / 100,
        icon: Landmark,
        metodoDefault: p.metodoPago || "Transferencia",
        esPrestamo: true,
        prestamo: p,
        prestamoId: p.id,
        prestamoNumero: p.numero || "",
        entidadId: p.entidadId || null,
        entidadName: p.entidadName || "",
        clasificacion: "Fijo",
        pagadoPorMovimiento: false,
        bloqueadoPagado: false,
        esSaldado: false,
        esAbonadoPrestamo: false,
        montoAbonadoEnPeriodo: 0,
        saldoPendiente: Math.round(saldoPendiente * 100) / 100,
        cuentaDestinoBanco: p.cuentaDestinoBanco || "",
        cuentaDestinoNumero: p.cuentaDestinoNumero || "",
        cuentaDestinoBeneficiario: p.cuentaDestinoBeneficiario || "",
        ...extra,
      });
    };

    const ovKey = `${periodo.year}-${periodo.month}-${periodo.quincena}`;
    const tieneOvPresupuesto = Boolean(
      p.presupuestoOverrides &&
      Object.prototype.hasOwnProperty.call(p.presupuestoOverrides, ovKey)
    );
    if (tieneOvPresupuesto) {
      const ovMonto = Number(p.presupuestoOverrides[ovKey]);
      if (Number.isFinite(ovMonto) && ovMonto > 0) {
        pushPendingLoan(baseLoanKey, ovMonto, { esPresupuestoOverride: true });
      }
      continue;
    }

    if (saldoPendiente <= 0.01) continue;

    if (p.frecuenciaCuota === "Personalizado") {
      const rowsValidas = (p.cuotasPersonalizadas || []).filter((c) => c && typeof c.fecha === "string" && c.fecha);
      const sinMontoCount = rowsValidas.filter((c) => !(Number(c.monto) > 0)).length;
      const sumExplicit = rowsValidas.reduce((s, c) => s + (Number(c.monto) > 0 ? Number(c.monto) : 0), 0);
      const montoFallback =
        sinMontoCount > 0 ? Math.max(saldoPendiente - Math.max(sumExplicit - pagadoTotal, 0), 0) / sinMontoCount : 0;

      const overridesPers = {
        ...(p.cuotasPersonalizadasOverrides || {}),
        ...(overridesLocales?.[p.id]?.personalizadas || {}),
      };

      rowsValidas.forEach((c, idx) => {
        const fechaOverride = overridesPers[c.fecha];
        const fechaEfectiva = typeof fechaOverride === "string" && fechaOverride ? fechaOverride : c.fecha;
        const info = periodoDeFechaStr(fechaEfectiva);
        if (!info || info.year !== periodo.year || info.month !== periodo.month || info.quincena !== periodo.quincena) {
          return;
        }
        const montoRow = Number(c.monto) > 0 ? Number(c.monto) : Math.round(montoFallback * 100) / 100;
        if (montoRow <= 0) return;
        const key = rowsValidas.length > 1 ? `prestamo-${p.id}-c${idx}-${c.fecha}` : baseLoanKey;
        pushPendingLoan(key, montoRow, {
          cuotaPersonalizada: true,
          origenKey: c.fecha,
          tieneOverride: Boolean(fechaOverride),
          fechaCuota: fechaEfectiva,
          diaCuota: info.day,
        });
      });
      continue;
    }

    if (p.frecuenciaCuota === "Fecha límite" && p.fechaLimite && typeof p.fechaLimite === "string") {
      const info = periodoDeFechaStr(p.fechaLimite);
      if (info && info.year === periodo.year && info.month === periodo.month && info.quincena === periodo.quincena) {
        pushPendingLoan(baseLoanKey, saldoPendiente, {
          fechaCuota: p.fechaLimite,
          diaCuota: info.day,
        });
      }
      continue;
    }

    if (p.frecuenciaCuota === "Quincenal") {
      if (estaPrestamoQuincenalActivoEnPeriodo(p, periodo.year, periodo.month, periodo.quincena)) {
        const diaQ = obtenerDiaPagoQuincenalEnMes(p, periodo.year, periodo.month, periodo.quincena);
        pushPendingLoan(baseLoanKey, Number(p.cuota), {
          origenKey: `${periodo.month}-${periodo.year}`,
          tieneOverride: false,
          fechaCuota: fechaEnMesChecklist(periodo.year, periodo.month, diaQ),
          diaCuota: diaQ,
        });
      }
      continue;
    }

    if (p.fechaInicio && typeof p.fechaInicio === "string" && Number(p.cuota) > 0) {
      const parts = p.fechaInicio.split("-").map(Number);
      const [sy, sm, sd] = parts;
      const mesesTotales = p.plazoUnidad === "años" ? (Number(p.plazo) || 0) * 12 : Number(p.plazo) || 0;
      if (!sy || !sm || !mesesTotales) continue;

      const overridesMensuales = {
        ...(p.quincenaOverrides || {}),
        ...(overridesLocales?.[p.id]?.mensuales || {}),
      };
      const overrideEsteMesRaw = overridesMensuales[`${periodo.month}-${periodo.year}`];
      const overrideEsteMes = overrideEsteMesRaw && typeof overrideEsteMesRaw === "object" ? overrideEsteMesRaw : null;

      const offset = (periodo.year - sy) * 12 + (periodo.month - sm);
      const activo = offset >= 0 && offset < mesesTotales;
      const diaBase = sd || 1;
      const quincenaCuota = diaBase >= 15 ? "Q2" : "Q1";
      const dividida = esCuotaDivididaEnMes(p, periodo.month, periodo.year);
      const q1Monto = p.cuotaQ1 != null ? Number(p.cuotaQ1) : Math.round((Number(p.cuota) || 0) / 2);
      const q2Monto = p.cuotaQ2 != null ? Number(p.cuotaQ2) : (Number(p.cuota) || 0) - q1Monto;

      // Cuota natural de este mes (si no fue movida a otra quincena)
      if (activo && !overrideEsteMes) {
        if (dividida) {
          const montoQ = periodo.quincena === "Q1" ? q1Monto : q2Monto;
          const fechaDef = fechaEnMesChecklist(periodo.year, periodo.month, periodo.quincena === "Q1" ? 1 : 15);
          pushPendingLoan(`prestamo-${p.id}-${periodo.quincena}`, montoQ, {
            origenKey: `${periodo.month}-${periodo.year}`,
            tieneOverride: false,
            fechaCuota: fechaDef,
            diaCuota: periodo.quincena === "Q1" ? 1 : 15,
          });
        } else if (quincenaCuota === periodo.quincena) {
          pushPendingLoan(baseLoanKey, Number(p.cuota), {
            origenKey: `${periodo.month}-${periodo.year}`,
            tieneOverride: false,
            fechaCuota: fechaEnMesChecklist(periodo.year, periodo.month, diaBase),
            diaCuota: diaBase,
          });
        }
      }

      // Cuotas movidas desde otros meses hacia esta quincena
      for (const [origenKey, destino] of Object.entries(overridesMensuales)) {
        if (!destino || typeof destino !== "object") continue;
        if (destino.year !== periodo.year || destino.month !== periodo.month || destino.quincena !== periodo.quincena) {
          continue;
        }
        const montoMov = dividida
          ? (periodo.quincena === "Q1" ? q1Monto : q2Monto)
          : Number(p.cuota);
        const keyMov = `prestamo-${p.id}-mov-${origenKey}`;
        pushPendingLoan(keyMov, montoMov, {
          origenKey,
          tieneOverride: true,
          fechaCuota: destino.fecha || fechaEnMesChecklist(periodo.year, periodo.month, diaBase),
          diaCuota: diaBase,
        });
      }
    }
  }

  // Ingreso regular mensual del año para calcular diezmo y metas por % de ingreso
  let ingresoRegularMensual = 0;
  if ((diezmoConfig?.activo && (Number(diezmoConfig?.porcentaje) || 0) > 0) || (metasAhorro || []).some((m) => m?.estado === "Activa" && m?.tipoMeta === "Porcentaje de ingreso")) {
    try {
      const ing = calcularPresupuestoIngresosAnual({
        fuentesIngreso: fuentesIngreso || [],
        ingresosPuntuales: ingresosPuntuales || [],
        vacaciones: vacaciones || [],
        year: periodo.year,
        diasCobro,
      });
      ingresoRegularMensual = Number(ing?.regularNetoMensual) || 0;
    } catch {
      ingresoRegularMensual = 0;
    }
  }

  // Diezmo configurado (recurrente en Q1 y Q2)
  if (diezmoConfig?.activo && ingresoRegularMensual > 0 && (Number(diezmoConfig?.porcentaje) || 0) > 0) {
    const diezmoKey = "diezmo";
    if (!checklist?.items?.[diezmoKey]?.eliminado) {
      const montoDiezmoQ = (ingresoRegularMensual * (Number(diezmoConfig.porcentaje) / 100)) / 2;
      if (montoDiezmoQ > 0) {
        list.push({
          key: diezmoKey,
          nombre: `Diezmo (${diezmoConfig.porcentaje}%)`,
          monto: Math.round(montoDiezmoQ * 100) / 100,
          icon: Heart,
          metodoDefault: "Transferencia",
          esDiezmo: true,
          clasificacion: "Fijo",
        });
      }
    }
  }

  // Metas de ahorro activas (misma regla que Presupuesto Anual, repartido entre Q1 y Q2)
  const aportadoPorCuenta = {};
  for (const c of cuentas || []) {
    if (!TIPOS_CUENTA_AHORRO_CL.includes(c.tipo)) continue;
    let total = Number(c.saldoInicial) || 0;
    for (const mv of movimientos || []) {
      if (mv.cuentaId === c.id && mv.category === c.tipo) total += Number(mv.amount) || 0;
    }
    aportadoPorCuenta[c.id] = total;
  }
  const nowDate = new Date();
  const currentYear = nowDate.getFullYear();
  const currentMonth = nowDate.getMonth() + 1;
  for (const meta of metasAhorro || []) {
    if (!meta || meta.estado !== "Activa") continue;
    const metaKey = `meta-${meta.id}`;
    if (checklist?.items?.[metaKey]?.eliminado) continue;
    let montoMensual = 0;
    if (meta.tipoMeta === "Porcentaje de ingreso") {
      if (meta.porcentaje && ingresoRegularMensual > 0) {
        montoMensual = ingresoRegularMensual * (Number(meta.porcentaje) / 100);
      }
    } else if (meta.montoObjetivo && meta.fechaObjetivo && typeof meta.fechaObjetivo === "string") {
      const [ey, em] = meta.fechaObjetivo.split("-").map(Number);
      if (ey && em) {
        const mesesRestantes = (ey - currentYear) * 12 + (em - currentMonth);
        const offsetDesdeHoy = (periodo.year - currentYear) * 12 + (periodo.month - currentMonth);
        const offsetHastaMeta = (ey - periodo.year) * 12 + (em - periodo.month);
        if (mesesRestantes >= 0 && offsetDesdeHoy >= 0 && offsetHastaMeta >= 0) {
          const aportado = meta.cuentaId ? aportadoPorCuenta[meta.cuentaId] || 0 : 0;
          const faltante = Math.max(Number(meta.montoObjetivo) - aportado, 0);
          montoMensual = faltante / Math.max(mesesRestantes + 1, 1);
        }
      }
    }
    const montoMetaQ = montoMensual / 2;
    if (montoMetaQ > 0.01) {
      list.push({
        key: metaKey,
        nombre: `Meta: ${meta.nombre || "Ahorro"}`,
        monto: Math.round(montoMetaQ * 100) / 100,
        icon: PiggyBank,
        metodoDefault: "Transferencia",
        esMetaAhorro: true,
        metaId: meta.id,
        clasificacion: "Fijo",
      });
    }
  }

  // Renovaciones y trámites programados con fecha y monto en esta quincena
  for (const r of renovaciones || []) {
    const fechaRef = r?.fechaInicio || r?.fechaVencimiento || "";
    if (!r || r.estado === "Cancelado" || !r.monto || !fechaRef) continue;
    const info = periodoDeFechaStr(fechaRef);
    if (!info || info.year !== periodo.year || info.month !== periodo.month || info.quincena !== periodo.quincena) {
      continue;
    }
    const renKey = `renovacion-${r.id}`;
    if (checklist?.items?.[renKey]?.eliminado) continue;
    const montoRen = Number(r.monto) || 0;
    if (montoRen <= 0) continue;
    const catRen = r.categoriaGasto
      ? categoriasMap.get(String(r.categoriaGasto).trim().toLowerCase())
      : null;
    list.push({
      key: renKey,
      nombre: `Renovación: ${r.nombre || r.tipo || "Trámite"}`,
      monto: Math.round(montoRen * 100) / 100,
      icon: RefreshCw,
      metodoDefault: catRen?.metodoPagoDefault || "Sin definir",
      esRenovacion: true,
      renovacionId: r.id,
      tipoRenovacion: r.tipo || "",
      numeroReferencia: r.numeroReferencia || "",
      categoriaGasto: r.categoriaGasto || "",
      entidadId: r.entidadId || catRen?.entidadId || null,
      entidadName: r.entidadName || catRen?.entidadName || "",
      urlPago: r.urlPago || catRen?.urlPago || "",
      clasificacion: "Fijo",
      fechaEvento: fechaRef,
      fechaVencimiento: r.fechaVencimiento || "",
    });
  }

  // Cuotas programadas de seguros (ej. 4 cuotas mensuales día 30 pagadas con tarjeta de crédito)
  for (const s of seguros || []) {
    const cuotasSeg = obtenerCuotasSeguroActivas(s);
    if (cuotasSeg.length === 0) continue;
    const plan = s.planCuotas || {};
    const totalCuotas = cuotasSeg.length;
    const catSeg = plan.categoriaPresupuesto
      ? categoriasMap.get(String(plan.categoriaPresupuesto).trim().toLowerCase())
      : null;

    for (const c of cuotasSeg) {
      const info = periodoDeFechaCuota(c.fechaVencimiento, diasCobro);
      if (!info || info.year !== periodo.year || info.month !== periodo.month || info.quincena !== periodo.quincena) {
        continue;
      }
      const segKey = checklistKeyCuotaSeguro(s.id, c.numero);
      if (checklist?.items?.[segKey]?.eliminado) continue;
      const montoCuota = Number(c.monto) || 0;
      if (montoCuota <= 0) continue;
      list.push({
        key: segKey,
        nombre: `${s.nombre || s.entidadName || "Seguro"} · Cuota ${c.numero}/${totalCuotas}`,
        monto: Math.round(montoCuota * 100) / 100,
        icon: Shield,
        metodoDefault:
          plan.metodoPago || (plan.tarjetaId ? "Tarjeta de crédito" : catSeg?.metodoPagoDefault || "Transferencia"),
        tarjetaDefaultId: plan.tarjetaId || null,
        esSeguroCuota: true,
        seguroId: s.id,
        cuotaNumero: c.numero,
        cuotasTotal: totalCuotas,
        renuevaCarnetPorCuota: Boolean(plan.renuevaCarnetPorCuota),
        categoriaGasto: plan.categoriaPresupuesto || "Seguros",
        entidadId: s.entidadId || null,
        entidadName: s.entidadName || "",
        clasificacion: "Fijo",
        fechaEvento: c.fechaVencimiento,
        fechaVencimiento: c.fechaVencimiento,
        completadoEnCalendario: Boolean(c.pagada),
      });
    }
  }

  // Órdenes de compra activas (y completadas en este período) asociadas al presupuesto más próximo
  for (const orden of ordenesCompra || []) {
    if (!esOrdenCompraVisibleEnPresupuesto(orden)) continue;
    const pOrden = periodoProximoOrdenCompra(orden, diasCobro);
    if (
      !pOrden ||
      pOrden.year !== periodo.year ||
      pOrden.month !== periodo.month ||
      pOrden.quincena !== periodo.quincena
    ) {
      continue;
    }

    const ordenKey = `orden-compra-${orden.id}`;
    if (checklist?.items?.[ordenKey]?.eliminado === true) continue;

    const tienda = resolverTiendaOrdenCompra(orden, entidades, products);
    const montoOrden = totalEstimadoOrdenCompra(orden, products);
    const itemsArr = Array.isArray(orden.items) ? orden.items : [];
    const cantidadProductos = itemsArr.length;
    const compradosCount = itemsArr.filter((x) => x?.comprado).length;
    const completada = orden.estado === "Completada";
    const tituloOrden =
      tienda.entidadName && tienda.entidadName !== "Supermercado"
        ? `${CATEGORIA_ORDEN_SUPERMERCADO} · ${tienda.entidadName}`
        : `${CATEGORIA_ORDEN_SUPERMERCADO}${orden.folio ? ` (${orden.folio})` : ""}`;

    list.push({
      key: ordenKey,
      nombre: tituloOrden,
      categoria: CATEGORIA_ORDEN_SUPERMERCADO,
      monto: Math.round(montoOrden * 100) / 100,
      icon: ShoppingCart,
      metodoDefault: "Efectivo",
      esOrdenCompra: true,
      ordenCompraId: orden.id,
      ordenFolio: orden.folio || "",
      ordenEstado: orden.estado || "Borrador",
      ordenProductosCount: cantidadProductos,
      ordenCompradosCount: compradosCount,
      entidadId: tienda.entidadId || null,
      entidadName: tienda.entidadName || "Supermercado",
      entidadObj: tienda.entidad || null,
      clasificacion: "Variable",
      pagadoPorMovimiento: completada,
      bloqueadoPagado: completada,
    });
  }

  const estaItemEliminado = (it) => {
    if (checklist?.items?.[it.key]?.eliminado) return true;
    if (it.nombre && checklist?.items?.[it.nombre]?.eliminado) return true;
    if (it.categoriaPresupuestoKey && checklist?.items?.[it.categoriaPresupuestoKey]?.eliminado) return true;
    return false;
  };

  for (const it of list) {
    it.montoPresupuestado = it.monto;
    const override = checklist?.items?.[it.key]?.montoOverride;
    if (override != null && !(it.esPrestamo && it.pagadoPorMovimiento && it.montoAbonadoEnPeriodo > 0)) {
      it.monto = Number(override) || 0;
    }
  }

  const listFiltrada = list.filter((it) => !estaItemEliminado(it));

  for (const it of listFiltrada) {
    const grupo = clasificarGrupoChecklist(it);
    it.grupoChecklist = grupo.id;
    it.grupoChecklistLabel = grupo.label;
  }

  const itemsOrdenados = listFiltrada.sort(compararItemsChecklist);

  return {
    items: itemsOrdenados,
    planEstrategia: null,
  };
}

export function generarItemsPeriodo(params) {
  return generarPlanChecklistPeriodo(params).items;
}
