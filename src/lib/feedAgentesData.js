import { ingresoMensualNeto } from "./deduccionesLey";
import { calcularCompromisoPrestamosEndeudamiento } from "./endeudamiento";
import { calcularDesgloseCuenta } from "./cuentasSaldo";
import { periodoDeFecha } from "./rachaHabito";
import {
  cortesDelMes,
  fechaStrEnZona,
  normalizarDiasCobro,
  periodoActualConfigurado,
  sumarDiasAFechaStr,
} from "./quincenaConfig";

export const FEED_DISMISSED_KEY = "smart-finance-feed-dismissed-v1";
export const FEED_SAVED_KEY = "smart-finance-feed-saved-v1";
export const FEED_LIKED_KEY = "smart-finance-feed-liked-v1";
export const FEED_MUTED_AGENTS_KEY = "smart-finance-feed-muted-agents-v1";

const CUENTA_TIPOS_MOVIMIENTO = new Set(["Ahorro", "Corriente", "Inversión", "Corretaje"]);

function esMovimientoGasto(m) {
  if (!m || !m.date) return false;
  if (m.type === "Ingreso" || m.type === "Desembolso" || m.category === "Desembolso de préstamo") {
    return false;
  }
  if (CUENTA_TIPOS_MOVIMIENTO.has(m.category) && m.cuentaId) {
    return false;
  }
  return (
    m.type === "Gasto" ||
    m.type === "Pago de préstamo" ||
    m.type === "Pago de tarjeta" ||
    m.type === "Pago de membresía" ||
    m.type === "Pago de servicio" ||
    m.category === "Pago de préstamo" ||
    m.category === "Pago de tarjeta"
  );
}

function formatMoney(n) {
  const v = Number.isFinite(n) ? n : 0;
  return "$" + v.toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function leerSetLocal(key) {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed : []);
  } catch {
    return new Set();
  }
}

export function guardarSetLocal(key, setObj) {
  try {
    localStorage.setItem(key, JSON.stringify(Array.from(setObj).slice(-120)));
  } catch {}
}

function formatFechaCorta(fechaStr) {
  if (!fechaStr) return "";
  const [y, m, d] = String(fechaStr).slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return fechaStr;
  const meses = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  return `${d} ${meses[m - 1] || ""}`;
}

function calcularProximoCobro(diasCobro, hoyStr) {
  const norm = normalizarDiasCobro(diasCobro);
  for (let offset = 0; offset <= 35; offset++) {
    const f = sumarDiasAFechaStr(hoyStr, offset);
    const [y, m, d] = f.split("-").map(Number);
    const cortes = cortesDelMes(norm, y, m);
    if (cortes.includes(d)) {
      return { fecha: f, diasRestantes: offset, dia: d };
    }
  }
  return null;
}

/**
 * Genera el stream vivo de publicaciones de los agentes a partir de los datos reales del usuario.
 * Se comparte entre el Feed de Inicio y la vista de Perfil de cada agente.
 */
export function generarPublicacionesAgentes({
  prestamos = [],
  tarjetas = [],
  fuentesIngreso = [],
  movimientos = [],
  cuentas = [],
  presupuesto = null,
  contratos = [],
  eventos = [],
  checklistTodos = {},
  diasCobro,
  products = [],
  metasAhorro = [],
  habitos = [],
  habitosRegistro = [],
  saludControles = [],
  tipoCambio = null,
  isOwner = false,
} = {}) {
  const hoy = new Date();
  const hoyStr = fechaStrEnZona(hoy);
  const anio = hoy.getFullYear();
  const mes = hoy.getMonth() + 1;
  const mesKey = `${anio}-${String(mes).padStart(2, "0")}`;
  const periodoAct = periodoActualConfigurado(diasCobro, hoy);
  const items = [];

  // 1. SOFÍA · Próximo día de cobro y preparación de quincena
  const proximoCobro = calcularProximoCobro(diasCobro, hoyStr);
  if (proximoCobro) {
    const checklistKeys = Object.keys(checklistTodos || {});
    const periodoPrefix = periodoAct
      ? `${periodoAct.year}-${String(periodoAct.month).padStart(2, "0")}-${periodoAct.quincena}`
      : "";
    const pendientesPeriodo = periodoPrefix
      ? checklistKeys.filter((k) => k.startsWith(periodoPrefix) && !checklistTodos[k]).length
      : 0;

    const tituloCobro =
      proximoCobro.diasRestantes === 0
        ? "Hoy es tu día de cobro"
        : proximoCobro.diasRestantes === 1
          ? "Mañana recibes tu cobro"
          : `Faltan ${proximoCobro.diasRestantes} días para tu próximo cobro`;

    const cuerpoCobro =
      proximoCobro.diasRestantes === 0
        ? "Buen momento para separar primero tus compromisos fijos y revisar el checklist de esta quincena."
        : `Tu próximo corte configurado es el ${formatFechaCorta(proximoCobro.fecha)}. Deja organizado tu checklist de pagos antes de que llegue la fecha.`;

    items.push({
      id: `sofia-cobro-${proximoCobro.fecha}`,
      agenteId: "asistente-personal",
      tema: "Quincena y cobro",
      cadencia: proximoCobro.diasRestantes <= 1 ? "Hoy" : "Próximo cobro",
      prioridad: proximoCobro.diasRestantes <= 2 ? 100 : 72,
      titulo: tituloCobro,
      cuerpo: cuerpoCobro,
      metricas: [
        { label: "Fecha de cobro", value: formatFechaCorta(proximoCobro.fecha), tone: "sage" },
        {
          label: "Quincena activa",
          value: periodoAct
            ? `${periodoAct.quincena} · ${formatFechaCorta(`${periodoAct.year}-${String(periodoAct.month).padStart(2, "0")}-01`).split(" ")[1]}`
            : "Actual",
          tone: "ink",
        },
        ...(pendientesPeriodo > 0
          ? [{ label: "Pendientes checklist", value: String(pendientesPeriodo), tone: "amber" }]
          : []),
      ].slice(0, 2),
      accion: { label: "Abrir checklist de pagos", tab: "checklist-pagos" },
    });
  }

  // 2. LUCAS · Pulso del presupuesto del mes actual
  let presupuestoMes = 0;
  if (presupuesto && typeof presupuesto === "object") {
    const mStr = String(mes);
    for (const catData of Object.values(presupuesto)) {
      if (!catData || typeof catData !== "object") continue;
      const mData = catData[mStr];
      if (mData) {
        presupuestoMes += (Number(mData.Q1) || 0) + (Number(mData.Q2) || 0);
      }
    }
  }

  let gastadoMes = 0;
  let ingresosMes = 0;
  const gastosPorCat = {};
  let cantMovimientosMes = 0;

  for (const m of movimientos || []) {
    const fecha = String(m.date || "").slice(0, 10);
    if (!fecha.startsWith(mesKey)) continue;
    cantMovimientosMes += 1;
    const monto = Number(m.amount) || 0;
    if (m.type === "Ingreso") {
      ingresosMes += monto;
    } else if (esMovimientoGasto(m)) {
      gastadoMes += monto;
      const cat = m.category || "Sin categoría";
      gastosPorCat[cat] = (gastosPorCat[cat] || 0) + monto;
    }
  }

  if (presupuestoMes > 0) {
    const pctUsado = (gastadoMes / presupuestoMes) * 100;
    const disponible = presupuestoMes - gastadoMes;
    const topCat = Object.entries(gastosPorCat).sort((a, b) => b[1] - a[1])[0];

    const tituloPres =
      disponible < 0
        ? `Tu presupuesto mensual se excedió en ${formatMoney(Math.abs(disponible))}`
        : pctUsado >= 85
          ? `Llevas ${pctUsado.toFixed(0)}% de tu presupuesto del mes`
          : `Te quedan ${formatMoney(disponible)} en tu presupuesto del mes`;

    const cuerpoPres = topCat
      ? `Has ejecutado ${formatMoney(gastadoMes)} de ${formatMoney(presupuestoMes)} presupuestados. Tu mayor rubro este mes es ${topCat[0]} (${formatMoney(topCat[1])}).`
      : `Has ejecutado ${formatMoney(gastadoMes)} de ${formatMoney(presupuestoMes)} asignados para este mes.`;

    items.push({
      id: `lucas-presupuesto-${mesKey}`,
      agenteId: "financiero",
      tema: "Presupuesto",
      cadencia: "Este mes",
      prioridad: disponible < 0 || pctUsado >= 85 ? 95 : 86,
      titulo: tituloPres,
      cuerpo: cuerpoPres,
      progreso: {
        pct: Math.min(pctUsado, 100),
        tone: disponible < 0 ? "stamp" : pctUsado >= 85 ? "amber" : "sage",
        caption: `${pctUsado.toFixed(0)}% ejecutado`,
      },
      metricas: [
        { label: "Gastado", value: formatMoney(gastadoMes), tone: disponible < 0 ? "stamp" : "ink" },
        {
          label: disponible >= 0 ? "Disponible" : "Excedido",
          value: formatMoney(Math.abs(disponible)),
          tone: disponible >= 0 ? "sage" : "stamp",
        },
      ],
      accion: { label: "Ver presupuesto", tab: "presupuesto-mensual" },
    });
  } else if (cantMovimientosMes > 0) {
    const balanceMes = ingresosMes - gastadoMes;
    items.push({
      id: `lucas-flujo-${mesKey}`,
      agenteId: "financiero",
      tema: "Flujo del mes",
      cadencia: "Este mes",
      prioridad: 80,
      titulo:
        balanceMes >= 0
          ? `Flujo positivo de ${formatMoney(balanceMes)} este mes`
          : `Tus gastos superan tus ingresos en ${formatMoney(Math.abs(balanceMes))}`,
      cuerpo: `Registraste ${cantMovimientosMes} movimientos en el mes actual. Revisa el detalle para mantener el control de tus categorías.`,
      metricas: [
        { label: "Ingresos", value: formatMoney(ingresosMes), tone: "sage" },
        { label: "Gastos", value: formatMoney(gastadoMes), tone: "stamp" },
      ],
      accion: { label: "Ver movimientos", tab: "movimientos" },
    });
  }

  // 3. SOFÍA · Seguimiento de hábitos de hoy
  const habitosSalud = (habitos || [])
    .filter((h) => h.categoria !== "Tarea")
    .sort((a, b) => (a.orden ?? 999999) - (b.orden ?? 999999));

  if (habitosSalud.length > 0) {
    const fechasPorHabito = {};
    for (const r of habitosRegistro || []) {
      if (!fechasPorHabito[r.habitoId]) fechasPorHabito[r.habitoId] = [];
      fechasPorHabito[r.habitoId].push(r.fecha);
    }

    const pendientes = [];
    let cumplidos = 0;
    for (const h of habitosSalud) {
      const p = periodoDeFecha(h.frecuencia || "Diario", hoy);
      if ((fechasPorHabito[h.id] || []).includes(p)) {
        cumplidos += 1;
      } else {
        pendientes.push(h.nombre);
      }
    }

    const pctHabitos = (cumplidos / habitosSalud.length) * 100;
    const todosListos = pendientes.length === 0;

    items.push({
      id: `sofia-habitos-${hoyStr}`,
      agenteId: "asistente-personal",
      tema: "Hábitos diarios",
      cadencia: "Hoy",
      prioridad: todosListos ? 62 : 84,
      titulo: todosListos
        ? `Completaste tus ${habitosSalud.length} hábitos de hoy`
        : `Llevas ${cumplidos} de ${habitosSalud.length} hábitos completados hoy`,
      cuerpo: todosListos
        ? "Excelente constancia. Mantener tus hábitos diarios protege tus rachas y tu bienestar."
        : "Aún te quedan pendientes por marcar hoy para mantener tu racha activa.",
      progreso: {
        pct: pctHabitos,
        tone: todosListos ? "sage" : "blue",
        caption: `${cumplidos}/${habitosSalud.length} completados`,
      },
      lista: pendientes.slice(0, 3).map((nombre) => ({ texto: nombre, detalle: "Pendiente" })),
      accion: { label: "Ir a Hábitos", tab: "habitos" },
    });
  }

  // 4. SOFÍA · Agenda y eventos de los próximos 7 días
  const limiteSemana = sumarDiasAFechaStr(hoyStr, 7);
  const eventosProximos = (eventos || [])
    .filter((e) => {
      const f = String(e.date || e.fecha || "").slice(0, 10);
      return f && f >= hoyStr && f <= limiteSemana;
    })
    .sort((a, b) =>
      String(a.date || a.fecha || "").localeCompare(String(b.date || b.fecha || ""))
    );

  if (eventosProximos.length > 0) {
    const primero = eventosProximos[0];
    const fPrimero = String(primero.date || primero.fecha || "").slice(0, 10);
    items.push({
      id: `sofia-agenda-${hoyStr}`,
      agenteId: "asistente-personal",
      tema: "Agenda",
      cadencia: fPrimero === hoyStr ? "Hoy" : "Esta semana",
      prioridad: fPrimero === hoyStr ? 92 : 76,
      titulo:
        eventosProximos.length === 1
          ? "Tienes 1 evento en agenda esta semana"
          : `Tienes ${eventosProximos.length} eventos programados en los próximos 7 días`,
      cuerpo: `El más cercano es "${primero.title || primero.titulo || "Evento"}" el ${formatFechaCorta(fPrimero)}.`,
      lista: eventosProximos.slice(0, 3).map((ev) => ({
        texto: ev.title || ev.titulo || "Evento",
        detalle: formatFechaCorta(ev.date || ev.fecha),
      })),
      accion: { label: "Abrir calendario", tab: "calendario" },
    });
  }

  // 5. LUCAS · Radiografía de deuda y acceso directo a indicadores en Perfil
  const ingresoMensual = ingresoMensualNeto(fuentesIngreso || []);
  const cuotaPrestamos = calcularCompromisoPrestamosEndeudamiento(prestamos, movimientos).total;
  const usdRate =
    tipoCambio?.rates?.USD ?? (typeof tipoCambio?.USD === "number" ? tipoCambio.USD : null);
  const pagoTarjetas = (tarjetas || [])
    .filter((t) => t.estado === "Activa")
    .reduce((s, t) => {
      let min = Number(t.pagoMinimo) || 0;
      if (t.tieneMonedaSecundaria && t.pagoMinimoUSD && usdRate) {
        min += Number(t.pagoMinimoUSD) * usdRate;
      }
      return s + min;
    }, 0);
  const compromisoMensual = cuotaPrestamos + pagoTarjetas;

  if (ingresoMensual > 0 && compromisoMensual > 0) {
    const pctDeuda = (compromisoMensual / ingresoMensual) * 100;
    const alerta = pctDeuda > 35;

    items.push({
      id: `lucas-deuda-${mesKey}`,
      agenteId: "financiero",
      tema: "Salud financiera",
      cadencia: "Este mes",
      prioridad: alerta ? 90 : 70,
      titulo: alerta
        ? `Tu nivel de endeudamiento está en ${pctDeuda.toFixed(1)}%`
        : `Tu endeudamiento se mantiene controlado en ${pctDeuda.toFixed(1)}%`,
      cuerpo: alerta
        ? `Tus cuotas fijas (${formatMoney(compromisoMensual)}/mes) superan la referencia saludable del 35%. Revisa tus indicadores completos en tu perfil.`
        : `Tus cuotas de préstamos y mínimos de tarjeta suman ${formatMoney(compromisoMensual)}/mes sobre ${formatMoney(ingresoMensual)} netos.`,
      metricas: [
        { label: "Compromiso mensual", value: formatMoney(compromisoMensual), tone: alerta ? "stamp" : "ink" },
        { label: "Nivel de deuda", value: `${pctDeuda.toFixed(1)}%`, tone: alerta ? "stamp" : "sage" },
      ],
      accion: { label: "Ver indicadores en mi perfil", tab: "perfil" },
    });
  }

  // 6. LUCAS · Avance de meta de ahorro destacada
  const metasActivas = (metasAhorro || []).filter((m) => Number(m.montoObjetivo) > 0);
  if (metasActivas.length > 0) {
    const evaluadas = metasActivas.map((meta) => {
      let actual = Number(meta.montoActual) || 0;
      if (meta.cuentaId) {
        const cta = (cuentas || []).find((c) => c.id === meta.cuentaId);
        if (cta) {
          actual = Math.max(actual, calcularDesgloseCuenta(cta, movimientos, prestamos).saldoDisponible);
        }
      }
      const objetivo = Number(meta.montoObjetivo) || 1;
      const pctMeta = Math.min(100, Math.max(0, (actual / objetivo) * 100));
      return { meta, actual, objetivo, pctMeta };
    });

    const destacada =
      evaluadas.find((e) => e.pctMeta < 100 && e.pctMeta > 0) ||
      evaluadas.sort((a, b) => b.pctMeta - a.pctMeta)[0];

    if (destacada) {
      const faltante = Math.max(0, destacada.objetivo - destacada.actual);
      items.push({
        id: `lucas-meta-${destacada.meta.id || destacada.meta.nombre}-${mesKey}`,
        agenteId: "financiero",
        tema: "Metas de ahorro",
        cadencia: "Seguimiento",
        prioridad: 68,
        titulo:
          destacada.pctMeta >= 100
            ? `Alcanzaste tu meta "${destacada.meta.nombre}"`
            : `Tu meta "${destacada.meta.nombre}" va al ${destacada.pctMeta.toFixed(0)}%`,
        cuerpo:
          destacada.pctMeta >= 100
            ? `Acumulaste ${formatMoney(destacada.actual)} y superaste el objetivo propuesto.`
            : `Llevas ${formatMoney(destacada.actual)} reunidos; te faltan ${formatMoney(faltante)} para completarla.`,
        progreso: {
          pct: destacada.pctMeta,
          tone: "sage",
          caption: `${formatMoney(destacada.actual)} de ${formatMoney(destacada.objetivo)}`,
        },
        accion: { label: "Ver ahorro y metas", tab: "ahorro" },
      });
    }
  }

  // 7. SOFÍA · Próximos controles de salud
  const controlesPendientes = (saludControles || [])
    .filter((c) => c.estado !== "Realizado" && c.estado !== "Cancelado")
    .sort((a, b) =>
      (a.fechaProgramada || a.proximaFecha || "9999-12-31").localeCompare(
        b.fechaProgramada || b.proximaFecha || "9999-12-31"
      )
    );

  if (controlesPendientes.length > 0) {
    const nextCtrl = controlesPendientes[0];
    const fechaCtrl = nextCtrl.fechaProgramada || nextCtrl.proximaFecha;
    items.push({
      id: `sofia-salud-${nextCtrl.id || fechaCtrl || mesKey}`,
      agenteId: "asistente-personal",
      tema: "Salud y chequeos",
      cadencia: "Recordatorio",
      prioridad: 74,
      titulo: `Control pendiente: ${nextCtrl.nombre || nextCtrl.titulo || "Chequeo médico"}`,
      cuerpo: fechaCtrl
        ? `Tienes ${controlesPendientes.length} ${controlesPendientes.length === 1 ? "control pendiente" : "controles pendientes"}. El más cercano está previsto para el ${formatFechaCorta(fechaCtrl)}.`
        : `Tienes ${controlesPendientes.length} ${controlesPendientes.length === 1 ? "control pendiente" : "controles pendientes"} por agendar en tu módulo de Salud.`,
      lista: controlesPendientes.slice(0, 2).map((c) => ({
        texto: c.nombre || c.titulo || "Control de salud",
        detalle: formatFechaCorta(c.fechaProgramada || c.proximaFecha) || "Sin fecha",
      })),
      accion: { label: "Ver controles de salud", tab: "salud" },
    });
  }

  // 8. SOFÍA · Revisión de contratos / servicios activos
  const contratosActivos = (contratos || []).filter((c) => c.estado !== "Cancelado");
  if (contratosActivos.length > 0) {
    const totalContratos = contratosActivos.reduce((s, c) => s + (Number(c.monto) || 0), 0);
    items.push({
      id: `sofia-servicios-${mesKey}`,
      agenteId: "asistente-personal",
      tema: "Servicios",
      cadencia: "Este mes",
      prioridad: 60,
      titulo: `${contratosActivos.length} servicios activos bajo seguimiento`,
      cuerpo:
        "Mantengo vigilados tus contratos y servicios del hogar para que no se te pase ninguna fecha de corte.",
      metricas: [
        { label: "Servicios", value: String(contratosActivos.length), tone: "ink" },
        ...(totalContratos > 0
          ? [{ label: "Estimado mensual", value: formatMoney(totalContratos), tone: "ink" }]
          : []),
      ],
      accion: { label: "Revisar contratos", tab: "contratos" },
    });
  }

  // 9. MATEO (Propietario) · Reposición de despensa y catálogo
  if (isOwner && (products || []).length > 0) {
    const bajos = (products || []).filter((p) => {
      const stock = Number(p.stock ?? p.cantidad ?? 0);
      const min = Number(p.minStock ?? p.stockMinimo ?? 1);
      return Number.isFinite(stock) && stock <= min;
    });

    items.push({
      id: `mateo-despensa-${hoyStr}`,
      agenteId: "compras",
      tema: "Despensa y compras",
      cadencia: "Hoy",
      prioridad: bajos.length > 0 ? 82 : 58,
      titulo:
        bajos.length > 0
          ? `${bajos.length} ${bajos.length === 1 ? "producto listo" : "productos listos"} para reponer`
          : `Tu catálogo de ${products.length} productos está al día`,
      cuerpo:
        bajos.length > 0
          ? "Detecté artículos con inventario bajo o por reponer. Puedes agregarlos a tu próxima orden de supermercado."
          : "No hay artículos urgentes por reponer ahora mismo. Puedes consultar precios o planificar tu próxima compra cuando quieras.",
      lista: bajos.slice(0, 3).map((p) => ({
        texto: p.name || p.nombre || "Producto",
        detalle: `Stock: ${Number(p.stock ?? p.cantidad ?? 0)}`,
      })),
      accion: { label: "Abrir tienda", tab: "compras" },
    });
  }

  // Fallback constructivo si la cuenta es completamente nueva
  if (items.length === 0) {
    items.push({
      id: `sofia-bienvenida-${hoyStr}`,
      agenteId: "asistente-personal",
      tema: "Bienvenida",
      cadencia: "Hoy",
      prioridad: 90,
      titulo: "Tu equipo de agentes está listo para acompañarte",
      cuerpo:
        "A medida que registres tus ingresos, presupuesto, gastos o hábitos, Sofía y Lucas publicarán aquí resúmenes breves y alertas accionables.",
      accion: { label: "Configurar presupuesto", tab: "presupuesto-mensual" },
    });
  }

  return items.sort((a, b) => b.prioridad - a.prioridad);
}
