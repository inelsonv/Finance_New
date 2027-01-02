import { calcularSaldoPendientePrestamo } from "./cuentasSaldo";

function pad2(n) {
  return String(n).padStart(2, "0");
}

export function hoyLocalISO(hoy = new Date()) {
  const d = hoy instanceof Date ? hoy : new Date(hoy);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function formatDM(fechaStr) {
  if (!fechaStr || typeof fechaStr !== "string") return "";
  const parts = fechaStr.split("-");
  if (parts.length < 3) return fechaStr;
  return `${parts[2]}/${parts[1]}`;
}

function diffDiasLocal(fechaStr, hoy = new Date()) {
  if (!fechaStr) return null;
  const base = hoy instanceof Date ? new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate()) : new Date(hoy);
  base.setHours(0, 0, 0, 0);
  const target = new Date(fechaStr + "T00:00:00");
  if (Number.isNaN(target.getTime())) return null;
  return Math.round((target - base) / 86400000);
}

export function esMicrocreditoPrestamo(p) {
  return Boolean(p && (p.esMicrocredito || p.tipo === "Microcrédito"));
}

export function nombreCortoPrestamo(p) {
  if (!p) return "Préstamo";
  if (!esMicrocreditoPrestamo(p) && p.numero) return p.numero;
  return String(p.concepto || p.acreedor || p.entidadName || p.numero || "Microcrédito").trim();
}

export function tituloPrestamo(p, { incluirPrefijo = true } = {}) {
  if (!p) return incluirPrefijo ? "Préstamo" : "";
  if (!esMicrocreditoPrestamo(p) && p.numero) {
    return incluirPrefijo
      ? `Préstamo ${p.numero}${p.entidadName ? ` · ${p.entidadName}` : ""}`
      : `${p.numero}${p.entidadName ? ` · ${p.entidadName}` : ""}`;
  }
  const concepto = String(p.concepto || "").trim();
  const acreedor = String(p.acreedor || p.entidadName || "").trim();
  const base = concepto || acreedor || "Microcrédito";
  const extra = concepto && acreedor && concepto.toLowerCase() !== acreedor.toLowerCase() ? ` · ${acreedor}` : "";
  return incluirPrefijo ? `Microcrédito · ${base}${extra}` : `${base}${extra}`;
}

export function sumarPagosPorPrestamo(movimientos = []) {
  const map = {};
  for (const m of movimientos || []) {
    if (!m || m.category !== "Pago de préstamo") continue;
    const am = Number(m.amount) || 0;
    if (am <= 0) continue;
    if (m.prestamoId) {
      map[m.prestamoId] = (map[m.prestamoId] || 0) + am;
    }
  }
  return map;
}

export function pagadoDePrestamo(prestamo, movimientos = []) {
  if (!prestamo) return 0;
  let total = 0;
  for (const m of movimientos || []) {
    if (!m || m.category !== "Pago de préstamo") continue;
    if (
      m.prestamoId === prestamo.id ||
      (m.prestamoNumero && prestamo.numero && m.prestamoNumero === prestamo.numero)
    ) {
      total += Number(m.amount) || 0;
    }
  }
  return total;
}

/**
 * Resuelve las cuotas personalizadas de un préstamo aplicando overrides y
 * descontando lo ya pagado. Si existen fechas sin monto explícito, distribuye
 * el saldo pendiente restante entre ellas para que no queden en RD$ 0.
 */
export function resolverCuotasPersonalizadasPendientes(prestamo, pagado = 0) {
  const rawList = Array.isArray(prestamo?.cuotasPersonalizadas) ? prestamo.cuotasPersonalizadas : [];
  if (rawList.length === 0) return [];

  const overrides = prestamo?.cuotasPersonalizadasOverrides || {};
  const pendienteTotal = calcularSaldoPendientePrestamo(prestamo, pagado);

  const conFecha = rawList
    .filter((c) => c && c.fecha)
    .map((c) => {
      const ov = overrides[c.fecha];
      const fechaEfectiva = typeof ov === "string" ? ov : ov?.fecha || c.fecha;
      const montoNum = Number(c.monto) || 0;
      return {
        fechaOriginal: c.fecha,
        fecha: fechaEfectiva,
        montoExplicit: montoNum,
      };
    })
    .filter((c) => c.fecha)
    .sort((a, b) => a.fecha.localeCompare(b.fecha));

  if (conFecha.length === 0) return [];

  const sinMontoCount = conFecha.filter((c) => c.montoExplicit <= 0).length;
  const sumaExplicitos = conFecha.reduce((s, c) => s + (c.montoExplicit > 0 ? c.montoExplicit : 0), 0);
  const remanenteParaSinMonto = Math.max(pendienteTotal - Math.max(sumaExplicitos - pagado, 0), 0);
  const montoPorFechaSinMonto =
    sinMontoCount > 0 ? Math.round((remanenteParaSinMonto / sinMontoCount) * 100) / 100 : 0;

  let restantePagado = Math.max(Number(pagado) || 0, 0);
  const pendientes = [];

  for (const item of conFecha) {
    const montoCuota = item.montoExplicit > 0 ? item.montoExplicit : montoPorFechaSinMonto;
    if (montoCuota <= 0) continue;

    if (item.montoExplicit > 0) {
      if (restantePagado >= montoCuota - 0.01) {
        restantePagado = Math.max(restantePagado - montoCuota, 0);
        continue;
      }
      const montoPendiente = Math.max(montoCuota - restantePagado, 0);
      restantePagado = 0;
      if (montoPendiente > 0.01) {
        pendientes.push({ fecha: item.fecha, monto: montoPendiente });
      }
    } else {
      if (montoCuota > 0.01) {
        pendientes.push({ fecha: item.fecha, monto: montoCuota });
      }
    }
  }

  return pendientes;
}

/**
 * Calcula el compromiso mensual real de un préstamo para el cálculo de
 * Nivel de endeudamiento y listados asociados, incluyendo:
 * - Préstamos con cuota mensual fija (`cuota > 0`)
 * - Préstamos con fechas específicas / irregulares (`Personalizado`, ej. Efectivo Ya)
 * - Préstamos sin cuota fija con fecha límite o pago único (`Fecha límite` / plazo 1 / sin cuota, ej. Vana)
 */
export function evaluarCompromisoMensualPrestamo(prestamo, pagado = 0, hoy = new Date()) {
  const empty = {
    incluido: false,
    montoMensual: 0,
    etiqueta: "",
    tipoCompromiso: "ninguno",
    fechaProxima: null,
    cuotasPeriodo: [],
    pendiente: 0,
  };

  if (!prestamo || esMicrocreditoPrestamo(prestamo) || (prestamo.estado !== "Activo" && prestamo.estado !== "En mora")) {
    return empty;
  }

  const pendiente = calcularSaldoPendientePrestamo(prestamo, pagado);
  if (prestamo.saldoActual != null && Number(prestamo.saldoActual) <= 0) {
    return empty;
  }

  const hoyStr = hoyLocalISO(hoy);
  const mesActualYM = hoyStr.slice(0, 7);

  // 1. Préstamos con fechas específicas (cuotas irregulares / sin cuota mensual fija)
  if (
    prestamo.frecuenciaCuota === "Personalizado" ||
    (Array.isArray(prestamo.cuotasPersonalizadas) && prestamo.cuotasPersonalizadas.length > 0 && !(Number(prestamo.cuota) > 0))
  ) {
    const pendientes = resolverCuotasPersonalizadasPendientes(prestamo, pagado);
    if (pendientes.length > 0) {
      const enMesActualOVencidas = pendientes.filter((c) => c.fecha.slice(0, 7) <= mesActualYM);
      let seleccionadas = [];

      if (enMesActualOVencidas.length > 0) {
        seleccionadas = enMesActualOVencidas;
      } else {
        const primera = pendientes[0];
        const diasHastaPrimera = diffDiasLocal(primera.fecha, hoy);
        if (diasHastaPrimera != null && diasHastaPrimera <= 45) {
          const targetYM = primera.fecha.slice(0, 7);
          seleccionadas = pendientes.filter((c) => c.fecha.slice(0, 7) === targetYM);
        } else {
          // Si las fechas empiezan más adelante (>45 días), prorratea el total pendiente
          const ultima = pendientes[pendientes.length - 1];
          const diasHastaUltima = Math.max(30, diffDiasLocal(ultima.fecha, hoy) || 30);
          const mesesSpan = Math.max(1, Math.ceil(diasHastaUltima / 30));
          const totalPend = pendientes.reduce((s, c) => s + c.monto, 0);
          return {
            incluido: totalPend > 0,
            montoMensual: Math.round((totalPend / mesesSpan) * 100) / 100,
            etiqueta: `${pendientes.length} ${pendientes.length === 1 ? "fecha" : "fechas"} (${pendientes.map((c) => formatDM(c.fecha)).join(", ")})`,
            tipoCompromiso: "personalizado",
            fechaProxima: primera.fecha,
            cuotasPeriodo: pendientes,
            pendiente,
          };
        }
      }

      const montoMensual = Math.round(seleccionadas.reduce((s, c) => s + c.monto, 0) * 100) / 100;
      if (montoMensual > 0) {
        const fechasTexto = seleccionadas.map((c) => formatDM(c.fecha)).join(", ");
        const esUnicaHoy =
          seleccionadas.length === 1 && seleccionadas[0].fecha === hoyStr;
        const esUnicaVencida =
          seleccionadas.length === 1 && seleccionadas[0].fecha < hoyStr;
        const etiqueta = esUnicaHoy
          ? `Vence hoy (${fechasTexto})`
          : esUnicaVencida
          ? `Vencido (${fechasTexto})`
          : `${seleccionadas.length} ${seleccionadas.length === 1 ? "cuota" : "cuotas"} (${fechasTexto})`;

        return {
          incluido: true,
          montoMensual,
          etiqueta,
          tipoCompromiso: "personalizado",
          fechaProxima: seleccionadas[0].fecha,
          cuotasPeriodo: seleccionadas,
          pendiente,
        };
      }
    }
  }

  // 2. Préstamos con cuota fija establecida (mensual o quincenal, excepto si es "Fecha límite")
  if (prestamo.frecuenciaCuota === "Quincenal" && Number(prestamo.cuota) > 0) {
    const cuotaNum = Number(prestamo.cuota);
    const montoMensual = Math.round(cuotaNum * 2 * 100) / 100;
    return {
      incluido: montoMensual > 0,
      montoMensual,
      etiqueta: "Cuota quincenal (2×/mes)",
      tipoCompromiso: "quincenal",
      fechaProxima: prestamo.fechaLimite || null,
      cuotasPeriodo: [],
      pendiente,
    };
  }

  if (prestamo.frecuenciaCuota !== "Fecha límite" && Number(prestamo.cuota) > 0) {
    const plazoMeses =
      prestamo.cantidadCuotas != null && Number(prestamo.cantidadCuotas) > 0
        ? Number(prestamo.cantidadCuotas)
        : prestamo.plazoUnidad === "años"
          ? (Number(prestamo.plazo) || 0) * 12
          : Number(prestamo.plazo) || 0;
    const cuotaNum = Number(prestamo.cuota);
    const montoMensual = plazoMeses === 1 && pendiente > 0 ? Math.min(cuotaNum, pendiente) : cuotaNum;
    return {
      incluido: montoMensual > 0,
      montoMensual,
      etiqueta: plazoMeses === 1 ? "Cuota única" : "Cuota mensual",
      tipoCompromiso: "mensual",
      fechaProxima: prestamo.fechaLimite || null,
      cuotasPeriodo: [],
      pendiente,
    };
  }

  // 3. Préstamos sin cuota fija establecida: fecha límite / pago único / sin cuota configurada (ej. Vana)
  if (pendiente <= 0) return empty;

  // Evita asumir un préstamo bancario recién sincronizado sin cuota ni plazo como pago de 1 solo mes
  if (
    prestamo.syncResumenProductosTag &&
    !prestamo.fechaLimite &&
    !prestamo.plazo &&
    !(Array.isArray(prestamo.cuotasPersonalizadas) && prestamo.cuotasPersonalizadas.length > 0)
  ) {
    return empty;
  }

  const plazoMeses =
    prestamo.plazoUnidad === "años" ? (Number(prestamo.plazo) || 0) * 12 : Number(prestamo.plazo) || 0;

  if (prestamo.frecuenciaCuota === "Fecha límite" || prestamo.fechaLimite || plazoMeses <= 1) {
    const fechaLim = prestamo.fechaLimite || (plazoMeses === 1 ? prestamo.fechaInicio : null);
    const dias = fechaLim ? diffDiasLocal(fechaLim, hoy) : 0;

    if (!fechaLim || dias == null || dias <= 45) {
      let etiqueta = esMicrocreditoPrestamo(prestamo) ? "Pago único (pendiente)" : "Sin cuota fija (saldo pendiente)";
      if (fechaLim) {
        if (dias === 0) etiqueta = `Vence hoy (${formatDM(fechaLim)})`;
        else if (dias < 0) etiqueta = `Vencido (${formatDM(fechaLim)})`;
        else etiqueta = `Vence ${formatDM(fechaLim)}`;
      }
      return {
        incluido: true,
        montoMensual: Math.round(pendiente * 100) / 100,
        etiqueta,
        tipoCompromiso: "fecha-limite",
        fechaProxima: fechaLim || null,
        cuotasPeriodo: fechaLim ? [{ fecha: fechaLim, monto: pendiente }] : [],
        pendiente,
      };
    }

    const meses = Math.max(1, Math.round(dias / 30));
    return {
      incluido: true,
      montoMensual: Math.round((pendiente / meses) * 100) / 100,
      etiqueta: `Vence ${formatDM(fechaLim)}`,
      tipoCompromiso: "fecha-limite",
      fechaProxima: fechaLim,
      cuotasPeriodo: [{ fecha: fechaLim, monto: pendiente }],
      pendiente,
    };
  }

  // Plazo > 1 meses/años sin cuota fija ingresada
  return {
    incluido: true,
    montoMensual: Math.round((pendiente / plazoMeses) * 100) / 100,
    etiqueta: `Estimado (${plazoMeses} cuotas)`,
    tipoCompromiso: "estimado",
    fechaProxima: prestamo.fechaLimite || null,
    cuotasPeriodo: [],
    pendiente,
  };
}

export function calcularCompromisoPrestamosEndeudamiento(prestamos = [], movimientos = [], hoy = new Date()) {
  let total = 0;
  const detalle = [];
  for (const p of prestamos || []) {
    const pagado = pagadoDePrestamo(p, movimientos);
    const res = evaluarCompromisoMensualPrestamo(p, pagado, hoy);
    if (res.incluido && res.montoMensual > 0) {
      total += res.montoMensual;
      detalle.push({ prestamo: p, ...res });
    }
  }
  return { total: Math.round(total * 100) / 100, detalle };
}
