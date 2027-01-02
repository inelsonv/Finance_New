import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, Check, X, Landmark, Wallet, Banknote, CreditCard, ArrowLeftRight, HelpCircle, Briefcase, Mail, Send, Trash2, ChevronDown, ChevronUp, BarChart3, Copy, RotateCcw, Calendar, Clock, MapPin, AlertTriangle, Lock, PiggyBank, ShoppingCart, ArrowRight, ExternalLink, Fuel, SquareParking, UtensilsCrossed, Coffee, Dumbbell, Church, Wrench, Car, Scissors, HeartPulse, Stethoscope, Pill, Repeat, Wifi, Home, ShoppingBag, Shirt, GraduationCap, Baby, Dog, Gift, Plane, Bus, Music, Film, Gamepad2, BookOpen, Receipt, WashingMachine, Refrigerator, Tv, Fan, Flame, Zap, Droplets, Shield, User, RefreshCw } from "lucide-react";
import ModalEnviarReporteEmail from "./ModalEnviarReporteEmail.jsx";
import ModalReportarIngresoQuincena from "./ModalReportarIngresoQuincena.jsx";
import GmailPagosSyncModal from "./GmailPagosSyncModal.jsx";
import EntidadLogoBadge from "./EntidadLogoBadge.jsx";
import { iconoParaCategoria } from "../lib/categoriaIconos";
import { inferirCategoriaSuperior, iconoParaCategoriaSuperior } from "../lib/categoriaSuperior";
import { generarItemsPeriodo, generarPlanChecklistPeriodo, agruparItemsChecklist } from "../lib/generadorChecklistItems";
import { watchChecklistPeriodo, setChecklistItem, addMovimiento, registrarPagoCuotaPrestamoAtomico, enlazarMovimientoACuotaChecklist, setPrestamoQuincenaOverride, quitarPrestamoQuincenaOverride, setPrestamoCuotaPersonalizadaFechaOverride, quitarPrestamoCuotaPersonalizadaFechaOverride, watchPagoRapido, setPresupuestoCelda, setPresupuestoCeldaCompartida, watchTransferenciasPresupuesto, moverGastoQuincena, revertirMoverGastoQuincena, updateCategoriaGasto, addCategoriaGasto, watchWhatsappNotifConfig, watchPresupuestoAnual, watchPresupuestoCompartido, watchEstadoPresupuestoCompartido, updateEvento, updateEventoEstado, updateSeguro, quitarPrestamoPresupuestoCelda } from "../lib/db";
import { buscarPagosSinEnlazarParaCuota } from "../lib/prestamoEstado";
import { construirPlanCuotasActualizado } from "../lib/seguroCuotas";
import { formatearSaldoLealtad } from "../lib/programasLealtad";
import { abrirNotificacionWhatsapp } from "../lib/whatsappNotif";
import { WhatsAppIcon } from "./WhatsAppIcon.jsx";
import { lanzarCoheteHaciaPuntos } from "../lib/coheteVolando";
import { calcularResumenQuincena } from "../lib/quincenaResumen";
import { ingresoMensualNeto } from "../lib/deduccionesLey";
import { calcularPresupuestoIngresosAnual } from "../lib/presupuestoIngreso";
import { calcularPeriodoPagoTarjeta } from "../lib/tarjetaCiclos";
import { periodoActualConfigurado, periodoAdyacenteConfigurado, rangoFechasQuincenaConfigurado, clasificarFecha, fechaStrEnZona } from "../lib/quincenaConfig";
import { consumoPresupuesto } from "../lib/presupuestoConsumo";
import { confirm } from "../lib/confirm";
import { GASTO_CATS_FIJO } from "../lib/categorias";
import { evaluarCuentasParaPago, calcularSaldoPendientePrestamo } from "../lib/cuentasSaldo";
import { pagadoDePrestamo, tituloPrestamo } from "../lib/endeudamiento";
import { evaluarReglaAhorroObligatorio, esItemAhorro, esItemDeuda } from "../lib/ahorroObligatorio";
import { normalizarUrlExterna, etiquetaDominioUrl } from "../lib/urlUtils";
import { esGastoConTarjeta } from "../lib/gastoConTarjeta";

const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
// Monto de un ítem en su moneda: el corte en dólares de una tarjeta va en US$.
function fmtUSD(n) {
  return `US$${(Number(n) || 0).toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtMontoItem(it, valor) {
  return it?.montoUSD != null ? fmtUSD(valor ?? it.montoUSD) : formatMoney(valor ?? it?.monto);
}

// Total de un grupo: pesos y, aparte, lo que haya en dólares.
function fmtTotalGrupo(grupo) {
  const usd = grupo.items.reduce((s, it) => s + (Number(it.montoUSD) || 0), 0);
  return usd > 0 ? `${formatMoney(grupo.total)} · ${fmtUSD(usd)}` : formatMoney(grupo.total);
}

const METODOS = ["Efectivo", "Transferencia", "Tarjeta de crédito", "Débito", "Descuento Nómina", "Otro"];
const METODO_ICONS = {
  Efectivo: Banknote,
  Transferencia: ArrowLeftRight,
  Tarjeta: CreditCard,
  "Tarjeta de crédito": CreditCard,
  Débito: Landmark,
  "Descuento Nómina": Briefcase,
  Otro: HelpCircle,
  "Sin definir": HelpCircle,
};

const CAT_ICON_PALETTE = [
  "#2d6a4f",
  "#2b6f73",
  "#2b5f8a",
  "#5c4b8a",
  "#9a6b24",
  "#8c4a32",
];

function hashTextoSimple(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (h * 31 + str.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

const ICONOS_CATEGORIA_CHECKLIST = {
  fuel: Fuel,
  parking: SquareParking,
  utensils: UtensilsCrossed,
  coffee: Coffee,
  dumbbell: Dumbbell,
  church: Church,
  wrench: Wrench,
  car: Car,
  landmark: Landmark,
  scissors: Scissors,
  heartpulse: HeartPulse,
  stethoscope: Stethoscope,
  pill: Pill,
  repeat: Repeat,
  creditcard: CreditCard,
  wifi: Wifi,
  home: Home,
  shoppingbag: ShoppingBag,
  shirt: Shirt,
  graduationcap: GraduationCap,
  baby: Baby,
  dog: Dog,
  gift: Gift,
  plane: Plane,
  bus: Bus,
  music: Music,
  film: Film,
  gamepad: Gamepad2,
  book: BookOpen,
  receipt: Receipt,
  washingmachine: WashingMachine,
  refrigerator: Refrigerator,
  tv: Tv,
  fan: Fan,
  flame: Flame,
  zap: Zap,
};

const ICONOS_SUPERIOR_CHECKLIST = {
  car: Car,
  home: Home,
  utensils: UtensilsCrossed,
  wifi: Wifi,
  heartpulse: HeartPulse,
  user: User,
  film: Film,
  landmark: Landmark,
};

function resolverIconoCategoriaChecklist(it, categoriasGasto = []) {
  if (!it) return Wallet;
  if (it.esOrdenCompra) return ShoppingCart;
  if (it.esTarjeta) return CreditCard;
  if (it.esPrestamo) return Landmark;
  if (it.esMetaAhorro || esItemAhorro(it)) return PiggyBank;
  if (it.esDiezmo) return Church;
  if (it.esRenovacion) return RefreshCw;
  if (it.esSeguroCuota) return Shield;

  const nombreCat = String(
    it.categoria || it.categoriaPresupuestoKey || it.categoriaGasto || it.nombre || ""
  ).trim();

  if (nombreCat) {
    const iconKey = iconoParaCategoria(nombreCat);
    if (iconKey && iconKey !== "receipt" && ICONOS_CATEGORIA_CHECKLIST[iconKey]) {
      return ICONOS_CATEGORIA_CHECKLIST[iconKey];
    }

    const lower = nombreCat.toLowerCase();
    if (/supermercado|despensa|mercado|v[ií]veres/i.test(lower)) return ShoppingCart;
    if (/luz|electricidad|energ[ií]a|edenorte|edesur|edeeste/i.test(lower)) return Zap;
    if (/agua|coraasan|caasd|inapa|basura/i.test(lower)) return Droplets;
    if (/seguro|p[oó]liza/i.test(lower)) return Shield;
    if (/ahorro|emergencia|inversi|meta/i.test(lower)) return PiggyBank;

    if (it.esEvento && it.icon) return it.icon;

    const catMatch = Array.isArray(categoriasGasto)
      ? categoriasGasto.find((c) => {
          const n = String(c?.nombre || c?.name || "").trim().toLowerCase();
          return n && n === lower;
        })
      : null;
    const superior = inferirCategoriaSuperior(nombreCat, catMatch?.categoriaSuperior);
    const supIconKey = iconoParaCategoriaSuperior(superior);
    if (ICONOS_SUPERIOR_CHECKLIST[supIconKey]) {
      return ICONOS_SUPERIOR_CHECKLIST[supIconKey];
    }
  }

  return it.icon || Wallet;
}

function resolverColorCategoriaChecklist(it, categoriasGasto = []) {
  const nombreCat = String(
    it?.categoria || it?.categoriaPresupuestoKey || it?.categoriaGasto || it?.nombre || ""
  ).trim();
  const lower = nombreCat.toLowerCase();
  if (Array.isArray(categoriasGasto) && lower) {
    const match = categoriasGasto.find((c) => {
      const n = String(c?.nombre || c?.name || "").trim().toLowerCase();
      return n && n === lower;
    });
    if (match?.color && /^#[0-9a-f]{3,8}$/i.test(String(match.color).trim())) {
      return String(match.color).trim();
    }
  }
  if (it?.esTarjeta) return "#6d28d9";
  if (it?.esPrestamo) return "#b45309";
  if (it?.esAhorro || /ahorro|emergencia|inversi|meta/i.test(lower)) return "#15803d";
  if (/super|despensa|mercado|aliment/i.test(lower)) return "#0f766e";
  if (/comida|almuerzo|restaur|cena|caf/i.test(lower)) return "#c2410c";
  if (/combustible|gasolina|transport|uber|peaje|vehic|carro/i.test(lower)) return "#1d4ed8";
  if (/salud|farmacia|medic|seguro|clinic/i.test(lower)) return "#047857";
  if (/luz|agua|internet|tel[eé]fono|cel|streaming|netflix|spotif|servicio|alquiler|casa|hogar/i.test(lower)) return "#4338ca";
  if (/diezmo|ofrenda|donaci/i.test(lower)) return "#a16207";
  if (/evento|cumple|regalo|vacaci|viaje/i.test(lower)) return "#0369a1";
  return CAT_ICON_PALETTE[hashTextoSimple(lower || "pago") % CAT_ICON_PALETTE.length];
}

function ChecklistItemAvatar({
  it,
  entidad = null,
  categoriasGasto = [],
  size = 34,
  pagado = false,
  badgeBorderColor = "var(--card)",
}) {
  const IconComp = resolverIconoCategoriaChecklist(it, categoriasGasto);
  const bg = resolverColorCategoriaChecklist(it, categoriasGasto);
  const entidadConNombre =
    entidad && (entidad.name || entidad.nombre)
      ? entidad.name
        ? entidad
        : { ...entidad, name: entidad.nombre }
      : null;
  const badgeSize = Math.max(15, Math.round(size * 0.48));

  return (
    <span
      className="despensa-clm-avatar-wrap"
      style={{
        position: "relative",
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        width: size,
        height: size,
        flexShrink: 0,
        opacity: pagado ? 0.72 : 1,
      }}
    >
      <span
        className="despensa-clm-cat-circle"
        style={{
          width: size,
          height: size,
          background: bg,
        }}
        aria-hidden="true"
      >
        <IconComp size={Math.round(size * 0.48)} strokeWidth={2.1} color="#ffffff" />
      </span>
      {entidadConNombre && (
        <span
          className="despensa-clm-entidad-mini"
          style={{
            position: "absolute",
            right: -3,
            bottom: -3,
            display: "inline-flex",
            lineHeight: 0,
            borderRadius: "50%",
            boxShadow: "0 1px 2.5px rgba(0, 0, 0, 0.24)",
          }}
        >
          <EntidadLogoBadge
            entidad={entidadConNombre}
            size={badgeSize}
            borderColor={badgeBorderColor}
          />
        </span>
      )}
    </span>
  );
}

function resolverEntidadChecklistItem(it, entidades = [], prestamos = [], tarjetas = [], contratos = []) {
  if (!it) return null;
  const listaEntidades = Array.isArray(entidades) ? entidades : [];
  const listaPrestamos = Array.isArray(prestamos) ? prestamos : [];
  const listaTarjetas = Array.isArray(tarjetas) ? tarjetas : [];
  const listaContratos = Array.isArray(contratos) ? contratos : [];

  const prestamoMatch = it.prestamoId ? listaPrestamos.find((p) => p.id === it.prestamoId) : null;
  const tarjetaMatch = it.tarjetaId ? listaTarjetas.find((t) => t.id === it.tarjetaId) : null;
  const contratoMatch = it.contratoId ? listaContratos.find((c) => c.id === it.contratoId) : null;

  const entidadId = it.entidadId || prestamoMatch?.entidadId || tarjetaMatch?.entidadId || contratoMatch?.entidadId || null;
  if (entidadId) {
    const porId = listaEntidades.find((e) => e.docId === entidadId || e.id === entidadId);
    if (porId) return porId;
  }

  const entidadName = String(
    it.entidadName ||
      prestamoMatch?.entidad ||
      prestamoMatch?.banco ||
      tarjetaMatch?.entidadName ||
      tarjetaMatch?.banco ||
      contratoMatch?.entidadName ||
      contratoMatch?.proveedor ||
      ""
  ).trim();

  if (entidadName) {
    const lower = entidadName.toLowerCase();
    const porNombre = listaEntidades.find((e) => {
      const n = String(e.name || e.nombre || "").trim().toLowerCase();
      return n && (n === lower || n.includes(lower) || lower.includes(n));
    });
    if (porNombre) return porNombre;
  }

  const tituloLower = String(it.nombre || "").trim().toLowerCase();
  if (tituloLower && listaEntidades.length > 0) {
    const porTituloExacto = listaEntidades.find((e) => {
      const n = String(e.name || e.nombre || "").trim().toLowerCase();
      return n && n === tituloLower;
    });
    if (porTituloExacto) return porTituloExacto;

    const porTituloConLogo = listaEntidades.find((e) => {
      const n = String(e.name || e.nombre || "").trim().toLowerCase();
      if (!n || n.length < 3) return false;
      const tieneLogo = Boolean(e.logoUrl) || /bravo/i.test(n);
      if (!tieneLogo) return false;
      return tituloLower.includes(n);
    });
    if (porTituloConLogo) return porTituloConLogo;
  }

  if (it.entidadObj && (it.entidadObj.name || it.entidadObj.nombre)) {
    return it.entidadObj;
  }

  if (entidadName && (it.entidadId || it.esPrestamo || it.esTarjeta || it.contratoId || it.esEvento || it.esRenovacion || it.esSeguroCuota || it.esOrdenCompra)) {
    return { name: entidadName };
  }

  return null;
}

function resolverUrlPagoChecklistItem(it, entidad = null, categoriasGasto = []) {
  const directa = normalizarUrlExterna(it?.urlPago);
  if (directa) return directa;
  const deEntidad = normalizarUrlExterna(entidad?.urlPago);
  if (deEntidad) return deEntidad;
  if (Array.isArray(categoriasGasto) && categoriasGasto.length > 0) {
    const nombresBuscar = [it?.categoriaGasto, it?.nombre]
      .map((v) => String(v || "").trim().toLowerCase())
      .filter(Boolean);
    for (const lower of nombresBuscar) {
      const cat = categoriasGasto.find(
        (c) => String(c?.nombre || c?.name || "").trim().toLowerCase() === lower
      );
      const deCat = normalizarUrlExterna(cat?.urlPago);
      if (deCat) return deCat;
    }
  }
  return "";
}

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

function periodoActual(diasCobro) {
  return periodoActualConfigurado(diasCobro);
}

function compararPeriodos(a, b) {
  if (!a || !b) return 0;
  if (a.year !== b.year) return a.year - b.year;
  if (a.month !== b.month) return a.month - b.month;
  const qa = parseInt(String(a.quincena || "Q1").replace("Q", ""), 10) || 1;
  const qb = parseInt(String(b.quincena || "Q1").replace("Q", ""), 10) || 1;
  return qa - qb;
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
  renovaciones = [],
  seguros = [],
  diezmoConfig = null,
  ahorroConfig = null,
  asignacionesExtraordinarias = [],
  diasCobro,
  movimientos,
  estrategiaDeudas,
  tipoCambio,
  onOpenPrestamo,
  onOpenOrden,
  onNavigate,
  userEmail,
  entidades = [],
  cuentas = [],
  ordenesCompra = [],
  products = [],
  ingresosReportados = [],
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

  const [hoyFechaStr, setHoyFechaStr] = useState(() => fechaStrEnZona(new Date()));

  useEffect(() => {
    const actualizarHoy = () => {
      const actual = fechaStrEnZona(new Date());
      setHoyFechaStr((prev) => (prev === actual ? prev : actual));
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") actualizarHoy();
    };
    window.addEventListener("focus", actualizarHoy);
    document.addEventListener("visibilitychange", onVisibility);
    const timer = window.setInterval(actualizarHoy, 60000);
    return () => {
      window.removeEventListener("focus", actualizarHoy);
      document.removeEventListener("visibilitychange", onVisibility);
      window.clearInterval(timer);
    };
  }, []);

  const periodoHoy = useMemo(
    () => clasificarFecha(hoyFechaStr, diasCobro) || periodoActual(diasCobro),
    [hoyFechaStr, diasCobro]
  );

  const rangoPeriodoActual = useMemo(
    () => rangoFechasQuincenaConfigurado(periodo.year, periodo.month, periodo.quincena, diasCobro),
    [periodo.year, periodo.month, periodo.quincena, diasCobro]
  );

  const esPeriodoFuturo = useMemo(
    () => compararPeriodos(periodo, periodoHoy) > 0,
    [periodo, periodoHoy]
  );

  const fechaHabilitacionTexto = rangoPeriodoActual?.fechaInicio
    ? formatoFechaCuota(rangoPeriodoActual.fechaInicio)
    : `${MESES[periodo.month - 1]} ${periodo.year}`;

  const [showReportarIngresoModal, setShowReportarIngresoModal] = useState(false);
  const [reportesLocales, setReportesLocales] = useState({});

  const reporteIngresoPeriodo = useMemo(() => {
    if (reportesLocales[periodoKey]) return reportesLocales[periodoKey];
    if (!Array.isArray(ingresosReportados)) return null;
    return (
      ingresosReportados.find(
        (r) =>
          r &&
          (r.periodoKey === periodoKey ||
            (Number(r.year) === Number(periodo.year) &&
              Number(r.month) === Number(periodo.month) &&
              String(r.quincena || "").toUpperCase() === String(periodo.quincena || "").toUpperCase()))
      ) || null
    );
  }, [reportesLocales, ingresosReportados, periodoKey, periodo.year, periodo.month, periodo.quincena]);

  const ingresoQuincenaReportado = Boolean(
    reporteIngresoPeriodo && Number(reporteIngresoPeriodo.montoNeto) > 0
  );
  const bloqueaPorIngresoSinReportar = !esPeriodoFuturo && !ingresoQuincenaReportado;

  const montoEstimadoIngresoPeriodo = useMemo(() => {
    try {
      const resumenIng = calcularPresupuestoIngresosAnual({
        fuentesIngreso: fuentesIngreso || [],
        ingresosPuntuales: ingresosPuntuales || [],
        vacaciones: vacaciones || [],
        year: periodo.year,
        diasCobro,
        ingresosReportados,
      });
      return (
        Number(resumenIng?.ingresosPorQuincena?.[`${periodo.month}-${periodo.quincena}`]?.total) || 0
      );
    } catch {
      return 0;
    }
  }, [fuentesIngreso, ingresosPuntuales, vacaciones, periodo.year, periodo.month, periodo.quincena, diasCobro, ingresosReportados]);

  const fechaCobroPeriodo = rangoPeriodoActual?.fechaInicio || hoyFechaStr;

  const tarjetasCreditoActivas = useMemo(
    () =>
      (tarjetas || []).filter(
        (t) =>
          t &&
          t.tipoTarjeta !== "Débito" &&
          t.estado !== "Cancelada" &&
          t.estado !== "Bloqueada"
      ),
    [tarjetas]
  );

  const [esMovil, setEsMovil] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia("(max-width: 768px)").matches : false
  );
  const [itemMovilDetalleKey, setItemMovilDetalleKey] = useState(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(max-width: 768px)");
    const onChange = (e) => setEsMovil(e.matches);
    setEsMovil(mq.matches);
    if (mq.addEventListener) mq.addEventListener("change", onChange);
    else mq.addListener(onChange);
    return () => {
      if (mq.removeEventListener) mq.removeEventListener("change", onChange);
      else mq.removeListener(onChange);
    };
  }, []);

  useEffect(() => {
    setItemMovilDetalleKey(null);
  }, [periodoKey]);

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

  const { items, cuotasOcultas } = useMemo(() => {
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
      metasAhorro,
      renovaciones,
      seguros,
      diezmoConfig,
      ahorroConfig,
      cuentas,
      entidades,
      ordenesCompra,
      products,
      checklist,
      overridesLocales,
      diasCobro,
    });
  }, [categoriasGasto, presupuestoEfectivo, prestamos, tarjetas, contratos, eventos, periodo, movimientos, diasCobro, estrategiaDeudas, tipoCambio, pagoRapido, fuentesIngreso, ingresosPuntuales, vacaciones, asignacionesExtraordinarias, metasAhorro, renovaciones, seguros, diezmoConfig, ahorroConfig, cuentas, entidades, ordenesCompra, products, checklist, overridesLocales]);

  const esItemPagado = (it) => {
    // Regla 2: Una cuota de préstamo solo está pagada si existe un movimiento real enlazado/asignado
    // que cubra la cuota (nunca por una marca vieja del checklist sin movimiento).
    if (it.esPrestamo) {
      return Boolean(it.pagadoPorMovimiento && !it.esPagoParcial);
    }
    // El corte de una tarjeta también depende solo de los pagos reales.
    if (it.esCorteTarjeta) return Boolean(it.pagadoPorMovimiento);
    if (it.bloqueadoPagado || it.pagadoPorMovimiento) return true;
    const saved = checklist?.items?.[it.key]?.pagado;
    return saved !== undefined ? Boolean(saved) : Boolean(it.completadoEnCalendario);
  };

  const esConTarjeta = (it) => esGastoConTarjeta(it, checklist?.items?.[it.key]?.metodoPago);

  const { itemsPendientes, itemsPagados } = useMemo(() => {
    const pendientes = [];
    const pagados = [];
    for (const it of items) {
      if (esItemPagado(it)) pagados.push(it);
      else pendientes.push(it);
    }
    return { itemsPendientes: pendientes, itemsPagados: pagados };
  }, [items, checklist]);

  const reglaAhorro = useMemo(
    () =>
      evaluarReglaAhorroObligatorio({
        ahorroConfig,
        fuentesIngreso,
        prestamos,
        tarjetas,
        movimientos,
        periodo,
        diasCobro,
      }),
    [ahorroConfig, fuentesIngreso, prestamos, tarjetas, movimientos, periodo, diasCobro]
  );

  const deudasPendientes = useMemo(() => itemsPendientes.filter(esItemDeuda), [itemsPendientes]);
  const ahorrosPendientes = useMemo(() => itemsPendientes.filter(esItemAhorro), [itemsPendientes]);
  const noAhorrosPendientes = useMemo(() => itemsPendientes.filter((it) => !esItemAhorro(it)), [itemsPendientes]);
  const totalDeudasPendientes = useMemo(
    () => deudasPendientes.reduce((s, it) => s + (Number(it.monto) || 0), 0),
    [deudasPendientes]
  );
  const [ahorroRapidoToast, setAhorroRapidoToast] = useState(null);
  const [carnetSeguroToast, setCarnetSeguroToast] = useState(null);
  const [guardandoAhorroRapido, setGuardandoAhorroRapido] = useState(false);

  const mostrarAvisoPeriodoFuturo = () => {
    setAhorroRapidoToast(
      `Este período aún no ha iniciado. Podrás marcar pagos de esta quincena a partir del ${fechaHabilitacionTexto}.`
    );
    setTimeout(() => setAhorroRapidoToast(null), 5000);
  };

  const mostrarAvisoIngresoSinReportar = (abrirModal = true) => {
    setAhorroRapidoToast(
      `Primero debes reportar el ingreso neto de ${MESES[periodo.month - 1]} ${periodo.quincena} para poder marcar pagos en el checklist.`
    );
    setTimeout(() => setAhorroRapidoToast(null), 5500);
    if (abrirModal) setShowReportarIngresoModal(true);
  };

  const registrarAhorroObligatorioRapido = async () => {
    if (esPeriodoFuturo) {
      mostrarAvisoPeriodoFuturo();
      return;
    }
    if (!ingresoQuincenaReportado) {
      mostrarAvisoIngresoSinReportar(true);
      return;
    }
    const monto = Math.max(Math.round(reglaAhorro.faltanteAhorro || reglaAhorro.montoMinimo), 1);
    const itemAhorroRapido = {
      key: `ahorro-obligatorio-${periodoKey}`,
      nombre: `Ahorro obligatorio (${periodo.quincena} ${MESES[periodo.month - 1]})`,
      monto,
      esMetaAhorro: true,
      esAhorroObligatorioRapido: true,
      clasificacion: "Fijo",
      metodoDefault: "Transferencia",
    };

    if (cuentas && cuentas.length > 0) {
      setModalTransferencia({
        item: itemAhorroRapido,
        itemsLote: null,
        montoLote: monto,
        cuentaOrigenId: null,
        metodoPago: "Transferencia",
        metodoSugerido: "Transferencia",
        tarjetaCreditoId: null,
        fechaPago: fechaStrEnZona(new Date()),
      });
      return;
    }

    const ok = await confirm(
      `¿Registrar un ahorro de ${formatMoney(monto)} para cumplir tu ahorro obligatorio y desbloquear el Checklist?`,
      { confirmLabel: "Registrar ahorro", danger: false }
    );
    if (!ok) return;
    setGuardandoAhorroRapido(true);
    try {
      await addMovimiento({
        type: "Gasto",
        category: "Ahorro",
        amount: monto,
        description: itemAhorroRapido.nombre,
        date: todayStr(),
        clasificacion: "Fijo",
        metodoPago: "Transferencia",
        origenChecklist: { periodoKey, itemKey: itemAhorroRapido.key },
      });
      setAhorroRapidoToast(`Ahorro de ${formatMoney(monto)} registrado. ¡Checklist desbloqueado!`);
      setTimeout(() => setAhorroRapidoToast(null), 5000);
    } finally {
      setGuardandoAhorroRapido(false);
    }
  };

  const totales = useMemo(() => {
    let total = 0;
    let pagado = 0;
    let totalUSD = 0;
    let pagadoUSD = 0;
    let conTarjeta = 0;
    for (const it of items) {
      if (it.montoUSD != null) {
        // Dólares aparte: nunca se suman a los pesos.
        totalUSD += it.montoUSD;
        pagadoUSD += Math.min(Number(it.montoAbonadoEnPeriodo) || 0, it.montoUSD);
        continue;
      }
      if (esConTarjeta(it)) {
        // Se paga después, en la línea de la tarjeta: no cuenta contra este ingreso.
        conTarjeta += Number(it.monto) || 0;
        continue;
      }
      total += it.monto;
      if (esItemPagado(it)) pagado += it.monto;
      else if ((it.esPrestamo || it.esCorteTarjeta) && it.esPagoParcial && Number(it.montoAbonadoEnPeriodo) > 0) {
        pagado += Math.min(Number(it.montoAbonadoEnPeriodo) || 0, Number(it.monto) || 0);
      }
    }
    return { total, pagado, pendiente: total - pagado, totalUSD, pagadoUSD, pendienteUSD: totalUSD - pagadoUSD, conTarjeta };
  }, [items, checklist]);

  const resumenPorMetodo = useMemo(() => {
    const map = {};
    for (const it of items) {
      if (it.montoUSD != null || it.bloqueadoPagado || (it.pagadoPorMovimiento && !it.esPagoParcial)) continue;
      const estado = checklist?.items?.[it.key] || {};
      if (esItemPagado(it)) continue;
      const metodo = estado.metodoPago || it.metodoDefault || "Sin definir";
      const montoPendiente =
        (it.esPrestamo || it.esCorteTarjeta) && it.esPagoParcial && Number(it.montoFaltante) > 0
          ? Number(it.montoFaltante)
          : it.monto;
      map[metodo] = (map[metodo] || 0) + montoPendiente;
    }
    return Object.entries(map).sort((a, b) => b[1] - a[1]);
  }, [items, checklist]);

  const [confirmandoKey, setConfirmandoKey] = useState(null);
  const [showEmailModal, setShowEmailModal] = useState(false);
  const [showGmailSyncModal, setShowGmailSyncModal] = useState(false);
  const [gmailSyncItemObjetivo, setGmailSyncItemObjetivo] = useState(null);
  const reglasGmailActivasCount = useMemo(() => {
    const catCount = (categoriasGasto || []).filter(
      (cat) => cat?.id && cat.autoPagoCorreo?.activo && cat.autoPagoCorreo?.remitente
    ).length;
    const cCount = (contratos || []).filter(
      (c) => c.estado === "Activo" && c.autoPagoCorreo?.activo && c.autoPagoCorreo?.remitente
    ).length;
    const sCount = (seguros || []).filter(
      (s) => s.estado !== "Cancelado" && s.autoPagoCorreo?.activo && s.autoPagoCorreo?.remitente
    ).length;
    return catCount + cCount + sCount;
  }, [categoriasGasto, contratos, seguros]);

  const obtenerAutoPagoCorreoItem = (it) => {
    if (!it) return null;
    if (it.contratoId) {
      const c = (contratos || []).find((x) => x.id === it.contratoId);
      if (c?.autoPagoCorreo?.activo && c.autoPagoCorreo.remitente) return c.autoPagoCorreo;
    }
    if (it.seguroId) {
      const s = (seguros || []).find((x) => x.id === it.seguroId);
      if (s?.autoPagoCorreo?.activo && s.autoPagoCorreo.remitente) return s.autoPagoCorreo;
    }
    const nombreKey = String(it.categoriaPresupuestoKey || it.nombre || "").trim().toLowerCase();
    const catMatch = (categoriasGasto || []).find(
      (cat) =>
        (it.categoriaId && cat.id === it.categoriaId) ||
        (nombreKey && String(cat.nombre || "").trim().toLowerCase() === nombreKey)
    );
    if (catMatch?.autoPagoCorreo?.activo && catMatch.autoPagoCorreo.remitente) {
      return catMatch.autoPagoCorreo;
    }
    return null;
  };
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
    // Las cuotas de préstamo eliminadas que aún se deben se muestran en "Cuotas ocultas"
    const clavesCuotasOcultas = new Set(cuotasOcultas.map((c) => c.restaurar.clave).filter(Boolean));
    for (const [k, v] of Object.entries(checklist?.items || {})) {
      if (v?.eliminado && !clavesCuotasOcultas.has(k)) {
        const identificador = (v.nombre || k).trim().toLowerCase();
        if (keysVistas.has(identificador)) continue;
        keysVistas.add(identificador);
        listElim.push({ key: k, ...v });
      }
    }
    return listElim;
  }, [checklist, cuotasOcultas]);

  const [restaurandoCuotaKey, setRestaurandoCuotaKey] = useState(null);
  const [errorRestaurarCuota, setErrorRestaurarCuota] = useState("");

  // Quita únicamente el dato que oculta esta cuota en esta quincena; no toca pagos ni otras cuotas.
  const restaurarCuotaOculta = async (cuota) => {
    const periodoTxt = `${periodo.quincena === "Q1" ? "1ra" : "2da"} quincena de ${MESES[periodo.month - 1]} ${periodo.year}`;
    const ok = await confirm(
      `¿Restaurar la cuota de ${formatMoney(cuota.monto)} de "${cuota.nombre}" en la ${periodoTxt}? ${cuota.motivo} Solo se quita ese dato; no cambian los pagos ni otras cuotas.`,
      { confirmLabel: "Restaurar cuota" }
    );
    if (!ok) return;

    const { tipo, origenKey, clave } = cuota.restaurar;
    const tipoLocal = tipo === "quincena" ? "mensuales" : tipo === "personalizada" ? "personalizadas" : null;
    const guardados = (prestamos || []).find((p) => p.id === cuota.prestamoId) || {};
    const valorAnterior =
      tipoLocal &&
      (overridesLocales[cuota.prestamoId]?.[tipoLocal]?.[origenKey] ??
        (tipo === "quincena" ? guardados.quincenaOverrides : guardados.cuotasPersonalizadasOverrides)?.[origenKey] ??
        null);
    setErrorRestaurarCuota("");
    setRestaurandoCuotaKey(cuota.itemKey);
    try {
      if (tipoLocal) guardarOverrideLocal(cuota.prestamoId, tipoLocal, origenKey, null);
      if (tipo === "presupuesto") {
        await quitarPrestamoPresupuestoCelda(cuota.prestamoId, periodo.year, periodo.month, periodo.quincena);
      } else if (tipo === "eliminado") {
        await setChecklistItem(periodoKey, clave, { eliminado: false });
      } else if (tipo === "montoChecklist") {
        await setChecklistItem(periodoKey, clave, { montoOverride: null });
      } else if (tipo === "quincena") {
        const [mes, anio, quincena = null] = origenKey.split("-");
        await quitarPrestamoQuincenaOverride(cuota.prestamoId, Number(anio), Number(mes), quincena);
      } else if (tipo === "personalizada") {
        await quitarPrestamoCuotaPersonalizadaFechaOverride(cuota.prestamoId, origenKey);
      }
    } catch (err) {
      console.error("Error al restaurar la cuota:", err);
      if (tipoLocal) guardarOverrideLocal(cuota.prestamoId, tipoLocal, origenKey, valorAnterior);
      setErrorRestaurarCuota("No se pudo restaurar la cuota. Intenta de nuevo.");
    } finally {
      setRestaurandoCuotaKey(null);
    }
  };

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
    if (!it || it.esPrestamo || it.esTarjeta || it.esDiezmo || it.esMetaAhorro || it.esRenovacion || it.esSeguroCuota || it.esOrdenCompra) return;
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
      if (montoARestaurar > 0 && !key.startsWith("prestamo-") && !key.startsWith("contrato-") && !key.startsWith("evento-")) {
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
        const [origMesStr, origYearStr, origQuincenaStr] = String(it.origenKey || "").split("-");
        const origenMonth = Number(origMesStr);
        const origenYear = Number(origYearStr);
        const origenQuincena = origQuincenaStr === "Q1" || origQuincenaStr === "Q2" ? origQuincenaStr : null;
        const destino = {
          year: destYear,
          month: destMonth,
          quincena: destDay <= 15 ? "Q1" : "Q2",
          fecha: destinoFecha,
        };
        guardarOverrideLocal(it.prestamoId, "mensuales", it.origenKey, destino);
        try {
          await setPrestamoQuincenaOverride(it.prestamoId, origenYear, origenMonth, destino, origenQuincena);
        } catch (error) {
          const fechaAnterior = it.tieneOverride ? it.fechaCuota : null;
          const [yearAnterior, monthAnterior, dayAnterior] = (fechaAnterior || "").split("-").map(Number);
          const overrideAnterior = fechaAnterior
            ? { year: yearAnterior, month: monthAnterior, quincena: dayAnterior <= 15 ? "Q1" : "Q2", fecha: fechaAnterior }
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
        const [origMesStr, origYearStr, origQuincenaStr] = String(it.origenKey || "").split("-");
        const origMes = Number(origMesStr);
        const origYear = Number(origYearStr);
        const origQuincena = origQuincenaStr === "Q1" || origQuincenaStr === "Q2" ? origQuincenaStr : null;
        const overrideAnterior = { year: periodo.year, month: periodo.month, quincena: periodo.quincena, fecha: it.fechaCuota };
        guardarOverrideLocal(it.prestamoId, "mensuales", it.origenKey, null);
        try {
          await quitarPrestamoQuincenaOverride(it.prestamoId, origYear, origMes, origQuincena);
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

  // Monto a pagar de una línea de tarjeta, en la moneda de la línea.
  const montoPagoTarjetaPorDefecto = (it) => {
    if (it.esCorteTarjeta) return Number(it.montoFaltante) || 0;
    if (it.monedaOriginal !== "USD") return Number(it.monto) || 0;
    // Mínimo o abono en dólares: el monto de la línea está convertido a pesos.
    const editado = Math.abs((Number(it.monto) || 0) - (Number(it.montoPresupuestado) || 0)) >= 0.01;
    const dolares = editado && tipoCambio > 0 ? it.monto / tipoCambio : Number(it.montoOriginalUSD) || 0;
    return Math.round(dolares * 100) / 100;
  };

  // Pesos estimados que salen de la cuenta al pagar dólares (el usuario los corrige).
  const pesosDePagoUSD = (it, dolares) =>
    tipoCambio > 0 ? Math.round(dolares * tipoCambio * 100) / 100 : 0;

  // Lógica central de registrar un pago ya confirmado: marca el ítem como
  // pagado y crea el movimiento correspondiente. La usan tanto el flujo de
  // un solo ítem como el de confirmación en lote (selección múltiple).
  const confirmarPagoItem = async (
    it,
    cuentaOrigen = null,
    tarjetaCredito = null,
    metodoSeleccionado = null,
    fechaPagoOverride = null,
    montoPagoOverride = null,
    pesosCuentaOverride = null
  ) => {
    if (esPeriodoFuturo) {
      mostrarAvisoPeriodoFuturo();
      return;
    }
    if (!ingresoQuincenaReportado) {
      mostrarAvisoIngresoSinReportar(true);
      return;
    }
    const actual = checklist?.items?.[it.key] || {};
    const fechaPagoHoy = fechaPagoOverride || fechaStrEnZona(new Date());
    const usaTarjetaCredito = Boolean(tarjetaCredito && !it.esTarjeta);
    const infoCicloTarjeta = usaTarjetaCredito
      ? calcularPeriodoPagoTarjeta(tarjetaCredito, fechaPagoHoy, diasCobro)
      : null;
    const metodoBase =
      metodoSeleccionado || actual.metodoPago || it.metodoDefault || (cuentaOrigen ? "Transferencia" : "Efectivo");
    const metodoPago = usaTarjetaCredito
      ? "Tarjeta de crédito"
      : !metodoSeleccionado && cuentaOrigen && metodoBase === "Efectivo"
        ? "Transferencia"
        : metodoBase;
    const tarjetaNombreLabel = usaTarjetaCredito
      ? (tarjetaCredito.alias || tarjetaCredito.nombre || "Tarjeta")
      : "";
    const periodoPagoTarjetaKey = infoCicloTarjeta?.periodoPago
      ? `${infoCicloTarjeta.periodoPago.year}-${infoCicloTarjeta.periodoPago.month}-${infoCicloTarjeta.periodoPago.quincena}`
      : null;

    const marcarPagadoChecklist = () =>
      setChecklistItem(periodoKey, it.key, {
        ...actual,
        pagado: true,
        metodoPago,
        montoPagado: Number(it.monto) || 0,
        nombre: it.nombre || actual.nombre || "",
        cuentaOrigenId: usaTarjetaCredito ? null : (cuentaOrigen ? cuentaOrigen.id : null),
        cuentaOrigenNombre: usaTarjetaCredito ? "" : (cuentaOrigen ? cuentaOrigen.nombre : ""),
        tarjetaId: usaTarjetaCredito ? tarjetaCredito.id : (actual.tarjetaId || null),
        tarjetaNombre: usaTarjetaCredito ? tarjetaNombreLabel : (actual.tarjetaNombre || ""),
        tarjetaUltimos4: usaTarjetaCredito ? (tarjetaCredito.ultimos4 || "") : (actual.tarjetaUltimos4 || ""),
        fechaPagoTarjeta: usaTarjetaCredito ? (infoCicloTarjeta?.fechaPagoStr || null) : null,
        periodoPagoTarjeta: usaTarjetaCredito ? periodoPagoTarjetaKey : null,
        ...(metodoPago === "Descuento Nómina" && fuenteIngresoActiva
          ? { fuenteIngresoId: fuenteIngresoActiva.id, fuenteIngresoNombre: fuenteIngresoActiva.nombre }
          : {}),
      });

    if (it.esPrestamo) {
      const montoCuotaObj = Number(it.montoPresupuestado ?? it.monto) || 0;
      const montoDefaultPago =
        it.esPagoParcial && Number(it.montoFaltante) > 0
          ? Number(it.montoFaltante)
          : Number(it.monto) || 0;
      const montoRealPago =
        montoPagoOverride != null && Number(montoPagoOverride) > 0
          ? Number(montoPagoOverride)
          : montoDefaultPago;

      lanzarCoheteHaciaPuntos(undefined, undefined, { puntos: Math.round(montoRealPago * 0.05) });

      const resPago = await registrarPagoCuotaPrestamoAtomico({
        periodoKey,
        itemKey: it.key,
        prestamo: it.prestamo || { id: it.prestamoId, numero: it.prestamoNumero },
        montoCuota: montoCuotaObj,
        montoYaAbonadoEnCuota: Number(it.montoAbonadoEnPeriodo) || 0,
        movimiento: {
          type: "Gasto",
          category: "Pago de préstamo",
          amount: montoRealPago,
          description: it.nombre,
          date: fechaPagoHoy,
          metodoPago,
          entidadId: it.entidadId || null,
          entidadName: it.entidadName || "",
          prestamoId: it.prestamoId,
          prestamoNumero: it.prestamoNumero || "",
          cuentaOrigenId: usaTarjetaCredito ? null : (cuentaOrigen ? cuentaOrigen.id : null),
          cuentaOrigenNombre: usaTarjetaCredito ? "" : (cuentaOrigen ? cuentaOrigen.nombre : ""),
          tarjetaId: usaTarjetaCredito ? tarjetaCredito.id : null,
          tarjetaNombre: usaTarjetaCredito ? tarjetaNombreLabel : "",
          monedaTarjeta: usaTarjetaCredito ? "RDS" : null,
          fechaPagoTarjeta: usaTarjetaCredito ? (infoCicloTarjeta?.fechaPagoStr || null) : null,
        },
        checklistExtra: {
          ...actual,
          metodoPago,
          nombre: it.nombre || actual.nombre || "",
          cuentaOrigenId: usaTarjetaCredito ? null : (cuentaOrigen ? cuentaOrigen.id : null),
          cuentaOrigenNombre: usaTarjetaCredito ? "" : (cuentaOrigen ? cuentaOrigen.nombre : ""),
          tarjetaId: usaTarjetaCredito ? tarjetaCredito.id : (actual.tarjetaId || null),
          tarjetaNombre: usaTarjetaCredito ? tarjetaNombreLabel : (actual.tarjetaNombre || ""),
          tarjetaUltimos4: usaTarjetaCredito ? (tarjetaCredito.ultimos4 || "") : (actual.tarjetaUltimos4 || ""),
          fechaPagoTarjeta: usaTarjetaCredito ? (infoCicloTarjeta?.fechaPagoStr || null) : null,
          periodoPagoTarjeta: usaTarjetaCredito ? periodoPagoTarjetaKey : null,
          ...(metodoPago === "Descuento Nómina" && fuenteIngresoActiva
            ? { fuenteIngresoId: fuenteIngresoActiva.id, fuenteIngresoNombre: fuenteIngresoActiva.nombre }
            : {}),
        },
      });

      if (resPago?.esPagoParcial) {
        setAhorroRapidoToast(
          `Pago parcial registrado para "${it.nombre}": ${formatMoney(resPago.montoAcumulado)} de ${formatMoney(montoCuotaObj)} (faltan ${formatMoney(resPago.montoFaltante)}).`
        );
        setTimeout(() => setAhorroRapidoToast(null), 6500);
      } else if (resPago?.prestamoListoParaSaldar) {
        setAhorroRapidoToast(
          `Los pagos de "${it.nombre}" ya cubren lo que se debía. Puedes marcarlo como Pagado en la sección Préstamos.`
        );
        setTimeout(() => setAhorroRapidoToast(null), 7000);
      }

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
              monto: montoRealPago,
              fecha: fechaPagoHoy,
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
      const esUSD = it.monedaOriginal === "USD";
      const montoPago =
        Number(montoPagoOverride) > 0 ? Number(montoPagoOverride) : montoPagoTarjetaPorDefecto(it);
      const pesosPago = esUSD ? Number(pesosCuentaOverride) || pesosDePagoUSD(it, montoPago) : montoPago;

      lanzarCoheteHaciaPuntos(undefined, undefined, { puntos: Math.round(pesosPago * 0.05) });

      await addMovimiento({
        type: "Gasto",
        category: "Pago de tarjeta",
        amount: montoPago,
        description: it.nombre,
        date: fechaPagoHoy,
        metodoPago,
        tarjetaId: it.tarjetaId,
        tarjetaNombre: it.tarjetaNombre || "",
        monedaTarjeta: esUSD ? "USD" : "RDS",
        montoCuentaOrigen: esUSD ? pesosPago : null,
        cuentaOrigenId: cuentaOrigen ? cuentaOrigen.id : null,
        cuentaOrigenNombre: cuentaOrigen ? cuentaOrigen.nombre : "",
        origenChecklist: { periodoKey, itemKey: it.key },
      });
      if (it.esCorteTarjeta) {
        // Pagado o parcial sale de los movimientos reales, no de una marca.
        const falta = Math.round(((Number(it.montoFaltante) || 0) - montoPago) * 100) / 100;
        if (falta >= 0.01) {
          setAhorroRapidoToast(
            `Pago parcial registrado para "${it.nombre}": ${fmtMontoItem(it, montoPago)} (faltan ${fmtMontoItem(it, falta)}).`
          );
          setTimeout(() => setAhorroRapidoToast(null), 6500);
        }
      } else {
        await marcarPagadoChecklist();
      }
    } else {
      const movRef = await addMovimiento({
        type: "Gasto",
        category: it.esContrato
          ? "Pago de servicio"
          : it.esDiezmo
            ? "Diezmo"
            : it.esMetaAhorro
              ? "Ahorro"
              : (it.esEvento || it.esRenovacion || it.esSeguroCuota)
                ? (it.categoriaGasto || it.nombre)
                : it.nombre,
        amount: it.monto,
        description: it.nombre,
        date: fechaPagoHoy,
        clasificacion: it.clasificacion || (GASTO_CATS_FIJO.includes(it.nombre) ? "Fijo" : "Variable"),
        metodoPago,
        entidadId: it.entidadId || null,
        entidadName: it.entidadName || "",
        contratoId: it.esContrato ? (it.contratoId || null) : null,
        contratoNombre: it.esContrato ? (it.contratoNombre || "") : "",
        cuentaOrigenId: usaTarjetaCredito ? null : (cuentaOrigen ? cuentaOrigen.id : null),
        cuentaOrigenNombre: usaTarjetaCredito ? "" : (cuentaOrigen ? cuentaOrigen.nombre : ""),
        tarjetaId: usaTarjetaCredito ? tarjetaCredito.id : null,
        tarjetaNombre: usaTarjetaCredito ? tarjetaNombreLabel : "",
        monedaTarjeta: usaTarjetaCredito ? "RDS" : null,
        fechaPagoTarjeta: usaTarjetaCredito ? (infoCicloTarjeta?.fechaPagoStr || null) : null,
        origenChecklist: { periodoKey, itemKey: it.key },
      });
      await marcarPagadoChecklist();

      const lealtadGanadaMov = Array.isArray(movRef?.lealtadGanada) ? movRef.lealtadGanada : [];
      const lealtadTxt = lealtadGanadaMov
        .map((g) => `+${formatearSaldoLealtad(g.puntosGanados, g.programa?.unidad)} en ${g.programa?.nombre || "Lealtad"}`)
        .join(" · ");

      if (it.esEvento && it.eventoId) {
        await updateEventoEstado(it.eventoId, "Completado");
      }

      if (it.esSeguroCuota && it.seguroId) {
        const seg = (seguros || []).find((s) => s.id === it.seguroId);
        if (seg) {
          const planActualizado = construirPlanCuotasActualizado(seg, it.cuotaNumero, {
            pagada: true,
            fechaPago: fechaPagoHoy,
            metodoPago,
            tarjetaId: usaTarjetaCredito ? tarjetaCredito.id : null,
            tarjetaNombre: usaTarjetaCredito ? tarjetaNombreLabel : "",
            movimientoId: movRef?.id || null,
          });
          if (planActualizado) {
            await updateSeguro(it.seguroId, { planCuotas: planActualizado });
          }
        }
        if (it.renuevaCarnetPorCuota) {
          setCarnetSeguroToast({
            titulo: `Cuota ${it.cuotaNumero}/${it.cuotasTotal} de seguro pagada`,
            mensaje: `Cuando te llegue el nuevo carnet o marbete por email para "${it.entidadName || it.nombre}", súbelo en Seguros para actualizar tu Wallet.`,
          });
        }
      }

      // Si se pagó MENOS de lo presupuestado, el resto se suma
      // automáticamente al monto ya presupuestado de la PRÓXIMA quincena
      // para esta misma categoría (ej. cita odontológica: si faltó pagar
      // parte, se espera saldarlo en la próxima cita).
      const resto = (it.montoPresupuestado || 0) - (it.monto || 0);
      if (resto > 0 && !it.esPrestamo && !it.esTarjeta && !it.esEvento && !it.esContrato && !it.esDiezmo && !it.esMetaAhorro && !it.esRenovacion && !it.esSeguroCuota) {
        const siguiente = periodoAdyacente(periodo, 1);
        const yaPresupuestadoSiguiente = Number(presupuesto?.[it.nombre]?.[String(siguiente.month)]?.[siguiente.quincena]) || 0;
        await setPresupuestoCelda(siguiente.year, it.nombre, siguiente.month, siguiente.quincena, yaPresupuestadoSiguiente + resto);
      }

      if (lealtadTxt && !(usaTarjetaCredito && infoCicloTarjeta?.periodoPago)) {
        setAhorroRapidoToast(`"${it.nombre}" pagado · Acumulaste ${lealtadTxt}.`);
        setTimeout(() => setAhorroRapidoToast(null), 6500);
      } else if (lealtadTxt && usaTarjetaCredito && infoCicloTarjeta?.periodoPago) {
        const pDest = infoCicloTarjeta.periodoPago;
        const inicioTxt = infoCicloTarjeta.rangoQuincena?.fechaInicio
          ? ` (desde ${formatoFechaCuota(infoCicloTarjeta.rangoQuincena.fechaInicio)})`
          : "";
        const ult4Txt = tarjetaCredito.ultimos4 ? ` •••• ${tarjetaCredito.ultimos4}` : "";
        setAhorroRapidoToast(
          `"${it.nombre}" pagado con ${tarjetaNombreLabel}${ult4Txt} → ${MESES[pDest.month - 1]} ${pDest.year} (${pDest.quincena})${inicioTxt} · Acumulaste ${lealtadTxt}.`
        );
        setTimeout(() => setAhorroRapidoToast(null), 7000);
        return;
      }
    }

    if (usaTarjetaCredito && infoCicloTarjeta?.periodoPago) {
      const pDest = infoCicloTarjeta.periodoPago;
      const inicioTxt = infoCicloTarjeta.rangoQuincena?.fechaInicio
        ? ` (desde ${formatoFechaCuota(infoCicloTarjeta.rangoQuincena.fechaInicio)})`
        : "";
      const ult4Txt = tarjetaCredito.ultimos4 ? ` •••• ${tarjetaCredito.ultimos4}` : "";
      setAhorroRapidoToast(
        `"${it.nombre}" pagado con ${tarjetaNombreLabel}${ult4Txt} → asignado a Pago de tarjeta en ${MESES[pDest.month - 1]} ${pDest.year} (${pDest.quincena})${inicioTxt}.`
      );
      setTimeout(() => setAhorroRapidoToast(null), 6500);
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
      if (it.esSeguroCuota && it.seguroId) {
        const seg = (seguros || []).find((s) => s.id === it.seguroId);
        if (seg) {
          const planActualizado = construirPlanCuotasActualizado(seg, it.cuotaNumero, {
            pagada: false,
          });
          if (planActualizado) {
            await updateSeguro(it.seguroId, { planCuotas: planActualizado });
          }
        }
      }
      return;
    }

    // Regla 0: No permitir marcar pagos en períodos futuros que aún no han iniciado
    if (esPeriodoFuturo) {
      mostrarAvisoPeriodoFuturo();
      return;
    }

    // Regla 0.5: No permitir marcar pagos sin antes reportar el ingreso neto de la quincena
    if (!ingresoQuincenaReportado) {
      mostrarAvisoIngresoSinReportar(true);
      return;
    }

    // Regla 1: Ahorro obligatorio bloquea marcar gastos si endeudamiento <= límite y no se ha ahorrado el mínimo
    if (reglaAhorro.bloqueaGastosChecklist && !esItemAhorro(it)) {
      setAhorroRapidoToast(
        `Ahorro obligatorio activo: ahorra primero ${formatMoney(reglaAhorro.faltanteAhorro)} para desbloquear los gastos.`
      );
      setTimeout(() => setAhorroRapidoToast(null), 5500);
      return;
    }

    // Regla 2: Endeudamiento > límite (default 30%) -> priorizar deudas antes de otros gastos
    if (reglaAhorro.priorizarDeudas && !esItemDeuda(it) && deudasPendientes.length > 0) {
      const seguir = await confirm(
        `Tu endeudamiento está en ${reglaAhorro.nivelEndeudamiento.toFixed(1)}% (por encima del ${reglaAhorro.umbralMax}%) y tienes ${deudasPendientes.length} deuda(s) pendiente(s) por ${formatMoney(totalDeudasPendientes)}. ¿Deseas pagar "${it.nombre}" antes de cubrir tus deudas?`,
        { confirmLabel: "Pagar de todos modos", danger: true }
      );
      if (!seguir) return;
    }

    const metodoActualRaw = actual.metodoPago || it.metodoDefault || "";
    const metodoSugerido =
      metodoActualRaw === "Tarjeta"
        ? (it.esTarjeta ? "Transferencia" : "Tarjeta de crédito")
        : metodoActualRaw;
    const tarjetaDefaultMatch = it.tarjetaDefaultId
      ? tarjetasCreditoActivas.find((t) => t.id === it.tarjetaDefaultId)
      : null;
    const preseleccionaTarjeta = metodoSugerido === "Tarjeta de crédito" && Boolean(tarjetaDefaultMatch);

    setModalTransferencia({
      item: it,
      itemsLote: null,
      montoLote: it.esPrestamo && it.esPagoParcial && Number(it.montoFaltante) > 0
        ? Number(it.montoFaltante)
        : Number(it.monto) || 0,
      montoPago: it.esPrestamo
        ? String(it.esPagoParcial && Number(it.montoFaltante) > 0 ? Number(it.montoFaltante) : Number(it.monto) || 0)
        : it.esTarjeta
          ? String(montoPagoTarjetaPorDefecto(it))
          : "",
      pesosCuenta:
        it.esTarjeta && it.monedaOriginal === "USD"
          ? String(pesosDePagoUSD(it, montoPagoTarjetaPorDefecto(it)) || "")
          : "",
      cuentaOrigenId: null,
      metodoPago: preseleccionaTarjeta ? "Tarjeta de crédito" : "",
      metodoSugerido,
      tarjetaCreditoId: tarjetaDefaultMatch
        ? tarjetaDefaultMatch.id
        : (tarjetasCreditoActivas.length === 1 ? tarjetasCreditoActivas[0].id : null),
      fechaPago: fechaStrEnZona(new Date()),
    });
  };

  const fuenteIngresoActiva = useMemo(() => (fuentesIngreso || []).find((f) => f.estado === "Activo"), [fuentesIngreso]);

  const toggleSeleccion = (key) => {
    if (esPeriodoFuturo) {
      mostrarAvisoPeriodoFuturo();
      return;
    }
    if (!ingresoQuincenaReportado) {
      mostrarAvisoIngresoSinReportar(true);
      return;
    }
    const targetItem = items.find((i) => i.key === key);
    if (reglaAhorro.bloqueaGastosChecklist && targetItem && !esItemAhorro(targetItem)) {
      setAhorroRapidoToast(
        `Ahorro obligatorio activo: ahorra primero ${formatMoney(reglaAhorro.faltanteAhorro)} para seleccionar gastos.`
      );
      setTimeout(() => setAhorroRapidoToast(null), 5000);
      return;
    }
    if (targetItem?.esTarjeta && targetItem.monedaOriginal === "USD") {
      setAhorroRapidoToast("Los pagos en dólares se registran uno por uno, para indicar los pesos que salieron de la cuenta.");
      setTimeout(() => setAhorroRapidoToast(null), 5000);
      return;
    }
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

  // En lote, de un corte con pago parcial solo se paga lo que falta.
  const montoLoteItem = (it) => (it.esCorteTarjeta ? Number(it.montoFaltante) : Number(it.monto)) || 0;

  const confirmarSeleccionados = async () => {
    if (esPeriodoFuturo) {
      mostrarAvisoPeriodoFuturo();
      salirModoSeleccion();
      return;
    }
    if (!ingresoQuincenaReportado) {
      mostrarAvisoIngresoSinReportar(true);
      salirModoSeleccion();
      return;
    }
    const itemsSeleccionados = items.filter((it) => seleccionados.has(it.key));
    if (itemsSeleccionados.length === 0) return;
    if (reglaAhorro.bloqueaGastosChecklist && itemsSeleccionados.some((it) => !esItemAhorro(it))) {
      setAhorroRapidoToast(
        `Ahorro obligatorio activo: ahorra primero ${formatMoney(reglaAhorro.faltanteAhorro)} para confirmar gastos.`
      );
      setTimeout(() => setAhorroRapidoToast(null), 5500);
      return;
    }
    const total = itemsSeleccionados.reduce((s, it) => s + montoLoteItem(it), 0);

    setModalTransferencia({
      item: null,
      itemsLote: itemsSeleccionados,
      montoLote: total,
      cuentaOrigenId: null,
      metodoPago: "",
      metodoSugerido: "",
      tarjetaCreditoId: tarjetasCreditoActivas.length === 1 ? tarjetasCreditoActivas[0].id : null,
      fechaPago: fechaStrEnZona(new Date()),
    });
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
            width: 42,
            height: 42,
            flexShrink: 0,
            border: "none",
            borderRadius: "50%",
            background: "var(--sage)",
            color: "var(--paper)",
            opacity: moviendoKey ? 0.55 : 1,
            cursor: moviendoKey ? "not-allowed" : "pointer",
            transition: "opacity 0.15s ease",
            boxShadow: "none",
          }}
        >
          <ChevronLeft size={22} strokeWidth={2.75} />
        </button>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, minWidth: 0 }}>
          <div className="despensa-tab-font" style={{ fontSize: 16, fontWeight: 700, textAlign: "center", color: "var(--ink)" }}>
            {MESES[periodo.month - 1]} {periodo.year}
          </div>
          <div style={{ display: "flex", gap: 4, background: "var(--card)", padding: "3px 4px", borderRadius: 8, border: "none" }}>
            <button
              onClick={() => {
                if (periodo.quincena !== "Q1") {
                  setChecklist({});
                  setModoSeleccion(false);
                  setSeleccionados(new Set());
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
              onClick={() => {
                if (periodo.quincena !== "Q2") {
                  setChecklist({});
                  setModoSeleccion(false);
                  setSeleccionados(new Set());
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
            width: 42,
            height: 42,
            flexShrink: 0,
            border: "none",
            borderRadius: "50%",
            background: "var(--sage)",
            color: "var(--paper)",
            opacity: moviendoKey ? 0.55 : 1,
            cursor: moviendoKey ? "not-allowed" : "pointer",
            transition: "opacity 0.15s ease",
            boxShadow: "none",
          }}
        >
          <ChevronRight size={22} strokeWidth={2.75} />
        </button>
      </div>

      <div key={`${periodo.year}-${periodo.month}-${periodo.quincena}`} className="fade-in-quick">
      {whatsappToast && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            padding: "12px 14px",
            background: whatsappToast.tipo === "exito" ? "var(--sage-bg)" : "var(--amber-bg)",
            border: `1px solid ${whatsappToast.tipo === "exito" ? "var(--sage)" : "var(--amber)"}`,
            borderRadius: 10,
            marginBottom: 14,
            width: "100%",
            boxSizing: "border-box",
            boxShadow: "none",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10, flex: 1, minWidth: 0 }}>
            <WhatsAppIcon size={20} color={whatsappToast.tipo === "exito" ? "var(--sage)" : "var(--amber)"} />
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
                  background: "var(--sage)",
                  color: "#ffffff",
                  borderRadius: 7,
                  textDecoration: "none",
                  cursor: "pointer",
                  boxShadow: "none",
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
      {/* Barra de control: Tarjeta de progreso compacta en móvil o barra clásica en escritorio */}
      {esMovil ? (() => {
        const totalItemsCount = items.length;
        const pagadosCount = itemsPagados.length;
        const pctProgreso = totalItemsCount > 0 ? Math.round((pagadosCount / totalItemsCount) * 100) : 0;
        const radio = 25;
        const circ = 2 * Math.PI * radio;
        const dashOffset = circ - (pctProgreso / 100) * circ;
        const todoAlDia = totalItemsCount > 0 && totales.pendiente <= 0 && totales.pendienteUSD < 0.01;
        return (
          <button
            type="button"
            className={`despensa-clm-progress-card${resumenAbierto ? " is-open" : ""}`}
            onClick={() => setResumenAbierto((prev) => !prev)}
            aria-expanded={resumenAbierto}
          >
            <div className="despensa-clm-ring-wrap" aria-hidden="true">
              <svg width="60" height="60" viewBox="0 0 60 60" className="despensa-clm-ring-svg">
                <circle cx="30" cy="30" r={radio} className="despensa-clm-ring-track" />
                <circle
                  cx="30"
                  cy="30"
                  r={radio}
                  className={`despensa-clm-ring-fill${todoAlDia ? " is-complete" : ""}`}
                  strokeDasharray={circ}
                  strokeDashoffset={dashOffset}
                />
              </svg>
              <span className="despensa-mono despensa-clm-ring-pct">{pctProgreso}%</span>
            </div>

            <div className="despensa-clm-progress-body">
              <div className="despensa-clm-progress-title">Progreso de pagos</div>
              <div className="despensa-clm-progress-sub">
                {totalItemsCount === 0
                  ? "Sin pagos en esta quincena"
                  : `${pagadosCount} de ${totalItemsCount} pagos listos`}
              </div>
              <div className="despensa-clm-progress-meta">
                {todoAlDia ? (
                  <span className="despensa-clm-progress-ok">
                    <Check size={13} strokeWidth={3} /> Todo al día · {formatMoney(totales.pagado)}
                  </span>
                ) : (
                  <>
                    <span className="despensa-mono despensa-clm-progress-paid">
                      {formatMoney(totales.pagado)}
                    </span>
                    <span className="despensa-clm-dot">·</span>
                    <span className="despensa-mono despensa-clm-progress-pend">
                      Faltan {formatMoney(totales.pendiente)}
                      {totales.pendienteUSD >= 0.01 && ` · ${fmtUSD(totales.pendienteUSD)}`}
                    </span>
                  </>
                )}
              </div>
            </div>

            <span className="despensa-clm-progress-chev" aria-hidden="true">
              {resumenAbierto ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
            </span>
          </button>
        );
      })() : (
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
              boxShadow: "none",
              transition: "border-color 0.15s ease, background 0.15s ease",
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
                {formatMoney(totales.pendiente)}
                {totales.pendienteUSD >= 0.01 && ` · ${fmtUSD(totales.pendienteUSD)}`} pend.
              </span>
            )}
            {resumenAbierto ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>

          {!esPeriodoFuturo && !bloqueaPorIngresoSinReportar && (
            <div>
              {modoSeleccion ? (
                <button
                  onClick={salirModoSeleccion}
                  disabled={confirmandoLote}
                  style={{ padding: "6px 12px", fontSize: 12, fontWeight: 600, background: "transparent", color: "var(--ink-soft)", border: "1px solid var(--line)", borderRadius: 8, cursor: "pointer" }}
                >
                  Cancelar selección
                </button>
              ) : (
                <button
                  onClick={() => setModoSeleccion(true)}
                  style={{ padding: "6px 12px", fontSize: 12, fontWeight: 600, background: "var(--sage-bg)", color: "var(--sage)", border: "none", borderRadius: 8, cursor: "pointer" }}
                >
                  Seleccionar varios
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Sección desplegable con totales, dashboard y qué hacer con lo pendiente */}
      {resumenAbierto && (
        <div className="fade-in-quick despensa-clm-resumen-panel">
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))", gap: 8, marginBottom: 12 }}>
            <div style={{ background: "var(--paper)", border: "none", borderRadius: 8, padding: "9px 11px" }}>
              <div style={{ fontSize: 11, color: "var(--ink-soft)" }}>Total a pagar</div>
              <div className="despensa-mono" style={{ fontSize: 17, fontWeight: 700 }}>{formatMoney(totales.total)}</div>
              {totales.totalUSD > 0 && <div className="despensa-mono" style={{ fontSize: 12.5 }}>{fmtUSD(totales.totalUSD)}</div>}
            </div>
            <div style={{ background: "var(--paper)", border: "none", borderRadius: 8, padding: "9px 11px" }}>
              <div style={{ fontSize: 11, color: "var(--ink-soft)" }}>Ya pagado</div>
              <div className="despensa-mono" style={{ fontSize: 17, fontWeight: 700, color: "var(--sage)" }}>{formatMoney(totales.pagado)}</div>
              {totales.totalUSD > 0 && <div className="despensa-mono" style={{ fontSize: 12.5 }}>{fmtUSD(totales.pagadoUSD)}</div>}
            </div>
            <div style={{ background: "var(--paper)", border: "none", borderRadius: 8, padding: "9px 11px" }}>
              <div style={{ fontSize: 11, color: "var(--ink-soft)" }}>Pendiente</div>
              <div className="despensa-mono" style={{ fontSize: 17, fontWeight: 700, color: totales.pendiente > 0 ? "var(--stamp)" : "var(--sage)" }}>{formatMoney(totales.pendiente)}</div>
              {totales.totalUSD > 0 && <div className="despensa-mono" style={{ fontSize: 12.5 }}>{fmtUSD(totales.pendienteUSD)}</div>}
            </div>
            {totales.conTarjeta > 0 && (
              <div style={{ background: "var(--paper)", border: "none", borderRadius: 8, padding: "9px 11px" }} title="Gastos que pagas con tarjeta de crédito. No salen del ingreso de esta quincena: se pagan en la línea de la tarjeta.">
                <div style={{ fontSize: 11, color: "var(--ink-soft)" }}>Con tarjeta (no suma)</div>
                <div className="despensa-mono" style={{ fontSize: 17, fontWeight: 700 }}>{formatMoney(totales.conTarjeta)}</div>
              </div>
            )}
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 8, marginBottom: 12 }}>
            <button
              type="button"
              onClick={() => {
                setGmailSyncItemObjetivo(null);
                setShowGmailSyncModal(true);
              }}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                padding: "8px 14px",
                fontSize: 12,
                fontWeight: 700,
                background: "var(--sage-bg)",
                color: "var(--sage)",
                border: "1px solid color-mix(in srgb, var(--sage) 45%, var(--line))",
                borderRadius: 10,
                cursor: "pointer",
                boxShadow: "none",
                width: "100%",
                justifyContent: "center",
              }}
              title="Buscar recibos de pago de tus proveedores (CORAASAN, Claro, seguros, etc.) en Gmail y marcarlos como pagados"
            >
              <Mail size={15} />
              <span>
                Detectar pagos Gmail{reglasGmailActivasCount > 0 ? ` (${reglasGmailActivasCount})` : ""}
              </span>
            </button>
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
                background: "var(--blue-bg)",
                color: "var(--blue)",
                border: "1px solid color-mix(in srgb, var(--blue) 45%, var(--line))",
                borderRadius: 10,
                cursor: "pointer",
                boxShadow: "none",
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

      {bloqueaPorIngresoSinReportar && (
        <div
          style={{
            marginBottom: 12,
            padding: "12px 14px",
            borderRadius: 11,
            background: "var(--amber-bg)",
            border: "1.5px solid var(--amber)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", alignItems: "flex-start", gap: 10, flex: 1, minWidth: 210 }}>
            <Lock size={18} style={{ color: "var(--amber)", flexShrink: 0, marginTop: 2 }} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: "var(--amber)" }}>
                Checklist bloqueado · Reporta el ingreso de la quincena
              </div>
              <div style={{ fontSize: 12, color: "var(--ink)", marginTop: 2, lineHeight: 1.4 }}>
                Debes reportar tu ingreso neto recibido de{" "}
                <strong>{MESES[periodo.month - 1]} {periodo.quincena}</strong> antes de poder marcar pagos.
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowReportarIngresoModal(true)}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "9px 14px",
              fontSize: 12.5,
              fontWeight: 700,
              borderRadius: 9,
              border: "none",
              background: "var(--sage)",
              color: "#fff",
              cursor: "pointer",
              flexShrink: 0,
            }}
          >
            <Wallet size={15} />
            Reportar ingreso
          </button>
        </div>
      )}

      {!esPeriodoFuturo && !bloqueaPorIngresoSinReportar && reglaAhorro.obligatorio && !reglaAhorro.endeudamientoAlto && (
        <div
          style={{
            marginBottom: 14,
            padding: "12px 14px",
            borderRadius: 11,
            background: reglaAhorro.bloqueaGastosChecklist ? "var(--amber-bg)" : "var(--sage-bg)",
            border: `1.5px solid ${reglaAhorro.bloqueaGastosChecklist ? "var(--amber)" : "var(--sage)"}`,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", alignItems: "flex-start", gap: 10, flex: 1, minWidth: 210 }}>
            {reglaAhorro.bloqueaGastosChecklist ? (
              <Lock size={18} style={{ color: "var(--amber)", flexShrink: 0, marginTop: 2 }} />
            ) : (
              <PiggyBank size={18} style={{ color: "var(--sage)", flexShrink: 0, marginTop: 2 }} />
            )}
            <div style={{ flex: 1, minWidth: 0 }}>
              <div
                style={{
                  fontSize: 13,
                  fontWeight: 700,
                  color: reglaAhorro.bloqueaGastosChecklist ? "var(--amber)" : "var(--sage)",
                }}
              >
                {reglaAhorro.bloqueaGastosChecklist
                  ? `Checklist bloqueado · Ahorra ${formatMoney(reglaAhorro.faltanteAhorro)} primero`
                  : "Ahorro obligatorio cumplido en esta quincena"}
              </div>
              <div style={{ fontSize: 12, color: "var(--ink)", marginTop: 2, lineHeight: 1.4 }}>
                Endeudamiento {reglaAhorro.nivelEndeudamiento.toFixed(1)}% (≤{reglaAhorro.umbralMax}%) · Ahorrado:{" "}
                <strong className="despensa-mono">{formatMoney(reglaAhorro.ahorradoPeriodo)}</strong> /{" "}
                <strong className="despensa-mono">{formatMoney(reglaAhorro.montoMinimo)}</strong>
              </div>
              <div
                style={{
                  marginTop: 6,
                  height: 6,
                  borderRadius: 4,
                  background: "var(--line)",
                  overflow: "hidden",
                  maxWidth: 280,
                }}
              >
                <div
                  style={{
                    height: "100%",
                    width: `${Math.min(100, Math.round((reglaAhorro.ahorradoPeriodo / Math.max(reglaAhorro.montoMinimo, 1)) * 100))}%`,
                    background: reglaAhorro.bloqueaGastosChecklist ? "var(--amber)" : "var(--sage)",
                    transition: "width 0.3s ease",
                  }}
                />
              </div>
            </div>
          </div>

          {reglaAhorro.bloqueaGastosChecklist && (
            <button
              type="button"
              disabled={guardandoAhorroRapido}
              onClick={registrarAhorroObligatorioRapido}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "9px 14px",
                fontSize: 12.5,
                fontWeight: 700,
                borderRadius: 9,
                border: "none",
                background: "var(--sage)",
                color: "#fff",
                cursor: guardandoAhorroRapido ? "wait" : "pointer",
                flexShrink: 0,
              }}
            >
              <PiggyBank size={15} />
              {guardandoAhorroRapido ? "Registrando…" : `Ahorrar ${formatMoney(reglaAhorro.faltanteAhorro)} ahora`}
            </button>
          )}
        </div>
      )}

      {ahorroRapidoToast && (
        <div
          style={{
            marginBottom: 12,
            padding: "9px 12px",
            borderRadius: 9,
            background: "var(--card)",
            border: "1px solid var(--sage)",
            color: "var(--ink)",
            fontSize: 12.5,
            fontWeight: 600,
          }}
        >
          {ahorroRapidoToast}
        </div>
      )}

      {carnetSeguroToast && (
        <div
          style={{
            marginBottom: 12,
            padding: "10px 12px",
            borderRadius: 10,
            background: "var(--amber-bg)",
            border: "1px solid var(--amber)",
            color: "var(--ink)",
            fontSize: 12.5,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", alignItems: "flex-start", gap: 8, flex: "1 1 220px" }}>
            <Mail size={16} style={{ color: "var(--amber)", flexShrink: 0, marginTop: 2 }} />
            <div>
              <div style={{ fontWeight: 700, color: "var(--ink)" }}>{carnetSeguroToast.titulo}</div>
              <div style={{ fontSize: 11.5, color: "var(--ink-soft)", marginTop: 2 }}>
                {carnetSeguroToast.mensaje}
              </div>
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
            {onNavigate && (
              <button
                type="button"
                onClick={() => {
                  setCarnetSeguroToast(null);
                  onNavigate("seguros");
                }}
                style={{
                  padding: "6px 11px",
                  borderRadius: 8,
                  border: "none",
                  background: "var(--amber)",
                  color: "#fff",
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                }}
              >
                <Shield size={13} />
                Subir nuevo carnet
              </button>
            )}
            <button
              type="button"
              onClick={() => setCarnetSeguroToast(null)}
              aria-label="Cerrar aviso"
              style={{
                padding: 4,
                borderRadius: 6,
                border: "none",
                background: "transparent",
                color: "var(--ink-soft)",
                cursor: "pointer",
                display: "inline-flex",
              }}
            >
              <X size={15} />
            </button>
          </div>
        </div>
      )}

      {!presupuestoDisponible && (
        <div style={{ fontSize: 11.5, color: "var(--ink-soft)", marginBottom: 12 }}>
          No hay montos de categorías guardados aún para el año {periodo.year}; sí se muestran los préstamos, tarjetas, contratos y compromisos financieros proyectados.
        </div>
      )}

      {items.length === 0 ? (
        <div style={{ textAlign: "center", padding: "2.5rem 1rem", color: "var(--ink-soft)", fontSize: 13 }}>
          No hay montos presupuestados ni pagos registrados para esta quincena. Ve a{" "}
          <strong style={{ color: "var(--ink)" }}>Presupuesto → Presupuesto mensual</strong> para llenar los
          montos de cada categoría.
        </div>
      ) : (() => {
        const renderAvatarItem = (it, size = 34, pagado = false) => {
          const entidad = resolverEntidadChecklistItem(it, entidades, prestamos, tarjetas, contratos);
          return (
            <ChecklistItemAvatar
              it={it}
              entidad={entidad}
              categoriasGasto={categoriasGasto}
              size={size}
              pagado={pagado}
            />
          );
        };

        const renderChecklistItem = (it) => {
          const estadoBase = checklist?.items?.[it.key] || {};
          const estado = { ...estadoBase, pagado: esItemPagado(it) };
          const entidadItem = resolverEntidadChecklistItem(it, entidades, prestamos, tarjetas, contratos);
          const urlPagoItem = resolverUrlPagoChecklistItem(it, entidadItem, categoriasGasto);
          const dominioPagoItem = urlPagoItem ? etiquetaDominioUrl(urlPagoItem) : "";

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
                    border: "none",
                    borderLeft: excedido ? "3px solid var(--stamp)" : "none",
                    borderRadius: 6,
                    padding: "9px 11px",
                    width: "100%",
                    boxSizing: "border-box",
                  }}
                >
                  {/* Fila superior: Icono de entidad/categoría y Nombre a la izquierda, Monto a la derecha */}
                  <div className="checklist-variable-header" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 7 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 9, minWidth: 0, flex: 1 }}>
                      {renderAvatarItem(it, 30, false)}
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
                    <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                      <button
                        type="button"
                        onClick={() => setMetodo(it.key, esConTarjeta(it) ? "Efectivo" : "Tarjeta de crédito")}
                        aria-pressed={esConTarjeta(it)}
                        title={
                          esConTarjeta(it)
                            ? "Se paga con la tarjeta: no suma al total de esta quincena. Toca para contarlo contra el ingreso."
                            : "Marcar que lo pagas con tarjeta de crédito, para que no cuente contra el ingreso de esta quincena"
                        }
                        style={{
                          fontSize: 10.5,
                          fontWeight: 600,
                          padding: "2px 8px",
                          borderRadius: 6,
                          border: `1px solid ${esConTarjeta(it) ? "var(--sage)" : "var(--line)"}`,
                          background: esConTarjeta(it) ? "var(--sage-bg)" : "var(--card)",
                          color: esConTarjeta(it) ? "var(--sage)" : "var(--ink-soft)",
                          cursor: "pointer",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 4,
                          whiteSpace: "nowrap",
                        }}
                      >
                        <CreditCard size={11} /> {esConTarjeta(it) ? "Con tarjeta · no suma" : "Pagar con tarjeta"}
                      </button>
                      {urlPagoItem && (
                        <a
                          href={urlPagoItem}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          title={`Abrir página de pago: ${urlPagoItem}`}
                          style={{
                            fontSize: 10.5,
                            fontWeight: 600,
                            padding: "2px 8px",
                            borderRadius: 6,
                            border: "1px solid rgba(15, 157, 148, 0.35)",
                            background: "rgba(15, 157, 148, 0.1)",
                            color: "#0f9d94",
                            textDecoration: "none",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                            whiteSpace: "nowrap",
                            flexShrink: 0,
                          }}
                        >
                          <ExternalLink size={11} /> {dominioPagoItem || "Pagar en línea"}
                        </a>
                      )}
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
                    ? "var(--sage-bg)"
                    : it.esTarjeta
                      ? "var(--cal-super-bg)"
                      : it.esPrestamo
                        ? "var(--amber-bg)"
                        : "var(--card)",
                  border: "none",
                  borderLeft: estado.pagado
                    ? "3px solid var(--sage)"
                    : it.esTarjeta
                      ? "3px solid var(--cal-super-border)"
                      : it.esPrestamo
                        ? "3px solid var(--amber)"
                        : "none",
                  borderRadius: 6,
                  padding: "9px 11px",
                  opacity: 1,
                  boxShadow: "none",
                  transition: "background 0.2s ease",
                  width: "100%",
                  boxSizing: "border-box",
                }}
              >
                {/* Fila superior: Icono entidad/categoría + Nombre/Badges (flex: 1) + Monto + Círculo de check a la derecha */}
                <div style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", minWidth: 0 }}>
                  {renderAvatarItem(it, 32, estado.pagado)}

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
                      <span
                        className="despensa-mono"
                        style={{
                          fontSize: 9.5,
                          fontWeight: 700,
                          padding: "1px 7px",
                          borderRadius: 10,
                          background: it.esAbonadoPrestamo ? "rgba(59, 130, 246, 0.14)" : "var(--sage-bg)",
                          color: it.esAbonadoPrestamo ? "var(--blue, #3b82f6)" : "var(--sage)",
                          border: it.esAbonadoPrestamo ? "1px solid rgba(59, 130, 246, 0.35)" : "1px solid rgba(16, 185, 129, 0.35)",
                          textDecoration: "none",
                          display: "inline-block",
                          verticalAlign: "middle",
                        }}
                      >
                        {it.esAbonadoPrestamo ? "Abonado" : "Saldado"}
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
                    {(it.esPrestamo || it.esCorteTarjeta) && it.esPagoParcial && !estado.pagado && (
                      <span
                        className="despensa-mono"
                        title={`Pago parcial registrado: ${fmtMontoItem(it, it.montoAbonadoEnPeriodo)} de ${fmtMontoItem(it)}. Faltan ${fmtMontoItem(it, it.montoFaltante)}.`}
                        style={{
                          fontSize: 9.5,
                          fontWeight: 700,
                          padding: "1px 7px",
                          borderRadius: 10,
                          background: "var(--amber-bg)",
                          color: "var(--amber)",
                          border: "1px solid var(--amber)",
                          display: "inline-block",
                          verticalAlign: "middle",
                          textDecoration: "none",
                        }}
                      >
                        Pago parcial · Faltan {fmtMontoItem(it, it.montoFaltante)}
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
                          if (it.bloqueadoPagado || it.esCorteTarjeta) return;
                          setEditandoMontoKey(it.key);
                          setMontoEditado(String(it.monto || ""));
                        }}
                        disabled={it.bloqueadoPagado || it.esCorteTarjeta}
                        title={
                          it.esCorteTarjeta
                            ? "El balance al corte se cambia en Tarjetas"
                            : it.bloqueadoPagado
                            ? it.esAbonadoPrestamo
                              ? "Abono registrado en Movimientos / Préstamos"
                              : "Préstamo saldado — pago completado"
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
                          cursor: it.bloqueadoPagado || it.esCorteTarjeta ? "default" : "pointer",
                          textDecorationLine: it.bloqueadoPagado || it.esCorteTarjeta || estado.pagado ? "none" : "underline",
                          textDecorationStyle: "dotted",
                          textDecorationColor: it.esTarjeta ? "rgba(168, 85, 247, 0.5)" : "var(--line)",
                          textUnderlineOffset: 3,
                        }}
                      >
                        {fmtMontoItem(it)}
                      </button>
                    )}
                  </div>

                  {(() => {
                    const bloqueadoPorPeriodo = !estado.pagado && esPeriodoFuturo;
                    const bloqueadoPorIngreso = !estado.pagado && !bloqueadoPorPeriodo && bloqueaPorIngresoSinReportar;
                    const bloqueadoPorAhorro = !estado.pagado && !bloqueadoPorPeriodo && !bloqueadoPorIngreso && reglaAhorro.bloqueaGastosChecklist && !esItemAhorro(it);
                    const bloqueadoCheck = bloqueadoPorPeriodo || bloqueadoPorIngreso || bloqueadoPorAhorro;
                    const disabledCheck =
                      confirmandoKey === it.key ||
                      it.bloqueadoPagado ||
                      bloqueadoPorPeriodo ||
                      bloqueadoPorAhorro ||
                      confirmandoLote ||
                      (modoSeleccion && estado.pagado);
                    if (it.esOrdenCompra && !estado.pagado) {
                      return (
                        <button
                          type="button"
                          onClick={() => {
                            if (onOpenOrden) onOpenOrden(it.ordenCompraId);
                            else if (onNavigate) onNavigate("ordenes-compra");
                          }}
                          title="Ir a la orden de compra para buscar los productos y completarla"
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 5,
                            padding: "5px 10px",
                            borderRadius: 999,
                            border: "1.5px solid #0f9d94",
                            background: "rgba(15, 157, 148, 0.12)",
                            color: "#0f9d94",
                            fontSize: 11.5,
                            fontWeight: 700,
                            cursor: "pointer",
                            flexShrink: 0,
                          }}
                        >
                          <ShoppingCart size={13} />
                          <span>Ir a orden</span>
                          <ArrowRight size={12} />
                        </button>
                      );
                    }
                    const autoPagoItem = obtenerAutoPagoCorreoItem(it);
                    const esAutoPagoPendiente = Boolean(
                      autoPagoItem && !estado.pagado && !bloqueadoCheck && !modoSeleccion
                    );
                    return (
                      <button
                        onClick={() => {
                          if (it.bloqueadoPagado) return;
                          if (bloqueadoPorPeriodo) {
                            mostrarAvisoPeriodoFuturo();
                            return;
                          }
                          if (bloqueadoPorIngreso) {
                            mostrarAvisoIngresoSinReportar(true);
                            return;
                          }
                          if (bloqueadoPorAhorro) {
                            setAhorroRapidoToast(
                              `Ahorro obligatorio activo: ahorra primero ${formatMoney(reglaAhorro.faltanteAhorro)} para desbloquear este gasto.`
                            );
                            setTimeout(() => setAhorroRapidoToast(null), 5000);
                            return;
                          }
                          if (modoSeleccion) {
                            if (!estado.pagado) toggleSeleccion(it.key);
                            return;
                          }
                          if (esAutoPagoPendiente) {
                            setGmailSyncItemObjetivo(it);
                            setShowGmailSyncModal(true);
                            return;
                          }
                          toggleItem(it);
                        }}
                        disabled={disabledCheck}
                        title={
                          bloqueadoPorPeriodo
                            ? `Período futuro: podrás marcar este pago a partir del ${fechaHabilitacionTexto}`
                            : bloqueadoPorIngreso
                            ? `Reporta primero el ingreso neto de ${MESES[periodo.month - 1]} ${periodo.quincena} para habilitar el check`
                            : bloqueadoPorAhorro
                            ? `Ahorro obligatorio activo: ahorra ${formatMoney(reglaAhorro.faltanteAhorro)} primero para desbloquear`
                            : it.bloqueadoPagado
                              ? it.esOrdenCompra
                                ? "Orden de compra completada"
                                : it.esAbonadoPrestamo
                                  ? "Abono registrado en Movimientos / Préstamos"
                                  : "Préstamo saldado — pago completado"
                              : modoSeleccion
                                ? seleccionados.has(it.key)
                                  ? "Quitar de la selección"
                                  : "Seleccionar para pagar"
                                : estado.pagado
                                  ? "Marcar como pendiente"
                                  : esAutoPagoPendiente
                                    ? `Pago recurrente Gmail (${autoPagoItem.remitente}) sin detectar aún — clic para sincronizar o marcar manualmente`
                                    : "Marcar como pagado"
                        }
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          width: 26,
                          height: 26,
                          borderRadius: "50%",
                          border: bloqueadoCheck
                            ? "2px solid var(--amber)"
                            : modoSeleccion
                              ? seleccionados.has(it.key)
                                ? "2px solid var(--sage)"
                                : it.esTarjeta
                                  ? "2px solid var(--cal-super-color)"
                                  : it.esPrestamo
                                    ? "2px solid var(--amber)"
                                    : "2px solid var(--ink-soft)"
                              : estado.pagado
                                ? "2px solid var(--sage)"
                                : esAutoPagoPendiente
                                  ? "2px solid var(--blue)"
                                  : it.esTarjeta
                                    ? "2px solid var(--cal-super-color)"
                                    : it.esPrestamo
                                      ? "2px solid var(--amber)"
                                      : "2px solid var(--ink-soft)",
                          background: bloqueadoCheck
                            ? "var(--amber-bg)"
                            : modoSeleccion
                              ? seleccionados.has(it.key)
                                ? "var(--sage)"
                                : it.esTarjeta
                                  ? "var(--cal-super-bg)"
                                  : it.esPrestamo
                                    ? "var(--amber-bg)"
                                    : "var(--paper)"
                              : estado.pagado
                                ? "var(--sage)"
                                : esAutoPagoPendiente
                                  ? "var(--blue-bg)"
                                  : it.esTarjeta
                                    ? "var(--cal-super-bg)"
                                    : it.esPrestamo
                                      ? "var(--amber-bg)"
                                      : "var(--paper)",
                          color: bloqueadoCheck
                            ? "var(--amber)"
                            : esAutoPagoPendiente
                              ? "var(--blue)"
                              : "#ffffff",
                          cursor: it.bloqueadoPagado || bloqueadoPorPeriodo || bloqueadoPorAhorro || (modoSeleccion && estado.pagado) ? "not-allowed" : confirmandoKey === it.key ? "wait" : "pointer",
                          flexShrink: 0,
                          opacity: bloqueadoCheck ? 0.78 : modoSeleccion && estado.pagado ? 0.4 : 1,
                          transition: "background 0.15s ease, border-color 0.15s ease",
                          boxShadow: "none",
                        }}
                      >
                        {bloqueadoCheck ? (
                          <Lock size={13} />
                        ) : (modoSeleccion ? seleccionados.has(it.key) : estado.pagado) ? (
                          <Check size={15} strokeWidth={3.2} style={{ color: "#ffffff" }} />
                        ) : esAutoPagoPendiente ? (
                          <Repeat size={13} strokeWidth={2.5} style={{ color: "var(--blue)" }} />
                        ) : null}
                      </button>
                    );
                  })()}
                </div>

                {/* Fila de detalles: Vencimiento, Evento, Renovación, Entidad, Página de pago, Datos bancarios, Monto USD */}
                {(it.esOrdenCompra ||
                  it.esPrestamo ||
                  it.esTarjeta ||
                  it.esEvento ||
                  it.esRenovacion ||
                  it.esVariable ||
                  it.esPagoRapido ||
                  Boolean(urlPagoItem) ||
                  Boolean(entidadItem?.name && !it.esPrestamo && !it.esTarjeta && !it.esEvento && !it.esOrdenCompra) ||
                  (estado.metodoPago === "Descuento Nómina" && estado.fuenteIngresoNombre)) && (
                  <div style={{ paddingLeft: 42, display: "flex", flexDirection: "column", gap: 3.5, width: "100%", boxSizing: "border-box" }}>
                    {it.esOrdenCompra && (
                      <div style={{ fontSize: 11.5, color: "var(--ink-soft)", display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                        {it.ordenFolio && <span className="despensa-mono" style={{ fontWeight: 700, color: "var(--ink)" }}>{it.ordenFolio}</span>}
                        <span>
                          {it.ordenCompradosCount > 0 && !estado.pagado
                            ? `${it.ordenCompradosCount}/${it.ordenProductosCount} productos en carrito`
                            : `${it.ordenProductosCount} ${it.ordenProductosCount === 1 ? "producto" : "productos"}`}
                        </span>
                        <span>· {estado.pagado ? "Orden completada" : it.ordenEstado || "Activa"}</span>
                      </div>
                    )}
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

                    {it.esRenovacion && (
                      <div style={{ fontSize: 11, color: "var(--ink-soft)", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                        {(it.fechaVencimiento || it.fechaEvento) && (
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
                            <Calendar size={11} /> {it.fechaVencimiento ? "Límite:" : "Fecha:"}{" "}
                            <strong style={{ color: "var(--ink)" }}>{formatoFechaCuota(it.fechaVencimiento || it.fechaEvento)}</strong>
                          </span>
                        )}
                        {(entidadItem?.name || it.entidadName) && (
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
                            <Landmark size={11} /> <strong style={{ color: "var(--ink)" }}>{entidadItem?.name || it.entidadName}</strong>
                          </span>
                        )}
                        {it.numeroReferencia && (
                          <span>Ref: <strong className="despensa-mono" style={{ color: "var(--ink)" }}>{it.numeroReferencia}</strong></span>
                        )}
                        {it.categoriaGasto && (
                          <span>Categoría: <strong style={{ color: "var(--ink)" }}>{it.categoriaGasto}</strong></span>
                        )}
                      </div>
                    )}

                    {!it.esPrestamo && !it.esTarjeta && !it.esEvento && !it.esOrdenCompra && !it.esRenovacion && entidadItem?.name && (
                      <div style={{ fontSize: 11.5, color: "var(--ink-soft)", display: "flex", alignItems: "center", gap: 4 }}>
                        <Landmark size={11} />
                        <span>Entidad: <strong style={{ color: "var(--ink)" }}>{entidadItem.name}</strong></span>
                      </div>
                    )}

                    {it.esPrestamo && (it.fechaCuota || it.diaSinRegistrar) && (
                      <div style={{ fontSize: 11, color: "var(--ink-soft)", display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                        {it.fechaCuota && (
                          <span>
                            Vence: <strong>{formatoFechaCuota(it.fechaCuota)}</strong>
                          </span>
                        )}
                        {it.diaSinRegistrar && (
                          <span style={{ color: "var(--amber)", fontWeight: 600 }}>
                            (día sin registrar)
                          </span>
                        )}
                      </div>
                    )}

                    {it.esPrestamo && it.pagadoPorMovimiento && (
                      <div style={{ fontSize: 11, color: "var(--ink-soft)", display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        {it.fechaUltimoPago && (
                          <span>
                            Fecha pago: <strong style={{ color: "var(--ink)" }}>{formatoFechaCuota(it.fechaUltimoPago)}</strong>
                          </span>
                        )}
                        {it.esAbonadoPrestamo && it.saldoPendiente > 0 ? (
                          <span>
                            Saldo restante: <strong className="despensa-mono" style={{ color: "var(--amber)" }}>{formatMoney(it.saldoPendiente)}</strong>
                          </span>
                        ) : it.esSaldado ? (
                          <span style={{ color: "var(--sage)", fontWeight: 600 }}>
                            Préstamo saldado al 100%
                          </span>
                        ) : null}
                      </div>
                    )}

                    {(it.esPrestamo || it.esTarjeta) && it.entidadName && (
                      <div style={{ fontSize: 11.5, color: it.esTarjeta ? "#c084fc" : "var(--ink-soft)", display: "flex", alignItems: "center", gap: 4 }}>
                        {it.esTarjeta ? <CreditCard size={11} style={{ color: "#a855f7" }} /> : <Landmark size={11} />}
                        <span>Pagar a: <strong style={{ color: "var(--ink)" }}>{it.entidadName}</strong></span>
                      </div>
                    )}

                    {it.esCorteTarjeta && (
                      <div style={{ fontSize: 11, color: "var(--ink-soft)" }}>
                        Corte {formatoFechaCuota(it.fechaCorte)} · Vence <strong>{formatoFechaCuota(it.fechaVencimiento)}</strong>
                        {" · "}Pago mínimo: {it.pagoMinimo != null ? fmtMontoItem(it, it.pagoMinimo) : "sin registrar"}
                        {it.abonoPresupuestado > 0 && ` · Abono presupuestado: ${formatMoney(it.abonoPresupuestado)}`}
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

                    {urlPagoItem && (
                      <div style={{ marginTop: 2 }}>
                        <a
                          href={urlPagoItem}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          title={`Abrir página de pago en línea: ${urlPagoItem}`}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 5,
                            fontSize: 11.5,
                            fontWeight: 600,
                            color: "#0f9d94",
                            background: "rgba(15, 157, 148, 0.1)",
                            border: "1px solid rgba(15, 157, 148, 0.3)",
                            borderRadius: 7,
                            padding: "4px 9px",
                            textDecoration: "none",
                            width: "fit-content",
                            maxWidth: "100%",
                          }}
                        >
                          <ExternalLink size={12} style={{ flexShrink: 0 }} />
                          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            Pagar en línea{dominioPagoItem ? ` · ${dominioPagoItem}` : ""}
                          </span>
                        </a>
                      </div>
                    )}

                    {it.esPagoRapido && (
                      <div style={{ fontSize: 11, color: "var(--amber)", display: "flex", alignItems: "center", gap: 3, fontWeight: 600 }}>
                        🚀 Monto aumentado por Pago rápido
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
                    {!it.esPrestamo && !it.esTarjeta && !it.esEvento && !it.esDiezmo && !it.esMetaAhorro && !it.esRenovacion && !it.bloqueadoPagado && (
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

                  {esConTarjeta(it) && (
                    <span
                      title="Se paga con la tarjeta: no suma al total de esta quincena"
                      style={{ fontSize: 10.5, fontWeight: 700, padding: "2px 7px", borderRadius: 6, background: "var(--paper)", color: "var(--ink-soft)", border: "1px solid var(--line)", whiteSpace: "nowrap" }}
                    >
                      Con tarjeta · no suma
                    </span>
                  )}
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
        };

        if (esMovil) {
          const obtenerTagMovil = (it) => {
            if (esConTarjeta(it)) return { label: "Con tarjeta", tone: "purple" };
            if (it.esOrdenCompra) return { label: "Supermercado", tone: "sage" };
            if (it.esPrestamo) return { label: "Préstamo", tone: "amber" };
            if (it.esTarjeta) return { label: "Tarjeta", tone: "purple" };
            if (it.esMetaAhorro || esItemAhorro(it)) return { label: "Ahorro", tone: "sage" };
            if (it.esEvento) return { label: "Evento", tone: "blue" };
            if (it.esDiezmo) return { label: "Diezmo", tone: "sage" };
            if (it.esRenovacion) return { label: "Renovación", tone: "amber" };
            if (it.esSeguroCuota) return { label: "Seguro", tone: "sage" };
            if (it.esConsumoGradual) return { label: "Gradual", tone: "neutral" };
            if (it.esVariable) return { label: "Variable", tone: "neutral" };
            return { label: "Fijo", tone: "neutral" };
          };

          const renderFilaCompactaMovil = (it, idx) => {
            const estadoBase = checklist?.items?.[it.key] || {};
            const pagado = esItemPagado(it);
            const bloqueadoPorPeriodo = !pagado && esPeriodoFuturo;
            const bloqueadoPorIngreso = !pagado && !bloqueadoPorPeriodo && bloqueaPorIngresoSinReportar;
            const bloqueadoPorAhorro = !pagado && !bloqueadoPorPeriodo && !bloqueadoPorIngreso && reglaAhorro.bloqueaGastosChecklist && !esItemAhorro(it);
            const bloqueadoCheck = bloqueadoPorPeriodo || bloqueadoPorIngreso || bloqueadoPorAhorro;
            const metodoTexto = estadoBase.metodoPago || it.metodoDefault || "Sin método";
            const tag = obtenerTagMovil(it);
            const seleccionado = modoSeleccion && seleccionados.has(it.key);

            if (it.esConsumoGradual) {
              const pct = it.monto > 0 ? Math.min((it.gastadoReal / it.monto) * 100, 100) : 0;
              const excedido = it.gastadoReal > it.monto;
              const r = 10;
              const c = 2 * Math.PI * r;
              const off = c - (pct / 100) * c;
              return (
                <div key={`${periodoKey}:${it.key}`} className={`despensa-clm-row${idx > 0 ? " has-divider" : ""}`}>
                  <button
                    type="button"
                    className="despensa-clm-icon-hit"
                    onClick={() => setItemMovilDetalleKey(it.key)}
                    aria-label={`Ver detalles de ${it.nombre}`}
                  >
                    {renderAvatarItem(it, 36, false)}
                  </button>
                  <button
                    type="button"
                    className="despensa-clm-row-main"
                    onClick={() => setItemMovilDetalleKey(it.key)}
                  >
                    <div className="despensa-clm-row-title">{it.nombre}</div>
                    <div className="despensa-clm-gradual-line">
                      <div className="despensa-clm-gradual-bar">
                        <div
                          className={`despensa-clm-gradual-fill${excedido ? " is-over" : ""}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="despensa-mono despensa-clm-gradual-pct">
                        {formatMoney(it.gastadoReal)} · {pct.toFixed(0)}%
                      </span>
                    </div>
                  </button>
                  <button
                    type="button"
                    className="despensa-clm-row-right"
                    onClick={() => setItemMovilDetalleKey(it.key)}
                  >
                    <span className={`despensa-mono despensa-clm-amount${excedido ? " is-over" : ""}`}>
                      {formatMoney(it.monto)}
                    </span>
                    <span className={`despensa-clm-tag is-${tag.tone}`}>{tag.label}</span>
                  </button>
                  <button
                    type="button"
                    className="despensa-clm-check-hit"
                    onClick={() => setItemMovilDetalleKey(it.key)}
                    aria-label={`Ver consumo gradual de ${it.nombre}`}
                  >
                    <svg width="24" height="24" viewBox="0 0 24 24" className="despensa-clm-mini-ring">
                      <circle cx="12" cy="12" r={r} className="despensa-clm-mini-track" />
                      <circle
                        cx="12"
                        cy="12"
                        r={r}
                        className={`despensa-clm-mini-fill${excedido ? " is-over" : ""}`}
                        strokeDasharray={c}
                        strokeDashoffset={off}
                      />
                    </svg>
                  </button>
                </div>
              );
            }

            const entidadMovil = resolverEntidadChecklistItem(it, entidades, prestamos, tarjetas, contratos);
            const urlPagoMovil = resolverUrlPagoChecklistItem(it, entidadMovil, categoriasGasto);
            const dominioPagoMovil = urlPagoMovil ? etiquetaDominioUrl(urlPagoMovil) : "";

            const detallesSub = [];
            if (it.esOrdenCompra) {
              const cantTxt =
                it.ordenCompradosCount > 0 && !pagado
                  ? `${it.ordenCompradosCount}/${it.ordenProductosCount} en carrito`
                  : `${it.ordenProductosCount || 0} ${(it.ordenProductosCount || 0) === 1 ? "producto" : "productos"}`;
              detallesSub.push(cantTxt);
              if (it.ordenFolio) detallesSub.push(it.ordenFolio);
              detallesSub.push(pagado ? "Completada" : "Toca para abrir lista");
            } else if (it.esConsumoCicloTarjeta) {
              if (it.consumosResumen) detallesSub.push(it.consumosResumen);
              if (it.fechaVencimientoTarjeta) detallesSub.push(`Vence ${formatoFechaCuota(it.fechaVencimientoTarjeta)}`);
              if (detallesSub.length === 0) detallesSub.push(metodoTexto);
            } else if (it.esCorteTarjeta) {
              if (it.esPagoParcial) detallesSub.push(`Pago parcial · Faltan ${fmtMontoItem(it, it.montoFaltante)}`);
              detallesSub.push(`Vence ${formatoFechaCuota(it.fechaVencimiento)}`);
              if (it.pagoMinimo != null) detallesSub.push(`Mín. ${fmtMontoItem(it, it.pagoMinimo)}`);
            } else {
              detallesSub.push(metodoTexto);
              if (pagado && estadoBase.fechaPagoTarjeta && estadoBase.tarjetaNombre) {
                const ult4Sub = estadoBase.tarjetaUltimos4 ? ` •••• ${estadoBase.tarjetaUltimos4}` : "";
                detallesSub.push(`${estadoBase.tarjetaNombre}${ult4Sub} → ${formatoFechaCuota(estadoBase.fechaPagoTarjeta)}`);
              } else if (it.esRenovacion && (it.fechaVencimiento || it.fechaEvento)) {
                detallesSub.push(`Límite ${formatoFechaCuota(it.fechaVencimiento || it.fechaEvento)}`);
              } else if (it.esSeguroCuota && (it.fechaVencimiento || it.fechaEvento)) {
                detallesSub.push(`Vence ${formatoFechaCuota(it.fechaVencimiento || it.fechaEvento)}`);
              } else if (it.esPrestamo && (it.esPagoParcial || it.fechaCuota || it.diaSinRegistrar)) {
                if (it.esPagoParcial) {
                  detallesSub.push(`Pago parcial · Faltan ${formatMoney(it.montoFaltante)}`);
                }
                if (it.fechaCuota) detallesSub.push(`Vence ${formatoFechaCuota(it.fechaCuota)}`);
                if (it.diaSinRegistrar) detallesSub.push("día sin registrar");
              } else if (it.esEvento && it.fechaEvento) {
                detallesSub.push(formatoFechaCuota(it.fechaEvento));
              } else if (it.bloqueadoPagado) {
                detallesSub.push(it.esAbonadoPrestamo ? "Abonado" : "Saldado");
              } else if (
                entidadMovil?.name &&
                entidadMovil.name.trim().toLowerCase() !== String(it.nombre || "").trim().toLowerCase()
              ) {
                detallesSub.push(entidadMovil.name);
              }
            }

            const abrirOrdenCompra = () => {
              if (onOpenOrden) onOpenOrden(it.ordenCompraId);
              else if (onNavigate) onNavigate("ordenes-compra");
            };

            const autoPagoItemMovil = obtenerAutoPagoCorreoItem(it);
            const esAutoPagoPendienteMovil = Boolean(
              autoPagoItemMovil && !pagado && !bloqueadoCheck && !modoSeleccion
            );

            const handleToggleCheck = () => {
              if (it.esOrdenCompra) {
                if (!pagado) abrirOrdenCompra();
                return;
              }
              if (it.bloqueadoPagado) return;
              if (bloqueadoPorPeriodo) {
                mostrarAvisoPeriodoFuturo();
                return;
              }
              if (bloqueadoPorIngreso) {
                mostrarAvisoIngresoSinReportar(true);
                return;
              }
              if (bloqueadoPorAhorro) {
                setAhorroRapidoToast(
                  `Ahorro obligatorio activo: ahorra primero ${formatMoney(reglaAhorro.faltanteAhorro)} para desbloquear este gasto.`
                );
                setTimeout(() => setAhorroRapidoToast(null), 5000);
                return;
              }
              if (modoSeleccion) {
                if (!pagado) toggleSeleccion(it.key);
                return;
              }
              if (esAutoPagoPendienteMovil) {
                setGmailSyncItemObjetivo(it);
                setShowGmailSyncModal(true);
                return;
              }
              toggleItem(it);
            };

            const handleAbrirFila = () => {
              if (it.esOrdenCompra && !pagado) {
                abrirOrdenCompra();
                return;
              }
              if (modoSeleccion && !pagado && !bloqueadoCheck && !it.bloqueadoPagado) {
                toggleSeleccion(it.key);
              } else {
                setItemMovilDetalleKey(it.key);
              }
            };

            const disabledCheck = it.esOrdenCompra
              ? pagado
              : confirmandoKey === it.key ||
                it.bloqueadoPagado ||
                bloqueadoPorPeriodo ||
                bloqueadoPorAhorro ||
                confirmandoLote ||
                (modoSeleccion && pagado);

            return (
              <div
                key={`${periodoKey}:${it.key}`}
                className={`despensa-clm-row${idx > 0 ? " has-divider" : ""}${pagado ? " is-paid" : ""}${seleccionado ? " is-selected" : ""}`}
              >
                <button
                  type="button"
                  className="despensa-clm-icon-hit"
                  onClick={handleAbrirFila}
                  aria-label={it.esOrdenCompra && !pagado ? `Abrir orden ${it.nombre}` : `Ver detalles de ${it.nombre}`}
                >
                  {renderAvatarItem(it, 36, pagado)}
                </button>

                <button
                  type="button"
                  className="despensa-clm-row-main"
                  onClick={handleAbrirFila}
                >
                  <div className={`despensa-clm-row-title${pagado ? " is-paid" : ""}`}>
                    {it.nombre}
                  </div>
                  <div className="despensa-clm-row-sub">
                    {detallesSub.join(" · ")}
                  </div>
                </button>

                <button
                  type="button"
                  className="despensa-clm-row-right"
                  onClick={handleAbrirFila}
                >
                  <span className={`despensa-mono despensa-clm-amount${pagado ? " is-paid" : ""}`}>
                    {fmtMontoItem(it)}
                  </span>
                  <span className={`despensa-clm-tag is-${tag.tone}`}>
                    {it.bloqueadoPagado
                      ? it.esOrdenCompra
                        ? "Completada"
                        : it.esAbonadoPrestamo
                          ? "Abonado"
                          : "Saldado"
                      : tag.label}
                  </span>
                </button>

                {urlPagoMovil && !pagado && !it.esOrdenCompra && (
                  <a
                    href={urlPagoMovil}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    title={`Pagar en línea${dominioPagoMovil ? ` (${dominioPagoMovil})` : ""}`}
                    aria-label={`Abrir página de pago en línea para ${it.nombre}`}
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: "50%",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      background: "rgba(15, 157, 148, 0.12)",
                      border: "1px solid rgba(15, 157, 148, 0.35)",
                      color: "#0f9d94",
                      flexShrink: 0,
                      textDecoration: "none",
                    }}
                  >
                    <ExternalLink size={13} strokeWidth={2.2} />
                  </a>
                )}

                {it.esOrdenCompra && !pagado ? (
                  <button
                    type="button"
                    className="despensa-clm-check-hit"
                    onClick={abrirOrdenCompra}
                    title="Ir a la orden de compra para buscar los productos y completarla"
                    aria-label={`Abrir orden de compra ${it.nombre}`}
                  >
                    <span
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: "50%",
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        background: "rgba(15, 157, 148, 0.14)",
                        border: "1.5px solid #0f9d94",
                        color: "#0f9d94",
                      }}
                    >
                      <ShoppingCart size={14} strokeWidth={2.4} />
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className="despensa-clm-check-hit"
                    onClick={handleToggleCheck}
                    disabled={disabledCheck}
                    title={
                      bloqueadoPorPeriodo
                        ? `Período futuro: podrás marcar este pago a partir del ${fechaHabilitacionTexto}`
                        : bloqueadoPorIngreso
                          ? `Reporta primero el ingreso neto de ${MESES[periodo.month - 1]} ${periodo.quincena} para habilitar el check`
                          : esAutoPagoPendienteMovil
                            ? `Pago recurrente Gmail (${autoPagoItemMovil.remitente}) sin detectar aún — toca para sincronizar o marcar manualmente`
                            : undefined
                    }
                    aria-label={
                      bloqueadoPorPeriodo
                        ? `${it.nombre} bloqueado hasta el ${fechaHabilitacionTexto}`
                        : bloqueadoPorIngreso
                          ? `Reportar ingreso de la quincena para desbloquear ${it.nombre}`
                          : pagado
                            ? `Desmarcar ${it.nombre}`
                            : esAutoPagoPendienteMovil
                              ? `Sincronizar pago recurrente de ${it.nombre} desde Gmail`
                              : `Marcar ${it.nombre} como pagado`
                    }
                  >
                    <span
                      className={`despensa-clm-circle${
                        bloqueadoCheck
                          ? " is-locked"
                          : modoSeleccion
                            ? seleccionado
                              ? " is-select-on"
                              : " is-select-off"
                            : pagado
                              ? " is-checked"
                              : esAutoPagoPendienteMovil
                                ? " is-recurring"
                                : ""
                      }`}
                    >
                      {bloqueadoCheck ? (
                        <Lock size={12} />
                      ) : (modoSeleccion ? seleccionado : pagado) ? (
                        <Check size={14} strokeWidth={3} />
                      ) : esAutoPagoPendienteMovil ? (
                        <Repeat size={13} strokeWidth={2.5} />
                      ) : null}
                    </span>
                  </button>
                )}
              </div>
            );
          };

          const totalSelMovil = items
            .filter((it) => seleccionados.has(it.key))
            .reduce((s, it) => s + montoLoteItem(it), 0);
          const itemMovilVivo = itemMovilDetalleKey
            ? items.find((x) => x.key === itemMovilDetalleKey) || null
            : null;

          const bloquesMovil = [];
          if (itemsPendientes.length > 0) {
            if (!esPeriodoFuturo && !bloqueaPorIngresoSinReportar && reglaAhorro.bloqueaGastosChecklist && ahorrosPendientes.length > 0) {
              bloquesMovil.push({ key: "ahorros", label: `Primero · Ahorro (${ahorrosPendientes.length})`, tone: "sage", list: ahorrosPendientes });
              for (const grupo of agruparItemsChecklist(noAhorrosPendientes, esConTarjeta)) {
                bloquesMovil.push({
                  key: `bloq-${grupo.id}`,
                  label: `${grupo.label} · ${grupo.items.length} (${fmtTotalGrupo(grupo)})`,
                  tone: grupo.tone || "muted",
                  list: grupo.items,
                });
              }
            } else {
              for (const grupo of agruparItemsChecklist(itemsPendientes, esConTarjeta)) {
                bloquesMovil.push({
                  key: `pend-${grupo.id}`,
                  label: `${grupo.label} · ${grupo.items.length} (${fmtTotalGrupo(grupo)})`,
                  tone: grupo.tone || "muted",
                  list: grupo.items,
                });
              }
            }
          }
          if (itemsPagados.length > 0) {
            bloquesMovil.push({
              key: "pagados",
              label: itemsPendientes.length > 0 ? `Ya pagados · ${itemsPagados.length} (${formatMoney(totales.pagado)})` : null,
              tone: "paid",
              list: itemsPagados,
            });
          }

          return (
            <div className="despensa-clm-wrap">
              <div className="despensa-clm-section-head">
                <h3 className="despensa-clm-section-title">Pagos de la quincena</h3>
                <span className="despensa-mono despensa-clm-section-count">
                  {itemsPagados.length} pagados · {itemsPendientes.length} pend.
                </span>
              </div>

              <div className="despensa-clm-list-card">
                {bloquesMovil.map((bloque, bIdx) => (
                  <React.Fragment key={bloque.key}>
                    {bloque.label && (
                      <div className={`despensa-clm-group-divider is-${bloque.tone}${bIdx > 0 ? " has-top" : ""}`}>
                        {bloque.label}
                      </div>
                    )}
                    {bloque.list.map((it, idx) =>
                      renderFilaCompactaMovil(it, bloque.label ? idx : idx + (bIdx > 0 ? 1 : 0))
                    )}
                  </React.Fragment>
                ))}
              </div>

              {modoSeleccion ? (
                <div className="despensa-clm-batch-actions">
                  <button
                    type="button"
                    className="despensa-clm-cancel-btn"
                    onClick={salirModoSeleccion}
                    disabled={confirmandoLote}
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    className="despensa-clm-primary-btn"
                    onClick={confirmarSeleccionados}
                    disabled={seleccionados.size === 0 || confirmandoLote}
                  >
                    {confirmandoLote
                      ? "Confirmando…"
                      : seleccionados.size > 0
                        ? `Confirmar ${seleccionados.size} (${formatMoney(totalSelMovil)})`
                        : "Selecciona pagos arriba"}
                  </button>
                </div>
              ) : !esPeriodoFuturo && !bloqueaPorIngresoSinReportar && itemsPendientes.length > 0 ? (
                <button
                  type="button"
                  className="despensa-clm-primary-btn"
                  onClick={() => setModoSeleccion(true)}
                >
                  Seleccionar varios para pagar
                </button>
              ) : null}

              {itemMovilVivo &&
                typeof document !== "undefined" &&
                createPortal(
                  <div
                    className="despensa-clm-sheet-backdrop"
                    onClick={() => setItemMovilDetalleKey(null)}
                  >
                    <div
                      className="despensa-clm-sheet"
                      role="dialog"
                      aria-modal="true"
                      aria-label={`Detalles de ${itemMovilVivo.nombre}`}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="despensa-clm-sheet-handle" />
                      <div className="despensa-clm-sheet-head">
                        <div>
                          <div className="despensa-clm-sheet-title">{itemMovilVivo.nombre}</div>
                          <div className="despensa-clm-sheet-sub">
                            Edita monto, método de pago, fecha o estado
                          </div>
                        </div>
                        <button
                          type="button"
                          className="despensa-clm-sheet-close"
                          onClick={() => setItemMovilDetalleKey(null)}
                          aria-label="Cerrar detalles"
                        >
                          <X size={18} />
                        </button>
                      </div>
                      <div className="despensa-clm-sheet-content">
                        {renderChecklistItem(itemMovilVivo)}
                      </div>
                    </div>
                  </div>,
                  document.body
                )}
            </div>
          );
        }

        return (
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            {/* Sub-sección 1: Pagos pendientes */}
            <section aria-label="Pagos pendientes">
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                  flexWrap: "wrap",
                  padding: "8px 12px",
                  marginBottom: 10,
                  borderRadius: 9,
                  background: "var(--paper)",
                  border: "1px solid var(--line)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                  <Clock size={15} style={{ color: itemsPendientes.length > 0 ? "var(--amber)" : "var(--sage)", flexShrink: 0 }} />
                  <span className="despensa-tab-font" style={{ fontSize: 12.5, fontWeight: 700, color: "var(--ink)" }}>
                    Pendientes
                  </span>
                  <span
                    className="despensa-mono"
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      padding: "1px 7px",
                      borderRadius: 6,
                      background: itemsPendientes.length > 0 ? "var(--amber-bg)" : "var(--sage-bg)",
                      color: itemsPendientes.length > 0 ? "var(--amber)" : "var(--sage)",
                    }}
                  >
                    {itemsPendientes.length}
                  </span>
                </div>
                <span
                  className="despensa-mono"
                  style={{
                    fontSize: 12.5,
                    fontWeight: 700,
                    color: totales.pendiente > 0 ? "var(--stamp)" : "var(--sage)",
                  }}
                >
                  {formatMoney(totales.pendiente)}
                  {totales.pendienteUSD >= 0.01 && ` · ${fmtUSD(totales.pendienteUSD)}`}
                </span>
              </div>

              {itemsPendientes.length > 0 ? (
                !esPeriodoFuturo && !bloqueaPorIngresoSinReportar && reglaAhorro.bloqueaGastosChecklist && ahorrosPendientes.length > 0 ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                    <div>
                      <div
                        style={{
                          fontSize: 11.5,
                          fontWeight: 700,
                          color: "var(--sage)",
                          textTransform: "uppercase",
                          letterSpacing: "0.04em",
                          marginBottom: 8,
                          display: "flex",
                          alignItems: "center",
                          gap: 6,
                        }}
                      >
                        <PiggyBank size={13} /> Primero · Ahorro para desbloquear ({ahorrosPendientes.length})
                      </div>
                      <div className="checklist-items-grid">
                        {ahorrosPendientes.map(renderChecklistItem)}
                      </div>
                    </div>
                    {noAhorrosPendientes.length > 0 && (
                      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                        <div
                          style={{
                            fontSize: 11.5,
                            fontWeight: 700,
                            color: "var(--amber)",
                            textTransform: "uppercase",
                            letterSpacing: "0.04em",
                            display: "flex",
                            alignItems: "center",
                            gap: 6,
                          }}
                        >
                          <Lock size={12} /> Bloqueados hasta ahorrar ({noAhorrosPendientes.length})
                        </div>
                        {agruparItemsChecklist(noAhorrosPendientes, esConTarjeta).map((grupo) => (
                          <div key={`bloq-${grupo.id}`}>
                            <div
                              style={{
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "space-between",
                                gap: 8,
                                fontSize: 11,
                                fontWeight: 700,
                                color: grupo.tone === "amber" ? "var(--amber)" : grupo.tone === "sage" ? "var(--sage)" : "var(--ink-soft)",
                                textTransform: "uppercase",
                                letterSpacing: "0.04em",
                                marginBottom: 7,
                                paddingBottom: 4,
                                borderBottom: "1px solid var(--line-soft)",
                              }}
                            >
                              <span>{grupo.label} ({grupo.items.length})</span>
                              <span className="despensa-mono">{fmtTotalGrupo(grupo)}</span>
                            </div>
                            <div className="checklist-items-grid">
                              {grupo.items.map(renderChecklistItem)}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                    {agruparItemsChecklist(itemsPendientes, esConTarjeta).map((grupo) => (
                      <div key={`pend-${grupo.id}`}>
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 8,
                            fontSize: 11,
                            fontWeight: 700,
                            color: grupo.tone === "amber" ? "var(--amber)" : grupo.tone === "sage" ? "var(--sage)" : "var(--ink-soft)",
                            textTransform: "uppercase",
                            letterSpacing: "0.04em",
                            marginBottom: 7,
                            paddingBottom: 4,
                            borderBottom: "1px solid var(--line-soft)",
                          }}
                        >
                          <span>{grupo.label} ({grupo.items.length})</span>
                          <span className="despensa-mono">{fmtTotalGrupo(grupo)}</span>
                        </div>
                        <div className="checklist-items-grid">
                          {grupo.items.map(renderChecklistItem)}
                        </div>
                      </div>
                    ))}
                  </div>
                )
              ) : (
                <div
                  style={{
                    padding: "14px 16px",
                    borderRadius: 10,
                    border: "1px dashed rgba(16, 185, 129, 0.45)",
                    background: "rgba(16, 185, 129, 0.07)",
                    color: "var(--sage)",
                    fontSize: 12.5,
                    fontWeight: 600,
                    textAlign: "center",
                  }}
                >
                  No tienes pagos pendientes en esta quincena.
                </div>
              )}
            </section>

            {/* Sub-sección 2: Ya pagados (incluye préstamos abonados o saldados) */}
            <section aria-label="Pagos realizados">
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                  flexWrap: "wrap",
                  padding: "8px 12px",
                  marginBottom: 10,
                  borderRadius: 9,
                  background: "rgba(16, 185, 129, 0.08)",
                  border: "1px solid rgba(16, 185, 129, 0.35)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                  <Check size={15} style={{ color: "#10b981", flexShrink: 0 }} />
                  <span className="despensa-tab-font" style={{ fontSize: 12.5, fontWeight: 700, color: "var(--ink)" }}>
                    Ya pagados
                  </span>
                  <span
                    className="despensa-mono"
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      padding: "1px 7px",
                      borderRadius: 6,
                      background: "rgba(16, 185, 129, 0.16)",
                      color: "#10b981",
                    }}
                  >
                    {itemsPagados.length}
                  </span>
                </div>
                <span
                  className="despensa-mono"
                  style={{
                    fontSize: 12.5,
                    fontWeight: 700,
                    color: "#10b981",
                  }}
                >
                  {formatMoney(totales.pagado)}
                  {totales.pagadoUSD > 0 && ` · ${fmtUSD(totales.pagadoUSD)}`}
                </span>
              </div>

              {itemsPagados.length > 0 ? (
                <div className="checklist-items-grid">
                  {itemsPagados.map(renderChecklistItem)}
                </div>
              ) : (
                <div
                  style={{
                    padding: "14px 16px",
                    borderRadius: 10,
                    border: "1px dashed var(--line)",
                    background: "var(--paper)",
                    color: "var(--ink-soft)",
                    fontSize: 12,
                    textAlign: "center",
                  }}
                >
                  Aún no hay pagos, abonos ni préstamos saldados registrados en esta quincena.
                </div>
              )}
            </section>
          </div>
        );
      })()}

      {cuotasOcultas.length > 0 && (
        <section
          aria-label="Cuotas ocultas"
          style={{
            marginTop: 14,
            padding: "12px 14px",
            background: "var(--paper)",
            border: "1px dashed var(--amber)",
            borderRadius: 10,
            minWidth: 0,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, fontWeight: 700, color: "var(--amber)", textTransform: "uppercase", letterSpacing: "0.03em", marginBottom: 4 }}>
            <AlertTriangle size={13} />
            <span>Cuotas ocultas que aún debes ({cuotasOcultas.length})</span>
          </div>
          <div style={{ fontSize: 11.5, color: "var(--ink-soft)", marginBottom: 8 }}>
            No suman al total de esta quincena.
          </div>
          {errorRestaurarCuota && (
            <div role="alert" style={{ fontSize: 12, color: "var(--stamp)", marginBottom: 8 }}>{errorRestaurarCuota}</div>
          )}
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {cuotasOcultas.map((cuota) => (
              <div
                key={`${cuota.itemKey}-${cuota.datoGuardado}`}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                  fontSize: 12,
                  padding: "8px 10px",
                  background: "var(--card)",
                  border: "1px solid var(--line)",
                  borderRadius: 8,
                  flexWrap: "wrap",
                }}
              >
                <div style={{ flex: "1 1 220px", minWidth: 0 }}>
                  <div>
                    <strong style={{ color: "var(--ink)" }}>{cuota.nombre}</strong>{" "}
                    <span className="despensa-mono" style={{ color: "var(--ink-soft)" }}>{formatMoney(cuota.montoFaltante)}</span>
                    {cuota.fechaCuota && (
                      <span style={{ color: "var(--ink-soft)" }}> · vence {formatoFechaCuota(cuota.fechaCuota)}</span>
                    )}
                  </div>
                  <div style={{ fontSize: 11.5, color: "var(--ink-soft)", marginTop: 2 }}>
                    {cuota.tipoOcultamiento === "movida" ? "Omitida aquí" : "Oculta"}: {cuota.motivo}
                  </div>
                </div>
                {cuota.restaurable && (
                  <button
                    type="button"
                    onClick={() => restaurarCuotaOculta(cuota)}
                    disabled={restaurandoCuotaKey !== null}
                    style={{
                      fontSize: 11,
                      fontWeight: 600,
                      color: "var(--sage)",
                      background: "var(--sage-bg)",
                      border: "1px solid var(--sage)",
                      padding: "5px 10px",
                      borderRadius: 6,
                      cursor: restaurandoCuotaKey !== null ? "wait" : "pointer",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                    }}
                  >
                    <RotateCcw size={11} /> {restaurandoCuotaKey === cuota.itemKey ? "Restaurando…" : "Restaurar cuota"}
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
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


      {!esMovil && modoSeleccion && seleccionados.size > 0 && (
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
            {formatMoney(items.filter((it) => seleccionados.has(it.key)).reduce((s, it) => s + montoLoteItem(it), 0))}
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
        const esPagoDeTarjeta = esLote ? itemsLote.some((x) => x.esTarjeta) : Boolean(it?.esTarjeta);
        const esTarjetaIndividual = !esLote && Boolean(it?.esTarjeta);
        const esPagoUSD = esTarjetaIndividual && it.monedaOriginal === "USD";
        const montoEditable = esPrestamo || esTarjetaIndividual;
        const fmtPago = (v) => (esPagoUSD ? fmtUSD(v) : formatMoney(v));
        const metodoSeleccionado = modalTransferencia.metodoPago || "";
        const metodoSugerido = modalTransferencia.metodoSugerido || "";
        const usaTarjetaCredito = !esPagoDeTarjeta && metodoSeleccionado === "Tarjeta de crédito";
        const usaCuentaBancaria = metodoSeleccionado === "Transferencia" || metodoSeleccionado === "Débito";
        const fechaConsumoModal = modalTransferencia.fechaPago || fechaStrEnZona(new Date());

        const opcionesMetodo = [
          { id: "Transferencia", label: "Transferencia", Icon: ArrowLeftRight },
          ...(!esPagoDeTarjeta ? [{ id: "Tarjeta de crédito", label: "Tarjeta de crédito", Icon: CreditCard }] : []),
          { id: "Débito", label: "Débito", Icon: Landmark },
          { id: "Efectivo", label: "Efectivo", Icon: Banknote },
          { id: "Descuento Nómina", label: "Nómina", Icon: Briefcase },
          { id: "Otro", label: "Otro", Icon: HelpCircle },
        ];

        const tarjetaCreditoSel =
          usaTarjetaCredito && modalTransferencia.tarjetaCreditoId
            ? tarjetasCreditoActivas.find((t) => t.id === modalTransferencia.tarjetaCreditoId) || null
            : null;
        const infoCicloPreview = tarjetaCreditoSel
          ? calcularPeriodoPagoTarjeta(tarjetaCreditoSel, fechaConsumoModal, diasCobro)
          : null;

        const montoInputNum = montoEditable
          ? parseFloat(String(modalTransferencia.montoPago ?? "").replace(/,/g, "").trim())
          : NaN;
        const montoTotal = esLote
          ? itemsLote.reduce((s, x) => s + montoLoteItem(x), 0)
          : montoEditable
            ? (Number.isFinite(montoInputNum) && montoInputNum > 0
                ? Math.round(montoInputNum * 100) / 100
                : 0)
            : Number(it?.monto) || 0;
        // Al pagar dólares, de la cuenta salen pesos: se piden aparte.
        const pesosCuenta = esPagoUSD
          ? Math.round((parseFloat(String(modalTransferencia.pesosCuenta ?? "").replace(/,/g, "").trim()) || 0) * 100) / 100
          : null;
        // Un pago con fecha del corte o anterior ya está incluido en ese balance.
        const fechaAntesDelCorte = !esLote && Boolean(it?.esCorteTarjeta) && fechaConsumoModal <= it.fechaCorte;
        const montoPendienteModal = esTarjetaIndividual
          ? montoPagoTarjetaPorDefecto(it)
          : Number(it?.montoFaltante || it?.monto) || 0;
        const pagosSinEnlazarModal = esPrestamo
          ? buscarPagosSinEnlazarParaCuota(
              it.prestamo || { id: it.prestamoId, numero: it.prestamoNumero, cuota: it.monto },
              it,
              movimientos
            )
          : [];

        const esPT01 = esPrestamo && it.prestamoNumero === "PT01";
        const banco = esPrestamo ? (it.cuentaDestinoBanco || it.prestamo?.cuentaDestinoBanco || (esPT01 ? "Banco Popular" : (it.entidadName || "Banco Popular"))) : "";
        const tipoProducto = esPrestamo ? (it.cuentaDestinoTipo || it.prestamo?.cuentaDestinoTipo || "Cuentas de Terceros") : "";
        const numeroCuenta = esPrestamo ? (it.cuentaDestinoNumero || it.prestamo?.cuentaDestinoNumero || (esPT01 ? "0002804611" : "")) : "";
        const beneficiario = esPrestamo ? (it.cuentaDestinoBeneficiario || it.prestamo?.cuentaDestinoBeneficiario || (esPT01 ? "Julian Ochoa" : "")) : "";

        const evalCuentas = evaluarCuentasParaPago(
          cuentas,
          movimientos,
          esPagoUSD ? pesosCuenta : montoTotal,
          {
            entidadPreferidaId: esLote ? null : (it?.entidadId || it?.prestamo?.entidadId || null),
            cuentaPreferidaId: esLote ? null : (it?.prestamo?.cuentaDestinoId || null),
          },
          prestamos
        );
        const seleccionCuentaId = modalTransferencia.cuentaOrigenId;
        const cuentaOrigenSel =
          usaCuentaBancaria && seleccionCuentaId && seleccionCuentaId !== "__SIN_CUENTA__"
            ? evalCuentas.cuentas.find((c) => c.id === seleccionCuentaId) || null
            : null;
        const sinMetodoElegido = !metodoSeleccionado;
        const montoInvalido =
          (montoEditable && !(montoTotal > 0)) || (esPagoUSD && usaCuentaBancaria && !(pesosCuenta > 0)) ||
          fechaAntesDelCorte;
        const sinCuentaElegida = usaCuentaBancaria && evalCuentas.cuentas.length > 0 && seleccionCuentaId == null;
        const saldoInsuficiente = usaCuentaBancaria && !!(cuentaOrigenSel && !cuentaOrigenSel.suficiente);
        const sinTarjetaElegida = usaTarjetaCredito && !tarjetaCreditoSel;
        const confirmarDeshabilitado =
          confirmandoLote || montoInvalido || sinMetodoElegido || sinCuentaElegida || saldoInsuficiente || sinTarjetaElegida;

        const entidadModal = !esLote && it
          ? resolverEntidadChecklistItem(it, entidades, prestamos, tarjetas, contratos)
          : null;
        const urlPagoModal = !esLote && it
          ? resolverUrlPagoChecklistItem(it, entidadModal, categoriasGasto)
          : "";
        const dominioPagoModal = urlPagoModal ? etiquetaDominioUrl(urlPagoModal) : "";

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
                  {!esLote && it ? (
                    <ChecklistItemAvatar
                      it={it}
                      entidad={entidadModal}
                      categoriasGasto={categoriasGasto}
                      size={32}
                      pagado={false}
                    />
                  ) : entidadModal ? (
                    <EntidadLogoBadge entidad={entidadModal} size={32} borderColor="var(--line-soft)" />
                  ) : (
                    <div style={{ width: 30, height: 30, borderRadius: 8, background: "rgba(59, 130, 246, 0.12)", color: "#2563eb", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                      {usaTarjetaCredito ? <CreditCard size={15} /> : esPrestamo ? <ArrowLeftRight size={15} /> : <Wallet size={15} />}
                    </div>
                  )}
                  <div style={{ minWidth: 0 }}>
                    <h3 style={{ fontSize: 14.5, fontWeight: 700, margin: 0, color: "var(--ink)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                      {esPrestamo ? "Registrar pago de préstamo" : esLote ? "Aplicar pagos en lote" : "Registrar pago"}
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

              {/* Pagos existentes sin enlazar: ofrecer enlazar en vez de crear otro gasto */}
              {esPrestamo && pagosSinEnlazarModal.length > 0 && (
                <div
                  style={{
                    background: "var(--amber-bg)",
                    border: "1px solid var(--amber)",
                    borderRadius: 10,
                    padding: "9px 11px",
                    marginBottom: 10,
                    display: "flex",
                    flexDirection: "column",
                    gap: 6,
                  }}
                >
                  <div style={{ fontSize: 11.5, fontWeight: 700, color: "var(--amber)" }}>
                    Ya existe un pago sin enlazar de este préstamo
                  </div>
                  <div style={{ fontSize: 11, color: "var(--ink-soft)", lineHeight: 1.35 }}>
                    Enlázalo a esta cuota en vez de crear un segundo movimiento:
                  </div>
                  {pagosSinEnlazarModal.slice(0, 3).map(({ movimiento: mv }) => (
                    <div
                      key={mv.id}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                        background: "var(--card)",
                        border: "1px solid var(--line)",
                        borderRadius: 8,
                        padding: "6px 9px",
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div className="despensa-mono" style={{ fontSize: 12, fontWeight: 700, color: "var(--ink)" }}>
                          {formatMoney(mv.amount)} · {mv.date}
                        </div>
                        <div style={{ fontSize: 10.5, color: "var(--ink-soft)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {mv.description || "Pago de préstamo"}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          setModalTransferencia(null);
                          try {
                            const resLink = await enlazarMovimientoACuotaChecklist({
                              movimientoId: mv.id,
                              periodoKey,
                              itemKey: it.key,
                              montoCuota: Number(it.montoPresupuestado ?? it.monto) || 0,
                              montoYaAbonadoEnCuota: Number(it.montoAbonadoEnPeriodo) || 0,
                              nombre: it.nombre || "",
                            });
                            setAhorroRapidoToast(
                              resLink?.esPagoParcial
                                ? `Pago enlazado como pago parcial (faltan ${formatMoney(resLink.montoFaltante)}).`
                                : `Pago del ${mv.date} enlazado a esta cuota sin duplicar gasto.`
                            );
                            setTimeout(() => setAhorroRapidoToast(null), 5500);
                          } catch (err) {
                            setAhorroRapidoToast(err?.message || "No se pudo enlazar el pago.");
                            setTimeout(() => setAhorroRapidoToast(null), 5500);
                          }
                        }}
                        style={{
                          padding: "5px 9px",
                          borderRadius: 7,
                          border: "none",
                          background: "var(--sage)",
                          color: "#fff",
                          fontSize: 11,
                          fontWeight: 600,
                          cursor: "pointer",
                          flexShrink: 0,
                        }}
                      >
                        Enlazar pago
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Monto y fecha editables (préstamos y tarjetas) */}
              {montoEditable ? (
                <div
                  style={{
                    background: "var(--paper)",
                    border: "1px solid var(--line)",
                    borderRadius: 8,
                    padding: "9px 11px",
                    display: "grid",
                    gridTemplateColumns: "1fr 1fr",
                    gap: 8,
                    marginBottom: urlPagoModal ? 8 : 10,
                  }}
                >
                  <div>
                    <label style={{ display: "block", fontSize: 10.5, color: "var(--ink-soft)", fontWeight: 600, marginBottom: 4 }}>
                      Monto a pagar{esPagoUSD ? " en US$" : ""} {it.esPagoParcial ? `(faltan ${fmtPago(it.montoFaltante)})` : ""}
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={modalTransferencia.montoPago ?? ""}
                      onChange={(e) =>
                        setModalTransferencia((prev) => ({
                          ...prev,
                          montoPago: e.target.value,
                          ...(esPagoUSD
                            ? { pesosCuenta: String(pesosDePagoUSD(it, parseFloat(e.target.value) || 0) || "") }
                            : {}),
                        }))
                      }
                      className="despensa-mono"
                      style={{
                        width: "100%",
                        boxSizing: "border-box",
                        fontSize: 14,
                        fontWeight: 700,
                        padding: "5px 8px",
                        borderRadius: 7,
                        border: "1px solid var(--line)",
                        background: "var(--card)",
                        color: "var(--ink)",
                      }}
                    />
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: 10.5, color: "var(--ink-soft)", fontWeight: 600, marginBottom: 4 }}>
                      Fecha del pago
                    </label>
                    <input
                      type="date"
                      value={fechaConsumoModal}
                      onChange={(e) =>
                        setModalTransferencia((prev) => ({
                          ...prev,
                          fechaPago: e.target.value || fechaStrEnZona(new Date()),
                        }))
                      }
                      style={{
                        width: "100%",
                        boxSizing: "border-box",
                        fontSize: 12.5,
                        fontWeight: 600,
                        padding: "6px 8px",
                        borderRadius: 7,
                        border: "1px solid var(--line)",
                        background: "var(--card)",
                        color: "var(--ink)",
                      }}
                    />
                  </div>
                  {esPagoUSD && (
                    <div style={{ gridColumn: "1 / -1" }}>
                      <label style={{ display: "block", fontSize: 10.5, color: "var(--ink-soft)", fontWeight: 600, marginBottom: 4 }}>
                        Pesos que salieron de tu cuenta (RD$)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        aria-label="Pesos que salieron de tu cuenta"
                        value={modalTransferencia.pesosCuenta ?? ""}
                        onChange={(e) => setModalTransferencia((prev) => ({ ...prev, pesosCuenta: e.target.value }))}
                        className="despensa-mono"
                        style={{
                          width: "100%",
                          boxSizing: "border-box",
                          fontSize: 13,
                          fontWeight: 600,
                          padding: "5px 8px",
                          borderRadius: 7,
                          border: "1px solid var(--line)",
                          background: "var(--card)",
                          color: "var(--ink)",
                        }}
                      />
                      <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginTop: 3 }}>
                        Estimado con la tasa del día; cámbialo por el monto real.
                      </div>
                    </div>
                  )}
                  {fechaAntesDelCorte && (
                    <div style={{ gridColumn: "1 / -1", fontSize: 10.5, color: "var(--stamp)", fontWeight: 600 }}>
                      La fecha debe ser posterior al corte ({formatoFechaCuota(it.fechaCorte)}).
                    </div>
                  )}
                  {(esPrestamo || it.esCorteTarjeta) && montoTotal > 0 && montoTotal < montoPendienteModal - 0.01 && (
                    <div style={{ gridColumn: "1 / -1", fontSize: 10.5, color: "var(--amber)", fontWeight: 600 }}>
                      {esPrestamo
                        ? "Este monto es menor a la cuota pendiente: quedará registrada como pago parcial."
                        : "Este monto es menor a lo que falta del corte: quedará como pago parcial."}
                    </div>
                  )}
                </div>
              ) : (
                <div
                  style={{
                    background: "var(--paper)",
                    border: "1px solid var(--line)",
                    borderRadius: 8,
                    padding: "8px 12px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    marginBottom: urlPagoModal ? 8 : 10,
                  }}
                >
                  <span style={{ fontSize: 11, color: "var(--ink-soft)", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.03em" }}>
                    Monto a pagar:
                  </span>
                  <span className="despensa-mono" style={{ fontSize: 19, fontWeight: 800, color: "var(--ink)" }}>
                    {formatMoney(montoTotal)}
                  </span>
                </div>
              )}

              {urlPagoModal && (
                <a
                  href={urlPagoModal}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    padding: "8px 11px",
                    borderRadius: 8,
                    background: "rgba(15, 157, 148, 0.1)",
                    border: "1px solid rgba(15, 157, 148, 0.3)",
                    color: "#0f9d94",
                    textDecoration: "none",
                    fontSize: 12,
                    fontWeight: 600,
                    marginBottom: 10,
                  }}
                >
                  <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    Abrir página de pago · {entidadModal?.name || dominioPagoModal}
                  </span>
                  <ExternalLink size={14} style={{ flexShrink: 0 }} />
                </a>
              )}

              {/* Paso 1: Selección obligatoria del Método de pago */}
              <div style={{ marginBottom: 12 }}>
                <div style={{ fontSize: 11.5, color: "var(--ink)", fontWeight: 700, marginBottom: 6 }}>
                  Selecciona el método de pago:
                </div>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                    gap: 6,
                  }}
                >
                  {opcionesMetodo.map(({ id, label, Icon }) => {
                    const activo = metodoSeleccionado === id;
                    const esTarjetaOpc = id === "Tarjeta de crédito";
                    const esHabitual = metodoSugerido && metodoSugerido === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() =>
                          setModalTransferencia((prev) => ({
                            ...prev,
                            metodoPago: id,
                            tarjetaCreditoId:
                              id === "Tarjeta de crédito"
                                ? (prev.tarjetaCreditoId || (tarjetasCreditoActivas.length === 1 ? tarjetasCreditoActivas[0].id : null))
                                : prev.tarjetaCreditoId,
                          }))
                        }
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 6,
                          padding: "8px 10px",
                          borderRadius: 9,
                          border: `1.5px solid ${activo ? (esTarjetaOpc ? "var(--amber)" : "var(--sage)") : "var(--line)"}`,
                          background: activo
                            ? (esTarjetaOpc ? "var(--amber-bg)" : "var(--sage-bg)")
                            : "var(--paper)",
                          color: activo
                            ? (esTarjetaOpc ? "var(--amber)" : "var(--sage)")
                            : "var(--ink)",
                          fontSize: 12,
                          fontWeight: activo ? 700 : 500,
                          cursor: "pointer",
                          textAlign: "left",
                        }}
                      >
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                          <Icon size={14} style={{ flexShrink: 0 }} />
                          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{label}</span>
                        </span>
                        {esHabitual && !activo && (
                          <span style={{ fontSize: 9.5, color: "var(--ink-soft)", fontWeight: 600, flexShrink: 0 }}>
                            Habitual
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Tarjeta de datos bancarios para préstamos (solo si se paga por transferencia/débito o aún no elige) */}
              {esPrestamo && !usaTarjetaCredito && (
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

              {/* Resumen del ítem / lote cuando no es préstamo */}
              {!esPrestamo && esLote && (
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
                    gap: 3,
                    maxHeight: 100,
                    overflowY: "auto",
                  }}
                >
                  {itemsLote.map((itemLote) => (
                    <div key={itemLote.key} style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                      <span style={{ color: "var(--ink)", fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        • {itemLote.nombre}
                      </span>
                      <span className="despensa-mono" style={{ fontWeight: 600, flexShrink: 0 }}>
                        {formatMoney(montoLoteItem(itemLote))}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {/* Paso 2A: Selector de tarjeta de crédito + vista previa del ciclo de corte y pago */}
              {usaTarjetaCredito && (
                <div style={{ marginBottom: 12 }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 8 }}>
                    <label style={{ fontSize: 11.5, color: "var(--ink)", fontWeight: 700 }}>
                      Fecha del pago:
                    </label>
                    <input
                      type="date"
                      value={fechaConsumoModal}
                      onChange={(e) =>
                        setModalTransferencia((prev) => ({
                          ...prev,
                          fechaPago: e.target.value || fechaStrEnZona(new Date()),
                        }))
                      }
                      style={{
                        fontSize: 12,
                        padding: "4px 8px",
                        borderRadius: 7,
                        border: "1px solid var(--line)",
                        background: "var(--paper)",
                        color: "var(--ink)",
                        fontWeight: 600,
                      }}
                    />
                  </div>

                  {tarjetasCreditoActivas.length === 0 ? (
                    <div
                      style={{
                        padding: "10px 12px",
                        borderRadius: 9,
                        background: "var(--amber-bg)",
                        border: "1px solid var(--amber)",
                        fontSize: 11.5,
                        color: "var(--ink)",
                        lineHeight: 1.4,
                      }}
                    >
                      No tienes tarjetas de crédito activas registradas. Agrégala en la sección <strong>Tarjetas</strong> con su día de corte y día de pago para seguir el ciclo automáticamente.
                    </div>
                  ) : (
                    <>
                      <div style={{ fontSize: 11.5, color: "var(--ink)", fontWeight: 700, marginBottom: 6 }}>
                        Selecciona la tarjeta de crédito:
                      </div>
                      <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 190, overflowY: "auto" }}>
                        {tarjetasCreditoActivas.map((t) => {
                          const seleccionada = modalTransferencia.tarjetaCreditoId === t.id;
                          const nombreCard = t.alias || t.nombre || "Tarjeta de crédito";
                          return (
                            <button
                              key={t.id}
                              type="button"
                              onClick={() =>
                                setModalTransferencia((prev) => ({ ...prev, tarjetaCreditoId: t.id }))
                              }
                              style={{
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "space-between",
                                gap: 8,
                                padding: "8px 10px",
                                borderRadius: 9,
                                border: `1.5px solid ${seleccionada ? "var(--amber)" : "var(--line)"}`,
                                background: seleccionada ? "var(--amber-bg)" : "var(--paper)",
                                cursor: "pointer",
                                textAlign: "left",
                              }}
                            >
                              <div style={{ minWidth: 0 }}>
                                <div style={{ fontSize: 12.5, fontWeight: 700, color: "var(--ink)", display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                                  <span>{nombreCard}</span>
                                  {t.ultimos4 && (
                                    <span className="despensa-mono" style={{ fontSize: 11, color: "var(--ink-soft)", fontWeight: 600 }}>
                                      •••• {t.ultimos4}
                                    </span>
                                  )}
                                </div>
                                <div style={{ fontSize: 10.5, color: "var(--ink-soft)" }}>
                                  {t.entidadName || t.banco || "Banco"}
                                  {t.fechaCorte ? ` · Corte día ${t.fechaCorte}` : ""}
                                  {t.fechaPago ? ` · Pago día ${t.fechaPago}` : t.diasGracia ? ` · +${t.diasGracia} días` : ""}
                                </div>
                              </div>
                              <CreditCard size={15} style={{ color: seleccionada ? "var(--amber)" : "var(--ink-soft)", flexShrink: 0 }} />
                            </button>
                          );
                        })}
                      </div>

                      {tarjetaCreditoSel && infoCicloPreview && (
                        <div
                          style={{
                            marginTop: 9,
                            padding: "9px 11px",
                            borderRadius: 9,
                            background: "var(--amber-bg)",
                            border: "1px solid var(--amber)",
                            fontSize: 11.5,
                            color: "var(--ink)",
                            display: "flex",
                            flexDirection: "column",
                            gap: 4,
                            lineHeight: 1.4,
                          }}
                        >
                          <div style={{ fontWeight: 700, color: "var(--amber)" }}>
                            Ciclo automático → Pago de tarjeta
                          </div>
                          <div>
                            Corte: <strong className="despensa-mono">{formatoFechaCuota(infoCicloPreview.fechaCierreStr)}</strong>
                            {" · "}
                            Pago límite: <strong className="despensa-mono">{formatoFechaCuota(infoCicloPreview.fechaPagoStr)}</strong>
                          </div>
                          {infoCicloPreview.periodoPago && (
                            <div>
                              Se asignará en la primera parte del presupuesto y checklist de{" "}
                              <strong>
                                {MESES[infoCicloPreview.periodoPago.month - 1]} {infoCicloPreview.periodoPago.year} ·{" "}
                                {infoCicloPreview.periodoPago.quincena === "Q1" ? "1ra quincena" : "2da quincena"} ({infoCicloPreview.periodoPago.quincena})
                              </strong>
                              {infoCicloPreview.rangoQuincena?.fechaInicio
                                ? ` · desde el ${formatoFechaCuota(infoCicloPreview.rangoQuincena.fechaInicio)}`
                                : ""}
                              .
                            </div>
                          )}
                        </div>
                      )}

                      {tarjetaCreditoSel && !infoCicloPreview && (
                        <div style={{ fontSize: 11, marginTop: 6, color: "var(--amber)", fontWeight: 600 }}>
                          Esta tarjeta no tiene día de corte configurado. Configúralo en Tarjetas para proyectar el pago automáticamente en el presupuesto.
                        </div>
                      )}
                      {sinTarjetaElegida && (
                        <div style={{ fontSize: 11, marginTop: 6, color: "var(--ink-soft)" }}>
                          Elige la tarjeta de crédito para calcular en qué quincena corresponde pagarla.
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* Paso 2B: Selector de cuenta bancaria cuando se elige Transferencia o Débito */}
              {usaCuentaBancaria && evalCuentas.cuentas.length > 0 && (
                <div style={{ marginBottom: 12 }}>
                  <div style={{ fontSize: 11.5, color: "var(--ink)", fontWeight: 700, marginBottom: 6 }}>
                    Selecciona la cuenta de donde salen los fondos:
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 200, overflowY: "auto" }}>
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
                                ? (seleccionada && montoTotal > 0 ? `Quedará: ${formatMoney(c.saldoDisponible - (esPagoUSD ? pesosCuenta : montoTotal))}` : "Fondos suficientes")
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
                      Otra cuenta / Sin descontar de mis cuentas
                    </button>
                  </div>

                  {saldoInsuficiente && (
                    <div style={{ fontSize: 11, marginTop: 6, color: "var(--stamp)", fontWeight: 600 }}>
                      Fondos insuficientes en {cuentaOrigenSel.nombre} ({formatMoney(cuentaOrigenSel.saldoDisponible)} disponibles). Elige otra cuenta o cambia el método de pago.
                    </div>
                  )}
                  {sinCuentaElegida && (
                    <div style={{ fontSize: 11, marginTop: 6, color: "var(--ink-soft)" }}>
                      Elige una cuenta bancaria con fondos o la opción sin descontar para continuar.
                    </div>
                  )}
                </div>
              )}

              {/* Mensaje breve centrado */}
              <div style={{ fontSize: 11, color: "var(--ink-soft)", marginBottom: 14, lineHeight: 1.35, textAlign: "center" }}>
                {sinMetodoElegido
                  ? "Elige primero con qué método pagaste para continuar."
                  : usaTarjetaCredito
                    ? "No descontará saldo de tus cuentas hoy; se sumará a Pago de tarjeta en la quincena de pago de tu ciclo."
                    : usaCuentaBancaria
                      ? cuentaOrigenSel
                        ? "El monto se descontará automáticamente del saldo disponible de la cuenta elegida."
                        : "Se registrará el pago sin descontar saldo de tus cuentas registradas."
                      : `Se registrará el pago en ${metodoSeleccionado} sin descontar saldo de tus cuentas bancarias.`}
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
                    const cta = usaCuentaBancaria ? cuentaOrigenSel : null;
                    const tarSel = usaTarjetaCredito ? tarjetaCreditoSel : null;
                    const met = metodoSeleccionado;
                    const fechaSel = (usaTarjetaCredito || montoEditable) ? fechaConsumoModal : fechaStrEnZona(new Date());
                    const montoSel = montoEditable ? montoTotal : null;
                    const lote = itemsLote;
                    const item = it;
                    setModalTransferencia(null);
                    if (esLote && lote) {
                      setConfirmandoLote(true);
                      try {
                        for (const itemLote of lote) {
                          await confirmarPagoItem(itemLote, cta, tarSel, met, fechaSel);
                        }
                      } finally {
                        setConfirmandoLote(false);
                        salirModoSeleccion();
                      }
                    } else if (item) {
                      await confirmarPagoItem(item, cta, tarSel, met, fechaSel, montoSel, pesosCuenta);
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
                    boxShadow: "none",
                    textAlign: "center",
                  }}
                >
                  <Check size={14} />{" "}
                  {confirmandoLote
                    ? "Confirmando…"
                    : usaTarjetaCredito
                      ? "Confirmar pago con tarjeta"
                      : "Confirmar pago realizado"}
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
        contratos={contratos}
      />

      <GmailPagosSyncModal
        open={showGmailSyncModal}
        onClose={() => {
          setShowGmailSyncModal(false);
          setGmailSyncItemObjetivo(null);
        }}
        categoriasGasto={categoriasGasto}
        contratos={contratos}
        seguros={seguros}
        movimientos={movimientos}
        tarjetas={tarjetas}
        diasCobro={diasCobro}
        itemChecklistObjetivo={gmailSyncItemObjetivo}
        onMarcarManual={
          gmailSyncItemObjetivo ? () => toggleItem(gmailSyncItemObjetivo) : null
        }
      />

      {showReportarIngresoModal &&
        typeof document !== "undefined" &&
        createPortal(
          <ModalReportarIngresoQuincena
            isOpen={showReportarIngresoModal}
            onClose={() => setShowReportarIngresoModal(false)}
            periodo={periodo}
            fechaCobro={fechaCobroPeriodo}
            montoEstimado={montoEstimadoIngresoPeriodo}
            reporteExistente={reporteIngresoPeriodo}
            onSuccess={(nuevoRegistro) => {
              if (nuevoRegistro?.periodoKey) {
                setReportesLocales((prev) => ({ ...prev, [nuevoRegistro.periodoKey]: nuevoRegistro }));
              }
              setAhorroRapidoToast(
                `Ingreso neto de ${formatMoney(nuevoRegistro?.montoNeto || 0)} reportado. ¡Ya puedes marcar los pagos de esta quincena!`
              );
              setTimeout(() => setAhorroRapidoToast(null), 5500);
            }}
          />,
          document.body
        )}
      </div>
    </div>
  );
}
