// Arma un resumen COMPACTO de las finanzas actuales del usuario, para
// mandárselo al asistente de IA en vez del historial crudo completo (más
// barato, más rápido, y evita exponer más datos de los necesarios).
import { esPagoDeTarjeta } from "./tarjetaBalance";
import { calcularResumenQuincena } from "./quincenaResumen";
import { periodoActualConfigurado, rangoFechasQuincenaConfigurado } from "./quincenaConfig";
import { tituloPrestamo } from "./endeudamiento";

function formatMoney(n) {
  return Math.round(Number(n) || 0);
}

export function construirResumenFinanciero({
  movimientos,
  presupuesto,
  presupuestoYear,
  presupuestosHistoricos = {},
  prestamos,
  tarjetas,
  cuentas,
  fuentesIngreso,
  puntos,
  diasCobro,
  categoriasGasto,
  checklistTodos,
  membresias = [],
  contratos = [],
  activos = [],
  metasAhorro = [],
  seguros = [],
  ingresosPuntuales = [],
  eventos = [],
  ordenesCompra = [],
  products = [],
}) {
  const hoy = new Date();
  const mesActual = hoy.getMonth() + 1;
  const yearActual = hoy.getFullYear();

  // Historial agregado, sin enviar movimientos individuales al proveedor IA.
  const historialPorPeriodo = {};
  for (const m of movimientos || []) {
    if (!m.date || !/^\d{4}-\d{2}/.test(m.date)) continue;
    const [year, month] = m.date.split("-").map(Number);
    const periodo = `${year}-${String(month).padStart(2, "0")}`;
    const resumen = historialPorPeriodo[periodo] ||= { gastos: 0, ingresos: 0, gastosPorCategoria: {}, ingresosPorCategoria: {} };
    const amount = Number(m.amount) || 0;
    const esEgresoPago =
      m.type === "Gasto" ||
      m.type === "Pago de préstamo" ||
      m.type === "Pago de membresía" ||
      m.type === "Pago de servicio";
    if (esEgresoPago && !esPagoDeTarjeta(m)) {
      resumen.gastos += amount;
      const cat = m.category || (m.type !== "Gasto" ? m.type : "Sin categoría");
      resumen.gastosPorCategoria[cat] = (resumen.gastosPorCategoria[cat] || 0) + amount;
    } else if (m.type === "Ingreso") {
      resumen.ingresos += amount;
      resumen.ingresosPorCategoria[m.category || "Sin categoría"] = (resumen.ingresosPorCategoria[m.category || "Sin categoría"] || 0) + amount;
    }
  }
  for (const periodo of Object.values(historialPorPeriodo)) {
    periodo.gastos = formatMoney(periodo.gastos);
    periodo.ingresos = formatMoney(periodo.ingresos);
    for (const campo of ["gastosPorCategoria", "ingresosPorCategoria"]) {
      periodo[campo] = Object.fromEntries(Object.entries(periodo[campo]).map(([cat, monto]) => [cat, formatMoney(monto)]));
    }
  }

  const historialMensualCompacto = Object.entries(historialPorPeriodo)
    .filter(([periodo]) => periodo !== `${yearActual}-${String(mesActual).padStart(2, "0")}`)
    .map(([periodo, datos]) => [periodo, datos.gastos, datos.ingresos, Object.entries(datos.gastosPorCategoria), Object.entries(datos.ingresosPorCategoria)]);

  const presupuestosPorPeriodo = [];
  for (const [year, presupuestoYearData] of Object.entries(presupuestosHistoricos || {})) {
    for (let month = 1; month <= 12; month++) {
      const porCategoria = {};
      let total = 0;
      for (const [categoria, meses] of Object.entries(presupuestoYearData || {})) {
        const datos = meses?.[String(month)];
        const monto = (Number(datos?.Q1) || 0) + (Number(datos?.Q2) || 0);
        if (!monto) continue;
        porCategoria[categoria] = formatMoney(monto);
        total += monto;
      }
      const periodo = `${year}-${String(month).padStart(2, "0")}`;
      if (total && periodo !== `${yearActual}-${String(mesActual).padStart(2, "0")}`) {
        presupuestosPorPeriodo.push([periodo, formatMoney(total), Object.entries(porCategoria)]);
      }
    }
  }

  // Gastos del mes actual, agrupados por categoría
  const gastosPorCategoria = {};
  let totalGastadoMes = 0;
  let totalIngresoMes = 0;
  for (const m of movimientos || []) {
    if (!m.date) continue;
    const [y, mo] = m.date.split("-").map(Number);
    if (y !== yearActual || mo !== mesActual) continue;
    const esEgresoPago =
      m.type === "Gasto" ||
      m.type === "Pago de préstamo" ||
      m.type === "Pago de membresía" ||
      m.type === "Pago de servicio";
    if (esEgresoPago && !esPagoDeTarjeta(m)) {
      const cat = m.category || (m.type !== "Gasto" ? m.type : "Sin categoría");
      gastosPorCategoria[cat] = (gastosPorCategoria[cat] || 0) + (Number(m.amount) || 0);
      totalGastadoMes += Number(m.amount) || 0;
    } else if (m.type === "Ingreso") {
      totalIngresoMes += Number(m.amount) || 0;
    }
  }

  // Presupuesto del mes actual (ambas quincenas sumadas) por categoría
  const presupuestoDelMes = {};
  if (presupuesto && presupuestoYear === yearActual) {
    for (const [cat, porMes] of Object.entries(presupuesto)) {
      const datosMes = porMes?.[String(mesActual)];
      if (!datosMes) continue;
      presupuestoDelMes[cat] = formatMoney((datosMes.Q1 || 0) + (datosMes.Q2 || 0));
    }
  }

  // Pagos realizados por préstamo para saldo pendiente real y amortización
  const pagadoPorPrestamo = {};
  for (const m of movimientos || []) {
    if (m.category === "Pago de préstamo") {
      const am = Number(m.amount) || 0;
      if (m.prestamoId) {
        pagadoPorPrestamo[m.prestamoId] = (pagadoPorPrestamo[m.prestamoId] || 0) + am;
      }
      if (m.prestamoNumero) {
        const numNorm = String(m.prestamoNumero).trim().toUpperCase();
        pagadoPorPrestamo[numNorm] = (pagadoPorPrestamo[numNorm] || 0) + am;
      }
    }
  }

  // Lista de préstamos formales con balances exactos calculados (los microcréditos de pago único no se consideran préstamos activos)
  const todosLosPrestamos = (prestamos || [])
    .filter((p) => !p?.esMicrocredito && p?.tipo !== "Microcrédito")
    .map((p) => {
    const numNorm = String(p.numero || "").trim().toUpperCase();
    const pagado = (pagadoPorPrestamo[p.id] || 0) + (numNorm ? (pagadoPorPrestamo[numNorm] || 0) : 0);
    const montoAprobado = Number(p.montoAprobado) || 0;
    const tieneSaldoActual =
      p.saldoActual !== null &&
      p.saldoActual !== undefined &&
      !(typeof p.saldoActual === "string" && p.saldoActual.trim() === "") &&
      Number.isFinite(Number(p.saldoActual));
    const saldoPendienteReal = p.esRevolvente
      ? (tieneSaldoActual ? Number(p.saldoActual) : 0)
      : tieneSaldoActual && p.pagadoAlSync != null
        ? Math.max(Number(p.saldoActual) - Math.max(pagado - Number(p.pagadoAlSync), 0), 0)
        : tieneSaldoActual
          ? Math.max(Number(p.saldoActual), 0)
          : Math.max(montoAprobado - pagado, 0);
    const estaSaldado = p.estado === "Pagado";
    const pagadoEfectivo = p.cerradoSinPago === true ? 0 : pagado;

    return {
      id: p.id,
      numero: p.numero || "",
      codigo: p.numero || "",
      esMicrocredito: Boolean(p.esMicrocredito || p.tipo === "Microcrédito"),
      concepto: p.concepto || "",
      entidad: p.entidadName || p.acreedor || (p.esMicrocredito ? "Microcrédito" : "Préstamo"),
      tipo: p.tipo || "Personal",
      montoAprobado: formatMoney(montoAprobado),
      montoAprobadoNumero: montoAprobado,
      totalPagado: formatMoney(pagadoEfectivo),
      totalPagadoNumero: pagadoEfectivo,
      saldoPendiente: formatMoney(estaSaldado ? 0 : saldoPendienteReal),
      saldoPendienteNumero: estaSaldado ? 0 : saldoPendienteReal,
      cuotaMensual: formatMoney(p.cuota ?? p.cuotaMensual),
      cuotaMensualNumero: Number(p.cuota ?? p.cuotaMensual) || 0,
      tasaInteres: p.tasaInteres ? `${p.tasaInteres}%` : null,
      estado: estaSaldado ? "Pagado" : (p.estado || "Activo"),
      cerradoSinPago: p.cerradoSinPago === true,
      motivoCierreSinPago: p.motivoCierreSinPago || "",
      esRevolvente: !!p.esRevolvente,
    };
  });

  const deudas = todosLosPrestamos.filter((p) => p.estado !== "Pagado");
  const prestamosSaldados = todosLosPrestamos.filter((p) => p.estado === "Pagado");

  // Pagos recientes de deuda para que el agente reconozca amortizaciones y puntos
  const ultimosPagosDeuda = (movimientos || [])
    .filter((m) => {
      const cat = (m.category || "").toLowerCase();
      const desc = (m.description || "").toLowerCase();
      return (
        cat.includes("pago de préstamo") ||
        cat.includes("pago de tarjeta") ||
        cat.includes("prestamo") ||
        cat.includes("tarjeta") ||
        desc.includes("pago de préstamo") ||
        desc.includes("abono")
      );
    })
    .slice(-6)
    .reverse()
    .map((m) => ({
      fecha: m.date,
      categoria: m.category,
      descripcion: m.description,
      monto: formatMoney(m.amount),
    }));

  const todasDeudasActivas = [
    ...deudas.map((p) => ({
      tipo: p.esMicrocredito ? "Microcrédito" : "Préstamo",
      id: p.id,
      numero: p.numero || "",
      nombre: p.numero ? `Préstamo ${p.numero} (${p.entidad})` : `${p.concepto || "Microcrédito"} (${p.entidad})`,
      saldo: p.saldoPendienteNumero,
      tasaInteres: Number(parseFloat(p.tasaInteres) || 0),
      cuota: p.cuotaMensualNumero,
    })),
    ...(tarjetas || [])
      .filter((t) => t.estado === "Activa" && (Number(t.saldoActual) > 0 || Number(t.saldoActualUSD) > 0))
      .map((t) => {
        const saldoRD = Number(t.saldoActual) || 0;
        const limiteRD = Number(t.limiteCredito) || 0;
        const saldoUSD = Number(t.saldoActualUSD) || 0;
        const limiteUSD = Number(t.limiteCreditoUSD) || 0;
        const sobregiroRD = Math.max(saldoRD - limiteRD, 0);
        const sobregiroUSD = Math.max(saldoUSD - limiteUSD, 0);
        return {
          tipo: "Tarjeta de crédito",
          id: t.id,
          nombre: t.nombre || `Tarjeta ${t.ultimos4 || ""}`,
          ultimos4: t.ultimos4 || "",
          saldo: saldoRD,
          saldoRD,
          limiteRD,
          sobregiroRD,
          saldoUSD,
          limiteUSD,
          sobregiroUSD,
          pagoMinimoRD: Number(t.pagoMinimo) || 0,
          pagoMinimoUSD: Number(t.pagoMinimoUSD) || 0,
          diaCorte: t.fechaCorte,
          diaPago: t.fechaPago,
          cuotasVencidasUSD: t.cuotasVencidasUSD || 0,
          tasaInteres: Number(t.tasaInteres) || 60,
          cuota: Number(t.pagoMinimo) || 0,
        };
      }),
  ];

  const totalDeudaPendiente = todasDeudasActivas.reduce((acc, d) => acc + d.saldo, 0);
  const totalCuotasMensuales = todasDeudasActivas.reduce((acc, d) => acc + d.cuota, 0);
  const prioridadesBolaDeNieve = [...todasDeudasActivas].sort((a, b) => a.saldo - b.saldo);
  const prioridadesAvalancha = [...todasDeudasActivas].sort((a, b) => b.tasaInteres - a.tasaInteres);

  // Detección de tarjetas sobregiradas o en situación crítica
  const tarjetasEnAlerta = (tarjetas || []).filter((t) => {
    const sRD = Number(t.saldoActual) || 0;
    const lRD = Number(t.limiteCredito) || 0;
    const sUSD = Number(t.saldoActualUSD) || 0;
    const lUSD = Number(t.limiteCreditoUSD) || 0;
    return (lRD > 0 && sRD > lRD) || (lUSD > 0 && sUSD > lUSD) || Number(t.cuotasVencidasUSD) > 0;
  });

  // Gastos Variables y Potencialmente Recortables (no esenciales)
  const gastosVariablesMes = {};
  let totalGastosVariablesMes = 0;
  for (const m of movimientos || []) {
    if (!m.date) continue;
    const [y, mo] = m.date.split("-").map(Number);
    if (y !== yearActual || mo !== mesActual) continue;
    if (m.type === "Gasto" && m.clasificacion !== "Fijo" && !esPagoDeTarjeta(m)) {
      gastosVariablesMes[m.category] = (gastosVariablesMes[m.category] || 0) + (Number(m.amount) || 0);
      totalGastosVariablesMes += Number(m.amount) || 0;
    }
  }

  // Estimación Salario de Navidad / Doble Sueldo (Ley 16-92 en República Dominicana)
  const salarioBaseMensual = (fuentesIngreso || [])
    .filter((f) => f.estado === "Activo" || !f.estado)
    .reduce((s, f) => {
      const val = Number(f.salario ?? f.montoNeto ?? f.montoEsperado ?? f.montoMensual ?? (Number(f.montoQuincenal) * 2) ?? f.monto) || 0;
      return s + val;
    }, 0);
  const salarioNavidadProyectado = salarioBaseMensual > 0 ? salarioBaseMensual : 0;
  const salarioNavidadPropuestaAntiDeuda = Math.round(salarioNavidadProyectado * 0.75);
  const salarioNavidadPropuestaCena = Math.round(salarioNavidadProyectado * 0.25);

  const estrategiaDeudasResumen = {
    totalDeudaPendiente: formatMoney(totalDeudaPendiente),
    totalCuotasMensuales: formatMoney(totalCuotasMensuales),
    cantidadDeudasActivas: todasDeudasActivas.length,
    siguienteBolaDeNieve: prioridadesBolaDeNieve[0]
      ? { nombre: prioridadesBolaDeNieve[0].nombre, saldo: formatMoney(prioridadesBolaDeNieve[0].saldo) }
      : null,
    siguienteAvalancha: prioridadesAvalancha[0]
      ? { nombre: prioridadesAvalancha[0].nombre, saldo: formatMoney(prioridadesAvalancha[0].saldo), tasa: prioridadesAvalancha[0].tasaInteres }
      : null,
    ultimosPagosRealizados: ultimosPagosDeuda,
  };

  const tarjetasResumen = (tarjetas || [])
    .filter((t) => t.estado === "Activa")
    .map((t) => ({
      id: t.id,
      nombre: t.nombre,
      ultimos4: t.ultimos4,
      saldoActualRD: Number(t.saldoActual) || 0,
      limiteRD: Number(t.limiteCredito ?? t.limite) || 0,
      sobregiroRD: Math.max((Number(t.saldoActual) || 0) - (Number(t.limiteCredito ?? t.limite) || 0), 0),
      saldoActualUSD: Number(t.saldoActualUSD) || 0,
      limiteUSD: Number(t.limiteCreditoUSD) || 0,
      pagoMinimoRD: Number(t.pagoMinimo) || 0,
      pagoMinimoUSD: Number(t.pagoMinimoUSD) || 0,
      diaCorte: t.fechaCorte,
      diaPago: t.fechaPago,
      cuotasVencidasUSD: t.cuotasVencidasUSD || 0,
    }));

  const guardianDiagnostico = {
    alertaSobregiroActiva: tarjetasEnAlerta.length > 0,
    nivelRiesgo: tarjetasEnAlerta.length > 0 ? "Crítico (Sobregiro detectado)" : totalDeudaPendiente > 100000 ? "Alto" : "Moderado",
    tarjetasEnAlerta: tarjetasEnAlerta.map((t) => ({
      nombre: t.nombre,
      ultimos4: t.ultimos4,
      saldoRD: Number(t.saldoActual) || 0,
      limiteRD: Number(t.limiteCredito) || 0,
      sobregiroRD: Math.max((Number(t.saldoActual) || 0) - (Number(t.limiteCredito) || 0), 0),
      saldoUSD: Number(t.saldoActualUSD) || 0,
      limiteUSD: Number(t.limiteCreditoUSD) || 0,
      pagoMinimoRD: Number(t.pagoMinimo) || 0,
      pagoMinimoUSD: Number(t.pagoMinimoUSD) || 0,
      diaPago: t.fechaPago,
      diaCorte: t.fechaCorte,
      cuotasVencidasUSD: t.cuotasVencidasUSD || 0,
    })),
    totalDeudaRD: totalDeudaPendiente,
    totalCuotasMinimasRD: totalCuotasMensuales,
    gastosVariablesMesTotal: formatMoney(totalGastosVariablesMes),
    gastosVariablesPorCategoria: gastosVariablesMes,
    potencialAhorroRecorte20Pct: formatMoney(totalGastosVariablesMes * 0.2),
    potencialAhorroRecorte30Pct: formatMoney(totalGastosVariablesMes * 0.3),
    potencialAhorroRecorte50Pct: formatMoney(totalGastosVariablesMes * 0.5),
    salarioNavidadProyectado: formatMoney(salarioNavidadProyectado),
    salarioNavidadPropuestaAntiDeuda: formatMoney(salarioNavidadPropuestaAntiDeuda),
    salarioNavidadPropuestaCena: formatMoney(salarioNavidadPropuestaCena),
  };

  const cuentasResumen = (cuentas || []).map((c) => ({ nombre: c.nombre, saldo: formatMoney(c.saldo) }));

  const ingresoFijoMensual = (fuentesIngreso || [])
    .filter((f) => f.estado === "Activo")
    .reduce((s, f) => s + (Number(f.montoMensual) || Number(f.montoQuincenal) * 2 || 0), 0);

  const periodoActual = periodoActualConfigurado(diasCobro, hoy);
  const periodoKey = `${periodoActual.year}-${periodoActual.month}-${periodoActual.quincena}`;
  const rangoActual = rangoFechasQuincenaConfigurado(
    periodoActual.year,
    periodoActual.month,
    periodoActual.quincena,
    diasCobro
  );
  const resumenQuincena = calcularResumenQuincena({
    ...periodoActual,
    presupuesto: presupuestoYear === periodoActual.year ? presupuesto : null,
    categoriasGasto,
    prestamos,
    movimientos,
    diasCobro,
  });
  const gastosPorCategoriaQuincena = {};
  for (const m of movimientos || []) {
    const esEgresoPago =
      m.type === "Gasto" ||
      m.type === "Pago de préstamo" ||
      m.type === "Pago de membresía" ||
      m.type === "Pago de servicio";
    if (!esEgresoPago || esPagoDeTarjeta(m) || !m.date || m.date < rangoActual.fechaInicio || m.date > rangoActual.fechaFin) continue;
    const cat = m.category || (m.type !== "Gasto" ? m.type : "Sin categoría");
    gastosPorCategoriaQuincena[cat] = (gastosPorCategoriaQuincena[cat] || 0) + (Number(m.amount) || 0);
  }
  const prioridadesChecklist = (categoriasGasto || [])
    .filter((c) => c.clasificacion === "Fijo" || /^(combustible|gasolina)$/i.test(c.nombre?.trim() || ""))
    .map((c) => {
      const presupuestado = Number(presupuesto?.[c.nombre]?.[String(periodoActual.month)]?.[periodoActual.quincena]) || 0;
      return {
        categoria: c.nombre,
        prioridad: c.clasificacion === "Fijo" ? "Gasto fijo" : "Prioridad indicada por el usuario",
        montoPresupuestado: formatMoney(presupuestado),
        gastadoEnQuincena: formatMoney(gastosPorCategoriaQuincena[c.nombre] || 0),
        pagadoEnChecklist: Boolean(checklistTodos?.[periodoKey]?.items?.[c.nombre]?.pagado),
      };
    })
    .filter((c) => c.montoPresupuestado > 0 || c.gastadoEnQuincena > 0);

  const mensajesChecklist = Object.entries(checklistTodos?.[periodoKey]?.items || {}).map(([key, estado]) => {
    const categoria = (categoriasGasto || []).find((c) => c.nombre === key);
    if (categoria) {
      return { concepto: categoria.nombre, pagado: Boolean(estado?.pagado), tipo: categoria.clasificacion || "Gasto" };
    }
    const prestamo = (prestamos || []).find((p) => key.startsWith(`prestamo-${p.id}`));
    if (prestamo) {
      return { concepto: tituloPrestamo(prestamo), pagado: Boolean(estado?.pagado), tipo: "Deuda" };
    }
    const tarjeta = (tarjetas || []).find((t) => key.startsWith(`tarjeta-${t.id}-`) || key.startsWith(`tarjeta-corte-${t.id}-`));
    if (tarjeta) {
      return { concepto: `Tarjeta ${tarjeta.nombre} — ${key.startsWith("tarjeta-corte-") ? "balance al corte" : "pago mínimo"}`, pagado: Boolean(estado?.pagado), tipo: "Deuda" };
    }
    return { concepto: key, pagado: Boolean(estado?.pagado), tipo: "Otro" };
  });

  return {
    fechaHoy: hoy.toISOString().slice(0, 10),
    mesActual: `${mesActual}/${yearActual}`,
    historialMensual: historialMensualCompacto,
    presupuestosPorMes: presupuestosPorPeriodo,
    quincenaActual: {
      periodo: periodoKey,
      fechaInicio: rangoActual.fechaInicio,
      fechaFin: rangoActual.fechaFin,
      montoPresupuestado: formatMoney(resumenQuincena.presupuestado),
      montoGastado: formatMoney(resumenQuincena.gastado),
      presupuestoSinConsumir: formatMoney(resumenQuincena.presupuestado - resumenQuincena.gastado),
      gastosPorCategoria: Object.fromEntries(Object.entries(gastosPorCategoriaQuincena).map(([k, v]) => [k, formatMoney(v)])),
      prioridadesChecklist,
      estadosChecklistGuardados: mensajesChecklist,
    },
    gastosPorCategoriaEsteMes: Object.fromEntries(Object.entries(gastosPorCategoria).map(([k, v]) => [k, formatMoney(v)])),
    totalGastadoEsteMes: formatMoney(totalGastadoMes),
    totalIngresoEsteMes: formatMoney(totalIngresoMes),
    presupuestoMensualPorCategoria: presupuestoDelMes,
    ingresoFijoMensualConfigurado: formatMoney(ingresoFijoMensual),
    deudasPrestamos: deudas,
    prestamosActivos: deudas,
    todosLosPrestamos,
    prestamosSaldados,
    ordenDeCompraAbierta: (() => {
      const b = (ordenesCompra || []).find((o) => o.estado === "Borrador");
      if (!b) return null;
      return {
        id: b.id,
        folio: b.folio || "Borrador",
        proveedor: b.proveedorNombre || "Sin proveedor",
        cantidadItems: (b.items || []).length,
        items: (b.items || []).map((it) => ({
          nombre: it.productName,
          cantidad: it.cantidad,
          precioUnitario: it.precioUnitario,
        })),
        totalAproximado: formatMoney(
          (b.items || []).reduce(
            (acc, it) => acc + (Number(it.cantidad) || 0) * (Number(it.precioUnitario) || 0),
            0
          )
        ),
      };
    })(),
    totalProductosEnCatalogo: (products || []).length,
    tarjetasCredito: tarjetasResumen,
    cuentasBancarias: cuentasResumen,
    puntosAcumulados: typeof puntos === "number" ? puntos : puntos?.total || 0,
    estrategiaDeudas: estrategiaDeudasResumen,
    guardianDiagnostico,
    ultimosPagosDeuda,
    otrosDatosFinancieros: {
      membresiasActivas: (membresias || []).filter((x) => x.estado === "Activa" || x.estado === "Activo").map((x) => ({ nombre: x.nombre, costo: formatMoney(x.costo), frecuencia: x.frecuencia, diaPago: x.diaPago })),
      contratosActivos: (contratos || []).filter((x) => x.estado === "Activo" || x.estado === "Activa").map((x) => ({ nombre: x.nombre, montoEstimado: formatMoney(x.montoEstimado), fechaFin: x.fechaFin, diaPago: x.diaPago })),
      activos: (activos || []).filter((x) => x.estado !== "Inactivo").map((x) => ({ nombre: x.nombre, valorCompra: formatMoney(x.valorCompra), tipo: x.tipo, fechaCompra: x.fechaCompra })),
      metasAhorro: (metasAhorro || []).filter((x) => x.estado === "Activa").map((x) => ({ nombre: x.nombre, tipoMeta: x.tipoMeta, objetivo: formatMoney(x.montoObjetivo), fechaObjetivo: x.fechaObjetivo, cuentaId: x.cuentaId })),
      segurosActivos: (seguros || []).filter((x) => x.estado !== "Inactivo").map((x) => ({ nombre: x.nombre, prima: formatMoney(x.primaMonto), frecuenciaPrima: x.primaFrecuencia, vencimiento: x.fechaVencimiento })),
      ingresosPuntuales: (ingresosPuntuales || []).map((x) => ({ concepto: x.concepto || x.nombre, monto: formatMoney(x.monto ?? x.amount), fecha: x.fecha || x.date })),
      eventosFinancieros: (eventos || []).map((x) => ({ titulo: x.titulo || x.nombre, fecha: x.fecha || x.date, monto: formatMoney(x.monto ?? x.amount) })),
    },
  };
}
