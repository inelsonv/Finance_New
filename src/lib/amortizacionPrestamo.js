// Genera la tabla de amortización completa de un préstamo a partir de sus datos
// configurados y la cruza con los pagos regulares y abonos extraordinarios a
// capital registrados en Movimientos.

function pad2(n) {
  return String(n).padStart(2, "0");
}

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function sumarMesesAFechaStr(fechaStr, meses) {
  if (!fechaStr || typeof fechaStr !== "string") return "";
  const parts = fechaStr.split("-").map(Number);
  if (parts.length < 3 || parts.some(isNaN)) return fechaStr;
  const [y, m, d] = parts;
  const totalMeses = y * 12 + (m - 1) + meses;
  const ny = Math.floor(totalMeses / 12);
  const nm = (totalMeses % 12) + 1;
  const maxDia = new Date(ny, nm, 0).getDate();
  const nd = Math.min(d, maxDia);
  return `${ny}-${pad2(nm)}-${pad2(nd)}`;
}

// Estima la tasa de interés mensual efectiva (sistema francés) cuando el
// préstamo tiene cuota * plazo > monto aprobado pero no tiene tasa guardada.
function estimarTasaMensual(principal, cuota, n) {
  if (!(principal > 0) || !(cuota > 0) || !(n > 0)) return 0;
  if (cuota * n <= principal + 0.01) return 0;

  const pagoParaTasa = (r) => {
    if (r === 0) return principal / n;
    const f = Math.pow(1 + r, n);
    return (principal * r * f) / (f - 1);
  };

  let lo = 0;
  let hi = 0.5;
  while (pagoParaTasa(hi) < cuota && hi < 5) {
    hi *= 2;
  }

  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (pagoParaTasa(mid) < cuota) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

function calcularCuotaFrancesa(saldo, tasaMensual, n) {
  if (!(saldo > 0) || !(n > 0)) return 0;
  if (!(tasaMensual > 0)) return saldo / n;
  const f = Math.pow(1 + tasaMensual, n);
  return (saldo * tasaMensual * f) / (f - 1);
}

function esMovimientoPagoPrestamo(m, prestamo) {
  if (!m || !prestamo) return false;
  if (m.category !== "Pago de préstamo" && m.type !== "Pago de préstamo") return false;
  return (
    m.prestamoId === prestamo.id ||
    Boolean(m.prestamoNumero && prestamo.numero && m.prestamoNumero === prestamo.numero)
  );
}

function separarPagosPrestamo(prestamo, movimientos = []) {
  const todos = (movimientos || [])
    .filter((m) => esMovimientoPagoPrestamo(m, prestamo))
    .map((m) => ({
      id: m.id,
      fecha: String(m.date || "").slice(0, 10),
      createdAt: String(m.createdAt || ""),
      monto: Number(m.amount) || 0,
      metodoPago: m.metodoPago || "",
      descripcion: m.description || "",
      esAbonoCapital: m.esAbonoCapital === true,
      abonoEstrategia: m.abonoEstrategia || "reducir_plazo",
      comisionAbono: Number(m.comisionAbono) || 0,
      cuentaOrigenNombre: m.cuentaOrigenNombre || "",
    }))
    .filter((p) => p.monto > 0)
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.createdAt.localeCompare(b.createdAt));

  return {
    pagosRegulares: todos.filter((p) => !p.esAbonoCapital),
    abonosCapital: todos.filter((p) => p.esAbonoCapital),
  };
}

function obtenerParametrosOriginales(prestamo) {
  const principal = Math.max(Number(prestamo?.montoAprobado) || 0, 0);
  const nRaw =
    prestamo?.plazoOriginal != null && Number(prestamo.plazoOriginal) > 0
      ? Number(prestamo.plazoOriginal)
      : prestamo?.plazoUnidad === "años"
        ? (Number(prestamo?.plazo) || 0) * 12
        : Number(prestamo?.plazo) || 0;
  const nOriginal = Math.max(Math.round(nRaw), 0);
  const cuotaConfig =
    prestamo?.cuotaOriginal != null && Number(prestamo.cuotaOriginal) > 0
      ? Math.max(Number(prestamo.cuotaOriginal) || 0, 0)
      : Math.max(Number(prestamo?.cuota) || 0, 0);
  const tasaConfig = Number(prestamo?.tasaInteres);

  let tasaAnual = 0;
  let tasaMensual = 0;
  let origenTasa = "sin_interes";

  if (Number.isFinite(tasaConfig) && tasaConfig > 0) {
    tasaAnual = tasaConfig;
    tasaMensual = tasaConfig / 100 / 12;
    origenTasa = "configurada";
  } else if (principal > 0 && cuotaConfig > 0 && nOriginal > 0 && cuotaConfig * nOriginal > principal + 0.01) {
    tasaMensual = estimarTasaMensual(principal, cuotaConfig, nOriginal);
    tasaAnual = tasaMensual * 12 * 100;
    origenTasa = "estimada";
  }

  let cuotaInicial = cuotaConfig;
  if (!(cuotaInicial > 0) && principal > 0 && nOriginal > 0) {
    cuotaInicial = calcularCuotaFrancesa(principal, tasaMensual, nOriginal);
  }

  return {
    principal,
    nOriginal,
    cuotaInicial,
    tasaAnual,
    tasaMensual,
    origenTasa,
  };
}

function construirCronogramaFrances(prestamo, params, pagosRegulares, abonosCapital) {
  const { principal, nOriginal, cuotaInicial, tasaMensual } = params;
  const saldoInicial = principal > 0 ? principal : cuotaInicial * nOriginal;
  let saldo = saldoInicial;
  let cuotaActiva = cuotaInicial;
  let cuotasRestantesPlan = nOriginal;
  const overridesMensuales = prestamo.quincenaOverrides || {};

  const items = []; // mezcla ordenada de cuotas y abonos_capital
  let idxAbono = 0;
  let numeroCuota = 0;
  const hayAbonos = abonosCapital.length > 0;
  const maxIter = Math.max(nOriginal + 12, 120);

  const aplicarAbono = (ab) => {
    const montoAplicado = Math.min(ab.monto, saldo);
    const saldoAntes = saldo;
    saldo = Math.max(saldo - montoAplicado, 0);

    const estrategia = ab.abonoEstrategia || "reducir_plazo";
    const cuotaAntes = cuotaActiva;
    if (estrategia === "reducir_cuota" && saldo > 0.01 && cuotasRestantesPlan > 0) {
      cuotaActiva = calcularCuotaFrancesa(saldo, tasaMensual, cuotasRestantesPlan);
    }

    items.push({
      tipo: "abono_capital",
      id: ab.id,
      numero: null,
      fecha: ab.fecha,
      cuota: round2(ab.monto),
      capital: round2(montoAplicado),
      interes: 0,
      saldoAntes: round2(saldoAntes),
      saldoRestante: round2(saldo),
      estado: "abono",
      abonoEstrategia: estrategia,
      comisionAbono: round2(ab.comisionAbono || 0),
      cuotaAntes: round2(cuotaAntes),
      cuotaDespues: round2(cuotaActiva),
      metodoPagoReal: ab.metodoPago || "",
      cuentaOrigenNombre: ab.cuentaOrigenNombre || "",
      descripcion: ab.descripcion || "",
      fechaPagoReal: ab.fecha,
      montoPagadoReal: round2(ab.monto),
    });
  };

  for (let i = 1; i <= maxIter; i++) {
    if (saldo <= 0.01) break;
    if (!hayAbonos && i > nOriginal) break;

    const fechaPrimera = prestamo.fechaPrimerPago || prestamo.fechaInicio;
    const fechaBase = fechaPrimera ? sumarMesesAFechaStr(fechaPrimera, i - 1) : "";
    let fechaEfectiva = fechaBase;
    if (fechaBase) {
      const [fy, fm] = fechaBase.split("-").map(Number);
      const ov = overridesMensuales[`${fm}-${fy}`];
      if (ov && typeof ov === "object" && ov.fecha) {
        fechaEfectiva = ov.fecha;
      }
    }

    // Aplicar abonos cuya fecha sea anterior o igual a la cuota que toca procesar,
    // respetando que las cuotas ya pagadas cronológicamente antes del abono se mantengan intactas.
    while (idxAbono < abonosCapital.length) {
      const ab = abonosCapital[idxAbono];
      const yaPasoCuotasPagadas = i - 1 >= pagosRegulares.length;
      const fechaAlcanzada = fechaEfectiva && ab.fecha ? ab.fecha <= fechaEfectiva : false;
      const sinFechaUsarFrontera = !fechaEfectiva && yaPasoCuotasPagadas;
      const ultimoPagoAntes =
        i - 1 > 0 &&
        pagosRegulares[i - 2]?.fecha &&
        ab.fecha &&
        ab.fecha >= pagosRegulares[i - 2].fecha &&
        (!pagosRegulares[i - 1]?.fecha || ab.fecha < pagosRegulares[i - 1].fecha);

      if (fechaAlcanzada || ultimoPagoAntes || sinFechaUsarFrontera) {
        aplicarAbono(ab);
        idxAbono += 1;
        if (saldo <= 0.01) break;
      } else {
        break;
      }
    }

    if (saldo <= 0.01) break;

    numeroCuota += 1;
    const interes = tasaMensual > 0 ? saldo * tasaMensual : 0;
    let cuotaFila = cuotaActiva;
    let capital = cuotaFila - interes;

    const esUltimaDelPlan = cuotasRestantesPlan <= 1 && !hayAbonos
      ? true
      : cuotasRestantesPlan === 1 && hayAbonos && abonosCapital.every((a) => a.abonoEstrategia === "reducir_cuota");

    if ((esUltimaDelPlan || i === nOriginal && !hayAbonos) && saldo > 0 && Math.abs(saldo - capital) <= Math.max(cuotaActiva * 0.5, 50)) {
      capital = saldo;
      cuotaFila = capital + interes;
    } else if (capital >= saldo - 0.01 && saldo > 0) {
      capital = saldo;
      cuotaFila = capital + interes;
    } else if (capital < 0) {
      // Protección contra bucle infinito si la cuota no cubre ni el interés
      capital = 0;
    }

    const nuevoSaldo = Math.max(saldo - capital, 0);
    saldo = nuevoSaldo;
    cuotasRestantesPlan = Math.max(cuotasRestantesPlan - 1, 0);

    items.push({
      tipo: "cuota",
      numero: numeroCuota,
      fecha: fechaEfectiva,
      cuota: round2(cuotaFila),
      capital: round2(capital),
      interes: round2(interes),
      saldoRestante: round2(nuevoSaldo),
    });

    if (capital <= 0 && nuevoSaldo > 0.01 && i >= nOriginal) {
      break;
    }
  }

  // Si algún abono quedó con fecha posterior a la última cuota, registrarlo al cierre.
  while (idxAbono < abonosCapital.length) {
    aplicarAbono(abonosCapital[idxAbono]);
    idxAbono += 1;
  }

  return items;
}

export function construirTablaAmortizacion(prestamo, movimientos = []) {
  if (!prestamo) {
    return {
      filas: [],
      pagosExtra: [],
      abonosCapital: [],
      resumen: {
        principal: 0,
        totalCuotas: 0,
        totalInteres: 0,
        totalCapital: 0,
        totalAPagar: 0,
        totalPagado: 0,
        totalPagadoRegular: 0,
        totalAbonosCapital: 0,
        cantidadAbonosCapital: 0,
        interesAhorrado: 0,
        cuotasAhorradas: 0,
        cuotaActual: 0,
        cuotasPagadas: 0,
        cuotasRestantes: 0,
        saldoProyectadoActual: 0,
        fechaFinEstimada: "",
        fechaFinSinAbonos: "",
        tasaAnual: 0,
        tasaMensual: 0,
        origenTasa: "sin_interes",
        metodo: "frances",
      },
    };
  }

  const { pagosRegulares, abonosCapital } = separarPagosPrestamo(prestamo, movimientos);
  const principal = Math.max(Number(prestamo.montoAprobado) || 0, 0);
  const totalPagadoRegular = pagosRegulares.reduce((s, p) => s + p.monto, 0);
  const totalAbonosCapital = abonosCapital.reduce((s, p) => s + p.monto, 0);
  const totalPagadoReal = totalPagadoRegular + totalAbonosCapital;

  let itemsBase = [];
  let baselineSinAbonos = null;
  let tasaMensual = 0;
  let tasaAnual = 0;
  let origenTasa = "sin_interes";
  let metodo = "frances";

  // Caso 1: Calendario personalizado
  if (prestamo.frecuenciaCuota === "Personalizado") {
    metodo = "personalizado";
    origenTasa = "personalizado";
    const overridesPers = prestamo.cuotasPersonalizadasOverrides || {};
    const rowsValidas = (prestamo.cuotasPersonalizadas || [])
      .filter((c) => c && c.fecha)
      .map((c) => ({
        fecha: typeof overridesPers[c.fecha] === "string" && overridesPers[c.fecha] ? overridesPers[c.fecha] : c.fecha,
        monto: Math.max(Number(c.monto) || 0, 0),
      }))
      .sort((a, b) => a.fecha.localeCompare(b.fecha));

    const totalPlan = rowsValidas.reduce((s, r) => s + r.monto, 0) || principal;
    let saldo = totalPlan;
    let idxAb = 0;

    rowsValidas.forEach((r, idx) => {
      while (idxAb < abonosCapital.length && abonosCapital[idxAb].fecha <= r.fecha) {
        const ab = abonosCapital[idxAb++];
        const aplicado = Math.min(ab.monto, saldo);
        const saldoAntes = saldo;
        saldo = Math.max(saldo - aplicado, 0);
        itemsBase.push({
          tipo: "abono_capital",
          id: ab.id,
          numero: null,
          fecha: ab.fecha,
          cuota: round2(ab.monto),
          capital: round2(aplicado),
          interes: 0,
          saldoAntes: round2(saldoAntes),
          saldoRestante: round2(saldo),
          estado: "abono",
          abonoEstrategia: ab.abonoEstrategia || "solo_saldo",
          comisionAbono: round2(ab.comisionAbono || 0),
          metodoPagoReal: ab.metodoPago || "",
          cuentaOrigenNombre: ab.cuentaOrigenNombre || "",
          descripcion: ab.descripcion || "",
          fechaPagoReal: ab.fecha,
          montoPagadoReal: round2(ab.monto),
        });
      }
      if (saldo <= 0.01) return;
      const cuota = Math.min(r.monto || (rowsValidas.length > 0 ? totalPlan / rowsValidas.length : 0), saldo);
      saldo = Math.max(saldo - cuota, 0);
      itemsBase.push({
        tipo: "cuota",
        numero: idx + 1,
        fecha: r.fecha,
        cuota: round2(cuota),
        capital: round2(cuota),
        interes: 0,
        saldoRestante: round2(saldo),
      });
    });

    while (idxAb < abonosCapital.length) {
      const ab = abonosCapital[idxAb++];
      const aplicado = Math.min(ab.monto, saldo);
      const saldoAntes = saldo;
      saldo = Math.max(saldo - aplicado, 0);
      itemsBase.push({
        tipo: "abono_capital",
        id: ab.id,
        numero: null,
        fecha: ab.fecha,
        cuota: round2(ab.monto),
        capital: round2(aplicado),
        interes: 0,
        saldoAntes: round2(saldoAntes),
        saldoRestante: round2(saldo),
        estado: "abono",
        abonoEstrategia: ab.abonoEstrategia || "solo_saldo",
        comisionAbono: round2(ab.comisionAbono || 0),
        metodoPagoReal: ab.metodoPago || "",
        cuentaOrigenNombre: ab.cuentaOrigenNombre || "",
        descripcion: ab.descripcion || "",
        fechaPagoReal: ab.fecha,
        montoPagadoReal: round2(ab.monto),
      });
    }
  }
  // Caso 2: Pago único / fecha límite
  else if (prestamo.frecuenciaCuota === "Fecha límite") {
    metodo = "unico";
    const montoTotal = Math.max(Number(prestamo.totalAPagar) || Number(prestamo.cuota) || principal, principal);
    const interes = Math.max(montoTotal - principal, 0);
    origenTasa = interes > 0 ? "estimada" : "sin_interes";
    let saldo = montoTotal;
    abonosCapital.forEach((ab) => {
      const aplicado = Math.min(ab.monto, saldo);
      const saldoAntes = saldo;
      saldo = Math.max(saldo - aplicado, 0);
      itemsBase.push({
        tipo: "abono_capital",
        id: ab.id,
        numero: null,
        fecha: ab.fecha,
        cuota: round2(ab.monto),
        capital: round2(aplicado),
        interes: 0,
        saldoAntes: round2(saldoAntes),
        saldoRestante: round2(saldo),
        estado: "abono",
        abonoEstrategia: ab.abonoEstrategia || "solo_saldo",
        comisionAbono: round2(ab.comisionAbono || 0),
        metodoPagoReal: ab.metodoPago || "",
        cuentaOrigenNombre: ab.cuentaOrigenNombre || "",
        descripcion: ab.descripcion || "",
        fechaPagoReal: ab.fecha,
        montoPagadoReal: round2(ab.monto),
      });
    });
    if (saldo > 0.01) {
      itemsBase.push({
        tipo: "cuota",
        numero: 1,
        fecha: prestamo.fechaLimite || prestamo.fechaInicio || "",
        cuota: round2(saldo),
        capital: round2(Math.max(saldo - interes, 0)),
        interes: round2(Math.min(interes, saldo)),
        saldoRestante: 0,
      });
    }
  }
  // Caso 3: Préstamo mensual estándar (sistema francés / cuota fija con soporte de abonos a capital)
  else {
    const params = obtenerParametrosOriginales(prestamo);
    tasaMensual = params.tasaMensual;
    tasaAnual = params.tasaAnual;
    origenTasa = params.origenTasa;

    if (params.nOriginal > 0 && (params.cuotaInicial > 0 || params.principal > 0)) {
      if (abonosCapital.length > 0) {
        baselineSinAbonos = construirCronogramaFrances(prestamo, params, pagosRegulares, []);
      }
      itemsBase = construirCronogramaFrances(prestamo, params, pagosRegulares, abonosCapital);
    }
  }

  // Cruzar cada cuota regular con los pagos reales regulares (ordenados cronológicamente)
  let proximaMarcada = false;
  let cuotasPagadas = 0;
  let cuotasTotal = 0;
  let totalCuotasMonto = 0;
  let totalInteres = 0;
  let totalCapital = 0;
  let pagoIdx = 0;
  let ultimaFechaCuota = "";
  let cuotaActual = 0;
  let saldoProyectadoActual = principal;
  let saldoDespuesUltimoPago = principal;

  const filas = itemsBase.map((item) => {
    if (item.tipo === "abono_capital") {
      totalCapital += item.capital;
      if (pagoIdx >= pagosRegulares.length || item.fecha) {
        saldoDespuesUltimoPago = item.saldoRestante;
      }
      return item;
    }

    cuotasTotal += 1;
    totalCuotasMonto += item.cuota;
    totalInteres += item.interes;
    totalCapital += item.capital;
    if (item.fecha) ultimaFechaCuota = item.fecha;

    const pagoMatch = pagosRegulares[pagoIdx] || null;
    pagoIdx += 1;

    let estado = "pendiente";
    if (prestamo.estado === "Pagado") {
      estado = "pagada";
      cuotasPagadas += 1;
      saldoDespuesUltimoPago = item.saldoRestante;
    } else if (pagoMatch) {
      if (pagoMatch.monto >= item.cuota - 1) {
        estado = "pagada";
        cuotasPagadas += 1;
      } else {
        estado = "parcial";
        cuotasPagadas += 1;
      }
      saldoDespuesUltimoPago = item.saldoRestante;
    } else if (!proximaMarcada) {
      estado = "proxima";
      proximaMarcada = true;
      cuotaActual = item.cuota;
    }

    return {
      ...item,
      estado,
      fechaPagoReal: pagoMatch?.fecha || null,
      montoPagadoReal: pagoMatch?.monto || 0,
      metodoPagoReal: pagoMatch?.metodoPago || "",
    };
  });

  saldoProyectadoActual = prestamo.estado === "Pagado" ? 0 : saldoDespuesUltimoPago;
  if (!(cuotaActual > 0)) {
    const ultimaCuota = [...filas].reverse().find((f) => f.tipo === "cuota");
    cuotaActual = ultimaCuota ? ultimaCuota.cuota : 0;
  }

  let interesAhorrado = 0;
  let cuotasAhorradas = 0;
  let fechaFinSinAbonos = "";
  if (baselineSinAbonos && baselineSinAbonos.length > 0) {
    const cuotasBase = baselineSinAbonos.filter((x) => x.tipo === "cuota");
    const interesBase = cuotasBase.reduce((s, x) => s + x.interes, 0);
    interesAhorrado = Math.max(interesBase - totalInteres, 0);
    cuotasAhorradas = Math.max(cuotasBase.length - cuotasTotal, 0);
    const ultBase = cuotasBase[cuotasBase.length - 1];
    fechaFinSinAbonos = ultBase?.fecha || "";
  }

  const pagosExtra = pagosRegulares.length > cuotasTotal ? pagosRegulares.slice(cuotasTotal) : [];

  return {
    filas,
    pagosExtra,
    abonosCapital,
    resumen: {
      principal: round2(principal),
      totalCuotas: cuotasTotal,
      totalInteres: round2(totalInteres),
      totalCapital: round2(totalCapital),
      totalAPagar: round2(totalCuotasMonto + totalAbonosCapital),
      totalPagado: round2(totalPagadoReal),
      totalPagadoRegular: round2(totalPagadoRegular),
      totalAbonosCapital: round2(totalAbonosCapital),
      cantidadAbonosCapital: abonosCapital.length,
      interesAhorrado: round2(interesAhorrado),
      cuotasAhorradas,
      cuotaActual: round2(cuotaActual),
      cuotasPagadas,
      cuotasRestantes: Math.max(cuotasTotal - cuotasPagadas, 0),
      saldoProyectadoActual: round2(saldoProyectadoActual),
      fechaFinEstimada: ultimaFechaCuota,
      fechaFinSinAbonos,
      tasaAnual: round2(tasaAnual),
      tasaMensual: Math.round(tasaMensual * 10000) / 100,
      origenTasa,
      metodo,
    },
  };
}

export function simularAbonoCapital(prestamo, movimientos = [], { monto = 0, fecha = "", estrategia = "reducir_plazo", comision = 0 } = {}) {
  const montoNum = Math.max(Number(monto) || 0, 0);
  const comisionNum = Math.max(Number(comision) || 0, 0);
  const fechaEfectiva = fecha || new Date().toISOString().slice(0, 10);

  const antes = construirTablaAmortizacion(prestamo, movimientos);
  const esRecalculable = antes.resumen.metodo === "frances" && antes.resumen.totalCuotas > 0;

  if (montoNum <= 0) {
    return {
      esRecalculable,
      antes: antes.resumen,
      despues: antes.resumen,
      saldoAntes: antes.resumen.saldoProyectadoActual,
      saldoDespues: antes.resumen.saldoProyectadoActual,
      cuotaAntes: antes.resumen.cuotaActual,
      cuotaDespues: antes.resumen.cuotaActual,
      cuotasRestantesAntes: antes.resumen.cuotasRestantes,
      cuotasRestantesDespues: antes.resumen.cuotasRestantes,
      cuotasAhorradas: 0,
      interesAhorrado: 0,
      fechaFinAntes: antes.resumen.fechaFinEstimada,
      fechaFinDespues: antes.resumen.fechaFinEstimada,
      saldariaPrestamo: false,
      totalDesembolso: round2(montoNum + comisionNum),
      nuevoPlazoTotal: antes.resumen.totalCuotas,
      nuevaCuotaSugerida: antes.resumen.cuotaActual,
    };
  }

  const movVirtual = {
    id: "__simulacion_abono__",
    category: "Pago de préstamo",
    type: "Gasto",
    prestamoId: prestamo.id,
    prestamoNumero: prestamo.numero || "",
    amount: montoNum,
    date: fechaEfectiva,
    esAbonoCapital: true,
    abonoEstrategia: estrategia,
    comisionAbono: comisionNum,
    createdAt: "9999-12-31T23:59:59.999Z",
  };

  const despues = construirTablaAmortizacion(prestamo, [...(movimientos || []), movVirtual]);

  const saldoAntes = antes.resumen.saldoProyectadoActual;
  const saldoDespues = Math.max(saldoAntes - montoNum, 0);
  const interesAhorrado = Math.max(round2(antes.resumen.totalInteres - despues.resumen.totalInteres), 0);
  const cuotasAhorradas = Math.max(antes.resumen.totalCuotas - despues.resumen.totalCuotas, 0);

  return {
    esRecalculable,
    antes: antes.resumen,
    despues: despues.resumen,
    saldoAntes: round2(saldoAntes),
    saldoDespues: round2(saldoDespues),
    cuotaAntes: antes.resumen.cuotaActual,
    cuotaDespues: despues.resumen.cuotaActual,
    cuotasRestantesAntes: antes.resumen.cuotasRestantes,
    cuotasRestantesDespues: despues.resumen.cuotasRestantes,
    cuotasAhorradas,
    interesAhorrado,
    fechaFinAntes: antes.resumen.fechaFinEstimada,
    fechaFinDespues: despues.resumen.fechaFinEstimada,
    saldariaPrestamo: saldoDespues <= 0.01 || despues.resumen.cuotasRestantes === 0,
    totalDesembolso: round2(montoNum + comisionNum),
    nuevoPlazoTotal: despues.resumen.totalCuotas,
    nuevaCuotaSugerida: despues.resumen.cuotaActual,
  };
}
