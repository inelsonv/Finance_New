import { clasificarFecha, rangoFechasQuincenaConfigurado } from "./quincenaConfig";

// Detecta si el ciclo de facturación más reciente de una tarjeta (según su
// día de corte) ya superó el plazo de gracia sin haberse pagado, y en ese
// caso devuelve la clave de ese ciclo para poder aplicar interés/mora.

export function cicloVencidoParaTarjeta(tarjeta, hoy = new Date()) {
  if (!tarjeta.fechaCorte || !tarjeta.tasaTAE) return null;
  const diasGracia = tarjeta.diasGracia || 22;

  let year = hoy.getFullYear();
  let month = hoy.getMonth() + 1;

  // Revisa el corte de este mes y el del mes anterior — el primero cuyo
  // plazo de gracia ya venció es el ciclo a evaluar.
  for (let i = 0; i < 2; i++) {
    const diasEnMes = new Date(year, month, 0).getDate();
    const diaCorte = Math.min(tarjeta.fechaCorte, diasEnMes);
    const fechaCorte = new Date(year, month - 1, diaCorte);
    const fechaLimite = new Date(fechaCorte);
    fechaLimite.setDate(fechaLimite.getDate() + diasGracia);

    if (fechaLimite < hoy) {
      return { cicloKey: `${year}-${month}`, fechaCorte, fechaLimite };
    }

    month -= 1;
    if (month < 1) {
      month = 12;
      year -= 1;
    }
  }
  return null;
}

function pad2(n) {
  return String(n).padStart(2, "0");
}

function toDateStr(d) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

// Calcula cuándo toca pagar un consumo hecho en una fecha específica, según
// el día de corte (fechaCorte) y la fecha límite de pago (fechaPago) de la
// tarjeta (o días de gracia si fechaPago no está configurada).
//
// Ejemplo: tarjeta con corte día 25 y pago día 20:
//   - Consumo el 20 de enero (<= 25) -> corta el 25 de enero -> paga el 20 de febrero (Q2 feb).
//   - Consumo el 30 de enero (> 25)  -> corta el 25 de febrero -> paga el 20 de marzo (Q2 mar, quincena del 15/03).
//
// fechaConsumo puede ser un string "YYYY-MM-DD" o un objeto Date.
export function calcularFechaPagoTarjeta(tarjeta, fechaConsumo) {
  const diaCorteConfig = Number(tarjeta?.fechaCorte);
  if (!Number.isFinite(diaCorteConfig) || diaCorteConfig < 1 || diaCorteConfig > 31) return null;

  const consumo =
    typeof fechaConsumo === "string"
      ? new Date(fechaConsumo.slice(0, 10) + "T00:00:00")
      : fechaConsumo instanceof Date
        ? fechaConsumo
        : new Date();
  if (Number.isNaN(consumo.getTime())) return null;

  const year = consumo.getFullYear();
  const month = consumo.getMonth() + 1;

  const diasEnMesConsumo = new Date(year, month, 0).getDate();
  const diaCorteEsteMes = Math.min(diaCorteConfig, diasEnMesConsumo);
  const corteEsteMes = new Date(year, month - 1, diaCorteEsteMes);

  let cierreYear = year;
  let cierreMonth = month;
  let cicloCierre;
  if (consumo <= corteEsteMes) {
    cicloCierre = corteEsteMes;
  } else {
    cierreMonth = month + 1;
    if (cierreMonth > 12) {
      cierreMonth = 1;
      cierreYear += 1;
    }
    const diasEnMesSiguiente = new Date(cierreYear, cierreMonth, 0).getDate();
    const diaCorteSiguiente = Math.min(diaCorteConfig, diasEnMesSiguiente);
    cicloCierre = new Date(cierreYear, cierreMonth - 1, diaCorteSiguiente);
  }

  let fechaPago;
  const diaPagoConfig = Number(tarjeta?.fechaPago);
  if (Number.isFinite(diaPagoConfig) && diaPagoConfig >= 1 && diaPagoConfig <= 31) {
    // Si el día de pago es mayor que el día de corte (ej. corte 5, pago 25),
    // cae en el mismo mes del corte; si es menor o igual (ej. corte 25, pago 20),
    // cae en el mes siguiente al corte.
    let pagoYear = cierreYear;
    let pagoMonth = cierreMonth;
    if (diaPagoConfig <= diaCorteConfig) {
      pagoMonth += 1;
      if (pagoMonth > 12) {
        pagoMonth = 1;
        pagoYear += 1;
      }
    }
    const diasEnMesPago = new Date(pagoYear, pagoMonth, 0).getDate();
    const diaPagoReal = Math.min(diaPagoConfig, diasEnMesPago);
    fechaPago = new Date(pagoYear, pagoMonth - 1, diaPagoReal);
  } else {
    const diasGracia = Number(tarjeta?.diasGracia) || 22;
    fechaPago = new Date(cicloCierre);
    fechaPago.setDate(fechaPago.getDate() + diasGracia);
  }

  return {
    fechaCierreStr: toDateStr(cicloCierre),
    fechaPagoStr: toDateStr(fechaPago),
    diaCorte: diaCorteConfig,
    diaPago: Number.isFinite(diaPagoConfig) && diaPagoConfig >= 1 ? diaPagoConfig : fechaPago.getDate(),
  };
}

// Devuelve la información completa del ciclo de facturación y la quincena de
// presupuesto/checklist a la que corresponde pagar un consumo con tarjeta.
export function calcularPeriodoPagoTarjeta(tarjeta, fechaConsumo, diasCobro) {
  const ciclo = calcularFechaPagoTarjeta(tarjeta, fechaConsumo);
  if (!ciclo) return null;
  const periodoPago = clasificarFecha(ciclo.fechaPagoStr, diasCobro);
  if (!periodoPago) return { ...ciclo, periodoPago: null, rangoQuincena: null };
  const rangoQuincena = rangoFechasQuincenaConfigurado(
    periodoPago.year,
    periodoPago.month,
    periodoPago.quincena,
    diasCobro
  );
  return {
    ...ciclo,
    periodoPago,
    rangoQuincena,
  };
}

export function esMovimientoConsumoTarjeta(m) {
  if (!m) return false;
  const esTipoConsumo =
    m.type === "Gasto" ||
    m.type === "Pago de servicio" ||
    m.type === "Pago de membresía";
  return esTipoConsumo && m.metodoPago === "Tarjeta de crédito";
}

// Obtiene la fecha de pago efectiva ("YYYY-MM-DD") de un consumo hecho con
// tarjeta de crédito. Si el movimiento ya trae fechaPagoTarjeta la usa; de lo
// contrario intenta calcularla con los datos de la tarjeta y la fecha del consumo.
export function fechaPagoEfectivaMovimientoTarjeta(m, tarjetas = []) {
  if (!esMovimientoConsumoTarjeta(m)) return null;
  if (typeof m.fechaPagoTarjeta === "string" && /^\d{4}-\d{2}-\d{2}$/.test(m.fechaPagoTarjeta)) {
    return m.fechaPagoTarjeta;
  }
  if (!m.date || !Array.isArray(tarjetas) || tarjetas.length === 0) return null;
  const tRef =
    (m.tarjetaId && tarjetas.find((t) => t.id === m.tarjetaId)) ||
    (m.tarjetaNombre &&
      tarjetas.find(
        (t) =>
          String(t.nombre || "").trim().toLowerCase() === String(m.tarjetaNombre).trim().toLowerCase() ||
          String(t.alias || "").trim().toLowerCase() === String(m.tarjetaNombre).trim().toLowerCase()
      )) ||
    null;
  if (!tRef) return null;
  return calcularFechaPagoTarjeta(tRef, m.date)?.fechaPagoStr || null;
}

// Si la tarjeta tiene una lista de categorías habilitadas configurada
// (categoriasHabilitadas es un array), solo esas categorías pueden usarse
// para pagar con ella. Si el campo es null/no está configurado, no hay
// restricción — cualquier categoría es válida (comportamiento por defecto,
// para no afectar tarjetas creadas antes de esta función).
export function categoriaPermitidaEnTarjeta(tarjeta, categoria) {
  if (!Array.isArray(tarjeta?.categoriasHabilitadas)) return true;
  return tarjeta.categoriasHabilitadas.includes(categoria);
}
