// Evaluación del estatus de pago (al día / pendiente / vencido) de cada servicio o contrato.
// Reutiliza los registros de Movimientos ("Pago de servicio") y del Checklist de pagos.

const MS_DIA = 86400000;

function normalizar(texto) {
  return String(texto || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function inicioDelDia(fecha) {
  return new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate());
}

function fechaEnMes(year, month, day) {
  const maxDia = new Date(year, month, 0).getDate();
  const clamped = Math.min(Math.max(Math.round(Number(day) || 1), 1), maxDia);
  return new Date(year, month - 1, clamped);
}

function sumarDias(fecha, dias) {
  return new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate() + (Number(dias) || 0));
}

function diferenciaDias(a, b) {
  return Math.round((inicioDelDia(a).getTime() - inicioDelDia(b).getTime()) / MS_DIA);
}

function parseFechaISO(fechaStr) {
  if (!fechaStr || typeof fechaStr !== "string") return null;
  const m = fechaStr.trim().slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function mesAnterior(year, month) {
  if (month === 1) return { year: year - 1, month: 12 };
  return { year, month: month - 1 };
}

function contratoVigenteEnMes(contrato, year, month) {
  const mesIdx = year * 12 + (month - 1);
  if (contrato.fechaInicio) {
    const fIni = parseFechaISO(contrato.fechaInicio);
    if (fIni && mesIdx < fIni.getFullYear() * 12 + fIni.getMonth()) return false;
  }
  if (contrato.fechaFin) {
    const fFin = parseFechaISO(contrato.fechaFin);
    if (fFin && mesIdx > fFin.getFullYear() * 12 + fFin.getMonth()) return false;
  }
  return true;
}

function coincideMovimientoContrato(m, contrato) {
  if (!m || !contrato) return false;
  const itemKey = m.origenChecklist?.itemKey;
  if (itemKey && itemKey === `contrato-${contrato.id}`) return true;

  const esPagoServicio = m.category === "Pago de servicio" || m.type === "Pago de servicio";
  if (!esPagoServicio) return false;

  if (m.contratoId && m.contratoId === contrato.id) return true;
  if (!m.contratoId && m.contratoNombre && contrato.nombre) {
    return normalizar(m.contratoNombre) === normalizar(contrato.nombre);
  }
  return false;
}

function obtenerPagosContrato(contrato, movimientos = [], checklistTodos = {}) {
  const eventos = [];

  for (const m of movimientos || []) {
    if (!coincideMovimientoContrato(m, contrato)) continue;
    const fecha = parseFechaISO(m.date);
    if (!fecha) continue;
    eventos.push({
      fecha,
      monto: Number(m.amount) || 0,
      origen: "movimiento",
      periodYM: `${fecha.getFullYear()}-${fecha.getMonth() + 1}`,
    });
  }

  const contractKey = `contrato-${contrato.id}`;
  for (const [pKey, pData] of Object.entries(checklistTodos || {})) {
    const entry = pData?.items?.[contractKey];
    if (!entry?.pagado || entry?.eliminado) continue;
    const match = String(pKey).match(/^(\d{4})-(\d{1,2})-(Q1|Q2)$/);
    if (!match) continue;
    const y = Number(match[1]);
    const mo = Number(match[2]);
    const q = match[3];
    const fechaEntry = parseFechaISO(entry.fechaPago) || new Date(y, mo - 1, q === "Q2" ? 20 : 10);
    // Evita duplicar si ya existe un movimiento registrado para el mismo mes
    const yaEnMov = eventos.some((ev) => ev.origen === "movimiento" && ev.periodYM === `${y}-${mo}`);
    if (!yaEnMov) {
      eventos.push({
        fecha: fechaEntry,
        monto: Number(entry.montoPagado) || Number(contrato.montoEstimado) || 0,
        origen: "checklist",
        periodYM: `${y}-${mo}`,
        checklistPeriodo: { year: y, month: mo, quincena: q },
      });
    }
  }

  eventos.sort((a, b) => a.fecha.getTime() - b.fecha.getTime());
  return eventos;
}

function cicloEfectivoChecklist(diaPago, diasGracia, year, month) {
  const dia = Number(diaPago) || 0;
  const gracia = Number(diasGracia) || 0;
  if (!dia) return { year, month, quincena: "Q1" };
  const efectivo = dia + gracia;
  if (efectivo <= 30) {
    return { year, month, quincena: efectivo >= 15 ? "Q2" : "Q1" };
  }
  const diaProx = efectivo - 30;
  const nextM = month === 12 ? 1 : month + 1;
  const nextY = month === 12 ? year + 1 : year;
  return { year: nextY, month: nextM, quincena: diaProx >= 15 ? "Q2" : "Q1" };
}

function formatDiaMesCorto(fecha) {
  const meses = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  return `${fecha.getDate()} ${meses[fecha.getMonth()]}`;
}

/**
 * Clasifica el tipo visual de servicio (agua, internet, movil, luz, gas, tv, alquiler, seguro, otro)
 * revisando primero `tipo` y luego palabras clave en `nombre`.
 */
export function detectarCategoriaServicio(contrato) {
  const tipoNorm = normalizar(contrato?.tipo);
  const nombreNorm = normalizar(contrato?.nombre);
  const todo = `${tipoNorm} ${nombreNorm}`;

  if (tipoNorm === "agua" || /\b(agua|coraasan|caasd|inapa|acueducto)\b/.test(todo)) return "agua";
  if (tipoNorm === "internet" || /\b(internet|fibra|wifi|banda ancha|starlink)\b/.test(todo)) return "internet";
  if (
    tipoNorm === "telefono" ||
    /\b(movil|celular|plan movil|linea|postpago|prepago|claro|altice|viva|telefono|telefonia)\b/.test(todo)
  ) {
    return "movil";
  }
  if (tipoNorm === "electricidad" || /\b(electricidad|luz|energia|edesur|edenorte|edeeste|cepm)\b/.test(todo)) {
    return "luz";
  }
  if (tipoNorm === "gas" || /\b(gas|propano|glp|tropigas)\b/.test(todo)) return "gas";
  if (tipoNorm === "cable/tv" || /\b(cable|tv|television|wind)\b/.test(todo)) return "tv";
  if (tipoNorm === "alquiler" || /\b(alquiler|renta|vivienda|apartamento|condominio|mantenimiento)\b/.test(todo)) {
    return "alquiler";
  }
  if (tipoNorm === "seguro" || /\b(seguro|poliza|ars|mapfre|humano|universal)\b/.test(todo)) return "seguro";
  return "otro";
}

/**
 * Evalúa el estado de pago de un servicio/contrato individual:
 *  - "al_dia"    (verde):    Activo y pagado en el ciclo actual, o aún sin fecha vencida/próxima.
 *  - "pendiente" (amarillo): No está al día aún (facturado/en gracia, próximo a vencer en ≤ 5 días, o sin día de pago).
 *  - "vencido"   (rojo):     Tiene pagos vencidos (fecha límite + gracia superada o mes anterior sin pagar).
 *  - "inactivo"  (gris):     Servicio marcado como Inactivo o Cancelado.
 */
export function evaluarEstadoServicio(contrato, { movimientos = [], checklistTodos = {}, hoy = new Date() } = {}) {
  const categoriaIcono = detectarCategoriaServicio(contrato);
  if (!contrato) return null;

  if (contrato.estado !== "Activo") {
    return {
      contrato,
      categoriaIcono,
      nivel: "inactivo",
      estadoTexto: contrato.estado || "Inactivo",
      detalle: contrato.tipo || "Servicio",
      orden: 3,
      ultimoPagoFecha: null,
    };
  }

  const hoyDia = inicioDelDia(hoy);
  const year = hoyDia.getFullYear();
  const month = hoyDia.getMonth() + 1;
  const diaPago = Number(contrato.diaPago) || 0;
  const diasGracia = Math.max(Number(contrato.diasGracia) || 0, 0);

  const pagos = obtenerPagosContrato(contrato, movimientos, checklistTodos);
  const ultimoPago = pagos.length > 0 ? pagos[pagos.length - 1] : null;
  const usados = new Set();

  // Empareja pagos con un ciclo (year, month) evitando contar el mismo pago en dos meses seguidos
  const buscarPagoParaCiclo = (cy, cm, fFact, fVence) => {
    const eff = cicloEfectivoChecklist(diaPago, diasGracia, cy, cm);
    const minDate = sumarDias(fFact, -20);
    const maxDate = sumarDias(fVence, 25);

    for (let i = 0; i < pagos.length; i += 1) {
      if (usados.has(i)) continue;
      const p = pagos[i];
      if (p.origen === "checklist" && p.checklistPeriodo) {
        const coincideMesFact = p.checklistPeriodo.year === cy && p.checklistPeriodo.month === cm;
        const coincideEff = p.checklistPeriodo.year === eff.year && p.checklistPeriodo.month === eff.month;
        if (coincideMesFact || coincideEff) {
          usados.add(i);
          return p;
        }
        continue;
      }
      if (p.fecha >= minDate && p.fecha <= maxDate) {
        usados.add(i);
        return p;
      }
    }
    return null;
  };

  if (diaPago > 0) {
    const prev = mesAnterior(year, month);
    const fFactPrev = fechaEnMes(prev.year, prev.month, diaPago);
    const fVencePrev = sumarDias(fFactPrev, diasGracia);
    const fFactAct = fechaEnMes(year, month, diaPago);
    const fVenceAct = sumarDias(fFactAct, diasGracia);

    const tieneHistorialPrevio = pagos.some((p) => p.fecha < fFactAct);
    const prevAplica =
      Boolean(contrato.fechaInicio) ? contratoVigenteEnMes(contrato, prev.year, prev.month) : tieneHistorialPrevio;

    const pagoPrev = buscarPagoParaCiclo(prev.year, prev.month, fFactPrev, fVencePrev);
    const pagoAct = buscarPagoParaCiclo(year, month, fFactAct, fVenceAct);

    // 1. Pago vencido del ciclo anterior (solo si ya estaba vigente o tenía historial previo)
    if (prevAplica && hoyDia > fVencePrev && !pagoPrev) {
      const atraso = diferenciaDias(hoyDia, fVencePrev);
      return {
        contrato,
        categoriaIcono,
        nivel: "vencido",
        estadoTexto: "Vencido",
        detalle: `Atraso de ${atraso} día${atraso === 1 ? "" : "s"} (ciclo ant.)`,
        orden: 0,
        fechaReferencia: fVencePrev,
        ultimoPagoFecha: ultimoPago?.fecha || null,
      };
    }

    // 2. Ciclo actual pagado → Al día (verde)
    if (pagoAct) {
      return {
        contrato,
        categoriaIcono,
        nivel: "al_dia",
        estadoTexto: "Al día",
        detalle: `Pagado el ${formatDiaMesCorto(pagoAct.fecha)}`,
        orden: 2,
        fechaReferencia: pagoAct.fecha,
        ultimoPagoFecha: pagoAct.fecha,
      };
    }

    // 3. Ciclo actual vencido (pasó fecha de corte + días de gracia) → Vencido (rojo)
    if (hoyDia > fVenceAct) {
      const atraso = diferenciaDias(hoyDia, fVenceAct);
      return {
        contrato,
        categoriaIcono,
        nivel: "vencido",
        estadoTexto: "Vencido",
        detalle: `Venció hace ${atraso} día${atraso === 1 ? "" : "s"}`,
        orden: 0,
        fechaReferencia: fVenceAct,
        ultimoPagoFecha: ultimoPago?.fecha || null,
      };
    }

    // 4. Facturado / en período de gracia sin pagar → Pendiente (amarillo)
    if (hoyDia >= fFactAct) {
      const faltan = diferenciaDias(fVenceAct, hoyDia);
      return {
        contrato,
        categoriaIcono,
        nivel: "pendiente",
        estadoTexto: faltan === 0 ? "Vence hoy" : "Pendiente",
        detalle: faltan === 0 ? "Fecha límite hoy" : `Vence en ${faltan} día${faltan === 1 ? "" : "s"} (${formatDiaMesCorto(fVenceAct)})`,
        orden: 1,
        fechaReferencia: fVenceAct,
        ultimoPagoFecha: ultimoPago?.fecha || null,
      };
    }

    // 5. Próximo a facturar en ≤ 5 días → Próximo (amarillo)
    const diasParaFact = diferenciaDias(fFactAct, hoyDia);
    if (diasParaFact <= 5) {
      return {
        contrato,
        categoriaIcono,
        nivel: "pendiente",
        estadoTexto: "Próximo",
        detalle: `Pago en ${diasParaFact} día${diasParaFact === 1 ? "" : "s"} (${formatDiaMesCorto(fFactAct)})`,
        orden: 1,
        fechaReferencia: fFactAct,
        ultimoPagoFecha: ultimoPago?.fecha || null,
      };
    }

    // 6. Todo al día y aún falta para la próxima fecha → Al día (verde)
    return {
      contrato,
      categoriaIcono,
      nivel: "al_dia",
      estadoTexto: "Al día",
      detalle: `Próx. pago ${formatDiaMesCorto(fFactAct)}`,
      orden: 2,
      fechaReferencia: fFactAct,
      ultimoPagoFecha: ultimoPago?.fecha || null,
    };
  }

  // Servicio activo sin día de pago configurado
  const pagadoEsteMes = pagos.some((p) => p.periodYM === `${year}-${month}`);
  if (pagadoEsteMes) {
    return {
      contrato,
      categoriaIcono,
      nivel: "al_dia",
      estadoTexto: "Al día",
      detalle: `Pagado en ${formatDiaMesCorto(ultimoPago.fecha)}`,
      orden: 2,
      ultimoPagoFecha: ultimoPago?.fecha || null,
    };
  }

  return {
    contrato,
    categoriaIcono,
    nivel: "pendiente",
    estadoTexto: "Pendiente",
    detalle: "Sin fecha de pago definida",
    orden: 1,
    ultimoPagoFecha: ultimoPago?.fecha || null,
  };
}

/**
 * Evalúa y ordena todos los servicios (vencidos primero, luego pendientes,
 * luego al día, y por último inactivos/cancelados).
 */
export function evaluarServicios(contratos = [], opciones = {}) {
  const lista = (contratos || [])
    .map((c) => evaluarEstadoServicio(c, opciones))
    .filter(Boolean)
    .sort((a, b) => {
      if (a.orden !== b.orden) return a.orden - b.orden;
      const tA = a.fechaReferencia ? a.fechaReferencia.getTime() : Number.MAX_SAFE_INTEGER;
      const tB = b.fechaReferencia ? b.fechaReferencia.getTime() : Number.MAX_SAFE_INTEGER;
      if (tA !== tB) return tA - tB;
      return String(a.contrato?.nombre || "").localeCompare(String(b.contrato?.nombre || ""), "es");
    });

  const activos = lista.filter((s) => s.nivel !== "inactivo");
  const alDia = activos.filter((s) => s.nivel === "al_dia").length;
  const pendientes = activos.filter((s) => s.nivel === "pendiente").length;
  const vencidos = activos.filter((s) => s.nivel === "vencido").length;

  return {
    lista,
    activos,
    resumen: {
      total: lista.length,
      activos: activos.length,
      alDia,
      pendientes,
      vencidos,
      inactivos: lista.length - activos.length,
    },
  };
}
