// Balance, corte y pago de tarjetas de crédito, en pesos (RD) y dólares (USD)
// por separado: nunca se suman ni se convierten entre sí.
//
// functions/tarjetaBalance.js es la copia exacta de este archivo para el
// conector (solo cambia la forma de exportar). Si cambias uno, cambia el otro.
//
// Regla central: el balance a la fecha NO se va sumando y restando en la base
// de datos. Se parte del balance registrado (monto + fecha) y se le aplican los
// consumos y pagos posteriores cada vez que se lee, así que ninguno cuenta dos
// veces y editar o borrar un movimiento se refleja solo.

const CAMPOS_TARJETA_MONEDA = {
  RD: {
    saldo: "saldoActual",
    limite: "limiteCredito",
    pagoMinimo: "pagoMinimo",
    registrado: "balanceRegistrado",
    corte: "balanceAlCorte",
    fechaCorte: "fechaBalanceCorte",
    vencimiento: "vencimientoBalanceCorte",
  },
  USD: {
    saldo: "saldoActualUSD",
    limite: "limiteCreditoUSD",
    pagoMinimo: "pagoMinimoUSD",
    registrado: "balanceRegistradoUSD",
    corte: "balanceAlCorteUSD",
    fechaCorte: "fechaBalanceCorteUSD",
    vencimiento: "vencimientoBalanceCorteUSD",
  },
};
const MONEDAS_TARJETA = ["RD", "USD"];

function redondearTarjeta(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

// Número registrado (0 es válido) o null si no se ha registrado.
function numeroTarjeta(v) {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function esFechaReal(f) {
  if (typeof f !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(f)) return false;
  const [y, m, d] = f.split("-").map(Number);
  return m >= 1 && m <= 12 && d >= 1 && d <= new Date(y, m, 0).getDate();
}

function diaDelMes(v) {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= 31 ? n : null;
}

function fechaConDia(year, month, dia) {
  const base = new Date(year, month - 1, 1);
  const y = base.getFullYear();
  const m = base.getMonth() + 1;
  const d = Math.min(dia, new Date(y, m, 0).getDate());
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function diasEntre(desde, hasta) {
  return Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86400000);
}

function esPagoDeTarjeta(m) {
  return Boolean(m && (m.category === "Pago de tarjeta" || m.type === "Pago de tarjeta"));
}

function esConsumoDeTarjeta(m) {
  if (!m || !m.tarjetaId || esPagoDeTarjeta(m)) return false;
  return m.type === "Gasto" || m.type === "Pago de servicio" || m.type === "Pago de membresía" || m.type === "Pago de préstamo";
}

// Total de pagos de tarjeta por moneda, para mostrarlos aparte de los gastos.
function sumarPagosTarjeta(movimientos) {
  const total = { RD: 0, USD: 0 };
  for (const m of movimientos || []) {
    if (esPagoDeTarjeta(m)) total[m.monedaTarjeta === "USD" ? "USD" : "RD"] += Number(m.amount) || 0;
  }
  return { RD: redondearTarjeta(total.RD), USD: redondearTarjeta(total.USD) };
}

// Un movimiento en USD solo cuenta como tal si la tarjeta maneja dólares.
function monedaDeMovimiento(m, tarjeta) {
  return m?.monedaTarjeta === "USD" && tarjeta?.tieneMonedaSecundaria ? "USD" : "RD";
}

function milisegundosDe(v) {
  if (v === null) return Infinity; // recién guardado: el servidor aún no pone la hora
  if (v === undefined) return 0;
  if (typeof v.toMillis === "function") return v.toMillis();
  if (v instanceof Date) return v.getTime();
  if (typeof v.seconds === "number") return v.seconds * 1000;
  if (typeof v._seconds === "number") return v._seconds * 1000;
  const n = typeof v === "number" ? v : Date.parse(v);
  return Number.isFinite(n) ? n : 0;
}

function balanceRegistradoValido(tarjeta, moneda) {
  const reg = tarjeta?.[CAMPOS_TARJETA_MONEDA[moneda].registrado];
  if (!reg || numeroTarjeta(reg.monto) === null || !esFechaReal(reg.fecha)) return null;
  return reg;
}

function movimientosDeTarjeta(tarjeta, moneda, movimientos) {
  return (movimientos || []).filter(
    (m) => m && m.tarjetaId === tarjeta.id && typeof m.date === "string" && monedaDeMovimiento(m, tarjeta) === moneda
  );
}

// ¿El movimiento es posterior al balance registrado? Si es del mismo día, solo
// cuenta cuando se guardó después de registrar el balance.
function esPosteriorAlBalance(m, reg) {
  const fecha = m.date.slice(0, 10);
  if (fecha !== reg.fecha) return fecha > reg.fecha;
  return milisegundosDe(m.createdAt) > (Date.parse(reg.registradoEn) || 0);
}

// Balance a la fecha de una moneda.
//   origen: "registrado" | "sincronizado" | "calculado" | "sin registrar"
function calcularBalanceTarjeta(tarjeta, moneda, movimientos) {
  const reg = balanceRegistradoValido(tarjeta, moneda);
  if (!reg) {
    const monto = numeroTarjeta(tarjeta?.[CAMPOS_TARJETA_MONEDA[moneda].saldo]);
    return {
      monto,
      fecha: null,
      origen: monto === null ? "sin registrar" : "calculado",
      registradoPor: null,
      base: null,
      consumosPosteriores: 0,
      pagosPosteriores: 0,
    };
  }
  let consumos = 0;
  let pagos = 0;
  for (const m of movimientosDeTarjeta(tarjeta, moneda, movimientos)) {
    if (!esPosteriorAlBalance(m, reg)) continue;
    const monto = Number(m.amount) || 0;
    if (esPagoDeTarjeta(m)) pagos += monto;
    else if (esConsumoDeTarjeta(m)) consumos += monto;
  }
  const origenBase = reg.origen === "sincronizado" ? "sincronizado" : "registrado";
  return {
    monto: redondearTarjeta(Math.max(Number(reg.monto) + consumos - pagos, 0)),
    fecha: reg.fecha,
    origen: consumos || pagos ? "calculado" : origenBase,
    origenBase,
    registradoPor: reg.registradoPor || null,
    base: redondearTarjeta(reg.monto),
    consumosPosteriores: redondearTarjeta(consumos),
    pagosPosteriores: redondearTarjeta(pagos),
  };
}

// Devuelve las tarjetas con saldoActual / saldoActualUSD ya ajustados, para que
// toda la app use el mismo balance. Las que no tienen balance registrado quedan
// exactamente igual.
function aplicarBalancesTarjetas(tarjetas, movimientos) {
  return (tarjetas || []).map((t) => {
    let nueva = t;
    for (const moneda of MONEDAS_TARJETA) {
      if (!balanceRegistradoValido(t, moneda)) continue;
      const campo = CAMPOS_TARJETA_MONEDA[moneda].saldo;
      nueva = { ...nueva, [campo]: calcularBalanceTarjeta(t, moneda, movimientos).monto };
    }
    return nueva;
  });
}

// Fecha del último corte que ya pasó (o es hoy), según el día de corte.
function ultimaFechaCorte(tarjeta, hoyStr) {
  const dia = diaDelMes(tarjeta?.fechaCorte);
  if (!dia || !esFechaReal(hoyStr)) return null;
  const [y, m] = hoyStr.split("-").map(Number);
  const esteMes = fechaConDia(y, m, dia);
  const porDia = esteMes <= hoyStr ? esteMes : fechaConDia(y, m - 1, dia);
  // Si el banco movió ese corte y quedó registrada su fecha, manda la registrada.
  const registrada = tarjeta.proximaFechaCorte;
  const aplica = esFechaReal(registrada) && registrada <= hoyStr && Math.abs(diasEntre(porDia, registrada)) <= 15;
  return aplica ? registrada : porDia;
}

// Fecha que le toca a un balance al corte registrado hoy: la que ya tenía si es
// del ciclo vigente, o la del último corte.
function fechaCorteParaRegistrar(tarjeta, moneda, hoyStr) {
  const actual = tarjeta?.[CAMPOS_TARJETA_MONEDA[moneda].fechaCorte];
  const ultima = ultimaFechaCorte(tarjeta, hoyStr);
  if (esFechaReal(actual) && (!ultima || actual >= ultima)) return actual;
  return ultima;
}

// Vencimiento del pago de un corte: el día de pago que sigue al corte o, si no
// hay día de pago, los días de gracia de la tarjeta.
function vencimientoDeCorte(tarjeta, fechaCorteStr) {
  if (!esFechaReal(fechaCorteStr)) return null;
  const [y, m, d] = fechaCorteStr.split("-").map(Number);
  const diaPago = diaDelMes(tarjeta?.fechaPago);
  if (diaPago) {
    const esteMes = fechaConDia(y, m, diaPago);
    const diaCorte = diaDelMes(tarjeta?.fechaCorte) || d;
    return diaPago > diaCorte && esteMes > fechaCorteStr ? esteMes : fechaConDia(y, m + 1, diaPago);
  }
  const f = new Date(y, m - 1, d + (Number(tarjeta?.diasGracia) || 22));
  return `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, "0")}-${String(f.getDate()).padStart(2, "0")}`;
}

function proximaFechaDia(dia, hoyStr) {
  const [y, m] = hoyStr.split("-").map(Number);
  const esteMes = fechaConDia(y, m, dia);
  return esteMes >= hoyStr ? esteMes : fechaConDia(y, m + 1, dia);
}

// Próximo corte y próximo vencimiento. Una fecha registrada manda mientras no
// haya pasado; después se calcula con el día de corte / día de pago.
function proximasFechasTarjeta(tarjeta, hoyStr) {
  const diaCorte = diaDelMes(tarjeta?.fechaCorte);
  const diaPago = diaDelMes(tarjeta?.fechaPago);
  const elegir = (registrada, dia) => {
    if (esFechaReal(registrada) && registrada >= hoyStr) return { fecha: registrada, origen: "registrada" };
    if (dia) return { fecha: proximaFechaDia(dia, hoyStr), origen: "calculada" };
    return { fecha: null, origen: "sin registrar" };
  };
  return {
    corte: elegir(tarjeta?.proximaFechaCorte, diaCorte),
    pago: elegir(tarjeta?.proximoVencimientoPago, diaPago),
  };
}

// Vencimiento que el usuario registró para un corte: el propio del corte o el
// próximo vencimiento de la tarjeta, si corresponde a ese ciclo.
function vencimientoRegistrado(tarjeta, moneda, fechaCorte) {
  const propio = tarjeta[CAMPOS_TARJETA_MONEDA[moneda].vencimiento];
  if (esFechaReal(propio)) return propio;
  const proximo = tarjeta.proximoVencimientoPago;
  if (!fechaCorte || !esFechaReal(proximo)) return null;
  const dias = diasEntre(fechaCorte, proximo);
  return dias > 0 && dias <= 45 ? proximo : null;
}

// Estado del último corte registrado en una moneda: cuánto se pagó, cuánto
// falta y qué consumos ya son del ciclo siguiente. null = corte sin registrar.
function calcularCorteTarjeta(tarjeta, moneda, movimientos) {
  const c = CAMPOS_TARJETA_MONEDA[moneda];
  const monto = numeroTarjeta(tarjeta?.[c.corte]);
  if (monto === null) return null;
  const fechaCorte = esFechaReal(tarjeta[c.fechaCorte]) ? tarjeta[c.fechaCorte] : null;
  const base = {
    monto: redondearTarjeta(monto),
    fechaCorte,
    vencimiento: vencimientoRegistrado(tarjeta, moneda, fechaCorte) || vencimientoDeCorte(tarjeta, fechaCorte),
    pagoMinimo: numeroTarjeta(tarjeta[c.pagoMinimo]),
  };
  // Sin la fecha del corte no se sabe qué pagos ni qué consumos le tocan.
  if (!fechaCorte) return { ...base, pagado: null, faltante: null, consumosPosteriores: null, estado: "sin fecha de corte", movimientoIds: [] };

  let pagado = 0;
  let consumos = 0;
  const movimientoIds = [];
  for (const m of movimientosDeTarjeta(tarjeta, moneda, movimientos)) {
    if (m.date.slice(0, 10) <= fechaCorte) continue;
    const v = Number(m.amount) || 0;
    if (esPagoDeTarjeta(m)) {
      pagado += v;
      if (m.id) movimientoIds.push(m.id);
    } else if (esConsumoDeTarjeta(m)) consumos += v;
  }
  const faltante = redondearTarjeta(Math.max(monto - pagado, 0));
  return {
    ...base,
    pagado: redondearTarjeta(pagado),
    faltante,
    consumosPosteriores: redondearTarjeta(consumos),
    estado: faltante < 0.01 ? "pagado" : pagado > 0 ? "parcial" : "pendiente",
    movimientoIds,
  };
}

function claveCorteTarjeta(tarjetaId, moneda, fechaCorte) {
  return `tarjeta-corte-${tarjetaId}-${moneda.toLowerCase()}-${fechaCorte}`;
}

function tarjetaActiva(t) {
  return !t.estado || t.estado === "Activa";
}

function mismaQuincena(a, b) {
  return Boolean(a && b && a.year === b.year && a.month === b.month && a.quincena === b.quincena);
}

function fechaPagoDeConsumo(m, tarjeta) {
  if (esFechaReal(m.fechaPagoTarjeta)) return m.fechaPagoTarjeta;
  const dia = diaDelMes(tarjeta?.fechaCorte);
  const fecha = String(m.date || "").slice(0, 10);
  if (!dia || !esFechaReal(fecha)) return null;
  const [y, mes] = fecha.split("-").map(Number);
  const corte = fechaConDia(y, mes, dia);
  return vencimientoDeCorte(tarjeta, fecha <= corte ? corte : fechaConDia(y, mes + 1, dia));
}

function buscarTarjetaDeMovimiento(m, tarjetas) {
  const norm = (v) => String(v || "").trim().toLowerCase();
  return (
    (m.tarjetaId && tarjetas.find((t) => t.id === m.tarjetaId)) ||
    (m.tarjetaNombre && tarjetas.find((t) => norm(t.nombre) === norm(m.tarjetaNombre) || norm(t.alias) === norm(m.tarjetaNombre))) ||
    null
  );
}

// Líneas de tarjetas del checklist de una quincena, iguales en la app y el
// conector. `tarjetas` debe venir ya con aplicarBalancesTarjetas.
// `clasificar(fecha)` devuelve la quincena de una fecha según los días de cobro.
//
// Si una moneda tiene un corte registrado que vence en la quincena, ese corte
// reemplaza al pago mínimo, al abono presupuestado y a los consumos del ciclo.
function construirLineasTarjetas({ tarjetas, movimientos, periodo, clasificar, tipoCambio }) {
  const lista = tarjetas || [];
  const lineas = [];
  const cubiertas = new Set();
  const aplica = periodo.year > 2026 || (periodo.year === 2026 && periodo.month >= 11);
  const ovBase = `${periodo.year}-${periodo.month}-${periodo.quincena}`;

  for (const t of lista) {
    if (!tarjetaActiva(t)) continue;
    const nombreT = t.alias || t.nombre || "Tarjeta";
    const diasEnMes = new Date(periodo.year, periodo.month, 0).getDate();
    const q = Math.min(Number(t.fechaPago) || 20, diasEnMes) >= 15 ? "Q2" : "Q1";
    const ov = t.presupuestoOverrides || {};
    const tiene = (k) => Object.prototype.hasOwnProperty.call(ov, k);

    for (const moneda of MONEDAS_TARJETA) {
      const esUSD = moneda === "USD";
      const c = CAMPOS_TARJETA_MONEDA[moneda];
      const comun = {
        metodoDefault: t.metodoPago || "Transferencia",
        tarjetaId: t.id,
        tarjetaNombre: nombreT,
        entidadName: t.entidadName || "",
        ...(esUSD ? { monedaOriginal: "USD" } : {}),
      };
      const claveOv = tiene(`${ovBase}-${moneda}`) ? `${ovBase}-${moneda}` : !esUSD && tiene(ovBase) ? ovBase : null;
      const abono = claveOv ? Number(ov[claveOv]) : NaN;

      const corte = !esUSD || t.tieneMonedaSecundaria ? calcularCorteTarjeta(t, moneda, movimientos) : null;
      if (corte?.fechaCorte && mismaQuincena(clasificar(corte.vencimiento), periodo)) {
        cubiertas.add(`${t.id}|${moneda}`);
        if (corte.monto > 0) {
          lineas.push({
            ...comun,
            key: claveCorteTarjeta(t.id, moneda, corte.fechaCorte),
            tipoLinea: "corte",
            nombre: `Tarjeta ${nombreT} — balance al corte${esUSD ? " (USD)" : ""}`,
            entidadId: t.entidadId || null,
            moneda,
            monto: corte.monto,
            montoPagado: corte.pagado,
            montoFaltante: corte.faltante,
            estadoPago: corte.estado,
            pagoMinimo: corte.pagoMinimo,
            // Los abonos en dólares se guardan en el presupuesto convertidos a pesos.
            abonoPresupuestado: abono > 0 ? abono : null,
            fechaCorte: corte.fechaCorte,
            fechaVencimiento: corte.vencimiento,
            movimientoIds: corte.movimientoIds,
          });
        }
        continue;
      }

      const sufijoClave = `tarjeta-${t.id}-${moneda.toLowerCase()}-${periodo.year}-${periodo.month}`;
      if (claveOv && Number.isFinite(abono)) {
        if (abono <= 0) continue;
        const rotulo = esUSD
          ? "abono presupuestado (USD)"
          : abono > (Number(t.pagoMinimo) || 0) + 0.01
            ? "abono presupuestado"
            : "pago presupuestado";
        lineas.push({
          ...comun,
          key: q === periodo.quincena ? sufijoClave : `${sufijoClave}-${periodo.quincena}`,
          tipoLinea: "abono",
          nombre: `Tarjeta ${nombreT} — ${rotulo}`,
          monto: esUSD ? redondearTarjeta(abono) : abono,
          ...(esUSD ? { montoOriginalUSD: tipoCambio ? redondearTarjeta(abono / tipoCambio) : abono } : {}),
        });
      } else if (aplica && q === periodo.quincena && (!esUSD || t.tieneMonedaSecundaria)) {
        const minimo = Number(t[c.pagoMinimo]) || 0;
        if (!((Number(t[c.saldo]) || 0) > 0) || !(minimo > 0)) continue;
        lineas.push({
          ...comun,
          key: sufijoClave,
          tipoLinea: "minimo",
          nombre: `Tarjeta ${nombreT} — pago mínimo${esUSD ? " (USD)" : ""}`,
          monto: esUSD && tipoCambio ? redondearTarjeta(minimo * tipoCambio) : minimo,
          ...(esUSD ? { montoOriginalUSD: minimo } : {}),
        });
      }
    }
  }

  // Consumos registrados cuyo ciclo se paga en esta quincena.
  const buckets = new Map();
  for (const m of movimientos || []) {
    if (!m || m.metodoPago !== "Tarjeta de crédito" || esPagoDeTarjeta(m)) continue;
    if (m.type !== "Gasto" && m.type !== "Pago de servicio" && m.type !== "Pago de membresía") continue;
    const monto = Number(m.amount) || 0;
    if (monto <= 0) continue;
    const t = buscarTarjetaDeMovimiento(m, lista);
    const fechaPago = fechaPagoDeConsumo(m, t);
    if (!fechaPago || !mismaQuincena(clasificar(fechaPago), periodo)) continue;
    if (t && cubiertas.has(`${t.id}|${monedaDeMovimiento(m, t)}`)) continue;
    const cardKey = t?.id || m.tarjetaId || m.tarjetaNombre || "sin-tarjeta";
    if (!buckets.has(cardKey)) {
      const nombreBase = t?.alias || t?.nombre || m.tarjetaNombre || "Tarjeta de crédito";
      buckets.set(cardKey, {
        t,
        nombre: `${nombreBase}${t?.ultimos4 ? ` •••• ${t.ultimos4}` : ""}`,
        total: 0,
        fechaMin: fechaPago,
        detalles: [],
      });
    }
    const b = buckets.get(cardKey);
    b.total += monto;
    if (fechaPago < b.fechaMin) b.fechaMin = fechaPago;
    b.detalles.push({
      descripcion: String(m.description || m.category || "Consumo").trim(),
      monto,
      fecha: m.date || "",
      fechaPago,
    });
  }
  for (const [cardKey, b] of buckets) {
    const conceptos = [...new Set(b.detalles.map((d) => d.descripcion).filter(Boolean))];
    lineas.push({
      key: `tarjeta-consumos-${cardKey}-${ovBase}`,
      tipoLinea: "consumos",
      nombre: `Pago de tarjeta · ${b.nombre}`,
      monto: redondearTarjeta(b.total),
      metodoDefault: b.t?.metodoPago || "Transferencia",
      tarjetaId: b.t?.id || null,
      tarjetaNombre: b.nombre,
      entidadId: b.t?.entidadId || null,
      entidadName: b.t?.entidadName || b.t?.banco || "",
      fechaVencimiento: b.fechaMin,
      consumosDetalle: b.detalles,
      consumosResumen:
        conceptos.length <= 2 ? conceptos.join(", ") : `${conceptos.slice(0, 2).join(", ")} (+${conceptos.length - 2})`,
    });
  }
  return lineas;
}

export {
  CAMPOS_TARJETA_MONEDA,
  MONEDAS_TARJETA,
  numeroTarjeta,
  esFechaReal,
  diaDelMes,
  esPagoDeTarjeta,
  sumarPagosTarjeta,
  balanceRegistradoValido,
  calcularBalanceTarjeta,
  aplicarBalancesTarjetas,
  ultimaFechaCorte,
  fechaCorteParaRegistrar,
  vencimientoDeCorte,
  proximasFechasTarjeta,
  calcularCorteTarjeta,
  claveCorteTarjeta,
  fechaPagoDeConsumo,
  construirLineasTarjetas,
};
