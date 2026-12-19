// Genera la tabla de amortización completa de un préstamo a partir de sus datos
// configurados y la cruza con los pagos reales registrados en Movimientos.

function pad2(n) {
  return String(n).padStart(2, "0");
}

function sumarMesesAFechaStr(fechaStr, meses) {
  if (!fechaStr || typeof fechaStr !== "string") return "";
  const parts = fechaStr.split("-").map(Number);
  if (parts.length < 3 || parts.some(isNaN)) return fechaStr;
  const [y, m, d] = parts;
  const totalMeses = (y * 12) + (m - 1) + meses;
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
  let hi = 0.5; // hasta 50% mensual como cota superior de seguridad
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

export function construirTablaAmortizacion(prestamo, movimientos = []) {
  if (!prestamo) {
    return {
      filas: [],
      resumen: {
        principal: 0,
        totalCuotas: 0,
        totalInteres: 0,
        totalCapital: 0,
        totalAPagar: 0,
        totalPagado: 0,
        cuotasPagadas: 0,
        tasaAnual: 0,
        tasaMensual: 0,
        origenTasa: "sin_interes", // "configurada" | "estimada" | "sin_interes" | "personalizado"
        metodo: "frances",
      },
    };
  }

  const pagosReales = (movimientos || [])
    .filter(
      (m) =>
        m &&
        (m.category === "Pago de préstamo" || m.type === "Pago de préstamo") &&
        (m.prestamoId === prestamo.id ||
          (m.prestamoNumero && prestamo.numero && m.prestamoNumero === prestamo.numero))
    )
    .map((m) => ({
      id: m.id,
      fecha: String(m.date || "").slice(0, 10),
      monto: Number(m.amount) || 0,
      metodoPago: m.metodoPago || "",
      descripcion: m.description || "",
    }))
    .filter((p) => p.monto > 0)
    .sort((a, b) => a.fecha.localeCompare(b.fecha));

  const principal = Math.max(Number(prestamo.montoAprobado) || 0, 0);
  const totalPagadoReal = pagosReales.reduce((s, p) => s + p.monto, 0);
  const filasBase = [];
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
    rowsValidas.forEach((r, idx) => {
      const cuota = r.monto || (rowsValidas.length > 0 ? totalPlan / rowsValidas.length : 0);
      saldo = Math.max(saldo - cuota, 0);
      filasBase.push({
        numero: idx + 1,
        fecha: r.fecha,
        cuota: Math.round(cuota * 100) / 100,
        capital: Math.round(cuota * 100) / 100,
        interes: 0,
        saldoRestante: Math.round(saldo * 100) / 100,
      });
    });
  }
  // Caso 2: Pago único / fecha límite
  else if (prestamo.frecuenciaCuota === "Fecha límite") {
    metodo = "unico";
    const montoTotal = Math.max(Number(prestamo.totalAPagar) || Number(prestamo.cuota) || principal, principal);
    const interes = Math.max(montoTotal - principal, 0);
    origenTasa = interes > 0 ? "estimada" : "sin_interes";
    filasBase.push({
      numero: 1,
      fecha: prestamo.fechaLimite || prestamo.fechaInicio || "",
      cuota: Math.round(montoTotal * 100) / 100,
      capital: Math.round(principal * 100) / 100,
      interes: Math.round(interes * 100) / 100,
      saldoRestante: 0,
    });
  }
  // Caso 3: Préstamo mensual estándar (sistema francés / cuota fija)
  else {
    const n =
      prestamo.plazoUnidad === "años"
        ? (Number(prestamo.plazo) || 0) * 12
        : Number(prestamo.plazo) || 0;
    const cuotaConfig = Math.max(Number(prestamo.cuota) || 0, 0);
    const tasaConfig = Number(prestamo.tasaInteres);

    if (n > 0 && (cuotaConfig > 0 || principal > 0)) {
      if (Number.isFinite(tasaConfig) && tasaConfig > 0) {
        tasaAnual = tasaConfig;
        tasaMensual = tasaConfig / 100 / 12;
        origenTasa = "configurada";
      } else if (principal > 0 && cuotaConfig > 0 && cuotaConfig * n > principal + 0.01) {
        tasaMensual = estimarTasaMensual(principal, cuotaConfig, n);
        tasaAnual = tasaMensual * 12 * 100;
        origenTasa = "estimada";
      } else {
        tasaMensual = 0;
        tasaAnual = 0;
        origenTasa = "sin_interes";
      }

      let cuotaMensual = cuotaConfig;
      if (!(cuotaMensual > 0) && principal > 0) {
        if (tasaMensual > 0) {
          const f = Math.pow(1 + tasaMensual, n);
          cuotaMensual = (principal * tasaMensual * f) / (f - 1);
        } else {
          cuotaMensual = principal / n;
        }
      }

      const saldoInicial = principal > 0 ? principal : cuotaMensual * n;
      let saldo = saldoInicial;
      const overridesMensuales = prestamo.quincenaOverrides || {};

      for (let i = 1; i <= n; i++) {
        const fechaBase = prestamo.fechaInicio ? sumarMesesAFechaStr(prestamo.fechaInicio, i - 1) : "";
        let fechaEfectiva = fechaBase;
        if (fechaBase) {
          const [fy, fm] = fechaBase.split("-").map(Number);
          const ov = overridesMensuales[`${fm}-${fy}`];
          if (ov && typeof ov === "object" && ov.fecha) {
            fechaEfectiva = ov.fecha;
          }
        }

        const interes = tasaMensual > 0 ? saldo * tasaMensual : 0;
        let cuotaFila = cuotaMensual;
        let capital = cuotaFila - interes;

        // En la última cuota ajustamos el residuo para que el saldo cierre exactamente en 0
        // (cuando el préstamo usa tasa configurada o sin interés y coincide con el capital).
        if (i === n && saldo > 0 && Math.abs(saldo - capital) <= Math.max(cuotaMensual * 0.5, 50)) {
          capital = saldo;
          cuotaFila = capital + interes;
        } else if (capital > saldo && saldo > 0) {
          capital = saldo;
          cuotaFila = capital + interes;
        } else if (capital < 0) {
          capital = 0;
        }

        const nuevoSaldo = Math.max(saldo - capital, 0);
        saldo = nuevoSaldo;

        filasBase.push({
          numero: i,
          fecha: fechaEfectiva,
          cuota: Math.round(cuotaFila * 100) / 100,
          capital: Math.round(capital * 100) / 100,
          interes: Math.round(interes * 100) / 100,
          saldoRestante: Math.round(nuevoSaldo * 100) / 100,
        });
      }
    }
  }

  // Cruzar cada cuota con los pagos reales registrados (ordenados cronológicamente)
  let proximaMarcada = false;
  let cuotasPagadas = 0;
  let totalCuotasMonto = 0;
  let totalInteres = 0;
  let totalCapital = 0;

  const filas = filasBase.map((fila, idx) => {
    totalCuotasMonto += fila.cuota;
    totalInteres += fila.interes;
    totalCapital += fila.capital;

    const pagoMatch = pagosReales[idx] || null;
    let estado = "pendiente";
    if (prestamo.estado === "Pagado") {
      estado = "pagada";
      cuotasPagadas += 1;
    } else if (pagoMatch) {
      if (pagoMatch.monto >= fila.cuota - 1) {
        estado = "pagada";
        cuotasPagadas += 1;
      } else {
        estado = "parcial";
        cuotasPagadas += 1;
      }
    } else if (!proximaMarcada) {
      estado = "proxima";
      proximaMarcada = true;
    }

    return {
      ...fila,
      estado,
      fechaPagoReal: pagoMatch?.fecha || null,
      montoPagadoReal: pagoMatch?.monto || 0,
      metodoPagoReal: pagoMatch?.metodoPago || "",
    };
  });

  // Si hubo pagos registrados extra más allá de la cantidad de cuotas del plan
  const pagosExtra = pagosReales.length > filasBase.length ? pagosReales.slice(filasBase.length) : [];

  return {
    filas,
    pagosExtra,
    resumen: {
      principal: Math.round(principal * 100) / 100,
      totalCuotas: filas.length,
      totalInteres: Math.round(totalInteres * 100) / 100,
      totalCapital: Math.round(totalCapital * 100) / 100,
      totalAPagar: Math.round(totalCuotasMonto * 100) / 100,
      totalPagado: Math.round(totalPagadoReal * 100) / 100,
      cuotasPagadas,
      tasaAnual: Math.round(tasaAnual * 100) / 100,
      tasaMensual: Math.round(tasaMensual * 10000) / 100, // en %
      origenTasa,
      metodo,
    },
  };
}
