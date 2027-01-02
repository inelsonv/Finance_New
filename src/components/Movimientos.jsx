import React, { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Plus, Trash2, X, TrendingUp, TrendingDown, Landmark, PiggyBank, CreditCard, Ticket, Briefcase, Zap, Fuel, SquareParking, UtensilsCrossed, Coffee, ShoppingBag, Check, AlertTriangle, Pencil, History, Download, Calendar, Lock, ChevronRight, Smartphone } from "lucide-react";
import { addMovimiento, deleteMovimiento, updateMovimientoFecha, updateMovimientoMonto, marcarConsumosComoPagados } from "../lib/db";
import { resolverCategoriaParaUsuario } from "../lib/applePayShortcut";
import { lanzarCoheteHaciaPuntos } from "../lib/coheteVolando";
import SwipeableRow from "./SwipeableRow.jsx";
import Pagination from "./Pagination.jsx";
import CrudTable, { CrudViewToggle, useIsMobile } from "./CrudTable.jsx";
import { CUENTA_TIPOS } from "./Cuentas.jsx";
import { GASTO_CATS_FIJO, GASTO_CATS_VARIABLE } from "../lib/categorias";

const PAGE_SIZE = 10;
import AvisoCargaCombustible, { confirmarCargaCombustible } from "./AvisoCargaCombustible.jsx";
import { evaluarCargaCombustible } from "../lib/combustiblePlan";
import { quincenaDeFecha, consumoPresupuesto, consumoPresupuestoConTarjeta } from "../lib/presupuestoConsumo";
import { calcularFechaPagoTarjeta, categoriaPermitidaEnTarjeta } from "../lib/tarjetaCiclos";
import { evaluarConsumoConTarjeta, normalizarConfigLiquidezTarjeta } from "../lib/liquidezTarjetaQuincena";
import { confirm } from "../lib/confirm";
import { inferirCategoriaSuperior } from "../lib/categoriaSuperior";
import { calcularSaldosCuentas, evaluarCuentasParaPago } from "../lib/cuentasSaldo";
import { esMicrocreditoPrestamo, tituloPrestamo } from "../lib/endeudamiento";
import { esCategoriaNoEsencial, evaluarCoberturaPuntosNoEsencial } from "../lib/noEsenciales";
import { evaluarProgramasParaMovimiento, formatearSaldoLealtad } from "../lib/programasLealtad";

const INGRESO_CATS = ["Salario", "Negocio propio", "Otro ingreso"];
const CUENTA_MOVIMIENTO_TIPOS = CUENTA_TIPOS.filter((t) => t !== "Otro");
const TIPOS = ["Ingreso", "Gasto", "Pago de préstamo", "Pago de tarjeta", "Pago de membresía", "Pago de servicio", ...CUENTA_MOVIMIENTO_TIPOS];
const METODOS_PAGO = ["Efectivo", "Tarjeta de crédito", "Transferencia", "Débito", "Otro"];

const PAGO_EXPRES = [
  { category: "Combustible", icon: Fuel },
  { category: "Estacionamiento", icon: SquareParking },
  { category: "Alimentación", icon: UtensilsCrossed },
  { category: "Otro variable", label: "Café/varios", icon: Coffee },
  { category: "Compras", icon: ShoppingBag },
];

function formatMoney(n) {
  const v = Number.isFinite(n) ? n : 0;
  return "$" + v.toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

const MESES_CORTOS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

function formatDateDisplay(dateStr) {
  if (!dateStr) return "";
  const [y, m, d] = dateStr.split("-");
  return `${d}/${m}/${y}`;
}

function formatDateShort(dateStr) {
  if (!dateStr) return "";
  const [y, m, d] = dateStr.split("-").map(Number);
  if (!y || !m || !d) return dateStr;
  const mes = MESES_CORTOS[m - 1] || "";
  const currentYear = new Date().getFullYear();
  return y === currentYear ? `${d} ${mes}` : `${d} ${mes} ${String(y).slice(-2)}`;
}

const emptyForm = () => ({
  tipo: "Ingreso",
  clasificacion: "Variable",
  category: INGRESO_CATS[0],
  amount: "",
  description: "",
  date: todayStr(),
  entidadId: "",
  prestamoId: "",
  cuentaId: "",
  cuentaOrigenId: "",
  tarjetaId: "",
  membresiaId: "",
  fuenteIngresoId: "",
  contratoId: "",
  metodoPago: "Efectivo",
  monedaTarjeta: "RDS",
});

export default function Movimientos({ movimientos, entidades, prestamos, cuentas, tarjetas, membresias, fuentesIngreso, categoriasGasto, contratos, presupuesto, presupuestoYear, diasCobro, puntos = 0, puntosHistorial = [], applePayPendientes = [], onConfirmApplePayItem, onDismissApplePayItem, onOpenApplePayConfig, ingresosPuntuales = [], ingresosReportados = [], eventos = [], renovaciones = [], checklistTodos = {}, tipoCambio, liquidezTarjetaConfig = null, programasLealtad = [], planCombustible = null }) {
  const isMobile = useIsMobile();
  const [applePayCatOverrides, setApplePayCatOverrides] = useState({});
  const [applePayBusyId, setApplePayBusyId] = useState(null);
  const [applePayItemError, setApplePayItemError] = useState({});
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [formError, setFormError] = useState(null);
  const [consumosSeleccionados, setConsumosSeleccionados] = useState([]);
  const [saving, setSaving] = useState(false);
  const [expresCategory, setExpresCategory] = useState(null);
  const [expresAmount, setExpresAmount] = useState("");
  const [expresCuentaOrigenId, setExpresCuentaOrigenId] = useState("");
  const [expresError, setExpresError] = useState(null);
  const [expresSaving, setExpresSaving] = useState(false);
  const [page, setPage] = useState(1);
  const [vistaModo, setVistaModo] = useState(() => {
    try {
      const saved = localStorage.getItem("smart-finance-movimientos-vista");
      if (saved === "tabla" || saved === "tarjetas") return saved;
    } catch {}
    return "tabla";
  });

  const cambiarVistaModo = (modo) => {
    setVistaModo(modo);
    try {
      localStorage.setItem("smart-finance-movimientos-vista", modo);
    } catch {}
  };

  const [editandoFechaId, setEditandoFechaId] = useState(null);
  const [editFecha, setEditFecha] = useState("");
  const [editMotivo, setEditMotivo] = useState("");
  const [editFechaSaving, setEditFechaSaving] = useState(false);
  const [editFechaError, setEditFechaError] = useState(null);

  const [editandoMontoId, setEditandoMontoId] = useState(null);
  const [editMonto, setEditMonto] = useState("");
  const [editMontoMotivo, setEditMontoMotivo] = useState("");
  const [editMontoSaving, setEditMontoSaving] = useState(false);
  const [editMontoError, setEditMontoError] = useState(null);
  const [detalleMovilId, setDetalleMovilId] = useState(null);

  const cancelEditFecha = () => {
    setEditandoFechaId(null);
    setEditFecha("");
    setEditMotivo("");
    setEditFechaError(null);
  };

  const cancelEditMonto = () => {
    setEditandoMontoId(null);
    setEditMonto("");
    setEditMontoMotivo("");
    setEditMontoError(null);
  };

  const startEditFecha = (m) => {
    cancelEditMonto();
    setEditandoFechaId(m.id);
    setEditFecha(m.date || "");
    setEditMotivo("");
    setEditFechaError(null);
  };

  const saveEditFecha = async (m) => {
    if (!editFecha) {
      setEditFechaError("Elige una fecha");
      return;
    }
    if (!editMotivo.trim()) {
      setEditFechaError("Debes justificar el cambio de fecha");
      return;
    }
    setEditFechaSaving(true);
    setEditFechaError(null);
    try {
      await updateMovimientoFecha(m.id, editFecha, editMotivo, m.date);
      cancelEditFecha();
    } catch (err) {
      setEditFechaError(err.message || String(err));
    } finally {
      setEditFechaSaving(false);
    }
  };

  const startEditMonto = (m) => {
    cancelEditFecha();
    setEditandoMontoId(m.id);
    setEditMonto(m.amount != null ? String(m.amount) : "");
    setEditMontoMotivo("");
    setEditMontoError(null);
  };

  const saveEditMonto = async (m) => {
    if (!editMonto || Number(editMonto) <= 0) {
      setEditMontoError("Ingresa un monto válido");
      return;
    }
    if (!editMontoMotivo.trim()) {
      setEditMontoError("Debes justificar el cambio de monto");
      return;
    }
    setEditMontoSaving(true);
    setEditMontoError(null);
    try {
      await updateMovimientoMonto(m.id, editMonto, editMontoMotivo, m.amount);
      cancelEditMonto();
    } catch (err) {
      setEditMontoError(err.message || String(err));
    } finally {
      setEditMontoSaving(false);
    }
  };
  const paginated = useMemo(
    () => movimientos.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    [movimientos, page]
  );

  // Mapa de número de cuota ordinal para pagos de préstamos (calculado cronológicamente por préstamo)
  const cuotaNumeroPorMovimientoId = useMemo(() => {
    const map = new Map();
    const pagosPorPrestamo = new Map();

    for (const m of movimientos || []) {
      if (m.category === "Pago de préstamo" && (m.prestamoId || m.prestamoNumero)) {
        const key = m.prestamoId || m.prestamoNumero;
        if (!pagosPorPrestamo.has(key)) pagosPorPrestamo.set(key, []);
        pagosPorPrestamo.get(key).push(m);
      }
    }

    pagosPorPrestamo.forEach((lista, key) => {
      // Ordenar cronológicamente (más antiguo primero)
      const ordenados = [...lista].sort((a, b) =>
        String(a.date || "").localeCompare(String(b.date || "")) ||
        String(a.createdAt || "").localeCompare(String(b.createdAt || ""))
      );
      const prestamoObj = (prestamos || []).find((p) => p.id === key || (p.numero && p.numero === key));
      const totalCuotasPlan = prestamoObj?.frecuenciaCuota === "Personalizado"
        ? (prestamoObj.cuotasPersonalizadas || []).length
        : prestamoObj?.plazo
        ? (prestamoObj.plazoUnidad === "años" ? (Number(prestamoObj.plazo) || 0) * 12 : Number(prestamoObj.plazo) || 0)
        : null;

      ordenados.forEach((item, idx) => {
        map.set(item.id, {
          numero: idx + 1,
          total: totalCuotasPlan,
        });
      });
    });

    return map;
  }, [movimientos, prestamos]);

  const handleDescargarCSV = () => {
    const columnas = [
      "Fecha",
      "Tipo",
      "Categoría",
      "Descripción",
      "Monto",
      "Método de pago",
      "Clasificación",
      "Entidad",
      "Préstamo",
      "Cuenta",
      "Tarjeta",
      "Membresía",
      "Fuente de ingreso",
      "Contrato",
    ];
    const escapar = (valor) => {
      const texto = valor == null ? "" : String(valor);
      // Si el valor tiene comas, comillas, o saltos de línea, hay que
      // envolverlo en comillas dobles (y duplicar las comillas internas),
      // según el formato estándar de CSV.
      if (/[",\n]/.test(texto)) {
        return `"${texto.replace(/"/g, '""')}"`;
      }
      return texto;
    };
    const filas = movimientos.map((m) =>
      [
        m.date,
        m.type,
        m.category,
        m.description,
        m.amount,
        m.metodoPago,
        m.clasificacion,
        m.entidadName,
        m.prestamoNumero,
        m.cuentaNombre,
        m.tarjetaNombre,
        m.membresiaNombre,
        m.fuenteIngresoNombre,
        m.contratoNombre,
      ]
        .map(escapar)
        .join(",")
    );
    const csv = [columnas.join(","), ...filas].join("\n");
    // El BOM (\uFEFF) al inicio evita que Excel muestre mal los acentos/ñ.
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `movimientos_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };
  const [alertaPresupuesto, setAlertaPresupuesto] = useState(null);

  const openExpres = (category) => {
    setExpresCategory(category);
    setExpresAmount("");
    setExpresCuentaOrigenId("");
    setExpresError(null);
  };

  const checkPresupuesto = (category, dateStr, amount) => {
    if (!presupuesto || !presupuestoYear) return;
    const q = quincenaDeFecha(dateStr, diasCobro);
    if (!q || q.year !== presupuestoYear) return;
    const resultado = consumoPresupuesto({ presupuesto, movimientos, categoria: category, year: q.year, month: q.month, quincena: q.quincena, diasCobro });
    if (!resultado) return;
    const gastadoConNuevo = resultado.gastado + amount;
    const pct = (gastadoConNuevo / resultado.presupuestado) * 100;
    if (pct >= 50) {
      setAlertaPresupuesto({ categoria: category, pct, critico: pct >= 90 });
    } else {
      setAlertaPresupuesto(null);
    }
  };

  const cancelExpres = () => {
    setExpresCategory(null);
    setExpresAmount("");
    setExpresCuentaOrigenId("");
    setExpresError(null);
  };

  const evaluacionCuentasExpres = useMemo(
    () => evaluarCuentasParaPago(cuentas, movimientos, parseFloat(expresAmount) || 0, {}, prestamos),
    [cuentas, movimientos, prestamos, expresAmount]
  );

  const cuentaOrigenExpresSel = useMemo(() => {
    if (!expresCuentaOrigenId || expresCuentaOrigenId === "__SIN_CUENTA__") return null;
    return evaluacionCuentasExpres.cuentas.find((c) => c.id === expresCuentaOrigenId) || null;
  }, [evaluacionCuentasExpres.cuentas, expresCuentaOrigenId]);

  const esExpresNoEsencial = useMemo(
    () => (expresCategory ? esCategoriaNoEsencial(categoriasGasto, expresCategory) : false),
    [categoriasGasto, expresCategory]
  );

  const coberturaPuntosExpres = useMemo(() => {
    if (!esExpresNoEsencial || !expresCategory) return null;
    return evaluarCoberturaPuntosNoEsencial({
      categoria: expresCategory,
      monto: parseFloat(expresAmount) || 0,
      fecha: todayStr(),
      puntosDisponibles: puntos,
      puntosHistorial,
      movimientos,
      diasCobro,
    });
  }, [esExpresNoEsencial, expresCategory, expresAmount, puntos, puntosHistorial, movimientos, diasCobro]);

  const saveExpres = async () => {
    const amount = parseFloat(expresAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setExpresError("Ingresa un monto válido");
      return;
    }
    if (esExpresNoEsencial && coberturaPuntosExpres && !coberturaPuntosExpres.cubre) {
      setExpresError(
        `La categoría "${expresCategory}" es no esencial y requiere puntos generados. Necesitas ${coberturaPuntosExpres.puntosNecesarios.toLocaleString("es")} pts (tienes ${coberturaPuntosExpres.puntosDisponibles.toLocaleString("es")} pts).`
      );
      return;
    }
    if (cuentas.length > 0 && !expresCuentaOrigenId) {
      setExpresError("Selecciona la cuenta desde donde vienen los fondos (o Efectivo)");
      return;
    }
    const cuentaOrigenIdReal =
      cuentas.length > 0 && expresCuentaOrigenId && expresCuentaOrigenId !== "__SIN_CUENTA__" ? expresCuentaOrigenId : "";
    if (cuentaOrigenIdReal) {
      const saldos = calcularSaldosCuentas(cuentas, movimientos, prestamos);
      const ctaOrigen = cuentas.find((c) => c.id === cuentaOrigenIdReal);
      const disponible = ctaOrigen ? saldos[ctaOrigen.id]?.saldoDisponible || 0 : 0;
      if (disponible + 0.001 < amount) {
        setExpresError(`Fondos insuficientes en ${ctaOrigen?.nombre || "la cuenta"} (${formatMoney(disponible)} disponibles).`);
        return;
      }
    }
    const ctaObj = cuentaOrigenIdReal ? cuentas.find((c) => c.id === cuentaOrigenIdReal) : null;
    setExpresSaving(true);
    setExpresError(null);
    try {
      await addMovimiento({
        type: "Gasto",
        category: expresCategory,
        amount,
        description: "",
        date: todayStr(),
        clasificacion: "Variable",
        metodoPago: cuentaOrigenIdReal ? "Transferencia" : "Efectivo",
        cuentaOrigenId: cuentaOrigenIdReal || null,
        cuentaOrigenNombre: ctaObj ? ctaObj.nombre : "",
      });
      checkPresupuesto(expresCategory, todayStr(), amount);
      cancelExpres();
    } catch (err) {
      setExpresError(err.message || String(err));
    } finally {
      setExpresSaving(false);
    }
  };

  const prestamosActivos = prestamos.filter((p) => p.estado === "Activo" && !esMicrocreditoPrestamo(p));
  const tarjetasActivas = tarjetas.filter((t) => t.estado === "Activa");
  const membresiasActivas = membresias.filter((m) => m.estado === "Activa");
  const fuentesIngresoActivas = fuentesIngreso.filter((f) => f.estado === "Activo");
  const contratosActivos = contratos.filter((c) => c.estado === "Activo");
  const isCuentaTipo = CUENTA_MOVIMIENTO_TIPOS.includes(form.tipo);
  const cuentasDelTipo = cuentas.filter((c) => c.tipo === form.tipo);
  const selectedCuenta = cuentas.find((c) => c.id === form.cuentaId);
  const selectedTarjeta = tarjetas.find((t) => t.id === form.tarjetaId);

  // Consumos con esa tarjeta que todavía no se han marcado como pagados —
  // para elegir cuáles cubre este pago específico.
  const consumosPendientesTarjeta = useMemo(() => {
    if (form.tipo !== "Pago de tarjeta" || !form.tarjetaId) return [];
    return movimientos
      .filter((m) => m.type === "Gasto" && m.metodoPago === "Tarjeta de crédito" && m.tarjetaId === form.tarjetaId && m.pagado === false)
      .sort((a, b) => (a.date > b.date ? 1 : -1));
  }, [movimientos, form.tipo, form.tarjetaId]);

  const selectedMembresia = membresias.find((m) => m.id === form.membresiaId);
  const selectedFuente = fuentesIngreso.find((f) => f.id === form.fuenteIngresoId);
  const selectedContrato = contratos.find((c) => c.id === form.contratoId);

  const setTipo = (tipo) => {
    setForm({
      ...emptyForm(),
      tipo,
      category: tipo === "Ingreso" ? INGRESO_CATS[0] : tipo === "Gasto" ? GASTO_CATS_VARIABLE[0] : tipo,
    });
  };

  const setClasificacion = (clasificacion) => {
    setForm({
      ...form,
      clasificacion,
      category: clasificacion === "Fijo" ? GASTO_CATS_FIJO[0] : GASTO_CATS_VARIABLE[0],
    });
  };

  const selectedPrestamo = prestamos.find((p) => p.id === form.prestamoId);

  const requiereCuentaOrigen =
    !isCuentaTipo &&
    form.tipo !== "Ingreso" &&
    !(form.tipo === "Gasto" && form.metodoPago === "Tarjeta de crédito") &&
    cuentas.length > 0;

  const evaluacionCuentasPago = useMemo(
    () =>
      evaluarCuentasParaPago(
        cuentas,
        movimientos,
        parseFloat(form.amount) || 0,
        {
          entidadPreferidaId:
            selectedPrestamo?.entidadId ||
            selectedTarjeta?.entidadId ||
            selectedMembresia?.entidadId ||
            selectedContrato?.entidadId ||
            form.entidadId ||
            null,
          cuentaPreferidaId: selectedPrestamo?.cuentaDestinoId || null,
        },
        prestamos
      ),
    [cuentas, movimientos, prestamos, form.amount, selectedPrestamo, selectedTarjeta, selectedMembresia, selectedContrato, form.entidadId]
  );

  const cuentaOrigenSeleccionada = useMemo(() => {
    if (!form.cuentaOrigenId || form.cuentaOrigenId === "__SIN_CUENTA__") return null;
    return evaluacionCuentasPago.cuentas.find((c) => c.id === form.cuentaOrigenId) || null;
  }, [evaluacionCuentasPago.cuentas, form.cuentaOrigenId]);

  const handleSelectPrestamo = (prestamoId) => {
    const p = prestamos.find((x) => x.id === prestamoId);
    const montoSugerido = p && p.cuota != null ? String(p.cuota) : form.amount;
    setForm({
      ...form,
      prestamoId,
      amount: montoSugerido,
    });
  };

  const handleSelectTarjeta = (tarjetaId) => {
    const t = tarjetas.find((x) => x.id === tarjetaId);
    setForm({
      ...form,
      tarjetaId,
      amount: t && t.pagoMinimo != null ? String(t.pagoMinimo) : form.amount,
    });
  };

  const handleSelectMembresia = (membresiaId) => {
    const m = membresias.find((x) => x.id === membresiaId);
    setForm({
      ...form,
      membresiaId,
      amount: m && m.costo != null ? String(m.costo) : form.amount,
    });
  };

  const handleSelectFuente = (fuenteIngresoId) => {
    const f = fuentesIngreso.find((x) => x.id === fuenteIngresoId);
    setForm({
      ...form,
      fuenteIngresoId,
      category: f ? f.tipo : form.category,
      entidadId: f && f.entidadId ? f.entidadId : form.entidadId,
      amount: f && f.montoEsperado != null ? String(f.montoEsperado) : form.amount,
    });
  };

  const handleSelectContrato = (contratoId) => {
    const c = contratos.find((x) => x.id === contratoId);
    setForm({
      ...form,
      contratoId,
      amount: c && c.montoEstimado != null ? String(c.montoEstimado) : form.amount,
    });
  };

  const esFormGastoNoEsencial = useMemo(
    () => form.tipo === "Gasto" && esCategoriaNoEsencial(categoriasGasto, form.category),
    [form.tipo, form.category, categoriasGasto]
  );

  const coberturaPuntosForm = useMemo(() => {
    if (!esFormGastoNoEsencial) return null;
    return evaluarCoberturaPuntosNoEsencial({
      categoria: form.category,
      monto: parseFloat(form.amount) || 0,
      fecha: form.date,
      puntosDisponibles: puntos,
      puntosHistorial,
      movimientos,
      diasCobro,
    });
  }, [esFormGastoNoEsencial, form.category, form.amount, form.date, puntos, puntosHistorial, movimientos, diasCobro]);

  const [avisoPrestamo, setAvisoPrestamo] = useState(null);
  const eliminarMovimientoConAviso = async (id, motivo) => {
    const res = await deleteMovimiento(id, motivo);
    if (res?.avisoPrestamoDescubierto) {
      setAvisoPrestamo(res.avisoPrestamoDescubierto.mensaje);
    }
  };

  const datosCarga =
    form.tipo === "Gasto" &&
    planCombustible?.activo &&
    /^(combustible|gasolina|gasoil|di[eé]sel)$/i.test(String(form.category || "").trim())
      ? {
          config: planCombustible,
          monto: parseFloat(form.amount) || 0,
          fecha: form.date,
          conTarjeta: form.metodoPago === "Tarjeta de crédito",
          tarjetas,
          movimientos,
          diasCobro,
        }
      : null;

  const handleAdd = async () => {
    const amount = parseFloat(form.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setFormError("Ingresa un monto válido, mayor a 0");
      return;
    }
    if (esFormGastoNoEsencial && coberturaPuntosForm && !coberturaPuntosForm.cubre) {
      setFormError(
        `La categoría "${form.category}" es no esencial (Deseo) y exige puntos generados. Necesitas ${coberturaPuntosForm.puntosNecesarios.toLocaleString("es")} pts disponibles (tienes ${coberturaPuntosForm.puntosDisponibles.toLocaleString("es")} pts).`
      );
      return;
    }
    if (form.tipo === "Pago de préstamo" && !form.prestamoId) {
      setFormError("Selecciona el préstamo que estás pagando");
      return;
    }
    if (form.tipo === "Pago de tarjeta" && !form.tarjetaId) {
      setFormError("Selecciona la tarjeta que estás pagando");
      return;
    }
    if (form.tipo === "Gasto" && form.metodoPago === "Tarjeta de crédito" && !form.tarjetaId) {
      setFormError("Selecciona la tarjeta con la que pagaste");
      return;
    }
    if (form.tipo === "Gasto" && form.metodoPago === "Tarjeta de crédito" && form.tarjetaId) {
      const tarjetaElegida = tarjetas.find((t) => t.id === form.tarjetaId);
      if (tarjetaElegida && !categoriaPermitidaEnTarjeta(tarjetaElegida, form.category)) {
        setFormError(`No puedes registrar gastos de "${form.category}" con la tarjeta ${tarjetaElegida.nombre} — esa categoría no está habilitada para ella.`);
        return;
      }
      // No dejar que se acumule más consumo de tarjeta sin pagar en la
      // quincena donde tocará pagarlo, si eso superaría el presupuesto de
      // esa categoría para esa quincena — hay que pagar lo pendiente
      // primero para liberar espacio, en vez de seguir generando deuda.
      // El combustible lo controla su plan mensual.
      if (tarjetaElegida && presupuesto && presupuestoYear && !datosCarga) {
        const montoNum = parseFloat(form.amount);
        const info = calcularFechaPagoTarjeta(tarjetaElegida, form.date);
        if (info && Number.isFinite(montoNum) && montoNum > 0) {
          const q = quincenaDeFecha(info.fechaPagoStr, diasCobro);
          if (q && q.year === presupuestoYear) {
            const resultado = consumoPresupuestoConTarjeta({
              presupuesto,
              movimientos,
              categoria: form.category,
              year: q.year,
              month: q.month,
              quincena: q.quincena,
              diasCobro,
            });
            if (resultado && resultado.gastado + montoNum > resultado.presupuestado) {
              setFormError(
                `Ya tienes ${formatMoney(resultado.gastado)} de "${form.category}" sin pagar para la quincena donde tocará este pago (${formatDateDisplay(info.fechaPagoStr)}), de un presupuesto de ${formatMoney(resultado.presupuestado)}. Paga lo pendiente de esa tarjeta antes de seguir consumiendo en esta categoría.`
              );
              return;
            }
          }
        }
      }
      const liquidezCfgMov = normalizarConfigLiquidezTarjeta(liquidezTarjetaConfig);
      if (liquidezCfgMov.activo && tarjetaElegida) {
        const evalLiq = evaluarConsumoConTarjeta({
          tarjeta: tarjetaElegida,
          fechaConsumo: form.date,
          montoAdicional: parseFloat(form.amount) || 0,
          tarjetas,
          movimientos,
          fuentesIngreso,
          ingresosPuntuales,
          ingresosReportados,
          presupuesto,
          presupuestoYear,
          categoriasGasto,
          prestamos,
          contratos,
          eventos,
          renovaciones,
          cuentas,
          checklistTodos,
          diasCobro,
          tipoCambio,
          config: liquidezCfgMov,
        });
        if (evalLiq?.debeBloquear) {
          setFormError(
            `Este consumo excedería tu techo seguro de tarjetas para ${evalLiq.periodoLabel} (pago ${evalLiq.fechaPagoCorta}) por ${formatMoney(evalLiq.excesoProyectado)}, afectando los ${formatMoney(evalLiq.reservaEfectivo)} reservados en efectivo/transferencia. Puedes ajustar esta regla en Configuración.`
          );
          return;
        }
      }
    }
    if (form.tipo === "Pago de membresía" && !form.membresiaId) {
      setFormError("Selecciona la membresía que estás pagando");
      return;
    }
    if (form.tipo === "Pago de servicio" && !form.contratoId) {
      setFormError("Selecciona el contrato que estás pagando");
      return;
    }
    if (isCuentaTipo && !form.cuentaId) {
      setFormError(`Selecciona la cuenta de ${form.tipo.toLowerCase()}`);
      return;
    }
    if (requiereCuentaOrigen && !form.cuentaOrigenId) {
      setFormError("Selecciona la cuenta desde donde vienen los fondos (o elige Efectivo / Sin descontar de mis cuentas)");
      return;
    }
    const cuentaOrigenIdReal =
      !isCuentaTipo &&
      form.tipo !== "Ingreso" &&
      !(form.tipo === "Gasto" && form.metodoPago === "Tarjeta de crédito") &&
      form.cuentaOrigenId &&
      form.cuentaOrigenId !== "__SIN_CUENTA__"
        ? form.cuentaOrigenId
        : "";
    if (cuentaOrigenIdReal) {
      const saldos = calcularSaldosCuentas(cuentas, movimientos, prestamos);
      const ctaOrigen = cuentas.find((c) => c.id === cuentaOrigenIdReal);
      const disponible = ctaOrigen ? saldos[ctaOrigen.id]?.saldoDisponible || 0 : 0;
      if (disponible + 0.001 < amount) {
        setFormError(
          `Fondos insuficientes en "${ctaOrigen?.nombre || "la cuenta"}": tienes ${formatMoney(disponible)} disponibles y el monto es ${formatMoney(amount)}. Elige otra cuenta con fondos o selecciona "Efectivo / Sin descontar de mis cuentas".`
        );
        return;
      }
    }
    if (datosCarga && !(await confirmarCargaCombustible(datosCarga))) return;
    setSaving(true);
    setFormError(null);
    try {
      const entidad = entidades.find((e) => e.docId === form.entidadId);
      const prestamo = prestamos.find((p) => p.id === form.prestamoId);
      const tarjeta = tarjetas.find((t) => t.id === form.tarjetaId);
      const membresia = membresias.find((m) => m.id === form.membresiaId);
      const fuente = fuentesIngreso.find((f) => f.id === form.fuenteIngresoId);
      const contrato = contratos.find((c) => c.id === form.contratoId);
      const cuenta = cuentas.find((c) => c.id === form.cuentaId);
      const cuentaOrigen = cuentaOrigenIdReal ? cuentas.find((c) => c.id === cuentaOrigenIdReal) : null;

      const nuevoMovRef = await addMovimiento({
        type: form.tipo === "Ingreso" ? "Ingreso" : "Gasto",
        category:
          form.tipo === "Pago de préstamo" ||
          form.tipo === "Pago de tarjeta" ||
          form.tipo === "Pago de membresía" ||
          form.tipo === "Pago de servicio" ||
          isCuentaTipo
            ? form.tipo
            : form.category,
        amount,
        description: form.description.trim(),
        date: form.date,
        clasificacion: form.tipo === "Gasto" ? form.clasificacion : null,
        metodoPago:
          form.tipo === "Gasto" || form.tipo === "Pago de préstamo"
            ? (cuentaOrigenIdReal && form.metodoPago === "Efectivo" ? "Transferencia" : form.metodoPago)
            : form.tipo === "Pago de tarjeta" || form.tipo === "Pago de membresía" || form.tipo === "Pago de servicio"
            ? (cuentaOrigenIdReal ? "Transferencia" : "Efectivo")
            : null,
        entidadId:
          form.tipo === "Pago de préstamo"
            ? prestamo?.entidadId || ""
            : form.tipo === "Pago de tarjeta"
            ? tarjeta?.entidadId || ""
            : form.tipo === "Pago de membresía"
            ? membresia?.entidadId || ""
            : form.tipo === "Pago de servicio"
            ? contrato?.entidadId || ""
            : isCuentaTipo
            ? cuenta?.entidadId || ""
            : form.entidadId || null,
        entidadName:
          form.tipo === "Pago de préstamo"
            ? prestamo?.entidadName || ""
            : form.tipo === "Pago de tarjeta"
            ? tarjeta?.entidadName || ""
            : form.tipo === "Pago de membresía"
            ? membresia?.entidadName || ""
            : form.tipo === "Pago de servicio"
            ? contrato?.entidadName || ""
            : isCuentaTipo
            ? cuenta?.entidadName || ""
            : entidad
            ? entidad.name
            : "",
        prestamoId: form.tipo === "Pago de préstamo" ? form.prestamoId : null,
        prestamoNumero: form.tipo === "Pago de préstamo" ? prestamo?.numero || "" : "",
        cuentaId: isCuentaTipo || (form.tipo === "Ingreso" && form.cuentaId) ? form.cuentaId : null,
        cuentaNombre: isCuentaTipo || (form.tipo === "Ingreso" && form.cuentaId) ? cuenta?.nombre || "" : "",
        cuentaOrigenId: cuentaOrigenIdReal || null,
        cuentaOrigenNombre: cuentaOrigenIdReal ? cuentaOrigen?.nombre || "" : "",
        tarjetaId:
          form.tipo === "Pago de tarjeta" ||
          ((form.tipo === "Gasto" || form.tipo === "Pago de servicio" || form.tipo === "Pago de membresía") &&
            form.metodoPago === "Tarjeta de crédito")
            ? form.tarjetaId
            : null,
        tarjetaNombre:
          form.tipo === "Pago de tarjeta" ||
          ((form.tipo === "Gasto" || form.tipo === "Pago de servicio" || form.tipo === "Pago de membresía") &&
            form.metodoPago === "Tarjeta de crédito")
            ? tarjeta?.nombre || ""
            : "",
        monedaTarjeta:
          form.tipo === "Pago de tarjeta" ||
          ((form.tipo === "Gasto" || form.tipo === "Pago de servicio" || form.tipo === "Pago de membresía") &&
            form.metodoPago === "Tarjeta de crédito")
            ? form.monedaTarjeta || "RDS"
            : null,
        fechaPagoTarjeta:
          (form.tipo === "Gasto" || form.tipo === "Pago de servicio" || form.tipo === "Pago de membresía") &&
          form.metodoPago === "Tarjeta de crédito" &&
          tarjeta
            ? calcularFechaPagoTarjeta(tarjeta, form.date)?.fechaPagoStr || null
            : null,
        membresiaId: form.tipo === "Pago de membresía" ? form.membresiaId : null,
        membresiaNombre: form.tipo === "Pago de membresía" ? membresia?.nombre || "" : "",
        fuenteIngresoId: form.tipo === "Ingreso" ? form.fuenteIngresoId || null : null,
        fuenteIngresoNombre: form.tipo === "Ingreso" ? fuente?.nombre || "" : "",
        contratoId: form.tipo === "Pago de servicio" ? form.contratoId : null,
        contratoNombre: form.tipo === "Pago de servicio" ? contrato?.nombre || "" : "",
      });

      if (form.tipo === "Pago de préstamo" || form.tipo === "Pago de tarjeta") {
        lanzarCoheteHaciaPuntos(undefined, undefined, { puntos: Math.round((Number(amount) || 0) * 0.05) });
      }

      if (form.tipo === "Pago de tarjeta" && consumosSeleccionados.length > 0) {
        await marcarConsumosComoPagados(consumosSeleccionados, nuevoMovRef.id);
      }

      if (form.tipo === "Pago de préstamo" && prestamo?.notificarWhatsapp) {
        const entidadPrestamo = entidades.find((e) => e.docId === prestamo.entidadId);
        const telefono = entidadPrestamo?.phone?.replace(/\D/g, "");
        if (telefono) {
          const mensaje = `Pago registrado: ${tituloPrestamo(prestamo)}, monto ${formatMoney(amount)}, fecha ${form.date}.`;
          window.open(`https://wa.me/${telefono}?text=${encodeURIComponent(mensaje)}`, "_blank");
        }
      }

      if (form.tipo === "Gasto") {
        checkPresupuesto(form.category, form.date, amount);
      }

      setForm(emptyForm());
      setConsumosSeleccionados([]);
      setShowForm(false);
    } catch (err) {
      setFormError(err.message || String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      {alertaPresupuesto && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            background: alertaPresupuesto.critico ? "var(--stamp-bg)" : "var(--amber-bg)",
            border: `1px solid ${alertaPresupuesto.critico ? "var(--stamp)" : "var(--amber)"}`,
            borderRadius: 10,
            padding: "10px 12px",
            marginBottom: 16,
          }}
        >
          <AlertTriangle size={16} style={{ color: alertaPresupuesto.critico ? "var(--stamp)" : "var(--amber)", flexShrink: 0 }} />
          <div style={{ flex: 1, fontSize: 12.5, color: alertaPresupuesto.critico ? "var(--stamp)" : "var(--amber)" }}>
            {alertaPresupuesto.critico ? "¡Presupuesto casi agotado! " : "Vas por la mitad del presupuesto: "}
            <strong>{alertaPresupuesto.categoria}</strong> ya lleva{" "}
            <strong>{Math.round(alertaPresupuesto.pct)}%</strong> de lo presupuestado para esta quincena.
          </div>
          <button
            onClick={() => setAlertaPresupuesto(null)}
            style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 22, height: 22, background: "transparent", color: alertaPresupuesto.critico ? "var(--stamp)" : "var(--amber)", border: "none", cursor: "pointer", flexShrink: 0 }}
          >
            <X size={14} />
          </button>
        </div>
      )}

      {applePayPendientes.length > 0 && (
        <div
          style={{
            background: "var(--card)",
            border: "1px solid var(--sage)",
            borderRadius: 12,
            padding: "12px 14px",
            marginBottom: 16,
            display: "flex",
            flexDirection: "column",
            gap: 10,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
              <Smartphone size={15} style={{ color: "var(--sage)" }} />
              <span className="despensa-tab-font" style={{ fontSize: 13, fontWeight: 700, color: "var(--ink)" }}>
                Pagos de Apple Pay por confirmar ({applePayPendientes.length})
              </span>
            </div>
          </div>

          {applePayPendientes.map((tx) => {
            const catActual =
              applePayCatOverrides[tx.id] ||
              resolverCategoriaParaUsuario(tx.categoriaSugerida || "Otro variable", categoriasGasto, tx.comercio || "");
            const catOptions = Array.from(
              new Set([
                ...GASTO_CATS_VARIABLE,
                ...GASTO_CATS_FIJO,
                ...(categoriasGasto || []).map((c) => c?.nombre).filter(Boolean),
                catActual,
              ])
            );
            const busy = applePayBusyId === tx.id;
            const errTxt = applePayItemError[tx.id] || tx.errorMotivo || "";
            const simbolo = tx.moneda === "USD" ? "US$" : "RD$";

            return (
              <div
                key={tx.id}
                style={{
                  padding: "10px 11px",
                  borderRadius: 9,
                  background: "var(--paper)",
                  border: "1px solid var(--line-soft)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600, color: "var(--ink)" }}>
                      {tx.comercio || "Pago con Apple Pay"}
                    </div>
                    <div style={{ fontSize: 11, color: "var(--ink-soft)" }}>
                      {formatDateDisplay(tx.fecha)}
                      {tx.tarjeta ? ` · ${tx.tarjeta}` : ""}
                    </div>
                  </div>
                  <span className="despensa-mono" style={{ fontSize: 14, fontWeight: 700, color: "var(--stamp)" }}>
                    -{simbolo} {Number(tx.monto || 0).toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                  <select
                    value={catActual}
                    onChange={(e) => {
                      const val = e.target.value;
                      setApplePayCatOverrides((prev) => ({ ...prev, [tx.id]: val }));
                      setApplePayItemError((prev) => ({ ...prev, [tx.id]: "" }));
                    }}
                    style={{
                      flex: "1 1 150px",
                      padding: "6px 8px",
                      fontSize: 12,
                      borderRadius: 7,
                      border: "1px solid var(--line)",
                      background: "var(--card)",
                      color: "var(--ink)",
                    }}
                  >
                    {catOptions.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      if (!onConfirmApplePayItem) return;
                      setApplePayBusyId(tx.id);
                      setApplePayItemError((prev) => ({ ...prev, [tx.id]: "" }));
                      try {
                        await onConfirmApplePayItem(tx, { categoriaOverride: catActual });
                      } catch (err) {
                        setApplePayItemError((prev) => ({
                          ...prev,
                          [tx.id]: err?.message || "No se pudo registrar el movimiento.",
                        }));
                      } finally {
                        setApplePayBusyId(null);
                      }
                    }}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 5,
                      padding: "6px 12px",
                      fontSize: 12,
                      fontWeight: 600,
                      borderRadius: 7,
                      border: "none",
                      background: "var(--sage)",
                      color: "#fff",
                      cursor: busy ? "wait" : "pointer",
                    }}
                  >
                    <Check size={13} />
                    {busy ? "Guardando…" : "Registrar"}
                  </button>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onDismissApplePayItem?.(tx)}
                    title="Descartar"
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      padding: "6px 8px",
                      fontSize: 12,
                      borderRadius: 7,
                      border: "1px solid var(--line)",
                      background: "var(--card)",
                      color: "var(--ink-soft)",
                      cursor: busy ? "not-allowed" : "pointer",
                    }}
                  >
                    <X size={13} />
                  </button>
                </div>

                {errTxt && (
                  <div style={{ fontSize: 11.5, color: "var(--stamp)", fontWeight: 500 }}>
                    {errTxt}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <div style={{ marginBottom: 16 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 8 }}>
          <div className="despensa-tab-font" style={{ fontSize: 11, color: "var(--ink-soft)", textTransform: "uppercase", letterSpacing: "0.03em" }}>
            Pago exprés
          </div>
          {onOpenApplePayConfig && (
            <button
              type="button"
              onClick={onOpenApplePayConfig}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
                padding: "3px 8px",
                fontSize: 11,
                fontWeight: 600,
                background: "var(--card)",
                color: "var(--ink-soft)",
                border: "1px solid var(--line)",
                borderRadius: 7,
                cursor: "pointer",
              }}
            >
              <Smartphone size={12} />
              Apple Pay (Atajo)
            </button>
          )}
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {PAGO_EXPRES.map((p) => {
            const Icon = p.icon;
            const active = expresCategory === p.category;
            return (
              <button
                key={p.category}
                onClick={() => (active ? cancelExpres() : openExpres(p.category))}
                title={p.category}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: 4,
                  padding: "10px 14px",
                  minWidth: 76,
                  border: `1px solid ${active ? "var(--stamp)" : "var(--line)"}`,
                  borderRadius: 10,
                  background: active ? "var(--stamp-bg)" : "var(--card)",
                  color: active ? "var(--stamp)" : "var(--ink)",
                  cursor: "pointer",
                }}
              >
                <Icon size={18} />
                <span style={{ fontSize: 10.5, fontWeight: 500, textAlign: "center" }}>{p.label || p.category}</span>
              </button>
            );
          })}
        </div>

        {expresCategory && (
          <div style={{ marginTop: 10, background: "var(--card)", border: "1px solid var(--line)", borderRadius: 10, padding: "10px 12px", display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span style={{ fontSize: 12.5, fontWeight: 600, whiteSpace: "nowrap" }}>{expresCategory}:</span>
              <input
                autoFocus
                className="despensa-mono"
                type="number"
                step="0.01"
                min="0"
                placeholder="Monto"
                value={expresAmount}
                onChange={(e) => {
                  setExpresAmount(e.target.value);
                  if (expresError) setExpresError(null);
                }}
                onKeyDown={(e) => e.key === "Enter" && saveExpres()}
                style={{ flex: 1, minWidth: 90, padding: "6px 10px", border: "1px solid var(--line)", borderRadius: 7, fontSize: 13 }}
              />
              {cuentas.length > 0 && (
                <select
                  value={expresCuentaOrigenId}
                  onChange={(e) => {
                    setExpresCuentaOrigenId(e.target.value);
                    if (expresError) setExpresError(null);
                  }}
                  style={{
                    flex: "1 1 200px",
                    padding: "6px 8px",
                    border: `1px solid ${!expresCuentaOrigenId ? "var(--amber)" : cuentaOrigenExpresSel && !cuentaOrigenExpresSel.suficiente ? "var(--stamp)" : "var(--line)"}`,
                    borderRadius: 7,
                    fontSize: 12,
                    background: "var(--card)",
                  }}
                >
                  <option value="">— Cuenta de origen * —</option>
                  {evaluacionCuentasExpres.cuentas.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre} (Disp: {formatMoney(c.saldoDisponible)}) {c.suficiente ? "✓" : `Faltan ${formatMoney(c.faltante)}`}
                    </option>
                  ))}
                  <option value="__SIN_CUENTA__">Efectivo / Sin descontar de mis cuentas</option>
                </select>
              )}
              <button
                onClick={saveExpres}
                disabled={expresSaving || !expresAmount || (cuentas.length > 0 && !expresCuentaOrigenId) || Boolean(cuentaOrigenExpresSel && !cuentaOrigenExpresSel.suficiente)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 5,
                  padding: "6px 12px",
                  fontSize: 12.5,
                  fontWeight: 500,
                  background: "var(--sage)",
                  color: "#fff",
                  border: "none",
                  borderRadius: 7,
                  cursor: expresSaving || !expresAmount || (cuentas.length > 0 && !expresCuentaOrigenId) || (cuentaOrigenExpresSel && !cuentaOrigenExpresSel.suficiente) ? "not-allowed" : "pointer",
                  opacity: expresSaving || !expresAmount || (cuentas.length > 0 && !expresCuentaOrigenId) || (cuentaOrigenExpresSel && !cuentaOrigenExpresSel.suficiente) ? 0.6 : 1,
                }}
              >
                <Check size={13} /> {expresSaving ? "…" : "Guardar"}
              </button>
              <button
                onClick={cancelExpres}
                style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 28, height: 28, background: "transparent", color: "var(--ink-soft)", border: "none", cursor: "pointer" }}
              >
                <X size={14} />
              </button>
            </div>
            {esExpresNoEsencial && coberturaPuntosExpres && (
              <div style={{ fontSize: 11, fontWeight: 600, color: coberturaPuntosExpres.cubre ? "var(--amber)" : "var(--stamp)", display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
                <Lock size={11} />
                <span>Categoría no esencial (solo puntos) · Disp: {coberturaPuntosExpres.puntosDisponibles.toLocaleString("es")} pts</span>
                {(parseFloat(expresAmount) || 0) > 0 && (
                  <span>· Usa: {coberturaPuntosExpres.puntosNecesarios.toLocaleString("es")} pts</span>
                )}
              </div>
            )}
            {cuentaOrigenExpresSel && (
              <div style={{ fontSize: 11, fontWeight: 500, color: cuentaOrigenExpresSel.suficiente ? "var(--sage)" : "var(--stamp)" }}>
                {cuentaOrigenExpresSel.suficiente
                  ? `Disponible en ${cuentaOrigenExpresSel.nombre}: ${formatMoney(cuentaOrigenExpresSel.saldoDisponible)}${(parseFloat(expresAmount) || 0) > 0 ? ` → Quedará en ${formatMoney(cuentaOrigenExpresSel.saldoDisponible - (parseFloat(expresAmount) || 0))}` : ""}`
                  : `Saldo insuficiente en ${cuentaOrigenExpresSel.nombre}: solo tienes ${formatMoney(cuentaOrigenExpresSel.saldoDisponible)} disponibles.`}
              </div>
            )}
            {expresError && <div style={{ fontSize: 11.5, color: "var(--stamp)", fontWeight: 600 }}>{expresError}</div>}
          </div>
        )}
      </div>

      {avisoPrestamo && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            padding: "10px 14px",
            marginBottom: 12,
            borderRadius: 10,
            background: "var(--amber-bg)",
            border: "1px solid var(--amber)",
            color: "var(--ink)",
            fontSize: 12.5,
          }}
        >
          <span>{avisoPrestamo}</span>
          <button
            type="button"
            onClick={() => setAvisoPrestamo(null)}
            style={{
              padding: "4px 9px",
              borderRadius: 6,
              border: "1px solid var(--line)",
              background: "var(--card)",
              color: "var(--ink-soft)",
              fontSize: 11.5,
              cursor: "pointer",
              flexShrink: 0,
            }}
          >
            Entendido
          </button>
        </div>
      )}

      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
        <button
          onClick={() => setShowForm((s) => !s)}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            padding: "8px 14px",
            fontSize: 13,
            fontWeight: 500,
            background: "var(--ink)",
            color: "var(--paper)",
            border: "none",
            borderRadius: 8,
            cursor: "pointer",
          }}
        >
          {showForm ? <X size={14} /> : <Plus size={14} />}
          {showForm ? "Cancelar" : isMobile ? "Agregar" : "Agregar movimiento"}
        </button>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          {movimientos.length > 0 && (
            <button
              onClick={handleDescargarCSV}
              title="Descargar CSV"
              aria-label="Descargar CSV"
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                padding: isMobile ? "8px 10px" : "7px 14px",
                fontSize: 12,
                fontWeight: 500,
                background: "var(--card)",
                border: "1px solid var(--line)",
                borderRadius: 8,
                color: "var(--ink-soft)",
                cursor: "pointer",
              }}
            >
              <Download size={14} /> {!isMobile && "Descargar CSV"}
            </button>
          )}
          <CrudViewToggle mode={vistaModo} onChange={cambiarVistaModo} />
        </div>
      </div>

      {showForm && (
        <div style={{ background: "var(--card)", border: "1px solid var(--line)", borderRadius: 10, padding: 14, marginBottom: 16 }}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 10 }}>
            {TIPOS.map((t) => (
              <button
                key={t}
                onClick={() => setTipo(t)}
                style={{
                  flex: "1 1 auto",
                  minWidth: 90,
                  padding: "8px 6px",
                  fontSize: 12.5,
                  fontWeight: 500,
                  borderRadius: 8,
                  border: "1px solid var(--line)",
                  background: form.tipo === t ? "var(--sage-bg)" : "var(--card)",
                  color: form.tipo === t ? "var(--sage)" : "var(--ink-soft)",
                  cursor: "pointer",
                }}
              >
                {t}
              </button>
            ))}
          </div>

          {form.tipo === "Pago de préstamo" ? (
            <div style={{ marginBottom: 8 }}>
              {prestamosActivos.length === 0 ? (
                <div style={{ fontSize: 12, color: "var(--stamp)", padding: "8px 0" }}>
                  No tienes préstamos activos. Registra uno en la sección Préstamos primero.
                </div>
              ) : (
                <>
                  <select
                    value={form.prestamoId}
                    onChange={(e) => handleSelectPrestamo(e.target.value)}
                    style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
                  >
                    <option value="">Selecciona el préstamo…</option>
                    {prestamosActivos.map((p) => (
                      <option key={p.id} value={p.id}>
                        {esMicrocreditoPrestamo(p)
                          ? `Microcrédito · ${tituloPrestamo(p, { incluirPrefijo: false })} · ${formatMoney(p.montoAprobado)}`
                          : `${p.numero} · ${p.entidadName} · ${formatMoney(p.montoAprobado)}`}
                      </option>
                    ))}
                  </select>
                  {selectedPrestamo && selectedPrestamo.cuota != null && (
                    <div style={{ fontSize: 12, color: "var(--ink-soft)", marginTop: 6 }}>
                      Cuota registrada: <span className="despensa-mono" style={{ color: "var(--sage)", fontWeight: 500 }}>{formatMoney(selectedPrestamo.cuota)}</span> (ya la pre-llenamos en el monto, puedes ajustarla)
                    </div>
                  )}
                </>
              )}
            </div>
          ) : form.tipo === "Pago de tarjeta" ? (
            <div style={{ marginBottom: 8 }}>
              {tarjetasActivas.length === 0 ? (
                <div style={{ fontSize: 12, color: "var(--stamp)", padding: "8px 0" }}>
                  No tienes tarjetas activas. Registra una en la sección Tarjetas primero.
                </div>
              ) : (
                <>
                  <select
                    value={form.tarjetaId}
                    onChange={(e) => handleSelectTarjeta(e.target.value)}
                    style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
                  >
                    <option value="">Selecciona la tarjeta…</option>
                    {tarjetasActivas.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.nombre}{t.ultimos4 ? ` ····${t.ultimos4}` : ""} · {t.entidadName}
                      </option>
                    ))}
                  </select>
                  {selectedTarjeta && selectedTarjeta.pagoMinimo != null && (
                    <div style={{ fontSize: 12, color: "var(--ink-soft)", marginTop: 6 }}>
                      Pago mínimo: <span className="despensa-mono" style={{ color: "var(--sage)", fontWeight: 500 }}>{formatMoney(selectedTarjeta.pagoMinimo)}</span> (ya lo pre-llenamos en el monto, puedes ajustarlo)
                    </div>
                  )}
                  {selectedTarjeta && selectedTarjeta.tieneMonedaSecundaria && (
                    <div style={{ marginTop: 8 }}>
                      <div style={{ fontSize: 11.5, color: "var(--ink-soft)", marginBottom: 4 }}>¿En qué moneda es este pago?</div>
                      <div style={{ display: "flex", gap: 6 }}>
                        {["RDS", "USD"].map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setForm({ ...form, monedaTarjeta: m })}
                            style={{
                              flex: 1,
                              padding: "7px 10px",
                              fontSize: 12.5,
                              fontWeight: 600,
                              borderRadius: 7,
                              border: `1px solid ${(form.monedaTarjeta || "RDS") === m ? "var(--sage)" : "var(--line)"}`,
                              background: (form.monedaTarjeta || "RDS") === m ? "var(--sage-bg)" : "var(--card)",
                              color: (form.monedaTarjeta || "RDS") === m ? "var(--sage)" : "var(--ink-soft)",
                              cursor: "pointer",
                            }}
                          >
                            {m === "RDS" ? "RD$" : "US$"}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  {consumosPendientesTarjeta.length > 0 && (
                    <div style={{ marginTop: 10, borderTop: "1px solid var(--line-soft)", paddingTop: 10 }}>
                      <div style={{ fontSize: 11.5, color: "var(--ink-soft)", marginBottom: 6 }}>
                        ¿Qué consumos pendientes cubre este pago? (opcional, pero libera el presupuesto de esas categorías)
                      </div>
                      <div style={{ display: "flex", flexDirection: "column", gap: 4, maxHeight: 160, overflowY: "auto" }}>
                        {consumosPendientesTarjeta.map((c) => {
                          const marcado = consumosSeleccionados.includes(c.id);
                          return (
                            <label
                              key={c.id}
                              style={{
                                display: "flex",
                                alignItems: "center",
                                gap: 8,
                                fontSize: 12,
                                padding: "6px 8px",
                                borderRadius: 6,
                                background: marcado ? "var(--sage-bg)" : "var(--paper)",
                                cursor: "pointer",
                              }}
                            >
                              <input
                                type="checkbox"
                                checked={marcado}
                                onChange={() =>
                                  setConsumosSeleccionados((prev) =>
                                    marcado ? prev.filter((id) => id !== c.id) : [...prev, c.id]
                                  )
                                }
                              />
                              <span style={{ flex: 1, color: "var(--ink-soft)" }}>
                                {formatDateDisplay(c.date)} · {c.category}
                              </span>
                              <span className="despensa-mono" style={{ fontWeight: 600 }}>{formatMoney(c.amount)}</span>
                            </label>
                          );
                        })}
                      </div>
                      {consumosSeleccionados.length > 0 && (
                        <div style={{ fontSize: 11, color: "var(--sage)", marginTop: 6 }}>
                          Total seleccionado: {formatMoney(consumosPendientesTarjeta.filter((c) => consumosSeleccionados.includes(c.id)).reduce((s, c) => s + (Number(c.amount) || 0), 0))}
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          ) : form.tipo === "Pago de membresía" ? (
            <div style={{ marginBottom: 8 }}>
              {membresiasActivas.length === 0 ? (
                <div style={{ fontSize: 12, color: "var(--stamp)", padding: "8px 0" }}>
                  No tienes membresías activas. Registra una en la sección Membresías primero.
                </div>
              ) : (
                <>
                  <select
                    value={form.membresiaId}
                    onChange={(e) => handleSelectMembresia(e.target.value)}
                    style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
                  >
                    <option value="">Selecciona la membresía…</option>
                    {membresiasActivas.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.nombre} · {m.tipo}
                      </option>
                    ))}
                  </select>
                  {selectedMembresia && selectedMembresia.costo != null && (
                    <div style={{ fontSize: 12, color: "var(--ink-soft)", marginTop: 6 }}>
                      Costo: <span className="despensa-mono" style={{ color: "var(--sage)", fontWeight: 500 }}>{formatMoney(selectedMembresia.costo)}</span> (ya lo pre-llenamos en el monto, puedes ajustarlo)
                    </div>
                  )}
                </>
              )}
            </div>
          ) : form.tipo === "Pago de servicio" ? (
            <div style={{ marginBottom: 8 }}>
              {contratosActivos.length === 0 ? (
                <div style={{ fontSize: 12, color: "var(--stamp)", padding: "8px 0" }}>
                  No tienes contratos activos. Registra uno en la sección Contratos primero.
                </div>
              ) : (
                <>
                  <select
                    value={form.contratoId}
                    onChange={(e) => handleSelectContrato(e.target.value)}
                    style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
                  >
                    <option value="">Selecciona el contrato…</option>
                    {contratosActivos.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nombre} · {c.tipo}
                      </option>
                    ))}
                  </select>
                  {selectedContrato && selectedContrato.montoEstimado != null && (
                    <div style={{ fontSize: 12, color: "var(--ink-soft)", marginTop: 6 }}>
                      Monto estimado: <span className="despensa-mono" style={{ color: "var(--sage)", fontWeight: 500 }}>{formatMoney(selectedContrato.montoEstimado)}</span> (ya lo pre-llenamos en el monto, puedes ajustarlo)
                    </div>
                  )}
                </>
              )}
            </div>
          ) : isCuentaTipo ? (
            <div style={{ marginBottom: 8 }}>
              {cuentasDelTipo.length === 0 ? (
                <div style={{ fontSize: 12, color: "var(--stamp)", padding: "8px 0" }}>
                  No tienes cuentas de tipo "{form.tipo}". Registra una en la sección Cuentas primero.
                </div>
              ) : (
                <>
                  <select
                    value={form.cuentaId}
                    onChange={(e) => setForm({ ...form, cuentaId: e.target.value })}
                    style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
                  >
                    <option value="">Selecciona la cuenta de {form.tipo.toLowerCase()}…</option>
                    {cuentasDelTipo.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nombre} · {c.entidadName}
                      </option>
                    ))}
                  </select>
                  {selectedCuenta && (
                    <div style={{ fontSize: 12, color: "var(--ink-soft)", marginTop: 6 }}>
                      {selectedCuenta.numeroCuenta && <>Cuenta {selectedCuenta.numeroCuenta} · </>}
                      {selectedCuenta.entidadName}
                    </div>
                  )}
                </>
              )}
            </div>
          ) : (
            <div style={{ marginBottom: 8 }}>
              {form.tipo === "Gasto" && (
                <>
                  <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
                    {["Variable", "Fijo"].map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setClasificacion(c)}
                        style={{
                          flex: 1,
                          padding: "6px 4px",
                          fontSize: 12,
                          fontWeight: 500,
                          borderRadius: 7,
                          border: "1px solid var(--line)",
                          background: form.clasificacion === c ? "var(--stamp-bg)" : "var(--card)",
                          color: form.clasificacion === c ? "var(--stamp)" : "var(--ink-soft)",
                          cursor: "pointer",
                        }}
                      >
                        {c === "Fijo" ? "Gasto fijo" : "Gasto variable"}
                      </button>
                    ))}
                  </div>

                  <div style={{ marginBottom: 8 }}>
                    <select
                      value={form.metodoPago}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          metodoPago: e.target.value,
                          tarjetaId: e.target.value === "Tarjeta de crédito" ? form.tarjetaId : "",
                          cuentaOrigenId: e.target.value === "Tarjeta de crédito" ? "" : form.cuentaOrigenId,
                        })
                      }
                      style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
                    >
                      {METODOS_PAGO.map((m) => (
                        <option key={m} value={m}>{m}</option>
                      ))}
                    </select>
                  </div>

                  {form.metodoPago === "Tarjeta de crédito" && (
                    <div style={{ marginBottom: 8 }}>
                      {tarjetasActivas.filter((t) => (t.tipoTarjeta || "Crédito") === "Crédito").length === 0 ? (
                        <div style={{ fontSize: 12, color: "var(--stamp)", padding: "8px 0" }}>
                          No tienes tarjetas de crédito activas. Registra una en la sección Tarjetas primero.
                        </div>
                      ) : (
                        <select
                          value={form.tarjetaId}
                          onChange={(e) => setForm({ ...form, tarjetaId: e.target.value })}
                          style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
                        >
                          <option value="">Selecciona la tarjeta…</option>
                          {tarjetasActivas
                            .filter((t) => (t.tipoTarjeta || "Crédito") === "Crédito")
                            .map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.nombre}{t.ultimos4 ? ` ····${t.ultimos4}` : ""} · {t.entidadName}
                              </option>
                            ))}
                        </select>
                      )}
                      {selectedTarjeta && selectedTarjeta.tieneMonedaSecundaria && (
                        <div style={{ marginTop: 8 }}>
                          <div style={{ fontSize: 11.5, color: "var(--ink-soft)", marginBottom: 4 }}>¿En qué moneda fue esta compra?</div>
                          <div style={{ display: "flex", gap: 6 }}>
                            {["RDS", "USD"].map((m) => (
                              <button
                                key={m}
                                type="button"
                                onClick={() => setForm({ ...form, monedaTarjeta: m })}
                                style={{
                                  flex: 1,
                                  padding: "7px 10px",
                                  fontSize: 12.5,
                                  fontWeight: 600,
                                  borderRadius: 7,
                                  border: `1px solid ${(form.monedaTarjeta || "RDS") === m ? "var(--sage)" : "var(--line)"}`,
                                  background: (form.monedaTarjeta || "RDS") === m ? "var(--sage-bg)" : "var(--card)",
                                  color: (form.monedaTarjeta || "RDS") === m ? "var(--sage)" : "var(--ink-soft)",
                                  cursor: "pointer",
                                }}
                              >
                                {m === "RDS" ? "RD$" : "US$"}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                      {(() => {
                        const liquidezCfgMov = normalizarConfigLiquidezTarjeta(liquidezTarjetaConfig);
                        if (!liquidezCfgMov.activo || !selectedTarjeta || (selectedTarjeta.tipoTarjeta || "Crédito") !== "Crédito") {
                          return null;
                        }
                        const evalLiq = evaluarConsumoConTarjeta({
                          tarjeta: selectedTarjeta,
                          fechaConsumo: form.date,
                          montoAdicional: parseFloat(form.amount) || 0,
                          tarjetas,
                          movimientos,
                          fuentesIngreso,
                          ingresosPuntuales,
                          ingresosReportados,
                          presupuesto,
                          presupuestoYear,
                          categoriasGasto,
                          prestamos,
                          contratos,
                          eventos,
                          renovaciones,
                          cuentas,
                          checklistTodos,
                          diasCobro,
                          tipoCambio,
                          config: liquidezCfgMov,
                        });
                        if (!evalLiq || evalLiq.sinDatosIngreso) return null;
                        const colorSt =
                          evalLiq.nivel === "critico"
                            ? "var(--stamp)"
                            : evalLiq.nivel === "alerta"
                              ? "var(--amber)"
                              : "var(--sage)";
                        const bgSt =
                          evalLiq.nivel === "critico"
                            ? "var(--stamp-bg)"
                            : evalLiq.nivel === "alerta"
                              ? "var(--amber-bg)"
                              : "var(--sage-bg)";
                        return (
                          <div
                            style={{
                              marginTop: 8,
                              padding: "8px 10px",
                              borderRadius: 8,
                              background: bgSt,
                              border: `1px solid ${colorSt}`,
                              fontSize: 11.5,
                              lineHeight: 1.45,
                            }}
                          >
                            <div style={{ fontWeight: 700, color: colorSt }}>
                              Pago {evalLiq.fechaPagoCorta} ({evalLiq.periodoLabel}) ·{" "}
                              {evalLiq.excedeTecho
                                ? `Excede techo seguro por ${formatMoney(evalLiq.excesoProyectado)}`
                                : `Margen seguro restante: ${formatMoney(evalLiq.margenDisponibleProyectado)}`}
                            </div>
                            <div style={{ color: "var(--ink-soft)", marginTop: 2 }}>
                              Techo TC: <strong className="despensa-mono">{formatMoney(evalLiq.techoSeguroTarjetas)}</strong> ·
                              Efectivo/transf. protegido: <strong className="despensa-mono">{formatMoney(evalLiq.reservaEfectivo)}</strong>
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  )}
                </>
              )}
              {form.tipo === "Ingreso" && cuentas.length > 0 && (
                <div style={{ marginBottom: 8 }}>
                  <select
                    value={form.cuentaId}
                    onChange={(e) => setForm({ ...form, cuentaId: e.target.value })}
                    style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
                  >
                    <option value="">Depositar en cuenta (opcional)…</option>
                    {evaluacionCuentasPago.cuentas.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nombre} · {c.entidadName} (Disp: {formatMoney(c.saldoDisponible)})
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {form.tipo === "Ingreso" && fuentesIngresoActivas.length > 0 && (
                <div style={{ marginBottom: 8 }}>
                  <select
                    value={form.fuenteIngresoId}
                    onChange={(e) => handleSelectFuente(e.target.value)}
                    style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
                  >
                    <option value="">Fuente de ingreso (opcional)…</option>
                    {fuentesIngresoActivas.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.nombre} · {f.frecuencia}
                      </option>
                    ))}
                  </select>
                  {selectedFuente && selectedFuente.montoEsperado != null && (
                    <div style={{ fontSize: 12, color: "var(--ink-soft)", marginTop: 6 }}>
                      Monto habitual: <span className="despensa-mono" style={{ color: "var(--sage)", fontWeight: 500 }}>{formatMoney(selectedFuente.montoEsperado)}</span> (ya lo pre-llenamos en el monto, puedes ajustarlo)
                    </div>
                  )}
                </div>
              )}
              {datosCarga && <AvisoCargaCombustible evaluacion={evaluarCargaCombustible(datosCarga)} />}
              <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                <select
                  value={form.category}
                  onChange={(e) => {
                    const category = e.target.value;
                    const metodo =
                      form.tipo === "Gasto" && categoriasGasto.find((c) => c.nombre === category)?.metodoPagoDefault;
                    setForm({
                      ...form,
                      category,
                      ...(metodo ? { metodoPago: metodo } : {}),
                      ...(metodo === "Tarjeta de crédito" && !form.tarjetaId && planCombustible?.tarjetaId && /^combustible$/i.test(category)
                        ? { tarjetaId: planCombustible.tarjetaId }
                        : {}),
                    });
                  }}
                  style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
                >
                  {form.tipo === "Ingreso" ? (
                    INGRESO_CATS.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))
                  ) : (
                    (() => {
                      const rawList = Array.from(new Set([
                        ...(form.clasificacion === "Fijo" ? GASTO_CATS_FIJO : GASTO_CATS_VARIABLE),
                        ...categoriasGasto
                          .filter((c) =>
                            form.clasificacion === "Fijo"
                              ? c.clasificacion === "Fijo"
                              : c.clasificacion !== "Fijo"
                          )
                          .map((c) => c.nombre),
                      ]));

                      const grupos = {};
                      for (const nombre of rawList) {
                        const catObj = categoriasGasto.find((c) => c.nombre === nombre);
                        const sup = inferirCategoriaSuperior(nombre, catObj?.categoriaSuperior);
                        if (!grupos[sup]) grupos[sup] = [];
                        grupos[sup].push(nombre);
                      }

                      return Object.entries(grupos).map(([sup, cats]) => (
                        <optgroup key={sup} label={sup}>
                          {cats.map((c) => {
                            const noEsencial = esCategoriaNoEsencial(categoriasGasto, c);
                            return (
                              <option key={c} value={c}>
                                {noEsencial ? `${c} (Solo puntos)` : c}
                              </option>
                            );
                          })}
                        </optgroup>
                      ));
                    })()
                  )}
                </select>
                <select
                  value={form.entidadId}
                  onChange={(e) => setForm({ ...form, entidadId: e.target.value })}
                  style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)" }}
                >
                  <option value="">Entidad (opcional)</option>
                  {entidades.map((e) => (
                    <option key={e.docId} value={e.docId}>{e.name}</option>
                  ))}
                </select>
              </div>
              {esFormGastoNoEsencial && coberturaPuntosForm && (
                <div
                  style={{
                    marginTop: 8,
                    padding: "9px 11px",
                    borderRadius: 8,
                    background: coberturaPuntosForm.cubre ? "var(--amber-bg)" : "var(--stamp-bg)",
                    border: `1px solid ${coberturaPuntosForm.cubre ? "var(--amber)" : "var(--stamp)"}`,
                    fontSize: 11.5,
                  }}
                >
                  <div style={{ fontWeight: 700, display: "flex", alignItems: "center", gap: 6, color: coberturaPuntosForm.cubre ? "var(--amber)" : "var(--stamp)", marginBottom: 3 }}>
                    <Lock size={12} /> Categoría no esencial (Deseo) · Requiere puntos generados
                  </div>
                  <div style={{ color: "var(--ink-soft)", lineHeight: 1.45 }}>
                    Puntos disponibles: <strong className="despensa-mono">{coberturaPuntosForm.puntosDisponibles.toLocaleString("es")} pts</strong>
                    {coberturaPuntosForm.cupoCanjeadoDisponible > 0 && (
                      <> · Cupo ya canjeado en quincena: <strong className="despensa-mono">{formatMoney(coberturaPuntosForm.cupoCanjeadoDisponible)}</strong></>
                    )}
                    {(parseFloat(form.amount) || 0) > 0 && (
                      <> · Consumirá al guardar: <strong className="despensa-mono">{coberturaPuntosForm.puntosNecesarios.toLocaleString("es")} pts</strong></>
                    )}
                  </div>
                  {!coberturaPuntosForm.cubre && (
                    <div style={{ marginTop: 4, fontWeight: 600, color: "var(--stamp)" }}>
                      Puntos insuficientes (faltan {coberturaPuntosForm.deficitPuntos.toLocaleString("es")} pts). Gana puntos pagando préstamos, tarjetas, gastos fijos o aportando a tus metas de ahorro.
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 8 }}>
            <input
              className="despensa-mono"
              type="number"
              step="0.01"
              min="0"
              placeholder="Monto"
              value={form.amount}
              onChange={(e) => setForm({ ...form, amount: e.target.value })}
              onKeyDown={(e) => e.key === "Enter" && handleAdd()}
              style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
            />
            <input
              type="date"
              value={form.date}
              onChange={(e) => setForm({ ...form, date: e.target.value })}
              style={{ padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13 }}
            />
          </div>

          {requiereCuentaOrigen && (
            <div style={{ marginBottom: 8 }}>
              <div style={{ fontSize: 11.5, color: "var(--ink)", fontWeight: 600, marginBottom: 4 }}>
                Cuenta desde donde vienen los fondos *
              </div>
              <select
                value={form.cuentaOrigenId}
                onChange={(e) => {
                  const val = e.target.value;
                  setForm({
                    ...form,
                    cuentaOrigenId: val,
                    metodoPago:
                      val === "__SIN_CUENTA__"
                        ? "Efectivo"
                        : val
                        ? (form.metodoPago === "Efectivo" ? "Transferencia" : form.metodoPago)
                        : form.metodoPago,
                  });
                }}
                style={{ width: "100%", padding: "8px 10px", border: `1px solid ${!form.cuentaOrigenId ? "var(--amber)" : "var(--line)"}`, borderRadius: 8, fontSize: 12.5, background: "var(--card)" }}
              >
                <option value="">— Selecciona la cuenta de origen —</option>
                {evaluacionCuentasPago.cuentas.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre} ({c.entidadName || "Banco"}) — Disp: {formatMoney(c.saldoDisponible)} {c.suficiente ? "✓ Cubre" : `(Faltan ${formatMoney(c.faltante)})`}
                  </option>
                ))}
                <option value="__SIN_CUENTA__">Efectivo / Sin descontar de mis cuentas</option>
              </select>
              {cuentaOrigenSeleccionada && (
                <div style={{ fontSize: 11.5, marginTop: 4, color: cuentaOrigenSeleccionada.suficiente ? "var(--sage)" : "var(--stamp)", fontWeight: 500 }}>
                  {cuentaOrigenSeleccionada.suficiente
                    ? `Fondos disponibles en ${cuentaOrigenSeleccionada.nombre}: ${formatMoney(cuentaOrigenSeleccionada.saldoDisponible)}${(parseFloat(form.amount) || 0) > 0 ? ` → Quedará en ${formatMoney(cuentaOrigenSeleccionada.saldoDisponible - (parseFloat(form.amount) || 0))}` : ""}`
                    : `Saldo insuficiente en ${cuentaOrigenSeleccionada.nombre}: solo tienes ${formatMoney(cuentaOrigenSeleccionada.saldoDisponible)} disponibles.`}
                </div>
              )}
            </div>
          )}

          <input
            placeholder="Descripción (opcional)"
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            onKeyDown={(e) => e.key === "Enter" && handleAdd()}
            style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, marginBottom: 10 }}
          />

          {(() => {
            const amountPreview = parseFloat(form.amount) || 0;
            if (form.tipo === "Ingreso" || amountPreview <= 0 || !Array.isArray(programasLealtad) || programasLealtad.length === 0) {
              return null;
            }
            const entidadPreview = (entidades || []).find((e) => e.docId === form.entidadId) || null;
            const tarjetaPreview = (tarjetas || []).find((t) => t.id === form.tarjetaId) || null;
            const membresiaPreview = (membresias || []).find((m) => m.id === form.membresiaId) || null;
            const previewList = evaluarProgramasParaMovimiento(
              {
                type: "Gasto",
                category:
                  form.tipo === "Pago de préstamo" ||
                  form.tipo === "Pago de tarjeta" ||
                  form.tipo === "Pago de membresía" ||
                  form.tipo === "Pago de servicio"
                    ? form.tipo
                    : form.category,
                amount: amountPreview,
                description: form.description || "",
                tarjetaId:
                  form.tipo === "Pago de tarjeta" || (form.tipo === "Gasto" && form.metodoPago === "Tarjeta de crédito")
                    ? form.tarjetaId || null
                    : null,
                monedaTarjeta: form.monedaTarjeta || "RDS",
                membresiaId: form.tipo === "Pago de membresía" ? form.membresiaId || null : null,
                entidadId:
                  form.tipo === "Pago de tarjeta"
                    ? tarjetaPreview?.entidadId || null
                    : form.tipo === "Pago de membresía"
                    ? membresiaPreview?.entidadId || null
                    : form.entidadId || null,
                entidadName:
                  form.tipo === "Pago de tarjeta"
                    ? tarjetaPreview?.entidadName || ""
                    : form.tipo === "Pago de membresía"
                    ? membresiaPreview?.entidadName || ""
                    : entidadPreview?.name || "",
              },
              programasLealtad,
              Number(tipoCambio) || 60
            );
            if (previewList.length === 0) return null;
            return (
              <div
                style={{
                  marginBottom: 10,
                  padding: "8px 10px",
                  borderRadius: 8,
                  border: "1px solid var(--line)",
                  background: "var(--paper)",
                  fontSize: 12,
                  color: "var(--ink)",
                  lineHeight: 1.45,
                }}
              >
                <span style={{ color: "var(--sage)", fontWeight: 600 }}>Acumulará en lealtad: </span>
                <span className="despensa-mono" style={{ fontWeight: 600 }}>
                  {previewList
                    .map((r) => `+${formatearSaldoLealtad(r.puntosGanados, r.programa.unidad)} (${r.programa.nombre})`)
                    .join(" · ")}
                </span>
              </div>
            );
          })()}

          <button
            onClick={handleAdd}
            disabled={saving || Boolean(esFormGastoNoEsencial && coberturaPuntosForm && !coberturaPuntosForm.cubre)}
            style={{
              padding: "7px 16px",
              fontSize: 13,
              fontWeight: 500,
              background: "var(--sage)",
              color: "#fff",
              border: "none",
              borderRadius: 8,
              cursor: saving || (esFormGastoNoEsencial && coberturaPuntosForm && !coberturaPuntosForm.cubre) ? "not-allowed" : "pointer",
              opacity: saving || (esFormGastoNoEsencial && coberturaPuntosForm && !coberturaPuntosForm.cubre) ? 0.55 : 1,
            }}
          >
            {saving ? "Guardando…" : "Guardar movimiento"}
          </button>
          {formError && (
            <div style={{ marginTop: 10, fontSize: 12, color: "var(--stamp)" }}>{formError}</div>
          )}
        </div>
      )}

      {(() => {
        const renderEditFechaForm = (m) => (
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ padding: 10, background: "var(--card)", border: "1px solid var(--line)", borderRadius: 8 }}
          >
            <div style={{ fontSize: 11, fontWeight: 600, color: "var(--ink)", marginBottom: 6 }}>Editar fecha del movimiento</div>
            <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "180px 1fr", gap: 8, marginBottom: 8 }}>
              <div>
                <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginBottom: 3 }}>Nueva fecha</div>
                <input
                  type="date"
                  value={editFecha}
                  onChange={(e) => setEditFecha(e.target.value)}
                  style={{ width: "100%", padding: "7px 9px", border: "1px solid var(--line)", borderRadius: 7, fontSize: 13 }}
                />
              </div>
              <div>
                <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginBottom: 3 }}>Motivo del cambio (obligatorio)</div>
                <input
                  placeholder="Ej. Se registró con la fecha equivocada"
                  value={editMotivo}
                  onChange={(e) => setEditMotivo(e.target.value)}
                  style={{ width: "100%", padding: "7px 9px", border: "1px solid var(--line)", borderRadius: 7, fontSize: 13 }}
                />
              </div>
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              <button
                onClick={() => saveEditFecha(m)}
                disabled={editFechaSaving}
                style={{ display: "flex", alignItems: "center", gap: 5, padding: "6px 12px", fontSize: 12, fontWeight: 500, background: "var(--sage)", color: "#fff", border: "none", borderRadius: 7, cursor: editFechaSaving ? "not-allowed" : "pointer" }}
              >
                <Check size={12} /> {editFechaSaving ? "Guardando…" : "Guardar"}
              </button>
              <button
                onClick={cancelEditFecha}
                style={{ padding: "6px 12px", fontSize: 12, fontWeight: 500, background: "var(--card)", color: "var(--ink-soft)", border: "1px solid var(--line)", borderRadius: 7, cursor: "pointer" }}
              >
                Cancelar
              </button>
            </div>
            {editFechaError && <div style={{ marginTop: 6, fontSize: 11.5, color: "var(--stamp)" }}>{editFechaError}</div>}
          </div>
        );

        const renderEditMontoForm = (m) => (
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ padding: 10, background: "var(--card)", border: "1px solid var(--line)", borderRadius: 8 }}
          >
            <div style={{ fontSize: 11, fontWeight: 600, color: "var(--ink)", marginBottom: 6 }}>Editar monto del movimiento</div>
            <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "180px 1fr", gap: 8, marginBottom: 8 }}>
              <div>
                <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginBottom: 3 }}>Nuevo monto</div>
                <input
                  type="number"
                  step="0.01"
                  value={editMonto}
                  onChange={(e) => setEditMonto(e.target.value)}
                  style={{ width: "100%", padding: "7px 9px", border: "1px solid var(--line)", borderRadius: 7, fontSize: 13 }}
                />
              </div>
              <div>
                <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginBottom: 3 }}>Motivo del cambio (obligatorio)</div>
                <input
                  placeholder="Ej. Puse un monto menor al real por error"
                  value={editMontoMotivo}
                  onChange={(e) => setEditMontoMotivo(e.target.value)}
                  style={{ width: "100%", padding: "7px 9px", border: "1px solid var(--line)", borderRadius: 7, fontSize: 13 }}
                />
              </div>
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              <button
                onClick={() => saveEditMonto(m)}
                disabled={editMontoSaving}
                style={{ display: "flex", alignItems: "center", gap: 5, padding: "6px 12px", fontSize: 12, fontWeight: 500, background: "var(--sage)", color: "#fff", border: "none", borderRadius: 7, cursor: editMontoSaving ? "not-allowed" : "pointer" }}
              >
                <Check size={12} /> {editMontoSaving ? "Guardando…" : "Guardar"}
              </button>
              <button
                onClick={cancelEditMonto}
                style={{ padding: "6px 12px", fontSize: 12, fontWeight: 500, background: "var(--card)", color: "var(--ink-soft)", border: "1px solid var(--line)", borderRadius: 7, cursor: "pointer" }}
              >
                Cancelar
              </button>
            </div>
            {editMontoError && <div style={{ marginTop: 6, fontSize: 11.5, color: "var(--stamp)" }}>{editMontoError}</div>}
          </div>
        );

        const renderMovIcon = (m) => (
          <div
            style={{
              width: 24,
              height: 24,
              borderRadius: "50%",
              flexShrink: 0,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              background: m.type === "Ingreso" || m.type === "Desembolso" ? "var(--sage-bg)" : "var(--stamp-bg)",
              color: m.type === "Ingreso" || m.type === "Desembolso" ? "var(--sage)" : "var(--stamp)",
            }}
          >
            {m.category === "Desembolso de préstamo" || m.type === "Desembolso" ? (
              <Landmark size={12} />
            ) : m.category === "Pago de préstamo" ? (
              <Landmark size={12} />
            ) : m.category === "Pago de tarjeta" ? (
              <CreditCard size={12} />
            ) : m.metodoPago === "Tarjeta de crédito" ? (
              <CreditCard size={12} />
            ) : m.category === "Pago de membresía" ? (
              <Ticket size={12} />
            ) : m.category === "Pago de servicio" ? (
              <Zap size={12} />
            ) : m.fuenteIngresoNombre ? (
              <Briefcase size={12} />
            ) : CUENTA_MOVIMIENTO_TIPOS.includes(m.category) ? (
              <PiggyBank size={12} />
            ) : m.type === "Ingreso" ? (
              <TrendingUp size={12} />
            ) : (
              <TrendingDown size={12} />
            )}
          </div>
        );

        if (movimientos.length === 0) {
          return (
            <div style={{ textAlign: "center", padding: "2.5rem 1rem", color: "var(--ink-soft)", fontSize: 13 }}>
              Todavía no registraste ningún movimiento.
            </div>
          );
        }

        if (!isMobile && vistaModo === "tabla") {
          return (
            <CrudTable
              borderless
              rows={paginated}
              columns={[
                {
                  key: "no",
                  label: "No.",
                  mono: true,
                  render: (_m, idx) => (
                    <span style={{ color: "var(--ink-soft)", fontWeight: 600 }}>
                      {(page - 1) * PAGE_SIZE + idx + 1}
                    </span>
                  ),
                },
                {
                  key: "fecha",
                  label: "Fecha",
                  mono: true,
                  render: (m) => (
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                      <span>{formatDateDisplay(m.date)}</span>
                      {m.historialCambiosFecha?.length > 0 && (
                        <span title={`Fecha editada ${m.historialCambiosFecha.length} vez(es)`} style={{ display: "inline-flex" }}>
                          <History size={11} style={{ color: "var(--ink-soft)" }} />
                        </span>
                      )}
                    </span>
                  ),
                },
                {
                  key: "categoria",
                  label: "Categoría / Detalle",
                  wrap: true,
                  render: (m) => {
                    const infoCuota = m.category === "Pago de préstamo" ? cuotaNumeroPorMovimientoId.get(m.id) : null;
                    const subPartes = [
                      m.prestamoNumero,
                      m.tarjetaNombre,
                      m.membresiaNombre,
                      m.fuenteIngresoNombre,
                      m.contratoNombre,
                      m.description,
                    ].filter(Boolean);
                    return (
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        {renderMovIcon(m)}
                        <div style={{ minWidth: 0 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                            <span style={{ fontWeight: 600, color: "var(--ink)" }}>{m.category}</span>
                            {infoCuota && (
                              <span
                                className="despensa-mono"
                                style={{
                                  fontSize: 10.5,
                                  fontWeight: 700,
                                  padding: "1px 6px",
                                  borderRadius: 6,
                                  background: "var(--sage-bg)",
                                  color: "var(--sage)",
                                }}
                              >
                                Cuota #{infoCuota.numero}{infoCuota.total ? `/${infoCuota.total}` : ""}
                              </span>
                            )}
                            {m.clasificacion && (
                              <span
                                className="despensa-mono"
                                style={{
                                  fontSize: 10,
                                  padding: "1px 6px",
                                  borderRadius: 10,
                                  background: m.clasificacion === "Fijo" ? "var(--stamp-bg)" : "var(--sage-bg)",
                                  color: m.clasificacion === "Fijo" ? "var(--stamp)" : "var(--sage)",
                                }}
                              >
                                {m.clasificacion}
                              </span>
                            )}
                          </div>
                          {subPartes.length > 0 && (
                            <div style={{ fontSize: 11, color: "var(--ink-soft)" }}>{subPartes.join(" · ")}</div>
                          )}
                          {(m.esNoEsencial || m.puntosUsados > 0) && (
                            <div style={{ fontSize: 10.5, color: "var(--amber)", fontWeight: 600 }}>
                              No esencial · {m.puntosUsados > 0 ? `Usó ${m.puntosUsados.toLocaleString("es")} pts` : "Cubierto con cupo de puntos"}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  },
                },
                {
                  key: "origen",
                  label: "Entidad / Cuenta",
                  wrap: true,
                  render: (m) => {
                    const detalles = [];
                    if (m.entidadName) detalles.push(m.entidadName);
                    if (m.cuentaNombre && m.type === "Desembolso") detalles.push(`Acreditado: ${m.cuentaNombre}`);
                    else if (m.cuentaNombre && m.type === "Ingreso") detalles.push(`Cuenta: ${m.cuentaNombre}`);
                    if (m.cuentaOrigenNombre) detalles.push(`Desde: ${m.cuentaOrigenNombre}`);
                    if (m.metodoPago) detalles.push(m.metodoPago);
                    return (
                      <span style={{ fontSize: 12, color: "var(--ink-soft)" }}>
                        {detalles.length > 0 ? detalles.join(" · ") : "—"}
                      </span>
                    );
                  },
                },
                {
                  key: "monto",
                  label: "Monto",
                  align: "right",
                  mono: true,
                  render: (m) => (
                    <span
                      style={{
                        fontWeight: 600,
                        color: m.type === "Ingreso" || m.type === "Desembolso" ? "var(--sage)" : "var(--stamp)",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 4,
                      }}
                    >
                      {m.type === "Ingreso" || m.type === "Desembolso" ? "+" : "−"}
                      {formatMoney(m.amount)}
                      {m.historialCambiosMonto?.length > 0 && (
                        <span title={`Monto editado ${m.historialCambiosMonto.length} vez(es)`} style={{ display: "inline-flex" }}>
                          <History size={11} style={{ color: "var(--ink-soft)" }} />
                        </span>
                      )}
                    </span>
                  ),
                },
              ]}
              extraActions={(m) => (
                <>
                  <button
                    type="button"
                    onClick={() => (editandoMontoId === m.id ? cancelEditMonto() : startEditMonto(m))}
                    title="Editar monto"
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      padding: "5px 10px",
                      fontSize: 12,
                      fontWeight: 500,
                      borderRadius: 6,
                      border: "1px solid var(--line)",
                      background: editandoMontoId === m.id ? "var(--sage-bg)" : "var(--card)",
                      color: editandoMontoId === m.id ? "var(--sage)" : "var(--ink)",
                      cursor: "pointer",
                    }}
                  >
                    <Pencil size={12} /> Monto
                  </button>
                  <button
                    type="button"
                    onClick={() => (editandoFechaId === m.id ? cancelEditFecha() : startEditFecha(m))}
                    title="Editar fecha"
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      padding: "5px 10px",
                      fontSize: 12,
                      fontWeight: 500,
                      borderRadius: 6,
                      border: "1px solid var(--line)",
                      background: editandoFechaId === m.id ? "var(--sage-bg)" : "var(--card)",
                      color: editandoFechaId === m.id ? "var(--sage)" : "var(--ink)",
                      cursor: "pointer",
                    }}
                  >
                    <Calendar size={12} /> Fecha
                  </button>
                </>
              )}
              onDelete={async (m) => {
                const motivo = await confirm("¿Eliminar este movimiento? Escribe brevemente por qué.", {
                  requireReason: true,
                  reasonPlaceholder: "Ej. Lo registré por error",
                });
                if (motivo) await eliminarMovimientoConAviso(m.id, motivo);
              }}
              isRowExpanded={(m) => editandoMontoId === m.id || editandoFechaId === m.id}
              renderExpandedRow={(m) => (editandoMontoId === m.id ? renderEditMontoForm(m) : renderEditFechaForm(m))}
            />
          );
        }

        if (isMobile) {
          const detalleMovil = detalleMovilId
            ? movimientos.find((x) => x.id === detalleMovilId) || null
            : null;
          const detalleCuota =
            detalleMovil && detalleMovil.category === "Pago de préstamo"
              ? cuotaNumeroPorMovimientoId.get(detalleMovil.id)
              : null;

          const getTituloMovil = (m) => {
            if (m.category === "Pago de préstamo" && m.prestamoNumero) {
              return `Préstamo ${m.prestamoNumero}`;
            }
            if (m.category === "Pago de tarjeta" && m.tarjetaNombre) {
              return `Tarjeta ${m.tarjetaNombre}`;
            }
            if (m.category === "Pago de membresía" && m.membresiaNombre) {
              return m.membresiaNombre;
            }
            if (m.category === "Pago de servicio" && m.contratoNombre) {
              return m.contratoNombre;
            }
            if (m.type === "Ingreso" && m.fuenteIngresoNombre) {
              return m.fuenteIngresoNombre;
            }
            return m.category || m.type;
          };

          const getSubtituloMovil = (m) => {
            const partes = [formatDateShort(m.date)];
            const infoCuota =
              m.category === "Pago de préstamo"
                ? cuotaNumeroPorMovimientoId.get(m.id)
                : null;
            if (infoCuota) {
              partes.push(
                `Cuota ${infoCuota.numero}${infoCuota.total ? `/${infoCuota.total}` : ""}`
              );
            } else {
              const contexto =
                m.description ||
                m.cuentaOrigenNombre ||
                m.cuentaNombre ||
                m.entidadName ||
                m.metodoPago ||
                "";
              if (contexto) partes.push(contexto);
            }
            return partes.filter(Boolean).join(" · ");
          };

          return (
            <>
              <div className="despensa-movm-card">
                {paginated.map((m, i) => {
                  const esEntrada = m.type === "Ingreso" || m.type === "Desembolso";
                  return (
                    <SwipeableRow
                      key={m.id}
                      onDelete={async () => {
                        const motivo = await confirm(
                          "¿Eliminar este movimiento? Escribe brevemente por qué.",
                          {
                            requireReason: true,
                            reasonPlaceholder: "Ej. Lo registré por error",
                          }
                        );
                        if (motivo) {
                          if (detalleMovilId === m.id) setDetalleMovilId(null);
                          await eliminarMovimientoConAviso(m.id, motivo);
                        }
                      }}
                    >
                      <button
                        type="button"
                        className={`despensa-movm-row${i > 0 ? " has-divider" : ""}`}
                        onClick={() => {
                          cancelEditFecha();
                          cancelEditMonto();
                          setDetalleMovilId(m.id);
                        }}
                      >
                        <span
                          className={`despensa-movm-icon${esEntrada ? " is-in" : " is-out"}`}
                          aria-hidden="true"
                        >
                          {m.category === "Desembolso de préstamo" || m.type === "Desembolso" || m.category === "Pago de préstamo" ? (
                            <Landmark size={16} />
                          ) : m.category === "Pago de tarjeta" || m.metodoPago === "Tarjeta de crédito" ? (
                            <CreditCard size={16} />
                          ) : m.category === "Pago de membresía" ? (
                            <Ticket size={16} />
                          ) : m.category === "Pago de servicio" ? (
                            <Zap size={16} />
                          ) : m.fuenteIngresoNombre ? (
                            <Briefcase size={16} />
                          ) : CUENTA_MOVIMIENTO_TIPOS.includes(m.category) ? (
                            <PiggyBank size={16} />
                          ) : m.type === "Ingreso" ? (
                            <TrendingUp size={16} />
                          ) : (
                            <TrendingDown size={16} />
                          )}
                        </span>

                        <span className="despensa-movm-copy">
                          <span className="despensa-movm-title">{getTituloMovil(m)}</span>
                          <span className="despensa-movm-sub">{getSubtituloMovil(m)}</span>
                        </span>

                        <span className="despensa-movm-right">
                          <span
                            className={`despensa-mono despensa-movm-amount${esEntrada ? " is-in" : " is-out"}`}
                          >
                            {esEntrada ? "+" : "−"}
                            {formatMoney(m.amount)}
                          </span>
                          <ChevronRight size={15} className="despensa-movm-chev" aria-hidden="true" />
                        </span>
                      </button>
                    </SwipeableRow>
                  );
                })}
              </div>

              {detalleMovil &&
                typeof document !== "undefined" &&
                createPortal(
                  <div
                    className="despensa-clm-sheet-backdrop"
                    onClick={() => {
                      cancelEditFecha();
                      cancelEditMonto();
                      setDetalleMovilId(null);
                    }}
                  >
                    <div
                      className="despensa-clm-sheet"
                      role="dialog"
                      aria-modal="true"
                      aria-label="Detalle del movimiento"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="despensa-clm-sheet-handle" />
                      <div className="despensa-clm-sheet-head">
                        <div>
                          <div className="despensa-clm-sheet-title">
                            {getTituloMovil(detalleMovil)}
                          </div>
                          <div className="despensa-clm-sheet-sub">
                            {formatDateDisplay(detalleMovil.date)} · {detalleMovil.category}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="despensa-clm-sheet-close"
                          onClick={() => {
                            cancelEditFecha();
                            cancelEditMonto();
                            setDetalleMovilId(null);
                          }}
                          aria-label="Cerrar detalle"
                        >
                          <X size={18} />
                        </button>
                      </div>

                      <div className="despensa-movm-detail-body">
                        <div
                          className={`despensa-mono despensa-movm-detail-amount${
                            detalleMovil.type === "Ingreso" || detalleMovil.type === "Desembolso"
                              ? " is-in"
                              : " is-out"
                          }`}
                        >
                          {detalleMovil.type === "Ingreso" || detalleMovil.type === "Desembolso"
                            ? "+"
                            : "−"}
                          {formatMoney(detalleMovil.amount)}
                        </div>

                        <div className="despensa-movm-detail-list">
                          {detalleMovil.description && (
                            <div className="despensa-movm-detail-row">
                              <span>Descripción</span>
                              <strong>{detalleMovil.description}</strong>
                            </div>
                          )}
                          {detalleCuota && (
                            <div className="despensa-movm-detail-row">
                              <span>Cuota</span>
                              <strong className="despensa-mono">
                                #{detalleCuota.numero}
                                {detalleCuota.total ? ` de ${detalleCuota.total}` : ""}
                              </strong>
                            </div>
                          )}
                          {detalleMovil.entidadName && (
                            <div className="despensa-movm-detail-row">
                              <span>Entidad</span>
                              <strong>{detalleMovil.entidadName}</strong>
                            </div>
                          )}
                          {detalleMovil.cuentaOrigenNombre && (
                            <div className="despensa-movm-detail-row">
                              <span>Cuenta origen</span>
                              <strong>{detalleMovil.cuentaOrigenNombre}</strong>
                            </div>
                          )}
                          {detalleMovil.cuentaNombre && (
                            <div className="despensa-movm-detail-row">
                              <span>Cuenta</span>
                              <strong>{detalleMovil.cuentaNombre}</strong>
                            </div>
                          )}
                          {detalleMovil.metodoPago && (
                            <div className="despensa-movm-detail-row">
                              <span>Método</span>
                              <strong>{detalleMovil.metodoPago}</strong>
                            </div>
                          )}
                          {detalleMovil.clasificacion && (
                            <div className="despensa-movm-detail-row">
                              <span>Tipo</span>
                              <strong>{detalleMovil.clasificacion}</strong>
                            </div>
                          )}
                        </div>

                        {editandoMontoId === detalleMovil.id && renderEditMontoForm(detalleMovil)}
                        {editandoFechaId === detalleMovil.id && renderEditFechaForm(detalleMovil)}

                        <div className="despensa-movm-detail-actions">
                          <button
                            type="button"
                            className="despensa-movm-detail-btn"
                            onClick={() =>
                              editandoMontoId === detalleMovil.id
                                ? cancelEditMonto()
                                : startEditMonto(detalleMovil)
                            }
                          >
                            <Pencil size={15} />
                            <span>Monto</span>
                          </button>
                          <button
                            type="button"
                            className="despensa-movm-detail-btn"
                            onClick={() =>
                              editandoFechaId === detalleMovil.id
                                ? cancelEditFecha()
                                : startEditFecha(detalleMovil)
                            }
                          >
                            <Calendar size={15} />
                            <span>Fecha</span>
                          </button>
                          <button
                            type="button"
                            className="despensa-movm-detail-btn is-danger"
                            onClick={async () => {
                              const motivo = await confirm(
                                "¿Eliminar este movimiento? Escribe brevemente por qué.",
                                {
                                  requireReason: true,
                                  reasonPlaceholder: "Ej. Lo registré por error",
                                }
                              );
                              if (motivo) {
                                setDetalleMovilId(null);
                                await eliminarMovimientoConAviso(detalleMovil.id, motivo);
                              }
                            }}
                          >
                            <Trash2 size={15} />
                            <span>Eliminar</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>,
                  document.body
                )}
            </>
          );
        }

        return (
          <div className="despensa-mov-list-wrap" style={{ minHeight: PAGE_SIZE * 56 }}>
            {paginated.map((m, i) => (
              <SwipeableRow key={m.id} onDelete={async () => { const motivo = await confirm("¿Eliminar este movimiento? Escribe brevemente por qué.", { requireReason: true, reasonPlaceholder: "Ej. Lo registré por error" }); if (motivo) await eliminarMovimientoConAviso(m.id, motivo); }}>
              <div
                className="despensa-row"
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  padding: "12px 20px",
                  borderTop: i === 0 ? "none" : "1px solid var(--line-soft)",
                }}
              >
                {renderMovIcon(m)}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13.5, fontWeight: 500, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <span>{m.category}</span>
                    {m.prestamoNumero && <span className="despensa-mono" style={{ fontWeight: 400, color: "var(--ink-soft)" }}>· {m.prestamoNumero}</span>}
                    {m.category === "Pago de préstamo" && cuotaNumeroPorMovimientoId.has(m.id) && (() => {
                      const infoCuota = cuotaNumeroPorMovimientoId.get(m.id);
                      return (
                        <span
                          className="despensa-mono"
                          style={{
                            fontSize: 10.5,
                            fontWeight: 700,
                            padding: "1px 6px",
                            borderRadius: 6,
                            background: "var(--sage-bg)",
                            color: "var(--sage)",
                          }}
                        >
                          Cuota #{infoCuota.numero}{infoCuota.total ? `/${infoCuota.total}` : ""}
                        </span>
                      );
                    })()}
                    {m.tarjetaNombre && <span style={{ fontWeight: 400, color: "var(--ink-soft)" }}>· {m.tarjetaNombre}</span>}
                    {m.membresiaNombre && <span style={{ fontWeight: 400, color: "var(--ink-soft)" }}>· {m.membresiaNombre}</span>}
                    {m.fuenteIngresoNombre && <span style={{ fontWeight: 400, color: "var(--ink-soft)" }}>· {m.fuenteIngresoNombre}</span>}
                    {m.contratoNombre && <span style={{ fontWeight: 400, color: "var(--ink-soft)" }}>· {m.contratoNombre}</span>}
                    {m.description && <span style={{ fontWeight: 400, color: "var(--ink-soft)" }}>· {m.description}</span>}
                  </div>
                  <div style={{ fontSize: 11, color: "var(--ink-soft)", marginTop: 1 }}>
                    {formatDateDisplay(m.date)}
                    {m.entidadName && <> · {m.entidadName}</>}
                    {m.cuentaNombre && m.type === "Desembolso" && <> · Acreditado en {m.cuentaNombre}</>}
                    {m.cuentaNombre && m.type === "Ingreso" && <> · Cuenta: {m.cuentaNombre}</>}
                    {m.cuentaOrigenNombre && <> · Pagado desde: {m.cuentaOrigenNombre}</>}
                    {(m.esNoEsencial || m.puntosUsados > 0) && (
                      <span style={{ color: "var(--amber)", fontWeight: 600 }}>
                        {" "}· {m.puntosUsados > 0 ? `Usó ${m.puntosUsados.toLocaleString("es")} pts` : "Cupo de puntos"}
                      </span>
                    )}
                    {m.clasificacion && (
                      <span
                        className="despensa-mono"
                        style={{
                          marginLeft: 6,
                          fontSize: 10,
                          padding: "1px 6px",
                          borderRadius: 10,
                          background: m.clasificacion === "Fijo" ? "var(--stamp-bg)" : "var(--sage-bg)",
                          color: m.clasificacion === "Fijo" ? "var(--stamp)" : "var(--sage)",
                        }}
                      >
                        {m.clasificacion}
                      </span>
                    )}
                    {m.historialCambiosFecha?.length > 0 && (
                      <span title={`Fecha editada ${m.historialCambiosFecha.length} vez(es)`} style={{ marginLeft: 6, display: "inline-flex", verticalAlign: "middle" }}>
                        <History size={11} style={{ color: "var(--ink-soft)" }} />
                      </span>
                    )}
                  </div>

                  {editandoFechaId === m.id && <div style={{ marginTop: 8 }}>{renderEditFechaForm(m)}</div>}
                  {editandoMontoId === m.id && <div style={{ marginTop: 8 }}>{renderEditMontoForm(m)}</div>}
                </div>
                <span
                  className="despensa-mono"
                  style={{ fontSize: 13, fontWeight: 500, color: m.type === "Ingreso" || m.type === "Desembolso" ? "var(--sage)" : "var(--stamp)", flexShrink: 0, display: "inline-flex", alignItems: "center", gap: 4 }}
                >
                  {m.type === "Ingreso" || m.type === "Desembolso" ? "+" : "−"}{formatMoney(m.amount)}
                  {m.historialCambiosMonto?.length > 0 && (
                    <span title={`Monto editado ${m.historialCambiosMonto.length} vez(es)`} style={{ display: "inline-flex" }}>
                      <History size={11} style={{ color: "var(--ink-soft)" }} />
                    </span>
                  )}
                </span>
                <button
                  onClick={() => (editandoMontoId === m.id ? cancelEditMonto() : startEditMonto(m))}
                  title="Editar monto"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    width: 26,
                    height: 26,
                    background: "transparent",
                    color: editandoMontoId === m.id ? "var(--sage)" : "var(--ink-soft)",
                    border: "none",
                    borderRadius: 6,
                    cursor: "pointer",
                    flexShrink: 0,
                  }}
                >
                  <Pencil size={13} />
                </button>
                <button
                  onClick={() => (editandoFechaId === m.id ? cancelEditFecha() : startEditFecha(m))}
                  title="Editar fecha"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    width: 26,
                    height: 26,
                    background: "transparent",
                    color: editandoFechaId === m.id ? "var(--sage)" : "var(--ink-soft)",
                    border: "none",
                    borderRadius: 6,
                    cursor: "pointer",
                    flexShrink: 0,
                  }}
                >
                  <Calendar size={13} />
                </button>
                <button
                  onClick={async () => {
                    const motivo = await confirm("¿Eliminar este movimiento? Escribe brevemente por qué.", {
                      requireReason: true,
                      reasonPlaceholder: "Ej. Lo registré por error",
                    });
                    if (motivo) await eliminarMovimientoConAviso(m.id, motivo);
                  }}
                  title="Eliminar movimiento"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    width: 26,
                    height: 26,
                    background: "transparent",
                    color: "var(--ink-soft)",
                    border: "none",
                    borderRadius: 6,
                    cursor: "pointer",
                    flexShrink: 0,
                  }}
                >
                  <Trash2 size={13} />
                </button>
              </div>
              </SwipeableRow>
            ))}
          </div>
        );
      })()}

      <Pagination page={page} totalItems={movimientos.length} pageSize={PAGE_SIZE} onPageChange={setPage} />
    </div>
  );
}
