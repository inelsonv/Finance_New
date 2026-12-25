import React, { useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Plus, Trash2, X, Pencil, Check, Calendar, MapPin, Clock, ChevronLeft, ChevronRight, ChevronDown, ChevronUp, Wrench, Car, ArrowRight, Upload } from "lucide-react";
import { addEvento, deleteEvento, updateEventoEstado, updateEvento, addMovimiento, toggleHabitoRegistro, addHabito, updateHabito, deleteHabito, addMantenimiento, updateSaludControl } from "../lib/db";
import { calcularRachaHabito, periodoDeFecha } from "../lib/rachaHabito";
import { clasificarFecha } from "../lib/quincenaConfig";
import { confirm } from "../lib/confirm";
import { calcularSaldosCuentas, evaluarCuentasParaPago } from "../lib/cuentasSaldo";
import { esMicrocreditoPrestamo, pagadoDePrestamo, resolverCuotasPersonalizadasPendientes, tituloPrestamo } from "../lib/endeudamiento";
import { calcularResumenFuenteIngreso } from "../lib/presupuestoIngreso";
import {
  cargarTurnosSabados,
  guardarTurnosSabadosCSV,
  obtenerMapaTurnosSabados,
  resumirTurnosSabados,
  CSV_TURNOS_SABADOS_DEFAULT,
} from "../lib/turnosSabados";

import {
  IconoAgendaCompras,
  IconoAgendaCalendario,
  IconoAgendaViajes,
  IconoAgendaBanco,
  IconoAgendaCorazon,
  IconoAgendaRegalo,
  IconoAgendaSalud,
  IconoAgendaRecibo,
  IconoAgendaMaletin,
  IconoAgendaSol,
  IconoAgendaUsuarios,
  IconoAgendaTarjeta,
  IconoAgendaPastel,
  IconoAgendaBandera,
  IconoAgendaLlave,
  IconoAgendaUsuario,
  IconoAgendaListaTarea,
  IconoAgendaCheck,
  IconoAgendaDestello,
} from "./AgendaFlatIcons.jsx";

const TIPOS = [
  "Cita médica",
  "Mantenimiento de vehículo",
  "Vacaciones",
  "Cumpleaños",
  "Trabajo",
  "Personal",
  "Feriado",
  "Día especial",
  "Tarea",
  "Compra en supermercado",
  "Otro",
];
const TIPOS_MANTENIMIENTO_VEHICULO = [
  "Cambio de aceite y filtro",
  "Frenos (pastillas / discos)",
  "Llantas / Alineación y balanceo",
  "Batería",
  "Revisión general / Afinamiento",
  "Líquidos (freno / refrigerante / transmisión)",
  "Reparación mecánica",
  "Lavado y detailing",
  "Otro mantenimiento",
];
const ESTADOS = ["Pendiente", "Completado", "Cancelado"];
const DIAS_SEMANA = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];

const TIPO_ICONS = {
  "Cita médica": IconoAgendaSalud,
  "Mantenimiento de vehículo": IconoAgendaLlave,
  Vacaciones: IconoAgendaViajes,
  Tarjeta: IconoAgendaTarjeta,
  "Préstamo": IconoAgendaBanco,
  Cumpleaños: IconoAgendaPastel,
  Trabajo: IconoAgendaMaletin,
  Personal: IconoAgendaUsuario,
  Feriado: IconoAgendaBandera,
  "Día especial": IconoAgendaCorazon,
  Tarea: IconoAgendaListaTarea,
  "Compra en supermercado": IconoAgendaCompras,
  Otro: IconoAgendaCalendario,
};

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function formatMoney(n) {
  const v = Number.isFinite(n) ? n : 0;
  return "$" + v.toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function pad2(n) {
  return String(n).padStart(2, "0");
}

function toDateStr(year, month, day) {
  return `${year}-${pad2(month + 1)}-${pad2(day)}`;
}

function formatDateDisplay(dateStr) {
  if (!dateStr) return "";
  const [y, m, d] = dateStr.split("-");
  return `${d}/${m}/${y}`;
}

function diasHasta(fecha) {
  if (!fecha) return null;
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);
  const target = new Date(fecha + "T00:00:00");
  return Math.round((target - hoy) / 86400000);
}

function construirGrilla(viewDate) {
  const year = viewDate.getFullYear();
  const month = viewDate.getMonth();
  const firstWeekday = (new Date(year, month, 1).getDay() + 6) % 7; // 0 = lunes
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const daysInPrevMonth = new Date(year, month, 0).getDate();

  const cells = [];
  for (let i = firstWeekday - 1; i >= 0; i--) {
    const day = daysInPrevMonth - i;
    const m = month === 0 ? 11 : month - 1;
    const y = month === 0 ? year - 1 : year;
    cells.push({ day, dateStr: toDateStr(y, m, day), currentMonth: false });
  }
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push({ day: d, dateStr: toDateStr(year, month, d), currentMonth: true });
  }
  let nextDay = 1;
  while (cells.length < 42) {
    const m = month === 11 ? 0 : month + 1;
    const y = month === 11 ? year + 1 : year;
    cells.push({ day: nextDay, dateStr: toDateStr(y, m, nextDay), currentMonth: false });
    nextDay++;
  }
  return cells;
}

const emptyForm = (fecha, categoriaMantenimientoDefecto = "") => ({
  titulo: "",
  tipo: TIPOS[0],
  fecha: fecha || todayStr(),
  hora: "",
  entidadId: "",
  diasAviso: "1",
  estado: "Pendiente",
  notas: "",
  categoriaGasto: categoriaMantenimientoDefecto || "",
  montoEstimado: "",
  tipoMantenimiento: TIPOS_MANTENIMIENTO_VEHICULO[0],
  activoId: "",
  kilometraje: "",
});

function toEditForm(e) {
  return {
    titulo: e.titulo || "",
    tipo: e.tipo || TIPOS[0],
    fecha: e.fecha || todayStr(),
    hora: e.hora || "",
    entidadId: e.entidadId || "",
    diasAviso: e.diasAviso != null ? String(e.diasAviso) : "1",
    estado: e.estado || "Pendiente",
    notas: e.notas || "",
    categoriaGasto: e.categoriaGasto || "",
    montoEstimado: e.montoEstimado != null ? String(e.montoEstimado) : "",
    tipoMantenimiento: e.tipoMantenimiento || TIPOS_MANTENIMIENTO_VEHICULO[0],
    activoId: e.activoId || "",
    kilometraje: e.kilometraje != null ? String(e.kilometraje) : "",
  };
}

// Feriados legales de República Dominicana y días especiales (Madre/Padre),
// calculados con las reglas de la Ley 139-97 (traslado al lunes) y el
// algoritmo de Pascua para Viernes Santo. Verificado con el usuario, pero
// vale la pena confirmar contra el calendario oficial si hay dudas.
const FERIADOS_RD = [
  // 2026
  { fecha: "2026-01-01", titulo: "Año Nuevo", tipo: "Feriado" },
  { fecha: "2026-01-21", titulo: "Día de la Altagracia", tipo: "Feriado" },
  { fecha: "2026-01-26", titulo: "Día de Duarte", tipo: "Feriado" },
  { fecha: "2026-02-27", titulo: "Día de la Independencia", tipo: "Feriado" },
  { fecha: "2026-04-03", titulo: "Viernes Santo", tipo: "Feriado" },
  { fecha: "2026-05-04", titulo: "Día del Trabajo", tipo: "Feriado" },
  { fecha: "2026-05-31", titulo: "Día de las Madres", tipo: "Día especial" },
  { fecha: "2026-07-26", titulo: "Día de los Padres", tipo: "Día especial" },
  { fecha: "2026-08-17", titulo: "Día de la Restauración", tipo: "Feriado" },
  { fecha: "2026-09-24", titulo: "Día de las Mercedes", tipo: "Feriado" },
  { fecha: "2026-11-09", titulo: "Día de la Constitución", tipo: "Feriado" },
  { fecha: "2026-12-25", titulo: "Navidad", tipo: "Feriado" },
  // 2027
  { fecha: "2027-01-01", titulo: "Año Nuevo", tipo: "Feriado" },
  { fecha: "2027-01-21", titulo: "Día de la Altagracia", tipo: "Feriado" },
  { fecha: "2027-01-25", titulo: "Día de Duarte", tipo: "Feriado" },
  { fecha: "2027-02-27", titulo: "Día de la Independencia", tipo: "Feriado" },
  { fecha: "2027-03-26", titulo: "Viernes Santo", tipo: "Feriado" },
  { fecha: "2027-05-03", titulo: "Día del Trabajo", tipo: "Feriado" },
  { fecha: "2027-05-30", titulo: "Día de las Madres", tipo: "Día especial" },
  { fecha: "2027-07-25", titulo: "Día de los Padres", tipo: "Día especial" },
  { fecha: "2027-08-16", titulo: "Día de la Restauración", tipo: "Feriado" },
  { fecha: "2027-09-24", titulo: "Día de las Mercedes", tipo: "Feriado" },
  { fecha: "2027-11-08", titulo: "Día de la Constitución", tipo: "Feriado" },
  { fecha: "2027-12-25", titulo: "Navidad", tipo: "Feriado" },
];

export default function Calendario({
  eventos,
  entidades,
  categoriasGasto,
  vacaciones,
  tarjetas,
  habitos,
  habitosRegistro,
  activos = [],
  membresias = [],
  diasCobro = [15, 30],
  fuentesIngreso = [],
  ingresosPuntuales = [],
  asignacionesExtraordinarias = [],
  cuentas = [],
  movimientos = [],
  prestamos = [],
  ordenesCompra = [],
  onOpenChecklist,
  onOpenOrden,
}) {
  const [cargandoFeriados, setCargandoFeriados] = useState(false);
  const [mensajeFeriados, setMensajeFeriados] = useState(null);
  const [modalGastoEvento, setModalGastoEvento] = useState(null);

  // Lista de vehículos registrados en Activos para seleccionar al agendar
  const vehiculosActivos = useMemo(() => {
    return (activos || []).filter(
      (a) => a.tipo === "Vehículo" && (a.estado === "Activo" || !a.estado)
    );
  }, [activos]);

  // Encuentra la categoría de gasto que mejor coincide con "mantenimiento" o "vehículo"
  const categoriaMantenimientoSugerida = useMemo(() => {
    if (!categoriasGasto || categoriasGasto.length === 0) return "";
    const exacta = categoriasGasto.find((c) =>
      /mantenimiento.*veh[ií]culo|veh[ií]culo.*mantenimiento/i.test(c.nombre)
    );
    if (exacta) return exacta.nombre;
    const porMantenimiento = categoriasGasto.find((c) =>
      /mantenimiento/i.test(c.nombre)
    );
    if (porMantenimiento) return porMantenimiento.nombre;
    const porVehiculo = categoriasGasto.find((c) =>
      /veh[ií]culo|carro|auto|transporte/i.test(c.nombre)
    );
    if (porVehiculo) return porVehiculo.nombre;
    return "";
  }, [categoriasGasto]);

  const feriadosPendientes = useMemo(() => {
    const existentes = new Set((eventos || []).map((e) => `${e.fecha}|${e.titulo}`));
    return FERIADOS_RD.filter((f) => !existentes.has(`${f.fecha}|${f.titulo}`));
  }, [eventos]);

  const handleCargarFeriados = async () => {
    setCargandoFeriados(true);
    setMensajeFeriados(null);
    try {
      for (const f of feriadosPendientes) {
        await addEvento({ titulo: f.titulo, tipo: f.tipo, fecha: f.fecha, diasAviso: 1, estado: "Pendiente" });
      }
      setMensajeFeriados(`Se agregaron ${feriadosPendientes.length} feriados/días especiales.`);
    } catch (err) {
      setMensajeFeriados("Error: " + (err.message || String(err)));
    } finally {
      setCargandoFeriados(false);
    }
  };

  const DIAS_SEMANA_LABEL = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

  const registrosPorHabito = useMemo(() => {
    const map = {};
    for (const r of habitosRegistro || []) {
      if (!map[r.habitoId]) map[r.habitoId] = [];
      map[r.habitoId].push(r.fecha);
    }
    return map;
  }, [habitosRegistro]);

  const tareasHabitos = useMemo(() => {
    return (habitos || [])
      .filter((h) => h.categoria === "Tarea" && h.activo !== false)
      .map((h) => {
        const periodos = registrosPorHabito[h.id] || [];
        const racha = calcularRachaHabito(periodos, h.frecuencia);
        const periodoActual = periodoDeFecha(h.frecuencia, new Date());
        const cumplidoHoy = periodos.includes(periodoActual);
        const etiquetaFrecuencia =
          h.frecuencia === "Semanal" && h.diaRecurrencia != null
            ? `Todos los ${DIAS_SEMANA_LABEL[h.diaRecurrencia]}s`
            : h.frecuencia;
        return { ...h, racha, periodoActual, cumplidoHoy, etiquetaFrecuencia };
      });
  }, [habitos, registrosPorHabito]);

  const handleToggleTarea = async (h) => {
    await toggleHabitoRegistro(h.id, h.periodoActual, h.nombre, "Tarea");
  };

  const [showFormTarea, setShowFormTarea] = useState(false);
  const [nombreTarea, setNombreTarea] = useState("");
  const [diaTarea, setDiaTarea] = useState(6);
  const [savingTarea, setSavingTarea] = useState(false);
  const [errorTarea, setErrorTarea] = useState(null);
  const [editandoTareaId, setEditandoTareaId] = useState(null);
  const [editNombreTarea, setEditNombreTarea] = useState("");
  const [editDiaTarea, setEditDiaTarea] = useState(6);

  const abrirEdicionTarea = (h) => {
    setEditandoTareaId(h.id);
    setEditNombreTarea(h.nombre);
    setEditDiaTarea(h.diaRecurrencia != null ? h.diaRecurrencia : 6);
    setShowFormTarea(false);
  };

  const cancelarEdicionTarea = () => setEditandoTareaId(null);

  const handleGuardarEdicionTarea = async () => {
    if (!editNombreTarea.trim()) return;
    setSavingTarea(true);
    try {
      await updateHabito(editandoTareaId, { nombre: editNombreTarea.trim(), diaRecurrencia: editDiaTarea });
      setEditandoTareaId(null);
    } finally {
      setSavingTarea(false);
    }
  };

  const handleEliminarTarea = async (h) => {
    if (!(await confirm(`¿Eliminar la tarea "${h.nombre}"? Se pierde su historial y racha.`))) return;
    await deleteHabito(h.id);
  };

  const handleCrearTarea = async () => {
    if (!nombreTarea.trim()) {
      setErrorTarea("Ponle un nombre a la tarea");
      return;
    }
    setSavingTarea(true);
    setErrorTarea(null);
    try {
      await addHabito(nombreTarea.trim(), "check", "Semanal", diaTarea, "Tarea");
      setNombreTarea("");
      setDiaTarea(6);
      setShowFormTarea(false);
    } catch (err) {
      setErrorTarea(err.message || String(err));
    } finally {
      setSavingTarea(false);
    }
  };

  // Para marcar en el grid del calendario los días de la semana que tienen
  // una tarea recurrente asignada, en TODOS los meses (no solo el actual).
  const tareasPorDiaSemana = useMemo(() => {
    const map = {};
    for (const h of tareasHabitos) {
      if (h.diaRecurrencia == null) continue;
      if (!map[h.diaRecurrencia]) map[h.diaRecurrencia] = [];
      map[h.diaRecurrencia].push(h);
    }
    return map;
  }, [tareasHabitos]);

  const hoy = todayStr();
  const [viewDate, setViewDate] = useState(() => new Date());
  const [selectedDate, setSelectedDate] = useState(hoy);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(() => emptyForm(hoy));
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState(null);
  const [editError, setEditError] = useState(null);
  const [editSaving, setEditSaving] = useState(false);
  const [mostrarPasados, setMostrarPasados] = useState(false);
  const [mostrarLista, setMostrarLista] = useState(false);
  const [turnosSabados, setTurnosSabados] = useState(() => cargarTurnosSabados());
  const [showPanelSabados, setShowPanelSabados] = useState(false);
  const [tabSabados, setTabSabados] = useState("joan");
  const [agendandoSabados, setAgendandoSabados] = useState(false);
  const [mensajeSabados, setMensajeSabados] = useState(null);
  const [showImportSabados, setShowImportSabados] = useState(false);
  const [csvTextoSabados, setCsvTextoSabados] = useState("");
  const [errorImportSabados, setErrorImportSabados] = useState(null);

  const mapaTurnosSabados = useMemo(() => obtenerMapaTurnosSabados(turnosSabados), [turnosSabados]);
  const resumenSabados = useMemo(() => resumirTurnosSabados(turnosSabados, hoy), [turnosSabados, hoy]);

  const irAFecha = (dateStr) => {
    if (!dateStr) return;
    const [y, m] = dateStr.split("-").map(Number);
    if (y && m) setViewDate(new Date(y, m - 1, 1));
    setSelectedDate(dateStr);
  };

  const fechasTrabajoAgendadas = useMemo(() => {
    const set = new Set();
    for (const e of eventos || []) {
      if (e.tipo !== "Trabajo" || !e.fecha) continue;
      const txt = `${e.titulo || ""} ${e.notas || ""}`.toLowerCase();
      if (txt.includes("oficina") || txt.includes("inelson") || txt.includes("sabado") || txt.includes("sábado")) {
        set.add(e.fecha);
      }
    }
    return set;
  }, [eventos]);

  const fechasLibresAgendadas = useMemo(() => {
    const set = new Set();
    for (const e of eventos || []) {
      if (!e.fecha) continue;
      const txt = `${e.titulo || ""} ${e.notas || ""}`.toLowerCase();
      if ((txt.includes("sabado libre") || txt.includes("sábado libre")) && e.tipo !== "Trabajo") {
        set.add(e.fecha);
      }
    }
    return set;
  }, [eventos]);

  const sabadosPendientesAgendar = useMemo(() => {
    return resumenSabados.enOficinaFuturos.filter((t) => !fechasTrabajoAgendadas.has(t.fecha));
  }, [resumenSabados.enOficinaFuturos, fechasTrabajoAgendadas]);

  const libresPendientesAgendar = useMemo(() => {
    return resumenSabados.libresFuturos.filter((t) => !fechasLibresAgendadas.has(t.fecha));
  }, [resumenSabados.libresFuturos, fechasLibresAgendadas]);

  const agendarTurnosSabados = async (lista) => {
    if (!lista || lista.length === 0) return;
    setAgendandoSabados(true);
    setMensajeSabados(null);
    try {
      for (const t of lista) {
        const companerosTxt =
          t.companerosEnOficina.length > 0 ? `En oficina también: ${t.companerosEnOficina.join(", ")}.` : "Sin compañeros registrados.";
        await addEvento({
          titulo: t.coincideConJoan ? "Trabajo en oficina (con Joan)" : "Trabajo en oficina",
          tipo: "Trabajo",
          fecha: t.fecha,
          diasAviso: 1,
          estado: "Pendiente",
          notas: `Turno sábado (InelsonV). ${t.coincideConJoan ? "Coincides con Joan (JoanU). " : ""}${companerosTxt}`,
        });
      }
      setMensajeSabados(
        lista.length === 1
          ? `Se agendó el sábado ${formatDateDisplay(lista[0].fecha)} en tu agenda.`
          : `Se agendaron ${lista.length} sábados en oficina en tu agenda.`
      );
    } catch (err) {
      setMensajeSabados("Error: " + (err.message || String(err)));
    } finally {
      setAgendandoSabados(false);
    }
  };

  const agendarSabadosLibres = async (lista) => {
    if (!lista || lista.length === 0) return;
    setAgendandoSabados(true);
    setMensajeSabados(null);
    try {
      for (const t of lista) {
        const companerosTxt =
          t.companerosEnOficina.length > 0
            ? `En oficina ese día: ${t.companerosEnOficina.join(", ")}${t.enOficinaJoan ? " (Joan en oficina)" : ""}.`
            : "Nadie asignado en oficina este sábado.";
        await addEvento({
          titulo: "Sábado libre",
          tipo: "Personal",
          fecha: t.fecha,
          diasAviso: 0,
          estado: "Pendiente",
          notas: `Sábado libre (InelsonV). ${companerosTxt}`,
        });
      }
      setMensajeSabados(
        lista.length === 1
          ? `Se agendó el sábado libre ${formatDateDisplay(lista[0].fecha)} en tu agenda.`
          : `Se agendaron ${lista.length} sábados libres en tu agenda.`
      );
    } catch (err) {
      setMensajeSabados("Error: " + (err.message || String(err)));
    } finally {
      setAgendandoSabados(false);
    }
  };

  const handleImportarSabadosCSV = (texto) => {
    setErrorImportSabados(null);
    setMensajeSabados(null);
    try {
      const parsed = guardarTurnosSabadosCSV(texto);
      setTurnosSabados(parsed);
      setCsvTextoSabados("");
      setShowImportSabados(false);
      setMensajeSabados(`Horario actualizado: ${parsed.length} sábados cargados.`);
    } catch (err) {
      setErrorImportSabados(err.message || String(err));
    }
  };

  const handleArchivoSabados = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => handleImportarSabadosCSV(String(reader.result || ""));
    reader.onerror = () => setErrorImportSabados("No se pudo leer el archivo seleccionado.");
    reader.readAsText(file, "utf-8");
    e.target.value = "";
  };

  const handleRestaurarSabados = () => {
    handleImportarSabadosCSV(CSV_TURNOS_SABADOS_DEFAULT);
  };

  // Convierte cada periodo de vacaciones en un "evento" por cada día del
  // rango, para que aparezcan en el calendario general (icono, día
  // seleccionado), sin duplicar datos: siguen viviendo solo en Vacaciones.
  const eventosVacaciones = useMemo(() => {
    const sinteticos = [];
    for (const v of vacaciones || []) {
      if (v.estado === "Cancelada" || !v.fechaInicio || !v.fechaFin) continue;
      let cursor = new Date(v.fechaInicio + "T00:00:00");
      const fin = new Date(v.fechaFin + "T00:00:00");
      while (cursor <= fin) {
        const dateStr = `${cursor.getFullYear()}-${pad2(cursor.getMonth() + 1)}-${pad2(cursor.getDate())}`;
        sinteticos.push({
          id: `vac-${v.id}-${dateStr}`,
          titulo: v.destino,
          tipo: "Vacaciones",
          fecha: dateStr,
          estado: v.estado === "Completada" ? "Completado" : "Pendiente",
          notas: v.notas || "",
          esVacacionSintetica: true,
        });
        cursor.setDate(cursor.getDate() + 1);
      }
    }
    return sinteticos;
  }, [vacaciones]);

  // Convierte las fechas de pago recurrentes y el vencimiento del plástico de
  // cada tarjeta activa en "eventos" sintéticos, sin duplicar datos (siguen
  // viviendo solo en Tarjetas). La fecha de pago se proyecta 12 meses hacia
  // adelante desde hoy.
  const eventosTarjetas = useMemo(() => {
    const sinteticos = [];
    const hoy = new Date();
    for (const t of tarjetas || []) {
      if (t.estado !== "Activa" || (t.tipoTarjeta || "Crédito") !== "Crédito") continue;

      const diaPago = t.fechaPago || t.fechaCorte;
      if (diaPago) {
        for (let i = 0; i < 12; i++) {
          const year = hoy.getFullYear();
          const month = hoy.getMonth() + 1 + i;
          const yearAjustado = year + Math.floor((month - 1) / 12);
          const mesAjustado = ((month - 1) % 12) + 1;
          const diasEnMes = new Date(yearAjustado, mesAjustado, 0).getDate();
          const dia = Math.min(diaPago, diasEnMes);
          const dateStr = `${yearAjustado}-${pad2(mesAjustado)}-${pad2(dia)}`;
          sinteticos.push({
            id: `tarjeta-pago-${t.id}-${dateStr}`,
            titulo: `Pago tarjeta ${t.nombre || ""}${t.ultimos4 ? ` ····${t.ultimos4}` : ""}`,
            tipo: "Tarjeta",
            fecha: dateStr,
            estado: "Pendiente",
            notas: "Fecha de pago — gestiónalo en Tarjetas",
            esTarjetaSintetica: true,
          });
        }
      }

      if (t.fechaVencimientoPlastico) {
        sinteticos.push({
          id: `tarjeta-venc-${t.id}`,
          titulo: `Vence plástico ${t.nombre || ""}${t.ultimos4 ? ` ····${t.ultimos4}` : ""}`,
          tipo: "Tarjeta",
          fecha: `${t.fechaVencimientoPlastico}-01`,
          estado: "Pendiente",
          notas: "Vencimiento del plástico — gestiónalo en Tarjetas",
          esTarjetaSintetica: true,
        });
      }
    }
    return sinteticos;
  }, [tarjetas]);

  // Convierte las fechas de expiración de planes y membresías activas en eventos del calendario
  const eventosMembresias = useMemo(() => {
    const sinteticos = [];
    for (const m of membresias || []) {
      if (m.estado !== "Activa") continue;
      if (m.fechaExpiracion) {
        sinteticos.push({
          id: `membresia-exp-${m.id}`,
          titulo: `Vence plan ${m.nombre}`,
          tipo: "Otro",
          fecha: m.fechaExpiracion,
          estado: "Pendiente",
          notas: `Fecha de fin del plan (${m.tipo || "Suscripción"}) — gestiónalo en Membresías y suscripciones`,
          esMembresiaSintetica: true,
        });
      }
    }
    return sinteticos;
  }, [membresias]);

  // Convierte las fechas límite y cuotas personalizadas de préstamos activos en eventos del calendario
  const eventosPrestamos = useMemo(() => {
    const sinteticos = [];
    for (const p of prestamos || []) {
      if (p.estado !== "Activo" && p.estado !== "En mora") continue;
      const esMicro = esMicrocreditoPrestamo(p);
      const etiqueta = tituloPrestamo(p, { incluirPrefijo: false });
      if (p.frecuenciaCuota === "Personalizado") {
        const pagado = pagadoDePrestamo(p, movimientos);
        const pendientes = resolverCuotasPersonalizadasPendientes(p, pagado);
        for (const c of pendientes) {
          sinteticos.push({
            id: `prestamo-cuota-${p.id}-${c.fecha}`,
            titulo: `Cuota ${etiqueta}`,
            tipo: "Préstamo",
            fecha: c.fecha,
            estado: "Pendiente",
            notas: `Cuota programada (${formatMoney(c.monto)}) — gestiónalo en Préstamos`,
            esPrestamoSintetico: true,
          });
        }
      } else if (p.fechaLimite) {
        sinteticos.push({
          id: `prestamo-lim-${p.id}`,
          titulo: esMicro ? `Microcrédito: ${etiqueta}` : `Vence ${etiqueta}`,
          tipo: "Préstamo",
          fecha: p.fechaLimite,
          estado: "Pendiente",
          notas: esMicro
            ? `Pago único (${formatMoney(Number(p.montoAprobado) || 0)}) — gestiónalo en Préstamos`
            : "Fecha límite de pago — gestiónalo en Préstamos",
          esPrestamoSintetico: true,
        });
      }
    }
    return sinteticos;
  }, [prestamos, movimientos]);

  const eventosPorFecha = useMemo(() => {
    const map = {};
    for (const e of [...eventos, ...eventosVacaciones, ...eventosTarjetas, ...eventosMembresias, ...eventosPrestamos]) {
      if (!e.fecha) continue;
      if (!map[e.fecha]) map[e.fecha] = [];
      map[e.fecha].push(e);
    }
    return map;
  }, [eventos, eventosVacaciones, eventosTarjetas, eventosMembresias, eventosPrestamos]);

  const grilla = useMemo(() => construirGrilla(viewDate), [viewDate]);

  const { proximos, pasados } = useMemo(() => {
    const prox = [];
    const past = [];
    for (const e of eventos) {
      const dias = diasHasta(e.fecha);
      if (dias != null && dias < 0) past.push(e);
      else prox.push(e);
    }
    return { proximos: prox, pasados: past };
  }, [eventos]);

  const MESES_CORTOS = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

  const configCobros = useMemo(() => {
    const fuentesPorDia = {};
    const diasDeFuentes = new Set();

    for (const f of fuentesIngreso || []) {
      if (!f || f.estado === "Inactivo" || f.estado === "inactivo" || f.frecuencia === "Único") continue;
      const matches = String(f.diaPago || "").match(/\d+/g) || [];
      for (const raw of matches) {
        const d = Number(raw);
        if (d >= 1 && d <= 31) {
          diasDeFuentes.add(d);
          if (!fuentesPorDia[d]) fuentesPorDia[d] = [];
          if (f.nombre && !fuentesPorDia[d].includes(f.nombre)) {
            fuentesPorDia[d].push(f.nombre);
          }
        }
      }
    }

    const diasBase = diasDeFuentes.size > 0
      ? [...diasDeFuentes].sort((a, b) => a - b)
      : [...new Set((diasCobro && diasCobro.length ? diasCobro : [15, 30]).map(Number).filter((d) => d >= 1 && d <= 31))].sort((a, b) => a - b);

    const diasParaPresupuesto =
      diasCobro && diasCobro.length
        ? diasCobro
        : diasBase.length > 0
        ? diasBase
        : [15, 30];

    return {
      diasBase,
      diasParaPresupuesto,
      fuentesPorDia,
    };
  }, [fuentesIngreso, diasCobro]);

  const extrasPorMesDia = useMemo(() => {
    const map = {};
    const addExtra = (mes, dia, item) => {
      if (!mes || !dia) return;
      const key = `${Number(mes)}-${Number(dia)}`;
      if (!map[key]) map[key] = [];
      map[key].push(item);
    };
    const anioVista = viewDate.getFullYear();

    for (const f of fuentesIngreso || []) {
      if (!f || f.estado === "Inactivo" || f.estado === "inactivo") continue;
      const res = calcularResumenFuenteIngreso(f, anioVista, configCobros.diasParaPresupuesto);
      if (res.dobleSueldo) {
        addExtra(res.dobleSueldo.mes, res.dobleSueldo.dia, {
          label: "Doble Sueldo",
          detalle: `${f.nombre || "Salario"} · Sin ITBIS ni retenciones`,
          monto: res.dobleSueldo.monto,
          totalConNormal: res.dobleSueldo.totalConSalarioNormal,
          fuente: f.nombre,
        });
      }
      if (res.bonificacion) {
        addExtra(res.bonificacion.mes, res.bonificacion.dia, {
          label: "Bonificación",
          detalle: `${f.nombre || "Salario"} · ${res.bonificacion.diasBonificacion} días`,
          monto: res.bonificacion.monto,
          totalConNormal: res.bonificacion.totalConSalarioNormal,
          fuente: f.nombre,
        });
      }
    }

    for (const ip of ingresosPuntuales || []) {
      if (!ip?.fecha) continue;
      const [iy, im, id] = ip.fecha.split("-").map(Number);
      if (iy !== anioVista) continue;
      addExtra(im, id, {
        label: ip.tipo || "Ingreso puntual",
        detalle: ip.fuenteIngresoNombre || ip.notas || "",
        monto: Number(ip.monto) || 0,
        fuente: ip.fuenteIngresoNombre,
        exactoFecha: ip.fecha,
      });
    }
    return map;
  }, [fuentesIngreso, ingresosPuntuales, viewDate, configCobros.diasParaPresupuesto]);

  const infoCobroParaFecha = (dateStr) => {
    if (!dateStr) return null;
    const parts = dateStr.split("-").map(Number);
    if (parts.length < 3 || parts.some((n) => !Number.isFinite(n))) return null;
    const [cy, cm, cd] = parts;
    const maxDiasMes = new Date(cy, cm, 0).getDate();
    const diasCoincidentes = configCobros.diasBase.filter((d) => Math.min(d, maxDiasMes) === cd);
    const extrasDia = (extrasPorMesDia[`${cm}-${cd}`] || []).filter(
      (ex) => !ex.exactoFecha || ex.exactoFecha === dateStr
    );
    if (diasCoincidentes.length === 0 && extrasDia.length === 0) return null;

    const periodo = clasificarFecha(dateStr, configCobros.diasParaPresupuesto);
    if (!periodo) return null;

    const fuentesNombres = [];
    for (const d of diasCoincidentes) {
      for (const nombre of configCobros.fuentesPorDia[d] || []) {
        if (!fuentesNombres.includes(nombre)) fuentesNombres.push(nombre);
      }
    }
    for (const ex of extrasDia) {
      if (ex.fuente && !fuentesNombres.includes(ex.fuente)) fuentesNombres.push(ex.fuente);
    }

    const mesCorto = MESES_CORTOS[(periodo.month - 1 + 12) % 12] || "";
    const mesLargo = MESES[(periodo.month - 1 + 12) % 12] || "";
    const extraLabels = [...new Set(extrasDia.map((e) => e.label))];
    const periodoKeyCobro = `${periodo.year}-${periodo.month}-${periodo.quincena}`;
    const asignacionesDia = (asignacionesExtraordinarias || []).filter(
      (a) =>
        a &&
        !a.ejecutada &&
        (a.fechaEvento === dateStr || (extrasDia.length > 0 && a.periodoKey === periodoKeyCobro))
    );
    return {
      periodo,
      fuentesNombres,
      extrasDia,
      extraLabels,
      asignacionesDia,
      labelCorto: extraLabels.length > 0 ? extraLabels[0] : `${periodo.quincena} ${mesCorto}`,
      labelCompleto: `Quincena ${periodo.quincena} · ${mesLargo} ${periodo.year}`,
    };
  };

  const irMesAnterior = () => setViewDate((d) => new Date(d.getFullYear(), d.getMonth() - 1, 1));
  const irMesSiguiente = () => setViewDate((d) => new Date(d.getFullYear(), d.getMonth() + 1, 1));
  const irHoy = () => {
    setViewDate(new Date());
    setSelectedDate(hoy);
  };

  // Navegación táctil entre meses en móvil (deslizar derecha = siguiente mes, izquierda = mes anterior)
  const touchSwipeRef = useRef({ active: false, x: 0, y: 0, dx: 0, locked: null });
  const [swipeOffset, setSwipeOffset] = useState(0);
  const [swipeSettling, setSwipeSettling] = useState(false);

  const handleCalendarTouchStart = (e) => {
    if (!e.touches || e.touches.length !== 1) return;
    const t = e.touches[0];
    setSwipeSettling(false);
    touchSwipeRef.current = { active: true, x: t.clientX, y: t.clientY, dx: 0, locked: null };
  };

  const handleCalendarTouchMove = (e) => {
    const st = touchSwipeRef.current;
    if (!st.active || !e.touches || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - st.x;
    const dy = t.clientY - st.y;
    if (!st.locked) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 10) return;
      st.locked = Math.abs(dx) > Math.abs(dy) ? "horizontal" : "vertical";
    }
    if (st.locked !== "horizontal") return;
    st.dx = dx;
    const clamped = Math.max(-90, Math.min(90, dx * 0.45));
    setSwipeOffset(clamped);
  };

  const handleCalendarTouchEnd = () => {
    const st = touchSwipeRef.current;
    if (!st.active) return;
    const { locked, dx } = st;
    touchSwipeRef.current = { active: false, x: 0, y: 0, dx: 0, locked: null };
    setSwipeSettling(true);
    setSwipeOffset(0);
    if (locked === "horizontal" && Math.abs(dx) >= 48) {
      if (dx > 0) {
        irMesSiguiente();
      } else {
        irMesAnterior();
      }
    }
  };

  const seleccionarDia = (dateStr) => {
    setSelectedDate(dateStr);
    setShowForm(false);
  };

  const handleClickCeldaDia = (dateStr) => {
    seleccionarDia(dateStr);
  };

  const resolverOrdenIdEvento = (evento) => {
    if (!evento) return null;
    const lista = Array.isArray(ordenesCompra) ? ordenesCompra : [];
    if (evento.ordenId) {
      if (lista.length === 0 || lista.some((o) => o.id === evento.ordenId)) {
        return evento.ordenId;
      }
    }
    if (evento.ordenFolio) {
      const folioBuscado = String(evento.ordenFolio).trim().toLowerCase();
      const match = lista.find((o) => String(o.folio || "").trim().toLowerCase() === folioBuscado);
      if (match?.id) return match.id;
    }
    const notas = String(evento.notas || "");
    const m = notas.match(/Orden:\s*([^\s·(]+)/i);
    if (m?.[1]) {
      const folioNota = m[1].trim().toLowerCase();
      const match = lista.find((o) => String(o.folio || "").trim().toLowerCase() === folioNota);
      if (match?.id) return match.id;
    }
    return null;
  };

  const handleDobleClickCeldaDia = (dateStr, cobroInfo, tienePagoDeuda = false, eventoSupermercado = null) => {
    seleccionarDia(dateStr);
    if (cobroInfo?.periodo && onOpenChecklist) {
      onOpenChecklist(cobroInfo.periodo);
      return;
    }
    if (eventoSupermercado && onOpenOrden) {
      onOpenOrden(resolverOrdenIdEvento(eventoSupermercado));
      return;
    }
    if (tienePagoDeuda && onOpenChecklist) {
      const periodoDia = clasificarFecha(dateStr, configCobros.diasParaPresupuesto);
      if (periodoDia) onOpenChecklist(periodoDia);
    }
  };

  const abrirFormularioParaSeleccion = () => {
    setForm(emptyForm(selectedDate));
    setFormError(null);
    setShowForm(true);
    setEditingId(null);
  };

  const startEdit = (e) => {
    setEditingId(e.id);
    setEditForm(toEditForm(e));
    setEditError(null);
    setShowForm(false);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditForm(null);
    setEditError(null);
  };

  const preguntarMantenimientoActivo = async (e) => {
    if (e.tipo === "Mantenimiento de vehículo" && (e.activoId || e.tipoMantenimiento)) {
      const guardarActivos = await confirm(
        `¿Deseas registrar este mantenimiento en la ficha de tu vehículo en Activos?`,
        { confirmLabel: "Guardar en Activos", cancelLabel: "No, gracias", danger: false }
      );
      if (guardarActivos) {
        await addMantenimiento({
          activoId: e.activoId || "",
          activoNombre: e.activoNombre || "Vehículo",
          fecha: e.fecha || todayStr(),
          tipo: e.tipoMantenimiento || "Mantenimiento general",
          costo: e.montoEstimado || 0,
          kilometraje: e.kilometraje ? Number(e.kilometraje) : null,
          notas: e.notas || e.titulo || "",
        });
      }
    }
  };

  const marcarCompletado = async (e) => {
    await updateEventoEstado(e.id, "Completado");
    if (e.saludControlId) {
      updateSaludControl(e.saludControlId, { estado: "Realizado", fechaRealizado: todayStr() }).catch(() => {});
    }
    if (e.categoriaGasto && e.montoEstimado) {
      if ((cuentas || []).length > 0) {
        setModalGastoEvento({
          evento: e,
          cuentaOrigenId: "",
          error: null,
          saving: false,
        });
        return;
      }
      const registrar = await confirm(
        `¿Deseas registrar un gasto de ${formatMoney(e.montoEstimado)} en "${e.categoriaGasto}" por este evento completado?`,
        { confirmLabel: "Registrar gasto", cancelLabel: "No, gracias", danger: false }
      );
      if (registrar) {
        await addMovimiento({
          type: "Gasto",
          category: e.categoriaGasto,
          amount: e.montoEstimado,
          description: e.titulo,
          date: todayStr(),
          clasificacion: "Variable",
          metodoPago: "Efectivo",
        });
      }
    }
    await preguntarMantenimientoActivo(e);
  };

  const handleAdd = async () => {
    const titulo = form.titulo.trim();
    if (!titulo) {
      setFormError("Ingresa un título para el evento");
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      const entidad = entidades.find((e) => e.docId === form.entidadId);
      const vehiculo = vehiculosActivos.find((v) => v.id === form.activoId);
      await addEvento({
        titulo,
        tipo: form.tipo,
        fecha: form.fecha,
        hora: form.hora,
        entidadId: form.entidadId || null,
        entidadName: entidad ? entidad.name : "",
        diasAviso: parseInt(form.diasAviso, 10) || 0,
        estado: form.estado,
        notas: form.notas.trim(),
        categoriaGasto: form.categoriaGasto || null,
        montoEstimado: parseFloat(form.montoEstimado) || null,
        tipoMantenimiento: form.tipo === "Mantenimiento de vehículo" ? form.tipoMantenimiento : null,
        activoId: form.tipo === "Mantenimiento de vehículo" ? form.activoId || null : null,
        activoNombre: form.tipo === "Mantenimiento de vehículo" && vehiculo ? (vehiculo.nombre || `${vehiculo.marca || ""} ${vehiculo.modelo || ""}`.trim()) : null,
        kilometraje: form.tipo === "Mantenimiento de vehículo" && form.kilometraje ? Number(form.kilometraje) : null,
      });
      setSelectedDate(form.fecha);
      setShowForm(false);
    } catch (err) {
      setFormError(err.message || String(err));
    } finally {
      setSaving(false);
    }
  };

  const saveEdit = async () => {
    const titulo = editForm.titulo.trim();
    if (!titulo) {
      setEditError("Ingresa un título para el evento");
      return;
    }
    setEditSaving(true);
    setEditError(null);
    try {
      const entidad = entidades.find((e) => e.docId === editForm.entidadId);
      const vehiculo = vehiculosActivos.find((v) => v.id === editForm.activoId);
      await updateEvento(editingId, {
        titulo,
        tipo: editForm.tipo,
        fecha: editForm.fecha,
        hora: editForm.hora,
        entidadId: editForm.entidadId || null,
        entidadName: entidad ? entidad.name : "",
        diasAviso: parseInt(editForm.diasAviso, 10) || 0,
        estado: editForm.estado,
        notas: editForm.notas.trim(),
        categoriaGasto: editForm.categoriaGasto || null,
        montoEstimado: parseFloat(editForm.montoEstimado) || null,
        tipoMantenimiento: editForm.tipo === "Mantenimiento de vehículo" ? editForm.tipoMantenimiento : null,
        activoId: editForm.tipo === "Mantenimiento de vehículo" ? editForm.activoId || null : null,
        activoNombre: editForm.tipo === "Mantenimiento de vehículo" && vehiculo ? (vehiculo.nombre || `${vehiculo.marca || ""} ${vehiculo.modelo || ""}`.trim()) : null,
        kilometraje: editForm.tipo === "Mantenimiento de vehículo" && editForm.kilometraje ? Number(editForm.kilometraje) : null,
      });
      setSelectedDate(editForm.fecha);
      cancelEdit();
    } catch (err) {
      setEditError(err.message || String(err));
    } finally {
      setEditSaving(false);
    }
  };

  const renderForm = (f, setF, onSave, savingFlag, error, onCancel, isEdit) => (
    <div style={{ background: "var(--card)", border: "1px solid var(--line)", borderRadius: 10, padding: 14, marginBottom: 16 }}>
      <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 8, marginBottom: 8 }}>
        <input
          autoFocus
          placeholder="Título, ej. Cita odontológica"
          value={f.titulo}
          onChange={(e) => setF({ ...f, titulo: e.target.value })}
          style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
        />
        <select
          value={f.tipo}
          onChange={(e) => {
            const nextTipo = e.target.value;
            const updates = { tipo: nextTipo };
            if (nextTipo === "Mantenimiento de vehículo") {
              if (!f.titulo || f.titulo.startsWith("Mantenimiento")) {
                updates.titulo = `Mantenimiento: ${f.tipoMantenimiento || TIPOS_MANTENIMIENTO_VEHICULO[0]}`;
              }
              if (!f.categoriaGasto && categoriaMantenimientoSugerida) {
                updates.categoriaGasto = categoriaMantenimientoSugerida;
              }
            }
            setF({ ...f, ...updates });
          }}
          style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
        >
          {TIPOS.map((t) => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>
      </div>

      {f.tipo === "Mantenimiento de vehículo" && (
        <div style={{ background: "var(--paper)", border: "1px solid var(--line)", borderRadius: 8, padding: 10, marginBottom: 8 }}>
          <div style={{ fontSize: 11, fontWeight: 600, color: "var(--sage)", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: 6, display: "flex", alignItems: "center", gap: 5 }}>
            <Wrench size={12} /> Detalle del mantenimiento vehicular
          </div>
          <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1.5fr 1fr", gap: 8, marginBottom: 8 }}>
            <div>
              <label style={{ fontSize: 10.5, color: "var(--ink-soft)", display: "block", marginBottom: 2 }}>Tipo de mantenimiento</label>
              <select
                value={f.tipoMantenimiento}
                onChange={(e) => {
                  const val = e.target.value;
                  const updates = { tipoMantenimiento: val };
                  if (!f.titulo || f.titulo.startsWith("Mantenimiento")) {
                    updates.titulo = `Mantenimiento: ${val}`;
                  }
                  if (!f.categoriaGasto && categoriaMantenimientoSugerida) {
                    updates.categoriaGasto = categoriaMantenimientoSugerida;
                  }
                  setF({ ...f, ...updates });
                }}
                style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
              >
                {TIPOS_MANTENIMIENTO_VEHICULO.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
            <div>
              <label style={{ fontSize: 10.5, color: "var(--ink-soft)", display: "block", marginBottom: 2 }}>Vehículo (opcional)</label>
              <select
                value={f.activoId}
                onChange={(e) => setF({ ...f, activoId: e.target.value })}
                style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
              >
                <option value="">Seleccionar vehículo…</option>
                {vehiculosActivos.map((v) => (
                  <option key={v.id} value={v.id}>{v.nombre || `${v.marca || ""} ${v.modelo || ""}`.trim() || "Vehículo"}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1fr", gap: 8 }}>
            <input
              className="despensa-mono"
              type="number"
              placeholder="Kilometraje actual / estimado (opcional)"
              value={f.kilometraje}
              onChange={(e) => setF({ ...f, kilometraje: e.target.value })}
              style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
            />
          </div>
        </div>
      )}

      <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 8 }}>
        <input
          type="date"
          value={f.fecha}
          onChange={(e) => setF({ ...f, fecha: e.target.value })}
          style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
        />
        <input
          type="time"
          value={f.hora}
          onChange={(e) => setF({ ...f, hora: e.target.value })}
          style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
        />
      </div>

      <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1.5fr 1fr", gap: 8, marginBottom: 8 }}>
        <select
          value={f.entidadId}
          onChange={(e) => setF({ ...f, entidadId: e.target.value })}
          style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
        >
          <option value="">Lugar / entidad / taller (opcional)</option>
          {entidades.map((e) => (
            <option key={e.docId} value={e.docId}>{e.name}</option>
          ))}
        </select>
        <input
          className="despensa-mono"
          type="number"
          min="0"
          placeholder="Avisar (días antes)"
          value={f.diasAviso}
          onChange={(e) => setF({ ...f, diasAviso: e.target.value })}
          style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
        />
      </div>

      <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1.5fr 1fr", gap: 8, marginBottom: 8 }}>
        <select
          value={f.categoriaGasto}
          onChange={(e) => setF({ ...f, categoriaGasto: e.target.value })}
          style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
        >
          <option value="">Vincular a categoría de gasto (opcional)…</option>
          {(categoriasGasto || []).map((c) => (
            <option key={c.id} value={c.nombre}>{c.nombre}</option>
          ))}
        </select>
        <input
          className="despensa-mono"
          type="number"
          step="0.01"
          min="0"
          placeholder="Monto estimado"
          value={f.montoEstimado}
          onChange={(e) => setF({ ...f, montoEstimado: e.target.value })}
          style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
        />
      </div>

      {f.fecha && (() => {
        const info = clasificarFecha(f.fecha, diasCobro);
        return (
          <div style={{ fontSize: 11.5, background: "var(--sage-bg)", color: "var(--sage)", padding: "6px 10px", borderRadius: 8, marginTop: -2, marginBottom: 8, display: "flex", alignItems: "center", gap: 6 }}>
            <Calendar size={13} />
            <span>Asignado a: <strong>Quincena {info.quincena} de {MESES[info.month - 1]} {info.year}</strong> del Presupuesto</span>
          </div>
        );
      })()}

      {f.categoriaGasto && (
        <div style={{ fontSize: 11, color: "var(--ink-soft)", marginTop: -4, marginBottom: 8 }}>
          Este monto se sumará automáticamente al Presupuesto mensual, en la quincena que corresponda a la fecha.
        </div>
      )}

      {isEdit && (
        <div style={{ marginBottom: 8 }}>
          <select
            value={f.estado}
            onChange={(e) => setF({ ...f, estado: e.target.value })}
            style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
          >
            {ESTADOS.map((e) => (
              <option key={e} value={e}>{e}</option>
            ))}
          </select>
        </div>
      )}

      <input
        placeholder="Notas (opcional)"
        value={f.notas}
        onChange={(e) => setF({ ...f, notas: e.target.value })}
        style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, marginBottom: 10 }}
      />

      <div style={{ display: "flex", gap: 8 }}>
        <button
          onClick={onSave}
          disabled={savingFlag}
          style={{ display: "flex", alignItems: "center", gap: 6, padding: "7px 16px", fontSize: 13, fontWeight: 500, background: "var(--sage)", color: "#fff", border: "none", borderRadius: 8, cursor: savingFlag ? "not-allowed" : "pointer" }}
        >
          {isEdit ? <Check size={14} /> : <Plus size={14} />} {savingFlag ? "Guardando…" : isEdit ? "Guardar cambios" : "Guardar evento"}
        </button>
        {onCancel && (
          <button
            onClick={onCancel}
            style={{ padding: "7px 16px", fontSize: 13, fontWeight: 500, background: "var(--card)", color: "var(--ink-soft)", border: "1px solid var(--line)", borderRadius: 8, cursor: "pointer" }}
          >
            Cancelar
          </button>
        )}
      </div>
      {error && <div style={{ marginTop: 10, fontSize: 12, color: "var(--stamp)" }}>{error}</div>}
    </div>
  );

  const renderEvento = (e) => {
    const Icon = TIPO_ICONS[e.tipo] || Calendar;
    const dias = diasHasta(e.fecha);
    const isEditing = editingId === e.id;

    if (isEditing) {
      return <div key={e.id}>{renderForm(editForm, setEditForm, saveEdit, editSaving, editError, cancelEdit, true)}</div>;
    }

    if (e.esVacacionSintetica) {
      return (
        <div
          key={e.id}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            padding: "10px 12px",
            background: "var(--card)",
            border: "1px solid var(--line)",
            borderRadius: 10,
          }}
        >
          <div style={{ "--cal-icon-cutout": "var(--sage-bg)", "--nav-icon-cutout": "var(--sage-bg)", width: 30, height: 30, borderRadius: "50%", background: "var(--sage-bg)", color: "var(--sage)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
            <Icon size={15} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 14, fontWeight: 500 }}>{e.titulo}</div>
            <div style={{ fontSize: 11, color: "var(--ink-soft)" }}>Vacaciones · gestiónalo en Presupuesto → Vacaciones</div>
          </div>
        </div>
      );
    }

    if (e.esMembresiaSintetica) {
      return (
        <div
          key={e.id}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            padding: "10px 12px",
            background: "var(--card)",
            border: "1px solid var(--line)",
            borderRadius: 10,
          }}
        >
          <div style={{ "--cal-icon-cutout": "var(--amber-bg)", width: 30, height: 30, borderRadius: "50%", background: "var(--amber-bg)", color: "var(--amber)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
            <IconoAgendaDestello size={15} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 14, fontWeight: 500 }}>{e.titulo}</div>
            <div style={{ fontSize: 11, color: "var(--ink-soft)" }}>{e.notas}</div>
          </div>
        </div>
      );
    }

    let etiqueta = null;
    if (e.estado === "Pendiente" && dias != null) {
      if (dias < 0) etiqueta = { text: "Pasado", color: "var(--ink-soft)", bg: "var(--line-soft)" };
      else if (dias === 0) etiqueta = { text: "Hoy", color: "var(--stamp)", bg: "var(--stamp-bg)" };
      else if (dias === 1) etiqueta = { text: "Mañana", color: "var(--stamp)", bg: "var(--stamp-bg)" };
      else if (dias <= 7) etiqueta = { text: `En ${dias} días`, color: "var(--amber)", bg: "var(--amber-bg)" };
      else etiqueta = { text: `En ${dias} días`, color: "var(--ink-soft)", bg: "var(--line-soft)" };
    } else if (e.estado === "Completado") {
      etiqueta = { text: "Completado", color: "var(--sage)", bg: "var(--sage-bg)" };
    } else if (e.estado === "Cancelado") {
      etiqueta = { text: "Cancelado", color: "var(--ink-soft)", bg: "var(--line-soft)" };
    }

    const esSupermercado = e.tipo === "Compra en supermercado";
    const ordenAsociadaId = esSupermercado ? resolverOrdenIdEvento(e) : null;

    return (
      <div
        key={e.id}
        data-record-id={e.id}
        onDoubleClick={
          esSupermercado && onOpenOrden
            ? () => onOpenOrden(ordenAsociadaId)
            : undefined
        }
        title={esSupermercado && onOpenOrden ? "Doble clic para abrir la orden asociada" : undefined}
        style={{
          background: esSupermercado ? "var(--cal-super-bg)" : "var(--card)",
          border: `1px solid ${esSupermercado ? "var(--cal-super-border)" : "var(--line)"}`,
          borderRadius: 10,
          padding: "12px 14px",
          cursor: esSupermercado && onOpenOrden ? "pointer" : undefined,
        }}
      >
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
          <div style={{ display: "flex", alignItems: "flex-start", gap: 10, minWidth: 0 }}>
            <div
              style={{
                "--cal-icon-cutout": esSupermercado ? "var(--card)" : "var(--sage-bg)",
                "--nav-icon-cutout": esSupermercado ? "var(--card)" : "var(--sage-bg)",
                width: 30,
                height: 30,
                borderRadius: "50%",
                background: esSupermercado ? "var(--card)" : "var(--sage-bg)",
                color: esSupermercado ? "var(--cal-super-color)" : "var(--sage)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <Icon size={15} />
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                <span style={{ fontSize: 13.5, fontWeight: 500 }}>{e.titulo}</span>
                {etiqueta && (
                  <span
                    className="despensa-mono"
                    style={{ fontSize: 10, fontWeight: 600, padding: "1px 7px", borderRadius: 12, background: etiqueta.bg, color: etiqueta.color }}
                  >
                    {etiqueta.text}
                  </span>
                )}
              </div>
              <div style={{ fontSize: 11.5, color: "var(--ink-soft)", marginTop: 3, display: "flex", gap: 10, flexWrap: "wrap" }}>
                <span style={{ display: "flex", alignItems: "center", gap: 3 }}>
                  <Calendar size={11} /> {formatDateDisplay(e.fecha)}
                </span>
                {e.hora && (
                  <span style={{ display: "flex", alignItems: "center", gap: 3 }}>
                    <Clock size={11} /> {e.hora}
                  </span>
                )}
                {e.entidadName && (
                  <span style={{ display: "flex", alignItems: "center", gap: 3 }}>
                    <MapPin size={11} /> {e.entidadName}
                  </span>
                )}
                <span>{e.tipo}</span>
              </div>
              {e.categoriaGasto && (
                <div style={{ display: "flex", alignItems: "center", gap: 4, marginTop: 4 }}>
                  <span
                    className="despensa-mono"
                    style={{ fontSize: 10.5, fontWeight: 600, padding: "1px 7px", borderRadius: 12, background: "var(--sage-bg)", color: "var(--sage)" }}
                  >
                    {e.categoriaGasto}{e.montoEstimado != null ? ` · $${e.montoEstimado.toLocaleString("es")}` : ""}
                  </span>
                </div>
              )}
              {(e.tipo === "Mantenimiento de vehículo" || e.tipoMantenimiento) && (
                <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 4, flexWrap: "wrap" }}>
                  <span
                    className="despensa-mono"
                    style={{ fontSize: 10.5, fontWeight: 600, padding: "1px 7px", borderRadius: 12, background: "var(--amber-bg)", color: "var(--amber)", display: "inline-flex", alignItems: "center", gap: 4 }}
                  >
                    <Wrench size={10} /> {e.tipoMantenimiento || "Mantenimiento general"}
                  </span>
                  {e.activoNombre && (
                    <span
                      style={{ fontSize: 10.5, fontWeight: 500, padding: "1px 7px", borderRadius: 12, background: "var(--paper)", border: "1px solid var(--line)", color: "var(--ink)", display: "inline-flex", alignItems: "center", gap: 4 }}
                    >
                      <Car size={10} /> {e.activoNombre}
                    </span>
                  )}
                  {e.kilometraje && (
                    <span style={{ fontSize: 10.5, color: "var(--ink-soft)" }}>
                      {Number(e.kilometraje).toLocaleString()} km
                    </span>
                  )}
                </div>
              )}
              {e.fecha && e.montoEstimado && (() => {
                const info = clasificarFecha(e.fecha, diasCobro);
                return (
                  <div style={{ fontSize: 10.5, color: "var(--sage)", marginTop: 3 }}>
                    Presupuesto: <strong>Quincena {info.quincena} · {MESES[info.month - 1]} {info.year}</strong>
                  </div>
                );
              })()}
              {e.notas && <div style={{ fontSize: 11.5, color: "var(--ink-soft)", marginTop: 4 }}>{e.notas}</div>}
              {esSupermercado && onOpenOrden && (
                <div style={{ marginTop: 8 }}>
                  <button
                    type="button"
                    onClick={() => onOpenOrden(ordenAsociadaId)}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 5,
                      padding: "4px 10px",
                      fontSize: 11.5,
                      fontWeight: 600,
                      color: "var(--cal-super-color)",
                      background: "var(--card)",
                      border: "1px solid var(--cal-super-border)",
                      borderRadius: 7,
                      cursor: "pointer",
                    }}
                  >
                    <IconoAgendaCompras size={12} />
                    {ordenAsociadaId
                      ? `Abrir orden${e.ordenFolio ? ` ${e.ordenFolio}` : ""}`
                      : "Ir a órdenes de compra"}
                  </button>
                </div>
              )}
            </div>
          </div>
          <div style={{ display: "flex", gap: 2, flexShrink: 0 }}>
            {e.estado === "Pendiente" && (
              <button
                onClick={() => marcarCompletado(e)}
                title="Marcar como completado"
                style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 28, height: 28, background: "transparent", color: "var(--sage)", border: "none", borderRadius: 6, cursor: "pointer" }}
              >
                <Check size={15} />
              </button>
            )}
            <button
              onClick={() => startEdit(e)}
              title="Editar"
              style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 28, height: 28, background: "transparent", color: "var(--ink-soft)", border: "none", borderRadius: 6, cursor: "pointer" }}
            >
              <Pencil size={14} />
            </button>
            <button
              onClick={async () => {
                if (await confirm("¿Eliminar este evento?")) deleteEvento(e.id);
              }}
              title="Eliminar"
              style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 28, height: 28, background: "transparent", color: "var(--stamp)", border: "none", borderRadius: 6, cursor: "pointer" }}
            >
              <Trash2 size={14} />
            </button>
          </div>
        </div>
      </div>
    );
  };

  const eventosDelDiaSeleccionado = eventosPorFecha[selectedDate] || [];

  return (
    <div>
      <div
        onTouchStart={handleCalendarTouchStart}
        onTouchMove={handleCalendarTouchMove}
        onTouchEnd={handleCalendarTouchEnd}
        onTouchCancel={handleCalendarTouchEnd}
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 10,
          marginBottom: 14,
          touchAction: "pan-y",
        }}
      >
        <button
          onClick={irMesAnterior}
          title="Mes anterior"
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: 32,
            height: 32,
            border: "1px solid var(--line)",
            borderRadius: 8,
            background: "var(--card)",
            color: "var(--ink-soft)",
            cursor: "pointer",
            transition: "background-color 0.14s ease, color 0.14s ease",
          }}
        >
          <ChevronLeft size={18} strokeWidth={2.2} />
        </button>
        <div className="despensa-tab-font" style={{ fontSize: 15, fontWeight: 600, minWidth: 170, textAlign: "center" }}>
          {MESES[viewDate.getMonth()]} {viewDate.getFullYear()}
        </div>
        <button
          onClick={irMesSiguiente}
          title="Mes siguiente"
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: 32,
            height: 32,
            border: "1px solid var(--line)",
            borderRadius: 8,
            background: "var(--card)",
            color: "var(--ink-soft)",
            cursor: "pointer",
            transition: "background-color 0.14s ease, color 0.14s ease",
          }}
        >
          <ChevronRight size={18} strokeWidth={2.2} />
        </button>
        <button
          onClick={irHoy}
          style={{
            padding: "6px 12px",
            fontSize: 11.5,
            fontWeight: 600,
            border: selectedDate === hoy && viewDate.getMonth() === new Date().getMonth() && viewDate.getFullYear() === new Date().getFullYear()
              ? "1px solid var(--sage)"
              : "1px solid var(--line)",
            borderRadius: 8,
            background: selectedDate === hoy && viewDate.getMonth() === new Date().getMonth() && viewDate.getFullYear() === new Date().getFullYear()
              ? "var(--sage-bg)"
              : "var(--card)",
            color: selectedDate === hoy && viewDate.getMonth() === new Date().getMonth() && viewDate.getFullYear() === new Date().getFullYear()
              ? "var(--sage)"
              : "var(--ink-soft)",
            cursor: "pointer",
          }}
        >
          Hoy
        </button>
      </div>

      <div
        className="calendario-card"
        onTouchStart={handleCalendarTouchStart}
        onTouchMove={handleCalendarTouchMove}
        onTouchEnd={handleCalendarTouchEnd}
        onTouchCancel={handleCalendarTouchEnd}
        style={{
          touchAction: "pan-y",
          marginBottom: 16,
          transform: swipeOffset ? `translateX(${swipeOffset}px)` : undefined,
          transition: swipeSettling ? "transform 0.22s ease-out" : "none",
          willChange: swipeOffset ? "transform" : undefined,
        }}
      >
        <div className="calendario-weekdays">
          {DIAS_SEMANA.map((d) => (
            <div key={d} className="calendario-weekday">
              {d}
            </div>
          ))}
        </div>
        <div className="calendario-grid">
          {grilla.map((cell) => {
            const eventosDia = eventosPorFecha[cell.dateStr] || [];
            const esHoy = cell.dateStr === hoy;
            const esSeleccionado = cell.dateStr === selectedDate;
            const cobroInfo = infoCobroParaFecha(cell.dateStr);
            const esDiaCobro = !!cobroInfo;
            const tieneEventoUrgente = eventosDia.some((e) => e.estado === "Pendiente");
            const eventoDestacado = eventosDia.find((e) => e.estado === "Pendiente") || eventosDia[0];
            const IconDia = eventoDestacado ? TIPO_ICONS[eventoDestacado.tipo] || Calendar : null;
            const diaSemanaCell = new Date(cell.dateStr + "T00:00:00").getDay();
            const tareasDia = tareasPorDiaSemana[diaSemanaCell] || [];
            // Para el día que se está pintando, revisa si TODAS las tareas
            // programadas ese día de la semana ya quedaron marcadas para la
            // semana a la que pertenece esa fecha específica (no solo hoy) —
            // así funciona igual de bien en celdas de semanas pasadas.
            const periodoDeEseDia = tareasDia.length > 0 ? periodoDeFecha("Semanal", new Date(cell.dateStr + "T00:00:00")) : null;
            const todasCompletadasEseDia =
              tareasDia.length > 0 &&
              tareasDia.every((h) => (registrosPorHabito[h.id] || []).includes(periodoDeEseDia));
            const tienePagoDeuda = eventosDia.some((e) => e.esTarjetaSintetica || e.esPrestamoSintetico);
            const eventoSupermercado =
              eventosDia.find((e) => e.tipo === "Compra en supermercado" && e.estado !== "Cancelado") || null;
            const esDiaSupermercado = Boolean(eventoSupermercado);
            const turnoSabado = mapaTurnosSabados[cell.dateStr];
            const esDiaTrabajo = Boolean(turnoSabado?.enOficinaInelson);
            const cellClassNames = [
              "calendario-cell",
              !cell.currentMonth ? "calendario-cell--outside" : "",
              esDiaCobro ? "calendario-cell--cobro" : "",
              esDiaSupermercado && !esDiaCobro ? "calendario-cell--supermercado" : "",
              esDiaTrabajo ? "calendario-cell--trabajo" : "",
              esHoy ? "calendario-cell--today" : "",
              esSeleccionado ? "calendario-cell--selected" : "",
            ]
              .filter(Boolean)
              .join(" ");
            const yaMuestraIconoTrabajo = eventoDestacado?.tipo === "Trabajo";
            const yaMuestraIconoSuper = eventoDestacado?.tipo === "Compra en supermercado";
            const tooltipParts = [];
            if (cobroInfo) {
              const fuenteTxt = cobroInfo.fuentesNombres.length > 0 ? ` (${cobroInfo.fuentesNombres.join(", ")})` : "";
              const extraTxt = cobroInfo.extraLabels?.length > 0 ? ` + ${cobroInfo.extraLabels.join(" y ")}` : "";
              const planTxt =
                cobroInfo.asignacionesDia?.length > 0
                  ? ` · ${cobroInfo.asignacionesDia.length} apartado(s) planificados`
                  : "";
              tooltipParts.push(`Día de cobro${extraTxt}${fuenteTxt}${planTxt} · Doble clic para abrir Checklist (${cobroInfo.labelCompleto})`);
            } else if (esDiaSupermercado) {
              tooltipParts.push("Compra en supermercado · Doble clic para abrir la orden asociada");
            } else if (tienePagoDeuda) {
              tooltipParts.push("Día de pago · Doble clic para abrir Checklist de esta quincena");
            }
            if (turnoSabado?.enOficinaInelson) {
              tooltipParts.push("Trabajo en oficina (InelsonV)");
              if (turnoSabado.coincideConJoan) tooltipParts.push("Coincides con Joan (JoanU)");
              if (turnoSabado.companerosEnOficina.length > 0) {
                tooltipParts.push(`Con: ${turnoSabado.companerosEnOficina.join(", ")}`);
              }
            } else if (turnoSabado) {
              tooltipParts.push("Sábado libre (InelsonV)");
              if (turnoSabado.enOficinaJoan) tooltipParts.push("Joan en oficina");
              if (turnoSabado.companerosEnOficina.length > 0) {
                tooltipParts.push(`En oficina: ${turnoSabado.companerosEnOficina.join(", ")}`);
              }
            }
            tooltipParts.push(...eventosDia.map((e) => e.titulo));
            tooltipParts.push(...tareasDia.map((h) => `Tarea: ${h.nombre}`));

            const yaMuestraLibre = eventosDia.some((e) => /s[aá]bado libre/i.test(e.titulo || ""));

            return (
              <button
                key={cell.dateStr}
                type="button"
                onClick={() => handleClickCeldaDia(cell.dateStr)}
                onDoubleClick={() => handleDobleClickCeldaDia(cell.dateStr, cobroInfo, tienePagoDeuda, eventoSupermercado)}
                className={cellClassNames}
                aria-current={esHoy ? "date" : undefined}
                aria-pressed={esSeleccionado}
                title={tooltipParts.join(" · ") || undefined}
              >
                <span
                  className={`despensa-mono calendario-day-num${esHoy ? " calendario-day-num--today" : ""}`}
                >
                  {cell.day}
                </span>
                {esHoy && <span className="calendario-hoy-tag">Hoy</span>}
                <div className="calendario-cell-icons" style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 3, minHeight: 14 }}>
                  {esDiaCobro && (
                    <IconoAgendaRecibo className="calendario-cobro-icon" size={13} />
                  )}
                  {cobroInfo?.extrasDia?.length > 0 && (
                    <IconoAgendaRegalo
                      size={13}
                      style={{ color: "var(--cal-cobro-color)" }}
                    />
                  )}
                  {turnoSabado?.enOficinaInelson && !yaMuestraIconoTrabajo && (
                    <IconoAgendaMaletin
                      size={13}
                      className="calendario-trabajo-icon"
                    />
                  )}
                  {turnoSabado && !turnoSabado.enOficinaInelson && !yaMuestraLibre && (
                    <IconoAgendaSol
                      size={13}
                      style={{ color: "var(--amber)" }}
                    />
                  )}
                  {turnoSabado?.coincideConJoan && (
                    <IconoAgendaUsuarios
                      size={12}
                      style={{ color: "var(--sage)" }}
                    />
                  )}
                  {esDiaSupermercado && !yaMuestraIconoSuper && (
                    <IconoAgendaCompras
                      className="calendario-super-icon"
                      size={13}
                    />
                  )}
                  {IconDia && (
                    <IconDia
                      size={13}
                      style={{
                        color:
                          eventoDestacado?.tipo === "Compra en supermercado"
                            ? "var(--cal-super-color)"
                            : tieneEventoUrgente
                              ? "var(--stamp)"
                              : "var(--sage)",
                      }}
                    />
                  )}
                  {eventosDia.length > 1 && (
                    <span className="despensa-mono" style={{ fontSize: 9.5, fontWeight: 700, color: tieneEventoUrgente ? "var(--stamp)" : "var(--sage)" }}>
                      {eventosDia.length}
                    </span>
                  )}
                  {tareasDia.length > 0 &&
                    (todasCompletadasEseDia ? (
                      <IconoAgendaCheck size={13} style={{ color: "var(--sage)" }} />
                    ) : (
                      <IconoAgendaListaTarea size={13} style={{ color: "var(--amber, #d9a441)" }} />
                    ))}
                </div>
                {cobroInfo ? (
                  <span className="calendario-desktop-preview calendario-desktop-preview--cobro">
                    {cobroInfo.labelCorto}
                  </span>
                ) : eventoDestacado ? (
                  <span
                    className={`calendario-desktop-preview${
                      eventoDestacado.tipo === "Compra en supermercado"
                        ? " calendario-desktop-preview--supermercado"
                        : ""
                    }`}
                  >
                    {eventoDestacado.titulo}
                  </span>
                ) : (
                  turnoSabado && (
                    <span
                      className="calendario-desktop-preview"
                      style={{
                        color: turnoSabado.enOficinaInelson
                          ? "var(--cal-trabajo-color)"
                          : "var(--amber)",
                        fontWeight: 600,
                      }}
                    >
                      {turnoSabado.enOficinaInelson
                        ? turnoSabado.coincideConJoan
                          ? "Oficina · Joan"
                          : "Oficina"
                        : "Libre"}
                    </span>
                  )
                )}
              </button>
            );
          })}
        </div>
        <div className="calendario-legend" aria-label="Leyenda del calendario">
          <span className="calendario-legend-item">
            <span
              className="calendario-legend-dot"
              style={{ background: "var(--cal-trabajo-bg)", border: "1px solid var(--cal-trabajo-border)" }}
            />
            Trabajo en oficina
          </span>
          <span className="calendario-legend-item">
            <IconoAgendaSol size={12} style={{ color: "var(--amber)" }} />
            Sábado libre
          </span>
          <span className="calendario-legend-item">
            <IconoAgendaUsuarios size={12} style={{ color: "var(--sage)" }} />
            Con Joan
          </span>
          <span className="calendario-legend-item">
            <span
              className="calendario-legend-dot"
              style={{ background: "var(--cal-cobro-bg)", border: "1px solid var(--cal-cobro-border)" }}
            />
            Día de cobro
          </span>
          <span className="calendario-legend-item">
            <span
              className="calendario-legend-dot"
              style={{ background: "var(--cal-super-bg)", border: "1px solid var(--cal-super-border)" }}
            />
            Compra en supermercado
          </span>
        </div>
      </div>


      {feriadosPendientes.length > 0 && (
        <div style={{ textAlign: "center", marginBottom: 16 }}>
          <button
            onClick={handleCargarFeriados}
            disabled={cargandoFeriados}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "8px 14px",
              fontSize: 12.5,
              fontWeight: 500,
              background: "var(--sage-bg)",
              color: "var(--sage)",
              border: "1px solid var(--sage)",
              borderRadius: 8,
              cursor: cargandoFeriados ? "not-allowed" : "pointer",
            }}
          >
            <IconoAgendaBandera size={13} />
            {cargandoFeriados ? "Agregando…" : `Cargar feriados de RD 2026-2027 (${feriadosPendientes.length})`}
          </button>
          {mensajeFeriados && <div style={{ marginTop: 8, fontSize: 11.5, color: "var(--ink-soft)" }}>{mensajeFeriados}</div>}
        </div>
      )}

      {turnosSabados.length > 0 && (
        <div
          style={{
            background: "var(--card)",
            border: "1px solid var(--line)",
            borderRadius: 10,
            padding: 12,
            marginBottom: 16,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", minWidth: 0 }}>
              <span
                style={{
                  "--cal-icon-cutout": "var(--cal-trabajo-bg)",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  width: 28,
                  height: 28,
                  borderRadius: 8,
                  background: "var(--cal-trabajo-bg)",
                  color: "var(--cal-trabajo-color)",
                  flexShrink: 0,
                }}
              >
                <IconoAgendaMaletin size={15} />
              </span>
              <span style={{ fontSize: 12.5, fontWeight: 600 }}>Sábados · InelsonV</span>
              <span
                className="despensa-mono"
                style={{ fontSize: 11, fontWeight: 600, padding: "2px 8px", borderRadius: 12, background: "var(--cal-trabajo-bg)", color: "var(--cal-trabajo-color)" }}
              >
                {resumenSabados.totalEnOficina} en oficina
              </span>
              <span
                className="despensa-mono"
                style={{ fontSize: 11, fontWeight: 600, padding: "2px 8px", borderRadius: 12, background: "var(--amber-bg)", color: "var(--amber)", display: "inline-flex", alignItems: "center", gap: 4 }}
              >
                <IconoAgendaSol size={11} /> {resumenSabados.totalLibres} libres
              </span>
              <span
                className="despensa-mono"
                style={{ fontSize: 11, fontWeight: 600, padding: "2px 8px", borderRadius: 12, background: "var(--sage-bg)", color: "var(--sage)", display: "inline-flex", alignItems: "center", gap: 4 }}
              >
                <IconoAgendaUsuarios size={11} /> {resumenSabados.totalCoincidenJoan} con Joan
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowPanelSabados((v) => !v)}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
                padding: "5px 10px",
                fontSize: 11.5,
                fontWeight: 500,
                background: "var(--paper)",
                color: "var(--ink-soft)",
                border: "1px solid var(--line)",
                borderRadius: 8,
                cursor: "pointer",
              }}
            >
              {showPanelSabados ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
              {showPanelSabados ? "Ocultar" : "Ver detalle"}
            </button>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginTop: 9, fontSize: 11.5, color: "var(--ink-soft)" }}>
            {resumenSabados.proximoOficina && (
              <button
                type="button"
                onClick={() => irAFecha(resumenSabados.proximoOficina.fecha)}
                style={{
                  background: "var(--blue-bg)",
                  border: "1px solid var(--blue)",
                  borderRadius: 7,
                  padding: "4px 8px",
                  fontSize: 11.5,
                  color: "var(--blue)",
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 4,
                }}
              >
                <IconoAgendaMaletin size={11} />
                Próximo oficina: <strong className="despensa-mono">{formatDateDisplay(resumenSabados.proximoOficina.fecha)}</strong>
              </button>
            )}
            {resumenSabados.proximoLibre && (
              <button
                type="button"
                onClick={() => irAFecha(resumenSabados.proximoLibre.fecha)}
                style={{
                  background: "var(--amber-bg)",
                  border: "1px solid var(--amber)",
                  borderRadius: 7,
                  padding: "4px 8px",
                  fontSize: 11.5,
                  color: "var(--amber)",
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 4,
                }}
              >
                <IconoAgendaSol size={11} />
                Próximo libre: <strong className="despensa-mono">{formatDateDisplay(resumenSabados.proximoLibre.fecha)}</strong>
              </button>
            )}
            {resumenSabados.proximaCoincidenciaJoan && (
              <button
                type="button"
                onClick={() => irAFecha(resumenSabados.proximaCoincidenciaJoan.fecha)}
                style={{
                  background: "var(--sage-bg)",
                  border: "1px solid var(--sage)",
                  borderRadius: 7,
                  padding: "4px 8px",
                  fontSize: 11.5,
                  color: "var(--sage)",
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 4,
                }}
              >
                <IconoAgendaUsuarios size={11} />
                Con Joan: <strong className="despensa-mono">{formatDateDisplay(resumenSabados.proximaCoincidenciaJoan.fecha)}</strong>
              </button>
            )}
            {sabadosPendientesAgendar.length > 0 && (
              <button
                type="button"
                onClick={() => agendarTurnosSabados(sabadosPendientesAgendar)}
                disabled={agendandoSabados}
                style={{
                  marginLeft: "auto",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                  padding: "5px 10px",
                  fontSize: 11.5,
                  fontWeight: 600,
                  background: "var(--blue)",
                  color: "#fff",
                  border: "none",
                  borderRadius: 7,
                  cursor: agendandoSabados ? "not-allowed" : "pointer",
                }}
              >
                <IconoAgendaMaletin size={12} />
                {agendandoSabados ? "Agendando…" : `Agendar oficina (${sabadosPendientesAgendar.length})`}
              </button>
            )}
          </div>

          {mensajeSabados && (
            <div style={{ marginTop: 8, fontSize: 11.5, color: "var(--sage)" }}>{mensajeSabados}</div>
          )}

          {showPanelSabados && (
            <div style={{ marginTop: 11, paddingTop: 10, borderTop: "1px solid var(--line)" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginBottom: 9 }}>
                {[
                  { id: "joan", label: `Con Joan (${resumenSabados.coincidenTodos.length})`, color: "var(--sage)", bg: "var(--sage-bg)" },
                  { id: "oficina", label: `En oficina (${resumenSabados.enOficinaTodos.length})`, color: "var(--blue)", bg: "var(--blue-bg)" },
                  { id: "libres", label: `Libres (${resumenSabados.libresTodos.length})`, color: "var(--amber)", bg: "var(--amber-bg)" },
                ].map((tab) => {
                  const activo = tabSabados === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setTabSabados(tab.id)}
                      style={{
                        padding: "5px 10px",
                        fontSize: 11.5,
                        fontWeight: activo ? 700 : 500,
                        borderRadius: 7,
                        border: activo ? `1.5px solid ${tab.color}` : "1px solid var(--line)",
                        background: activo ? tab.bg : "var(--paper)",
                        color: activo ? tab.color : "var(--ink-soft)",
                        cursor: "pointer",
                      }}
                    >
                      {tab.label}
                    </button>
                  );
                })}
                {tabSabados === "libres" && libresPendientesAgendar.length > 0 && (
                  <button
                    type="button"
                    onClick={() => agendarSabadosLibres(libresPendientesAgendar)}
                    disabled={agendandoSabados}
                    style={{
                      marginLeft: "auto",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 5,
                      padding: "5px 10px",
                      fontSize: 11.5,
                      fontWeight: 600,
                      background: "var(--amber)",
                      color: "#1a1a1a",
                      border: "none",
                      borderRadius: 7,
                      cursor: agendandoSabados ? "not-allowed" : "pointer",
                    }}
                  >
                    <IconoAgendaSol size={12} />
                    {agendandoSabados ? "Agendando…" : `Agendar libres (${libresPendientesAgendar.length})`}
                  </button>
                )}
              </div>

              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 10 }}>
                {(tabSabados === "joan"
                  ? resumenSabados.coincidenTodos
                  : tabSabados === "oficina"
                    ? resumenSabados.enOficinaTodos
                    : resumenSabados.libresTodos
                ).map((t) => {
                  const yaPaso = t.fecha < hoy;
                  const chipColor =
                    tabSabados === "joan" ? "var(--sage)" : tabSabados === "oficina" ? "var(--blue)" : "var(--amber)";
                  const chipBg =
                    tabSabados === "joan" ? "var(--sage-bg)" : tabSabados === "oficina" ? "var(--blue-bg)" : "var(--amber-bg)";
                  return (
                    <button
                      key={t.fecha}
                      type="button"
                      onClick={() => irAFecha(t.fecha)}
                      title={
                        tabSabados === "libres"
                          ? t.companerosEnOficina.length > 0
                            ? `Libre · En oficina: ${t.companerosEnOficina.join(", ")}`
                            : "Libre · Sin equipo en oficina"
                          : t.coincideConJoan
                            ? "En oficina · Coincides con Joan"
                            : "En oficina"
                      }
                      style={{
                        padding: "4px 9px",
                        fontSize: 11,
                        fontWeight: 600,
                        borderRadius: 7,
                        border: t.fecha === selectedDate ? `1.5px solid ${chipColor}` : "1px solid var(--line)",
                        background: yaPaso ? "var(--paper)" : chipBg,
                        color: yaPaso ? "var(--ink-soft)" : chipColor,
                        opacity: yaPaso ? 0.7 : 1,
                        cursor: "pointer",
                      }}
                      className="despensa-mono"
                    >
                      {formatDateDisplay(t.fecha)}
                      {tabSabados === "oficina" && t.coincideConJoan ? " · Joan" : ""}
                    </button>
                  );
                })}
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <button
                  type="button"
                  onClick={() => setShowImportSabados((v) => !v)}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 5,
                    padding: "5px 10px",
                    fontSize: 11.5,
                    fontWeight: 500,
                    background: "var(--paper)",
                    color: "var(--ink)",
                    border: "1px solid var(--line)",
                    borderRadius: 7,
                    cursor: "pointer",
                  }}
                >
                  <Upload size={12} /> {showImportSabados ? "Cerrar importador" : "Actualizar desde CSV"}
                </button>
                <span style={{ fontSize: 11, color: "var(--ink-soft)" }}>
                  {resumenSabados.totalSabados} sábados cargados · Haz clic en una fecha para saltar a ella.
                </span>
              </div>

              {showImportSabados && (
                <div style={{ marginTop: 9, background: "var(--paper)", border: "1px solid var(--line)", borderRadius: 8, padding: 10 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
                    <label
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 5,
                        padding: "5px 10px",
                        fontSize: 11.5,
                        fontWeight: 600,
                        background: "var(--card)",
                        color: "var(--ink)",
                        border: "1px solid var(--line)",
                        borderRadius: 7,
                        cursor: "pointer",
                      }}
                    >
                      <Upload size={12} /> Subir archivo CSV
                      <input type="file" accept=".csv,.tsv,.txt" onChange={handleArchivoSabados} style={{ display: "none" }} />
                    </label>
                    <button
                      type="button"
                      onClick={handleRestaurarSabados}
                      style={{
                        padding: "5px 10px",
                        fontSize: 11.5,
                        background: "transparent",
                        color: "var(--ink-soft)",
                        border: "1px solid var(--line)",
                        borderRadius: 7,
                        cursor: "pointer",
                      }}
                    >
                      Restaurar archivo original
                    </button>
                  </div>
                  <textarea
                    rows={4}
                    placeholder="O pega aquí el contenido copiado de la hoja de Google Sheets (con encabezados)…"
                    value={csvTextoSabados}
                    onChange={(e) => setCsvTextoSabados(e.target.value)}
                    style={{ width: "100%", padding: 8, border: "1px solid var(--line)", borderRadius: 7, fontSize: 11.5, background: "var(--card)", color: "var(--ink)", resize: "vertical" }}
                  />
                  {errorImportSabados && (
                    <div style={{ marginTop: 6, fontSize: 11.5, color: "var(--stamp)" }}>{errorImportSabados}</div>
                  )}
                  <div style={{ marginTop: 8, display: "flex", justifyContent: "flex-end" }}>
                    <button
                      type="button"
                      onClick={() => handleImportarSabadosCSV(csvTextoSabados)}
                      disabled={!csvTextoSabados.trim()}
                      style={{
                        padding: "6px 12px",
                        fontSize: 11.5,
                        fontWeight: 600,
                        background: "var(--sage)",
                        color: "#fff",
                        border: "none",
                        borderRadius: 7,
                        cursor: csvTextoSabados.trim() ? "pointer" : "not-allowed",
                        opacity: csvTextoSabados.trim() ? 1 : 0.6,
                      }}
                    >
                      Guardar horario
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {(
        <div style={{ background: "var(--card)", border: "1px solid var(--line)", borderRadius: 10, padding: 12, marginBottom: 16 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: 600 }}>
              <IconoAgendaListaTarea size={14} style={{ color: "var(--sage)" }} /> Tareas recurrentes
            </div>
            <button
              onClick={() => setShowFormTarea((s) => !s)}
              style={{ display: "flex", alignItems: "center", gap: 4, padding: "5px 10px", fontSize: 11.5, fontWeight: 500, background: showFormTarea ? "var(--paper)" : "var(--sage)", color: showFormTarea ? "var(--ink-soft)" : "#fff", border: "none", borderRadius: 8, cursor: "pointer" }}
            >
              {showFormTarea ? <X size={12} /> : <Plus size={12} />} {showFormTarea ? "Cancelar" : "Nueva tarea"}
            </button>
          </div>

          {showFormTarea && (
            <div style={{ background: "var(--paper)", borderRadius: 8, padding: 10, marginBottom: 10 }}>
              <input
                autoFocus
                placeholder="Nombre, ej. Limpieza del baño"
                value={nombreTarea}
                onChange={(e) => setNombreTarea(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleCrearTarea()}
                style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, marginBottom: 8 }}
              />
              <div style={{ fontSize: 11, color: "var(--ink-soft)", marginBottom: 6 }}>¿Qué día de la semana? (se repite todas las semanas, en todos los meses)</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 10 }}>
                {DIAS_SEMANA_LABEL.map((label, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setDiaTarea(idx)}
                    style={{
                      padding: "6px 10px",
                      fontSize: 11.5,
                      fontWeight: 500,
                      borderRadius: 20,
                      border: diaTarea === idx ? "2px solid var(--sage)" : "1px solid var(--line)",
                      background: diaTarea === idx ? "var(--sage-bg)" : "var(--card)",
                      color: diaTarea === idx ? "var(--sage)" : "var(--ink-soft)",
                      cursor: "pointer",
                      textTransform: "capitalize",
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {errorTarea && <div style={{ fontSize: 11.5, color: "var(--stamp)", marginBottom: 8 }}>{errorTarea}</div>}
              <button
                onClick={handleCrearTarea}
                disabled={savingTarea}
                style={{ display: "flex", alignItems: "center", gap: 6, padding: "8px 16px", fontSize: 12.5, fontWeight: 600, background: "var(--sage)", color: "#fff", border: "none", borderRadius: 8, cursor: savingTarea ? "not-allowed" : "pointer" }}
              >
                <Check size={13} /> {savingTarea ? "Guardando…" : "Crear tarea"}
              </button>
            </div>
          )}

          {tareasHabitos.length === 0 && !showFormTarea && (
            <div style={{ fontSize: 11.5, color: "var(--ink-soft)", textAlign: "center", padding: "8px 0" }}>
              Todavía no tienes tareas recurrentes.
            </div>
          )}

          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {tareasHabitos.map((h) =>
              editandoTareaId === h.id ? (
                <div key={h.id} style={{ padding: "10px", borderRadius: 8, background: "var(--paper)" }}>
                  <input
                    autoFocus
                    value={editNombreTarea}
                    onChange={(e) => setEditNombreTarea(e.target.value)}
                    style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, marginBottom: 8 }}
                  />
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 10 }}>
                    {DIAS_SEMANA_LABEL.map((label, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setEditDiaTarea(idx)}
                        style={{
                          padding: "6px 10px",
                          fontSize: 11.5,
                          fontWeight: 500,
                          borderRadius: 20,
                          border: editDiaTarea === idx ? "2px solid var(--sage)" : "1px solid var(--line)",
                          background: editDiaTarea === idx ? "var(--sage-bg)" : "var(--card)",
                          color: editDiaTarea === idx ? "var(--sage)" : "var(--ink-soft)",
                          cursor: "pointer",
                          textTransform: "capitalize",
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <div style={{ display: "flex", gap: 8 }}>
                    <button
                      onClick={handleGuardarEdicionTarea}
                      disabled={savingTarea}
                      style={{ display: "flex", alignItems: "center", gap: 5, padding: "7px 14px", fontSize: 12, fontWeight: 600, background: "var(--sage)", color: "#fff", border: "none", borderRadius: 8, cursor: "pointer" }}
                    >
                      <Check size={12} /> Guardar
                    </button>
                    <button
                      onClick={cancelarEdicionTarea}
                      style={{ padding: "7px 14px", fontSize: 12, fontWeight: 500, background: "var(--card)", color: "var(--ink-soft)", border: "1px solid var(--line)", borderRadius: 8, cursor: "pointer" }}
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              ) : (
                <div
                  key={h.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 10,
                    padding: "8px 10px",
                    borderRadius: 8,
                    background: "var(--paper)",
                  }}
                >
                  <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                    <span style={{ fontSize: 13, fontWeight: 500 }}>{h.nombre}</span>
                    <span style={{ fontSize: 10.5, color: "var(--ink-soft)" }}>
                      {h.etiquetaFrecuencia} · Racha: {h.racha}
                    </span>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <button
                      onClick={() => abrirEdicionTarea(h)}
                      title="Editar"
                      style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 28, height: 28, background: "transparent", border: "1px solid var(--line)", borderRadius: 8, color: "var(--ink-soft)", cursor: "pointer" }}
                    >
                      <Pencil size={13} />
                    </button>
                    <button
                      onClick={() => handleEliminarTarea(h)}
                      title="Eliminar"
                      style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 28, height: 28, background: "transparent", border: "1px solid var(--line)", borderRadius: 8, color: "var(--stamp)", cursor: "pointer" }}
                    >
                      <Trash2 size={13} />
                    </button>
                    <button
                      onClick={() => handleToggleTarea(h)}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 5,
                        padding: "6px 12px",
                        fontSize: 11.5,
                        fontWeight: 600,
                        borderRadius: 8,
                        border: h.cumplidoHoy ? "1px solid var(--sage)" : "1px solid var(--line)",
                        background: h.cumplidoHoy ? "var(--sage-bg)" : "var(--card)",
                        color: h.cumplidoHoy ? "var(--sage)" : "var(--ink-soft)",
                        cursor: "pointer",
                      }}
                    >
                      <Check size={13} /> {h.cumplidoHoy ? "Hecho" : "Marcar"}
                    </button>
                  </div>
                </div>
              )
            )}
          </div>
        </div>
      )}

      <div style={{ marginBottom: 16 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10, flexWrap: "wrap", gap: 8 }}>
          <div className="despensa-tab-font" style={{ fontSize: 13.5, fontWeight: 600 }}>
            {formatDateDisplay(selectedDate)}
            {selectedDate === hoy && <span style={{ color: "var(--stamp)", fontWeight: 500, fontSize: 11.5 }}> · Hoy</span>}
          </div>
          <button
            onClick={abrirFormularioParaSeleccion}
            style={{ display: "flex", alignItems: "center", gap: 6, padding: "7px 12px", fontSize: 12.5, fontWeight: 500, background: "var(--ink)", color: "var(--paper)", border: "none", borderRadius: 8, cursor: "pointer" }}
          >
            <Plus size={13} /> Agregar evento este día
          </button>
        </div>

        {showForm && renderForm(form, setForm, handleAdd, saving, formError, () => setShowForm(false), false)}

        {(() => {
          const cobroSeleccionado = infoCobroParaFecha(selectedDate);
          const turnoSeleccionado = mapaTurnosSabados[selectedDate];
          const turnoYaAgendado = turnoSeleccionado ? fechasTrabajoAgendadas.has(turnoSeleccionado.fecha) : false;
          return (
            <>
              {cobroSeleccionado && (
                <div
                  role={onOpenChecklist ? "button" : undefined}
                  tabIndex={onOpenChecklist ? 0 : undefined}
                  onDoubleClick={() => onOpenChecklist && onOpenChecklist(cobroSeleccionado.periodo)}
                  onKeyDown={(e) => {
                    if (onOpenChecklist && e.key === "Enter") {
                      e.preventDefault();
                      onOpenChecklist(cobroSeleccionado.periodo);
                    }
                  }}
                  title={onOpenChecklist ? "Doble clic para ver el detalle del Checklist de pagos" : undefined}
                  style={{
                    width: "100%",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 10,
                    padding: "11px 13px",
                    marginBottom: 10,
                    background: "var(--cal-cobro-bg)",
                    border: "1px solid var(--cal-cobro-border)",
                    borderRadius: 10,
                    cursor: onOpenChecklist ? "pointer" : "default",
                    textAlign: "left",
                    color: "var(--ink)",
                    userSelect: "none",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                    <div
                      style={{
                        "--cal-icon-cutout": "var(--card)",
                        width: 32,
                        height: 32,
                        borderRadius: "50%",
                        background: "var(--card)",
                        color: "var(--cal-cobro-color)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                      }}
                    >
                      <IconoAgendaRecibo size={16} />
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 13.5, fontWeight: 700, color: "var(--cal-cobro-color)" }}>
                        Día de cobro{cobroSeleccionado.extraLabels?.length > 0 ? ` + ${cobroSeleccionado.extraLabels.join(" + ")}` : ""}
                        {cobroSeleccionado.fuentesNombres.length > 0 ? ` · ${cobroSeleccionado.fuentesNombres.join(", ")}` : ""}
                      </div>
                      {cobroSeleccionado.extrasDia?.length > 0 && (
                        <div style={{ fontSize: 11.5, color: "var(--ink)", marginTop: 2 }}>
                          {cobroSeleccionado.extrasDia.map((ex, i) => (
                            <div key={`${ex.label}-${i}`}>
                              <strong>{ex.label}:</strong> ${ex.monto.toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              {ex.totalConNormal > ex.monto && ` (Total con salario normal: $${ex.totalConNormal.toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 })})`}
                            </div>
                          ))}
                        </div>
                      )}
                      {cobroSeleccionado.asignacionesDia?.length > 0 && (
                        <div style={{ fontSize: 11.5, color: "var(--ink)", marginTop: 4 }}>
                          <strong>Plan asignado:</strong>{" "}
                          {cobroSeleccionado.asignacionesDia
                            .map((a) => `${a.destinoNombre} ($${(Number(a.montoDOP) || 0).toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 })})`)
                            .join(" · ")}
                        </div>
                      )}
                      <div style={{ fontSize: 11.5, color: "var(--ink-soft)" }}>
                        Doble clic para ver el detalle del Checklist · <strong>{cobroSeleccionado.labelCompleto}</strong>
                      </div>
                    </div>
                  </div>
                  <ArrowRight size={16} style={{ color: "var(--cal-cobro-color)", flexShrink: 0 }} />
                </div>
              )}

              {turnoSeleccionado && (
                <div
                  style={{
                    width: "100%",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 10,
                    padding: "11px 13px",
                    marginBottom: 10,
                    background: turnoSeleccionado.enOficinaInelson ? "var(--cal-trabajo-bg)" : "var(--amber-bg)",
                    border: turnoSeleccionado.enOficinaInelson ? "1px solid var(--cal-trabajo-border)" : "1px solid var(--amber)",
                    borderRadius: 10,
                    flexWrap: "wrap",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                    <div
                      style={{
                        "--cal-icon-cutout": "var(--card)",
                        width: 32,
                        height: 32,
                        borderRadius: "50%",
                        background: "var(--card)",
                        color: turnoSeleccionado.enOficinaInelson ? "var(--cal-trabajo-color)" : "var(--amber)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                      }}
                    >
                      {turnoSeleccionado.enOficinaInelson ? <IconoAgendaMaletin size={15} /> : <IconoAgendaSol size={15} />}
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
                        <span
                          style={{
                            fontSize: 13.5,
                            fontWeight: 700,
                            color: turnoSeleccionado.enOficinaInelson ? "var(--cal-trabajo-color)" : "var(--amber)",
                          }}
                        >
                          {turnoSeleccionado.enOficinaInelson ? "Trabajo en oficina · InelsonV" : "Sábado libre · InelsonV"}
                        </span>
                        {turnoSeleccionado.coincideConJoan && (
                          <span
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 4,
                              fontSize: 11,
                              fontWeight: 700,
                              padding: "2px 8px",
                              borderRadius: 12,
                              background: "var(--sage-bg)",
                              color: "var(--sage)",
                              border: "1px solid var(--sage)",
                            }}
                          >
                            <IconoAgendaUsuarios size={11} /> Coincides con Joan
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: 11.5, color: "var(--ink-soft)", marginTop: 2 }}>
                        {turnoSeleccionado.companerosEnOficina.length > 0 ? (
                          <>
                            En oficina también: <strong>{turnoSeleccionado.companerosEnOficina.join(", ")}</strong>
                            {!turnoSeleccionado.enOficinaInelson && turnoSeleccionado.enOficinaJoan && " (Joan está en oficina)"}
                          </>
                        ) : (
                          "Nadie más del equipo está asignado este sábado."
                        )}
                      </div>
                    </div>
                  </div>
                  {turnoSeleccionado.enOficinaInelson && !turnoYaAgendado && (
                    <button
                      type="button"
                      onClick={() => agendarTurnosSabados([turnoSeleccionado])}
                      disabled={agendandoSabados}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 5,
                        padding: "6px 11px",
                        fontSize: 11.5,
                        fontWeight: 600,
                        background: "var(--blue)",
                        color: "#fff",
                        border: "none",
                        borderRadius: 7,
                        cursor: agendandoSabados ? "not-allowed" : "pointer",
                        flexShrink: 0,
                      }}
                    >
                      <Plus size={12} /> Agendar turno
                    </button>
                  )}
                  {!turnoSeleccionado.enOficinaInelson && !fechasLibresAgendadas.has(turnoSeleccionado.fecha) && (
                    <button
                      type="button"
                      onClick={() => agendarSabadosLibres([turnoSeleccionado])}
                      disabled={agendandoSabados}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 5,
                        padding: "6px 11px",
                        fontSize: 11.5,
                        fontWeight: 600,
                        background: "var(--amber)",
                        color: "#1a1a1a",
                        border: "none",
                        borderRadius: 7,
                        cursor: agendandoSabados ? "not-allowed" : "pointer",
                        flexShrink: 0,
                      }}
                    >
                      <Plus size={12} /> Agendar día libre
                    </button>
                  )}
                </div>
              )}

              {eventosDelDiaSeleccionado.length === 0 && !showForm && !cobroSeleccionado && !turnoSeleccionado ? (
                <div style={{ textAlign: "center", padding: "1.5rem 1rem", color: "var(--ink-soft)", fontSize: 12.5, background: "var(--card)", border: "1px solid var(--line)", borderRadius: 10 }}>
                  No tienes eventos este día.
                </div>
              ) : (
                eventosDelDiaSeleccionado.length > 0 && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    {eventosDelDiaSeleccionado.map(renderEvento)}
                  </div>
                )
              )}
            </>
          );
        })()}
      </div>

      <div>
        <button
          onClick={() => setMostrarLista((s) => !s)}
          style={{ fontSize: 12, color: "var(--ink-soft)", background: "transparent", border: "none", cursor: "pointer", padding: 0, marginBottom: 10 }}
        >
          {mostrarLista ? "Ocultar" : "Ver"} todos los próximos eventos ({proximos.length})
        </button>

        {mostrarLista && (
          <>
            {proximos.length === 0 ? (
              <div style={{ textAlign: "center", padding: "1.5rem 1rem", color: "var(--ink-soft)", fontSize: 12.5 }}>
                Todavía no tienes eventos próximos.
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {proximos.map(renderEvento)}
              </div>
            )}

            {pasados.length > 0 && (
              <div style={{ marginTop: 20 }}>
                <button
                  onClick={() => setMostrarPasados((s) => !s)}
                  style={{ fontSize: 12, color: "var(--ink-soft)", background: "transparent", border: "none", cursor: "pointer", padding: 0 }}
                >
                  {mostrarPasados ? "Ocultar" : "Ver"} eventos pasados ({pasados.length})
                </button>
                {mostrarPasados && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 10, opacity: 0.7 }}>
                    {pasados.map(renderEvento)}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
      {modalGastoEvento && (() => {
        const ev = modalGastoEvento.evento;
        const montoEv = Number(ev.montoEstimado) || 0;
        const evalCuentas = evaluarCuentasParaPago(
          cuentas || [],
          movimientos || [],
          montoEv,
          { entidadPreferidaId: ev.entidadId || null },
          prestamos || []
        );
        const selId = modalGastoEvento.cuentaOrigenId;
        const cuentaSel =
          selId && selId !== "__SIN_CUENTA__"
            ? evalCuentas.cuentas.find((c) => c.id === selId) || null
            : null;
        const saldoInsuficiente = !!(cuentaSel && !cuentaSel.suficiente);
        const confirmarDeshabilitado = modalGastoEvento.saving || !selId || saldoInsuficiente;

        const modalContent = (
          <div
            onClick={async () => {
              const evt = ev;
              setModalGastoEvento(null);
              await preguntarMantenimientoActivo(evt);
            }}
            style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.65)", zIndex: 99999, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{ background: "var(--card)", color: "var(--ink)", border: "1px solid var(--line)", borderRadius: 14, padding: "16px 18px", maxWidth: 420, width: "100%", boxShadow: "0 20px 40px rgba(0,0,0,0.4)" }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                <div style={{ fontSize: 14.5, fontWeight: 700 }}>Registrar gasto del evento</div>
                <button
                  type="button"
                  onClick={async () => {
                    const evt = ev;
                    setModalGastoEvento(null);
                    await preguntarMantenimientoActivo(evt);
                  }}
                  style={{ background: "transparent", border: "none", color: "var(--ink-soft)", cursor: "pointer" }}
                >
                  <X size={16} />
                </button>
              </div>
              <div style={{ fontSize: 12.5, color: "var(--ink-soft)", marginBottom: 10 }}>
                {ev.titulo} · {ev.categoriaGasto} · <strong className="despensa-mono" style={{ color: "var(--ink)" }}>{formatMoney(montoEv)}</strong>
              </div>
              <div style={{ fontSize: 11.5, fontWeight: 600, marginBottom: 4 }}>
                Selecciona la cuenta desde donde vienen los fondos *
              </div>
              <select
                value={selId}
                onChange={(e) => setModalGastoEvento((prev) => ({ ...prev, cuentaOrigenId: e.target.value, error: null }))}
                style={{ width: "100%", padding: "9px 10px", border: `1px solid ${!selId ? "var(--amber)" : saldoInsuficiente ? "var(--stamp)" : "var(--line)"}`, borderRadius: 8, fontSize: 12.5, background: "var(--paper)", marginBottom: 8 }}
              >
                <option value="">— Selecciona la cuenta de origen —</option>
                {evalCuentas.cuentas.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre} ({c.entidadName || "Banco"}) — Disp: {formatMoney(c.saldoDisponible)} {c.suficiente ? "✓ Cubre" : `(Faltan ${formatMoney(c.faltante)})`}
                  </option>
                ))}
                <option value="__SIN_CUENTA__">Efectivo / Sin descontar de mis cuentas</option>
              </select>
              {cuentaSel && (
                <div style={{ fontSize: 11.5, marginBottom: 8, fontWeight: 600, color: cuentaSel.suficiente ? "var(--sage)" : "var(--stamp)" }}>
                  {cuentaSel.suficiente
                    ? `Disponible: ${formatMoney(cuentaSel.saldoDisponible)} → Quedará en ${formatMoney(cuentaSel.saldoDisponible - montoEv)}`
                    : `Saldo insuficiente en ${cuentaSel.nombre}: solo tienes ${formatMoney(cuentaSel.saldoDisponible)} disponibles.`}
                </div>
              )}
              {modalGastoEvento.error && <div style={{ fontSize: 11.5, color: "var(--stamp)", marginBottom: 8 }}>{modalGastoEvento.error}</div>}
              <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                <button
                  type="button"
                  onClick={async () => {
                    const evt = ev;
                    setModalGastoEvento(null);
                    await preguntarMantenimientoActivo(evt);
                  }}
                  style={{ flex: 1, padding: "9px 12px", borderRadius: 8, border: "1px solid var(--line)", background: "transparent", color: "var(--ink-soft)", fontSize: 12.5, cursor: "pointer" }}
                >
                  No registrar
                </button>
                <button
                  type="button"
                  disabled={confirmarDeshabilitado}
                  onClick={async () => {
                    const ctaReal = selId && selId !== "__SIN_CUENTA__" ? cuentaSel : null;
                    if (ctaReal) {
                      const saldos = calcularSaldosCuentas(cuentas || [], movimientos || [], prestamos || []);
                      const disp = saldos[ctaReal.id]?.saldoDisponible || 0;
                      if (disp + 0.001 < montoEv) {
                        setModalGastoEvento((prev) => ({ ...prev, error: `Fondos insuficientes en ${ctaReal.nombre}` }));
                        return;
                      }
                    }
                    setModalGastoEvento((prev) => ({ ...prev, saving: true }));
                    try {
                      await addMovimiento({
                        type: "Gasto",
                        category: ev.categoriaGasto,
                        amount: montoEv,
                        description: ev.titulo,
                        date: todayStr(),
                        clasificacion: "Variable",
                        metodoPago: ctaReal ? "Transferencia" : "Efectivo",
                        entidadId: ev.entidadId || null,
                        entidadName: ev.entidadName || "",
                        cuentaOrigenId: ctaReal ? ctaReal.id : null,
                        cuentaOrigenNombre: ctaReal ? ctaReal.nombre : "",
                      });
                      setModalGastoEvento(null);
                      await preguntarMantenimientoActivo(ev);
                    } catch (err) {
                      setModalGastoEvento((prev) => ({ ...prev, saving: false, error: err.message || String(err) }));
                    }
                  }}
                  style={{
                    flex: 2,
                    padding: "9px 14px",
                    borderRadius: 8,
                    border: "none",
                    background: confirmarDeshabilitado ? "var(--line)" : "var(--sage)",
                    color: "#fff",
                    fontWeight: 600,
                    fontSize: 12.5,
                    cursor: confirmarDeshabilitado ? "not-allowed" : "pointer",
                  }}
                >
                  {modalGastoEvento.saving ? "Guardando…" : "Registrar gasto"}
                </button>
              </div>
            </div>
          </div>
        );
        return typeof document !== "undefined" ? createPortal(modalContent, document.body) : modalContent;
      })()}
    </div>
  );
}
