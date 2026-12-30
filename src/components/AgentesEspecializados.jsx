import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ShoppingCart,
  Send,
  SlidersHorizontal,
  Trash2,
  Check,
  Loader2,
  AlertTriangle,
  CalendarPlus,
  CalendarDays,
  RefreshCw,
  Receipt,
  ArrowUpRight,
  Plus,
  Package,
  ChevronDown,
  ChevronUp,
  Store,
  TrendingDown,
  Bell,
  ClipboardCheck,
  Stethoscope,
  Wallet,
  Clock,
  Lock,
  X,
  Scale,
  FileText,
  Shield,
  ExternalLink,
} from "lucide-react";
import {
  EMPLEADOS_AGENTES,
  consultarAgenteCompras,
  consultarAsistentePersonal,
  consultarAbogadoLegal,
  leerHistorialAgenteCompras,
  guardarHistorialAgenteCompras,
  leerPrefsAgenteCompras,
  guardarPrefsAgenteCompras,
  leerHistorialAsistentePersonal,
  guardarHistorialAsistentePersonal,
  leerPrefsAsistentePersonal,
  guardarPrefsAsistentePersonal,
  leerHistorialAbogado,
  guardarHistorialAbogado,
  leerPrefsAbogado,
  guardarPrefsAbogado,
} from "../lib/agentesConfig";
import { normalizarUrlExterna, etiquetaDominioUrl } from "../lib/urlUtils";
import { calcularSugerenciasRecompra } from "../lib/recomendaciones";
import {
  agregarItemsABorrador,
  addOrdenCompra,
  updateProductPrice,
  addEvento,
} from "../lib/db";
import {
  periodoActualConfigurado,
  rangoFechasQuincenaConfigurado,
  normalizarDiasCobro,
} from "../lib/quincenaConfig";
import {
  calcularPresupuestoIngresosAnual,
  MESES_NOMBRES_INGRESO,
} from "../lib/presupuestoIngreso";
import EmpleadoAvatar from "./EmpleadoAvatar.jsx";
import ModalReportarIngresoQuincena from "./ModalReportarIngresoQuincena.jsx";

const MESES_ES = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
];

const CATEGORIAS_COMPRA_KEYWORDS = [
  "alimento",
  "supermercado",
  "despensa",
  "comida",
  "mercado",
  "hogar",
  "limpieza",
  "higiene",
];

function formatRD(n) {
  const num = Number(n) || 0;
  return `RD$ ${num.toLocaleString("es-DO", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

function totalOrden(orden) {
  if (!orden) return 0;
  return (orden.items || []).reduce(
    (sum, it) =>
      sum + (Number(it.precioUnitario) || 0) * Math.max(1, Number(it.cantidad) || 1),
    0
  );
}

function esCategoriaCompras(nombre) {
  const norm = String(nombre || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  return CATEGORIAS_COMPRA_KEYWORDS.some((kw) => norm.includes(kw));
}

function calcularPresupuestoComprasMes(presupuestoAnual, movimientos, yearActual) {
  const hoy = new Date();
  const y = hoy.getFullYear();
  const m = hoy.getMonth() + 1;
  const mesPrefix = `${y}-${String(m).padStart(2, "0")}`;

  let presupuestoTotal = 0;
  if (presupuestoAnual && typeof presupuestoAnual === "object" && yearActual === y) {
    for (const [catNombre, mesesObj] of Object.entries(presupuestoAnual)) {
      if (!esCategoriaCompras(catNombre) || !mesesObj || typeof mesesObj !== "object") {
        continue;
      }
      const mesData = mesesObj[m] || mesesObj[String(m)];
      if (mesData && typeof mesData === "object") {
        presupuestoTotal += (Number(mesData.Q1) || 0) + (Number(mesData.Q2) || 0);
      } else if (Number.isFinite(Number(mesData))) {
        presupuestoTotal += Number(mesData);
      }
    }
  }

  let gastadoMes = 0;
  for (const mov of movimientos || []) {
    if (mov.tipo !== "Gasto") continue;
    if (!String(mov.fecha || "").startsWith(mesPrefix)) continue;
    if (esCategoriaCompras(mov.categoria)) {
      gastadoMes += Number(mov.monto) || 0;
    }
  }

  const disponible = presupuestoTotal > 0 ? Math.max(0, presupuestoTotal - gastadoMes) : 0;
  return {
    mesActual: `${MESES_ES[m - 1]} ${y}`,
    presupuestoTotal: Math.round(presupuestoTotal),
    gastadoMes: Math.round(gastadoMes),
    disponible: Math.round(disponible),
  };
}

function formatearFechaCorta(fechaISO) {
  if (!fechaISO || !/^\d{4}-\d{2}-\d{2}$/.test(fechaISO)) return fechaISO || "";
  const [y, m, d] = fechaISO.split("-");
  return `${d}/${m}/${y}`;
}

function toLocalISO(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function diasHastaDiaMes(diaMes) {
  const dNum = Number(diaMes);
  if (!Number.isInteger(dNum) || dNum < 1 || dNum > 31) return null;
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);
  const y = hoy.getFullYear();
  const m = hoy.getMonth();
  const lastDayCurr = new Date(y, m + 1, 0).getDate();
  const targetDayCurr = Math.min(dNum, lastDayCurr);
  let target = new Date(y, m, targetDayCurr);
  if (target < hoy) {
    const nextY = m === 11 ? y + 1 : y;
    const nextM = m === 11 ? 0 : m + 1;
    const lastDayNext = new Date(nextY, nextM + 1, 0).getDate();
    target = new Date(nextY, nextM, Math.min(dNum, lastDayNext));
  }
  const diff = Math.round((target.getTime() - hoy.getTime()) / 86400000);
  return { dias: diff, fecha: toLocalISO(target) };
}

function diasHastaFechaISO(fechaISO) {
  if (!fechaISO || !/^\d{4}-\d{2}-\d{2}$/.test(fechaISO)) return null;
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);
  const target = new Date(`${fechaISO}T00:00:00`);
  if (Number.isNaN(target.getTime())) return null;
  return Math.round((target.getTime() - hoy.getTime()) / 86400000);
}

function textoCuentaRegresiva(dias) {
  if (dias == null) return "";
  if (dias < 0) return `Atrasado ${Math.abs(dias)}d`;
  if (dias === 0) return "Hoy";
  if (dias === 1) return "Mañana";
  return `En ${dias}d`;
}

function etiquetaTipoAccion(tipo) {
  switch (tipo) {
    case "agregar_orden":
      return "Agregar a orden activa";
    case "crear_orden":
      return "Crear orden de compra";
    case "actualizar_precios":
      return "Actualizar precios";
    case "agendar_supermercado":
      return "Agendar en calendario";
    case "abrir_escaner_factura":
      return "Escanear factura";
    case "abrir_orden":
      return "Abrir orden";
    case "agendar_evento":
      return "Agendar en calendario";
    case "abrir_calendario":
      return "Abrir calendario";
    case "abrir_checklist":
      return "Ver checklist de pagos";
    case "abrir_notificaciones":
      return "Ver notificaciones";
    case "abrir_salud":
      return "Ir a Salud y Chequeos";
    case "abrir_pagos_fijos":
      return "Revisar contratos";
    case "abrir_renovaciones":
      return "Abrir renovaciones";
    case "abrir_contratos":
      return "Revisar contratos";
    case "abrir_seguros":
      return "Ver seguros y pólizas";
    default:
      return "Aplicar acción";
  }
}

function IconoAccion({ tipo }) {
  switch (tipo) {
    case "agregar_orden":
    case "crear_orden":
    case "abrir_orden":
      return <ShoppingCart size={15} />;
    case "actualizar_precios":
    case "abrir_renovaciones":
      return <RefreshCw size={15} />;
    case "agendar_supermercado":
    case "agendar_evento":
      return <CalendarPlus size={15} />;
    case "abrir_calendario":
      return <CalendarDays size={15} />;
    case "abrir_checklist":
      return <ClipboardCheck size={15} />;
    case "abrir_notificaciones":
      return <Bell size={15} />;
    case "abrir_salud":
      return <Stethoscope size={15} />;
    case "abrir_pagos_fijos":
      return <Wallet size={15} />;
    case "abrir_contratos":
      return <FileText size={15} />;
    case "abrir_seguros":
      return <Shield size={15} />;
    case "abrir_escaner_factura":
      return <Receipt size={15} />;
    default:
      return <ArrowUpRight size={15} />;
  }
}

function TextoFormateado({ texto }) {
  const lineas = String(texto || "").split("\n");
  return (
    <div className="space-y-1.5 text-[13.5px] leading-relaxed text-[var(--ink)]">
      {lineas.map((linea, idx) => {
        const limpia = linea.trim();
        if (!limpia) return <div key={idx} className="h-1" />;
        const esVineta = /^[-•*]\s+/.test(limpia);
        if (esVineta) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-[var(--ink-soft)]" />
              <span>{limpia.replace(/^[-•*]\s+/, "")}</span>
            </div>
          );
        }
        return (
          <p key={idx} className="m-0">
            {limpia}
          </p>
        );
      })}
    </div>
  );
}

export default function AgentesEspecializados({
  user,
  isOwner = false,
  products = [],
  ordenesCompra = [],
  historialCompras = [],
  movimientos = [],
  presupuestoAnual = {},
  presupuestoYear,
  listaDeseos = [],
  entidades = [],
  eventos = [],
  diasCobro = [15, 30],
  fuentesIngreso = [],
  ingresosPuntuales = [],
  ingresosReportados = [],
  prestamos = [],
  tarjetas = [],
  membresias = [],
  contratos = [],
  seguros = [],
  renovaciones = [],
  activos = [],
  saludControles = [],
  onNavigate,
  onOpenOrdenChecklist,
  initialAgentId = null,
  onOpenAgentProfile,
}) {
  const uid = user?.uid || "";
  const agenteSofia = EMPLEADOS_AGENTES["asistente-personal"];
  const agenteAbogado = EMPLEADOS_AGENTES.abogado;
  const agenteMateo = EMPLEADOS_AGENTES.compras;
  const agenteLucas = EMPLEADOS_AGENTES.financiero;

  const [agenteActivo, setAgenteActivo] = useState("asistente-personal");

  // Estado Sofía (Asistente Personal)
  const [mensajesAp, setMensajesAp] = useState(() => leerHistorialAsistentePersonal(uid));
  const [prefsAp, setPrefsAp] = useState(() => leerPrefsAsistentePersonal(uid));
  const [prefsApDraft, setPrefsApDraft] = useState(() => leerPrefsAsistentePersonal(uid));
  const [inputAp, setInputAp] = useState("");
  const [enviandoAp, setEnviandoAp] = useState(false);

  // Estado Lic. Ricardo (Abogado IA · RD)
  const [mensajesAbogado, setMensajesAbogado] = useState(() => leerHistorialAbogado(uid));
  const [prefsAbogado, setPrefsAbogado] = useState(() => leerPrefsAbogado(uid));
  const [prefsAbogadoDraft, setPrefsAbogadoDraft] = useState(() => leerPrefsAbogado(uid));
  const [inputAbogado, setInputAbogado] = useState("");
  const [enviandoAbogado, setEnviandoAbogado] = useState(false);

  // Estado Mateo (Agente de Compras)
  const [mensajesCompras, setMensajesCompras] = useState(() => leerHistorialAgenteCompras(uid));
  const [prefsCompras, setPrefsCompras] = useState(() => leerPrefsAgenteCompras(uid));
  const [prefsComprasDraft, setPrefsComprasDraft] = useState(() => leerPrefsAgenteCompras(uid));
  const [inputCompras, setInputCompras] = useState("");
  const [enviandoCompras, setEnviandoCompras] = useState(false);

  // Estado compartido de UI
  const [errorMsg, setErrorMsg] = useState("");
  const [mostrarReglas, setMostrarReglas] = useState(false);
  const [reglasGuardadas, setReglasGuardadas] = useState(false);
  const [contextoMovilAbierto, setContextoMovilAbierto] = useState(false);
  const [accionEjecutandoId, setAccionEjecutandoId] = useState(null);
  const [accionesAplicadas, setAccionesAplicadas] = useState({});
  const [avisoAccion, setAvisoAccion] = useState(null);
  const [agregandoReabId, setAgregandoReabId] = useState(null);
  const [modalIngresoAbierto, setModalIngresoAbierto] = useState(false);
  const [reporteInspeccion, setReporteInspeccion] = useState(null);

  const chatEndRef = useRef(null);

  const infoIngresoQuincenaActual = useMemo(() => {
    const dias = normalizarDiasCobro(diasCobro);
    const periodo = periodoActualConfigurado(dias);
    const pKey = `${periodo.year}-${periodo.month}-${periodo.quincena}`;
    const rango = rangoFechasQuincenaConfigurado(periodo.year, periodo.month, periodo.quincena, dias);
    const reporteActual =
      (ingresosReportados || []).find(
        (r) =>
          r?.periodoKey === pKey ||
          r?.id === pKey ||
          (Number(r?.year) === periodo.year &&
            Number(r?.month) === periodo.month &&
            r?.quincena === periodo.quincena)
      ) || null;
    let montoEstimado = 0;
    try {
      const resumenIng = calcularPresupuestoIngresosAnual({
        fuentesIngreso,
        ingresosPuntuales,
        vacaciones: [],
        year: periodo.year,
        diasCobro: dias,
      });
      montoEstimado =
        Number(resumenIng?.ingresosPorQuincena?.[`${periodo.month}-${periodo.quincena}`]?.total) || 0;
    } catch {
      montoEstimado = 0;
    }
    const mesNombre = MESES_NOMBRES_INGRESO[(Number(periodo.month) || 1) - 1] || "";
    const etiqueta = `${mesNombre} ${periodo.year} · ${periodo.quincena}`;
    const recientes = [...(ingresosReportados || [])]
      .sort((a, b) => {
        if ((Number(b?.year) || 0) !== (Number(a?.year) || 0)) {
          return (Number(b?.year) || 0) - (Number(a?.year) || 0);
        }
        if ((Number(b?.month) || 0) !== (Number(a?.month) || 0)) {
          return (Number(b?.month) || 0) - (Number(a?.month) || 0);
        }
        return (b?.quincena === "Q2" ? 2 : 1) - (a?.quincena === "Q2" ? 2 : 1);
      })
      .slice(0, 3);
    return {
      dias,
      periodo,
      periodoKey: pKey,
      fechaCobro: rango?.fechaInicio || null,
      montoEstimado,
      reporteActual,
      etiqueta,
      recientes,
    };
  }, [diasCobro, ingresosReportados, fuentesIngreso, ingresosPuntuales]);

  const abrirModalReporteIngreso = (reporteExistenteObj = null) => {
    setReporteInspeccion(reporteExistenteObj);
    setModalIngresoAbierto(true);
  };

  useEffect(() => {
    if (initialAgentId === "compras" && isOwner) {
      setAgenteActivo("compras");
    } else if (initialAgentId === "abogado") {
      setAgenteActivo("abogado");
    } else if (initialAgentId === "asistente-personal") {
      setAgenteActivo("asistente-personal");
    }
  }, [initialAgentId, isOwner]);

  useEffect(() => {
    if (!isOwner && agenteActivo === "compras") {
      setAgenteActivo("asistente-personal");
    }
  }, [isOwner, agenteActivo]);

  useEffect(() => {
    setMensajesAp(leerHistorialAsistentePersonal(uid));
    const pAp = leerPrefsAsistentePersonal(uid);
    setPrefsAp(pAp);
    setPrefsApDraft(pAp);

    setMensajesAbogado(leerHistorialAbogado(uid));
    const pAb = leerPrefsAbogado(uid);
    setPrefsAbogado(pAb);
    setPrefsAbogadoDraft(pAb);

    setMensajesCompras(leerHistorialAgenteCompras(uid));
    const pCo = leerPrefsAgenteCompras(uid);
    setPrefsCompras(pCo);
    setPrefsComprasDraft(pCo);
  }, [uid]);

  useEffect(() => {
    guardarHistorialAsistentePersonal(uid, mensajesAp);
  }, [uid, mensajesAp]);

  useEffect(() => {
    guardarHistorialAbogado(uid, mensajesAbogado);
  }, [uid, mensajesAbogado]);

  useEffect(() => {
    guardarHistorialAgenteCompras(uid, mensajesCompras);
  }, [uid, mensajesCompras]);

  const mensajesActivos =
    agenteActivo === "asistente-personal"
      ? mensajesAp
      : agenteActivo === "abogado"
      ? mensajesAbogado
      : mensajesCompras;
  const enviandoActivo =
    agenteActivo === "asistente-personal"
      ? enviandoAp
      : agenteActivo === "abogado"
      ? enviandoAbogado
      : enviandoCompras;

  useEffect(() => {
    if (mensajesActivos.length > 0) {
      chatEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [mensajesActivos, enviandoActivo, agenteActivo]);

  // =========================================================================
  // DATOS VIVOS PARA LIC. RICARDO (ABOGADO IA · RD)
  // =========================================================================
  const renovacionesLegales = useMemo(() => {
    return (renovaciones || [])
      .filter((r) => r && r.estado !== "Cancelado" && r.estado !== "Completado")
      .map((r) => {
        const fechaRef = r.fechaVencimiento || r.fechaInicio || "";
        return {
          ...r,
          fechaRef,
          dias: fechaRef ? diasHastaFechaISO(fechaRef) : null,
        };
      })
      .sort((a, b) => {
        if (a.dias == null && b.dias == null) return 0;
        if (a.dias == null) return 1;
        if (b.dias == null) return -1;
        return a.dias - b.dias;
      });
  }, [renovaciones]);

  const contratosActivosLegales = useMemo(
    () => (contratos || []).filter((c) => c && c.estado === "Activo"),
    [contratos]
  );

  const segurosActivosLegales = useMemo(
    () => (seguros || []).filter((s) => s && s.estado === "Activo"),
    [seguros]
  );

  const construirContextoAbogado = () => ({
    renovaciones: renovacionesLegales.slice(0, 25).map((r) => ({
      nombre: r.nombre || "",
      tipo: r.tipo || "",
      entidad: r.entidadName || "",
      fechaInicio: r.fechaInicio || "",
      fechaVencimiento: r.fechaVencimiento || "",
      estado: r.estado || "Pendiente",
      monto: Number(r.monto) || null,
      referencia: r.numeroReferencia || "",
    })),
    contratos: contratosActivosLegales.slice(0, 25).map((c) => ({
      nombre: c.nombre || "",
      proveedor: c.entidadName || c.proveedor || "",
      estado: c.estado || "Activo",
      fechaFin: c.fechaFin || "",
      diaPago: c.diaPago ?? null,
      monto: Number(c.monto) || null,
    })),
    seguros: segurosActivosLegales.slice(0, 20).map((s) => ({
      nombre: s.nombre || "",
      tipo: s.tipo || "",
      entidad: s.entidadName || "",
      fechaVencimiento: s.fechaVencimiento || "",
      estado: s.estado || "Activo",
    })),
    activos: (activos || []).slice(0, 15).map((a) => ({
      nombre: a.nombre || "",
      tipo: a.tipo || a.categoria || "",
    })),
  });

  // =========================================================================
  // DATOS VIVOS PARA SOFÍA (ASISTENTE PERSONAL)
  // =========================================================================
  const proximosCobros = useMemo(() => {
    const dias = Array.isArray(diasCobro) && diasCobro.length > 0 ? diasCobro : [15, 30];
    const items = [];
    for (const d of dias) {
      const info = diasHastaDiaMes(d);
      if (info) {
        items.push({
          id: `cobro-${d}`,
          dia: d,
          titulo: `Día de cobro (día ${d})`,
          fecha: info.fecha,
          dias: info.dias,
        });
      }
    }
    return items.sort((a, b) => a.dias - b.dias);
  }, [diasCobro]);

  const eventosCalendarioProximos = useMemo(() => {
    const hoyISO = toLocalISO(new Date());
    return (eventos || [])
      .filter(
        (ev) =>
          ev.estado !== "Cancelado" &&
          ev.estado !== "Completado" &&
          String(ev.fecha || "") >= hoyISO
      )
      .map((ev) => ({
        ...ev,
        dias: diasHastaFechaISO(ev.fecha),
      }))
      .sort((a, b) => String(a.fecha || "").localeCompare(String(b.fecha || "")));
  }, [eventos]);

  const eventosProximos14d = useMemo(
    () => eventosCalendarioProximos.filter((e) => e.dias != null && e.dias <= 14),
    [eventosCalendarioProximos]
  );

  const vencimientosProximos = useMemo(() => {
    const list = [];

    for (const t of tarjetas || []) {
      if (t.estado === "Inactiva" || t.estado === "Cancelada") continue;
      const dia = t.diaPago || t.fechaLimitePago;
      const info = diasHastaDiaMes(dia);
      if (info) {
        list.push({
          id: `t-${t.id}`,
          titulo: `Pago tarjeta ${t.nombre || "Tarjeta"}`,
          categoria: "Tarjeta",
          fecha: info.fecha,
          dias: info.dias,
          monto: Number(t.pagoMinimo || t.saldoActual || 0) || null,
          tab: "tarjetas",
        });
      }
    }

    for (const p of prestamos || []) {
      if (p.estado === "Saldado" || p.estado === "Cancelado" || p.estado === "Pagado") continue;
      const info = diasHastaDiaMes(p.diaPago);
      if (info) {
        list.push({
          id: `p-${p.id}`,
          titulo: `Cuota ${p.nombre || p.entidadName || "Préstamo"}`,
          categoria: "Préstamo",
          fecha: info.fecha,
          dias: info.dias,
          monto: Number(p.cuotaMensual || p.cuota || 0) || null,
          tab: "prestamos",
        });
      }
    }

    for (const c of contratos || []) {
      if (c.estado === "Cancelado" || c.estado === "Inactivo") continue;
      const info = diasHastaDiaMes(c.diaPago);
      if (info) {
        list.push({
          id: `c-${c.id}`,
          titulo: c.nombre || "Contrato / Servicio",
          categoria: "Contrato",
          fecha: info.fecha,
          dias: info.dias,
          monto: Number(c.monto || c.montoEstimado || 0) || null,
          tab: "contratos",
        });
      }
    }

    for (const m of membresias || []) {
      if (m.estado === "Cancelada" || m.estado === "Inactiva") continue;
      let info = null;
      if (m.fechaRenovacion && /^\d{4}-\d{2}-\d{2}$/.test(m.fechaRenovacion)) {
        const d = diasHastaFechaISO(m.fechaRenovacion);
        if (d != null && d >= -2) info = { dias: d, fecha: m.fechaRenovacion };
      } else if (m.diaPago) {
        info = diasHastaDiaMes(m.diaPago);
      }
      if (info) {
        list.push({
          id: `m-${m.id}`,
          titulo: m.nombre || "Membresía",
          categoria: "Membresía",
          fecha: info.fecha,
          dias: info.dias,
          monto: Number(m.monto || m.costo || 0) || null,
          tab: "membresias",
        });
      }
    }

    for (const s of seguros || []) {
      if (s.estado === "Cancelado" || s.estado === "Inactivo") continue;
      let info = null;
      const fechaS = s.fechaRenovacion || s.fechaVencimiento;
      if (fechaS && /^\d{4}-\d{2}-\d{2}$/.test(fechaS)) {
        const d = diasHastaFechaISO(fechaS);
        if (d != null && d >= -2) info = { dias: d, fecha: fechaS };
      } else if (s.diaPago) {
        info = diasHastaDiaMes(s.diaPago);
      }
      if (info) {
        list.push({
          id: `s-${s.id}`,
          titulo: s.nombre || "Seguro",
          categoria: "Seguro",
          fecha: info.fecha,
          dias: info.dias,
          monto: Number(s.prima || s.monto || 0) || null,
          tab: "seguros",
        });
      }
    }

    return list.filter((v) => v.dias <= 30).sort((a, b) => a.dias - b.dias);
  }, [tarjetas, prestamos, contratos, membresias, seguros]);

  const vencimientos7d = useMemo(
    () => vencimientosProximos.filter((v) => v.dias <= 7),
    [vencimientosProximos]
  );

  const controlesSaludProximos = useMemo(() => {
    return (saludControles || [])
      .map((c) => {
        const fecha = c.proximaFecha || c.fechaProxima || c.fecha || "";
        const dias = diasHastaFechaISO(fecha);
        return {
          id: c.id,
          titulo: c.titulo || c.nombre || "Control médico",
          especialidad: c.especialidad || c.area || "",
          fecha,
          dias,
        };
      })
      .filter((c) => c.fecha && c.dias != null && c.dias >= -7 && c.dias <= 60)
      .sort((a, b) => a.dias - b.dias);
  }, [saludControles]);

  // =========================================================================
  // DATOS VIVOS PARA MATEO (AGENTE DE COMPRAS)
  // =========================================================================
  const ordenesVigentes = useMemo(
    () =>
      (ordenesCompra || []).filter(
        (o) => o.estado !== "Completada" && o.estado !== "Cancelada"
      ),
    [ordenesCompra]
  );

  const ordenActiva = useMemo(() => {
    return (
      ordenesVigentes.find((o) => o.estado === "Borrador") ||
      ordenesVigentes[0] ||
      null
    );
  }, [ordenesVigentes]);

  const totalOrdenActiva = useMemo(() => totalOrden(ordenActiva), [ordenActiva]);

  const sugerenciasRecompra = useMemo(() => {
    const productIds = new Set((products || []).map((p) => p.id));
    return calcularSugerenciasRecompra(historialCompras || []).filter((s) =>
      productIds.has(s.productId)
    );
  }, [products, historialCompras]);

  const presupuestoCompras = useMemo(
    () =>
      calcularPresupuestoComprasMes(
        presupuestoAnual,
        movimientos,
        presupuestoYear || new Date().getFullYear()
      ),
    [presupuestoAnual, movimientos, presupuestoYear]
  );

  const eventosSuperProximos = useMemo(() => {
    const hoyISO = toLocalISO(new Date());
    return (eventos || [])
      .filter(
        (ev) =>
          ev.tipo === "Compra en supermercado" &&
          ev.estado !== "Cancelado" &&
          ev.estado !== "Completado" &&
          String(ev.fecha || "") >= hoyISO
      )
      .sort((a, b) => String(a.fecha || "").localeCompare(String(b.fecha || "")));
  }, [eventos]);

  const deseosPendientes = useMemo(
    () =>
      (listaDeseos || []).filter(
        (d) => d.estado !== "comprado" && d.estado !== "canjeado"
      ),
    [listaDeseos]
  );

  const supermercadosDisponibles = useMemo(() => {
    const base = new Set(["Supermercados Bravo", "La Sirena", "Jumbo", "Nacional", "PriceSmart"]);
    for (const e of entidades || []) {
      if (e?.name) base.add(e.name);
    }
    return Array.from(base);
  }, [entidades]);

  const porcentajePresupuesto =
    presupuestoCompras.presupuestoTotal > 0
      ? Math.min(
          100,
          Math.round(
            (presupuestoCompras.gastadoMes / presupuestoCompras.presupuestoTotal) * 100
          )
        )
      : 0;

  // =========================================================================
  // CONSTRUCTORES DE CONTEXTO Y CONSULTA AL SERVIDOR
  // =========================================================================
  const construirContextoAsistentePersonal = () => ({
    diasCobro: Array.isArray(diasCobro) ? diasCobro : [15, 30],
    fuentesIngreso: (fuentesIngreso || [])
      .filter((f) => f.estado !== "Inactivo")
      .slice(0, 15)
      .map((f) => {
        const diaRef = f.diaCobro || (Array.isArray(diasCobro) ? diasCobro[0] : 15);
        const info = diasHastaDiaMes(diaRef);
        return {
          nombre: f.nombre || "Ingreso",
          frecuencia: f.frecuencia || "",
          diaCobro: diaRef || null,
          proximoCobroDias: info ? info.dias : null,
        };
      }),
    eventos: eventosCalendarioProximos.slice(0, 35).map((e) => ({
      titulo: e.titulo || "",
      tipo: e.tipo || "",
      fecha: e.fecha || "",
      hora: e.hora || "",
      estado: e.estado || "Pendiente",
      montoEstimado: Number(e.montoEstimado) > 0 ? Number(e.montoEstimado) : null,
    })),
    vencimientos: vencimientosProximos.slice(0, 45).map((v) => ({
      titulo: v.titulo,
      categoria: v.categoria,
      diasRestantes: v.dias,
      fecha: v.fecha,
      monto: v.monto,
    })),
    saludControles: controlesSaludProximos.slice(0, 20).map((c) => ({
      titulo: c.titulo,
      especialidad: c.especialidad,
      fecha: c.fecha,
    })),
  });

  const construirContextoCompras = () => ({
    ordenActiva: ordenActiva
      ? {
          id: ordenActiva.id,
          folio: ordenActiva.folio || "",
          estado: ordenActiva.estado || "Borrador",
          proveedorNombre: ordenActiva.proveedorNombre || "",
          fechaPlaneada: ordenActiva.fechaPlaneada || "",
          items: (ordenActiva.items || []).map((it) => ({
            productId: it.productId || "",
            productName: it.productName || "",
            cantidad: Number(it.cantidad) || 1,
            precioUnitario: Number(it.precioUnitario) || 0,
          })),
        }
      : null,
    catalogo: (products || []).slice(0, 220).map((p) => ({
      id: p.id,
      name: p.name || "",
      category: p.category || "",
      price: Number(p.price) || 0,
      unit: p.unit || "unidad",
      tienda: p.tienda || "",
    })),
    reabastecer: sugerenciasRecompra.slice(0, 35).map((r) => ({
      productId: r.productId,
      productName: r.productName,
      promedioDias: r.promedioDias,
      diasDesdeUltima: r.diasDesdeUltima,
      vencido: Boolean(r.vencido),
    })),
    presupuestoCompras,
    deseos: deseosPendientes.slice(0, 20).map((d) => ({
      producto: d.producto || d.nombre || "",
      precioEstimado: Number(d.precioEstimado || d.precio || 0),
      prioridad: d.prioridad || "",
    })),
    eventosSuper: eventosSuperProximos.slice(0, 8).map((e) => ({
      titulo: e.titulo || "",
      fecha: e.fecha || "",
      hora: e.hora || "",
      estado: e.estado || "Pendiente",
    })),
    diasCobro: Array.isArray(diasCobro) ? diasCobro : [15, 30],
  });

  const enviarConsultaSofia = async (textoManual) => {
    const pregunta = (typeof textoManual === "string" ? textoManual : inputAp).trim();
    if (!pregunta || enviandoAp) return;

    setErrorMsg("");
    setAvisoAccion(null);
    if (typeof textoManual !== "string") setInputAp("");

    const msgUsuario = {
      id: `u-ap-${Date.now()}`,
      role: "user",
      texto: pregunta,
      creadoEn: Date.now(),
    };

    const historialPrevio = mensajesAp.slice(-8).map((m) => ({
      role: m.role,
      texto: m.texto,
    }));

    setMensajesAp((prev) => [...prev, msgUsuario]);
    setEnviandoAp(true);

    try {
      const data = await consultarAsistentePersonal({
        mensaje: pregunta,
        historial: historialPrevio,
        preferencias: prefsAp,
        contexto: construirContextoAsistentePersonal(),
      });

      const msgAgente = {
        id: `a-ap-${Date.now()}`,
        role: "assistant",
        texto: data.respuesta || "",
        alertas: data.alertas || [],
        agendaSugerida: data.agendaSugerida || [],
        acciones: data.acciones || [],
        creadoEn: Date.now(),
      };
      setMensajesAp((prev) => [...prev, msgAgente]);
    } catch (err) {
      setErrorMsg(err?.message || "No se pudo consultar a Sofía (Asistente Personal).");
    } finally {
      setEnviandoAp(false);
    }
  };

  const enviarConsultaMateo = async (textoManual) => {
    const pregunta = (typeof textoManual === "string" ? textoManual : inputCompras).trim();
    if (!pregunta || enviandoCompras) return;

    setErrorMsg("");
    setAvisoAccion(null);
    if (typeof textoManual !== "string") setInputCompras("");

    const msgUsuario = {
      id: `u-co-${Date.now()}`,
      role: "user",
      texto: pregunta,
      creadoEn: Date.now(),
    };

    const historialPrevio = mensajesCompras.slice(-8).map((m) => ({
      role: m.role,
      texto: m.texto,
    }));

    setMensajesCompras((prev) => [...prev, msgUsuario]);
    setEnviandoCompras(true);

    try {
      const data = await consultarAgenteCompras({
        mensaje: pregunta,
        historial: historialPrevio,
        preferencias: prefsCompras,
        contexto: construirContextoCompras(),
      });

      const msgAgente = {
        id: `a-co-${Date.now()}`,
        role: "assistant",
        texto: data.respuesta || "",
        alertas: data.alertas || [],
        comparativaBravo: data.comparativaBravo || [],
        acciones: data.acciones || [],
        creadoEn: Date.now(),
      };
      setMensajesCompras((prev) => [...prev, msgAgente]);
    } catch (err) {
      setErrorMsg(err?.message || "No se pudo consultar a Mateo (Agente de Compras).");
    } finally {
      setEnviandoCompras(false);
    }
  };

  const enviarConsultaAbogado = async (textoManual) => {
    const pregunta = (typeof textoManual === "string" ? textoManual : inputAbogado).trim();
    if (!pregunta || enviandoAbogado) return;

    setErrorMsg("");
    setAvisoAccion(null);
    if (typeof textoManual !== "string") setInputAbogado("");

    const msgUsuario = {
      id: `u-leg-${Date.now()}`,
      role: "user",
      texto: pregunta,
      creadoEn: Date.now(),
    };

    const historialPrevio = mensajesAbogado.slice(-8).map((m) => ({
      role: m.role,
      texto: m.texto,
    }));

    setMensajesAbogado((prev) => [...prev, msgUsuario]);
    setEnviandoAbogado(true);

    try {
      const data = await consultarAbogadoLegal({
        mensaje: pregunta,
        historial: historialPrevio,
        preferencias: prefsAbogado,
        contexto: construirContextoAbogado(),
      });

      const msgAgente = {
        id: `a-leg-${Date.now()}`,
        role: "assistant",
        texto: data.respuesta || "",
        referenciasLegales: data.referenciasLegales || [],
        fuentesWeb: data.fuentesWeb || [],
        alertas: data.alertas || [],
        acciones: data.acciones || [],
        notaLegal: data.notaLegal || "",
        creadoEn: Date.now(),
      };
      setMensajesAbogado((prev) => [...prev, msgAgente]);
    } catch (err) {
      setErrorMsg(err?.message || "No se pudo consultar al Lic. Ricardo (Abogado IA).");
    } finally {
      setEnviandoAbogado(false);
    }
  };

  // =========================================================================
  // EJECUCIÓN DE ACCIONES EN UN CLIC (SOFÍA + LIC. RICARDO + MATEO)
  // =========================================================================
  const ejecutarAccion = async (accion) => {
    if (!accion || accionEjecutandoId) return;
    setAccionEjecutandoId(accion.id);
    setAvisoAccion(null);
    setErrorMsg("");

    try {
      // --- Acciones de navegación directa ---
      if (accion.tipo === "abrir_calendario") {
        onNavigate && onNavigate("calendario");
        setAccionesAplicadas((prev) => ({ ...prev, [accion.id]: "Calendario abierto" }));
        return;
      }
      if (accion.tipo === "abrir_checklist") {
        onNavigate && onNavigate("checklist-pagos");
        setAccionesAplicadas((prev) => ({ ...prev, [accion.id]: "Checklist abierto" }));
        return;
      }
      if (accion.tipo === "abrir_notificaciones") {
        onNavigate && onNavigate("notificaciones");
        setAccionesAplicadas((prev) => ({ ...prev, [accion.id]: "Notificaciones abiertas" }));
        return;
      }
      if (accion.tipo === "abrir_salud") {
        onNavigate && onNavigate("salud");
        setAccionesAplicadas((prev) => ({ ...prev, [accion.id]: "Salud abierta" }));
        return;
      }
      if (accion.tipo === "abrir_renovaciones") {
        onNavigate && onNavigate("renovaciones");
        setAccionesAplicadas((prev) => ({ ...prev, [accion.id]: "Renovaciones abiertas" }));
        return;
      }
      if (accion.tipo === "abrir_seguros") {
        onNavigate && onNavigate("seguros");
        setAccionesAplicadas((prev) => ({ ...prev, [accion.id]: "Seguros abiertos" }));
        return;
      }
      if (accion.tipo === "abrir_pagos_fijos" || accion.tipo === "abrir_contratos") {
        onNavigate && onNavigate("contratos");
        setAccionesAplicadas((prev) => ({ ...prev, [accion.id]: "Contratos abiertos" }));
        return;
      }
      if (accion.tipo === "abrir_escaner_factura") {
        onNavigate && onNavigate("escanear-factura");
        setAccionesAplicadas((prev) => ({ ...prev, [accion.id]: "Escáner abierto" }));
        return;
      }
      if (accion.tipo === "abrir_orden") {
        if (ordenActiva && onOpenOrdenChecklist) {
          onOpenOrdenChecklist(ordenActiva.id);
        } else if (onNavigate) {
          onNavigate("ordenes-compra");
        }
        setAccionesAplicadas((prev) => ({ ...prev, [accion.id]: "Orden abierta" }));
        return;
      }

      // --- Acción de Sofía: Agendar evento/recordatorio ---
      if (accion.tipo === "agendar_evento") {
        const ev = accion.evento;
        if (!ev?.fecha) {
          throw new Error("Falta la fecha para agendar este recordatorio.");
        }
        await addEvento({
          titulo: ev.titulo || accion.titulo || "Recordatorio personal",
          tipo: ev.tipo || "Recordatorio",
          fecha: ev.fecha,
          hora: ev.hora || prefsAp.horaPreferida || "09:00",
          entidadId: null,
          entidadName: "",
          diasAviso: Number.isFinite(Number(ev.diasAviso))
            ? Number(ev.diasAviso)
            : Number(prefsAp.diasAnticipacion) || 1,
          estado: "Pendiente",
          notas: ev.notas || "Agendado por Sofía · Asistente Personal",
          categoriaGasto: "",
          montoEstimado: Number(ev.montoEstimado) > 0 ? Number(ev.montoEstimado) : null,
        });
        const detalle = `Agendado para el ${formatearFechaCorta(ev.fecha)}`;
        setAccionesAplicadas((prev) => ({ ...prev, [accion.id]: detalle }));
        setAvisoAccion({ texto: detalle, tab: "calendario", boton: "Ver calendario" });
        return;
      }

      // --- Acciones de Mateo (Compras) ---
      if (accion.tipo === "agregar_orden") {
        const itemsValidos = (accion.items || []).filter((it) => it.productName);
        if (itemsValidos.length === 0) {
          throw new Error("Esta acción no incluye productos para agregar.");
        }
        const productosMapeados = itemsValidos.map((it) => {
          const matchCatalogo =
            (it.productId && products.find((p) => p.id === it.productId)) ||
            products.find(
              (p) =>
                String(p.name || "").trim().toLowerCase() ===
                String(it.productName || "").trim().toLowerCase()
            );
          return {
            productId:
              matchCatalogo?.id ||
              it.productId ||
              `ext-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            productName: matchCatalogo?.name || it.productName,
            cantidad: Math.max(1, Number(it.cantidad) || 1),
            precioUnitario:
              Number(it.precioUnitario) > 0
                ? Number(it.precioUnitario)
                : Number(matchCatalogo?.price) || 0,
          };
        });
        await agregarItemsABorrador(ordenActiva, productosMapeados);
        const detalle = `${productosMapeados.length} producto(s) agregados a tu orden`;
        setAccionesAplicadas((prev) => ({ ...prev, [accion.id]: detalle }));
        setAvisoAccion({ texto: detalle, tab: "ordenes-compra", boton: "Ver orden" });
        return;
      }

      if (accion.tipo === "crear_orden") {
        const itemsValidos = (accion.items || []).filter((it) => it.productName);
        if (itemsValidos.length === 0) {
          throw new Error("No hay productos para crear la orden.");
        }
        const proveedorNombre =
          accion.proveedorNombre || prefsCompras.supermercadoPreferido || "";
        const ent = (entidades || []).find(
          (e) => String(e.name || "").toLowerCase() === proveedorNombre.toLowerCase()
        );
        const itemsOrden = itemsValidos.map((it) => {
          const matchCatalogo =
            (it.productId && products.find((p) => p.id === it.productId)) ||
            products.find(
              (p) =>
                String(p.name || "").trim().toLowerCase() ===
                String(it.productName || "").trim().toLowerCase()
            );
          return {
            productId: matchCatalogo?.id || it.productId || null,
            productName: matchCatalogo?.name || it.productName,
            cantidad: Math.max(1, Number(it.cantidad) || 1),
            precioUnitario:
              Number(it.precioUnitario) > 0
                ? Number(it.precioUnitario)
                : Number(matchCatalogo?.price) || 0,
          };
        });
        const { folio } = await addOrdenCompra({
          items: itemsOrden,
          proveedorId: ent?.docId || null,
          proveedorNombre,
          notas: accion.notas || "Generada por Mateo · Agente de Compras",
          categoriaGasto: "Alimentos",
          estado: "Borrador",
        });
        const detalle = `Orden ${folio} creada con ${itemsOrden.length} producto(s)`;
        setAccionesAplicadas((prev) => ({ ...prev, [accion.id]: detalle }));
        setAvisoAccion({ texto: detalle, tab: "ordenes-compra", boton: "Abrir orden" });
        return;
      }

      if (accion.tipo === "actualizar_precios") {
        const updates = (accion.actualizacionesPrecio || []).filter(
          (u) => u.productId && Number(u.precioNuevo) > 0
        );
        if (updates.length === 0) {
          throw new Error("No hay productos del catálogo válidos para actualizar.");
        }
        const validIds = new Set(products.map((p) => p.id));
        const aplicables = updates.filter((u) => validIds.has(u.productId));
        if (aplicables.length === 0) {
          throw new Error("Los productos indicados no coinciden con tu catálogo actual.");
        }
        await Promise.all(
          aplicables.map((u) => updateProductPrice(u.productId, Number(u.precioNuevo)))
        );
        const detalle = `${aplicables.length} precio(s) actualizados en tu catálogo`;
        setAccionesAplicadas((prev) => ({ ...prev, [accion.id]: detalle }));
        setAvisoAccion({ texto: detalle, tab: "catalogo", boton: "Ver catálogo" });
        return;
      }

      if (accion.tipo === "agendar_supermercado") {
        const ev = accion.evento;
        if (!ev?.fecha) {
          throw new Error("Falta la fecha para agendar la compra.");
        }
        const provNombre =
          ev.proveedorNombre || prefsCompras.supermercadoPreferido || "Supermercado";
        const ent = (entidades || []).find(
          (e) => String(e.name || "").toLowerCase() === provNombre.toLowerCase()
        );
        const notasBase = [
          ev.notas || "Agendada por Mateo · Agente de Compras",
          ordenActiva?.folio ? `Orden: ${ordenActiva.folio}` : "",
        ]
          .filter(Boolean)
          .join(" · ");

        await addEvento({
          titulo: ev.titulo || `Compra en ${provNombre}`,
          tipo: "Compra en supermercado",
          fecha: ev.fecha,
          hora: ev.hora || "10:00",
          entidadId: ent?.docId || null,
          entidadName: provNombre,
          diasAviso: 1,
          estado: "Pendiente",
          notas: notasBase,
          categoriaGasto: "Alimentos",
          montoEstimado:
            Number(ev.montoEstimado) > 0
              ? Number(ev.montoEstimado)
              : totalOrdenActiva > 0
              ? Math.round(totalOrdenActiva)
              : null,
        });
        const detalle = `Compra agendada para el ${formatearFechaCorta(ev.fecha)}`;
        setAccionesAplicadas((prev) => ({ ...prev, [accion.id]: detalle }));
        setAvisoAccion({ texto: detalle, tab: "calendario", boton: "Ver calendario" });
      }
    } catch (err) {
      setErrorMsg(err?.message || "No se pudo aplicar la acción.");
    } finally {
      setAccionEjecutandoId(null);
    }
  };

  const agregarReabastecimientoDirecto = async (item) => {
    const prod = products.find((p) => p.id === item.productId);
    if (!prod || agregandoReabId) return;
    setAgregandoReabId(item.productId);
    try {
      await agregarItemsABorrador(ordenActiva, [
        {
          productId: prod.id,
          productName: prod.name,
          cantidad: 1,
          precioUnitario: Number(prod.price) || 0,
        },
      ]);
      setAvisoAccion({
        texto: `"${prod.name}" agregado a tu orden activa.`,
        tab: "ordenes-compra",
        boton: "Ver orden",
      });
    } catch (err) {
      setErrorMsg(err?.message || "No se pudo agregar el producto.");
    } finally {
      setAgregandoReabId(null);
    }
  };

  const guardarReglasSofia = (e) => {
    e.preventDefault();
    guardarPrefsAsistentePersonal(uid, prefsApDraft);
    setPrefsAp(prefsApDraft);
    setReglasGuardadas(true);
    setTimeout(() => {
      setReglasGuardadas(false);
      setMostrarReglas(false);
    }, 800);
  };

  const guardarReglasMateo = (e) => {
    e.preventDefault();
    guardarPrefsAgenteCompras(uid, prefsComprasDraft);
    setPrefsCompras(prefsComprasDraft);
    setReglasGuardadas(true);
    setTimeout(() => {
      setReglasGuardadas(false);
      setMostrarReglas(false);
    }, 800);
  };

  const guardarReglasAbogado = (e) => {
    e.preventDefault();
    guardarPrefsAbogado(uid, prefsAbogadoDraft);
    setPrefsAbogado(prefsAbogadoDraft);
    setReglasGuardadas(true);
    setTimeout(() => {
      setReglasGuardadas(false);
      setMostrarReglas(false);
    }, 800);
  };

  const limpiarConversacionActiva = () => {
    if (agenteActivo === "asistente-personal") {
      setMensajesAp([]);
    } else if (agenteActivo === "abogado") {
      setMensajesAbogado([]);
    } else {
      setMensajesCompras([]);
    }
    setAccionesAplicadas({});
    setErrorMsg("");
    setAvisoAccion(null);
  };

  const esSofia = agenteActivo === "asistente-personal";
  const esAbogado = agenteActivo === "abogado";
  const empleadoActual = esSofia
    ? agenteSofia
    : esAbogado
    ? agenteAbogado
    : agenteMateo;
  const acentoActual = empleadoActual.colorAcento;

  const empleadosVisibles = useMemo(() => {
    const arr = [agenteSofia, agenteAbogado];
    if (isOwner) arr.push(agenteMateo);
    return arr;
  }, [isOwner, agenteSofia, agenteAbogado, agenteMateo]);

  return (
    <div className="mx-auto flex w-full max-w-[1220px] flex-col gap-5 pb-6">
      {/* Barra superior del equipo de empleados-agentes */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] pb-3.5">
        <div className="flex flex-wrap items-center gap-2">
          {empleadosVisibles.map((emp) => {
            const seleccionado = agenteActivo === emp.id;
            return (
              <button
                key={emp.id}
                type="button"
                onClick={() => {
                  setAgenteActivo(emp.id);
                  setMostrarReglas(false);
                  setErrorMsg("");
                  setAvisoAccion(null);
                }}
                className="flex min-h-[48px] items-center gap-2.5 rounded-xl border px-3 py-1.5 text-left transition-colors cursor-pointer"
                style={{
                  borderColor: seleccionado ? emp.colorAcento : "var(--line)",
                  background: seleccionado ? emp.colorFondo : "var(--card)",
                }}
              >
                <EmpleadoAvatar
                  agente={emp}
                  size={34}
                  ringColor={seleccionado ? emp.colorAcento : null}
                />
                <div className="min-w-0 pr-1">
                  <div className="flex items-center gap-1 text-[13px] font-semibold leading-tight text-[var(--ink)] whitespace-nowrap">
                    <span>{emp.nombreCorto}</span>
                  </div>
                  <div className="mt-0.5 text-[11px] leading-tight text-[var(--ink-soft)] whitespace-nowrap">
                    {emp.cargo}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          {onOpenAgentProfile && (
            <button
              type="button"
              onClick={() => onOpenAgentProfile(empleadoActual.id)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--card)] px-3 py-1.5 text-xs font-medium text-[var(--ink)] hover:border-[var(--sage)] hover:text-[var(--sage)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Ver perfil</span>
              <ArrowUpRight size={13} />
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (esSofia) {
                setPrefsApDraft(prefsAp);
              } else if (esAbogado) {
                setPrefsAbogadoDraft(prefsAbogado);
              } else {
                setPrefsComprasDraft(prefsCompras);
              }
              setMostrarReglas((v) => !v);
            }}
            className="inline-flex min-h-[38px] items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            style={{
              borderColor: mostrarReglas ? acentoActual : "var(--line)",
              background: mostrarReglas ? empleadoActual.colorFondo : "var(--card)",
              color: mostrarReglas ? acentoActual : "var(--ink)",
            }}
          >
            <SlidersHorizontal size={14} />
            <span>Reglas de {empleadoActual.nombreCorto}</span>
          </button>

          {mensajesActivos.length > 0 && (
            <button
              type="button"
              onClick={limpiarConversacionActiva}
              title="Iniciar nueva conversación"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--card)] px-3 py-1.5 text-xs font-medium text-[var(--ink-soft)] hover:text-[var(--ink)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Trash2 size={13} />
              <span className="hidden sm:inline">Nueva sesión</span>
            </button>
          )}
        </div>
      </div>

      {/* Panel plegable de reglas: SOFÍA */}
      {mostrarReglas && esSofia && (
        <form
          onSubmit={guardarReglasSofia}
          className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-4 sm:p-5"
        >
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <EmpleadoAvatar agente={agenteSofia} size={32} ringColor="var(--blue)" />
              <div>
                <h3 className="m-0 text-sm font-semibold text-[var(--ink)]">
                  Preferencias de Sofía · Asistente Personal
                </h3>
                <p className="m-0 mt-0.5 text-xs text-[var(--ink-soft)]">
                  Define cómo organiza tus fechas clave, días de cobro y recordatorios en tu calendario.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMostrarReglas(false)}
              aria-label="Cerrar preferencias"
              className="flex h-8 w-8 items-center justify-center rounded-lg border-0 bg-transparent text-[var(--ink-soft)] hover:text-[var(--ink)] cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--ink-soft)]">
                Anticipación de avisos (días)
              </label>
              <input
                type="number"
                min="0"
                max="14"
                value={prefsApDraft.diasAnticipacion}
                onChange={(e) =>
                  setPrefsApDraft((p) => ({ ...p, diasAnticipacion: e.target.value }))
                }
                className="despensa-mono min-h-[40px] w-full rounded-lg border border-[var(--line)] bg-[var(--paper)] px-3 text-xs text-[var(--ink)]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--ink-soft)]">
                Hora preferida de recordatorios
              </label>
              <input
                type="time"
                value={prefsApDraft.horaPreferida}
                onChange={(e) =>
                  setPrefsApDraft((p) => ({ ...p, horaPreferida: e.target.value }))
                }
                className="despensa-mono min-h-[40px] w-full rounded-lg border border-[var(--line)] bg-[var(--paper)] px-3 text-xs text-[var(--ink)]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--ink-soft)]">
                Rutina en días de cobro
              </label>
              <select
                value={prefsApDraft.enfoqueCobro}
                onChange={(e) =>
                  setPrefsApDraft((p) => ({ ...p, enfoqueCobro: e.target.value }))
                }
                className="min-h-[40px] w-full rounded-lg border border-[var(--line)] bg-[var(--paper)] px-3 text-xs text-[var(--ink)]"
              >
                <option value="Separar pagos fijos y ahorro primero">
                  Separar pagos fijos y ahorro primero
                </option>
                <option value="Priorizar pago de deudas y tarjetas">
                  Priorizar pago de deudas y tarjetas
                </option>
                <option value="Revisar checklist completo de quincena">
                  Revisar checklist completo de quincena
                </option>
                <option value="Solo recordarme fechas críticas">
                  Solo recordarme fechas críticas
                </option>
              </select>
            </div>
          </div>

          <div className="mt-3">
            <label className="mb-1 block text-xs font-medium text-[var(--ink-soft)]">
              Instrucciones permanentes para Sofía (opcional)
            </label>
            <input
              type="text"
              maxLength={300}
              placeholder="Ej. Prefiero revisar mis pagos los domingos en la noche, recuérdame citas médicas con 3 días…"
              value={prefsApDraft.notas}
              onChange={(e) =>
                setPrefsApDraft((p) => ({ ...p, notas: e.target.value }))
              }
              className="min-h-[40px] w-full rounded-lg border border-[var(--line)] bg-[var(--paper)] px-3 text-xs text-[var(--ink)]"
            />
          </div>

          <div className="mt-4 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setMostrarReglas(false)}
              className="min-h-[38px] rounded-lg border border-[var(--line)] bg-transparent px-4 py-1.5 text-xs font-medium text-[var(--ink-soft)] cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border-0 bg-[var(--blue)] px-4 py-1.5 text-xs font-semibold text-white cursor-pointer"
            >
              {reglasGuardadas ? (
                <>
                  <Check size={14} /> Guardado
                </>
              ) : (
                "Guardar reglas"
              )}
            </button>
          </div>
        </form>
      )}

      {/* Panel plegable de reglas: LIC. RICARDO (ABOGADO IA) */}
      {mostrarReglas && esAbogado && (
        <form
          onSubmit={guardarReglasAbogado}
          className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-4 sm:p-5"
        >
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <EmpleadoAvatar agente={agenteAbogado} size={32} ringColor={agenteAbogado.colorAcento} />
              <div>
                <h3 className="m-0 text-sm font-semibold text-[var(--ink)]">
                  Preferencias de Lic. Ricardo · Abogado Personal (RD)
                </h3>
                <p className="m-0 mt-0.5 text-xs text-[var(--ink-soft)]">
                  Ajusta sus áreas legales prioritarias y el nivel de detalle para República Dominicana.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMostrarReglas(false)}
              aria-label="Cerrar preferencias"
              className="flex h-8 w-8 items-center justify-center rounded-lg border-0 bg-transparent text-[var(--ink-soft)] hover:text-[var(--ink)] cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--ink-soft)]">
                Áreas legales prioritarias
              </label>
              <input
                type="text"
                maxLength={120}
                value={prefsAbogadoDraft.areasPrioritarias}
                onChange={(e) =>
                  setPrefsAbogadoDraft((p) => ({ ...p, areasPrioritarias: e.target.value }))
                }
                placeholder="Ej. Ley 63-17, DGII, Bancos, Contratos"
                className="min-h-[40px] w-full rounded-lg border border-[var(--line)] bg-[var(--paper)] px-3 text-xs text-[var(--ink)]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--ink-soft)]">
                Anticipación de avisos legales (días)
              </label>
              <input
                type="number"
                min="1"
                max="60"
                value={prefsAbogadoDraft.diasAnticipacionLegal}
                onChange={(e) =>
                  setPrefsAbogadoDraft((p) => ({ ...p, diasAnticipacionLegal: e.target.value }))
                }
                className="despensa-mono min-h-[40px] w-full rounded-lg border border-[var(--line)] bg-[var(--paper)] px-3 text-xs text-[var(--ink)]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--ink-soft)]">
                Nivel de respuesta
              </label>
              <select
                value={prefsAbogadoDraft.nivelDetalle}
                onChange={(e) =>
                  setPrefsAbogadoDraft((p) => ({ ...p, nivelDetalle: e.target.value }))
                }
                className="min-h-[40px] w-full rounded-lg border border-[var(--line)] bg-[var(--paper)] px-3 text-xs text-[var(--ink)]"
              >
                <option value="Práctico con base legal (artículos y leyes)">
                  Práctico con base legal (artículos y leyes)
                </option>
                <option value="Directo y breve en pasos concretos">
                  Directo y breve en pasos concretos
                </option>
                <option value="Detallado con referencias completas">
                  Detallado con referencias completas
                </option>
              </select>
            </div>
          </div>

          <div className="mt-3">
            <label className="mb-1 block text-xs font-medium text-[var(--ink-soft)]">
              Contexto o instrucciones permanentes (opcional)
            </label>
            <input
              type="text"
              maxLength={300}
              placeholder="Ej. Tengo vehículo propio en Santo Domingo, avísame siempre antes de la fecha límite del marbete…"
              value={prefsAbogadoDraft.notas}
              onChange={(e) =>
                setPrefsAbogadoDraft((p) => ({ ...p, notas: e.target.value }))
              }
              className="min-h-[40px] w-full rounded-lg border border-[var(--line)] bg-[var(--paper)] px-3 text-xs text-[var(--ink)]"
            />
          </div>

          <div className="mt-4 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setMostrarReglas(false)}
              className="min-h-[38px] rounded-lg border border-[var(--line)] bg-transparent px-4 py-1.5 text-xs font-medium text-[var(--ink-soft)] cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border-0 px-4 py-1.5 text-xs font-semibold text-white cursor-pointer"
              style={{ background: agenteAbogado.colorAcento }}
            >
              {reglasGuardadas ? (
                <>
                  <Check size={14} /> Guardado
                </>
              ) : (
                "Guardar reglas"
              )}
            </button>
          </div>
        </form>
      )}

      {/* Panel plegable de reglas: MATEO */}
      {mostrarReglas && !esSofia && !esAbogado && (
        <form
          onSubmit={guardarReglasMateo}
          className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-4 sm:p-5"
        >
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <EmpleadoAvatar agente={agenteMateo} size={32} ringColor="var(--sage)" />
              <div>
                <h3 className="m-0 text-sm font-semibold text-[var(--ink)]">
                  Preferencias de Mateo · Agente de Compras
                </h3>
                <p className="m-0 mt-0.5 text-xs text-[var(--ink-soft)]">
                  Mateo aplicará estas reglas en cada recomendación, comparación y orden que proponga.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMostrarReglas(false)}
              aria-label="Cerrar preferencias"
              className="flex h-8 w-8 items-center justify-center rounded-lg border-0 bg-transparent text-[var(--ink-soft)] hover:text-[var(--ink)] cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--ink-soft)]">
                Supermercado preferido
              </label>
              <select
                value={prefsComprasDraft.supermercadoPreferido}
                onChange={(e) =>
                  setPrefsComprasDraft((p) => ({
                    ...p,
                    supermercadoPreferido: e.target.value,
                  }))
                }
                className="min-h-[40px] w-full rounded-lg border border-[var(--line)] bg-[var(--paper)] px-3 text-xs text-[var(--ink)]"
              >
                {supermercadosDisponibles.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--ink-soft)]">
                Tope por compra (RD$)
              </label>
              <input
                type="number"
                min="0"
                step="100"
                placeholder="Ej. 8000"
                value={prefsComprasDraft.presupuestoMaxCompra}
                onChange={(e) =>
                  setPrefsComprasDraft((p) => ({
                    ...p,
                    presupuestoMaxCompra: e.target.value,
                  }))
                }
                className="despensa-mono min-h-[40px] w-full rounded-lg border border-[var(--line)] bg-[var(--paper)] px-3 text-xs text-[var(--ink)]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--ink-soft)]">
                Personas en el hogar
              </label>
              <input
                type="number"
                min="1"
                max="20"
                value={prefsComprasDraft.personasHogar}
                onChange={(e) =>
                  setPrefsComprasDraft((p) => ({
                    ...p,
                    personasHogar: e.target.value,
                  }))
                }
                className="despensa-mono min-h-[40px] w-full rounded-lg border border-[var(--line)] bg-[var(--paper)] px-3 text-xs text-[var(--ink)]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--ink-soft)]">
                Prioridad principal
              </label>
              <select
                value={prefsComprasDraft.prioridad}
                onChange={(e) =>
                  setPrefsComprasDraft((p) => ({ ...p, prioridad: e.target.value }))
                }
                className="min-h-[40px] w-full rounded-lg border border-[var(--line)] bg-[var(--paper)] px-3 text-xs text-[var(--ink)]"
              >
                <option value="Máximo ahorro">Máximo ahorro</option>
                <option value="Equilibrio precio-calidad">Equilibrio precio-calidad</option>
                <option value="Alimentación saludable">Alimentación saludable</option>
                <option value="Rapidez y reposición exacta">Rapidez y reposición exacta</option>
              </select>
            </div>
          </div>

          <div className="mt-3">
            <label className="mb-1 block text-xs font-medium text-[var(--ink-soft)]">
              Instrucciones permanentes para Mateo (opcional)
            </label>
            <input
              type="text"
              maxLength={300}
              placeholder="Ej. Evitar refrescos, priorizar productos del catálogo Bravo, comprar cada quincena…"
              value={prefsComprasDraft.notas}
              onChange={(e) =>
                setPrefsComprasDraft((p) => ({ ...p, notas: e.target.value }))
              }
              className="min-h-[40px] w-full rounded-lg border border-[var(--line)] bg-[var(--paper)] px-3 text-xs text-[var(--ink)]"
            />
          </div>

          <div className="mt-4 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setMostrarReglas(false)}
              className="min-h-[38px] rounded-lg border border-[var(--line)] bg-transparent px-4 py-1.5 text-xs font-medium text-[var(--ink-soft)] cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border-0 bg-[var(--sage)] px-4 py-1.5 text-xs font-semibold text-white cursor-pointer"
            >
              {reglasGuardadas ? (
                <>
                  <Check size={14} /> Guardado
                </>
              ) : (
                "Guardar reglas"
              )}
            </button>
          </div>
        </form>
      )}

      {/* Franja compacta de indicadores reales en vivo */}
      {esSofia ? (
        <div className="grid grid-cols-2 divide-y divide-[var(--line-soft)] rounded-xl border border-[var(--line)] bg-[var(--card)] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
          <div className="p-3.5 sm:px-4">
            <div className="text-[11px] font-medium text-[var(--ink-soft)]">
              Próximo día de cobro
            </div>
            <div className="despensa-mono mt-1 text-base font-bold text-[var(--ink)] tabular-nums">
              {proximosCobros[0]
                ? textoCuentaRegresiva(proximosCobros[0].dias)
                : "Sin definir"}
            </div>
            <div className="mt-0.5 text-[11px] text-[var(--ink-soft)]">
              {proximosCobros[0]
                ? formatearFechaCorta(proximosCobros[0].fecha)
                : "Configura tus días de cobro"}
            </div>
          </div>

          <div className="p-3.5 sm:px-4">
            <div className="text-[11px] font-medium text-[var(--ink-soft)]">
              Eventos (14 días)
            </div>
            <div className="despensa-mono mt-1 text-base font-bold text-[var(--ink)] tabular-nums">
              {eventosProximos14d.length}
            </div>
            <div className="mt-0.5 truncate text-[11px] text-[var(--ink-soft)]">
              {eventosProximos14d[0]
                ? `${formatearFechaCorta(eventosProximos14d[0].fecha)} · ${eventosProximos14d[0].titulo}`
                : "Agenda despejada"}
            </div>
          </div>

          <div className="p-3.5 sm:px-4">
            <div className="text-[11px] font-medium text-[var(--ink-soft)]">
              Vencimientos (7 días)
            </div>
            <div className="despensa-mono mt-1 text-base font-bold text-[var(--ink)] tabular-nums">
              {vencimientos7d.length}
            </div>
            <div className="mt-0.5 truncate text-[11px] text-[var(--ink-soft)]">
              {vencimientos7d[0]
                ? `${textoCuentaRegresiva(vencimientos7d[0].dias)} · ${vencimientos7d[0].titulo}`
                : "Sin vencimientos urgentes"}
            </div>
          </div>

          <div className="p-3.5 sm:px-4">
            <div className="text-[11px] font-medium text-[var(--ink-soft)]">
              Controles de salud
            </div>
            <div className="despensa-mono mt-1 text-base font-bold text-[var(--ink)] tabular-nums">
              {controlesSaludProximos.length}
            </div>
            <div className="mt-0.5 truncate text-[11px] text-[var(--ink-soft)]">
              {controlesSaludProximos[0]
                ? `${formatearFechaCorta(controlesSaludProximos[0].fecha)} · ${controlesSaludProximos[0].titulo}`
                : "Sin chequeos próximos"}
            </div>
          </div>
        </div>
      ) : esAbogado ? (
        <div className="grid grid-cols-2 divide-y divide-[var(--line-soft)] rounded-xl border border-[var(--line)] bg-[var(--card)] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
          <div className="p-3.5 sm:px-4">
            <div className="text-[11px] font-medium text-[var(--ink-soft)]">
              Jurisdicción activa
            </div>
            <div className="mt-1 text-base font-bold text-[var(--ink)]">
              Rep. Dominicana
            </div>
            <div className="mt-0.5 truncate text-[11px] text-[var(--ink-soft)]">
              Ley 63-17 · DGII · Consumo
            </div>
          </div>

          <div className="p-3.5 sm:px-4">
            <div className="text-[11px] font-medium text-[var(--ink-soft)]">
              Renovaciones y trámites
            </div>
            <div className="despensa-mono mt-1 text-base font-bold text-[var(--ink)] tabular-nums">
              {renovacionesLegales.length}
            </div>
            <div className="mt-0.5 truncate text-[11px] text-[var(--ink-soft)]">
              {renovacionesLegales[0]
                ? `${renovacionesLegales[0].dias != null ? textoCuentaRegresiva(renovacionesLegales[0].dias) : "Pendiente"} · ${renovacionesLegales[0].nombre}`
                : "Sin trámites pendientes"}
            </div>
          </div>

          <div className="p-3.5 sm:px-4">
            <div className="text-[11px] font-medium text-[var(--ink-soft)]">
              Contratos activos
            </div>
            <div className="despensa-mono mt-1 text-base font-bold text-[var(--ink)] tabular-nums">
              {contratosActivosLegales.length}
            </div>
            <div className="mt-0.5 truncate text-[11px] text-[var(--ink-soft)]">
              {contratosActivosLegales[0]?.nombre || "Sin contratos registrados"}
            </div>
          </div>

          <div className="p-3.5 sm:px-4">
            <div className="text-[11px] font-medium text-[var(--ink-soft)]">
              Seguros vigentes
            </div>
            <div className="despensa-mono mt-1 text-base font-bold text-[var(--ink)] tabular-nums">
              {segurosActivosLegales.length}
            </div>
            <div className="mt-0.5 truncate text-[11px] text-[var(--ink-soft)]">
              {segurosActivosLegales[0]?.nombre || "Sin pólizas registradas"}
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 divide-y divide-[var(--line-soft)] rounded-xl border border-[var(--line)] bg-[var(--card)] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
          <div className="p-3.5 sm:px-4">
            <div className="text-[11px] font-medium text-[var(--ink-soft)]">
              Orden activa
            </div>
            <div className="despensa-mono mt-1 text-base font-bold text-[var(--ink)] tabular-nums">
              {ordenActiva ? formatRD(totalOrdenActiva) : "Sin orden"}
            </div>
            <div className="mt-0.5 text-[11px] text-[var(--ink-soft)]">
              {ordenActiva
                ? `${ordenActiva.folio} · ${(ordenActiva.items || []).length} prod.`
                : "Lista para crear"}
            </div>
          </div>

          <div className="p-3.5 sm:px-4">
            <div className="text-[11px] font-medium text-[var(--ink-soft)]">
              Por reabastecer
            </div>
            <div className="despensa-mono mt-1 text-base font-bold text-[var(--ink)] tabular-nums">
              {sugerenciasRecompra.length}
            </div>
            <div className="mt-0.5 text-[11px] text-[var(--ink-soft)]">
              {sugerenciasRecompra.filter((s) => s.vencido).length > 0
                ? `${sugerenciasRecompra.filter((s) => s.vencido).length} atrasado(s)`
                : "Al día según historial"}
            </div>
          </div>

          <div className="p-3.5 sm:px-4">
            <div className="text-[11px] font-medium text-[var(--ink-soft)]">
              Disponible compras
            </div>
            <div className="despensa-mono mt-1 text-base font-bold text-[var(--ink)] tabular-nums">
              {presupuestoCompras.presupuestoTotal > 0
                ? formatRD(presupuestoCompras.disponible)
                : formatRD(presupuestoCompras.gastadoMes)}
            </div>
            <div className="mt-0.5 text-[11px] text-[var(--ink-soft)]">
              {presupuestoCompras.presupuestoTotal > 0
                ? `${porcentajePresupuesto}% usado · ${presupuestoCompras.mesActual}`
                : `Gastado en ${presupuestoCompras.mesActual}`}
            </div>
          </div>

          <div className="p-3.5 sm:px-4">
            <div className="text-[11px] font-medium text-[var(--ink-soft)]">
              Próxima compra
            </div>
            <div className="despensa-mono mt-1 text-base font-bold text-[var(--ink)] tabular-nums">
              {eventosSuperProximos[0]
                ? formatearFechaCorta(eventosSuperProximos[0].fecha)
                : "Sin agendar"}
            </div>
            <div className="mt-0.5 truncate text-[11px] text-[var(--ink-soft)]">
              {eventosSuperProximos[0]?.entidadName ||
                prefsCompras.supermercadoPreferido ||
                "Supermercados Bravo"}
            </div>
          </div>
        </div>
      )}

      {/* Aviso de acción aplicada */}
      {avisoAccion && (
        <div
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-xs text-[var(--ink)]"
          style={{
            borderColor: acentoActual,
            background: empleadoActual.colorFondo,
          }}
        >
          <div
            className="flex items-center gap-2 font-medium"
            style={{ color: acentoActual }}
          >
            <Check size={15} />
            <span>{avisoAccion.texto}</span>
          </div>
          <div className="flex items-center gap-2">
            {avisoAccion.tab && onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate(avisoAccion.tab)}
                className="inline-flex items-center gap-1 rounded-md border-0 px-3 py-1 text-xs font-semibold text-white cursor-pointer"
                style={{ background: acentoActual }}
              >
                {avisoAccion.boton || "Ver"}
                <ArrowUpRight size={13} />
              </button>
            )}
            <button
              type="button"
              onClick={() => setAvisoAccion(null)}
              aria-label="Cerrar aviso"
              className="border-0 bg-transparent p-1 text-[var(--ink-soft)] cursor-pointer"
            >
              <X size={14} />
            </button>
          </div>
        </div>
      )}

      {/* Workspace principal de 2 columnas en escritorio */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
        {/* Columna principal: Misiones + Conversación + Acciones ejecutables */}
        <section className="flex flex-col rounded-xl border border-[var(--line)] bg-[var(--card)]">
          {/* Encabezado limpio con avatar del empleado activo */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line-soft)] px-4 py-3.5 sm:px-5">
            <div className="flex min-w-0 items-center gap-3">
              <EmpleadoAvatar
                agente={empleadoActual}
                size={42}
                ringColor={acentoActual}
              />
              <div className="min-w-0">
                <h2 className="despensa-tab-font m-0 text-base font-bold text-[var(--ink)]">
                  {empleadoActual.nombre}
                </h2>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[var(--ink-soft)]">
                  {esSofia ? (
                    <>
                      <span>Aviso {prefsAp.diasAnticipacion}d antes</span>
                      <span aria-hidden="true">·</span>
                      <span className="despensa-mono">{prefsAp.horaPreferida}</span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{prefsAp.enfoqueCobro}</span>
                    </>
                  ) : esAbogado ? (
                    <>
                      <span>República Dominicana</span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{prefsAbogado.areasPrioritarias}</span>
                    </>
                  ) : (
                    <>
                      <span>{prefsCompras.supermercadoPreferido}</span>
                      <span aria-hidden="true">·</span>
                      <span>{prefsCompras.prioridad}</span>
                      {prefsCompras.presupuestoMaxCompra ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="despensa-mono tabular-nums">
                            Tope {formatRD(prefsCompras.presupuestoMaxCompra)}
                          </span>
                        </>
                      ) : null}
                    </>
                  )}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setContextoMovilAbierto((v) => !v)}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--paper)] px-3 py-1.5 text-xs font-medium text-[var(--ink)] lg:hidden cursor-pointer"
            >
              <span>{esSofia ? "Agenda" : esAbogado ? "Expediente" : "Contexto"}</span>
              {contextoMovilAbierto ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>
          </div>

          {/* Contexto colapsable solo en móvil */}
          {contextoMovilAbierto && (
            <div className="border-b border-[var(--line-soft)] bg-[var(--paper)] p-4 lg:hidden">
              {esSofia ? (
                <div className="grid grid-cols-1 gap-3 text-xs">
                  <div className="rounded-lg border border-[var(--line)] bg-[var(--card)] p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--ink)]">
                        <Bell size={12} className="text-emerald-600" />
                        Tarea: Reporte de ingreso neto
                      </span>
                      <span className="despensa-mono text-[10.5px] text-[var(--ink-soft)]">
                        Días {infoIngresoQuincenaActual.dias.join(" y ")}
                      </span>
                    </div>
                    <div className="mt-1 text-[11px] text-[var(--ink-soft)]">
                      {infoIngresoQuincenaActual.etiqueta}
                    </div>
                    {infoIngresoQuincenaActual.reporteActual ? (
                      <button
                        type="button"
                        onClick={() => abrirModalReporteIngreso(infoIngresoQuincenaActual.reporteActual)}
                        className="mt-2 flex w-full items-center justify-between gap-2 rounded-md border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-2 text-left text-[11.5px] font-semibold text-emerald-700 cursor-pointer"
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <Lock size={12} />
                          Bloqueado · RD${" "}
                          {(Number(infoIngresoQuincenaActual.reporteActual.montoNeto) || 0).toLocaleString("es-DO", {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}
                        </span>
                        <span className="text-[10.5px] underline">Ver</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => abrirModalReporteIngreso(null)}
                        className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-md border-0 bg-emerald-600 px-3 py-2 text-[11.5px] font-semibold text-white cursor-pointer"
                      >
                        <Wallet size={12} />
                        Reportar ingreso de esta quincena
                      </button>
                    )}
                  </div>

                  <div>
                    <div className="font-semibold text-[var(--ink)]">
                      Próximas fechas y vencimientos
                    </div>
                    {proximosCobros.length === 0 && vencimientosProximos.length === 0 ? (
                      <div className="mt-1 text-[var(--ink-soft)]">
                        Sin fechas urgentes registradas.
                      </div>
                    ) : (
                      <div className="mt-1.5 flex flex-col gap-1.5">
                        {proximosCobros.slice(0, 2).map((c) => (
                          <div
                            key={c.id}
                            className="flex items-center justify-between gap-2 py-0.5"
                          >
                            <span className="truncate font-medium text-[var(--ink)]">
                              {c.titulo}
                            </span>
                            <span className="despensa-mono shrink-0 text-[11px] text-[var(--blue)]">
                              {textoCuentaRegresiva(c.dias)} · {formatearFechaCorta(c.fecha)}
                            </span>
                          </div>
                        ))}
                        {vencimientosProximos.slice(0, 3).map((v) => (
                          <div
                            key={v.id}
                            className="flex items-center justify-between gap-2 py-0.5"
                          >
                            <span className="truncate text-[var(--ink)]">{v.titulo}</span>
                            <span className="despensa-mono shrink-0 text-[11px] text-[var(--ink-soft)]">
                              {textoCuentaRegresiva(v.dias)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ) : esAbogado ? (
                <div className="grid grid-cols-1 gap-3 text-xs">
                  <div>
                    <div className="font-semibold text-[var(--ink)]">
                      Renovaciones y trámites ({renovacionesLegales.length})
                    </div>
                    {renovacionesLegales.length === 0 ? (
                      <div className="mt-1 text-[var(--ink-soft)]">
                        Sin trámites o renovaciones activas registradas.
                      </div>
                    ) : (
                      <div className="mt-1.5 flex flex-col gap-1.5">
                        {renovacionesLegales.slice(0, 4).map((r) => (
                          <div
                            key={r.id}
                            className="flex items-center justify-between gap-2 py-0.5"
                          >
                            <span className="truncate font-medium text-[var(--ink)]">
                              {r.titulo}
                            </span>
                            <span
                              className="despensa-mono shrink-0 text-[11px]"
                              style={{
                                color:
                                  r.dias != null && r.dias <= 7
                                    ? "var(--stamp)"
                                    : "#7C3AED",
                              }}
                            >
                              {r.dias != null
                                ? textoCuentaRegresiva(r.dias)
                                : r.fechaLimite
                                ? formatearFechaCorta(r.fechaLimite)
                                : r.estado}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-lg border border-[var(--line)] bg-[var(--card)] p-2.5">
                      <div className="text-[11px] text-[var(--ink-soft)]">Contratos activos</div>
                      <div className="despensa-mono mt-0.5 text-sm font-bold text-[var(--ink)]">
                        {contratosActivosLegales.length}
                      </div>
                    </div>
                    <div className="rounded-lg border border-[var(--line)] bg-[var(--card)] p-2.5">
                      <div className="text-[11px] text-[var(--ink-soft)]">Seguros vigentes</div>
                      <div className="despensa-mono mt-0.5 text-sm font-bold text-[var(--ink)]">
                        {segurosActivosLegales.length}
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 text-xs">
                  <div>
                    <div className="font-semibold text-[var(--ink)]">
                      Productos por reabastecer ({sugerenciasRecompra.length})
                    </div>
                    {sugerenciasRecompra.length === 0 ? (
                      <div className="mt-1 text-[var(--ink-soft)]">
                        No hay productos atrasados en este momento.
                      </div>
                    ) : (
                      <div className="mt-1.5 flex flex-col gap-1.5">
                        {sugerenciasRecompra.slice(0, 4).map((s) => (
                          <div
                            key={s.productId}
                            className="flex items-center justify-between gap-2 py-1"
                          >
                            <span className="truncate text-[var(--ink)]">
                              {s.productName}
                            </span>
                            <span className="despensa-mono shrink-0 text-[11px] text-[var(--ink-soft)]">
                              hace {s.diasDesdeUltima}d
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Área de conversación o estado inicial */}
          <div className="flex min-h-[380px] flex-col gap-4 p-4 sm:p-5">
            {mensajesActivos.length === 0 ? (
              <div className="flex flex-col gap-5 py-2">
                <div>
                  <h3 className="m-0 text-sm font-semibold text-[var(--ink)]">
                    {esSofia
                      ? "Pídele a Sofía que organice tu agenda, tus días de cobro o tus recordatorios"
                      : esAbogado
                      ? "Consulta al Lic. Ricardo sobre leyes, derechos y trámites en República Dominicana"
                      : "Elige una misión rápida o dile a Mateo qué necesitas comprar"}
                  </h3>
                  <p className="m-0 mt-1 text-xs leading-relaxed text-[var(--ink-soft)]">
                    {esSofia
                      ? `Sofía revisa tus días de cobro, ${eventosCalendarioProximos.length} evento(s) del calendario, ${vencimientosProximos.length} vencimiento(s) próximos y ${controlesSaludProximos.length} control(es) de salud para darte claridad y agendar recordatorios en un clic.`
                      : esAbogado
                      ? `El Lic. Ricardo revisa tus ${renovacionesLegales.length} renovación(es), ${contratosActivosLegales.length} contrato(s) y ${segurosActivosLegales.length} póliza(s) junto con la legislación vigente de República Dominicana (Ley 63-17, DGII, ProUsuario, Ley 358-05 y Código de Trabajo). Orientación informativa en la app.`
                      : `Mateo revisa tu catálogo (${products.length} productos), tu orden activa, tu presupuesto del mes y los precios vigentes de Supermercados Bravo antes de proponer acciones aplicables con un clic.`}
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {empleadoActual.misiones.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      disabled={enviandoActivo}
                      onClick={() => {
                        if (m.accionDirecta === "reportar-ingreso-quincena") {
                          abrirModalReporteIngreso(null);
                          return;
                        }
                        if (esSofia) {
                          enviarConsultaSofia(m.prompt);
                        } else if (esAbogado) {
                          enviarConsultaAbogado(m.prompt);
                        } else {
                          enviarConsultaMateo(m.prompt);
                        }
                      }}
                      className="flex min-h-[56px] flex-col items-start justify-center rounded-lg border border-[var(--line)] bg-[var(--paper)] px-3.5 py-2.5 text-left transition-colors hover:border-[var(--ink-soft)] cursor-pointer disabled:opacity-60"
                    >
                      <span className="text-[13px] font-semibold text-[var(--ink)]">
                        {m.titulo}
                      </span>
                      <span className="mt-0.5 text-[11.5px] text-[var(--ink-soft)]">
                        {m.subtitulo}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-5">
                {mensajesActivos.map((m) => {
                  if (m.role === "user") {
                    return (
                      <div key={m.id} className="flex justify-end">
                        <div
                          className="max-w-[85%] rounded-xl px-4 py-2.5 text-[13.5px] leading-relaxed text-white sm:max-w-[75%]"
                          style={{ background: acentoActual }}
                        >
                          {m.texto}
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={m.id}
                      className="flex flex-col gap-3 border-b border-[var(--line-soft)] pb-5 last:border-b-0 last:pb-0"
                    >
                      <div className="flex items-center gap-2">
                        <EmpleadoAvatar
                          agente={empleadoActual}
                          size={26}
                          ringColor={acentoActual}
                        />
                        <span
                          className="text-xs font-semibold"
                          style={{ color: acentoActual }}
                        >
                          {empleadoActual.nombre}
                        </span>
                      </div>

                      <TextoFormateado texto={m.texto} />

                      {/* Alertas puntuales */}
                      {Array.isArray(m.alertas) && m.alertas.length > 0 && (
                        <div className="flex flex-col gap-1.5 rounded-lg border border-[var(--amber)] bg-[var(--amber-bg)] px-3.5 py-2.5">
                          {m.alertas.map((alerta, i) => (
                            <div
                              key={i}
                              className="flex items-start gap-2 text-xs text-[var(--ink)]"
                            >
                              <AlertTriangle
                                size={14}
                                className="mt-0.5 shrink-0 text-[var(--amber)]"
                              />
                              <span>{alerta}</span>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Agenda cronológica sugerida por Sofía */}
                      {Array.isArray(m.agendaSugerida) && m.agendaSugerida.length > 0 && (
                        <div className="overflow-x-auto rounded-lg border border-[var(--line)]">
                          <table className="w-full border-collapse text-left text-xs">
                            <thead>
                              <tr className="border-b border-[var(--line)] bg-[var(--paper)] text-[11px] font-semibold text-[var(--ink-soft)]">
                                <th className="px-3 py-2">Fecha</th>
                                <th className="px-3 py-2">Compromiso</th>
                                <th className="px-3 py-2 text-right">Área</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[var(--line-soft)]">
                              {m.agendaSugerida.map((item, idx) => (
                                <tr key={idx}>
                                  <td className="despensa-mono whitespace-nowrap px-3 py-2 text-[var(--ink-soft)] tabular-nums">
                                    {formatearFechaCorta(item.fecha)}
                                    {item.hora ? ` · ${item.hora}` : ""}
                                  </td>
                                  <td className="px-3 py-2">
                                    <div className="font-medium text-[var(--ink)]">
                                      {item.titulo}
                                    </div>
                                    {item.detalle && (
                                      <div className="mt-0.5 text-[11px] text-[var(--ink-soft)]">
                                        {item.detalle}
                                      </div>
                                    )}
                                  </td>
                                  <td className="whitespace-nowrap px-3 py-2 text-right text-[11px] font-medium text-[var(--ink-soft)]">
                                    {item.categoria}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}

                      {/* Tabla comparativa Bravo (Mateo) */}
                      {Array.isArray(m.comparativaBravo) &&
                        m.comparativaBravo.length > 0 && (
                          <div className="overflow-x-auto rounded-lg border border-[var(--line)]">
                            <table className="w-full border-collapse text-left text-xs">
                              <thead>
                                <tr className="border-b border-[var(--line)] bg-[var(--paper)] text-[11px] font-semibold text-[var(--ink-soft)]">
                                  <th className="px-3 py-2">Producto</th>
                                  <th className="px-3 py-2 text-right">Tu precio</th>
                                  <th className="px-3 py-2 text-right">Bravo hoy</th>
                                  <th className="px-3 py-2 text-right">Diferencia</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-[var(--line-soft)]">
                                {m.comparativaBravo.map((c, idx) => {
                                  const dif = Number(c.diferencia) || 0;
                                  return (
                                    <tr key={idx}>
                                      <td className="px-3 py-2">
                                        <div className="font-medium text-[var(--ink)]">
                                          {c.producto}
                                        </div>
                                        {c.nombreBravo &&
                                          c.nombreBravo !== c.producto && (
                                            <div className="text-[11px] text-[var(--ink-soft)]">
                                              {c.nombreBravo}
                                            </div>
                                          )}
                                      </td>
                                      <td className="despensa-mono px-3 py-2 text-right tabular-nums text-[var(--ink-soft)]">
                                        {formatRD(c.precioActual)}
                                      </td>
                                      <td className="despensa-mono px-3 py-2 text-right font-semibold tabular-nums text-[var(--ink)]">
                                        {formatRD(c.precioBravo)}
                                      </td>
                                      <td
                                        className={`despensa-mono px-3 py-2 text-right font-semibold tabular-nums ${
                                          dif < 0
                                            ? "text-[var(--sage)]"
                                            : dif > 0
                                            ? "text-[var(--stamp)]"
                                            : "text-[var(--ink-soft)]"
                                        }`}
                                      >
                                        {dif < 0
                                          ? `-${formatRD(Math.abs(dif))}`
                                          : dif > 0
                                          ? `+${formatRD(dif)}`
                                          : "Igual"}
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        )}

                      {/* Base legal citada por Lic. Ricardo */}
                      {Array.isArray(m.referenciasLegales) && m.referenciasLegales.length > 0 && (
                        <div className="flex flex-col gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--paper)] p-3">
                          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--ink-soft)]">
                            <Scale size={12} style={{ color: agenteAbogado.colorAcento }} />
                            <span>Base legal y normativa en República Dominicana</span>
                          </div>
                          <div className="flex flex-col divide-y divide-[var(--line-soft)]">
                            {m.referenciasLegales.map((ref, idx) => (
                              <div key={idx} className="py-1.5 first:pt-0.5 last:pb-0 text-xs">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-semibold text-[var(--ink)]">{ref.norma}</span>
                                  {ref.institucion && (
                                    <span className="text-[11px] text-[var(--ink-soft)]">
                                      · {ref.institucion}
                                    </span>
                                  )}
                                </div>
                                {ref.resumen && (
                                  <div className="mt-0.5 text-[11.5px] text-[var(--ink-soft)]">
                                    {ref.resumen}
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Fuentes web verificadas (Google Search) */}
                      {Array.isArray(m.fuentesWeb) && m.fuentesWeb.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {m.fuentesWeb.map((f, idx) => {
                            const safeHref = normalizarUrlExterna(f?.url);
                            if (!safeHref) return null;
                            const dom = etiquetaDominioUrl(safeHref);
                            return (
                              <a
                                key={`${safeHref}-${idx}`}
                                href={safeHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-md border border-[var(--line)] bg-[var(--paper)] px-2.5 py-1 text-[11px] font-medium text-[var(--ink-soft)] no-underline hover:text-[var(--ink)]"
                              >
                                <ExternalLink size={11} />
                                <span className="max-w-[200px] truncate">{f.titulo || dom}</span>
                              </a>
                            );
                          })}
                        </div>
                      )}

                      {/* Acciones ejecutables */}
                      {Array.isArray(m.acciones) && m.acciones.length > 0 && (
                        <div className="flex flex-col gap-2.5 pt-1">
                          <div className="text-[11px] font-semibold text-[var(--ink-soft)]">
                            Acciones propuestas
                          </div>
                          {m.acciones.map((acc) => {
                            const aplicada = accionesAplicadas[acc.id];
                            const ejecutando = accionEjecutandoId === acc.id;
                            const totalAccItems = (acc.items || []).reduce(
                              (s, it) =>
                                s +
                                (Number(it.precioUnitario) || 0) *
                                  Math.max(1, Number(it.cantidad) || 1),
                              0
                            );
                            return (
                              <div
                                key={acc.id}
                                className="rounded-lg border border-[var(--line)] bg-[var(--paper)] p-3.5"
                              >
                                <div className="flex flex-wrap items-start justify-between gap-3">
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-2 text-[13px] font-semibold text-[var(--ink)]">
                                      <span style={{ color: acentoActual }}>
                                        <IconoAccion tipo={acc.tipo} />
                                      </span>
                                      <span>{acc.titulo}</span>
                                    </div>
                                    {acc.descripcion && (
                                      <p className="m-0 mt-1 text-xs text-[var(--ink-soft)]">
                                        {acc.descripcion}
                                      </p>
                                    )}
                                  </div>

                                  <button
                                    type="button"
                                    disabled={Boolean(aplicada) || Boolean(accionEjecutandoId)}
                                    onClick={() => ejecutarAccion(acc)}
                                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border-0 px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-opacity disabled:opacity-60"
                                    style={{
                                      background: aplicada
                                        ? empleadoActual.colorFondo
                                        : acentoActual,
                                      color: aplicada ? acentoActual : "#fff",
                                      cursor: aplicada ? "default" : "pointer",
                                    }}
                                  >
                                    {ejecutando ? (
                                      <>
                                        <Loader2 size={14} className="animate-spin" />
                                        <span>Aplicando…</span>
                                      </>
                                    ) : aplicada ? (
                                      <>
                                        <Check size={14} />
                                        <span>Aplicado</span>
                                      </>
                                    ) : (
                                      <span>{etiquetaTipoAccion(acc.tipo)}</span>
                                    )}
                                  </button>
                                </div>

                                {/* Vista previa de ítems de la orden */}
                                {Array.isArray(acc.items) && acc.items.length > 0 && (
                                  <div className="mt-3 border-t border-[var(--line-soft)] pt-2.5">
                                    <div className="flex flex-col gap-1">
                                      {acc.items.map((it, idx) => (
                                        <div
                                          key={idx}
                                          className="flex items-center justify-between gap-2 text-xs"
                                        >
                                          <span className="truncate text-[var(--ink)]">
                                            <span className="despensa-mono font-semibold text-[var(--ink-soft)]">
                                              {it.cantidad}×
                                            </span>{" "}
                                            {it.productName}
                                          </span>
                                          <span className="despensa-mono shrink-0 tabular-nums text-[var(--ink-soft)]">
                                            {it.precioUnitario > 0
                                              ? formatRD(
                                                  it.precioUnitario *
                                                    Math.max(1, it.cantidad || 1)
                                                )
                                              : "—"}
                                          </span>
                                        </div>
                                      ))}
                                    </div>
                                    {totalAccItems > 0 && (
                                      <div className="mt-2 flex items-center justify-between border-t border-[var(--line-soft)] pt-1.5 text-xs font-semibold text-[var(--ink)]">
                                        <span>Subtotal estimado</span>
                                        <span className="despensa-mono tabular-nums">
                                          {formatRD(totalAccItems)}
                                        </span>
                                      </div>
                                    )}
                                  </div>
                                )}

                                {/* Vista previa de actualizaciones de precio */}
                                {Array.isArray(acc.actualizacionesPrecio) &&
                                  acc.actualizacionesPrecio.length > 0 && (
                                    <div className="mt-3 flex flex-col gap-1 border-t border-[var(--line-soft)] pt-2.5">
                                      {acc.actualizacionesPrecio.map((u, idx) => (
                                        <div
                                          key={idx}
                                          className="flex items-center justify-between gap-2 text-xs"
                                        >
                                          <span className="truncate text-[var(--ink)]">
                                            {u.productName}
                                          </span>
                                          <span className="despensa-mono shrink-0 tabular-nums text-[var(--ink-soft)]">
                                            {formatRD(u.precioAnterior)} →{" "}
                                            <strong className="text-[var(--ink)]">
                                              {formatRD(u.precioNuevo)}
                                            </strong>
                                          </span>
                                        </div>
                                      ))}
                                    </div>
                                  )}

                                {/* Vista previa del evento de calendario */}
                                {acc.evento && (
                                  <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-[var(--line-soft)] pt-2 text-xs text-[var(--ink-soft)]">
                                    <span className="font-medium text-[var(--ink)]">
                                      {acc.evento.titulo}
                                    </span>
                                    <span aria-hidden="true">·</span>
                                    <span className="despensa-mono">
                                      {formatearFechaCorta(acc.evento.fecha)} {acc.evento.hora}
                                    </span>
                                    {acc.evento.tipo && (
                                      <>
                                        <span aria-hidden="true">·</span>
                                        <span>{acc.evento.tipo}</span>
                                      </>
                                    )}
                                    {acc.evento.proveedorNombre && (
                                      <>
                                        <span aria-hidden="true">·</span>
                                        <span>{acc.evento.proveedorNombre}</span>
                                      </>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                      {m.notaLegal && (
                        <div className="text-[11px] leading-relaxed text-[var(--ink-soft)]">
                          {m.notaLegal}
                        </div>
                      )}
                    </div>
                  );
                })}

                {enviandoActivo && (
                  <div className="flex items-center gap-2.5 py-2 text-xs text-[var(--ink-soft)]">
                    <EmpleadoAvatar
                      agente={empleadoActual}
                      size={24}
                      ringColor={acentoActual}
                    />
                    <Loader2
                      size={14}
                      className="animate-spin"
                      style={{ color: acentoActual }}
                    />
                    <span>
                      {esSofia
                        ? "Sofía está revisando tu calendario, días de cobro y vencimientos…"
                        : esAbogado
                        ? "Lic. Ricardo está consultando la legislación dominicana vigente y tus trámites…"
                        : "Mateo está analizando tu catálogo, presupuesto y precios actuales de Bravo…"}
                    </span>
                  </div>
                )}
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Error real propagado desde el servidor */}
          {errorMsg && (
            <div className="mx-4 mb-3 flex items-center justify-between gap-2 rounded-lg border border-[var(--stamp)] bg-[var(--stamp-bg)] px-3.5 py-2.5 text-xs text-[var(--stamp)] sm:mx-5">
              <div className="flex items-center gap-2">
                <AlertTriangle size={14} className="shrink-0" />
                <span>{errorMsg}</span>
              </div>
              <button
                type="button"
                onClick={() => setErrorMsg("")}
                aria-label="Cerrar error"
                className="border-0 bg-transparent p-0.5 text-[var(--stamp)] cursor-pointer"
              >
                <X size={14} />
              </button>
            </div>
          )}

          {/* Barra de entrada del agente activo */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (esSofia) {
                enviarConsultaSofia();
              } else if (esAbogado) {
                enviarConsultaAbogado();
              } else {
                enviarConsultaMateo();
              }
            }}
            className="border-t border-[var(--line-soft)] p-3 sm:p-4"
          >
            {mensajesActivos.length > 0 && (
              <div className="mb-2.5 flex gap-1.5 overflow-x-auto pb-1">
                {empleadoActual.misiones.slice(0, 4).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    disabled={enviandoActivo}
                    onClick={() => {
                      if (m.accionDirecta === "reportar-ingreso-quincena") {
                        abrirModalReporteIngreso(null);
                        return;
                      }
                      if (esSofia) {
                        enviarConsultaSofia(m.prompt);
                      } else if (esAbogado) {
                        enviarConsultaAbogado(m.prompt);
                      } else {
                        enviarConsultaMateo(m.prompt);
                      }
                    }}
                    className="min-h-[32px] shrink-0 rounded-md border border-[var(--line)] bg-[var(--paper)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--ink-soft)] hover:text-[var(--ink)] whitespace-nowrap cursor-pointer disabled:opacity-50"
                  >
                    {m.titulo}
                  </button>
                ))}
              </div>
            )}

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={esSofia ? inputAp : esAbogado ? inputAbogado : inputCompras}
                disabled={enviandoActivo}
                onChange={(e) =>
                  esSofia
                    ? setInputAp(e.target.value)
                    : esAbogado
                    ? setInputAbogado(e.target.value)
                    : setInputCompras(e.target.value)
                }
                placeholder={
                  esSofia
                    ? "Ej. Recuérdame pagar la tarjeta 2 días antes del cobro o dime qué vence esta semana…"
                    : esAbogado
                    ? "Ej. ¿Qué dice la Ley 63-17 sobre el marbete en la DGII o cómo reclamo ante ProUsuario?…"
                    : "Ej. Ármame una orden de RD$ 6,500 con lo urgente o compara precios en Bravo…"
                }
                className="min-h-[44px] flex-1 rounded-lg border border-[var(--line)] bg-[var(--paper)] px-3.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-soft)] focus:outline-none"
              />
              <button
                type="submit"
                disabled={
                  enviandoActivo ||
                  !(esSofia
                    ? inputAp.trim()
                    : esAbogado
                    ? inputAbogado.trim()
                    : inputCompras.trim())
                }
                aria-label={`Enviar mensaje a ${empleadoActual.nombreCorto}`}
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 rounded-lg border-0 px-4 text-sm font-semibold text-white cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                style={{ background: acentoActual }}
              >
                {enviandoActivo ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (
                  <Send size={15} />
                )}
                <span className="hidden sm:inline">Enviar</span>
              </button>
            </div>
          </form>
        </section>

        {/* Columna derecha en escritorio: Contexto vivo del empleado activo */}
        <aside className="hidden flex-col gap-4 lg:flex">
          {esSofia ? (
            <>
              {/* Tarea asignada a Sofía: Notificación en días de cobro para reportar ingreso neto */}
              <div className="rounded-xl border border-emerald-500/35 bg-[var(--card)] p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="m-0 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ink)]">
                    <Bell size={13} className="text-emerald-600" />
                    <span>Tarea asignada</span>
                  </h3>
                  <span className="despensa-mono text-[10.5px] font-semibold text-emerald-600">
                    Días {infoIngresoQuincenaActual.dias.join(" y ")}
                  </span>
                </div>

                <p className="m-0 mt-1.5 text-[11.5px] leading-relaxed text-[var(--ink-soft)]">
                  Sofía te avisa cada día de cobro para reportar tu ingreso neto de la quincena. Se
                  aplica al presupuesto y queda bloqueado de forma definitiva.
                </p>

                <div className="mt-3 rounded-lg border border-[var(--line-soft)] bg-[var(--paper)] p-2.5">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-semibold text-[var(--ink)]">
                      {infoIngresoQuincenaActual.etiqueta}
                    </span>
                    {infoIngresoQuincenaActual.reporteActual ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-emerald-600">
                        <Lock size={11} />
                        Bloqueado
                      </span>
                    ) : (
                      <span className="font-semibold text-amber-600">Pendiente</span>
                    )}
                  </div>

                  {infoIngresoQuincenaActual.reporteActual ? (
                    <button
                      type="button"
                      onClick={() => abrirModalReporteIngreso(infoIngresoQuincenaActual.reporteActual)}
                      className="mt-2 flex w-full items-center justify-between gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-2 text-left text-xs font-bold text-emerald-700 cursor-pointer"
                    >
                      <span className="despensa-mono">
                        RD${" "}
                        {(Number(infoIngresoQuincenaActual.reporteActual.montoNeto) || 0).toLocaleString(
                          "es-DO",
                          { minimumFractionDigits: 2, maximumFractionDigits: 2 }
                        )}
                      </span>
                      <span className="text-[11px] font-semibold underline">Ver detalle</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => abrirModalReporteIngreso(null)}
                      className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-md border-0 bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:opacity-95 cursor-pointer"
                    >
                      <Wallet size={13} />
                      <span>Reportar ingreso neto</span>
                    </button>
                  )}
                </div>

                {infoIngresoQuincenaActual.recientes.length > 0 && (
                  <div className="mt-3 border-t border-[var(--line-soft)] pt-2.5">
                    <div className="text-[10.5px] font-semibold uppercase tracking-wide text-[var(--ink-soft)]">
                      Quincenas reportadas
                    </div>
                    <div className="mt-1.5 flex flex-col divide-y divide-[var(--line-soft)]">
                      {infoIngresoQuincenaActual.recientes.map((rep) => {
                        const mesNom = MESES_NOMBRES_INGRESO[(Number(rep.month) || 1) - 1] || "";
                        return (
                          <button
                            key={rep.id || rep.periodoKey}
                            type="button"
                            onClick={() => abrirModalReporteIngreso(rep)}
                            className="flex items-center justify-between gap-2 border-0 bg-transparent py-1.5 text-left text-[11.5px] cursor-pointer hover:opacity-80"
                          >
                            <span className="inline-flex items-center gap-1 text-[var(--ink)]">
                              <Lock size={10.5} className="text-emerald-600 shrink-0" />
                              <span>
                                {mesNom.slice(0, 3)} {rep.year} · {rep.quincena}
                              </span>
                            </span>
                            <span className="despensa-mono font-semibold text-emerald-700 tabular-nums">
                              RD${" "}
                              {(Number(rep.montoNeto) || 0).toLocaleString("es-DO", {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2,
                              })}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Próximos días de cobro */}
              <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="m-0 text-xs font-semibold text-[var(--ink)]">
                    Días de cobro
                  </h3>
                  <button
                    type="button"
                    onClick={() => onNavigate && onNavigate("calendario")}
                    className="inline-flex items-center gap-1 border-0 bg-transparent p-0 text-xs font-medium text-[var(--blue)] cursor-pointer whitespace-nowrap"
                  >
                    <span>Calendario</span>
                    <ArrowUpRight size={13} />
                  </button>
                </div>

                {proximosCobros.length === 0 ? (
                  <p className="m-0 mt-2 text-xs text-[var(--ink-soft)]">
                    No tienes días de cobro configurados aún.
                  </p>
                ) : (
                  <div className="mt-2.5 flex flex-col divide-y divide-[var(--line-soft)]">
                    {proximosCobros.map((c) => (
                      <div
                        key={c.id}
                        className="flex items-center justify-between gap-2 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-[var(--ink)]">{c.titulo}</div>
                          <div className="despensa-mono text-[11px] text-[var(--ink-soft)]">
                            {formatearFechaCorta(c.fecha)}
                          </div>
                        </div>
                        <span
                          className="despensa-mono shrink-0 text-[11.5px] font-semibold tabular-nums"
                          style={{
                            color: c.dias <= 2 ? "var(--blue)" : "var(--ink-soft)",
                          }}
                        >
                          {textoCuentaRegresiva(c.dias)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Próximos eventos de agenda */}
              <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="m-0 text-xs font-semibold text-[var(--ink)]">
                    Próximos eventos ({eventosCalendarioProximos.length})
                  </h3>
                  <CalendarDays size={14} className="text-[var(--ink-soft)]" />
                </div>

                {eventosCalendarioProximos.length === 0 ? (
                  <p className="m-0 mt-2 text-xs text-[var(--ink-soft)]">
                    Tu calendario está libre. Pídele a Sofía que agende cualquier recordatorio.
                  </p>
                ) : (
                  <div className="mt-2.5 flex flex-col divide-y divide-[var(--line-soft)]">
                    {eventosCalendarioProximos.slice(0, 5).map((ev) => (
                      <div
                        key={ev.id}
                        className="flex items-center justify-between gap-2 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-medium text-[var(--ink)]">
                            {ev.titulo}
                          </div>
                          <div className="text-[11px] text-[var(--ink-soft)]">
                            {formatearFechaCorta(ev.fecha)}
                            {ev.hora ? ` · ${ev.hora}` : ""}
                          </div>
                        </div>
                        <span className="despensa-mono shrink-0 text-[11px] text-[var(--ink-soft)] tabular-nums">
                          {textoCuentaRegresiva(ev.dias)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Próximos vencimientos */}
              <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="m-0 text-xs font-semibold text-[var(--ink)]">
                    Vencimientos cercanos ({vencimientosProximos.length})
                  </h3>
                  <Clock size={14} className="text-[var(--ink-soft)]" />
                </div>

                {vencimientosProximos.length === 0 ? (
                  <p className="m-0 mt-2 text-xs text-[var(--ink-soft)]">
                    Sin pagos o renovaciones en los próximos 30 días.
                  </p>
                ) : (
                  <div className="mt-2.5 flex flex-col divide-y divide-[var(--line-soft)]">
                    {vencimientosProximos.slice(0, 6).map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => onNavigate && onNavigate(v.tab)}
                        className="flex items-center justify-between gap-2 border-0 bg-transparent py-2 text-left text-xs cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-medium text-[var(--ink)]">
                            {v.titulo}
                          </div>
                          <div className="text-[11px] text-[var(--ink-soft)]">
                            {v.categoria} · {formatearFechaCorta(v.fecha)}
                          </div>
                        </div>
                        <span
                          className="despensa-mono shrink-0 text-[11px] font-semibold tabular-nums"
                          style={{
                            color:
                              v.dias <= 1
                                ? "var(--stamp)"
                                : v.dias <= 5
                                ? "var(--amber)"
                                : "var(--ink-soft)",
                          }}
                        >
                          {textoCuentaRegresiva(v.dias)}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Accesos rápidos de agenda */}
              <div className="flex flex-col gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--card)] p-3">
                <button
                  type="button"
                  onClick={() => onNavigate && onNavigate("checklist-pagos")}
                  className="flex min-h-[38px] items-center justify-between rounded-lg border-0 bg-transparent px-2.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--paper)] cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <ClipboardCheck size={14} className="text-[var(--blue)]" />
                    Checklist de pagos
                  </span>
                  <ArrowUpRight size={13} className="text-[var(--ink-soft)]" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate && onNavigate("notificaciones")}
                  className="flex min-h-[38px] items-center justify-between rounded-lg border-0 bg-transparent px-2.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--paper)] cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Bell size={14} className="text-[var(--blue)]" />
                    Ver avisos y alertas
                  </span>
                  <ArrowUpRight size={13} className="text-[var(--ink-soft)]" />
                </button>
              </div>
            </>
          ) : esAbogado ? (
            <>
              {/* Expediente de renovaciones y trámites (Lic. Ricardo) */}
              <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="m-0 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ink)]">
                    <Scale size={13} style={{ color: agenteAbogado.colorAcento }} />
                    <span>Trámites y renovaciones ({renovacionesLegales.length})</span>
                  </h3>
                  <button
                    type="button"
                    onClick={() => onNavigate && onNavigate("renovaciones")}
                    className="inline-flex items-center gap-1 border-0 bg-transparent p-0 text-xs font-medium cursor-pointer whitespace-nowrap"
                    style={{ color: agenteAbogado.colorAcento }}
                  >
                    <span>Abrir</span>
                    <ArrowUpRight size={13} />
                  </button>
                </div>

                {renovacionesLegales.length === 0 ? (
                  <p className="m-0 mt-2 text-xs text-[var(--ink-soft)]">
                    No tienes renovaciones pendientes. Registra tu marbete, licencia o póliza en Renovaciones para recibir avisos legales a tiempo.
                  </p>
                ) : (
                  <div className="mt-2.5 flex flex-col divide-y divide-[var(--line-soft)]">
                    {renovacionesLegales.slice(0, 6).map((r) => (
                      <div key={r.id} className="flex items-center justify-between gap-2 py-2 text-xs">
                        <div className="min-w-0">
                          <div className="truncate font-medium text-[var(--ink)]">{r.nombre}</div>
                          <div className="truncate text-[11px] text-[var(--ink-soft)]">
                            {[r.entidadName || r.tipo, r.fechaRef ? formatearFechaCorta(r.fechaRef) : ""].filter(Boolean).join(" · ")}
                          </div>
                        </div>
                        {r.dias != null && (
                          <span
                            className="despensa-mono shrink-0 text-[11px] font-semibold"
                            style={{ color: r.dias <= 7 ? "var(--stamp)" : r.dias <= 20 ? "var(--amber)" : "var(--ink-soft)" }}
                          >
                            {textoCuentaRegresiva(r.dias)}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Notificaciones personales asignadas al Lic. Ricardo */}
              <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="m-0 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ink)]">
                    <Bell size={13} style={{ color: agenteAbogado.colorAcento }} />
                    <span>Notificaciones personales</span>
                  </h3>
                  <span className="text-[10.5px] font-semibold" style={{ color: agenteAbogado.colorAcento }}>
                    Activas
                  </span>
                </div>
                <p className="m-0 mt-1.5 text-[11.5px] leading-relaxed text-[var(--ink-soft)]">
                  El Lic. Ricardo vigila tus renovaciones (marbete, DGII, licencias), contratos por vencer y te envía un aviso legal dominicano diario en tu bandeja de notificaciones.
                </p>
              </div>

              {/* Accesos directos legales */}
              <div className="flex flex-col gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--card)] p-3">
                <button
                  type="button"
                  onClick={() => onNavigate && onNavigate("renovaciones")}
                  className="flex min-h-[38px] items-center justify-between rounded-lg border-0 bg-transparent px-2.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--paper)] cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <RefreshCw size={14} style={{ color: agenteAbogado.colorAcento }} />
                    Renovaciones y trámites
                  </span>
                  <ArrowUpRight size={13} className="text-[var(--ink-soft)]" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate && onNavigate("contratos")}
                  className="flex min-h-[38px] items-center justify-between rounded-lg border-0 bg-transparent px-2.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--paper)] cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <FileText size={14} style={{ color: agenteAbogado.colorAcento }} />
                    Contratos activos ({contratosActivosLegales.length})
                  </span>
                  <ArrowUpRight size={13} className="text-[var(--ink-soft)]" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate && onNavigate("seguros")}
                  className="flex min-h-[38px] items-center justify-between rounded-lg border-0 bg-transparent px-2.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--paper)] cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Shield size={14} style={{ color: agenteAbogado.colorAcento }} />
                    Seguros y pólizas ({segurosActivosLegales.length})
                  </span>
                  <ArrowUpRight size={13} className="text-[var(--ink-soft)]" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate && onNavigate("notificaciones")}
                  className="flex min-h-[38px] items-center justify-between rounded-lg border-0 bg-transparent px-2.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--paper)] cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Bell size={14} style={{ color: agenteAbogado.colorAcento }} />
                    Ver mis notificaciones
                  </span>
                  <ArrowUpRight size={13} className="text-[var(--ink-soft)]" />
                </button>
              </div>
            </>
          ) : (
            <>
              {/* Resumen de orden activa (Mateo) */}
              <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="m-0 text-xs font-semibold text-[var(--ink)]">
                    Orden de compra activa
                  </h3>
                  <button
                    type="button"
                    onClick={() =>
                      ordenActiva && onOpenOrdenChecklist
                        ? onOpenOrdenChecklist(ordenActiva.id)
                        : onNavigate && onNavigate("ordenes-compra")
                    }
                    className="inline-flex items-center gap-1 border-0 bg-transparent p-0 text-xs font-medium text-[var(--sage)] cursor-pointer whitespace-nowrap"
                  >
                    <span>Abrir</span>
                    <ArrowUpRight size={13} />
                  </button>
                </div>

                {!ordenActiva ? (
                  <p className="m-0 mt-2 text-xs text-[var(--ink-soft)]">
                    No tienes una orden abierta. Pídele a Mateo que arme una con lo que necesitas reponer.
                  </p>
                ) : (
                  <div className="mt-2.5">
                    <div className="flex items-baseline justify-between text-xs text-[var(--ink-soft)]">
                      <span className="despensa-mono font-semibold text-[var(--ink)]">
                        {ordenActiva.folio}
                      </span>
                      <span>{ordenActiva.estado}</span>
                    </div>

                    <div className="mt-2.5 flex max-h-[180px] flex-col divide-y divide-[var(--line-soft)] overflow-y-auto">
                      {(ordenActiva.items || []).slice(0, 8).map((it, idx) => (
                        <div
                          key={`${it.productId || it.productName}-${idx}`}
                          className="flex items-center justify-between gap-2 py-1.5 text-xs"
                        >
                          <span className="truncate text-[var(--ink)]">
                            <span className="despensa-mono text-[var(--ink-soft)]">
                              {it.cantidad || 1}×
                            </span>{" "}
                            {it.productName}
                          </span>
                          <span className="despensa-mono shrink-0 tabular-nums text-[var(--ink-soft)]">
                            {formatRD(
                              (Number(it.precioUnitario) || 0) *
                                Math.max(1, Number(it.cantidad) || 1)
                            )}
                          </span>
                        </div>
                      ))}
                      {(ordenActiva.items || []).length > 8 && (
                        <div className="pt-1.5 text-[11px] text-[var(--ink-soft)]">
                          + {(ordenActiva.items || []).length - 8} producto(s) más
                        </div>
                      )}
                    </div>

                    <div className="mt-2.5 flex items-center justify-between border-t border-[var(--line-soft)] pt-2.5 text-xs font-semibold text-[var(--ink)]">
                      <span>Total estimado</span>
                      <span className="despensa-mono tabular-nums">
                        {formatRD(totalOrdenActiva)}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Presupuesto de compras del mes */}
              <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-4">
                <div className="flex items-center justify-between text-xs">
                  <h3 className="m-0 font-semibold text-[var(--ink)]">
                    Presupuesto · {presupuestoCompras.mesActual}
                  </h3>
                  <TrendingDown size={14} className="text-[var(--ink-soft)]" />
                </div>

                {presupuestoCompras.presupuestoTotal > 0 ? (
                  <div className="mt-3">
                    <div className="flex items-baseline justify-between text-xs">
                      <span className="text-[var(--ink-soft)]">Gastado</span>
                      <span className="despensa-mono font-semibold tabular-nums text-[var(--ink)]">
                        {formatRD(presupuestoCompras.gastadoMes)} /{" "}
                        {formatRD(presupuestoCompras.presupuestoTotal)}
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--line-soft)]">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${porcentajePresupuesto}%`,
                          background:
                            porcentajePresupuesto >= 90
                              ? "var(--stamp)"
                              : porcentajePresupuesto >= 75
                              ? "var(--amber)"
                              : "var(--sage)",
                        }}
                      />
                    </div>
                    <div className="mt-2 flex items-center justify-between text-[11.5px] text-[var(--ink-soft)]">
                      <span>Disponible</span>
                      <span className="despensa-mono font-semibold tabular-nums text-[var(--sage)]">
                        {formatRD(presupuestoCompras.disponible)}
                      </span>
                    </div>
                  </div>
                ) : (
                  <p className="m-0 mt-2 text-xs text-[var(--ink-soft)]">
                    Llevas{" "}
                    <span className="despensa-mono font-semibold text-[var(--ink)]">
                      {formatRD(presupuestoCompras.gastadoMes)}
                    </span>{" "}
                    gastados este mes en alimentos y despensa.
                  </p>
                )}
              </div>

              {/* Reabastecimiento sugerido */}
              <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="m-0 text-xs font-semibold text-[var(--ink)]">
                    Por reabastecer ({sugerenciasRecompra.length})
                  </h3>
                  <Package size={14} className="text-[var(--ink-soft)]" />
                </div>

                {sugerenciasRecompra.length === 0 ? (
                  <p className="m-0 mt-2 text-xs text-[var(--ink-soft)]">
                    No hay productos vencidos según tu frecuencia de compra habitual.
                  </p>
                ) : (
                  <div className="mt-2.5 flex flex-col divide-y divide-[var(--line-soft)]">
                    {sugerenciasRecompra.slice(0, 6).map((s) => (
                      <div
                        key={s.productId}
                        className="flex items-center justify-between gap-2 py-2"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-xs font-medium text-[var(--ink)]">
                            {s.productName}
                          </div>
                          <div className="text-[11px] text-[var(--ink-soft)]">
                            cada ~{s.promedioDias}d · última hace {s.diasDesdeUltima}d
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={agregandoReabId === s.productId}
                          onClick={() => agregarReabastecimientoDirecto(s)}
                          title="Agregar a orden activa"
                          aria-label={`Agregar ${s.productName} a la orden`}
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[var(--line)] bg-[var(--paper)] text-[var(--ink)] hover:border-[var(--sage)] hover:text-[var(--sage)] cursor-pointer disabled:opacity-50"
                        >
                          {agregandoReabId === s.productId ? (
                            <Loader2 size={12} className="animate-spin" />
                          ) : (
                            <Plus size={13} />
                          )}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Accesos directos de compras */}
              <div className="flex flex-col gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--card)] p-3">
                <button
                  type="button"
                  onClick={() => onNavigate && onNavigate("escanear-factura")}
                  className="flex min-h-[38px] items-center justify-between rounded-lg border-0 bg-transparent px-2.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--paper)] cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Receipt size={14} className="text-[var(--sage)]" />
                    Escanear factura
                  </span>
                  <ArrowUpRight size={13} className="text-[var(--ink-soft)]" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate && onNavigate("catalogo")}
                  className="flex min-h-[38px] items-center justify-between rounded-lg border-0 bg-transparent px-2.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--paper)] cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Store size={14} className="text-[var(--sage)]" />
                    Ver catálogo ({products.length})
                  </span>
                  <ArrowUpRight size={13} className="text-[var(--ink-soft)]" />
                </button>
              </div>
            </>
          )}
        </aside>
      </div>

      <ModalReportarIngresoQuincena
        isOpen={modalIngresoAbierto}
        onClose={() => {
          setModalIngresoAbierto(false);
          setReporteInspeccion(null);
        }}
        periodo={
          reporteInspeccion
            ? {
                year: Number(reporteInspeccion.year),
                month: Number(reporteInspeccion.month),
                quincena: reporteInspeccion.quincena,
              }
            : infoIngresoQuincenaActual.periodo
        }
        fechaCobro={
          reporteInspeccion
            ? reporteInspeccion.fechaCobro || null
            : infoIngresoQuincenaActual.fechaCobro
        }
        montoEstimado={
          reporteInspeccion
            ? Number(reporteInspeccion.montoEstimadoPrevio) || 0
            : infoIngresoQuincenaActual.montoEstimado
        }
        reporteExistente={
          reporteInspeccion || infoIngresoQuincenaActual.reporteActual || null
        }
      />
    </div>
  );
}
