import { esMicrocreditoPrestamo } from "./endeudamiento";

function esNumeroValidoSaldo(val) {
  if (val === null || val === undefined) return false;
  if (typeof val === "string" && val.trim() === "") return false;
  const n = Number(val);
  return Number.isFinite(n);
}

function round2(v) {
  return Math.round((Number(v) || 0) * 100) / 100;
}

function normCode(v) {
  return String(v || "").trim().toUpperCase();
}

/**
 * Determina si un movimiento es un pago real de préstamo (cuota regular, abono a capital
 * o liquidación total). Nunca incluye desembolsos ni ingresos.
 */
export function esMovimientoPagoPrestamo(m) {
  if (!m) return false;
  if (m.category === "Desembolso de préstamo" || m.type === "Desembolso" || m.type === "Ingreso") {
    return false;
  }
  const esPago = m.category === "Pago de préstamo" || m.type === "Pago de préstamo";
  if (!esPago) return false;
  const monto = Number(m.amount ?? m.monto) || 0;
  return monto > 0;
}

/**
 * Determina si un movimiento pertenece a un préstamo específico (por prestamoId o prestamoNumero).
 */
export function movimientoPerteneceAPrestamo(m, prestamo) {
  if (!m || !prestamo) return false;
  if (m.prestamoId && prestamo.id && m.prestamoId === prestamo.id) return true;
  if (m.prestamoNumero && prestamo.numero && normCode(m.prestamoNumero) === normCode(prestamo.numero)) {
    return true;
  }
  return false;
}

/**
 * Devuelve todos los movimientos reales de pago de un préstamo (incluyendo abonos a capital
 * y liquidaciones totales), ordenados cronológicamente (más antiguo primero).
 */
export function obtenerPagosRealesPrestamo(prestamo, movimientos = []) {
  if (!prestamo) return [];
  const pagos = [];
  for (const m of movimientos || []) {
    if (!esMovimientoPagoPrestamo(m)) continue;
    if (!movimientoPerteneceAPrestamo(m, prestamo)) continue;
    pagos.push(m);
  }
  pagos.sort((a, b) => {
    const fa = String(a.date || a.fecha || "").slice(0, 10);
    const fb = String(b.date || b.fecha || "").slice(0, 10);
    if (fa !== fb) return fa.localeCompare(fb);
    return String(a.id || "").localeCompare(String(b.id || ""));
  });
  return pagos;
}

/**
 * Devuelve la fecha (YYYY-MM-DD) del último pago real registrado de un préstamo.
 * Nunca devuelve la fecha de hoy ni p.fechaSaldado cuando no hay movimientos reales.
 */
export function obtenerFechaSaldadoReal(prestamo, movimientos = []) {
  const pagos = obtenerPagosRealesPrestamo(prestamo, movimientos);
  let ultima = null;
  for (const m of pagos) {
    const f = String(m.date || m.fecha || "").slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(f)) {
      if (!ultima || f > ultima) ultima = f;
    }
  }
  return ultima;
}

/**
 * Evalúa cuánto se debía de un préstamo y si los pagos reales registrados (cuotas,
 * abonos a capital y liquidaciones totales) cubren ese monto.
 *
 * Orden estricto para determinar lo que se debía:
 *   1) Pago único ("Fecha límite" o microcrédito): `montoAPagar` (si existe), si no `saldoActual`
 *      registrado (o `montoAprobado` en microcréditos).
 *   2) En cuotas: `cuota × cantidadCuotas` (o suma de `cuotasPersonalizadas` si todas tienen monto).
 *   3) Saldo pendiente registrado (`saldoActual`, ajustado con `pagadoAlSync` si existe).
 *   4) Si faltan datos para saberlo, devuelve `faltanDatos: true` y `cubierto: false`.
 */
export function evaluarCoberturaPagosPrestamo(prestamo, movimientos = []) {
  const pagos = obtenerPagosRealesPrestamo(prestamo, movimientos);
  const totalPagado = round2(pagos.reduce((s, m) => s + (Number(m.amount ?? m.monto) || 0), 0));
  const ultimoPagoFecha = obtenerFechaSaldadoReal(prestamo, pagos);

  if (!prestamo) {
    return {
      cubierto: false,
      faltanDatos: true,
      totalPagado: 0,
      totalAdeudado: null,
      faltante: null,
      fuente: "sin_datos",
      ultimoPagoFecha: null,
      cantidadPagos: 0,
      mensajeFaltante: "No se encontró el préstamo.",
    };
  }

  const esPagoUnico = prestamo.frecuenciaCuota === "Fecha límite" || esMicrocreditoPrestamo(prestamo);
  const tieneSaldoActual = esNumeroValidoSaldo(prestamo.saldoActual);
  const tienePagadoAlSync = esNumeroValidoSaldo(prestamo.pagadoAlSync);

  let totalAdeudado = null;
  let faltante = null;
  let fuente = "sin_datos";

  // 1. Pago único: prioridad a montoAPagar
  if (esPagoUnico) {
    const montoAPagar = Number(prestamo.montoAPagar);
    if (Number.isFinite(montoAPagar) && montoAPagar > 0) {
      totalAdeudado = round2(montoAPagar);
      faltante = round2(Math.max(totalAdeudado - totalPagado, 0));
      fuente = "monto_a_pagar";
    } else if (tieneSaldoActual) {
      const saldoNum = Math.max(Number(prestamo.saldoActual), 0);
      if (tienePagadoAlSync) {
        const basePagado = Math.max(Number(prestamo.pagadoAlSync), 0);
        const pagadoPosterior = Math.max(totalPagado - basePagado, 0);
        totalAdeudado = round2(basePagado + saldoNum);
        faltante = round2(Math.max(saldoNum - pagadoPosterior, 0));
      } else {
        totalAdeudado = round2(saldoNum);
        faltante = round2(Math.max(saldoNum - totalPagado, 0));
      }
      fuente = "saldo_registrado";
    } else if (esMicrocreditoPrestamo(prestamo) && Number(prestamo.montoAprobado) > 0) {
      totalAdeudado = round2(Number(prestamo.montoAprobado));
      faltante = round2(Math.max(totalAdeudado - totalPagado, 0));
      fuente = "monto_aprobado_microcredito";
    }
  } else {
    // 2. Cuota × cantidadCuotas (o suma de cuotas personalizadas)
    if (prestamo.frecuenciaCuota === "Personalizado") {
      const rows = Array.isArray(prestamo.cuotasPersonalizadas) ? prestamo.cuotasPersonalizadas : [];
      const todasConMonto = rows.length > 0 && rows.every((c) => Number(c?.monto) > 0);
      if (todasConMonto) {
        totalAdeudado = round2(rows.reduce((s, c) => s + Number(c.monto), 0));
        faltante = round2(Math.max(totalAdeudado - totalPagado, 0));
        fuente = "cuotas_personalizadas";
      }
    } else {
      const cuota = Number(prestamo.cuota);
      const cantidadCuotas = Number(prestamo.cantidadCuotas);
      if (Number.isFinite(cuota) && cuota > 0 && Number.isFinite(cantidadCuotas) && cantidadCuotas > 0) {
        totalAdeudado = round2(cuota * cantidadCuotas);
        faltante = round2(Math.max(totalAdeudado - totalPagado, 0));
        fuente = "cuota_por_cantidad";
      }
    }

    // 3. Saldo pendiente registrado
    if (totalAdeudado == null && tieneSaldoActual) {
      const saldoNum = Math.max(Number(prestamo.saldoActual), 0);
      if (prestamo.esRevolvente) {
        if (saldoNum > 0) {
          totalAdeudado = round2(saldoNum);
          faltante = round2(Math.max(saldoNum - totalPagado, 0));
          fuente = "saldo_registrado";
        } else if (totalPagado > 0.005) {
          totalAdeudado = round2(totalPagado);
          faltante = 0;
          fuente = "saldo_registrado";
        }
      } else if (tienePagadoAlSync) {
        const basePagado = Math.max(Number(prestamo.pagadoAlSync), 0);
        const pagadoPosterior = Math.max(totalPagado - basePagado, 0);
        totalAdeudado = round2(basePagado + saldoNum);
        faltante = round2(Math.max(saldoNum - pagadoPosterior, 0));
        fuente = "saldo_registrado";
      } else if (saldoNum > 0) {
        totalAdeudado = round2(saldoNum);
        faltante = round2(Math.max(saldoNum - totalPagado, 0));
        fuente = "saldo_registrado";
      }
    }
  }

  const faltanDatos = totalAdeudado == null || !(totalAdeudado > 0);
  // Nunca considerar cubierto si no hay pagos reales registrados (> 0)
  const cubierto = !faltanDatos && totalPagado > 0.005 && faltante !== null && faltante <= 0.01;

  let mensajeFaltante = "";
  if (faltanDatos) {
    mensajeFaltante = esPagoUnico
      ? "Faltan datos para calcular lo que se debía (registra el monto a pagar o el saldo pendiente)."
      : "Faltan datos para calcular lo que se debía (registra cuota y cantidad de cuotas, o el saldo pendiente).";
  } else if (!cubierto) {
    mensajeFaltante = `Los pagos registrados (${totalPagado.toFixed(2)}) no cubren lo que se debía (${totalAdeudado.toFixed(2)}). Faltan ${faltante.toFixed(2)}.`;
  }

  return {
    cubierto,
    faltanDatos,
    totalPagado,
    totalAdeudado,
    faltante,
    fuente,
    ultimoPagoFecha,
    cantidadPagos: pagos.length,
    mensajeFaltante,
  };
}

/**
 * Extrae el mes (1..12) si la descripción de un movimiento de préstamo indica
 * explícitamente que corresponde a una cuota movida de ese mes (ej. "movida de enero").
 */
const MESES_REGEX = [
  { mes: 1, re: /\b(?:movid[ao]\s+de|cuota\s+de)\s+enero\b/i },
  { mes: 2, re: /\b(?:movid[ao]\s+de|cuota\s+de)\s+febrero\b/i },
  { mes: 3, re: /\b(?:movid[ao]\s+de|cuota\s+de)\s+marzo\b/i },
  { mes: 4, re: /\b(?:movid[ao]\s+de|cuota\s+de)\s+abril\b/i },
  { mes: 5, re: /\b(?:movid[ao]\s+de|cuota\s+de)\s+mayo\b/i },
  { mes: 6, re: /\b(?:movid[ao]\s+de|cuota\s+de)\s+junio\b/i },
  { mes: 7, re: /\b(?:movid[ao]\s+de|cuota\s+de)\s+julio\b/i },
  { mes: 8, re: /\b(?:movid[ao]\s+de|cuota\s+de)\s+agosto\b/i },
  { mes: 9, re: /\b(?:movid[ao]\s+de|cuota\s+de)\s+septiembre\b/i },
  { mes: 10, re: /\b(?:movid[ao]\s+de|cuota\s+de)\s+octubre\b/i },
  { mes: 11, re: /\b(?:movid[ao]\s+de|cuota\s+de)\s+noviembre\b/i },
  { mes: 12, re: /\b(?:movid[ao]\s+de|cuota\s+de)\s+diciembre\b/i },
];

export function extraerMesCuotaCubiertaEnDescripcion(mov) {
  const desc = String(mov?.description || mov?.descripcion || "").trim();
  if (!desc) return null;
  const fechaStr = String(mov?.date || mov?.fecha || "").slice(0, 10);
  const parts = fechaStr.split("-").map(Number);
  const movYear = parts.length >= 2 && Number.isFinite(parts[0]) ? parts[0] : null;
  const movMonth = parts.length >= 2 && Number.isFinite(parts[1]) ? parts[1] : null;

  for (const entry of MESES_REGEX) {
    if (entry.re.test(desc)) {
      let targetYear = movYear;
      if (movYear && movMonth) {
        // Si el pago fue en nov/dic y dice "movida de enero/febrero", corresponde al año siguiente
        if (movMonth >= 10 && entry.mes <= 3) targetYear = movYear + 1;
        // Si el pago fue en ene/feb y dice "movida de noviembre/diciembre", corresponde al año anterior
        else if (movMonth <= 2 && entry.mes >= 11) targetYear = movYear - 1;
      }
      return { year: targetYear, month: entry.mes };
    }
  }
  return null;
}

/**
 * Busca movimientos reales de pago de préstamo que NO estén enlazados a ninguna cuota
 * (`!m.origenChecklist?.itemKey`) y puedan corresponder a la cuota que el usuario intenta marcar.
 */
export function buscarPagosSinEnlazarParaCuota(prestamo, cuotaItem, movimientos = []) {
  if (!prestamo) return [];
  const pagos = obtenerPagosRealesPrestamo(prestamo, movimientos);
  const sinEnlazar = pagos.filter((m) => {
    if (m.esAbonoCapital === true) return false;
    const orig = m.origenChecklist;
    if (orig && typeof orig.itemKey === "string" && orig.itemKey.trim() !== "") return false;
    return true;
  });

  const montoObj = Number(cuotaItem?.montoPresupuestado ?? cuotaItem?.monto ?? prestamo.cuota) || 0;
  const montoFaltanteObj = Number(cuotaItem?.montoFaltante) > 0 ? Number(cuotaItem.montoFaltante) : 0;
  const fechaObj = String(cuotaItem?.fechaCuota || "").slice(0, 10);

  return sinEnlazar
    .map((m) => {
      const montoM = Number(m.amount ?? m.monto) || 0;
      const fechaM = String(m.date || m.fecha || "").slice(0, 10);
      const diffMontoFull = montoObj > 0 ? Math.abs(montoM - montoObj) : Infinity;
      const diffMontoFaltante = montoFaltanteObj > 0 ? Math.abs(montoM - montoFaltanteObj) : Infinity;
      const diffMonto = Math.min(diffMontoFull, diffMontoFaltante);
      let diffDias = 999;
      if (/^\d{4}-\d{2}-\d{2}$/.test(fechaObj) && /^\d{4}-\d{2}-\d{2}$/.test(fechaM)) {
        const t1 = Date.parse(`${fechaObj}T00:00:00Z`);
        const t2 = Date.parse(`${fechaM}T00:00:00Z`);
        if (Number.isFinite(t1) && Number.isFinite(t2)) {
          diffDias = Math.abs(Math.round((t2 - t1) / 86400000));
        }
      }
      const coincideMonto =
        (montoObj > 0 && diffMontoFull <= Math.max(5, montoObj * 0.05)) ||
        (montoFaltanteObj > 0 && diffMontoFaltante <= Math.max(5, montoFaltanteObj * 0.05));
      const coincideFecha = diffDias <= 20;
      return {
        movimiento: m,
        coincideMonto,
        coincideFecha,
        diffDias,
        diffMonto,
        relevancia: (coincideMonto ? 2 : 0) + (coincideFecha ? 2 : 0),
      };
    })
    .filter((x) => x.relevancia >= 2)
    .sort((a, b) => b.relevancia - a.relevancia || a.diffDias - b.diffDias || a.diffMonto - b.diffMonto);
}

/**
 * Auditoría de solo lectura de préstamos, cuotas marcadas y enlaces de pagos.
 * No modifica ningún dato.
 */
export function auditarPrestamosYCuotas({ prestamos = [], movimientos = [], checklistsPorPeriodo = {} } = {}) {
  const prestamosById = new Map();
  for (const p of prestamos || []) {
    if (p?.id) prestamosById.set(p.id, p);
  }

  const prestamosPagadosSinCobertura = [];
  const prestamosCerradosSinPago = [];
  const diagnosticoPrestamosActivos = [];

  for (const p of prestamos || []) {
    if (!p) continue;
    const nombre = p.concepto || (p.numero ? `${p.numero}${p.entidadName ? ` · ${p.entidadName}` : ""}` : p.entidadName || p.id);

    if (p.estado !== "Pagado") {
      if ((p.estado === "Activo" || p.estado === "En mora") && !esMicrocreditoPrestamo(p)) {
        const eliminadosEnChecklist = [];
        for (const [pKey, docData] of Object.entries(checklistsPorPeriodo || {})) {
          const items = docData?.items || docData || {};
          for (const [iKey, val] of Object.entries(items)) {
            if ((iKey === `prestamo-${p.id}` || iKey.startsWith(`prestamo-${p.id}-`)) && val?.eliminado === true) {
              eliminadosEnChecklist.push({ periodoKey: pKey, itemKey: iKey });
            }
          }
        }
        const overridesQ = p.quincenaOverrides && Object.keys(p.quincenaOverrides).length > 0 ? p.quincenaOverrides : null;
        const overridesP = p.presupuestoOverrides && Object.keys(p.presupuestoOverrides).length > 0 ? p.presupuestoOverrides : null;
        const diasP = Array.isArray(p.diasPago) ? p.diasPago : [];
        if (overridesQ || overridesP || eliminadosEnChecklist.length > 0 || diasP.length === 0) {
          diagnosticoPrestamosActivos.push({
            id: p.id,
            numero: p.numero || null,
            nombre,
            frecuenciaCuota: p.frecuenciaCuota || "Mensual",
            diasPago: diasP,
            fechaPrimerPago: p.fechaPrimerPago || null,
            quincenaOverrides: overridesQ,
            presupuestoOverrides: overridesP,
            eliminadosEnChecklist,
          });
        }
      }
      continue;
    }

    const cov = evaluarCoberturaPagosPrestamo(p, movimientos);

    if (p.cerradoSinPago === true) {
      prestamosCerradosSinPago.push({
        id: p.id,
        numero: p.numero || null,
        entidad: p.entidadName || p.acreedor || null,
        nombre,
        motivoCierreSinPago: p.motivoCierreSinPago || "",
        cerradoSinPagoEn: p.cerradoSinPagoEn || null,
        totalPagadoReal: cov.totalPagado,
      });
      continue;
    }

    if (!cov.cubierto) {
      prestamosPagadosSinCobertura.push({
        id: p.id,
        numero: p.numero || null,
        entidad: p.entidadName || p.acreedor || null,
        nombre,
        esMicrocredito: esMicrocreditoPrestamo(p),
        totalAdeudado: cov.totalAdeudado,
        totalPagado: cov.totalPagado,
        faltante: cov.faltante,
        faltanDatos: cov.faltanDatos,
        fuenteCalculo: cov.fuente,
        cantidadPagos: cov.cantidadPagos,
        fechaUltimoPagoReal: cov.ultimoPagoFecha,
        fechaSaldadoGuardada: p.fechaSaldado ? String(p.fechaSaldado).slice(0, 10) : null,
        estadoManual: Boolean(p.estadoManual || p.marcadoPagadoManual),
        motivo: cov.mensajeFaltante,
      });
    }
  }

  // Indexar todos los pagos reales de préstamo
  const pagosSinEnlazar = [];
  const enlacesPorMovimiento = new Map(); // movId -> Set("periodoKey::itemKey")
  const movsByKeyPeriodo = new Map(); // "periodoKey::itemKey" -> Array<mov>
  const movById = new Map();

  for (const m of movimientos || []) {
    if (!esMovimientoPagoPrestamo(m)) continue;
    if (m.id) movById.set(m.id, m);

    const orig = m.origenChecklist;
    const tieneEnlace = Boolean(orig && typeof orig.periodoKey === "string" && orig.periodoKey && typeof orig.itemKey === "string" && orig.itemKey);

    if (!tieneEnlace) {
      if (m.esAbonoCapital !== true) {
        const p = m.prestamoId ? prestamosById.get(m.prestamoId) : null;
        pagosSinEnlazar.push({
          movimientoId: m.id || null,
          prestamoId: m.prestamoId || null,
          prestamoNumero: m.prestamoNumero || p?.numero || null,
          entidad: m.entidadName || p?.entidadName || null,
          fecha: String(m.date || m.fecha || "").slice(0, 10) || null,
          monto: round2(Number(m.amount ?? m.monto) || 0),
          descripcion: m.description || m.descripcion || "",
        });
      }
    } else {
      const refKey = `${orig.periodoKey}::${orig.itemKey}`;
      if (!movsByKeyPeriodo.has(refKey)) movsByKeyPeriodo.set(refKey, []);
      movsByKeyPeriodo.get(refKey).push(m);
      if (m.id) {
        if (!enlacesPorMovimiento.has(m.id)) enlacesPorMovimiento.set(m.id, new Set());
        enlacesPorMovimiento.get(m.id).add(refKey);
      }
    }
  }

  // Revisar todas las cuotas marcadas en checklistPagos
  const cuotasMarcadasSinMovimiento = [];

  for (const [periodoKey, docData] of Object.entries(checklistsPorPeriodo || {})) {
    const items = docData?.items || docData || {};
    if (!items || typeof items !== "object") continue;

    for (const [itemKey, val] of Object.entries(items)) {
      if (!itemKey || !itemKey.startsWith("prestamo-")) continue;
      if (!val || val.eliminado === true) continue;

      // Extraer referencias explícitas de movimientoId/movimientoIds guardadas en el checklist
      const idsGuardados = new Set();
      if (typeof val.movimientoId === "string" && val.movimientoId) idsGuardados.add(val.movimientoId);
      if (Array.isArray(val.movimientoIds)) {
        for (const mid of val.movimientoIds) {
          if (typeof mid === "string" && mid) idsGuardados.add(mid);
        }
      }
      for (const mid of idsGuardados) {
        if (!enlacesPorMovimiento.has(mid)) enlacesPorMovimiento.set(mid, new Set());
        enlacesPorMovimiento.get(mid).add(`${periodoKey}::${itemKey}`);
      }

      if (val.pagado !== true) continue;

      const refKey = `${periodoKey}::${itemKey}`;
      const movsEnlazados = [...(movsByKeyPeriodo.get(refKey) || [])];
      // También incluir movimientos referenciados por movimientoId en el checklist que aún existan
      for (const mid of idsGuardados) {
        const m = movById.get(mid);
        if (m && !movsEnlazados.some((x) => x.id === m.id)) {
          movsEnlazados.push(m);
        }
      }

      const montoEnlazado = round2(movsEnlazados.reduce((s, m) => s + (Number(m.amount ?? m.monto) || 0), 0));
      const pMatch = (prestamos || []).find((p) => itemKey === `prestamo-${p.id}` || itemKey.startsWith(`prestamo-${p.id}-`));
      const montoEsperado = round2(
        Number(val.montoCuota) > 0
          ? Number(val.montoCuota)
          : Number(val.montoPagado) > 0
            ? Number(val.montoPagado)
            : Number(pMatch?.cuota) || 0
      );

      if (movsEnlazados.length === 0 || (montoEsperado > 0 && montoEnlazado < montoEsperado - 0.01)) {
        cuotasMarcadasSinMovimiento.push({
          periodoKey,
          itemKey,
          prestamoId: pMatch?.id || null,
          prestamoNumero: pMatch?.numero || null,
          nombre: val.nombre || pMatch?.concepto || pMatch?.numero || itemKey,
          montoMarcado: montoEsperado,
          montoMovimientoEnlazado: montoEnlazado,
          faltante: montoEsperado > 0 ? round2(Math.max(montoEsperado - montoEnlazado, 0)) : null,
          cantidadMovimientosEnlazados: movsEnlazados.length,
          motivo:
            movsEnlazados.length === 0
              ? "Cuota marcada como pagada en el checklist sin ningún movimiento de pago enlazado."
              : `El movimiento enlazado (${montoEnlazado.toFixed(2)}) no cubre el monto marcado (${montoEsperado.toFixed(2)}).`,
        });
      }
    }
  }

  // Pagos enlazados a más de una cuota
  const pagosEnlazadosAMasDeUnaCuota = [];
  for (const [movId, refsSet] of enlacesPorMovimiento.entries()) {
    if (refsSet.size > 1) {
      const m = movById.get(movId) || null;
      const p = m?.prestamoId ? prestamosById.get(m.prestamoId) : null;
      pagosEnlazadosAMasDeUnaCuota.push({
        movimientoId: movId,
        prestamoId: m?.prestamoId || null,
        prestamoNumero: m?.prestamoNumero || p?.numero || null,
        fecha: m ? String(m.date || m.fecha || "").slice(0, 10) : null,
        monto: m ? round2(Number(m.amount ?? m.monto) || 0) : null,
        descripcion: m?.description || m?.descripcion || "",
        cuotasEnlazadas: [...refsSet].map((r) => {
          const [periodoKey, itemKey] = r.split("::");
          return { periodoKey, itemKey };
        }),
      });
    }
  }

  return {
    soloLectura: true,
    resumen: {
      prestamosPagadosSinCobertura: prestamosPagadosSinCobertura.length,
      prestamosCerradosSinPago: prestamosCerradosSinPago.length,
      cuotasMarcadasSinMovimiento: cuotasMarcadasSinMovimiento.length,
      pagosSinEnlazar: pagosSinEnlazar.length,
      pagosEnlazadosAMasDeUnaCuota: pagosEnlazadosAMasDeUnaCuota.length,
    },
    prestamosPagadosSinCobertura,
    prestamosCerradosSinPago,
    cuotasMarcadasSinMovimiento,
    pagosSinEnlazar,
    pagosEnlazadosAMasDeUnaCuota,
    diagnosticoPrestamosActivos,
  };
}
