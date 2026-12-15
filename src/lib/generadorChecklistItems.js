import { Wallet, CreditCard, FileText, Calendar, Stethoscope, Wrench, Landmark } from "lucide-react";
import { consumoPresupuesto } from "./presupuestoConsumo";
import { contratoActivoEnMes, calcularQuincenaEfectivaContrato } from "../components/Contratos";
import { clasificarFecha } from "./quincenaConfig";
import { calcularSaldoPendientePrestamo } from "./cuentasSaldo";
import { esMicrocreditoPrestamo, pagadoDePrestamo, tituloPrestamo } from "./endeudamiento";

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

    const categoriasAgregadas = new Set();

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

  // Préstamos formales abonados o saldados durante esta quincena (sincronizado desde Firestore en todos los dispositivos)
  for (const p of prestamos || []) {
    if (!p || esMicrocreditoPrestamo(p)) continue;

    let montoAbonadoEnPeriodo = 0;
    let ultimaFechaMov = "";
    let ultimoMetodoMov = "";

    for (const m of movimientos || []) {
      if (!m || (m.category !== "Pago de préstamo" && m.type !== "Pago de préstamo")) continue;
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

    if (montoAbonadoEnPeriodo <= 0 && !saldadoEnPeriodo && !matchedSavedKey) {
      continue;
    }

    const loanKey = matchedSavedKey || `prestamo-${p.id}`;
    if (checklist?.items?.[loanKey]?.eliminado === true) continue;

    const pagadoTotal = pagadoDePrestamo(p, movimientos);
    const saldoPendiente = Math.max(calcularSaldoPendientePrestamo(p, pagadoTotal), 0);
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

  const esGastoPrioritario = (item) =>
    item.clasificacion === "Fijo" || /^(combustible|gasolina)$/i.test(item.nombre?.trim() || "");

  const listFiltrada = list.filter((it) => !estaItemEliminado(it));

  const itemsOrdenados = listFiltrada.sort((a, b) => {
    const prioridadA = esGastoPrioritario(a) ? 0 : 1;
    const prioridadB = esGastoPrioritario(b) ? 0 : 1;
    return prioridadA - prioridadB || b.monto - a.monto;
  });

  return {
    items: itemsOrdenados,
    planEstrategia: null,
  };
}

export function generarItemsPeriodo(params) {
  return generarPlanChecklistPeriodo(params).items;
}
