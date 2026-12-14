import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, Check, X, Landmark, Wallet, Banknote, CreditCard, ArrowLeftRight, HelpCircle, Briefcase, Mail, Send, Trash2, ChevronDown, ChevronUp, BarChart3, Copy, RotateCcw, Calendar, Clock, MapPin, Gift, PiggyBank, CheckCircle2, Plus, Snowflake, Flame, AlertTriangle } from "lucide-react";
import ModalEnviarReporteEmail from "./ModalEnviarReporteEmail.jsx";
import { ModalSegmentadorExtraordinario } from "./SegmentadorExtraordinario.jsx";
import { generarItemsPeriodo, generarPlanChecklistPeriodo } from "../lib/generadorChecklistItems";
import { watchChecklistPeriodo, setChecklistItem, setChecklistDeudaHabilitada, addMovimiento, ejecutarAsignacionExtraordinaria, setPrestamoQuincenaOverride, quitarPrestamoQuincenaOverride, setPrestamoCuotaPersonalizadaFechaOverride, quitarPrestamoCuotaPersonalizadaFechaOverride, watchPagoRapido, setPresupuestoCelda, setPresupuestoCeldaCompartida, watchTransferenciasPresupuesto, moverGastoQuincena, revertirMoverGastoQuincena, updateCategoriaGasto, addCategoriaGasto, watchWhatsappNotifConfig, watchPresupuestoAnual, watchPresupuestoCompartido, watchEstadoPresupuestoCompartido, updateEvento, updateEventoEstado, activarEstrategiaDeudas } from "../lib/db";
import { abrirNotificacionWhatsapp } from "../lib/whatsappNotif";
import { WhatsAppIcon } from "./WhatsAppIcon.jsx";
import { lanzarCoheteHaciaPuntos } from "../lib/coheteVolando";
import { calcularResumenQuincena } from "../lib/quincenaResumen";
import { ingresoMensualNeto } from "../lib/deduccionesLey";
import { periodoActualConfigurado, periodoAdyacenteConfigurado, rangoFechasQuincenaConfigurado, clasificarFecha } from "../lib/quincenaConfig";
import { consumoPresupuesto } from "../lib/presupuestoConsumo";
import { confirm } from "../lib/confirm";
import { GASTO_CATS_FIJO } from "../lib/categorias";
import { evaluarCuentasParaPago, calcularSaldoPendientePrestamo } from "../lib/cuentasSaldo";
import { pagadoDePrestamo, tituloPrestamo } from "../lib/endeudamiento";
import { construirEventosExtraordinariosAnual, resumirAsignacionesEvento } from "../lib/presupuestoIngreso";

const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const METODOS = ["Efectivo", "Transferencia", "Tarjeta", "Descuento Nómina", "Otro"];
const METODO_ICONS = { Efectivo: Banknote, Transferencia: ArrowLeftRight, Tarjeta: CreditCard, "Descuento Nómina": Briefcase, Otro: HelpCircle, "Sin definir": HelpCircle };

function formatMoney(n) {
  const v = Number.isFinite(n) ? n : 0;
  return "$" + v.toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fechaCuotaEnMes(year, month, day) {
  const ultimoDia = new Date(year, month, 0).getDate();
  const dia = Math.min(Math.max(Number(day) || 1, 1), ultimoDia);
  return `${year}-${String(month).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
}

function formatoFechaCuota(fecha) {
  if (!fecha) return "";
  const [year, month, day] = fecha.split("-");
  return `${day}/${month}/${year}`;
}

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

const MES_NOMBRES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

function celdaPrestamo(prestamo, year, mes) {
  if (!prestamo.fechaInicio || !prestamo.cuota) return { activo: false, quincena: null };
  const [sy, sm, sd] = prestamo.fechaInicio.split("-").map(Number);
  if (!sy || !sm) return { activo: false, quincena: null };
  const mesesTotales = prestamo.plazoUnidad === "años" ? (prestamo.plazo || 0) * 12 : prestamo.plazo || 0;
  if (!mesesTotales) return { activo: false, quincena: null };
  const offset = (year - sy) * 12 + (mes - sm);
  const activo = offset >= 0 && offset < mesesTotales;
  const quincena = sd && sd >= 15 ? "Q2" : "Q1";
  return { activo, quincena };
}

function periodoActual(diasCobro) {
  return periodoActualConfigurado(diasCobro);
}

function periodoAdyacente(periodo, dir) {
  let { year, month, quincena } = periodo;
  if (dir > 0) {
    if (quincena === "Q1") return { year, month, quincena: "Q2" };
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
    return { year, month, quincena: "Q1" };
  } else {
    if (quincena === "Q2") return { year, month, quincena: "Q1" };
    month -= 1;
    if (month < 1) {
      month = 12;
      year -= 1;
    }
    return { year, month, quincena: "Q2" };
  }
}

export default function ChecklistPagos({
  categoriasGasto,
  presupuesto,
  prestamos,
  tarjetas,
  contratos = [],
  eventos = [],
  presupuestoYear,
  periodoInicial,
  onConsumePeriodoInicial,
  fuentesIngreso,
  ingresosPuntuales = [],
  vacaciones = [],
  metasAhorro = [],
  asignacionesExtraordinarias = [],
  diasCobro,
  movimientos,
  estrategiaDeudas,
  tipoCambio,
  onOpenPrestamo,
  onNavigate,
  userEmail,
  entidades = [],
  cuentas = [],
}) {
  const [periodo, setPeriodo] = useState(() => periodoInicial || periodoActual(diasCobro));
  const [checklist, setChecklist] = useState({});
  const [overridesLocales, setOverridesLocales] = useState({});
  const [whatsappConfig, setWhatsappConfig] = useState({ activo: true });
  const [whatsappToast, setWhatsappToast] = useState(null);

  const guardarOverrideLocal = (prestamoId, tipo, origenKey, valor) => {
    setOverridesLocales((actuales) => ({
      ...actuales,
      [prestamoId]: {
        ...actuales[prestamoId],
        [tipo]: { ...actuales[prestamoId]?.[tipo], [origenKey]: valor },
      },
    }));
  };

  // Cuando llegamos aquí desde la notificación de "día de cobro", saltamos directo
  // a la quincena que corresponde pagar (Q1 del mes siguiente si el cobro es a fin
  // de mes, o Q2 del mismo mes si el cobro es a mitad de mes). Una vez aplicado, se
  // limpia para que una visita normal (desde el menú) no quede "pegada" a esa quincena.
  useEffect(() => {
    if (periodoInicial) {
      setPeriodo(periodoInicial);
      if (onConsumePeriodoInicial) onConsumePeriodoInicial();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [periodoInicial]);

  const periodoKey = `${periodo.year}-${periodo.month}-${periodo.quincena}`;

  useEffect(() => {
    const unsub = watchChecklistPeriodo(periodoKey, setChecklist, () => {});
    return () => unsub();
  }, [periodoKey]);

  // Sincronización en tiempo real del presupuesto para el año del período activo
  const [presupuestoYearLive, setPresupuestoYearLive] = useState(null);
  const [infoCompartido, setInfoCompartido] = useState(null);
  const [presupuestoCompartido, setPresupuestoCompartido] = useState(null);

  useEffect(() => {
    const unsub = watchPresupuestoAnual(
      periodo.year,
      (data) => setPresupuestoYearLive(data || {}),
      () => setPresupuestoYearLive({})
    );
    return () => unsub && unsub();
  }, [periodo.year]);

  useEffect(() => {
    if (!userEmail) return;
    const unsub = watchEstadoPresupuestoCompartido({ email: userEmail }, (info) => {
      setInfoCompartido(info);
    });
    return () => unsub && unsub();
  }, [userEmail]);

  useEffect(() => {
    if (!infoCompartido?.tieneAcceso || !infoCompartido?.titularEmail) {
      setPresupuestoCompartido(null);
      return;
    }
    const unsub = watchPresupuestoCompartido(
      periodo.year,
      infoCompartido.titularEmail,
      infoCompartido.titularUid,
      setPresupuestoCompartido
    );
    return () => unsub && unsub();
  }, [infoCompartido?.tieneAcceso, infoCompartido?.titularEmail, infoCompartido?.titularUid, periodo.year]);

  const presupuestoEfectivo = useMemo(() => {
    const base = (presupuestoYearLive && Object.keys(presupuestoYearLive).length > 0)
      ? presupuestoYearLive
      : (periodo.year === presupuestoYear && presupuesto ? presupuesto : {});
    if (infoCompartido?.tieneAcceso && presupuestoCompartido && Object.keys(presupuestoCompartido).length > 0) {
      return { ...base, ...presupuestoCompartido };
    }
    return base;
  }, [presupuestoYearLive, periodo.year, presupuestoYear, presupuesto, infoCompartido?.tieneAcceso, presupuestoCompartido]);

  const presupuestoDisponible =
    Boolean(presupuestoEfectivo && Object.keys(presupuestoEfectivo).length > 0) ||
    periodo.year === presupuestoYear;

  const [pagoRapido, setPagoRapido] = useState({});

  useEffect(() => {
    const unsub = watchPagoRapido(setPagoRapido, () => setPagoRapido({}));
    return () => unsub && unsub();
  }, []);

  useEffect(() => {
    const unsub = watchWhatsappNotifConfig(setWhatsappConfig, () => {});
    return () => unsub && unsub();
  }, []);

  const { items, planEstrategia } = useMemo(() => {
    return generarPlanChecklistPeriodo({
      periodo,
      categoriasGasto,
      presupuesto: presupuestoEfectivo,
      prestamos,
      tarjetas,
      contratos,
      eventos,
      presupuestoYear: periodo.year,
      movimientos,
      estrategiaDeudas,
      tipoCambio,
      pagoRapido,
      fuentesIngreso,
      ingresosPuntuales,
      vacaciones,
      asignacionesExtraordinarias,
      checklist,
      overridesLocales,
      diasCobro,
    });
  }, [categoriasGasto, presupuestoEfectivo, prestamos, tarjetas, contratos, eventos, periodo, movimientos, diasCobro, estrategiaDeudas, tipoCambio, pagoRapido, fuentesIngreso, ingresosPuntuales, vacaciones, asignacionesExtraordinarias, checklist, overridesLocales]);

  // Ítems presupuestados en la otra quincena del mismo mes (para aviso rápido y navegación)
  const otraQuincena = periodo.quincena === "Q1" ? "Q2" : "Q1";
  const itemsOtraQuincena = useMemo(() => {
    return generarItemsPeriodo({
      periodo: { ...periodo, quincena: otraQuincena },
      categoriasGasto,
      presupuesto: presupuestoEfectivo,
      prestamos,
      tarjetas,
      contratos,
      eventos,
      presupuestoYear: periodo.year,
      movimientos,
      estrategiaDeudas,
      tipoCambio,
      pagoRapido,
      fuentesIngreso,
      ingresosPuntuales,
      vacaciones,
      asignacionesExtraordinarias,
      checklist,
      overridesLocales,
      diasCobro,
    });
  }, [periodo, otraQuincena, categoriasGasto, presupuestoEfectivo, prestamos, tarjetas, contratos, eventos, movimientos, diasCobro, estrategiaDeudas, tipoCambio, pagoRapido, fuentesIngreso, ingresosPuntuales, vacaciones, asignacionesExtraordinarias, checklist, overridesLocales]);

  const esItemPagado = (it) => {
    if (it.bloqueadoPagado) return true;
    const saved = checklist?.items?.[it.key]?.pagado;
    return saved !== undefined ? Boolean(saved) : Boolean(it.completadoEnCalendario);
  };

  const totales = useMemo(() => {
    let total = 0;
    let pagado = 0;
    for (const it of items) {
      total += it.monto;
      if (esItemPagado(it)) pagado += it.monto;
    }
    return { total, pagado, pendiente: total - pagado };
  }, [items, checklist]);

  const resumenPorMetodo = useMemo(() => {
    const map = {};
    for (const it of items) {
      if (it.bloqueadoPagado) continue;
      const estado = checklist?.items?.[it.key] || {};
      if (esItemPagado(it)) continue;
      const metodo = estado.metodoPago || it.metodoDefault || "Sin definir";
      map[metodo] = (map[metodo] || 0) + it.monto;
    }
    return Object.entries(map).sort((a, b) => b[1] - a[1]);
  }, [items, checklist]);

  const [confirmandoKey, setConfirmandoKey] = useState(null);
  const [showEmailModal, setShowEmailModal] = useState(false);
  const [editandoMontoKey, setEditandoMontoKey] = useState(null);
  const [montoEditado, setMontoEditado] = useState("");
  const [modoSeleccion, setModoSeleccion] = useState(false);
  const [seleccionados, setSeleccionados] = useState(() => new Set());
  const [confirmandoLote, setConfirmandoLote] = useState(false);
  const [moviendoKey, setMoviendoKey] = useState(null);
  const [moviendoAbiertoKey, setMoviendoAbiertoKey] = useState(null);
  const [destinoFecha, setDestinoFecha] = useState("");
  const [resumenAbierto, setResumenAbierto] = useState(false);
  const [modalTransferencia, setModalTransferencia] = useState(null);
  const [copiadoCampo, setCopiadoCampo] = useState(null);
  const [segmentadorAbiertoKey, setSegmentadorAbiertoKey] = useState(null);
  const [modalEjecutarAsig, setModalEjecutarAsig] = useState(null);
  const [ejecutandoAsigSaving, setEjecutandoAsigSaving] = useState(false);
  const [planDeudasExpandido, setPlanDeudasExpandido] = useState(true);
  const [activandoEstrategiaChecklist, setActivandoEstrategiaChecklist] = useState(false);

  const obtenerAtajosMontoItem = (it) => {
    const presupuestado = Math.round((Number(it.montoPresupuestado ?? it.monto) || 0) * 100) / 100;
    if (it.esTarjeta) {
      const tarjeta = (tarjetas || []).find((t) => t.id === it.tarjetaId);
      const factorCambio = Number(tipoCambio) > 0 ? Number(tipoCambio) : 60.3;
      const esUSD = it.monedaOriginal === "USD";
      const minimoRaw = esUSD ? (Number(tarjeta?.pagoMinimoUSD) || 0) * factorCambio : Number(tarjeta?.pagoMinimo) || 0;
      const totalRaw = esUSD ? (Number(tarjeta?.saldoActualUSD) || 0) * factorCambio : Number(tarjeta?.saldoActual) || 0;
      return {
        minimo: Math.round(Math.max(minimoRaw, 0) * 100) / 100,
        total: Math.round(Math.max(totalRaw, 0) * 100) / 100,
        cuota: null,
        presupuestado,
      };
    }
    if (it.esPrestamo) {
      const prestamo = it.prestamo || (prestamos || []).find((p) => p.id === it.prestamoId);
      const pagado = prestamo ? pagadoDePrestamo(prestamo, movimientos) : 0;
      const saldoRaw = prestamo ? calcularSaldoPendientePrestamo(prestamo, pagado) : Number(it.saldoDeudaRD) || 0;
      let cuotaRaw = 0;
      if (it.esCuotaDividida && prestamo) {
        const q1 = prestamo.cuotaQ1 != null ? Number(prestamo.cuotaQ1) : Math.round((Number(prestamo.cuota) || 0) / 2);
        const q2 = prestamo.cuotaQ2 != null ? Number(prestamo.cuotaQ2) : (Number(prestamo.cuota) || 0) - q1;
        cuotaRaw = it.quincenaParte === "Q1" ? q1 : q2;
      } else if (Number(prestamo?.cuota) > 0) {
        cuotaRaw = Number(prestamo.cuota);
      } else if (Number(it.montoBaseEstrategia) > 0) {
        cuotaRaw = Number(it.montoBaseEstrategia);
      } else {
        cuotaRaw = presupuestado;
      }
      const cuota = Math.round(Math.max(cuotaRaw, 0) * 100) / 100;
      return {
        minimo: cuota,
        cuota,
        total: Math.round(Math.max(saldoRaw, 0) * 100) / 100,
        presupuestado,
      };
    }
    return {
      minimo: presupuestado,
      cuota: null,
      total: null,
      presupuestado,
    };
  };

  const resolverAtajoMontoTexto = (texto, it) => {
    const raw = String(texto || "").trim();
    if (!raw) return null;
    let cmd = null;
    if (/^[a-zA-ZáéíóúÁÉÍÓÚ]+$/.test(raw)) {
      cmd = raw.toLowerCase();
    } else {
      const mEnd = raw.match(/([a-zA-Z]+)$/);
      const mStart = raw.match(/^([a-zA-Z])[\d.,\s]+$/);
      if (mEnd) cmd = mEnd[1].toLowerCase();
      else if (mStart) cmd = mStart[1].toLowerCase();
    }
    if (!cmd) return null;
    const atajos = obtenerAtajosMontoItem(it);
    if (cmd === "m" || cmd === "min" || cmd === "minimo" || cmd === "mínimo") {
      if (atajos.minimo != null) return { tipo: "valor", valor: atajos.minimo };
    }
    if (cmd === "c" || cmd === "cuota") {
      if (atajos.cuota != null) return { tipo: "valor", valor: atajos.cuota };
      if (atajos.minimo != null) return { tipo: "valor", valor: atajos.minimo };
    }
    if (cmd === "t" || cmd === "tot" || cmd === "total" || cmd === "s" || cmd === "saldo") {
      if (atajos.total != null) return { tipo: "valor", valor: atajos.total };
    }
    if (cmd === "p" || cmd === "presup" || cmd === "b" || cmd === "base") {
      return { tipo: "valor", valor: atajos.presupuestado };
    }
    if (cmd === "r" || cmd === "reset" || cmd === "auto") {
      return { tipo: "reset", valor: atajos.presupuestado };
    }
    return null;
  };

  const guardarMontoEditadoItem = async (it, overrideTexto = montoEditado, forzarReset = false) => {
    const actual = checklist?.items?.[it.key] || {};
    if (forzarReset) {
      await setChecklistItem(periodoKey, it.key, { ...actual, montoOverride: null });
      setEditandoMontoKey(null);
      return;
    }
    const atajo = resolverAtajoMontoTexto(overrideTexto, it);
    if (atajo?.tipo === "reset") {
      await setChecklistItem(periodoKey, it.key, { ...actual, montoOverride: null });
      setEditandoMontoKey(null);
      return;
    }
    const limpio = String(overrideTexto ?? "").replace(/,/g, "").trim();
    const nuevoMonto =
      atajo?.tipo === "valor"
        ? atajo.valor
        : Number.isFinite(Number(limpio))
        ? Math.max(Number(limpio), 0)
        : 0;
    await setChecklistItem(periodoKey, it.key, { ...actual, montoOverride: nuevoMonto });
    if (it.esEvento && it.eventoId) {
      await updateEvento(it.eventoId, { montoEstimado: nuevoMonto });
    }
    setEditandoMontoKey(null);
  };

  const toggleDeudaHabilitadaChecklist = async (deudaId, habilitadaActualmente, yaPagada) => {
    if (!deudaId || yaPagada) return;
    const nuevoHabilitada = !habilitadaActualmente;
    setChecklist((prev) => ({
      ...(prev || {}),
      deudasDeshabilitadas: {
        ...(prev?.deudasDeshabilitadas || {}),
        [deudaId]: !nuevoHabilitada,
      },
    }));
    try {
      await setChecklistDeudaHabilitada(periodoKey, deudaId, nuevoHabilitada);
    } catch (err) {
      console.error("Error al actualizar estado de deuda en quincena:", err);
      setChecklist((prev) => ({
        ...(prev || {}),
        deudasDeshabilitadas: {
          ...(prev?.deudasDeshabilitadas || {}),
          [deudaId]: habilitadaActualmente ? false : true,
        },
      }));
    }
  };

  const planExtraordinarioQuincena = useMemo(() => {
    const { eventos } = construirEventosExtraordinariosAnual({
      fuentesIngreso,
      ingresosPuntuales,
      vacaciones,
      year: periodo.year,
      diasCobro,
    });
    const eventosPeriodo = eventos.filter((ev) => ev.periodoKey === periodoKey);
    const asigsSueltas = (asignacionesExtraordinarias || []).filter(
      (a) => a.periodoKey === periodoKey && !eventosPeriodo.some((ev) => ev.eventoKey === a.eventoKey)
    );
    const lista = eventosPeriodo.map((ev) => ({
      evento: ev,
      resumen: resumirAsignacionesEvento(asignacionesExtraordinarias, ev),
    }));
    if (asigsSueltas.length > 0) {
      const evFallback = {
        eventoKey: `quincena-${periodoKey}`,
        tipo: "Ingreso extraordinario",
        titulo: asigsSueltas[0].eventoTitulo || "Apartados planificados",
        subtitulo: `${MESES[periodo.month - 1]} ${periodo.quincena}`,
        year: periodo.year,
        fecha: asigsSueltas[0].fechaEvento || "",
        fechaEtiqueta: asigsSueltas[0].fechaEtiqueta || `${MESES[periodo.month - 1]} ${periodo.quincena}`,
        quincena: `${periodo.month}-${periodo.quincena}`,
        periodoKey,
        montoExtraordinario: asigsSueltas.reduce((s, a) => s + (Number(a.montoDOP) || 0), 0),
        salarioNormalEnQuincena: 0,
        totalEnQuincena: asigsSueltas.reduce((s, a) => s + (Number(a.montoDOP) || 0), 0),
      };
      lista.push({
        evento: evFallback,
        resumen: {
          baseTotal: evFallback.montoExtraordinario,
          totalAsignado: evFallback.montoExtraordinario,
          totalEjecutado: asigsSueltas.filter((a) => a.ejecutada).reduce((s, a) => s + (Number(a.montoDOP) || 0), 0),
          totalPendiente: asigsSueltas.filter((a) => !a.ejecutada).reduce((s, a) => s + (Number(a.montoDOP) || 0), 0),
          disponibleLibre: 0,
          excedido: 0,
          porcentajeTotal: 100,
          items: asigsSueltas,
        },
      });
    }
    return lista;
  }, [fuentesIngreso, ingresosPuntuales, vacaciones, periodo, diasCobro, periodoKey, asignacionesExtraordinarias]);

  const ejecutarAsigFinal = async (asig, cuentaOrigen) => {
    setEjecutandoAsigSaving(true);
    try {
      const cuentaDestino = asig.subdestinoCuentaId
        ? (cuentas || []).find((c) => c.id === asig.subdestinoCuentaId) || null
        : null;
      await ejecutarAsignacionExtraordinaria(asig, {
        cuentaOrigen,
        cuentaDestino,
        fecha: todayStr(),
      });
      if (asig.destinoTipo === "tarjeta" || asig.destinoTipo === "prestamo") {
        lanzarCoheteHaciaPuntos(undefined, undefined, {
          puntos: Math.round((Number(asig.montoDOP) || 0) * 0.05),
        });
      }
      setModalEjecutarAsig(null);
    } finally {
      setEjecutandoAsigSaving(false);
    }
  };

  const iniciarEjecutarAsignacion = async (asig) => {
    if ((cuentas || []).length > 0) {
      const evalC = evaluarCuentasParaPago(
        cuentas,
        movimientos,
        Number(asig.montoDOP) || 0,
        { entidadPreferidaId: asig.entidadId || null },
        prestamos
      );
      setModalEjecutarAsig({
        asig,
        cuentaOrigenId: evalC.cuentaSugeridaId || "__SIN_CUENTA__",
      });
      return;
    }
    const ok = await confirm(
      `¿Confirmar "${asig.destinoNombre}" por ${
        asig.moneda === "USD" ? `US$${Number(asig.montoOriginal).toFixed(2)}` : formatMoney(asig.montoDOP)
      }? Se registrará en Movimientos.`,
      { confirmLabel: "Confirmar", danger: false }
    );
    if (!ok) return;
    await ejecutarAsigFinal(asig, null);
  };

  // Bloquear el scroll del fondo y de la pantalla mientras el messagebox de pago/transferencia esté abierto
  useEffect(() => {
    if (modalTransferencia) {
      const prevOverflow = document.body.style.overflow;
      const prevOverscroll = document.body.style.overscrollBehavior;
      const prevTouchAction = document.body.style.touchAction;
      document.body.style.overflow = "hidden";
      document.body.style.overscrollBehavior = "none";
      document.body.style.touchAction = "none";
      return () => {
        document.body.style.overflow = prevOverflow;
        document.body.style.overscrollBehavior = prevOverscroll;
        document.body.style.touchAction = prevTouchAction;
      };
    }
  }, [modalTransferencia]);

  const copiarTexto = async (texto, campo) => {
    if (!texto) return;
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(texto);
      } else {
        const textarea = document.createElement("textarea");
        textarea.value = texto;
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand("copy");
        document.body.removeChild(textarea);
      }
      setCopiadoCampo(campo);
      setTimeout(() => setCopiadoCampo(null), 2000);
    } catch (e) {
      console.error("Error al copiar texto:", e);
    }
  };

  const [transferenciasPresupuesto, setTransferenciasPresupuesto] = useState([]);
  useEffect(() => {
    const unsub = watchTransferenciasPresupuesto(
      (list) => setTransferenciasPresupuesto(Array.isArray(list) ? list : []),
      () => setTransferenciasPresupuesto([])
    );
    return () => unsub && unsub();
  }, []);

  const siguienteQuincena = useMemo(() => {
    return periodoAdyacenteConfigurado(periodo, diasCobro, 1);
  }, [periodo, diasCobro]);

  const opcionesQuincenasFuturas = useMemo(() => {
    const res = [];
    let cur = { year: periodo.year, month: periodo.month, quincena: periodo.quincena };
    for (let i = 0; i < 8; i++) {
      cur = periodoAdyacenteConfigurado(cur, diasCobro, 1);
      const rango = rangoFechasQuincenaConfigurado(cur.year, cur.month, cur.quincena, diasCobro);
      let rangoTexto = "";
      if (rango?.fechaInicio && rango?.fechaFin) {
        const [, mI, dI] = rango.fechaInicio.split("-");
        const [, mF, dF] = rango.fechaFin.split("-");
        const mesI = MESES[Number(mI) - 1]?.slice(0, 3).toLowerCase();
        const mesF = MESES[Number(mF) - 1]?.slice(0, 3).toLowerCase();
        rangoTexto = mI === mF ? `(${dI} al ${dF} de ${mesF})` : `(${dI} ${mesI} al ${dF} ${mesF})`;
      }
      const quincenaLabel = cur.quincena === "Q1" ? "1ra" : cur.quincena === "Q2" ? "2da" : `${cur.quincena.replace("Q", "")}ta`;
      res.push({
        ...cur,
        label: `${quincenaLabel} quincena de ${MESES[cur.month - 1]} ${cur.year} ${rangoTexto}`.trim(),
      });
    }
    return res;
  }, [periodo, diasCobro]);

  const transferenciasDesdePeriodo = useMemo(() => {
    return (transferenciasPresupuesto || []).filter(
      (t) =>
        t?.origen?.year === periodo.year &&
        t?.origen?.month === periodo.month &&
        t?.origen?.quincena === periodo.quincena
    );
  }, [transferenciasPresupuesto, periodo]);

  const transferenciasHaciaPeriodo = useMemo(() => {
    return (transferenciasPresupuesto || []).filter(
      (t) =>
        t?.destino?.year === periodo.year &&
        t?.destino?.month === periodo.month &&
        t?.destino?.quincena === periodo.quincena
    );
  }, [transferenciasPresupuesto, periodo]);

  const itemsEliminados = useMemo(() => {
    const listElim = [];
    const keysVistas = new Set();
    for (const [k, v] of Object.entries(checklist?.items || {})) {
      if (v?.eliminado) {
        const identificador = (v.nombre || k).trim().toLowerCase();
        if (keysVistas.has(identificador)) continue;
        keysVistas.add(identificador);
        listElim.push({ key: k, ...v });
      }
    }
    return listElim;
  }, [checklist]);

  const [moviendoGastoKey, setMoviendoGastoKey] = useState(null);
  const [moviendoGastoTarget, setMoviendoGastoTarget] = useState(null);
  const [moviendoGastoMonto, setMoviendoGastoMonto] = useState("");
  const [moviendoGastoCargando, setMoviendoGastoCargando] = useState(false);
  const [eliminandoGastoKey, setEliminandoGastoKey] = useState(null);

  const abrirMoverGasto = (it) => {
    setMoviendoAbiertoKey(null);
    setMoviendoGastoKey(it.key);
    setMoviendoGastoMonto(String(it.monto || ""));
    setMoviendoGastoTarget(siguienteQuincena);
  };

  const confirmarMoverGasto = async (it) => {
    const montoNum = Number(moviendoGastoMonto) || Number(it.monto) || 0;
    if (montoNum <= 0) return;
    setMoviendoGastoCargando(true);
    try {
      const target = moviendoGastoTarget || siguienteQuincena;
      await moverGastoQuincena({
        categoria: it.nombre,
        monto: montoNum,
        origen: { year: periodo.year, month: periodo.month, quincena: periodo.quincena },
        destino: { year: target.year, month: target.month, quincena: target.quincena },
        motivo: `Pasado de ${periodo.quincena === "Q1" ? "1ra" : "2da"} quincena a ${target.quincena === "Q1" ? "1ra" : "2da"} quincena`,
      });
      setMoviendoGastoKey(null);
    } catch (err) {
      console.error("Error al pasar gasto a siguiente quincena:", err);
    } finally {
      setMoviendoGastoCargando(false);
    }
  };

  const eliminarGastoQuincena = async (it) => {
    if (!it || it.esPrestamo || it.esTarjeta) return;
    const nombre = it.nombre || it.key;
    const quincenaLabel = periodo.quincena === "Q1" ? "1ra" : "2da";
    const periodoTxt = `${quincenaLabel} quincena de ${MESES[periodo.month - 1]} ${periodo.year}`;

    const ok = await confirm(
      `¿Estás seguro de eliminar el monto presupuestado de ${formatMoney(it.monto)} para "${nombre}" en la ${periodoTxt}? El monto quedará en $0 en esta quincena.`,
      { confirmLabel: "Eliminar", danger: true }
    );
    if (!ok) return;

    setEliminandoGastoKey(it.key);

    // 1. Inmediatamente actualizar el estado local del checklist para feedback visual instantáneo
    setChecklist((prev) => {
      const itemsActuales = { ...(prev?.items || {}) };
      itemsActuales[it.key] = {
        ...(itemsActuales[it.key] || {}),
        eliminado: true,
        pagado: false,
        montoOverride: null,
        montoEliminado: it.monto,
        nombre: it.nombre,
        categoriaPresupuestoKey: it.categoriaPresupuestoKey || it.nombre || it.key,
      };
      if (it.nombre && it.nombre !== it.key) {
        itemsActuales[it.nombre] = {
          ...(itemsActuales[it.nombre] || {}),
          eliminado: true,
          pagado: false,
          montoOverride: null,
          montoEliminado: it.monto,
        };
      }
      return { ...prev, items: itemsActuales };
    });

    try {
      // 2. Persistir en Firestore que este ítem está eliminado de esta quincena
      await setChecklistItem(periodoKey, it.key, {
        pagado: false,
        montoOverride: null,
        eliminado: true,
        montoEliminado: it.monto,
        nombre: it.nombre,
        categoriaPresupuestoKey: it.categoriaPresupuestoKey || it.nombre || it.key,
      });
      if (it.nombre && it.nombre !== it.key) {
        try {
          await setChecklistItem(periodoKey, it.nombre, {
            pagado: false,
            montoOverride: null,
            eliminado: true,
            montoEliminado: it.monto,
          });
        } catch {}
      }

      // 3. Si es un rubro de presupuesto (no contrato ni evento de calendario), poner en 0 en todas las fuentes
      if (!it.esContrato && !it.esEvento) {
        const lowerTarget = (nombre || "").trim().toLowerCase();
        const keysToZero = new Set([nombre, it.key, it.categoriaPresupuestoKey].filter(Boolean));

        if (presupuestoEfectivo) {
          for (const k of Object.keys(presupuestoEfectivo)) {
            if (k && k.trim().toLowerCase() === lowerTarget) {
              keysToZero.add(k);
            }
          }
        }

        // Poner en 0 localmente en presupuestoYearLive para que se refleje sin lag
        setPresupuestoYearLive((prev) => {
          if (!prev) return prev;
          const copy = { ...prev };
          for (const k of keysToZero) {
            if (copy[k]) {
              copy[k] = {
                ...copy[k],
                [String(periodo.month)]: {
                  ...(copy[k]?.[String(periodo.month)] || {}),
                  [periodo.quincena]: 0,
                },
              };
            }
          }
          return copy;
        });

        // Poner en 0 en Firestore en cada key correspondiente
        for (const k of keysToZero) {
          try {
            await setPresupuestoCelda(periodo.year, k, periodo.month, periodo.quincena, 0);
          } catch (e) {
            console.warn("Error en setPresupuestoCelda:", e);
          }

          if (infoCompartido?.tieneAcceso && infoCompartido?.titularEmail) {
            try {
              await setPresupuestoCeldaCompartida(
                periodo.year,
                k,
                periodo.month,
                periodo.quincena,
                0,
                infoCompartido.titularEmail,
                infoCompartido.titularUid
              );
            } catch (e) {
              console.warn("Error en setPresupuestoCeldaCompartida:", e);
            }
          }
        }
      }

      // 4. Si había transferencias pendientes hacia este gasto en este periodo, limpiarlas
      const transferenciasEsteGasto = (transferenciasPresupuesto || []).filter(
        (t) =>
          t.categoria === nombre &&
          t?.destino?.year === periodo.year &&
          t?.destino?.month === periodo.month &&
          t?.destino?.quincena === periodo.quincena
      );
      for (const tr of transferenciasEsteGasto) {
        try {
          await revertirMoverGastoQuincena(tr);
        } catch {}
      }

      if (moviendoGastoKey === it.key) {
        setMoviendoGastoKey(null);
      }
    } catch (err) {
      console.error("Error al eliminar gasto de la quincena:", err);
    } finally {
      setEliminandoGastoKey(null);
    }
  };

  const restaurarGastoQuincena = async (key, itElim) => {
    // 1. Quitar marca de eliminado en local
    setChecklist((prev) => {
      const copy = { ...(prev?.items || {}) };
      if (copy[key]) {
        copy[key] = { ...copy[key], eliminado: false };
      }
      if (itElim?.nombre && copy[itElim.nombre]) {
        copy[itElim.nombre] = { ...copy[itElim.nombre], eliminado: false };
      }
      return { ...prev, items: copy };
    });

    try {
      // 2. Persistir en Firestore
      await setChecklistItem(periodoKey, key, { eliminado: false });
      if (itElim?.nombre && itElim.nombre !== key) {
        try {
          await setChecklistItem(periodoKey, itElim.nombre, { eliminado: false });
        } catch {}
      }

      // 3. Si era gasto de presupuesto y tiene monto anterior, restaurar monto
      const montoARestaurar = Number(itElim?.montoEliminado) || 0;
      if (montoARestaurar > 0 && !key.startsWith("contrato-") && !key.startsWith("evento-")) {
        const catKey = itElim?.categoriaPresupuestoKey || itElim?.nombre || key;
        await setPresupuestoCelda(periodo.year, catKey, periodo.month, periodo.quincena, montoARestaurar);
        if (infoCompartido?.tieneAcceso && infoCompartido?.titularEmail) {
          try {
            await setPresupuestoCeldaCompartida(
              periodo.year,
              catKey,
              periodo.month,
              periodo.quincena,
              montoARestaurar,
              infoCompartido.titularEmail,
              infoCompartido.titularUid
            );
          } catch {}
        }
      }
    } catch (err) {
      console.error("Error al restaurar gasto:", err);
    }
  };

  const handleRevertirTransferencia = async (transf) => {
    if (!transf) return;
    setMoviendoGastoCargando(true);
    try {
      await revertirMoverGastoQuincena(transf);
    } catch (err) {
      console.error("Error al revertir gasto transferido:", err);
    } finally {
      setMoviendoGastoCargando(false);
    }
  };

  const renderPanelMoverGasto = (it) => {
    return (
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 8,
          background: "var(--paper)",
          padding: "10px 12px",
          borderRadius: 8,
          border: "1px solid var(--line)",
          width: "100%",
          marginTop: 6,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
          <span style={{ fontSize: 12, fontWeight: 700, color: "var(--ink)" }}>
            Mover "{it.nombre}" a otra quincena
          </span>
          <button
            type="button"
            onClick={() => setMoviendoGastoKey(null)}
            style={{ background: "transparent", border: "none", color: "var(--ink-soft)", cursor: "pointer", padding: 2 }}
          >
            <X size={14} />
          </button>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <label style={{ fontSize: 11, color: "var(--ink-soft)", fontWeight: 500 }}>
            Quincena destino:
          </label>
          <select
            value={`${moviendoGastoTarget?.year}-${moviendoGastoTarget?.month}-${moviendoGastoTarget?.quincena}`}
            onChange={(e) => {
              const [y, m, q] = e.target.value.split("-");
              setMoviendoGastoTarget({ year: Number(y), month: Number(m), quincena: q });
            }}
            style={{
              fontSize: 12,
              padding: "6px 8px",
              border: "1px solid var(--line)",
              borderRadius: 6,
              background: "var(--card)",
              color: "var(--ink)",
              width: "100%",
            }}
          >
            {opcionesQuincenasFuturas.map((op) => (
              <option key={`${op.year}-${op.month}-${op.quincena}`} value={`${op.year}-${op.month}-${op.quincena}`}>
                {op.label}
              </option>
            ))}
          </select>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{ fontSize: 11, color: "var(--ink-soft)", fontWeight: 500 }}>Monto a mover:</span>
            <input
              type="number"
              value={moviendoGastoMonto}
              onChange={(e) => setMoviendoGastoMonto(e.target.value)}
              style={{
                width: 90,
                fontSize: 12,
                padding: "4px 8px",
                border: "1px solid var(--line)",
                borderRadius: 6,
                background: "var(--card)",
                color: "var(--ink)",
              }}
            />
          </div>

          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={() => confirmarMoverGasto(it)}
              disabled={moviendoGastoCargando}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
                fontSize: 11.5,
                padding: "5px 12px",
                background: "var(--sage)",
                color: "#fff",
                border: "none",
                borderRadius: 6,
                cursor: "pointer",
                fontWeight: 600,
              }}
            >
              <ArrowLeftRight size={12} /> {moviendoGastoCargando ? "Moviendo…" : "Confirmar mover"}
            </button>
            <button
              type="button"
              onClick={() => eliminarGastoQuincena(it)}
              disabled={eliminandoGastoKey === it.key}
              title="Eliminar este gasto en vez de moverlo"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
                fontSize: 11.5,
                padding: "5px 10px",
                background: "var(--stamp-bg)",
                color: "var(--stamp)",
                border: "1px solid var(--stamp)",
                borderRadius: 6,
                cursor: eliminandoGastoKey === it.key ? "wait" : "pointer",
                fontWeight: 600,
              }}
            >
              <Trash2 size={12} /> Eliminar
            </button>
            <button
              type="button"
              onClick={() => setMoviendoGastoKey(null)}
              style={{
                fontSize: 11.5,
                padding: "5px 10px",
                background: "transparent",
                color: "var(--ink-soft)",
                border: "1px solid var(--line)",
                borderRadius: 6,
                cursor: "pointer",
              }}
            >
              Cancelar
            </button>
          </div>
        </div>
      </div>
    );
  };

  const abrirMoverQuincena = (it) => {
    setMoviendoGastoKey(null);
    setMoviendoAbiertoKey(it.key);
    if (it.esEvento) {
      setDestinoFecha(it.fechaEvento || todayStr());
      return;
    }
    const nextMonth = periodo.month === 12
      ? { year: periodo.year + 1, month: 1 }
      : { year: periodo.year, month: periodo.month + 1 };
    const diaBase = it.diaCuota || Number(it.fechaCuota?.slice(-2)) || 1;
    setDestinoFecha(fechaCuotaEnMes(nextMonth.year, nextMonth.month, diaBase));
  };

  const confirmarMoverQuincena = async (it) => {
    if (!destinoFecha) return;
    const [destYear, destMonth, destDay] = destinoFecha.split("-").map(Number);
    if (!destYear || !destMonth || !destDay) return;
    setMoviendoKey(it.key);
    try {
      if (it.esEvento) {
        await updateEvento(it.eventoId, { fecha: destinoFecha });
        setMoviendoAbiertoKey(null);
        return;
      }
      if (it.cuotaPersonalizada) {
        guardarOverrideLocal(it.prestamoId, "personalizadas", it.origenKey, destinoFecha);
        try {
          await setPrestamoCuotaPersonalizadaFechaOverride(it.prestamoId, it.origenKey, destinoFecha);
        } catch (error) {
          guardarOverrideLocal(it.prestamoId, "personalizadas", it.origenKey, it.tieneOverride ? it.fechaCuota : null);
          throw error;
        }
      } else {
        const [origenMonth, origenYear] = it.origenKey.split("-").map(Number);
        const destino = {
          year: destYear,
          month: destMonth,
          quincena: destDay >= 15 ? "Q2" : "Q1",
          fecha: destinoFecha,
        };
        guardarOverrideLocal(it.prestamoId, "mensuales", it.origenKey, destino);
        try {
          await setPrestamoQuincenaOverride(it.prestamoId, origenYear, origenMonth, destino);
        } catch (error) {
          const fechaAnterior = it.tieneOverride ? it.fechaCuota : null;
          const [yearAnterior, monthAnterior, dayAnterior] = (fechaAnterior || "").split("-").map(Number);
          const overrideAnterior = fechaAnterior
            ? { year: yearAnterior, month: monthAnterior, quincena: dayAnterior >= 15 ? "Q2" : "Q1", fecha: fechaAnterior }
            : null;
          guardarOverrideLocal(it.prestamoId, "mensuales", it.origenKey, overrideAnterior);
          throw error;
        }
      }
      setMoviendoAbiertoKey(null);
    } finally {
      setMoviendoKey(null);
    }
  };

  const quitarMover = async (it) => {
    setMoviendoKey(it.key);
    try {
      if (it.cuotaPersonalizada) {
        guardarOverrideLocal(it.prestamoId, "personalizadas", it.origenKey, null);
        try {
          await quitarPrestamoCuotaPersonalizadaFechaOverride(it.prestamoId, it.origenKey);
        } catch (error) {
          guardarOverrideLocal(it.prestamoId, "personalizadas", it.origenKey, it.fechaCuota);
          throw error;
        }
      } else {
        const [origMes, origYear] = it.origenKey.split("-").map(Number);
        const overrideAnterior = { year: periodo.year, month: periodo.month, quincena: periodo.quincena, fecha: it.fechaCuota };
        guardarOverrideLocal(it.prestamoId, "mensuales", it.origenKey, null);
        try {
          await quitarPrestamoQuincenaOverride(it.prestamoId, origYear, origMes);
        } catch (error) {
          guardarOverrideLocal(it.prestamoId, "mensuales", it.origenKey, overrideAnterior);
          throw error;
        }
      }
    } finally {
      setMoviendoKey(null);
    }
  };

  const toggleModoChecklist = async (it) => {
    const cat = (categoriasGasto || []).find(
      (c) => (c.nombre || "").trim().toLowerCase() === (it.nombre || "").trim().toLowerCase()
    );
    const nuevoTipo = it.esConsumoGradual ? "pago_unico" : "consumo_gradual";
    try {
      if (cat?.id) {
        await updateCategoriaGasto(cat.id, { tipoGastoChecklist: nuevoTipo });
      } else {
        await addCategoriaGasto({
          nombre: it.nombre,
          clasificacion: it.clasificacion || "Variable",
          metodoPagoDefault: it.metodoDefault || "Efectivo",
          tipoGastoChecklist: nuevoTipo,
        });
      }
    } catch (e) {
      console.error("Error al alternar modo de checklist:", e);
    }
  };

  // Lógica central de registrar un pago ya confirmado: marca el ítem como
  // pagado y crea el movimiento correspondiente. La usan tanto el flujo de
  // un solo ítem como el de confirmación en lote (selección múltiple).
  const confirmarPagoItem = async (it, cuentaOrigen = null) => {
    const actual = checklist?.items?.[it.key] || {};
    const metodoBase = actual.metodoPago || it.metodoDefault || (cuentaOrigen ? "Transferencia" : "Efectivo");
    const metodoPago = cuentaOrigen && metodoBase === "Efectivo" ? "Transferencia" : metodoBase;
    await setChecklistItem(periodoKey, it.key, {
      ...actual,
      pagado: true,
      metodoPago,
      montoPagado: Number(it.monto) || 0,
      nombre: it.nombre || actual.nombre || "",
      cuentaOrigenId: cuentaOrigen ? cuentaOrigen.id : null,
      cuentaOrigenNombre: cuentaOrigen ? cuentaOrigen.nombre : "",
    });

    if (it.esPrestamo) {
      lanzarCoheteHaciaPuntos(undefined, undefined, { puntos: Math.round((Number(it.monto) || 0) * 0.05) });

      await addMovimiento({
        type: "Pago de préstamo",
        category: "Pago de préstamo",
        amount: it.monto,
        description: it.nombre,
        date: todayStr(),
        metodoPago,
        entidadId: it.entidadId || null,
        entidadName: it.entidadName || "",
        prestamoId: it.prestamoId,
        prestamoNumero: it.prestamoNumero || "",
        cuentaOrigenId: cuentaOrigen ? cuentaOrigen.id : null,
        cuentaOrigenNombre: cuentaOrigen ? cuentaOrigen.nombre : "",
        origenChecklist: { periodoKey, itemKey: it.key },
      });

      // Notificación vía WhatsApp si está activada en la entidad (módulo Entidades)
      if (whatsappConfig?.activo !== false) {
        const prestamo = (prestamos || []).find((p) => p.id === it.prestamoId || (it.prestamoNumero && p.numero === it.prestamoNumero));
        const entidadId = it.entidadId || prestamo?.entidadId;
        const entidad = (entidades || []).find(
          (e) => (entidadId && e.docId === entidadId) ||
                 (it.entidadName && e.name && e.name.toLowerCase() === it.entidadName.toLowerCase()) ||
                 (prestamo?.entidadName && e.name && e.name.toLowerCase() === prestamo.entidadName.toLowerCase())
        );
        const entidadNotificaWs = entidad ? (entidad.notificarWhatsapp !== false) : true;
        const telefono = (entidad?.phone || prestamo?.telefono || "").trim();
        const etiquetaPrestamo = prestamo
          ? tituloPrestamo(prestamo, { incluirPrefijo: false })
          : (it.prestamoNumero || it.nombre || "Préstamo");

        if (entidadNotificaWs) {
          if (telefono) {
            const res = abrirNotificacionWhatsapp({
              telefono,
              entidadNombre: entidad?.name || it.entidadName || "Entidad",
              prestamoNumero: etiquetaPrestamo,
              monto: it.monto,
              fecha: todayStr(),
              metodoPago,
            });
            setWhatsappToast({
              tipo: "exito",
              entidadNombre: entidad?.name || it.entidadName || "Entidad",
              prestamoNumero: etiquetaPrestamo,
              telefono,
              url: res.url,
              abierto: res.abierto,
            });
          } else {
            setWhatsappToast({
              tipo: "sin_telefono",
              entidadNombre: entidad?.name || it.entidadName || "la entidad",
              prestamoNumero: etiquetaPrestamo,
            });
          }
        }
      }
    } else if (it.esTarjeta) {
      lanzarCoheteHaciaPuntos(undefined, undefined, { puntos: Math.round((Number(it.monto) || 0) * 0.05) });

      await addMovimiento({
        type: "Pago de tarjeta",
        category: "Pago de tarjeta",
        amount: it.monto,
        description: it.nombre,
        date: todayStr(),
        metodoPago,
        tarjetaId: it.tarjetaId,
        tarjetaNombre: it.tarjetaNombre || "",
        cuentaOrigenId: cuentaOrigen ? cuentaOrigen.id : null,
        cuentaOrigenNombre: cuentaOrigen ? cuentaOrigen.nombre : "",
        origenChecklist: { periodoKey, itemKey: it.key },
      });
    } else {
      await addMovimiento({
        type: "Gasto",
        category: it.esContrato ? "Pago de servicio" : (it.esEvento ? (it.categoriaGasto || it.nombre) : it.nombre),
        amount: it.monto,
        description: it.nombre,
        date: todayStr(),
        clasificacion: it.clasificacion || (GASTO_CATS_FIJO.includes(it.nombre) ? "Fijo" : "Variable"),
        metodoPago,
        entidadId: it.entidadId || null,
        entidadName: it.entidadName || "",
        contratoId: it.esContrato ? (it.contratoId || null) : null,
        contratoNombre: it.esContrato ? (it.contratoNombre || "") : "",
        cuentaOrigenId: cuentaOrigen ? cuentaOrigen.id : null,
        cuentaOrigenNombre: cuentaOrigen ? cuentaOrigen.nombre : "",
        origenChecklist: { periodoKey, itemKey: it.key },
      });

      if (it.esEvento && it.eventoId) {
        await updateEventoEstado(it.eventoId, "Completado");
      }

      // Si se pagó MENOS de lo presupuestado, el resto se suma
      // automáticamente al monto ya presupuestado de la PRÓXIMA quincena
      // para esta misma categoría (ej. cita odontológica: si faltó pagar
      // parte, se espera saldarlo en la próxima cita).
      const resto = (it.montoPresupuestado || 0) - (it.monto || 0);
      if (resto > 0 && !it.esPrestamo && !it.esTarjeta && !it.esEvento && !it.esContrato) {
        const siguiente = periodoAdyacente(periodo, 1);
        const yaPresupuestadoSiguiente = Number(presupuesto?.[it.nombre]?.[String(siguiente.month)]?.[siguiente.quincena]) || 0;
        await setPresupuestoCelda(siguiente.year, it.nombre, siguiente.month, siguiente.quincena, yaPresupuestadoSiguiente + resto);
      }
    }
  };

  const toggleItem = async (it) => {
    const actual = checklist?.items?.[it.key] || {};
    const yaPagado = esItemPagado(it);

    if (yaPagado) {
      // Desmarcar no requiere confirmación ni registra nada (el movimiento ya
      // creado, si lo hay, se puede editar/eliminar desde Movimientos).
      await setChecklistItem(periodoKey, it.key, { ...actual, pagado: false });
      if (it.esEvento && it.eventoId) {
        await updateEventoEstado(it.eventoId, "Pendiente");
      }
      return;
    }

    if ((cuentas && cuentas.length > 0) || it.esPrestamo) {
      setModalTransferencia({
        item: it,
        itemsLote: null,
        montoLote: Number(it.monto) || 0,
        cuentaOrigenId: null,
      });
      return;
    }

    setConfirmandoKey(it.key);
    let confirmado;
    try {
      confirmado = await confirm(`¿Confirmar el pago de "${it.nombre}" por ${formatMoney(it.monto)}?`, {
        confirmLabel: "Confirmar pago",
        danger: false,
      });
    } finally {
      setConfirmandoKey(null);
    }
    if (!confirmado) return;

    await confirmarPagoItem(it);
  };

  const fuenteIngresoActiva = useMemo(() => (fuentesIngreso || []).find((f) => f.estado === "Activo"), [fuentesIngreso]);

  const toggleSeleccion = (key) => {
    setSeleccionados((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const salirModoSeleccion = () => {
    setModoSeleccion(false);
    setSeleccionados(new Set());
  };

  const confirmarSeleccionados = async () => {
    const itemsSeleccionados = items.filter((it) => seleccionados.has(it.key));
    if (itemsSeleccionados.length === 0) return;
    const total = itemsSeleccionados.reduce((s, it) => s + (Number(it.monto) || 0), 0);

    if (cuentas && cuentas.length > 0) {
      setModalTransferencia({
        item: null,
        itemsLote: itemsSeleccionados,
        montoLote: total,
        cuentaOrigenId: null,
      });
      return;
    }

    const confirmado = await confirm(
      `¿Confirmar el pago de ${itemsSeleccionados.length} ítem${itemsSeleccionados.length !== 1 ? "s" : ""} seleccionado${itemsSeleccionados.length !== 1 ? "s" : ""} por un total de ${formatMoney(total)}?`,
      { confirmLabel: "Confirmar pagos", danger: false }
    );
    if (!confirmado) return;
    setConfirmandoLote(true);
    try {
      for (const it of itemsSeleccionados) {
        await confirmarPagoItem(it);
      }
    } finally {
      setConfirmandoLote(false);
      salirModoSeleccion();
    }
  };

  const setMetodo = (key, metodo) => {
    const actual = checklist?.items?.[key] || {};
    const extra =
      metodo === "Descuento Nómina" && fuenteIngresoActiva
        ? { fuenteIngresoId: fuenteIngresoActiva.id, fuenteIngresoNombre: fuenteIngresoActiva.nombre }
        : { fuenteIngresoId: null, fuenteIngresoNombre: null };
    setChecklistItem(periodoKey, key, { ...actual, metodoPago: metodo, ...extra });
  };

  const navegarPeriodo = (direccion) => {
    if (moviendoKey || moviendoGastoCargando) return;
    setChecklist({});
    setMoviendoAbiertoKey(null);
    setMoviendoGastoKey(null);
    setModoSeleccion(false);
    setSeleccionados(new Set());
    setPeriodo((actual) => periodoAdyacente(actual, direccion));
  };

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 10, marginBottom: 16 }}>
        <button
          onClick={() => navegarPeriodo(-1)}
          disabled={!!moviendoKey}
          title="Periodo anterior"
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: 32,
            height: 32,
            border: "1px solid var(--line)",
            borderRadius: 8,
            background: "var(--blue-bg)",
            color: "var(--blue)",
            cursor: moviendoKey ? "not-allowed" : "pointer",
            transition: "all 0.15s ease",
            boxShadow: "var(--shadow-sm)",
          }}
        >
          <ChevronLeft size={18} strokeWidth={2.5} />
        </button>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, minWidth: 220 }}>
          <div className="despensa-tab-font" style={{ fontSize: 16, fontWeight: 700, textAlign: "center", color: "var(--ink)" }}>
            {MESES[periodo.month - 1]} {periodo.year}
          </div>
          <div style={{ display: "flex", gap: 4, background: "var(--paper)", padding: "3px 4px", borderRadius: 8, border: "1px solid var(--line)" }}>
            <button
              type="button"
              onClick={() => {
                if (periodo.quincena !== "Q1") {
                  setChecklist({});
                  setPeriodo((p) => ({ ...p, quincena: "Q1" }));
                }
              }}
              style={{
                padding: "3px 10px",
                fontSize: 11.5,
                fontWeight: periodo.quincena === "Q1" ? 700 : 500,
                borderRadius: 6,
                border: "none",
                background: periodo.quincena === "Q1" ? "var(--sage-bg)" : "transparent",
                color: periodo.quincena === "Q1" ? "var(--sage)" : "var(--ink-soft)",
                cursor: "pointer",
                transition: "all 0.15s ease",
              }}
            >
              1ra quincena (Q1)
            </button>
            <button
              type="button"
              onClick={() => {
                if (periodo.quincena !== "Q2") {
                  setChecklist({});
                  setPeriodo((p) => ({ ...p, quincena: "Q2" }));
                }
              }}
              style={{
                padding: "3px 10px",
                fontSize: 11.5,
                fontWeight: periodo.quincena === "Q2" ? 700 : 500,
                borderRadius: 6,
                border: "none",
                background: periodo.quincena === "Q2" ? "var(--sage-bg)" : "transparent",
                color: periodo.quincena === "Q2" ? "var(--sage)" : "var(--ink-soft)",
                cursor: "pointer",
                transition: "all 0.15s ease",
              }}
            >
              2da quincena (Q2)
            </button>
          </div>
        </div>
        <button
          onClick={() => navegarPeriodo(1)}
          disabled={!!moviendoKey}
          title="Periodo siguiente"
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: 32,
            height: 32,
            border: "1px solid var(--line)",
            borderRadius: 8,
            background: "var(--blue-bg)",
            color: "var(--blue)",
            cursor: moviendoKey ? "not-allowed" : "pointer",
            transition: "all 0.15s ease",
            boxShadow: "var(--shadow-sm)",
          }}
        >
          <ChevronRight size={18} strokeWidth={2.5} />
        </button>
      </div>

      {itemsOtraQuincena.length > 0 && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            background: "linear-gradient(135deg, rgba(59, 130, 246, 0.08) 0%, rgba(16, 185, 129, 0.08) 100%)",
            border: "1px solid var(--line)",
            borderRadius: 10,
            padding: "8px 14px",
            marginBottom: 14,
            fontSize: 12,
            color: "var(--ink)",
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 7, flex: 1, minWidth: 200 }}>
            <span style={{ fontSize: 14 }}>💡</span>
            <span>
              En la <strong>{otraQuincena === "Q1" ? "1ra quincena (Q1)" : "2da quincena (Q2)"}</strong> de {MESES[periodo.month - 1]} tienes <strong>{itemsOtraQuincena.length} pago(s)</strong> presupuestado(s): {itemsOtraQuincena.map((it) => it.nombre).slice(0, 3).join(", ")}{itemsOtraQuincena.length > 3 ? "…" : ""}.
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setChecklist({});
              setPeriodo((p) => ({ ...p, quincena: otraQuincena }));
            }}
            style={{
              background: "var(--card)",
              border: "1px solid var(--sage)",
              borderRadius: 7,
              padding: "4px 10px",
              fontSize: 11.5,
              fontWeight: 700,
              color: "var(--sage)",
              cursor: "pointer",
              boxShadow: "var(--shadow-sm)",
            }}
          >
            Ver {otraQuincena === "Q1" ? "1ra" : "2da"} quincena →
          </button>
        </div>
      )}

      <div key={`${periodo.year}-${periodo.month}-${periodo.quincena}`} className="fade-in-quick">
      {whatsappToast && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            padding: "12px 14px",
            background: whatsappToast.tipo === "exito" ? "rgba(37, 211, 102, 0.14)" : "var(--amber-bg)",
            border: `1px solid ${whatsappToast.tipo === "exito" ? "#25D366" : "var(--amber)"}`,
            borderRadius: 10,
            marginBottom: 14,
            width: "100%",
            boxSizing: "border-box",
            boxShadow: "0 2px 8px rgba(0,0,0,0.06)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10, flex: 1, minWidth: 0 }}>
            <WhatsAppIcon size={20} color={whatsappToast.tipo === "exito" ? "#25D366" : "var(--amber)"} />
            <div style={{ fontSize: 13, minWidth: 0, flex: 1 }}>
              {whatsappToast.tipo === "exito" ? (
                <>
                  <div style={{ fontWeight: 600, color: "var(--ink)", whiteSpace: "normal", wordBreak: "keep-all" }}>
                    Pago registrado y notificación de WhatsApp preparada
                  </div>
                  <div style={{ fontSize: 11.5, color: "var(--ink-soft)", whiteSpace: "normal", wordBreak: "normal", marginTop: 2 }}>
                    {whatsappToast.abierto ? "Se abrió una pestaña de WhatsApp para enviar a " : "Lista para enviar a "}
                    <strong style={{ color: "var(--ink)" }}>{whatsappToast.entidadNombre}</strong> ({whatsappToast.telefono})
                  </div>
                </>
              ) : (
                <>
                  <div style={{ fontWeight: 600, color: "var(--amber)", whiteSpace: "normal", wordBreak: "keep-all" }}>
                    Pago registrado sin notificación por WhatsApp
                  </div>
                  <div style={{ fontSize: 11.5, color: "var(--ink-soft)", whiteSpace: "normal", wordBreak: "normal", marginTop: 2 }}>
                    {whatsappToast.entidadNombre} no tiene número de teléfono asignado. Puedes asignarlo en <strong>Configuración</strong> para notificar automáticamente.
                  </div>
                </>
              )}
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
            {whatsappToast.tipo === "exito" && (
              <a
                href={whatsappToast.url}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "6px 12px",
                  fontSize: 12,
                  fontWeight: 600,
                  background: "#25D366",
                  color: "#ffffff",
                  borderRadius: 7,
                  textDecoration: "none",
                  cursor: "pointer",
                  boxShadow: "0 1px 3px rgba(37,211,102,0.4)",
                }}
              >
                <Send size={13} />
                <span>{whatsappToast.abierto ? "Reabrir WhatsApp" : "Abrir WhatsApp"}</span>
              </a>
            )}
            <button
              onClick={() => setWhatsappToast(null)}
              style={{
                background: "transparent",
                border: "none",
                color: "var(--ink-soft)",
                cursor: "pointer",
                padding: 4,
                display: "flex",
                alignItems: "center",
              }}
              title="Cerrar aviso"
            >
              <X size={16} />
            </button>
          </div>
        </div>
      )}
      {/* Barra de control: Botón para desplegar resumen y selección múltiple */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
        <button
          type="button"
          onClick={() => setResumenAbierto((prev) => !prev)}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 7,
            padding: "8px 13px",
            fontSize: 12.5,
            fontWeight: 600,
            borderRadius: 9,
            border: resumenAbierto ? "1px solid var(--sage)" : "1px solid var(--line)",
            background: resumenAbierto ? "var(--sage-bg)" : "var(--card)",
            color: resumenAbierto ? "var(--sage)" : "var(--ink)",
            cursor: "pointer",
            boxShadow: "0 1px 3px rgba(0,0,0,0.04)",
            transition: "all 0.15s ease",
          }}
          aria-expanded={resumenAbierto}
          title={resumenAbierto ? "Ocultar resumen de montos" : "Desplegar totales y desglose"}
        >
          <BarChart3 size={15} style={{ color: resumenAbierto ? "var(--sage)" : "var(--ink-soft)" }} />
          <span>{resumenAbierto ? "Ocultar totales" : "Ver totales y resumen"}</span>
          {!resumenAbierto && (
            <span
              className="despensa-mono"
              style={{
                fontSize: 11.5,
                fontWeight: 700,
                color: totales.pendiente > 0 ? "var(--stamp)" : "var(--sage)",
                marginLeft: 4,
                padding: "1px 6px",
                borderRadius: 6,
                background: "var(--paper)",
                border: "1px solid var(--line)",
              }}
            >
              {formatMoney(totales.pendiente)} pend.
            </span>
          )}
          {resumenAbierto ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
        </button>

        <div>
          {modoSeleccion ? (
            <button
              type="button"
              onClick={salirModoSeleccion}
              disabled={confirmandoLote}
              style={{ padding: "6px 12px", fontSize: 12, fontWeight: 600, background: "transparent", color: "var(--ink-soft)", border: "1px solid var(--line)", borderRadius: 8, cursor: "pointer" }}
            >
              Cancelar selección
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setModoSeleccion(true)}
              style={{ padding: "6px 12px", fontSize: 12, fontWeight: 600, background: "var(--sage-bg)", color: "var(--sage)", border: "none", borderRadius: 8, cursor: "pointer" }}
            >
              Seleccionar varios
            </button>
          )}
        </div>
      </div>

      {/* Sección desplegable con totales, dashboard y qué hacer con lo pendiente */}
      {resumenAbierto && (
        <div
          className="fade-in-quick"
          style={{
            marginBottom: 16,
            padding: "12px",
            background: "var(--card)",
            border: "1px solid var(--line)",
            borderRadius: 12,
            boxShadow: "0 2px 8px rgba(0,0,0,0.04)",
          }}
        >
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: 10, marginBottom: 12 }}>
            <div style={{ background: "var(--paper)", border: "1px solid var(--line)", borderRadius: 10, padding: "10px 12px" }}>
              <div style={{ fontSize: 11, color: "var(--ink-soft)" }}>Total a pagar</div>
              <div className="despensa-mono" style={{ fontSize: 17, fontWeight: 700 }}>{formatMoney(totales.total)}</div>
            </div>
            <div style={{ background: "var(--paper)", border: "1px solid var(--line)", borderRadius: 10, padding: "10px 12px" }}>
              <div style={{ fontSize: 11, color: "var(--ink-soft)" }}>Ya pagado</div>
              <div className="despensa-mono" style={{ fontSize: 17, fontWeight: 700, color: "var(--sage)" }}>{formatMoney(totales.pagado)}</div>
            </div>
            <div style={{ background: "var(--paper)", border: "1px solid var(--line)", borderRadius: 10, padding: "10px 12px" }}>
              <div style={{ fontSize: 11, color: "var(--ink-soft)" }}>Pendiente</div>
              <div className="despensa-mono" style={{ fontSize: 17, fontWeight: 700, color: totales.pendiente > 0 ? "var(--stamp)" : "var(--sage)" }}>{formatMoney(totales.pendiente)}</div>
            </div>
          </div>

          <div style={{ marginBottom: 12 }}>
            <button
              type="button"
              onClick={() => setShowEmailModal(true)}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                padding: "8px 14px",
                fontSize: 12,
                fontWeight: 700,
                background: "linear-gradient(135deg, rgba(37, 99, 235, 0.15) 0%, rgba(59, 130, 246, 0.25) 100%)",
                color: "var(--accent, #3b82f6)",
                border: "1px solid rgba(59, 130, 246, 0.4)",
                borderRadius: 10,
                cursor: "pointer",
                boxShadow: "0 2px 6px rgba(0,0,0,0.05)",
                width: "100%",
                justifyContent: "center",
              }}
            >
              <Mail size={15} />
              <span>Enviar dashboard por email{userEmail ? ` a ${userEmail}` : ""}</span>
            </button>
          </div>

          {resumenPorMetodo.length > 0 && (
            <div>
              <div className="despensa-tab-font" style={{ fontSize: 11, color: "var(--ink-soft)", textTransform: "uppercase", letterSpacing: "0.03em", marginBottom: 6 }}>
                Qué hacer con lo pendiente
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {resumenPorMetodo.map(([metodo, monto]) => {
                  const Icon = METODO_ICONS[metodo] || HelpCircle;
                  return (
                    <div
                      key={metodo}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 7,
                        background: metodo === "Sin definir" ? "var(--amber-bg)" : "var(--sage-bg)",
                        border: `1px solid ${metodo === "Sin definir" ? "var(--amber)" : "var(--sage)"}`,
                        borderRadius: 10,
                        padding: "7px 11px",
                      }}
                    >
                      <Icon size={14} style={{ color: metodo === "Sin definir" ? "var(--amber)" : "var(--sage)", flexShrink: 0 }} />
                      <span style={{ fontSize: 12, color: metodo === "Sin definir" ? "var(--amber)" : "var(--ink)" }}>
                        {metodo === "Sin definir" ? "Sin definir aún" : metodo}
                      </span>
                      <span className="despensa-mono" style={{ fontSize: 12.5, fontWeight: 700, color: metodo === "Sin definir" ? "var(--amber)" : "var(--sage)" }}>
                        {formatMoney(monto)}
                      </span>
                    </div>
                  );
                })}
              </div>
              {resumenPorMetodo.some(([m]) => m === "Sin definir") && (
                <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginTop: 6 }}>
                  Define un método de pago habitual en cada categoría (Presupuesto → Categoría de gasto) para que esto se calcule solo.
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {planExtraordinarioQuincena.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 14 }}>
          {planExtraordinarioQuincena.map(({ evento, resumen: resEv }) => (
            <div
              key={evento.eventoKey}
              style={{
                background: "var(--card)",
                border: "1.5px solid rgba(16, 185, 129, 0.4)",
                borderRadius: 12,
                padding: "12px 14px",
              }}
            >
              <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginBottom: 8 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
                  <div
                    style={{
                      width: 32,
                      height: 32,
                      borderRadius: 9,
                      background: "var(--sage-bg)",
                      color: "var(--sage)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                    }}
                  >
                    <Gift size={16} />
                  </div>
                  <div>
                    <div style={{ fontSize: 13.5, fontWeight: 700, color: "var(--ink)" }}>
                      Plan de Ingreso Extraordinario · {evento.titulo}
                    </div>
                    <div style={{ fontSize: 11.5, color: "var(--ink-soft)" }}>
                      {evento.fechaEtiqueta} · Recurso extra: <strong className="despensa-mono" style={{ color: "var(--sage)" }}>{formatMoney(evento.montoExtraordinario)}</strong>
                      {evento.salarioNormalEnQuincena > 0 && ` (+ salario normal ${formatMoney(evento.salarioNormalEnQuincena)} = ${formatMoney(evento.totalEnQuincena)})`}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSegmentadorAbiertoKey(evento.eventoKey)}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                    padding: "5px 10px",
                    fontSize: 11.5,
                    fontWeight: 600,
                    borderRadius: 7,
                    border: "1px solid var(--sage)",
                    background: "var(--sage-bg)",
                    color: "var(--sage)",
                    cursor: "pointer",
                  }}
                >
                  <Plus size={12} /> {resEv.items.length > 0 ? "Editar segmentos" : "Segmentar este cobro"}
                </button>
              </div>

              {resEv.items.length === 0 ? (
                <div style={{ fontSize: 12, color: "var(--ink-soft)", padding: "6px 2px" }}>
                  Recibes este ingreso extraordinario en esta quincena y aún no has asignado pagos a tarjetas, préstamos o ahorro. Usa <strong>Segmentar este cobro</strong> para que no te tome por sorpresa.
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 12, fontSize: 11, color: "var(--ink-soft)", marginBottom: 2 }}>
                    <span>Segmentado: <strong className="despensa-mono" style={{ color: "var(--ink)" }}>{formatMoney(resEv.totalAsignado)}</strong> ({resEv.porcentajeTotal}%)</span>
                    <span>Pendiente de ejecutar: <strong className="despensa-mono" style={{ color: resEv.totalPendiente > 0 ? "var(--stamp)" : "var(--sage)" }}>{formatMoney(resEv.totalPendiente)}</strong></span>
                    {resEv.disponibleLibre > 0 && (
                      <span>Libre del bono: <strong className="despensa-mono" style={{ color: "var(--sage)" }}>{formatMoney(resEv.disponibleLibre)}</strong></span>
                    )}
                  </div>
                  {resEv.items.map((asig) => {
                    const IconDest =
                      asig.destinoTipo === "tarjeta"
                        ? CreditCard
                        : asig.destinoTipo === "prestamo"
                        ? Landmark
                        : asig.destinoTipo === "ahorro"
                        ? PiggyBank
                        : Wallet;
                    return (
                      <div
                        key={asig.id}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 8,
                          flexWrap: "wrap",
                          padding: "8px 10px",
                          borderRadius: 8,
                          background: asig.ejecutada ? "var(--sage-bg)" : "var(--paper)",
                          border: `1px solid ${asig.ejecutada ? "rgba(16, 185, 129, 0.35)" : "var(--line)"}`,
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0, flex: 1 }}>
                          <IconDest size={15} style={{ color: asig.ejecutada ? "var(--sage)" : "var(--ink-soft)", flexShrink: 0 }} />
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: 12.5, fontWeight: 600, color: "var(--ink)" }}>
                              {asig.destinoNombre}
                            </div>
                            <div style={{ fontSize: 11, color: "var(--ink-soft)" }}>
                              {asig.moneda === "USD" ? `US$${Number(asig.montoOriginal).toFixed(2)} · ` : ""}
                              {asig.notas || (asig.ejecutada ? `Ejecutado el ${formatoFechaCuota(asig.fechaEjecucion)}` : "Compromiso programado para este cobro")}
                            </div>
                          </div>
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                          <span className="despensa-mono" style={{ fontSize: 13, fontWeight: 700, color: asig.ejecutada ? "var(--sage)" : "var(--ink)" }}>
                            {formatMoney(asig.montoDOP)}
                          </span>
                          {asig.ejecutada ? (
                            <span style={{ display: "inline-flex", alignItems: "center", gap: 3, fontSize: 11, fontWeight: 700, color: "var(--sage)" }}>
                              <CheckCircle2 size={13} /> Listo
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => iniciarEjecutarAsignacion(asig)}
                              disabled={ejecutandoAsigSaving}
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 4,
                                padding: "5px 10px",
                                fontSize: 11.5,
                                fontWeight: 600,
                                borderRadius: 7,
                                border: "none",
                                background: "var(--sage)",
                                color: "#fff",
                                cursor: "pointer",
                              }}
                            >
                              <Check size={12} /> Ejecutar
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {planEstrategia && planEstrategia.activo && planEstrategia.items?.length > 0 && (
        <div
          style={{
            background: "var(--card)",
            border: "1.5px solid rgba(245, 158, 11, 0.4)",
            borderRadius: 12,
            padding: "12px 14px",
            marginBottom: 14,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 9, minWidth: 0 }}>
              <div
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 9,
                  background: planEstrategia.metodo === "bola" ? "rgba(59, 130, 246, 0.14)" : "rgba(245, 158, 11, 0.16)",
                  color: planEstrategia.metodo === "bola" ? "var(--blue, #3b82f6)" : "var(--amber)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                {planEstrategia.metodo === "bola" ? <Snowflake size={16} /> : <Flame size={16} />}
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 13.5, fontWeight: 700, color: "var(--ink)", display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                  <span>Orden de Deudas · {planEstrategia.metodo === "bola" ? "Bola de nieve" : "Avalancha"}</span>
                  <span
                    className="despensa-mono"
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      padding: "1px 7px",
                      borderRadius: 8,
                      background: "var(--sage-bg)",
                      color: "var(--sage)",
                    }}
                  >
                    {planEstrategia.items.filter((x) => x.quedaSaldada && !x.deshabilitadaEnPeriodo && !x.yaPagadaEnPeriodo).length > 0
                      ? `${planEstrategia.items.filter((x) => x.quedaSaldada && !x.deshabilitadaEnPeriodo && !x.yaPagadaEnPeriodo).length} por liquidar 100%`
                      : `${planEstrategia.items.filter((x) => !x.deshabilitadaEnPeriodo).length} habilitadas`}
                  </span>
                </div>
                <div style={{ fontSize: 11.5, color: "var(--ink-soft)" }}>
                  Presupuesto asignado en orden según el ingreso de esta quincena. Marca o desmarca las deudas que deseas pagar o posponer en esta quincena.
                </div>
              </div>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              <button
                type="button"
                disabled={activandoEstrategiaChecklist}
                onClick={async () => {
                  const nuevoMetodo = planEstrategia.metodo === "bola" ? "avalancha" : "bola";
                  setActivandoEstrategiaChecklist(true);
                  try {
                    await activarEstrategiaDeudas(nuevoMetodo);
                  } finally {
                    setActivandoEstrategiaChecklist(false);
                  }
                }}
                style={{
                  padding: "4px 9px",
                  fontSize: 11,
                  fontWeight: 600,
                  borderRadius: 7,
                  border: "1px solid var(--line)",
                  background: "var(--paper)",
                  color: "var(--ink)",
                  cursor: activandoEstrategiaChecklist ? "wait" : "pointer",
                }}
              >
                Cambiar a {planEstrategia.metodo === "bola" ? "Avalancha" : "Bola de nieve"}
              </button>
              {onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate("estrategia-deudas")}
                  style={{
                    padding: "4px 9px",
                    fontSize: 11,
                    fontWeight: 600,
                    borderRadius: 7,
                    border: "1px solid var(--amber)",
                    background: "var(--amber-bg)",
                    color: "var(--amber)",
                    cursor: "pointer",
                  }}
                >
                  Ver estrategia
                </button>
              )}
              <button
                type="button"
                onClick={() => setPlanDeudasExpandido((v) => !v)}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 3,
                  padding: "4px 8px",
                  fontSize: 11,
                  fontWeight: 600,
                  borderRadius: 7,
                  border: "1px solid var(--line)",
                  background: "transparent",
                  color: "var(--ink-soft)",
                  cursor: "pointer",
                }}
              >
                {planDeudasExpandido ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
              </button>
            </div>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
              gap: 8,
              marginTop: 10,
            }}
          >
            <div style={{ background: "var(--paper)", border: "1px solid var(--line)", borderRadius: 9, padding: "8px 10px" }}>
              <div style={{ fontSize: 10.5, color: "var(--ink-soft)" }}>Ingreso de la quincena</div>
              <div className="despensa-mono" style={{ fontSize: 14, fontWeight: 700, color: "var(--sage)" }}>
                {formatMoney(planEstrategia.ingresoEsperado)}
              </div>
              {planEstrategia.infoQ && (planEstrategia.infoQ.regalia > 0 || planEstrategia.infoQ.bonificacion > 0 || planEstrategia.infoQ.otrosPuntuales > 0) && (
                <div style={{ fontSize: 10, color: "var(--ink-soft)", marginTop: 1 }}>
                  Salario {formatMoney(planEstrategia.infoQ.regularNeto || 0)}
                  {planEstrategia.infoQ.regalia > 0 ? ` + Doble sueldo ${formatMoney(planEstrategia.infoQ.regalia)}` : ""}
                  {planEstrategia.infoQ.bonificacion > 0 ? ` + Bono ${formatMoney(planEstrategia.infoQ.bonificacion)}` : ""}
                  {planEstrategia.infoQ.otrosPuntuales > 0 ? ` + Extra ${formatMoney(planEstrategia.infoQ.otrosPuntuales)}` : ""}
                </div>
              )}
            </div>
            <div style={{ background: "var(--paper)", border: "1px solid var(--line)", borderRadius: 9, padding: "8px 10px" }}>
              <div style={{ fontSize: 10.5, color: "var(--ink-soft)" }}>Gastos no deuda</div>
              <div className="despensa-mono" style={{ fontSize: 14, fontWeight: 700, color: "var(--ink)" }}>
                {formatMoney(planEstrategia.gastosNoDeuda)}
              </div>
              {planEstrategia.montoDeudasPagadasEnPeriodo > 0 && (
                <div style={{ fontSize: 10, color: "var(--sage)", marginTop: 1 }}>
                  + Ya pagado a deudas: {formatMoney(planEstrategia.montoDeudasPagadasEnPeriodo)}
                </div>
              )}
            </div>
            <div style={{ background: "var(--paper)", border: "1px solid var(--line)", borderRadius: 9, padding: "8px 10px" }}>
              <div style={{ fontSize: 10.5, color: "var(--ink-soft)" }}>Disponible para deudas</div>
              <div className="despensa-mono" style={{ fontSize: 14, fontWeight: 700, color: planEstrategia.disponibleParaDeudas > 0 ? "var(--blue, #3b82f6)" : "var(--stamp)" }}>
                {formatMoney(planEstrategia.disponibleParaDeudas)}
              </div>
            </div>
            <div style={{ background: "var(--paper)", border: "1px solid var(--line)", borderRadius: 9, padding: "8px 10px" }}>
              <div style={{ fontSize: 10.5, color: "var(--ink-soft)" }}>Asignado a deudas</div>
              <div className="despensa-mono" style={{ fontSize: 14, fontWeight: 700, color: "var(--amber)" }}>
                {formatMoney(planEstrategia.totalAsignadoDeudas)}
              </div>
              {planEstrategia.deficitMinimos > 0.01 ? (
                <div style={{ fontSize: 10, color: "var(--stamp)", fontWeight: 600, marginTop: 1 }}>
                  Faltan {formatMoney(planEstrategia.deficitMinimos)} para cubrir todos los mínimos
                </div>
              ) : planEstrategia.excedenteRestante > 0.01 ? (
                <div style={{ fontSize: 10, color: "var(--sage)", fontWeight: 600, marginTop: 1 }}>
                  Sobrante libre: {formatMoney(planEstrategia.excedenteRestante)}
                </div>
              ) : (
                <div style={{ fontSize: 10, color: "var(--ink-soft)", marginTop: 1 }}>
                  Recursos asignados al 100%
                </div>
              )}
            </div>
          </div>

          {planDeudasExpandido && (
            <div style={{ display: "flex", flexDirection: "column", gap: 5, marginTop: 10 }}>
              {(() => {
                const primerActivaId = planEstrategia.items.find(
                  (x) => !x.deshabilitadaEnPeriodo && !x.yaPagadaEnPeriodo
                )?.deuda?.id;
                return planEstrategia.items.map((alloc, idx) => {
                  const orden = idx + 1;
                  const d = alloc.deuda;
                  const deshabilitada = Boolean(alloc.deshabilitadaEnPeriodo);
                  const esPrioridadActiva = d.id === primerActivaId;
                  const badgeConfig = alloc.yaPagadaEnPeriodo
                    ? { label: "Pagada en quincena", bg: "var(--sage-bg)", color: "var(--sage)", border: "rgba(16, 185, 129, 0.35)" }
                    : deshabilitada
                    ? { label: "Pospuesta · Otra quincena", bg: "var(--paper)", color: "var(--ink-soft)", border: "var(--line)" }
                    : alloc.estadoCobertura === "agotado"
                    ? { label: "Recursos agotados", bg: "var(--stamp-bg)", color: "var(--stamp)", border: "rgba(239, 68, 68, 0.35)" }
                    : alloc.estadoCobertura === "parcial"
                    ? { label: `Cubre ${formatMoney(alloc.montoCubierto)}`, bg: "var(--stamp-bg)", color: "var(--stamp)", border: "rgba(239, 68, 68, 0.35)" }
                    : alloc.quedaSaldada
                    ? { label: "Liquidar 100%", bg: "var(--sage-bg)", color: "var(--sage)", border: "rgba(16, 185, 129, 0.45)" }
                    : alloc.extra > 0.009
                    ? { label: "Mínimo + Abono extra", bg: "rgba(59, 130, 246, 0.14)", color: "var(--blue, #3b82f6)", border: "rgba(59, 130, 246, 0.35)" }
                    : alloc.base > 0
                    ? { label: "Mínimo", bg: "var(--paper)", color: "var(--ink-soft)", border: "var(--line)" }
                    : { label: "Sin cuota en quincena", bg: "var(--paper)", color: "var(--ink-soft)", border: "var(--line)" };

                  return (
                    <div
                      key={d.id}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                        flexWrap: "wrap",
                        padding: "6px 10px",
                        borderRadius: 8,
                        background: esPrioridadActiva ? "rgba(245, 158, 11, 0.1)" : "var(--paper)",
                        border: `1px ${deshabilitada ? "dashed" : "solid"} ${esPrioridadActiva ? "rgba(245, 158, 11, 0.45)" : "var(--line)"}`,
                        fontSize: 12,
                        opacity: deshabilitada ? 0.62 : 1,
                        transition: "opacity 0.15s ease, border-color 0.15s ease",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0, flex: 1, flexWrap: "wrap" }}>
                        <button
                          type="button"
                          disabled={alloc.yaPagadaEnPeriodo}
                          onClick={() => toggleDeudaHabilitadaChecklist(d.id, !deshabilitada, alloc.yaPagadaEnPeriodo)}
                          title={
                            alloc.yaPagadaEnPeriodo
                              ? "Ya pagada en esta quincena"
                              : deshabilitada
                              ? "Habilitar pago de esta deuda en esta quincena"
                              : "Deshabilitar pago en esta quincena (posponer para otra quincena)"
                          }
                          aria-label={deshabilitada ? `Habilitar ${d.nombre}` : `Deshabilitar ${d.nombre}`}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            width: 20,
                            height: 20,
                            borderRadius: 6,
                            border: alloc.yaPagadaEnPeriodo || !deshabilitada ? "1.5px solid var(--sage)" : "1.5px solid var(--line)",
                            background: alloc.yaPagadaEnPeriodo || !deshabilitada ? "var(--sage)" : "var(--card)",
                            color: "#fff",
                            cursor: alloc.yaPagadaEnPeriodo ? "not-allowed" : "pointer",
                            flexShrink: 0,
                            opacity: alloc.yaPagadaEnPeriodo ? 0.65 : 1,
                            transition: "all 0.15s ease",
                          }}
                        >
                          {(alloc.yaPagadaEnPeriodo || !deshabilitada) && <Check size={13} strokeWidth={3} />}
                        </button>
                        <span
                          className="despensa-mono"
                          style={{
                            fontSize: 11,
                            fontWeight: 800,
                            padding: "2px 7px",
                            borderRadius: 6,
                            background: esPrioridadActiva ? "var(--stamp-bg)" : "var(--card)",
                            color: esPrioridadActiva ? "var(--stamp)" : "var(--ink)",
                            border: `1px solid ${esPrioridadActiva ? "var(--stamp)" : "var(--line)"}`,
                            flexShrink: 0,
                          }}
                        >
                          #{orden}
                        </span>
                        <span style={{ fontWeight: 600, color: "var(--ink)" }}>
                          {d.nombre}
                          {d.subtitulo && d.subtitulo !== "Sin entidad" ? ` · ${d.subtitulo}` : ""}
                        </span>
                        <span style={{ fontSize: 11, color: "var(--ink-soft)" }}>
                          Saldo: <strong className="despensa-mono" style={{ color: "var(--ink)" }}>{formatMoney(alloc.saldoRD)}</strong>
                        </span>
                        <span
                          className="despensa-mono"
                          style={{
                            fontSize: 10,
                            fontWeight: 700,
                            padding: "1px 7px",
                            borderRadius: 8,
                            background: badgeConfig.bg,
                            color: badgeConfig.color,
                            border: `1px solid ${badgeConfig.border}`,
                          }}
                        >
                          {badgeConfig.label}
                        </span>
                      </div>
                      <div className="despensa-mono" style={{ fontWeight: 700, fontSize: 12.5, color: deshabilitada ? "var(--ink-soft)" : alloc.montoFinalCelda > 0 ? (alloc.quedaSaldada ? "var(--sage)" : "var(--ink)") : "var(--ink-soft)", flexShrink: 0 }}>
                        {alloc.yaPagadaEnPeriodo ? "Pagada" : deshabilitada ? "$0.00" : formatMoney(alloc.montoFinalCelda)}
                      </div>
                    </div>
                  );
                });
              })()}
            </div>
          )}
        </div>
      )}

      {planEstrategia && !planEstrategia.activo && planEstrategia.deudasOrdenadasCount > 0 && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            flexWrap: "wrap",
            background: "var(--card)",
            border: "1px dashed var(--amber)",
            borderRadius: 11,
            padding: "10px 14px",
            marginBottom: 14,
            fontSize: 12,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8, flex: 1, minWidth: 220 }}>
            <Snowflake size={16} style={{ color: "var(--blue, #3b82f6)", flexShrink: 0 }} />
            <span style={{ color: "var(--ink)" }}>
              Tienes <strong>{planEstrategia.deudasOrdenadasCount} deudas activas</strong> y{" "}
              <strong className="despensa-mono" style={{ color: "var(--sage)" }}>{formatMoney(planEstrategia.disponibleParaDeudas)}</strong>{" "}
              disponibles en esta quincena. Activa <strong>Bola de nieve</strong> para ordenar los pagos y asignar el presupuesto automáticamente.
            </span>
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <button
              type="button"
              disabled={activandoEstrategiaChecklist}
              onClick={async () => {
                setActivandoEstrategiaChecklist(true);
                try {
                  await activarEstrategiaDeudas("bola");
                } finally {
                  setActivandoEstrategiaChecklist(false);
                }
              }}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
                padding: "6px 11px",
                fontSize: 11.5,
                fontWeight: 700,
                borderRadius: 7,
                border: "none",
                background: "var(--sage)",
                color: "#fff",
                cursor: activandoEstrategiaChecklist ? "wait" : "pointer",
              }}
            >
              <Snowflake size={12} /> Activar Bola de nieve
            </button>
          </div>
        </div>
      )}

      {!presupuestoDisponible && (
        <div style={{ fontSize: 11.5, color: "var(--ink-soft)", marginBottom: 12 }}>
          Solo se muestran categorías presupuestadas del año {presupuestoYear} (el que estás usando en Presupuesto mensual). Los préstamos sí se calculan para cualquier año.
        </div>
      )}

      {items.length === 0 ? (
        <div style={{ textAlign: "center", padding: "2.5rem 1rem", color: "var(--ink-soft)", fontSize: 13 }}>
          No hay montos presupuestados para esta quincena. Ve a{" "}
          <strong style={{ color: "var(--ink)" }}>Presupuesto → Presupuesto mensual</strong> para llenar los
          montos de cada categoría, o revisa que tengas préstamos activos.
        </div>
      ) : (
        <div className="checklist-items-grid">
          {items.map((it) => {
            const estadoBase = checklist?.items?.[it.key] || {};
            const estado = { ...estadoBase, pagado: esItemPagado(it) };
            const Icon = it.icon;

            if (it.esConsumoGradual) {
              const pct = it.monto > 0 ? Math.min((it.gastadoReal / it.monto) * 100, 100) : 0;
              const excedido = it.gastadoReal > it.monto;
              return (
                <div
                  key={`${periodoKey}:${it.key}`}
                  className="checklist-variable-card"
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    background: "var(--card)",
                    border: `1px solid ${excedido ? "var(--stamp)" : "var(--line)"}`,
                    borderRadius: 10,
                    padding: "10px 12px",
                    width: "100%",
                    boxSizing: "border-box",
                  }}
                >
                  {/* Fila superior: Icono y Nombre a la izquierda, Monto a la derecha */}
                  <div className="checklist-variable-header" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 7 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0, flex: 1 }}>
                      <Icon size={15} style={{ color: "var(--ink-soft)", flexShrink: 0 }} />
                      <span style={{ fontSize: 13.5, fontWeight: 600, color: "var(--ink)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                        {it.nombre}
                      </span>
                    </div>
                    <span
                      title="Se calcula solo según lo registrado en Movimientos durante la quincena"
                      className="despensa-mono"
                      style={{ fontSize: 12.5, fontWeight: 600, color: excedido ? "var(--stamp)" : "var(--ink)", flexShrink: 0, whiteSpace: "nowrap" }}
                    >
                      {formatMoney(it.gastadoReal)} / {formatMoney(it.monto)}
                    </span>
                  </div>

                  {/* Barra de progreso de consumo continuo */}
                  <div style={{ height: 6, background: "var(--line-soft)", borderRadius: 4, overflow: "hidden" }}>
                    <div style={{ height: "100%", width: `${pct}%`, background: excedido ? "var(--stamp)" : "var(--sage)", borderRadius: 4 }} />
                  </div>

                  {/* Fila inferior: Indicador de consumo gradual y botones de acción */}
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginTop: "auto", paddingTop: 7, flexWrap: "wrap" }}>
                    <span style={{ fontSize: 11, color: "var(--ink-soft)" }}>
                      Consumo gradual ({pct.toFixed(0)}%{excedido ? " — ¡Excedido!" : ""})
                    </span>
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <button
                        type="button"
                        onClick={() => toggleModoChecklist(it)}
                        title="Cambiar este gasto a pago único (para marcarlo con casilla como un gasto puntual)"
                        style={{
                          fontSize: 10.5,
                          fontWeight: 500,
                          padding: "2px 8px",
                          borderRadius: 6,
                          border: "1px solid var(--line)",
                          background: "var(--paper)",
                          color: "var(--ink-soft)",
                          cursor: "pointer",
                          whiteSpace: "nowrap",
                          flexShrink: 0,
                          transition: "all 0.15s ease",
                        }}
                      >
                        Cambiar a pago único
                      </button>
                      <button
                        type="button"
                        onClick={() => eliminarGastoQuincena(it)}
                        disabled={eliminandoGastoKey === it.key}
                        title="Eliminar este gasto de esta quincena"
                        style={{
                          fontSize: 10.5,
                          fontWeight: 600,
                          padding: "2px 8px",
                          borderRadius: 6,
                          border: "1px solid var(--stamp)",
                          background: "var(--stamp-bg)",
                          color: "var(--stamp)",
                          cursor: eliminandoGastoKey === it.key ? "wait" : "pointer",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 3,
                          flexShrink: 0,
                        }}
                      >
                        <Trash2 size={11} /> {eliminandoGastoKey === it.key ? "…" : "Eliminar"}
                      </button>
                    </div>
                  </div>
                </div>
              );
            }

            return (
              <div
                key={`${periodoKey}:${it.key}`}
                className="checklist-item-card"
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                  background: estado.pagado
                    ? "rgba(16, 185, 129, 0.22)"
                    : it.esTarjeta
                      ? "rgba(147, 51, 234, 0.12)"
                      : it.esPrestamo
                        ? "var(--amber-bg)"
                        : "var(--card)",
                  border: `1px solid ${
                    estado.pagado
                      ? "#10b981"
                      : it.esTarjeta
                        ? "rgba(168, 85, 247, 0.55)"
                        : it.esPrestamo
                          ? "var(--amber)"
                          : "var(--line)"
                  }`,
                  borderRadius: 10,
                  padding: "10px 12px",
                  opacity: 1,
                  boxShadow: estado.pagado
                    ? "0 2px 8px rgba(16, 185, 129, 0.2)"
                    : it.esTarjeta
                      ? "0 2px 10px rgba(147, 51, 234, 0.18)"
                      : "none",
                  transition: "background 0.2s ease, border-color 0.2s ease",
                  width: "100%",
                  boxSizing: "border-box",
                }}
              >
                {/* Fila superior: Checkbox + Icono + Nombre/Badges (flex: 1) + Monto a la derecha */}
                <div style={{ display: "flex", alignItems: "flex-start", gap: 10, width: "100%", minWidth: 0 }}>
                  <button
                    onClick={() => {
                      if (it.bloqueadoPagado) return;
                      if (modoSeleccion) {
                        if (!estado.pagado) toggleSeleccion(it.key);
                        return;
                      }
                      toggleItem(it);
                    }}
                    disabled={confirmandoKey === it.key || it.bloqueadoPagado || confirmandoLote || (modoSeleccion && estado.pagado)}
                    title={
                      it.bloqueadoPagado
                        ? "Préstamo saldado — ya no se puede modificar"
                        : modoSeleccion
                          ? seleccionados.has(it.key)
                            ? "Quitar de la selección"
                            : "Seleccionar para pagar"
                          : estado.pagado
                            ? "Marcar como pendiente"
                            : "Marcar como pagado"
                    }
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      width: 26,
                      height: 26,
                      borderRadius: 7,
                      border: modoSeleccion
                        ? seleccionados.has(it.key)
                          ? "2px solid #10b981"
                          : it.esTarjeta
                            ? "2px solid #a855f7"
                            : it.esPrestamo
                              ? "2px solid var(--amber, #f59e0b)"
                              : "2px solid var(--ink-soft, #94a3b8)"
                        : estado.pagado
                          ? "2px solid #059669"
                          : it.esTarjeta
                            ? "2px solid #a855f7"
                            : it.esPrestamo
                              ? "2px solid var(--amber, #f59e0b)"
                              : "2px solid var(--ink-soft, #94a3b8)",
                      background: modoSeleccion
                        ? seleccionados.has(it.key)
                          ? "#10b981"
                          : it.esTarjeta
                            ? "rgba(168, 85, 247, 0.22)"
                            : it.esPrestamo
                              ? "rgba(245, 158, 11, 0.16)"
                              : "rgba(148, 163, 184, 0.15)"
                        : estado.pagado
                          ? "#10b981"
                          : it.esTarjeta
                            ? "rgba(168, 85, 247, 0.22)"
                            : it.esPrestamo
                              ? "rgba(245, 158, 11, 0.16)"
                              : "rgba(148, 163, 184, 0.15)",
                      color: "#ffffff",
                      boxShadow: (modoSeleccion ? seleccionados.has(it.key) : estado.pagado)
                        ? "0 2px 6px rgba(16, 185, 129, 0.45)"
                        : it.esTarjeta
                          ? "0 0 0 1px rgba(168, 85, 247, 0.4)"
                          : it.esPrestamo
                            ? "0 0 0 1px rgba(245, 158, 11, 0.25)"
                            : "none",
                      cursor: it.bloqueadoPagado || (modoSeleccion && estado.pagado) ? "not-allowed" : confirmandoKey === it.key ? "wait" : "pointer",
                      flexShrink: 0,
                      opacity: modoSeleccion && estado.pagado ? 0.4 : 1,
                      transition: "all 0.15s ease",
                      marginTop: 1,
                    }}
                  >
                    {(modoSeleccion ? seleccionados.has(it.key) : estado.pagado) && (
                      <Check size={16} strokeWidth={3.5} style={{ color: "#ffffff" }} />
                    )}
                  </button>

                  <Icon
                    size={16}
                    style={{
                      color: estado.pagado
                        ? "#10b981"
                        : it.esTarjeta
                          ? "#a855f7"
                          : it.esPrestamo
                            ? "var(--amber)"
                            : "var(--ink-soft)",
                      flexShrink: 0,
                      marginTop: 4,
                    }}
                  />

                  {/* Título y Badges con ancho completo */}
                  <div
                    onDoubleClick={it.esPrestamo && onOpenPrestamo ? () => onOpenPrestamo(it.prestamoId) : undefined}
                    title={it.esPrestamo && onOpenPrestamo ? "Doble clic para abrir este préstamo" : undefined}
                    style={{
                      flex: 1,
                      minWidth: 0,
                      fontSize: 13.5,
                      fontWeight: 600,
                      textDecoration: estado.pagado ? "line-through" : "none",
                      cursor: it.esPrestamo && onOpenPrestamo ? "pointer" : undefined,
                      display: "flex",
                      alignItems: "center",
                      gap: 6,
                      flexWrap: "wrap",
                      lineHeight: 1.35,
                      wordBreak: "break-word",
                    }}
                  >
                    <span style={{ color: "var(--ink)" }}>{it.nombre}</span>
                    {it.esTarjeta && (
                      <span
                        className="despensa-mono"
                        style={{
                          fontSize: 9.5,
                          fontWeight: 700,
                          padding: "1px 7px",
                          borderRadius: 10,
                          background: "rgba(168, 85, 247, 0.22)",
                          color: "#d8b4fe",
                          border: "1px solid rgba(168, 85, 247, 0.45)",
                          textDecoration: "none",
                          display: "inline-block",
                          verticalAlign: "middle",
                        }}
                      >
                        Tarjeta
                      </span>
                    )}
                    {it.bloqueadoPagado && (
                      <span className="despensa-mono" style={{ fontSize: 9.5, fontWeight: 600, padding: "1px 6px", borderRadius: 10, background: "var(--sage-bg)", color: "var(--sage)", textDecoration: "none", display: "inline-block", verticalAlign: "middle" }}>
                        Saldado
                      </span>
                    )}
                    {it.prioridadOrden != null && !estado.pagado && (
                      <span
                        className="despensa-mono"
                        style={{
                          fontSize: 9.5,
                          fontWeight: 700,
                          padding: "1px 6px",
                          borderRadius: 10,
                          background: it.prioridadOrden === 1 ? "var(--stamp-bg)" : "rgba(245, 158, 11, 0.16)",
                          color: it.prioridadOrden === 1 ? "var(--stamp)" : "var(--amber)",
                          border: `1px solid ${it.prioridadOrden === 1 ? "rgba(239, 68, 68, 0.35)" : "rgba(245, 158, 11, 0.35)"}`,
                          textDecoration: "none",
                          display: "inline-block",
                          verticalAlign: "middle",
                        }}
                      >
                        #{it.prioridadOrden} {it.prioridadOrden === 1 ? "Prioridad" : "Orden"}
                      </span>
                    )}
                    {it.rolEstrategia === "liquidar" && !estado.pagado && (
                      <span className="despensa-mono" style={{ fontSize: 9.5, fontWeight: 700, padding: "1px 6px", borderRadius: 10, background: "var(--sage-bg)", color: "var(--sage)", border: "1px solid rgba(16, 185, 129, 0.4)", textDecoration: "none", display: "inline-block", verticalAlign: "middle" }}>
                        Liquidar 100%
                      </span>
                    )}
                    {it.rolEstrategia === "abono_extra" && !estado.pagado && (
                      <span className="despensa-mono" style={{ fontSize: 9.5, fontWeight: 700, padding: "1px 6px", borderRadius: 10, background: "rgba(59, 130, 246, 0.14)", color: "var(--blue, #3b82f6)", border: "1px solid rgba(59, 130, 246, 0.35)", textDecoration: "none", display: "inline-block", verticalAlign: "middle" }}>
                        Mínimo + Abono
                      </span>
                    )}
                    {it.rolEstrategia === "minimo" && !estado.pagado && (
                      <span className="despensa-mono" style={{ fontSize: 9.5, fontWeight: 600, padding: "1px 6px", borderRadius: 10, background: "var(--paper)", color: "var(--ink-soft)", border: "1px solid var(--line)", textDecoration: "none", display: "inline-block", verticalAlign: "middle" }}>
                        Mínimo
                      </span>
                    )}
                    {(it.rolEstrategia === "sin_recursos" || it.rolEstrategia === "parcial") && !estado.pagado && (
                      <span className="despensa-mono" style={{ fontSize: 9.5, fontWeight: 700, padding: "1px 6px", borderRadius: 10, background: "var(--stamp-bg)", color: "var(--stamp)", border: "1px solid rgba(239, 68, 68, 0.35)", textDecoration: "none", display: "inline-block", verticalAlign: "middle" }}>
                        {it.rolEstrategia === "parcial" ? `Cubre ${formatMoney(it.montoCubiertoEstrategia)}` : "Recursos agotados"}
                      </span>
                    )}
                    {it.esEvento && (
                      <span
                        className="despensa-mono"
                        title="Agendado en Calendario"
                        style={{
                          fontSize: 9.5,
                          fontWeight: 700,
                          padding: "1px 7px",
                          borderRadius: 10,
                          background: "rgba(59, 130, 246, 0.14)",
                          color: "var(--blue, #3b82f6)",
                          border: "1px solid rgba(59, 130, 246, 0.35)",
                          textDecoration: "none",
                          display: "inline-block",
                          verticalAlign: "middle",
                        }}
                      >
                        {it.tipoEvento || "Calendario"}
                      </span>
                    )}
                    {it.esVariable && !it.esPrestamo && !it.esTarjeta && !it.esEvento && (
                      <span
                        className="despensa-mono"
                        title="Gasto variable — pago único"
                        style={{
                          fontSize: 9.5,
                          fontWeight: 600,
                          padding: "1px 6px",
                          borderRadius: 10,
                          background: "var(--paper)",
                          border: "1px solid var(--line)",
                          color: "var(--ink-soft)",
                          textDecoration: "none",
                          display: "inline-block",
                          verticalAlign: "middle",
                        }}
                      >
                        Variable
                      </span>
                    )}
                    {it.gastadoReal > 0 && !estado.pagado && (
                      <span
                        title={`Registrado en movimientos durante esta quincena: ${formatMoney(it.gastadoReal)}`}
                        style={{
                          fontSize: 9.5,
                          color: "var(--ink-soft)",
                          background: "var(--line-soft)",
                          padding: "1px 6px",
                          borderRadius: 6,
                          display: "inline-block",
                          verticalAlign: "middle",
                          textDecoration: "none",
                        }}
                      >
                        Registrado: {formatMoney(it.gastadoReal)}
                      </span>
                    )}
                  </div>

                  {/* Monto editable o botón de monto a la derecha */}
                  <div style={{ flexShrink: 0, textAlign: "right", alignSelf: "flex-start", marginLeft: 4 }}>
                    {editandoMontoKey === it.key ? (() => {
                      const atajos = obtenerAtajosMontoItem(it);
                      const tieneOverrideManual = checklist?.items?.[it.key]?.montoOverride != null;
                      return (
                        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                            <input
                              type="text"
                              value={montoEditado}
                              onChange={(e) => {
                                const val = e.target.value;
                                const atajo = resolverAtajoMontoTexto(val, it);
                                if (atajo && atajo.tipo === "valor") {
                                  setMontoEditado(String(atajo.valor));
                                  return;
                                }
                                setMontoEditado(val);
                              }}
                              onFocus={(e) => e.target.select()}
                              autoFocus
                              placeholder={it.esTarjeta ? "m / t" : it.esPrestamo ? "c / t" : "Monto"}
                              title={
                                it.esTarjeta
                                  ? "Escribe 'm' para mínimo o 't' para total adeudado"
                                  : it.esPrestamo
                                  ? "Escribe 'c' para cuota o 't' para total adeudado"
                                  : "Escribe un monto o 'r' para restaurar automático"
                              }
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  guardarMontoEditadoItem(it);
                                } else if (e.key === "Escape") {
                                  setEditandoMontoKey(null);
                                }
                              }}
                              className="despensa-mono"
                              style={{ width: 92, padding: "4px 6px", fontSize: 12.5, border: "1px solid var(--sage)", borderRadius: 6, textAlign: "right", background: "var(--paper)", color: "var(--ink)" }}
                            />
                            <button
                              type="button"
                              onClick={() => guardarMontoEditadoItem(it)}
                              style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 24, height: 24, background: "var(--sage)", color: "#fff", border: "none", borderRadius: 6, cursor: "pointer", flexShrink: 0 }}
                            >
                              <Check size={12} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditandoMontoKey(null)}
                              style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 24, height: 24, background: "transparent", color: "var(--ink-soft)", border: "1px solid var(--line)", borderRadius: 6, cursor: "pointer", flexShrink: 0 }}
                            >
                              <X size={12} />
                            </button>
                          </div>
                          {(it.esTarjeta || it.esPrestamo || tieneOverrideManual) && (
                            <div style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap", justifyContent: "flex-end" }}>
                              {it.esTarjeta && atajos.minimo > 0 && (
                                <button
                                  type="button"
                                  onClick={() => setMontoEditado(String(atajos.minimo))}
                                  title={`Usar monto mínimo (${formatMoney(atajos.minimo)}) · Letra 'm'`}
                                  className="despensa-mono"
                                  style={{ fontSize: 10, fontWeight: 700, padding: "1px 6px", borderRadius: 5, border: "1px solid rgba(168, 85, 247, 0.45)", background: "rgba(168, 85, 247, 0.12)", color: "#c084fc", cursor: "pointer" }}
                                >
                                  M · Mín
                                </button>
                              )}
                              {it.esPrestamo && atajos.cuota > 0 && (
                                <button
                                  type="button"
                                  onClick={() => setMontoEditado(String(atajos.cuota))}
                                  title={`Usar cuota (${formatMoney(atajos.cuota)}) · Letra 'c'`}
                                  className="despensa-mono"
                                  style={{ fontSize: 10, fontWeight: 700, padding: "1px 6px", borderRadius: 5, border: "1px solid rgba(245, 158, 11, 0.45)", background: "var(--amber-bg)", color: "var(--amber)", cursor: "pointer" }}
                                >
                                  C · Cuota
                                </button>
                              )}
                              {(it.esTarjeta || it.esPrestamo) && atajos.total > 0 && (
                                <button
                                  type="button"
                                  onClick={() => setMontoEditado(String(atajos.total))}
                                  title={`Usar total adeudado (${formatMoney(atajos.total)}) · Letra 't'`}
                                  className="despensa-mono"
                                  style={{ fontSize: 10, fontWeight: 700, padding: "1px 6px", borderRadius: 5, border: "1px solid rgba(16, 185, 129, 0.45)", background: "var(--sage-bg)", color: "var(--sage)", cursor: "pointer" }}
                                >
                                  T · Total
                                </button>
                              )}
                              {tieneOverrideManual && (
                                <button
                                  type="button"
                                  onClick={() => guardarMontoEditadoItem(it, "", true)}
                                  title="Restaurar monto calculado automático · Letra 'r'"
                                  className="despensa-mono"
                                  style={{ fontSize: 10, fontWeight: 700, padding: "1px 6px", borderRadius: 5, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink-soft)", cursor: "pointer" }}
                                >
                                  R · Auto
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })() : (
                      <button
                        onClick={() => {
                          if (it.bloqueadoPagado) return;
                          setEditandoMontoKey(it.key);
                          setMontoEditado(String(it.monto || ""));
                        }}
                        disabled={it.bloqueadoPagado}
                        title={
                          it.bloqueadoPagado
                            ? "Préstamo saldado — ya no se puede modificar"
                            : it.esTarjeta
                            ? "Tocar para editar (usa 'm' para mínimo o 't' para total)"
                            : it.esPrestamo
                            ? "Tocar para editar (usa 'c' para cuota o 't' para total)"
                            : "Tocar para editar el monto"
                        }
                        className="despensa-mono"
                        style={{
                          fontSize: 13.5,
                          fontWeight: estado.pagado ? 700 : 600,
                          minWidth: 70,
                          textAlign: "right",
                          background: estado.pagado ? "rgba(16, 185, 129, 0.14)" : "transparent",
                          border: estado.pagado ? "1px solid rgba(16, 185, 129, 0.4)" : "none",
                          borderRadius: 6,
                          padding: estado.pagado ? "2px 7px" : 0,
                          color: estado.pagado ? "var(--ink)" : it.esTarjeta ? "#c084fc" : "var(--ink)",
                          cursor: it.bloqueadoPagado ? "default" : "pointer",
                          textDecorationLine: it.bloqueadoPagado || estado.pagado ? "none" : "underline",
                          textDecorationStyle: "dotted",
                          textDecorationColor: it.esTarjeta ? "rgba(168, 85, 247, 0.5)" : "var(--line)",
                          textUnderlineOffset: 3,
                        }}
                      >
                        {formatMoney(it.monto)}
                      </button>
                    )}
                  </div>
                </div>

                {/* Fila de detalles: Vencimiento, Evento, Entidad, Datos bancarios, Monto USD */}
                {(it.esPrestamo || it.esTarjeta || it.esEvento || it.esVariable || it.esPagoRapido || (estado.metodoPago === "Descuento Nómina" && estado.fuenteIngresoNombre)) && (
                  <div style={{ paddingLeft: 36, display: "flex", flexDirection: "column", gap: 3.5, width: "100%", boxSizing: "border-box" }}>
                    {it.esVariable && !it.esPrestamo && !it.esTarjeta && !it.esEvento && !it.bloqueadoPagado && (
                      <div>
                        <button
                          type="button"
                          onClick={() => toggleModoChecklist(it)}
                          title="Cambiar a barra de avance de consumo continuo (estilo gasolina)"
                          style={{
                            fontSize: 10.5,
                            color: "var(--ink-soft)",
                            background: "transparent",
                            border: "none",
                            cursor: "pointer",
                            padding: 0,
                            textDecorationLine: "underline",
                            textDecorationStyle: "dotted",
                          }}
                        >
                          Ver como barra de consumo
                        </button>
                      </div>
                    )}

                    {it.esEvento && (
                      <div style={{ fontSize: 11, color: "var(--ink-soft)", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                        {it.fechaEvento && (
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
                            <Calendar size={11} /> Fecha: <strong style={{ color: "var(--ink)" }}>{formatoFechaCuota(it.fechaEvento)}</strong>
                          </span>
                        )}
                        {it.horaEvento && (
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
                            <Clock size={11} /> {it.horaEvento}
                          </span>
                        )}
                        {it.entidadName && (
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
                            <MapPin size={11} /> {it.entidadName}
                          </span>
                        )}
                        {it.categoriaGasto && (
                          <span>Categoría: <strong style={{ color: "var(--ink)" }}>{it.categoriaGasto}</strong></span>
                        )}
                      </div>
                    )}

                    {it.esPrestamo && it.fechaCuota && (
                      <div style={{ fontSize: 11, color: "var(--ink-soft)" }}>
                        Vence: <strong>{formatoFechaCuota(it.fechaCuota)}</strong>
                      </div>
                    )}

                    {(it.esPrestamo || it.esTarjeta) && it.entidadName && (
                      <div style={{ fontSize: 11.5, color: it.esTarjeta ? "#c084fc" : "var(--ink-soft)", display: "flex", alignItems: "center", gap: 4 }}>
                        {it.esTarjeta ? <CreditCard size={11} style={{ color: "#a855f7" }} /> : <Landmark size={11} />}
                        <span>Pagar a: <strong style={{ color: "var(--ink)" }}>{it.entidadName}</strong></span>
                      </div>
                    )}

                    {it.esTarjeta && it.monedaOriginal === "USD" && it.montoOriginalUSD > 0 && (
                      <div style={{ fontSize: 11, color: "#d8b4fe", fontWeight: 500 }}>
                        Monto en dólares: <strong>US${Number(it.montoOriginalUSD).toFixed(2)}</strong>
                      </div>
                    )}

                    {it.esPrestamo && (it.cuentaDestinoNumero || it.prestamoNumero === "PT01") && (
                      <div style={{
                        fontSize: 11,
                        color: "var(--ink)",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                        marginTop: 2,
                        background: "rgba(59, 130, 246, 0.08)",
                        padding: "3px 8px",
                        borderRadius: 6,
                        border: "1px solid rgba(59, 130, 246, 0.2)",
                        width: "fit-content",
                        maxWidth: "100%",
                        flexWrap: "wrap",
                      }}>
                        <Landmark size={12} style={{ color: "#2563eb", flexShrink: 0 }} />
                        <span>
                          <strong>{it.cuentaDestinoBanco || (it.prestamoNumero === "PT01" ? "Banco Popular" : "Banco Popular")}:</strong>{" "}
                          <span className="despensa-mono" style={{ fontWeight: 600 }}>{it.cuentaDestinoNumero || (it.prestamoNumero === "PT01" ? "0002804611" : "")}</span>{" "}
                          <span style={{ color: "var(--ink-soft)" }}>({it.cuentaDestinoBeneficiario || (it.prestamoNumero === "PT01" ? "Julian Ochoa" : "")})</span>
                        </span>
                      </div>
                    )}

                    {it.esPagoRapido && (
                      <div style={{ fontSize: 11, color: "var(--amber)", display: "flex", alignItems: "center", gap: 3, fontWeight: 600 }}>
                        🚀 Monto aumentado por Pago rápido
                      </div>
                    )}

                    {it.prioridadOrden != null && !estado.pagado && (
                      <div style={{ fontSize: 11, color: it.rolEstrategia === "sin_recursos" || it.rolEstrategia === "parcial" ? "var(--stamp)" : it.quedaSaldadaEstrategia ? "var(--sage)" : "var(--ink-soft)", display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap", fontWeight: 500 }}>
                        {it.rolEstrategia === "sin_recursos" ? (
                          <>
                            <AlertTriangle size={11} />
                            <span>Recursos de la quincena agotados en prioridades anteriores · Saldo deuda: {formatMoney(it.saldoDeudaRD)}</span>
                          </>
                        ) : it.rolEstrategia === "parcial" ? (
                          <>
                            <AlertTriangle size={11} />
                            <span>Disponible cubre {formatMoney(it.montoCubiertoEstrategia)} (faltan {formatMoney(it.deficitRecursosEstrategia)}) · Saldo: {formatMoney(it.saldoDeudaRD)}</span>
                          </>
                        ) : it.montoExtraEstrategia > 0.009 ? (
                          <span>
                            {it.estrategiaMetodo === "bola" ? "❄️ Bola de nieve" : "🔥 Avalancha"}:{" "}
                            {it.montoBaseEstrategia > 0
                              ? `Base ${formatMoney(it.montoBaseEstrategia)} + Extra ${formatMoney(it.montoExtraEstrategia)}`
                              : `Asignado completo (${formatMoney(it.montoExtraEstrategia)})`}{" "}
                            {it.quedaSaldadaEstrategia
                              ? "→ ¡Queda saldada al 100%!"
                              : `(${it.porcentajeSaldoEstrategia}% del saldo ${formatMoney(it.saldoDeudaRD)})`}
                          </span>
                        ) : it.saldoDeudaRD > 0 ? (
                          <span>Saldo total de deuda: <strong className="despensa-mono">{formatMoney(it.saldoDeudaRD)}</strong></span>
                        ) : null}
                      </div>
                    )}

                    {estado.metodoPago === "Descuento Nómina" && estado.fuenteIngresoNombre && (
                      <div style={{ fontSize: 11, color: "var(--ink-soft)", display: "flex", alignItems: "center", gap: 3 }}>
                        <Briefcase size={11} /> Descontado de: <strong style={{ color: "var(--ink)" }}>{estado.fuenteIngresoNombre}</strong>
                      </div>
                    )}
                  </div>
                )}

                {/* Fila inferior: Acciones (Mover quincena, Volver, Eliminar) a la izquierda + Selector de método a la derecha */}
                <div style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                  marginTop: "auto",
                  paddingTop: 2,
                  paddingLeft: 36,
                  flexWrap: "wrap",
                  width: "100%",
                  boxSizing: "border-box",
                }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", flex: 1, minWidth: 0 }}>
                    {/* Para préstamos */}
                    {it.esPrestamo && !it.bloqueadoPagado && it.origenKey && (
                      <div>
                        {moviendoAbiertoKey === it.key ? (
                          <div style={{ display: "flex", gap: 5, alignItems: "center", flexWrap: "wrap" }}>
                            <input
                              value={destinoFecha}
                              onChange={(e) => setDestinoFecha(e.target.value)}
                              style={{ fontSize: 10.5, padding: "3px 5px", border: "1px solid var(--line)", borderRadius: 6, background: "var(--paper)", color: "var(--ink)" }}
                              type="date"
                            />
                            {destinoFecha && (() => {
                              const [year, month, day] = destinoFecha.split("-").map(Number);
                              const quincenaDestino = day >= 15 ? "2da" : "1ra";
                              return <span style={{ fontSize: 10.5, color: "var(--ink-soft)" }}>Se mostrará en {quincenaDestino} quincena de {MES_NOMBRES[month - 1]} {year}</span>;
                            })()}
                            <button
                              onClick={() => confirmarMoverQuincena(it)}
                              disabled={moviendoKey === it.key}
                              style={{ fontSize: 10.5, padding: "3px 8px", background: "var(--sage)", color: "#fff", border: "none", borderRadius: 6, cursor: "pointer" }}
                            >
                              {moviendoKey === it.key ? "…" : "Confirmar"}
                            </button>
                            <button
                              onClick={() => setMoviendoAbiertoKey(null)}
                              style={{ fontSize: 10.5, padding: "3px 8px", background: "transparent", color: "var(--ink-soft)", border: "1px solid var(--line)", borderRadius: 6, cursor: "pointer" }}
                            >
                              Cancelar
                            </button>
                          </div>
                        ) : (
                          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                            {it.tieneOverride && (
                              <button
                                onClick={() => quitarMover(it)}
                                disabled={moviendoKey === it.key}
                                title="Volver esta cuota a su quincena original"
                                style={{ display: "flex", alignItems: "center", gap: 3, padding: 0, fontSize: 11, color: "var(--amber)", background: "transparent", border: "none", cursor: moviendoKey === it.key ? "wait" : "pointer", fontWeight: 500 }}
                              >
                                <ArrowLeftRight size={11} /> Volver a la quincena original
                              </button>
                            )}
                            <button
                              onClick={() => abrirMoverQuincena(it)}
                              title="Mover esta cuota a otra quincena, aunque sea de otro mes"
                              style={{ display: "flex", alignItems: "center", gap: 3, padding: 0, fontSize: 11, color: "var(--sage)", background: "transparent", border: "none", cursor: "pointer", fontWeight: 500 }}
                            >
                              <ArrowLeftRight size={11} /> {it.tieneOverride ? "Mover otra vez" : "Mover a otra quincena"}
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Para eventos agendados en Calendario */}
                    {it.esEvento && !estado.pagado && (
                      <div>
                        {moviendoAbiertoKey === it.key ? (
                          <div style={{ display: "flex", gap: 5, alignItems: "center", flexWrap: "wrap" }}>
                            <input
                              value={destinoFecha}
                              onChange={(e) => setDestinoFecha(e.target.value)}
                              style={{ fontSize: 10.5, padding: "3px 5px", border: "1px solid var(--line)", borderRadius: 6, background: "var(--paper)", color: "var(--ink)" }}
                              type="date"
                            />
                            {destinoFecha && (() => {
                              const info = clasificarFecha(destinoFecha, diasCobro);
                              if (!info) return null;
                              const quincenaDestino = info.quincena === "Q1" ? "1ra" : info.quincena === "Q2" ? "2da" : info.quincena;
                              return <span style={{ fontSize: 10.5, color: "var(--ink-soft)" }}>Se mostrará en {quincenaDestino} quincena de {MES_NOMBRES[info.month - 1]} {info.year}</span>;
                            })()}
                            <button
                              onClick={() => confirmarMoverQuincena(it)}
                              disabled={moviendoKey === it.key}
                              style={{ fontSize: 10.5, padding: "3px 8px", background: "var(--sage)", color: "#fff", border: "none", borderRadius: 6, cursor: "pointer" }}
                            >
                              {moviendoKey === it.key ? "…" : "Confirmar"}
                            </button>
                            <button
                              onClick={() => setMoviendoAbiertoKey(null)}
                              style={{ fontSize: 10.5, padding: "3px 8px", background: "transparent", color: "var(--ink-soft)", border: "1px solid var(--line)", borderRadius: 6, cursor: "pointer" }}
                            >
                              Cancelar
                            </button>
                          </div>
                        ) : (
                          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                            <button
                              type="button"
                              onClick={() => abrirMoverQuincena(it)}
                              title="Cambiar la fecha de este evento en el Calendario"
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 4,
                                padding: "3px 8px",
                                fontSize: 11,
                                color: "var(--sage)",
                                background: "var(--sage-bg)",
                                border: "1px solid var(--sage)",
                                borderRadius: 6,
                                cursor: "pointer",
                                fontWeight: 600,
                              }}
                            >
                              <Calendar size={11} /> Reagendar fecha
                            </button>
                            <button
                              type="button"
                              onClick={() => eliminarGastoQuincena(it)}
                              disabled={eliminandoGastoKey === it.key}
                              title="Ocultar este evento del checklist de esta quincena"
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 4,
                                padding: "3px 8px",
                                fontSize: 11,
                                color: "var(--stamp)",
                                background: "var(--stamp-bg)",
                                border: "1px solid var(--stamp)",
                                borderRadius: 6,
                                cursor: eliminandoGastoKey === it.key ? "wait" : "pointer",
                                fontWeight: 600,
                              }}
                            >
                              <Trash2 size={11} /> {eliminandoGastoKey === it.key ? "Eliminando…" : "Ocultar"}
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Para gastos fijos y rubros presupuestados */}
                    {!it.esPrestamo && !it.esTarjeta && !it.esEvento && !it.bloqueadoPagado && (
                      <div>
                        {transferenciasHaciaPeriodo.filter((t) => t.categoria === it.nombre).map((t) => (
                          <div key={t.id} style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 11, color: "var(--sage)", background: "var(--sage-bg)", padding: "2px 7px", borderRadius: 6, marginBottom: 4 }}>
                            <span>🔄 Incluye {formatMoney(t.monto)} pasado de {t.origen?.quincena === "Q1" ? "1ra" : "2da"} quincena</span>
                            <button
                              onClick={() => handleRevertirTransferencia(t)}
                              disabled={moviendoGastoCargando}
                              title="Devolver a la quincena original"
                              style={{ background: "transparent", border: "none", color: "var(--amber)", fontSize: 10.5, cursor: "pointer", textDecoration: "underline", padding: 0 }}
                            >
                              Devolver
                            </button>
                          </div>
                        ))}

                        {!estado.pagado && (
                          <div>
                            {moviendoGastoKey === it.key ? (
                              renderPanelMoverGasto(it)
                            ) : (
                              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                                <button
                                  type="button"
                                  onClick={() => abrirMoverGasto(it)}
                                  title="Mover este monto presupuestado a otra quincena (ej. primera quincena de noviembre)"
                                  style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: 4,
                                    padding: "3px 8px",
                                    fontSize: 11,
                                    color: "var(--sage)",
                                    background: "var(--sage-bg)",
                                    border: "1px solid var(--sage)",
                                    borderRadius: 6,
                                    cursor: "pointer",
                                    fontWeight: 600,
                                  }}
                                >
                                  <ArrowLeftRight size={11} /> Mover quincena
                                </button>
                                <button
                                  type="button"
                                  onClick={() => eliminarGastoQuincena(it)}
                                  disabled={eliminandoGastoKey === it.key}
                                  title="Eliminar este gasto presupuestado de esta quincena (el monto quedará en $0 en esta quincena)"
                                  style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: 4,
                                    padding: "3px 8px",
                                    fontSize: 11,
                                    color: "var(--stamp)",
                                    background: "var(--stamp-bg)",
                                    border: "1px solid var(--stamp)",
                                    borderRadius: 6,
                                    cursor: eliminandoGastoKey === it.key ? "wait" : "pointer",
                                    fontWeight: 600,
                                  }}
                                >
                                  <Trash2 size={11} /> {eliminandoGastoKey === it.key ? "Eliminando…" : "Eliminar"}
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Selector de método a la derecha */}
                  <select
                    value={estado.metodoPago || it.metodoDefault || ""}
                    onChange={(e) => setMetodo(it.key, e.target.value)}
                    disabled={it.bloqueadoPagado}
                    style={{
                      padding: "4px 8px",
                      border: "1px solid var(--line)",
                      borderRadius: 7,
                      fontSize: 11.5,
                      background: it.bloqueadoPagado ? "var(--line-soft)" : "var(--paper)",
                      color: it.bloqueadoPagado ? "var(--ink-soft)" : "var(--ink)",
                      cursor: it.bloqueadoPagado ? "not-allowed" : "pointer",
                      flexShrink: 0,
                      marginLeft: "auto",
                      maxWidth: 130,
                    }}
                  >
                    <option value="">Método…</option>
                    {METODOS.map((m) => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {(transferenciasDesdePeriodo.length > 0 || itemsEliminados.length > 0) && (
        <div className="checklist-secondary-grid">
          {transferenciasDesdePeriodo.length > 0 && (
            <div
              style={{
                padding: "12px 14px",
                background: "var(--paper)",
                border: "1px dashed var(--line)",
                borderRadius: 10,
                minWidth: 0,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, fontWeight: 700, color: "var(--ink-soft)", textTransform: "uppercase", letterSpacing: "0.03em", marginBottom: 8 }}>
                <ArrowLeftRight size={13} style={{ color: "var(--sage)" }} />
                <span>Gastos pasados a otra quincena ({transferenciasDesdePeriodo.length})</span>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {transferenciasDesdePeriodo.map((t) => (
                  <div
                    key={t.id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                      fontSize: 12,
                      padding: "6px 8px",
                      background: "var(--card)",
                      border: "1px solid var(--line)",
                      borderRadius: 8,
                      flexWrap: "wrap",
                    }}
                  >
                    <div>
                      <strong style={{ color: "var(--ink)" }}>{t.categoria}</strong>:{" "}
                      <span className="despensa-mono" style={{ fontWeight: 700, color: "var(--sage)" }}>
                        {formatMoney(t.monto)}
                      </span>{" "}
                      <span style={{ color: "var(--ink-soft)", fontSize: 11.5 }}>
                        → pasado a la {t.destino?.quincena === "Q1" ? "1ra" : "2da"} quincena de {MESES[t.destino?.month - 1]} {t.destino?.year}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRevertirTransferencia(t)}
                      disabled={moviendoGastoCargando}
                      title="Devolver este gasto a esta quincena"
                      style={{
                        fontSize: 11,
                        fontWeight: 600,
                        color: "var(--sage)",
                        background: "var(--sage-bg)",
                        border: "1px solid var(--sage)",
                        padding: "3px 8px",
                        borderRadius: 6,
                        cursor: "pointer",
                      }}
                    >
                      Devolver a esta quincena
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {itemsEliminados.length > 0 && (
            <div
              style={{
                padding: "12px 14px",
                background: "var(--paper)",
                border: "1px dashed var(--line)",
                borderRadius: 10,
                minWidth: 0,
              }}
            >
          <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, fontWeight: 700, color: "var(--stamp)", textTransform: "uppercase", letterSpacing: "0.03em", marginBottom: 8 }}>
            <Trash2 size={13} style={{ color: "var(--stamp)" }} />
            <span>Gastos eliminados de esta quincena ({itemsEliminados.length})</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {itemsEliminados.map((itElim) => (
              <div
                key={itElim.key}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                  fontSize: 12,
                  padding: "6px 10px",
                  background: "var(--card)",
                  border: "1px solid var(--line)",
                  borderRadius: 8,
                  flexWrap: "wrap",
                }}
              >
                <div>
                  <strong style={{ color: "var(--ink-soft)", textDecoration: "line-through" }}>{itElim.nombre || itElim.key}</strong>
                  {itElim.montoEliminado ? (
                    <span className="despensa-mono" style={{ marginLeft: 6, fontSize: 11.5, color: "var(--ink-soft)" }}>
                      ({formatMoney(itElim.montoEliminado)})
                    </span>
                  ) : null}
                </div>
                <button
                  type="button"
                  onClick={() => restaurarGastoQuincena(itElim.key, itElim)}
                  title="Restaurar este gasto en esta quincena"
                  style={{
                    fontSize: 11,
                    fontWeight: 600,
                    color: "var(--sage)",
                    background: "var(--sage-bg)",
                    border: "1px solid var(--sage)",
                    padding: "3px 8px",
                    borderRadius: 6,
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                  }}
                >
                  <RotateCcw size={11} /> Restaurar
                </button>
              </div>
            ))}
          </div>
        </div>
          )}
        </div>
      )}


      {modoSeleccion && seleccionados.size > 0 && (
        <div
          style={{
            position: "sticky",
            bottom: 12,
            marginTop: 14,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            padding: "10px 14px",
            background: "var(--card)",
            border: "1px solid var(--sage)",
            borderRadius: 12,
            boxShadow: "0 4px 16px rgba(0,0,0,0.15)",
          }}
        >
          <span style={{ fontSize: 12.5, fontWeight: 600 }}>
            {seleccionados.size} ítem{seleccionados.size !== 1 ? "s" : ""} seleccionado{seleccionados.size !== 1 ? "s" : ""} ·{" "}
            {formatMoney(items.filter((it) => seleccionados.has(it.key)).reduce((s, it) => s + (Number(it.monto) || 0), 0))}
          </span>
          <button
            onClick={confirmarSeleccionados}
            disabled={confirmandoLote}
            style={{
              padding: "8px 16px",
              fontSize: 12.5,
              fontWeight: 700,
              background: "var(--sage)",
              color: "#fff",
              border: "none",
              borderRadius: 8,
              cursor: confirmandoLote ? "wait" : "pointer",
              whiteSpace: "nowrap",
            }}
          >
            {confirmandoLote ? "Confirmando…" : "Confirmar pagos"}
          </button>
        </div>
      )}

      {modalTransferencia && (() => {
        const it = modalTransferencia.item;
        const itemsLote = modalTransferencia.itemsLote;
        const esLote = Array.isArray(itemsLote) && itemsLote.length > 0;
        const esPrestamo = !esLote && Boolean(it?.esPrestamo);
        const montoTotal = esLote
          ? itemsLote.reduce((s, x) => s + (Number(x.monto) || 0), 0)
          : Number(it?.monto) || 0;

        const esPT01 = esPrestamo && it.prestamoNumero === "PT01";
        const banco = esPrestamo ? (it.cuentaDestinoBanco || it.prestamo?.cuentaDestinoBanco || (esPT01 ? "Banco Popular" : (it.entidadName || "Banco Popular"))) : "";
        const tipoProducto = esPrestamo ? (it.cuentaDestinoTipo || it.prestamo?.cuentaDestinoTipo || "Cuentas de Terceros") : "";
        const numeroCuenta = esPrestamo ? (it.cuentaDestinoNumero || it.prestamo?.cuentaDestinoNumero || (esPT01 ? "0002804611" : "")) : "";
        const beneficiario = esPrestamo ? (it.cuentaDestinoBeneficiario || it.prestamo?.cuentaDestinoBeneficiario || (esPT01 ? "Julian Ochoa" : "")) : "";

        const evalCuentas = evaluarCuentasParaPago(
          cuentas,
          movimientos,
          montoTotal,
          {
            entidadPreferidaId: esLote ? null : (it?.entidadId || it?.prestamo?.entidadId || null),
            cuentaPreferidaId: esLote ? null : (it?.prestamo?.cuentaDestinoId || null),
          },
          prestamos
        );
        const seleccionCuentaId = modalTransferencia.cuentaOrigenId;
        const cuentaOrigenSel =
          seleccionCuentaId && seleccionCuentaId !== "__SIN_CUENTA__"
            ? evalCuentas.cuentas.find((c) => c.id === seleccionCuentaId) || null
            : null;
        const sinCuentaElegida = evalCuentas.cuentas.length > 0 && seleccionCuentaId == null;
        const saldoInsuficiente = !!(cuentaOrigenSel && !cuentaOrigenSel.suficiente);
        const confirmarDeshabilitado = confirmandoLote || sinCuentaElegida || saldoInsuficiente;

        const subtituloModal = esLote
          ? `${itemsLote.length} pago${itemsLote.length !== 1 ? "s" : ""} seleccionado${itemsLote.length !== 1 ? "s" : ""}`
          : it?.nombre || "";

        const modalContent = (
          <div
            style={{
              position: "fixed",
              inset: 0,
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              width: "100vw",
              height: "100vh",
              background: "rgba(0, 0, 0, 0.7)",
              backdropFilter: "blur(4px)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              zIndex: 99999,
              padding: "16px",
              boxSizing: "border-box",
              touchAction: "none",
              overscrollBehavior: "contain",
              overflow: "hidden",
            }}
            onTouchMove={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
            onWheel={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
            onClick={() => setModalTransferencia(null)}
          >
            <div
              style={{
                background: "var(--card)",
                color: "var(--ink)",
                border: "1px solid var(--line)",
                borderRadius: 14,
                padding: "16px 18px",
                maxWidth: 440,
                width: "100%",
                margin: "auto",
                maxHeight: "90vh",
                overflowY: "auto",
                touchAction: "pan-y",
                overscrollBehavior: "contain",
                display: "flex",
                flexDirection: "column",
                boxShadow: "0 20px 40px rgba(0, 0, 0, 0.45)",
                boxSizing: "border-box",
              }}
              onTouchMove={(e) => e.stopPropagation()}
              onWheel={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
            >
              {/* Encabezado compacto */}
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                  <div style={{ width: 30, height: 30, borderRadius: 8, background: "rgba(59, 130, 246, 0.12)", color: "#2563eb", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                    {esPrestamo ? <ArrowLeftRight size={15} /> : <Wallet size={15} />}
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <h3 style={{ fontSize: 14.5, fontWeight: 700, margin: 0, color: "var(--ink)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                      {esPrestamo ? "Transferencia para pago" : esLote ? "Aplicar pagos en lote" : "Aplicar pago"}
                    </h3>
                    <div style={{ fontSize: 11, color: "var(--ink-soft)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                      {subtituloModal}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setModalTransferencia(null)}
                  style={{ background: "transparent", border: "none", color: "var(--ink-soft)", cursor: "pointer", padding: 3 }}
                >
                  <X size={16} />
                </button>
              </div>

              {/* Monto a pagar compacto */}
              <div
                style={{
                  background: "var(--paper)",
                  border: "1px solid var(--line)",
                  borderRadius: 8,
                  padding: "8px 12px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  marginBottom: 10,
                }}
              >
                <span style={{ fontSize: 11, color: "var(--ink-soft)", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.03em" }}>
                  {esPrestamo ? "Monto a transferir:" : "Monto a pagar:"}
                </span>
                <span className="despensa-mono" style={{ fontSize: 19, fontWeight: 800, color: "var(--ink)" }}>
                  {formatMoney(montoTotal)}
                </span>
              </div>

              {/* Tarjeta de datos bancarios para préstamos */}
              {esPrestamo && (
                <div
                  style={{
                    background: "rgba(59, 130, 246, 0.05)",
                    border: "1px solid rgba(59, 130, 246, 0.25)",
                    borderRadius: 10,
                    padding: "10px 12px",
                    marginBottom: 10,
                    display: "flex",
                    flexDirection: "column",
                    gap: 7,
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11.5, paddingBottom: 4, borderBottom: "1px solid rgba(59, 130, 246, 0.12)" }}>
                    <span style={{ color: "var(--ink-soft)", display: "flex", alignItems: "center", gap: 4 }}>
                      <Landmark size={12} style={{ color: "#2563eb" }} /> Banco destino:
                    </span>
                    <span style={{ fontWeight: 600, color: "var(--ink)" }}>
                      {banco} {tipoProducto ? `· ${tipoProducto}` : ""}
                    </span>
                  </div>

                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 10, color: "var(--ink-soft)" }}>No. de cuenta:</div>
                      <div className="despensa-mono" style={{ fontSize: 14, fontWeight: 700, color: "var(--ink)", letterSpacing: "0.02em" }}>
                        {numeroCuenta || "No registrado"}
                      </div>
                    </div>
                    {numeroCuenta && (
                      <button
                        type="button"
                        onClick={() => copiarTexto(numeroCuenta, "cuenta")}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 4,
                          padding: "4px 9px",
                          background: copiadoCampo === "cuenta" ? "var(--sage)" : "#2563eb",
                          color: "#fff",
                          border: "none",
                          borderRadius: 6,
                          fontSize: 11,
                          fontWeight: 600,
                          cursor: "pointer",
                          flexShrink: 0,
                          transition: "all 0.15s ease",
                        }}
                      >
                        {copiadoCampo === "cuenta" ? <Check size={11} /> : <Copy size={11} />}
                        {copiadoCampo === "cuenta" ? "Copiado" : "Copiar"}
                      </button>
                    )}
                  </div>

                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 10, color: "var(--ink-soft)" }}>Beneficiario:</div>
                      <div style={{ fontSize: 12.5, fontWeight: 600, color: "var(--ink)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                        {beneficiario || "No registrado"}
                      </div>
                    </div>
                    {beneficiario && (
                      <button
                        type="button"
                        onClick={() => copiarTexto(beneficiario, "beneficiario")}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 4,
                          padding: "4px 9px",
                          background: copiadoCampo === "beneficiario" ? "var(--sage)" : "var(--paper)",
                          color: copiadoCampo === "beneficiario" ? "#fff" : "var(--ink)",
                          border: "1px solid var(--line)",
                          borderRadius: 6,
                          fontSize: 11,
                          fontWeight: 500,
                          cursor: "pointer",
                          flexShrink: 0,
                        }}
                      >
                        {copiadoCampo === "beneficiario" ? <Check size={11} /> : <Copy size={11} />}
                        {copiadoCampo === "beneficiario" ? "Copiado" : "Copiar"}
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Resumen para pagos que no son préstamos */}
              {!esPrestamo && (
                <div
                  style={{
                    background: "var(--paper)",
                    border: "1px solid var(--line)",
                    borderRadius: 10,
                    padding: "9px 12px",
                    marginBottom: 10,
                    fontSize: 11.5,
                    color: "var(--ink-soft)",
                    display: "flex",
                    flexDirection: "column",
                    gap: 4,
                  }}
                >
                  {esLote ? (
                    <div style={{ display: "flex", flexDirection: "column", gap: 3, maxHeight: 110, overflowY: "auto" }}>
                      {itemsLote.map((itemLote) => (
                        <div key={itemLote.key} style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                          <span style={{ color: "var(--ink)", fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            • {itemLote.nombre}
                          </span>
                          <span className="despensa-mono" style={{ fontWeight: 600, flexShrink: 0 }}>
                            {formatMoney(itemLote.monto)}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <>
                      {it?.esEvento && it.fechaEvento && (
                        <div>
                          Fecha de cita/evento: <strong style={{ color: "var(--ink)" }}>{formatoFechaCuota(it.fechaEvento)}</strong>
                          {it.horaEvento ? ` · ${it.horaEvento}` : ""}
                        </div>
                      )}
                      {it?.entidadName && (
                        <div>
                          Entidad / Lugar: <strong style={{ color: "var(--ink)" }}>{it.entidadName}</strong>
                        </div>
                      )}
                      <div>
                        Concepto: <strong style={{ color: "var(--ink)" }}>{it?.esEvento ? (it.categoriaGasto || it.nombre) : it?.nombre}</strong>
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* Selector obligatorio de cuenta origen según fondos disponibles */}
              {evalCuentas.cuentas.length > 0 && (
                <div style={{ marginBottom: 12 }}>
                  <div style={{ fontSize: 11.5, color: "var(--ink)", fontWeight: 700, marginBottom: 6 }}>
                    Selecciona la cuenta de donde vienen los fondos:
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 220, overflowY: "auto" }}>
                    {evalCuentas.cuentas.map((c) => {
                      const seleccionada = seleccionCuentaId === c.id;
                      const alcanza = c.suficiente;
                      const esSugerida = evalCuentas.cuentaSugeridaId === c.id;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() =>
                            setModalTransferencia((prev) => ({ ...prev, cuentaOrigenId: c.id }))
                          }
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 8,
                            padding: "8px 10px",
                            borderRadius: 9,
                            border: `1.5px solid ${seleccionada ? (alcanza ? "var(--sage)" : "var(--stamp)") : "var(--line)"}`,
                            background: seleccionada ? (alcanza ? "var(--sage-bg)" : "var(--stamp-bg)") : "var(--paper)",
                            cursor: "pointer",
                            textAlign: "left",
                            opacity: !alcanza && !seleccionada ? 0.75 : 1,
                          }}
                        >
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: 12.5, fontWeight: 600, color: "var(--ink)", display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                              <span>{c.nombre}</span>
                              {esSugerida && (
                                <span
                                  className="despensa-mono"
                                  style={{
                                    fontSize: 9.5,
                                    fontWeight: 700,
                                    padding: "1px 6px",
                                    borderRadius: 8,
                                    background: "var(--sage-bg)",
                                    color: "var(--sage)",
                                    border: "1px solid var(--sage)",
                                  }}
                                >
                                  Sugerida
                                </span>
                              )}
                            </div>
                            <div style={{ fontSize: 10.5, color: "var(--ink-soft)" }}>
                              {c.entidadName || "Banco"} · {c.tipo}
                              {c.numeroCuenta ? ` · ${c.numeroCuenta}` : ""}
                            </div>
                          </div>
                          <div style={{ textAlign: "right", flexShrink: 0 }}>
                            <div className="despensa-mono" style={{ fontSize: 12.5, fontWeight: 700, color: alcanza ? "var(--sage)" : "var(--stamp)" }}>
                              {formatMoney(c.saldoDisponible)}
                            </div>
                            <div style={{ fontSize: 10, fontWeight: 600, color: alcanza ? "var(--sage)" : "var(--stamp)" }}>
                              {alcanza
                                ? (seleccionada && montoTotal > 0 ? `Quedará: ${formatMoney(c.saldoDisponible - montoTotal)}` : "Fondos suficientes")
                                : `Faltan ${formatMoney(c.faltante)}`}
                            </div>
                          </div>
                        </button>
                      );
                    })}

                    <button
                      type="button"
                      onClick={() =>
                        setModalTransferencia((prev) => ({ ...prev, cuentaOrigenId: "__SIN_CUENTA__" }))
                      }
                      style={{
                        padding: "8px 10px",
                        borderRadius: 9,
                        border: `1.5px solid ${seleccionCuentaId === "__SIN_CUENTA__" ? "var(--ink)" : "var(--line)"}`,
                        background: seleccionCuentaId === "__SIN_CUENTA__" ? "var(--paper)" : "transparent",
                        fontSize: 11.5,
                        fontWeight: seleccionCuentaId === "__SIN_CUENTA__" ? 600 : 500,
                        color: seleccionCuentaId === "__SIN_CUENTA__" ? "var(--ink)" : "var(--ink-soft)",
                        textAlign: "left",
                        cursor: "pointer",
                      }}
                    >
                      Efectivo / Otra fuente externa (sin descontar de mis cuentas)
                    </button>
                  </div>

                  {saldoInsuficiente && (
                    <div style={{ fontSize: 11, marginTop: 6, color: "var(--stamp)", fontWeight: 600 }}>
                      Fondos insuficientes en {cuentaOrigenSel.nombre} ({formatMoney(cuentaOrigenSel.saldoDisponible)} disponibles). Elige otra cuenta o Efectivo.
                    </div>
                  )}
                  {sinCuentaElegida && (
                    <div style={{ fontSize: 11, marginTop: 6, color: "var(--ink-soft)" }}>
                      Elige una cuenta bancaria con fondos o la opción de Efectivo para continuar.
                    </div>
                  )}
                </div>
              )}

              {/* Mensaje breve centrado */}
              <div style={{ fontSize: 11, color: "var(--ink-soft)", marginBottom: 14, lineHeight: 1.35, textAlign: "center" }}>
                {esPrestamo
                  ? "💡 Transfiere desde la app de tu banco y confirma al terminar para registrar el pago."
                  : "💡 El monto se descontará automáticamente del saldo disponible de la cuenta elegida."}
              </div>

              {/* Acciones compactas centralizadas */}
              <div style={{ display: "flex", gap: 10, justifyContent: "center", alignItems: "center", width: "100%" }}>
                <button
                  type="button"
                  onClick={() => setModalTransferencia(null)}
                  style={{
                    flex: 1,
                    padding: "9px 16px",
                    fontSize: 12.5,
                    fontWeight: 500,
                    background: "var(--card)",
                    color: "var(--ink-soft)",
                    border: "1px solid var(--line)",
                    borderRadius: 8,
                    cursor: "pointer",
                    textAlign: "center",
                  }}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={confirmarDeshabilitado}
                  onClick={async () => {
                    const cta = cuentaOrigenSel;
                    const lote = itemsLote;
                    const item = it;
                    setModalTransferencia(null);
                    if (esLote && lote) {
                      setConfirmandoLote(true);
                      try {
                        for (const itemLote of lote) {
                          await confirmarPagoItem(itemLote, cta);
                        }
                      } finally {
                        setConfirmandoLote(false);
                        salirModoSeleccion();
                      }
                    } else if (item) {
                      await confirmarPagoItem(item, cta);
                    }
                  }}
                  style={{
                    flex: 2,
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                    padding: "9px 18px",
                    fontSize: 12.5,
                    fontWeight: 600,
                    background: confirmarDeshabilitado ? "var(--line)" : "var(--sage)",
                    color: "#fff",
                    border: "none",
                    borderRadius: 8,
                    cursor: confirmarDeshabilitado ? "not-allowed" : "pointer",
                    boxShadow: confirmarDeshabilitado ? "none" : "0 2px 8px rgba(16, 185, 129, 0.3)",
                    textAlign: "center",
                  }}
                >
                  <Check size={14} /> {confirmandoLote ? "Confirmando…" : "Confirmar pago realizado"}
                </button>
              </div>
            </div>
          </div>
        );

        return typeof document !== "undefined" ? createPortal(modalContent, document.body) : modalContent;
      })()}

      <ModalEnviarReporteEmail
        isOpen={showEmailModal}
        onClose={() => setShowEmailModal(false)}
        periodo={periodo}
        items={items}
        totales={totales}
        resumenPorMetodo={resumenPorMetodo}
        diasCobro={diasCobro}
        userEmail={userEmail || "iventuramena@gmail.com"}
        categoriasGasto={categoriasGasto}
        presupuesto={presupuesto}
        prestamos={prestamos}
        tarjetas={tarjetas}
        presupuestoYear={presupuestoYear}
        movimientos={movimientos}
        estrategiaDeudas={estrategiaDeudas}
        tipoCambio={tipoCambio}
        pagoRapido={pagoRapido}
        fuentesIngreso={fuentesIngreso}
        overridesLocales={overridesLocales}
        eventos={eventos}
      />

      <ModalSegmentadorExtraordinario
        isOpen={Boolean(segmentadorAbiertoKey)}
        onClose={() => setSegmentadorAbiertoKey(null)}
        year={periodo.year}
        fuentesIngreso={fuentesIngreso}
        ingresosPuntuales={ingresosPuntuales}
        vacaciones={vacaciones}
        diasCobro={diasCobro}
        tarjetas={tarjetas}
        prestamos={prestamos}
        metasAhorro={metasAhorro}
        cuentas={cuentas}
        categoriasGasto={categoriasGasto}
        movimientos={movimientos}
        tipoCambio={tipoCambio}
        asignacionesExtraordinarias={asignacionesExtraordinarias}
        eventoKeyInicial={segmentadorAbiertoKey}
      />

      {modalEjecutarAsig &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => {
              if (e.target === e.currentTarget && !ejecutandoAsigSaving) setModalEjecutarAsig(null);
            }}
            style={{
              position: "fixed",
              inset: 0,
              zIndex: 10050,
              background: "rgba(0,0,0,0.65)",
              backdropFilter: "blur(4px)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: 16,
            }}
          >
            <div
              style={{
                width: "100%",
                maxWidth: 430,
                background: "var(--card)",
                border: "1px solid var(--line)",
                borderRadius: 14,
                padding: 18,
                boxShadow: "0 16px 40px rgba(0,0,0,0.4)",
              }}
            >
              <div style={{ fontSize: 15, fontWeight: 700, color: "var(--ink)", marginBottom: 4 }}>
                Confirmar abono del ingreso extraordinario
              </div>
              <div style={{ fontSize: 12.5, color: "var(--ink-soft)", marginBottom: 12 }}>
                {modalEjecutarAsig.asig.destinoNombre} ·{" "}
                <strong className="despensa-mono" style={{ color: "var(--ink)" }}>
                  {modalEjecutarAsig.asig.moneda === "USD"
                    ? `US$${Number(modalEjecutarAsig.asig.montoOriginal).toFixed(2)} (${formatMoney(modalEjecutarAsig.asig.montoDOP)})`
                    : formatMoney(modalEjecutarAsig.asig.montoDOP)}
                </strong>
              </div>
              <label style={{ fontSize: 11, color: "var(--ink-soft)", display: "block", marginBottom: 4 }}>
                Cuenta de origen de los fondos
              </label>
              <select
                value={modalEjecutarAsig.cuentaOrigenId}
                onChange={(e) => setModalEjecutarAsig((prev) => ({ ...prev, cuentaOrigenId: e.target.value }))}
                style={{ width: "100%", padding: "8px 10px", borderRadius: 8, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink)", fontSize: 12.5, marginBottom: 14 }}
              >
                {evaluarCuentasParaPago(
                  cuentas,
                  movimientos,
                  Number(modalEjecutarAsig.asig.montoDOP) || 0,
                  {},
                  prestamos
                ).cuentas.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre} · Disp: {formatMoney(c.saldoDisponible)}
                  </option>
                ))}
                <option value="__SIN_CUENTA__">Efectivo / Fuente externa (sin descontar de cuentas)</option>
              </select>
              <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
                <button
                  type="button"
                  disabled={ejecutandoAsigSaving}
                  onClick={() => setModalEjecutarAsig(null)}
                  style={{ padding: "8px 14px", borderRadius: 8, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink-soft)", fontSize: 12.5, cursor: "pointer" }}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={ejecutandoAsigSaving}
                  onClick={() => {
                    const cta =
                      modalEjecutarAsig.cuentaOrigenId && modalEjecutarAsig.cuentaOrigenId !== "__SIN_CUENTA__"
                        ? cuentas.find((c) => c.id === modalEjecutarAsig.cuentaOrigenId) || null
                        : null;
                    ejecutarAsigFinal(modalEjecutarAsig.asig, cta);
                  }}
                  style={{ padding: "8px 16px", borderRadius: 8, border: "none", background: "var(--sage)", color: "#fff", fontSize: 12.5, fontWeight: 600, cursor: "pointer" }}
                >
                  {ejecutandoAsigSaving ? "Registrando…" : "Registrar pago"}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
      </div>
    </div>
  );
}
