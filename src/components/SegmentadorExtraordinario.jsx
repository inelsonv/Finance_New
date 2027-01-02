import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  CreditCard,
  Landmark,
  PiggyBank,
  Receipt,
  Gift,
  Award,
  Palmtree,
  Plus,
  Trash2,
  Pencil,
  Check,
  X,
  ArrowRight,
  CheckCircle2,
  AlertTriangle,
  Wallet,
} from "lucide-react";
import {
  addAsignacionExtraordinaria,
  updateAsignacionExtraordinaria,
  deleteAsignacionExtraordinaria,
  ejecutarAsignacionExtraordinaria,
  setPresupuestoCelda,
  setPresupuestoCeldaCompartida,
  setTarjetaPresupuestoCelda,
  setPrestamoPresupuestoCelda,
} from "../lib/db";
import {
  MESES_NOMBRES_INGRESO,
  construirEventosExtraordinariosAnual,
  construirEventoDeQuincena,
  resumirAsignacionesEvento,
  categoriaSegmentoDeDestino,
} from "../lib/presupuestoIngreso";
import { evaluarCompromisoMensualPrestamo, esMicrocreditoPrestamo, pagadoDePrestamo, tituloPrestamo } from "../lib/endeudamiento";
import { calcularSaldoPendientePrestamo, evaluarCuentasParaPago } from "../lib/cuentasSaldo";
import { cuotaDentroDeCalendarioPrestamo, esCuotaDivididaEnMes, estaPrestamoQuincenalActivoEnPeriodo } from "../lib/prestamoDivision";
import { confirm } from "../lib/confirm";
import { lanzarCoheteHaciaPuntos } from "../lib/coheteVolando";

const DESTINO_TIPOS = [
  { id: "tarjeta", label: "Pago a Tarjeta", icon: CreditCard, color: "var(--stamp)" },
  { id: "prestamo", label: "Abono a Préstamo", icon: Landmark, color: "var(--stamp)" },
  { id: "ahorro", label: "Ahorro / Meta", icon: PiggyBank, color: "var(--sage)" },
  { id: "gasto", label: "Gasto / Compromiso", icon: Receipt, color: "var(--amber)" },
  { id: "otro", label: "Otro destino", icon: Gift, color: "var(--ink)" },
];

function formatMoney(n) {
  const v = Number.isFinite(Number(n)) ? Number(n) : 0;
  return "$" + v.toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatDateDisplay(dateStr) {
  if (!dateStr || typeof dateStr !== "string") return "";
  const [y, m, d] = dateStr.split("-");
  if (!y || !m || !d) return dateStr;
  return `${d}/${m}/${y}`;
}

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

function IconoEvento({ tipo, size = 14 }) {
  if (tipo === "Doble Sueldo") return <Gift size={size} />;
  if (tipo === "Bonificación") return <Award size={size} />;
  if (tipo === "Bono Vacacional") return <Palmtree size={size} />;
  return <Gift size={size} />;
}

export default function SegmentadorExtraordinario({
  year = new Date().getFullYear(),
  fuentesIngreso = [],
  ingresosPuntuales = [],
  vacaciones = [],
  diasCobro = [15, 30],
  tarjetas = [],
  prestamos = [],
  metasAhorro = [],
  cuentas = [],
  categoriasGasto = [],
  movimientos = [],
  tipoCambio = null,
  asignacionesExtraordinarias = [],
  presupuesto = null,
  esVistaCompartida = false,
  infoCompartido = null,
  permitirTodasLasQuincenas = false,
  quincenaInicial = null,
  destinoPreset = null,
  eventoKeyInicial = null,
  onOpenChecklist = null,
  onClose = null,
}) {
  const { eventos, resumen: presupuestoIngresosAnual } = useMemo(
    () =>
      construirEventosExtraordinariosAnual({
        fuentesIngreso,
        ingresosPuntuales,
        vacaciones,
        year,
        diasCobro,
      }),
    [fuentesIngreso, ingresosPuntuales, vacaciones, year, diasCobro]
  );

  const [alcanceSelector, setAlcanceSelector] = useState(() => {
    if (quincenaInicial && !eventos.some((e) => e.quincena === quincenaInicial)) return "quincena";
    return eventos.length > 0 ? "eventos" : permitirTodasLasQuincenas ? "quincena" : "eventos";
  });
  const [mesQuincenaSel, setMesQuincenaSel] = useState(() => {
    if (quincenaInicial) return Number(quincenaInicial.split("-")[0]) || 12;
    return 12;
  });
  const [qQuincenaSel, setQQuincenaSel] = useState(() => {
    if (quincenaInicial) return quincenaInicial.split("-")[1] === "Q1" ? "Q1" : "Q2";
    return "Q2";
  });

  const [eventoKeySeleccionado, setEventoKeySeleccionado] = useState(
    () => eventoKeyInicial || eventos[0]?.eventoKey || ""
  );
  const [baseModo, setBaseModo] = useState(() =>
    permitirTodasLasQuincenas ? "totalQuincena" : "extraordinario"
  );

  useEffect(() => {
    if (eventoKeyInicial) {
      setEventoKeySeleccionado(eventoKeyInicial);
      setAlcanceSelector("eventos");
    }
  }, [eventoKeyInicial]);

  useEffect(() => {
    if (quincenaInicial) {
      const [mStr, qStr] = String(quincenaInicial).split("-");
      const mNum = Number(mStr);
      if (mNum >= 1 && mNum <= 12) setMesQuincenaSel(mNum);
      if (qStr === "Q1" || qStr === "Q2") setQQuincenaSel(qStr);
      const evMatch = eventos.find((e) => e.quincena === quincenaInicial);
      if (evMatch) {
        setEventoKeySeleccionado(evMatch.eventoKey);
      } else if (permitirTodasLasQuincenas) {
        setAlcanceSelector("quincena");
      }
      setBaseModo("totalQuincena");
    }
  }, [quincenaInicial, eventos, permitirTodasLasQuincenas]);

  useEffect(() => {
    if (eventos.length > 0 && !eventos.some((e) => e.eventoKey === eventoKeySeleccionado)) {
      setEventoKeySeleccionado(eventos[0].eventoKey);
    }
  }, [eventos, eventoKeySeleccionado]);

  const eventoActual = useMemo(() => {
    if (alcanceSelector === "quincena") {
      return construirEventoDeQuincena({
        presupuestoIngresosAnual,
        eventosExtraordinarios: eventos,
        year,
        mes: mesQuincenaSel,
        quincena: qQuincenaSel,
      });
    }
    const ev = eventos.find((e) => e.eventoKey === eventoKeySeleccionado) || eventos[0] || null;
    if (ev) return ev;
    if (permitirTodasLasQuincenas) {
      return construirEventoDeQuincena({
        presupuestoIngresosAnual,
        eventosExtraordinarios: eventos,
        year,
        mes: mesQuincenaSel,
        quincena: qQuincenaSel,
      });
    }
    return null;
  }, [
    alcanceSelector,
    presupuestoIngresosAnual,
    eventos,
    year,
    mesQuincenaSel,
    qQuincenaSel,
    eventoKeySeleccionado,
    permitirTodasLasQuincenas,
  ]);

  const resumen = useMemo(
    () => resumirAsignacionesEvento(asignacionesExtraordinarias, eventoActual, { baseModo }),
    [asignacionesExtraordinarias, eventoActual, baseModo]
  );

  const tarjetasCredito = useMemo(
    () =>
      (tarjetas || []).filter(
        (t) => t.estado !== "Cancelada" && (t.tipoTarjeta || "Crédito") === "Crédito"
      ),
    [tarjetas]
  );

  const prestamosActivos = useMemo(
    () => (prestamos || []).filter((p) => (p.estado === "Activo" || p.estado === "En mora") && !esMicrocreditoPrestamo(p)),
    [prestamos]
  );

  const cuentasAhorro = useMemo(
    () => (cuentas || []).filter((c) => ["Ahorro", "Inversión", "Corretaje"].includes(c.tipo)),
    [cuentas]
  );

  const metasActivas = useMemo(
    () => (metasAhorro || []).filter((m) => m.estado !== "Completada"),
    [metasAhorro]
  );

  const tasaCambioDefault = Number(tipoCambio) > 0 ? Number(tipoCambio) : 60;

  // Estado del formulario de agregar / editar segmento
  const [editingId, setEditingId] = useState(null);
  const [editingOriginal, setEditingOriginal] = useState(null);
  const [destinoTipo, setDestinoTipo] = useState(() => destinoPreset?.destinoTipo || "tarjeta");
  const [destinoId, setDestinoId] = useState(() => destinoPreset?.destinoId || "");
  const [destinoCustomNombre, setDestinoCustomNombre] = useState("");
  const [categoriaGastoSel, setCategoriaGastoSel] = useState("");
  const [aplicarACeldaPresupuesto, setAplicarACeldaPresupuesto] = useState(true);
  const [subdestinoCuentaId, setSubdestinoCuentaId] = useState("");
  const [moneda, setMoneda] = useState(() => (destinoPreset?.moneda === "USD" ? "USD" : "DOP"));
  const [tasaCambioInput, setTasaCambioInput] = useState(String(tasaCambioDefault));
  const [montoInput, setMontoInput] = useState(() =>
    destinoPreset?.monto != null ? String(Math.round(Number(destinoPreset.monto) * 100) / 100) : ""
  );
  const [notasInput, setNotasInput] = useState(() => destinoPreset?.notas || "");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState(null);

  // Modal/drawer pequeño para ejecutar pago desde aquí con selección de cuenta
  const [ejecutandoModal, setEjecutandoModal] = useState(null);
  const [ejecutandoSaving, setEjecutandoSaving] = useState(false);

  // Aplicar preset cuando viene desde Estrategia de Deudas o Presupuesto
  useEffect(() => {
    if (!destinoPreset) return;
    setEditingId(null);
    setEditingOriginal(null);
    if (destinoPreset.destinoTipo) setDestinoTipo(destinoPreset.destinoTipo);
    if (destinoPreset.destinoId != null) setDestinoId(destinoPreset.destinoId);
    if (destinoPreset.categoriaGasto) setCategoriaGastoSel(destinoPreset.categoriaGasto);
    setMoneda(destinoPreset.moneda === "USD" ? "USD" : "DOP");
    if (destinoPreset.monto != null) {
      setMontoInput(String(Math.round(Number(destinoPreset.monto) * 100) / 100));
    }
    if (destinoPreset.notas != null) setNotasInput(destinoPreset.notas);
    setFormError(null);
  }, [destinoPreset]);

  // Preseleccionar primer ítem disponible cuando cambia destinoTipo (si no viene destinoPreset)
  useEffect(() => {
    if (editingId) return;
    if (destinoPreset && destinoPreset.destinoTipo === destinoTipo) return;
    setFormError(null);
    if (destinoTipo === "tarjeta") {
      setDestinoId(tarjetasCredito[0]?.id || "");
      setMoneda("DOP");
    } else if (destinoTipo === "prestamo") {
      setDestinoId(prestamosActivos[0]?.id || "");
      setMoneda("DOP");
    } else if (destinoTipo === "ahorro") {
      const primeraMeta = metasActivas[0];
      if (primeraMeta) {
        setDestinoId(`meta:${primeraMeta.id}`);
        setSubdestinoCuentaId(primeraMeta.cuentaId || cuentasAhorro[0]?.id || "");
      } else if (cuentasAhorro[0]) {
        setDestinoId(`cuenta:${cuentasAhorro[0].id}`);
        setSubdestinoCuentaId(cuentasAhorro[0].id);
      } else {
        setDestinoId("");
        setSubdestinoCuentaId("");
      }
      setMoneda("DOP");
    } else if (destinoTipo === "gasto") {
      setCategoriaGastoSel((prev) => prev || categoriasGasto[0]?.nombre || "Otros gastos");
      setDestinoId("");
      setMoneda("DOP");
    } else {
      setDestinoId("");
      setMoneda("DOP");
    }
  }, [destinoTipo, tarjetasCredito, prestamosActivos, metasActivas, cuentasAhorro, categoriasGasto, editingId, destinoPreset]);

  const tarjetaSeleccionada = useMemo(
    () => (destinoTipo === "tarjeta" ? tarjetasCredito.find((t) => t.id === destinoId) : null),
    [destinoTipo, tarjetasCredito, destinoId]
  );

  const prestamoSeleccionado = useMemo(() => {
    if (destinoTipo !== "prestamo") return null;
    const p = prestamosActivos.find((pr) => pr.id === destinoId);
    if (!p) return null;
    const pagado = pagadoDePrestamo(p, movimientos);
    const pendiente = calcularSaldoPendientePrestamo(p, pagado);
    const comp = evaluarCompromisoMensualPrestamo(p, pagado);
    return { ...p, pendiente, compromiso: comp };
  }, [destinoTipo, prestamosActivos, destinoId, movimientos]);

  // Contexto de presupuesto de la quincena actual (cuando se pasa presupuesto)
  const qPartsActual = useMemo(() => {
    const [mStr, qStr] = String(eventoActual?.quincena || "12-Q2").split("-");
    return {
      mes: Math.min(Math.max(Number(mStr) || 12, 1), 12),
      q: qStr === "Q1" ? "Q1" : "Q2",
      year: Number(eventoActual?.year || year),
    };
  }, [eventoActual, year]);

  const celdaActualCategoria = useMemo(() => {
    if (!presupuesto || !categoriaGastoSel) return 0;
    return Number(presupuesto?.[categoriaGastoSel]?.[String(qPartsActual.mes)]?.[qPartsActual.q]) || 0;
  }, [presupuesto, categoriaGastoSel, qPartsActual]);

  const obtenerValorActualTarjetaCelda = (tarjeta, targetYear, mes, q, monKey = "RD") => {
    if (!tarjeta) return 0;
    const keyMon = `${targetYear}-${mes}-${q}-${monKey}`;
    if (tarjeta.presupuestoOverrides && Object.prototype.hasOwnProperty.call(tarjeta.presupuestoOverrides, keyMon)) {
      const ovVal = Number(tarjeta.presupuestoOverrides[keyMon]);
      if (Number.isFinite(ovVal)) return Math.max(ovVal, 0);
    }
    if (monKey === "RD") {
      const keyLegacy = `${targetYear}-${mes}-${q}`;
      if (tarjeta.presupuestoOverrides && Object.prototype.hasOwnProperty.call(tarjeta.presupuestoOverrides, keyLegacy)) {
        const ovVal = Number(tarjeta.presupuestoOverrides[keyLegacy]);
        if (Number.isFinite(ovVal)) return Math.max(ovVal, 0);
      }
    }
    const diaPago = Number(tarjeta.fechaPago) || 20;
    const quincenaEfectiva = diaPago >= 15 ? "Q2" : "Q1";
    if (q !== quincenaEfectiva) return 0;
    if (targetYear < 2026 || (targetYear === 2026 && mes < 11)) return 0;
    if (monKey === "USD") {
      if (!tarjeta.tieneMonedaSecundaria) return 0;
      const minUSD = Number(tarjeta.pagoMinimoUSD) || 0;
      return minUSD > 0 ? minUSD * tasaCambioDefault : 0;
    }
    return Number(tarjeta.pagoMinimo) || 0;
  };

  const obtenerValorActualPrestamoCelda = (prestamo, targetYear, mes, q) => {
    if (!prestamo) return 0;
    const ovKey = `${targetYear}-${mes}-${q}`;
    if (prestamo.presupuestoOverrides && Object.prototype.hasOwnProperty.call(prestamo.presupuestoOverrides, ovKey)) {
      const ovVal = Number(prestamo.presupuestoOverrides[ovKey]);
      if (Number.isFinite(ovVal)) return Math.max(ovVal, 0);
    }
    if (prestamo.frecuenciaCuota === "Fecha límite" && prestamo.fechaLimite) {
      const [fy, fm, fd] = prestamo.fechaLimite.split("-").map(Number);
      if (fy === targetYear && fm === mes && ((fd >= 15 ? "Q2" : "Q1") === q)) {
        const pagado = pagadoDePrestamo(prestamo, movimientos);
        return calcularSaldoPendientePrestamo(prestamo, pagado);
      }
      return 0;
    }
    if (prestamo.frecuenciaCuota === "Personalizado") {
      const pagado = pagadoDePrestamo(prestamo, movimientos);
      const pend = calcularSaldoPendientePrestamo(prestamo, pagado);
      const rows = (prestamo.cuotasPersonalizadas || []).filter((c) => c && c.fecha);
      const sinMonto = rows.filter((c) => !(Number(c.monto) > 0)).length;
      const sumExp = rows.reduce((s, c) => s + (Number(c.monto) > 0 ? Number(c.monto) : 0), 0);
      const fallback = sinMonto > 0 ? Math.max(pend - Math.max(sumExp - pagado, 0), 0) / sinMonto : 0;
      let sum = 0;
      for (const c of rows) {
        const [cy, cm, cd] = c.fecha.split("-").map(Number);
        if (cy === targetYear && cm === mes && ((cd >= 15 ? "Q2" : "Q1") === q)) {
          sum += Number(c.monto) > 0 ? Number(c.monto) : Math.round(fallback * 100) / 100;
        }
      }
      return sum;
    }
    if (prestamo.frecuenciaCuota === "Quincenal") {
      return estaPrestamoQuincenalActivoEnPeriodo(prestamo, targetYear, mes, q)
        ? Number(prestamo.cuota) || 0
        : 0;
    }
    if (!prestamo.fechaInicio || !prestamo.cuota) return 0;
    if (!cuotaDentroDeCalendarioPrestamo(prestamo, targetYear, mes, q)) return 0;
    const [sy, sm, sd] = prestamo.fechaInicio.split("-").map(Number);
    if (!sy || !sm) return 0;
    const mesesTotales = prestamo.plazoUnidad === "años" ? (prestamo.plazo || 0) * 12 : prestamo.plazo || 0;
    const offset = (targetYear - sy) * 12 + (mes - sm);
    if (offset < 0 || offset >= mesesTotales) return 0;
    if (esCuotaDivididaEnMes(prestamo, mes, targetYear)) {
      const q1 = prestamo.cuotaQ1 != null ? Number(prestamo.cuotaQ1) : Math.round((Number(prestamo.cuota) || 0) / 2);
      const q2 = prestamo.cuotaQ2 != null ? Number(prestamo.cuotaQ2) : (Number(prestamo.cuota) || 0) - q1;
      return q === "Q1" ? q1 : q2;
    }
    const qBase = sd && sd >= 15 ? "Q2" : "Q1";
    return q === qBase ? Number(prestamo.cuota) || 0 : 0;
  };

  const celdaActualDeuda = useMemo(() => {
    if (destinoTipo === "tarjeta" && tarjetaSeleccionada) {
      return obtenerValorActualTarjetaCelda(
        tarjetaSeleccionada,
        qPartsActual.year,
        qPartsActual.mes,
        qPartsActual.q,
        moneda === "USD" ? "USD" : "RD"
      );
    }
    if (destinoTipo === "prestamo" && prestamoSeleccionado) {
      return obtenerValorActualPrestamoCelda(
        prestamoSeleccionado,
        qPartsActual.year,
        qPartsActual.mes,
        qPartsActual.q
      );
    }
    return 0;
  }, [destinoTipo, tarjetaSeleccionada, prestamoSeleccionado, qPartsActual, moneda, movimientos, tasaCambioDefault]);

  const totalCategoriasEnQuincena = useMemo(() => {
    if (!presupuesto) return 0;
    let sum = 0;
    for (const cat of Object.keys(presupuesto)) {
      sum += Number(presupuesto[cat]?.[String(qPartsActual.mes)]?.[qPartsActual.q]) || 0;
    }
    return sum;
  }, [presupuesto, qPartsActual]);

  const tasaEfectiva = Math.max(parseFloat(tasaCambioInput) || tasaCambioDefault, 1);
  const montoNum = parseFloat(String(montoInput).replace(/,/g, "")) || 0;
  const montoDOPEquiv =
    destinoTipo === "tarjeta" && moneda === "USD" ? Math.round(montoNum * tasaEfectiva * 100) / 100 : montoNum;

  const ajustarCeldaPresupuesto = async (targetYear, catNombre, mes, q, delta) => {
    if (!catNombre || !Number.isFinite(delta) || Math.abs(delta) < 0.005) return;
    const valActual = Number(presupuesto?.[catNombre]?.[String(mes)]?.[q]) || 0;
    const valNuevo = Math.max(Math.round((valActual + delta) * 100) / 100, 0);
    if (esVistaCompartida && infoCompartido?.titularEmail) {
      await setPresupuestoCeldaCompartida(
        targetYear,
        catNombre,
        mes,
        q,
        valNuevo,
        infoCompartido.titularEmail,
        infoCompartido.titularUid
      );
    } else {
      await setPresupuestoCelda(targetYear, catNombre, mes, q, valNuevo);
    }
  };

  const ajustarCeldaDeAsignacion = async (ref, delta) => {
    if (!ref || !Number.isFinite(delta) || Math.abs(delta) < 0.005) return;
    const [mStr, qStr] = String(ref.quincena || "").split("-");
    const mesNum = Number(mStr);
    const targetY = Number(ref.year || qPartsActual.year);
    if (!mesNum || (qStr !== "Q1" && qStr !== "Q2")) return;

    if (ref.destinoTipo === "gasto" && ref.categoriaGasto && presupuesto) {
      await ajustarCeldaPresupuesto(targetY, ref.categoriaGasto, mesNum, qStr, delta);
    } else if (!esVistaCompartida && ref.destinoTipo === "tarjeta" && ref.destinoId) {
      const card = (tarjetas || []).find((t) => t.id === ref.destinoId);
      if (!card) return;
      const monKey = ref.moneda === "USD" ? "USD" : "RD";
      const valActual = obtenerValorActualTarjetaCelda(card, targetY, mesNum, qStr, monKey);
      const valNuevo = Math.max(Math.round((valActual + delta) * 100) / 100, 0);
      await setTarjetaPresupuestoCelda(card.id, targetY, mesNum, qStr, monKey, valNuevo);
    } else if (!esVistaCompartida && ref.destinoTipo === "prestamo" && ref.destinoId) {
      const pres = (prestamos || []).find((p) => p.id === ref.destinoId);
      if (!pres) return;
      const valActual = obtenerValorActualPrestamoCelda(pres, targetY, mesNum, qStr);
      const valNuevo = Math.max(Math.round((valActual + delta) * 100) / 100, 0);
      await setPrestamoPresupuestoCelda(pres.id, targetY, mesNum, qStr, valNuevo);
    }
  };

  const resetForm = () => {
    setEditingId(null);
    setEditingOriginal(null);
    setMontoInput("");
    setNotasInput("");
    setDestinoCustomNombre("");
    setAplicarACeldaPresupuesto(true);
    setFormError(null);
    setMoneda("DOP");
  };

  const cargarParaEditar = (asig) => {
    setEditingId(asig.id);
    setEditingOriginal(asig);
    setDestinoTipo(asig.destinoTipo || "otro");
    if (asig.destinoTipo === "ahorro") {
      if (asig.destinoId) {
        const esMeta = metasActivas.some((m) => m.id === asig.destinoId);
        setDestinoId(esMeta ? `meta:${asig.destinoId}` : `cuenta:${asig.destinoId}`);
      } else {
        setDestinoId("");
      }
      setSubdestinoCuentaId(asig.subdestinoCuentaId || "");
    } else {
      setDestinoId(asig.destinoId || "");
    }
    setCategoriaGastoSel(asig.categoriaGasto || "");
    setDestinoCustomNombre(
      asig.destinoTipo === "gasto" || asig.destinoTipo === "otro" ? asig.destinoNombre || "" : ""
    );
    setAplicarACeldaPresupuesto(Boolean(asig.aplicadoAPresupuesto));
    setMoneda(asig.moneda === "USD" ? "USD" : "DOP");
    setTasaCambioInput(String(asig.tasaCambioUsada || tasaCambioDefault));
    setMontoInput(String(asig.montoOriginal ?? asig.montoDOP ?? ""));
    setNotasInput(asig.notas || "");
    setFormError(null);
  };

  const aplicarMontoRapido = (valorDOP, esUSD = false, valorUSD = 0) => {
    if (esUSD) {
      setMoneda("USD");
      setMontoInput(String(Math.round(valorUSD * 100) / 100));
    } else {
      setMoneda("DOP");
      setMontoInput(String(Math.round(valorDOP * 100) / 100));
    }
    setFormError(null);
  };

  const handleGuardarSegmento = async (e) => {
    e.preventDefault();
    if (!eventoActual) return;
    if (!(montoNum > 0)) {
      setFormError("Ingresa un monto mayor que 0.");
      return;
    }

    let finalDestinoId = null;
    let finalDestinoNombre = "";
    let finalEntidadId = null;
    let finalEntidadName = "";
    let finalSubCuentaId = null;
    let finalSubCuentaNombre = "";
    let finalCategoriaGasto = "";

    if (destinoTipo === "tarjeta") {
      if (!tarjetaSeleccionada) {
        setFormError("Selecciona una tarjeta de crédito.");
        return;
      }
      finalDestinoId = tarjetaSeleccionada.id;
      finalDestinoNombre = tarjetaSeleccionada.ultimos4
        ? `${tarjetaSeleccionada.nombre} ·•••${tarjetaSeleccionada.ultimos4}`
        : tarjetaSeleccionada.nombre;
      finalEntidadId = tarjetaSeleccionada.entidadId || null;
      finalEntidadName = tarjetaSeleccionada.entidadName || "";
    } else if (destinoTipo === "prestamo") {
      if (!prestamoSeleccionado) {
        setFormError("Selecciona un préstamo activo.");
        return;
      }
      finalDestinoId = prestamoSeleccionado.id;
      finalDestinoNombre = tituloPrestamo(prestamoSeleccionado, { incluirPrefijo: false });
      finalEntidadId = prestamoSeleccionado.entidadId || null;
      finalEntidadName = prestamoSeleccionado.entidadName || "";
    } else if (destinoTipo === "ahorro") {
      if (destinoId.startsWith("meta:")) {
        const metaId = destinoId.slice(5);
        const meta = metasActivas.find((m) => m.id === metaId);
        finalDestinoId = meta?.id || null;
        finalDestinoNombre = meta ? `Ahorro: ${meta.nombre}` : "Ahorro planificado";
        const cta = cuentasAhorro.find((c) => c.id === (subdestinoCuentaId || meta?.cuentaId));
        finalSubCuentaId = cta?.id || null;
        finalSubCuentaNombre = cta?.nombre || "";
        finalEntidadId = cta?.entidadId || null;
        finalEntidadName = cta?.entidadName || "";
      } else if (destinoId.startsWith("cuenta:")) {
        const ctaId = destinoId.slice(7);
        const cta = cuentasAhorro.find((c) => c.id === ctaId);
        finalDestinoId = cta?.id || null;
        finalDestinoNombre = cta ? `${cta.tipo}: ${cta.nombre}` : "Cuenta de ahorro";
        finalSubCuentaId = cta?.id || null;
        finalSubCuentaNombre = cta?.nombre || "";
        finalEntidadId = cta?.entidadId || null;
        finalEntidadName = cta?.entidadName || "";
      } else {
        finalDestinoNombre = destinoCustomNombre.trim() || "Ahorro / Reserva";
        const cta = cuentasAhorro.find((c) => c.id === subdestinoCuentaId);
        finalSubCuentaId = cta?.id || null;
        finalSubCuentaNombre = cta?.nombre || "";
      }
    } else if (destinoTipo === "gasto") {
      finalCategoriaGasto = categoriaGastoSel || "Otros gastos";
      finalDestinoNombre = destinoCustomNombre.trim() || finalCategoriaGasto;
    } else {
      finalDestinoNombre = destinoCustomNombre.trim();
      if (!finalDestinoNombre) {
        setFormError("Describe en qué se usará este apartado.");
        return;
      }
    }

    setSaving(true);
    setFormError(null);
    try {
      const puedeSincronizarCelda =
        (destinoTipo === "gasto" && Boolean(presupuesto) && Boolean(finalCategoriaGasto)) ||
        (!esVistaCompartida && destinoTipo === "tarjeta" && Boolean(finalDestinoId)) ||
        (!esVistaCompartida && destinoTipo === "prestamo" && Boolean(finalDestinoId));
      const debeAplicarCelda = Boolean(puedeSincronizarCelda && aplicarACeldaPresupuesto);
      const payload = {
        eventoKey: eventoActual.eventoKey,
        eventoTitulo: eventoActual.titulo,
        eventoTipo: eventoActual.tipo,
        year: eventoActual.year,
        fechaEvento: eventoActual.fecha,
        fechaEtiqueta: eventoActual.fechaEtiqueta,
        quincena: eventoActual.quincena,
        periodoKey: eventoActual.periodoKey,
        categoriaSegmento: categoriaSegmentoDeDestino(destinoTipo),
        destinoTipo,
        destinoId: finalDestinoId,
        destinoNombre: finalDestinoNombre,
        subdestinoCuentaId: finalSubCuentaId,
        subdestinoCuentaNombre: finalSubCuentaNombre,
        entidadId: finalEntidadId,
        entidadName: finalEntidadName,
        categoriaGasto: finalCategoriaGasto,
        moneda: destinoTipo === "tarjeta" && moneda === "USD" ? "USD" : "DOP",
        montoOriginal: montoNum,
        tasaCambioUsada: destinoTipo === "tarjeta" && moneda === "USD" ? tasaEfectiva : null,
        montoDOP: montoDOPEquiv,
        notas: notasInput.trim(),
        aplicadoAPresupuesto: debeAplicarCelda,
        montoAplicadoCelda: debeAplicarCelda ? montoDOPEquiv : 0,
      };

      const mismaCeldaDestino = (a, b) => {
        if (!a || !b) return false;
        if (a.destinoTipo !== b.destinoTipo) return false;
        if (Number(a.year) !== Number(b.year) || a.quincena !== b.quincena) return false;
        if (a.destinoTipo === "gasto") return a.categoriaGasto === b.categoriaGasto;
        if (a.destinoTipo === "tarjeta") return a.destinoId === b.destinoId && (a.moneda === "USD") === (b.moneda === "USD");
        if (a.destinoTipo === "prestamo") return a.destinoId === b.destinoId;
        return false;
      };

      if (editingId) {
        if (editingOriginal?.aplicadoAPresupuesto) {
          const oldMonto = Number(editingOriginal.montoAplicadoCelda ?? editingOriginal.montoDOP) || 0;
          if (debeAplicarCelda && mismaCeldaDestino(editingOriginal, payload)) {
            await ajustarCeldaDeAsignacion(payload, montoDOPEquiv - oldMonto);
          } else {
            await ajustarCeldaDeAsignacion(editingOriginal, -oldMonto);
            if (debeAplicarCelda) {
              await ajustarCeldaDeAsignacion(payload, montoDOPEquiv);
            }
          }
        } else if (debeAplicarCelda) {
          await ajustarCeldaDeAsignacion(payload, montoDOPEquiv);
        }
        await updateAsignacionExtraordinaria(editingId, payload);
      } else {
        if (debeAplicarCelda) {
          await ajustarCeldaDeAsignacion(payload, montoDOPEquiv);
        }
        await addAsignacionExtraordinaria(payload);
      }
      resetForm();
    } catch (err) {
      setFormError(err.message || "No se pudo guardar el apartado.");
    } finally {
      setSaving(false);
    }
  };

  const iniciarEjecucion = async (asig) => {
    if ((cuentas || []).length > 0) {
      const evalRes = evaluarCuentasParaPago(
        cuentas,
        movimientos,
        Number(asig.montoDOP) || 0,
        { entidadPreferidaId: asig.entidadId || null },
        prestamos
      );
      setEjecutandoModal({
        asig,
        cuentaOrigenId: evalRes.cuentaSugeridaId || "__SIN_CUENTA__",
        fecha: todayStr(),
        error: null,
      });
      return;
    }

    const ok = await confirm(
      `¿Registrar ahora "${asig.destinoNombre}" por ${
        asig.moneda === "USD" ? `US$${Number(asig.montoOriginal).toFixed(2)}` : formatMoney(asig.montoDOP)
      }? Se guardará en Movimientos y actualizará el saldo correspondiente.`,
      { confirmLabel: "Registrar pago", danger: false }
    );
    if (!ok) return;
    await ejecutarFinal(asig, null, todayStr());
  };

  const ejecutarFinal = async (asig, cuentaOrigen, fecha) => {
    setEjecutandoSaving(true);
    try {
      const cuentaDestino = asig.subdestinoCuentaId
        ? (cuentas || []).find((c) => c.id === asig.subdestinoCuentaId) || null
        : null;
      await ejecutarAsignacionExtraordinaria(asig, {
        cuentaOrigen,
        cuentaDestino,
        fecha,
      });
      if (asig.destinoTipo === "tarjeta" || asig.destinoTipo === "prestamo") {
        lanzarCoheteHaciaPuntos(undefined, undefined, {
          puntos: Math.round((Number(asig.montoDOP) || 0) * 0.05),
        });
      }
      setEjecutandoModal(null);
    } catch (err) {
      if (ejecutandoModal) {
        setEjecutandoModal((prev) => (prev ? { ...prev, error: err.message || String(err) } : null));
      }
    } finally {
      setEjecutandoSaving(false);
    }
  };

  if (eventos.length === 0 && !permitirTodasLasQuincenas) {
    return (
      <div
        style={{
          background: "var(--card)",
          border: "1px solid var(--line)",
          borderRadius: 12,
          padding: 16,
          fontSize: 13,
          color: "var(--ink-soft)",
        }}
      >
        Registra primero una fuente de ingreso salarial o un ingreso puntual para segmentar tus ingresos extraordinarios (Doble Sueldo, Bonificación, etc.).
      </div>
    );
  }

  const pctDeuda = resumen.baseTotal > 0 ? Math.min(100, (resumen.porCategoria.deuda / resumen.baseTotal) * 100) : 0;
  const pctAhorro = resumen.baseTotal > 0 ? Math.min(100 - pctDeuda, (resumen.porCategoria.ahorro / resumen.baseTotal) * 100) : 0;
  const pctGastoOtros =
    resumen.baseTotal > 0
      ? Math.min(
          100 - pctDeuda - pctAhorro,
          ((resumen.porCategoria.gasto + resumen.porCategoria.otro) / resumen.baseTotal) * 100
        )
      : 0;

  return (
    <div
      style={{
        background: "var(--card)",
        border: "1px solid var(--line)",
        borderRadius: 12,
        padding: 16,
        display: "flex",
        flexDirection: "column",
        gap: 14,
      }}
    >
      {/* Cabecera */}
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
        <div>
          <div style={{ fontSize: 15, fontWeight: 700, color: "var(--ink)", display: "flex", alignItems: "center", gap: 7 }}>
            <Wallet size={17} style={{ color: "var(--sage)" }} />
            <span>
              {permitirTodasLasQuincenas
                ? `Distribución y Refuerzo de Presupuesto por Quincena (${year})`
                : `Presupuesto Segmentado de Ingresos Extraordinarios (${year})`}
            </span>
          </div>
          <div style={{ fontSize: 12, color: "var(--ink-soft)", marginTop: 2 }}>
            Asigna con anticipación recursos a categorías de gasto, deudas o ahorro según los ingresos esperados de cada quincena o cobro extraordinario.
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          {permitirTodasLasQuincenas && eventos.length > 0 && (
            <div style={{ display: "flex", gap: 3, background: "var(--paper)", padding: 3, borderRadius: 8, border: "1px solid var(--line)" }}>
              <button
                type="button"
                onClick={() => {
                  setAlcanceSelector("eventos");
                  resetForm();
                }}
                style={{
                  padding: "4px 9px",
                  fontSize: 11,
                  fontWeight: alcanceSelector === "eventos" ? 700 : 500,
                  borderRadius: 6,
                  border: "none",
                  background: alcanceSelector === "eventos" ? "var(--sage-bg)" : "transparent",
                  color: alcanceSelector === "eventos" ? "var(--sage)" : "var(--ink-soft)",
                  cursor: "pointer",
                }}
              >
                Ingresos extraordinarios ({eventos.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setAlcanceSelector("quincena");
                  setBaseModo("totalQuincena");
                  resetForm();
                }}
                style={{
                  padding: "4px 9px",
                  fontSize: 11,
                  fontWeight: alcanceSelector === "quincena" ? 700 : 500,
                  borderRadius: 6,
                  border: "none",
                  background: alcanceSelector === "quincena" ? "var(--sage-bg)" : "transparent",
                  color: alcanceSelector === "quincena" ? "var(--sage)" : "var(--ink-soft)",
                  cursor: "pointer",
                }}
              >
                Por quincena del año
              </button>
            </div>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar"
              style={{ background: "transparent", border: "none", color: "var(--ink-soft)", cursor: "pointer", padding: 4 }}
            >
              <X size={18} />
            </button>
          )}
        </div>
      </div>

      {/* Selector de Quincena cualquiera (cuando está activo ese modo) */}
      {alcanceSelector === "quincena" ? (
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 10,
            background: "var(--paper)",
            border: "1px solid var(--line)",
            borderRadius: 10,
            padding: "10px 12px",
          }}
        >
          <span style={{ fontSize: 12, fontWeight: 600, color: "var(--ink)" }}>
            Quincena a planificar:
          </span>
          <select
            value={mesQuincenaSel}
            onChange={(e) => {
              setMesQuincenaSel(Number(e.target.value));
              resetForm();
            }}
            style={{ padding: "6px 10px", borderRadius: 7, border: "1px solid var(--line)", background: "var(--card)", color: "var(--ink)", fontSize: 12.5, fontWeight: 600 }}
          >
            {MESES_NOMBRES_INGRESO.map((nombre, idx) => (
              <option key={nombre} value={idx + 1}>
                {nombre} {year}
              </option>
            ))}
          </select>
          <select
            value={qQuincenaSel}
            onChange={(e) => {
              setQQuincenaSel(e.target.value);
              resetForm();
            }}
            style={{ padding: "6px 10px", borderRadius: 7, border: "1px solid var(--line)", background: "var(--card)", color: "var(--ink)", fontSize: 12.5, fontWeight: 600 }}
          >
            <option value="Q1">1ra Quincena (Q1)</option>
            <option value="Q2">2da Quincena (Q2)</option>
          </select>
          {presupuesto && (
            <span style={{ fontSize: 11.5, color: "var(--ink-soft)", marginLeft: "auto" }}>
              Ya presupuestado en celdas de categorías:{" "}
              <strong className="despensa-mono" style={{ color: "var(--ink)" }}>
                {formatMoney(totalCategoriasEnQuincena)}
              </strong>
            </span>
          )}
        </div>
      ) : (
        /* Selector de Eventos Extraordinarios */
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {eventos.map((ev) => {
            const activo = eventoActual?.eventoKey === ev.eventoKey;
            const resEv = resumirAsignacionesEvento(asignacionesExtraordinarias, ev, { baseModo });
            return (
              <button
                key={ev.eventoKey}
                type="button"
                onClick={() => {
                  setEventoKeySeleccionado(ev.eventoKey);
                  resetForm();
                }}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "flex-start",
                  gap: 2,
                  padding: "8px 12px",
                  borderRadius: 9,
                  border: activo ? "1.5px solid var(--sage)" : "1px solid var(--line)",
                  background: activo ? "var(--sage-bg)" : "var(--paper)",
                  color: "var(--ink)",
                  cursor: "pointer",
                  textAlign: "left",
                  minWidth: 180,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 700, color: activo ? "var(--sage)" : "var(--ink)" }}>
                  <IconoEvento tipo={ev.tipo} size={13} />
                  <span>{ev.tipo}</span>
                  <span style={{ fontWeight: 500, fontSize: 11, color: "var(--ink-soft)" }}>· {ev.fechaEtiqueta}</span>
                </div>
                <div className="despensa-mono" style={{ fontSize: 13, fontWeight: 700 }}>
                  {formatMoney(ev.montoExtraordinario)}
                </div>
                <div style={{ fontSize: 10.5, color: resEv.porcentajeTotal > 0 ? "var(--sage)" : "var(--ink-soft)" }}>
                  {resEv.items.length > 0
                    ? `${resEv.porcentajeTotal.toFixed(0)}% asignado (${resEv.items.length})`
                    : "Sin apartados aún"}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {eventoActual && (
        <>
          {/* Contexto del evento + Selector de base de cálculo */}
          <div
            style={{
              background: "var(--paper)",
              border: "1px solid var(--line)",
              borderRadius: 10,
              padding: "10px 12px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
              flexWrap: "wrap",
            }}
          >
            <div>
              <div style={{ fontSize: 13, fontWeight: 700, color: "var(--ink)" }}>
                {eventoActual.titulo}
              </div>
              <div style={{ fontSize: 11.5, color: "var(--ink-soft)", marginTop: 2 }}>
                {eventoActual.subtitulo}
                {eventoActual.salarioNormalEnQuincena > 0 && (
                  <>
                    {" · "}Salario normal de esa quincena:{" "}
                    <strong style={{ color: "var(--ink)" }}>{formatMoney(eventoActual.salarioNormalEnQuincena)}</strong>
                  </>
                )}
              </div>
            </div>

            {eventoActual.salarioNormalEnQuincena > 0 && (
              <div style={{ display: "flex", gap: 4, background: "var(--card)", padding: 3, borderRadius: 8, border: "1px solid var(--line)" }}>
                <button
                  type="button"
                  onClick={() => setBaseModo("extraordinario")}
                  style={{
                    padding: "4px 9px",
                    fontSize: 11,
                    fontWeight: baseModo === "extraordinario" ? 700 : 500,
                    borderRadius: 6,
                    border: "none",
                    background: baseModo === "extraordinario" ? "var(--sage-bg)" : "transparent",
                    color: baseModo === "extraordinario" ? "var(--sage)" : "var(--ink-soft)",
                    cursor: "pointer",
                  }}
                >
                  Solo bono ({formatMoney(eventoActual.montoExtraordinario)})
                </button>
                <button
                  type="button"
                  onClick={() => setBaseModo("totalQuincena")}
                  style={{
                    padding: "4px 9px",
                    fontSize: 11,
                    fontWeight: baseModo === "totalQuincena" ? 700 : 500,
                    borderRadius: 6,
                    border: "none",
                    background: baseModo === "totalQuincena" ? "var(--sage-bg)" : "transparent",
                    color: baseModo === "totalQuincena" ? "var(--sage)" : "var(--ink-soft)",
                    cursor: "pointer",
                  }}
                >
                  Cobro completo ({formatMoney(eventoActual.totalEnQuincena)})
                </button>
              </div>
            )}
          </div>

          {/* KPIs + Barra Segmentada */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(145px, 1fr))", gap: 8 }}>
            <div style={{ background: "var(--paper)", border: "1px solid var(--line)", borderRadius: 9, padding: "8px 11px" }}>
              <div style={{ fontSize: 10.5, color: "var(--ink-soft)" }}>Recurso a distribuir</div>
              <div className="despensa-mono" style={{ fontSize: 15, fontWeight: 700, color: "var(--ink)", marginTop: 2 }}>
                {formatMoney(resumen.baseTotal)}
              </div>
            </div>
            <div style={{ background: "var(--paper)", border: "1px solid var(--line)", borderRadius: 9, padding: "8px 11px" }}>
              <div style={{ fontSize: 10.5, color: "var(--ink-soft)" }}>Segmentado ({resumen.porcentajeTotal}%)</div>
              <div className="despensa-mono" style={{ fontSize: 15, fontWeight: 700, color: "var(--sage)", marginTop: 2 }}>
                {formatMoney(resumen.totalAsignado)}
              </div>
            </div>
            <div
              style={{
                background: resumen.excedido > 0 ? "var(--stamp-bg)" : "var(--paper)",
                border: `1px solid ${resumen.excedido > 0 ? "var(--stamp)" : "var(--line)"}`,
                borderRadius: 9,
                padding: "8px 11px",
              }}
            >
              <div style={{ fontSize: 10.5, color: resumen.excedido > 0 ? "var(--stamp)" : "var(--ink-soft)" }}>
                {resumen.excedido > 0 ? "Excedido sobre el recurso" : "Libre sin asignar"}
              </div>
              <div
                className="despensa-mono"
                style={{
                  fontSize: 15,
                  fontWeight: 700,
                  color: resumen.excedido > 0 ? "var(--stamp)" : "var(--ink)",
                  marginTop: 2,
                }}
              >
                {formatMoney(resumen.excedido > 0 ? resumen.excedido : resumen.disponibleLibre)}
              </div>
            </div>
            <div style={{ background: "var(--paper)", border: "1px solid var(--line)", borderRadius: 9, padding: "8px 11px" }}>
              <div style={{ fontSize: 10.5, color: "var(--ink-soft)" }}>Ya ejecutado</div>
              <div className="despensa-mono" style={{ fontSize: 15, fontWeight: 700, color: "var(--blue)", marginTop: 2 }}>
                {formatMoney(resumen.totalEjecutado)}
              </div>
            </div>
          </div>

          {/* Barra segmentada */}
          <div>
            <div
              style={{
                height: 10,
                borderRadius: 6,
                background: "var(--line-soft)",
                overflow: "hidden",
                display: "flex",
              }}
            >
              {pctDeuda > 0 && (
                <div
                  title={`Deudas: ${formatMoney(resumen.porCategoria.deuda)}`}
                  style={{ width: `${pctDeuda}%`, background: "var(--stamp)", transition: "width 0.25s ease" }}
                />
              )}
              {pctAhorro > 0 && (
                <div
                  title={`Ahorro: ${formatMoney(resumen.porCategoria.ahorro)}`}
                  style={{ width: `${pctAhorro}%`, background: "var(--sage)", transition: "width 0.25s ease" }}
                />
              )}
              {pctGastoOtros > 0 && (
                <div
                  title={`Gastos / Otros: ${formatMoney(resumen.porCategoria.gasto + resumen.porCategoria.otro)}`}
                  style={{ width: `${pctGastoOtros}%`, background: "var(--amber)", transition: "width 0.25s ease" }}
                />
              )}
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 12, marginTop: 6, fontSize: 11, color: "var(--ink-soft)" }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                <span style={{ width: 9, height: 9, borderRadius: 2, background: "var(--stamp)" }} />
                Deudas (Tarjetas / Préstamos): <strong className="despensa-mono" style={{ color: "var(--ink)" }}>{formatMoney(resumen.porCategoria.deuda)}</strong>
              </span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                <span style={{ width: 9, height: 9, borderRadius: 2, background: "var(--sage)" }} />
                Ahorro / Metas: <strong className="despensa-mono" style={{ color: "var(--ink)" }}>{formatMoney(resumen.porCategoria.ahorro)}</strong>
              </span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                <span style={{ width: 9, height: 9, borderRadius: 2, background: "var(--amber)" }} />
                Gastos / Otros: <strong className="despensa-mono" style={{ color: "var(--ink)" }}>{formatMoney(resumen.porCategoria.gasto + resumen.porCategoria.otro)}</strong>
              </span>
            </div>
            {resumen.excedido > 0 && (
              <div style={{ marginTop: 6, fontSize: 11.5, color: "var(--stamp)", display: "flex", alignItems: "center", gap: 5 }}>
                <AlertTriangle size={13} />
                Has asignado {formatMoney(resumen.excedido)} por encima del recurso base seleccionado.
              </div>
            )}
          </div>

          {/* Formulario para agregar/editar segmento */}
          <form
            onSubmit={handleGuardarSegmento}
            style={{
              background: "var(--paper)",
              border: `1px solid ${editingId ? "var(--amber)" : "var(--line)"}`,
              borderRadius: 10,
              padding: 12,
              display: "flex",
              flexDirection: "column",
              gap: 10,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <span style={{ fontSize: 12.5, fontWeight: 700, color: "var(--ink)" }}>
                {editingId ? "Editar apartado planificado" : "Agregar apartado de este ingreso"}
              </span>
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  style={{ fontSize: 11, color: "var(--ink-soft)", background: "transparent", border: "none", cursor: "pointer" }}
                >
                  Cancelar edición
                </button>
              )}
            </div>

            {/* Selector tipo de destino */}
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {DESTINO_TIPOS.map((dt) => {
                const Icon = dt.icon;
                const sel = destinoTipo === dt.id;
                return (
                  <button
                    key={dt.id}
                    type="button"
                    onClick={() => {
                      if (editingId) setEditingId(null);
                      setDestinoTipo(dt.id);
                    }}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 5,
                      padding: "6px 10px",
                      fontSize: 11.5,
                      fontWeight: sel ? 700 : 500,
                      borderRadius: 8,
                      border: sel ? `1.5px solid ${dt.color}` : "1px solid var(--line)",
                      background: sel ? "var(--card)" : "transparent",
                      color: sel ? dt.color : "var(--ink-soft)",
                      cursor: "pointer",
                    }}
                  >
                    <Icon size={13} />
                    <span>{dt.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Selector específico de entidad / destino */}
            <div className="despensa-formgrid" style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr", gap: 8 }}>
              {destinoTipo === "tarjeta" && (
                <div>
                  <label style={{ fontSize: 11, color: "var(--ink-soft)", display: "block", marginBottom: 3 }}>
                    Tarjeta de crédito
                  </label>
                  <select
                    value={destinoId}
                    onChange={(e) => setDestinoId(e.target.value)}
                    style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 12.5, background: "var(--card)", color: "var(--ink)" }}
                  >
                    {tarjetasCredito.length === 0 ? (
                      <option value="">No hay tarjetas de crédito activas</option>
                    ) : (
                      tarjetasCredito.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.nombre} {t.ultimos4 ? `(••${t.ultimos4})` : ""} · Saldo RD$ {(Number(t.saldoActual) || 0).toLocaleString("es")}
                          {t.tieneMonedaSecundaria && Number(t.saldoActualUSD) > 0
                            ? ` / US$${Number(t.saldoActualUSD).toLocaleString("es")}`
                            : ""}
                        </option>
                      ))
                    )}
                  </select>
                </div>
              )}

              {destinoTipo === "prestamo" && (
                <div>
                  <label style={{ fontSize: 11, color: "var(--ink-soft)", display: "block", marginBottom: 3 }}>
                    Préstamo activo
                  </label>
                  <select
                    value={destinoId}
                    onChange={(e) => setDestinoId(e.target.value)}
                    style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 12.5, background: "var(--card)", color: "var(--ink)" }}
                  >
                    {prestamosActivos.length === 0 ? (
                      <option value="">No hay préstamos activos</option>
                    ) : (
                      prestamosActivos.map((p) => {
                        const pend = calcularSaldoPendientePrestamo(p, pagadoDePrestamo(p, movimientos));
                        return (
                          <option key={p.id} value={p.id}>
                            {tituloPrestamo(p, { incluirPrefijo: false })} · Pendiente {formatMoney(pend)}
                          </option>
                        );
                      })
                    )}
                  </select>
                </div>
              )}

              {destinoTipo === "ahorro" && (
                <div>
                  <label style={{ fontSize: 11, color: "var(--ink-soft)", display: "block", marginBottom: 3 }}>
                    Meta o cuenta de ahorro
                  </label>
                  <select
                    value={destinoId}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDestinoId(val);
                      if (val.startsWith("meta:")) {
                        const m = metasActivas.find((mt) => mt.id === val.slice(5));
                        if (m?.cuentaId) setSubdestinoCuentaId(m.cuentaId);
                      } else if (val.startsWith("cuenta:")) {
                        setSubdestinoCuentaId(val.slice(7));
                      }
                    }}
                    style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 12.5, background: "var(--card)", color: "var(--ink)" }}
                  >
                    {metasActivas.map((m) => (
                      <option key={`meta-${m.id}`} value={`meta:${m.id}`}>
                        Meta: {m.nombre} {m.montoObjetivo ? `(Obj. ${formatMoney(m.montoObjetivo)})` : ""}
                      </option>
                    ))}
                    {cuentasAhorro.map((c) => (
                      <option key={`cuenta-${c.id}`} value={`cuenta:${c.id}`}>
                        {c.tipo}: {c.nombre}
                      </option>
                    ))}
                    <option value="">Ahorro general / Reserva libre</option>
                  </select>
                </div>
              )}

              {destinoTipo === "gasto" && (
                <div>
                  <label style={{ fontSize: 11, color: "var(--ink-soft)", display: "block", marginBottom: 3 }}>
                    Categoría de gasto
                  </label>
                  <select
                    value={categoriaGastoSel}
                    onChange={(e) => setCategoriaGastoSel(e.target.value)}
                    style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 12.5, background: "var(--card)", color: "var(--ink)" }}
                  >
                    {categoriasGasto.map((cat) => (
                      <option key={cat.id || cat.nombre} value={cat.nombre}>
                        {cat.nombre}
                      </option>
                    ))}
                    <option value="Otros gastos">Otros gastos</option>
                  </select>
                </div>
              )}

              {destinoTipo === "otro" && (
                <div>
                  <label style={{ fontSize: 11, color: "var(--ink-soft)", display: "block", marginBottom: 3 }}>
                    Concepto / Destino
                  </label>
                  <input
                    placeholder="Ej. Cena familiar, regalo, mantenimiento…"
                    value={destinoCustomNombre}
                    onChange={(e) => setDestinoCustomNombre(e.target.value)}
                    style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 12.5, background: "var(--card)", color: "var(--ink)" }}
                  />
                </div>
              )}

              {/* Monto (+ moneda si tarjeta tiene USD) */}
              <div>
                <label style={{ fontSize: 11, color: "var(--ink-soft)", display: "block", marginBottom: 3 }}>
                  Monto a asignar {destinoTipo === "tarjeta" && moneda === "USD" ? "(US$)" : "(RD$)"}
                </label>
                <div style={{ display: "flex", gap: 6 }}>
                  {destinoTipo === "tarjeta" && tarjetaSeleccionada?.tieneMonedaSecundaria && (
                    <select
                      value={moneda}
                      onChange={(e) => setMoneda(e.target.value)}
                      style={{ padding: "8px 8px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 12, background: "var(--card)", color: "var(--ink)" }}
                    >
                      <option value="DOP">RD$</option>
                      <option value="USD">US$</option>
                    </select>
                  )}
                  <input
                    className="despensa-mono"
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="0.00"
                    value={montoInput}
                    onChange={(e) => setMontoInput(e.target.value)}
                    style={{ flex: 1, minWidth: 0, padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, background: "var(--card)", color: "var(--ink)" }}
                  />
                </div>
              </div>
            </div>

            {/* Referencia en vivo de deuda seleccionada + botones rápidos */}
            {destinoTipo === "tarjeta" && tarjetaSeleccionada && (
              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6, fontSize: 11 }}>
                <span style={{ color: "var(--ink-soft)" }}>Atajos:</span>
                {Number(tarjetaSeleccionada.pagoMinimo) > 0 && (
                  <button
                    type="button"
                    onClick={() => aplicarMontoRapido(Number(tarjetaSeleccionada.pagoMinimo))}
                    style={{ padding: "3px 8px", borderRadius: 6, border: "1px solid var(--line)", background: "var(--card)", color: "var(--ink)", cursor: "pointer", fontSize: 11 }}
                  >
                    Mínimo RD$ {Number(tarjetaSeleccionada.pagoMinimo).toLocaleString("es")}
                  </button>
                )}
                {Number(tarjetaSeleccionada.saldoActual) > 0 && (
                  <button
                    type="button"
                    onClick={() => aplicarMontoRapido(Number(tarjetaSeleccionada.saldoActual))}
                    style={{ padding: "3px 8px", borderRadius: 6, border: "1px solid var(--line)", background: "var(--card)", color: "var(--ink)", cursor: "pointer", fontSize: 11 }}
                  >
                    Saldo RD$ {Number(tarjetaSeleccionada.saldoActual).toLocaleString("es")}
                  </button>
                )}
                {tarjetaSeleccionada.tieneMonedaSecundaria && Number(tarjetaSeleccionada.pagoMinimoUSD) > 0 && (
                  <button
                    type="button"
                    onClick={() => aplicarMontoRapido(0, true, Number(tarjetaSeleccionada.pagoMinimoUSD))}
                    style={{ padding: "3px 8px", borderRadius: 6, border: "1px solid var(--line)", background: "var(--card)", color: "var(--ink)", cursor: "pointer", fontSize: 11 }}
                  >
                    Mínimo US${Number(tarjetaSeleccionada.pagoMinimoUSD).toLocaleString("es")}
                  </button>
                )}
                {tarjetaSeleccionada.tieneMonedaSecundaria && Number(tarjetaSeleccionada.saldoActualUSD) > 0 && (
                  <button
                    type="button"
                    onClick={() => aplicarMontoRapido(0, true, Number(tarjetaSeleccionada.saldoActualUSD))}
                    style={{ padding: "3px 8px", borderRadius: 6, border: "1px solid var(--line)", background: "var(--card)", color: "var(--ink)", cursor: "pointer", fontSize: 11 }}
                  >
                    Saldo US${Number(tarjetaSeleccionada.saldoActualUSD).toLocaleString("es")}
                  </button>
                )}
                {resumen.disponibleLibre > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      moneda === "USD"
                        ? aplicarMontoRapido(0, true, resumen.disponibleLibre / tasaEfectiva)
                        : aplicarMontoRapido(resumen.disponibleLibre)
                    }
                    style={{ padding: "3px 8px", borderRadius: 6, border: "1px solid var(--sage)", background: "var(--sage-bg)", color: "var(--sage)", cursor: "pointer", fontSize: 11, fontWeight: 600 }}
                  >
                    Resto libre ({formatMoney(resumen.disponibleLibre)})
                  </button>
                )}
              </div>
            )}

            {destinoTipo === "tarjeta" && moneda === "USD" && (
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 11, color: "var(--ink-soft)" }}>
                <span>Tasa de cambio (RD$ por US$1):</span>
                <input
                  className="despensa-mono"
                  type="number"
                  step="0.01"
                  value={tasaCambioInput}
                  onChange={(e) => setTasaCambioInput(e.target.value)}
                  style={{ width: 78, padding: "4px 6px", border: "1px solid var(--line)", borderRadius: 6, fontSize: 11.5, background: "var(--card)", color: "var(--ink)" }}
                />
                <span>
                  Equivalente en RD$: <strong className="despensa-mono" style={{ color: "var(--ink)" }}>{formatMoney(montoDOPEquiv)}</strong>
                </span>
              </div>
            )}

            {destinoTipo === "prestamo" && prestamoSeleccionado && (
              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6, fontSize: 11 }}>
                <span style={{ color: "var(--ink-soft)" }}>Atajos:</span>
                {prestamoSeleccionado.compromiso?.montoMensual > 0 && (
                  <button
                    type="button"
                    onClick={() => aplicarMontoRapido(prestamoSeleccionado.compromiso.montoMensual)}
                    style={{ padding: "3px 8px", borderRadius: 6, border: "1px solid var(--line)", background: "var(--card)", color: "var(--ink)", cursor: "pointer", fontSize: 11 }}
                  >
                    Cuota / Compromiso ({formatMoney(prestamoSeleccionado.compromiso.montoMensual)})
                  </button>
                )}
                {prestamoSeleccionado.pendiente > 0 && (
                  <button
                    type="button"
                    onClick={() => aplicarMontoRapido(prestamoSeleccionado.pendiente)}
                    style={{ padding: "3px 8px", borderRadius: 6, border: "1px solid var(--line)", background: "var(--card)", color: "var(--ink)", cursor: "pointer", fontSize: 11 }}
                  >
                    Saldar préstamo ({formatMoney(prestamoSeleccionado.pendiente)})
                  </button>
                )}
                {resumen.disponibleLibre > 0 && (
                  <button
                    type="button"
                    onClick={() => aplicarMontoRapido(resumen.disponibleLibre)}
                    style={{ padding: "3px 8px", borderRadius: 6, border: "1px solid var(--sage)", background: "var(--sage-bg)", color: "var(--sage)", cursor: "pointer", fontSize: 11, fontWeight: 600 }}
                  >
                    Resto libre ({formatMoney(resumen.disponibleLibre)})
                  </button>
                )}
              </div>
            )}

            {(destinoTipo === "tarjeta" || destinoTipo === "prestamo") &&
              !esVistaCompartida &&
              (tarjetaSeleccionada || prestamoSeleccionado) && (
                <div
                  style={{
                    background: "var(--card)",
                    border: "1px solid var(--line-soft)",
                    borderRadius: 8,
                    padding: "8px 10px",
                    display: "flex",
                    flexDirection: "column",
                    gap: 6,
                    fontSize: 11.5,
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 6 }}>
                    <span style={{ color: "var(--ink-soft)" }}>
                      Celda actual en{" "}
                      <strong style={{ color: "var(--ink)" }}>
                        {destinoTipo === "tarjeta"
                          ? `${tarjetaSeleccionada?.nombre || "Tarjeta"}${moneda === "USD" ? " (USD)" : ""}`
                          : tituloPrestamo(prestamoSeleccionado)}
                      </strong>{" "}
                      ({eventoActual.quincena}):{" "}
                      <strong className="despensa-mono" style={{ color: "var(--ink)" }}>
                        {formatMoney(celdaActualDeuda)}
                      </strong>
                    </span>
                    {aplicarACeldaPresupuesto && montoDOPEquiv > 0 && (
                      <span style={{ color: "var(--sage)", fontWeight: 700 }} className="despensa-mono">
                        Nuevo total en tabla:{" "}
                        {formatMoney(
                          editingId &&
                            editingOriginal?.aplicadoAPresupuesto &&
                            editingOriginal?.destinoTipo === destinoTipo &&
                            editingOriginal?.destinoId ===
                              (destinoTipo === "tarjeta" ? tarjetaSeleccionada?.id : prestamoSeleccionado?.id) &&
                            (destinoTipo !== "tarjeta" || (editingOriginal?.moneda === "USD") === (moneda === "USD"))
                            ? Math.max(
                                celdaActualDeuda -
                                  (Number(editingOriginal.montoAplicadoCelda ?? editingOriginal.montoDOP) || 0) +
                                  montoDOPEquiv,
                                0
                              )
                            : celdaActualDeuda + montoDOPEquiv
                        )}
                      </span>
                    )}
                  </div>
                  <label style={{ display: "flex", alignItems: "center", gap: 7, cursor: "pointer", color: "var(--ink)" }}>
                    <input
                      type="checkbox"
                      checked={aplicarACeldaPresupuesto}
                      onChange={(e) => setAplicarACeldaPresupuesto(e.target.checked)}
                    />
                    <span>
                      Sumar esta porción en pesos (RD$) directamente a la celda de{" "}
                      <strong>
                        {destinoTipo === "tarjeta"
                          ? `${tarjetaSeleccionada?.nombre || "Tarjeta"}${moneda === "USD" ? " (USD)" : ""}`
                          : tituloPrestamo(prestamoSeleccionado)}
                      </strong>{" "}
                      en el Presupuesto Anual
                    </span>
                  </label>
                </div>
              )}

            {(destinoTipo === "ahorro" || destinoTipo === "gasto" || destinoTipo === "otro") && (
              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6, fontSize: 11 }}>
                {destinoTipo === "ahorro" && resumen.baseTotal > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() => aplicarMontoRapido(resumen.baseTotal * 0.1)}
                      style={{ padding: "3px 8px", borderRadius: 6, border: "1px solid var(--line)", background: "var(--card)", color: "var(--ink)", cursor: "pointer", fontSize: 11 }}
                    >
                      10% ({formatMoney(resumen.baseTotal * 0.1)})
                    </button>
                    <button
                      type="button"
                      onClick={() => aplicarMontoRapido(resumen.baseTotal * 0.2)}
                      style={{ padding: "3px 8px", borderRadius: 6, border: "1px solid var(--line)", background: "var(--card)", color: "var(--ink)", cursor: "pointer", fontSize: 11 }}
                    >
                      20% ({formatMoney(resumen.baseTotal * 0.2)})
                    </button>
                  </>
                )}
                {resumen.disponibleLibre > 0 && (
                  <button
                    type="button"
                    onClick={() => aplicarMontoRapido(resumen.disponibleLibre)}
                    style={{ padding: "3px 8px", borderRadius: 6, border: "1px solid var(--sage)", background: "var(--sage-bg)", color: "var(--sage)", cursor: "pointer", fontSize: 11, fontWeight: 600 }}
                  >
                    Usar resto libre ({formatMoney(resumen.disponibleLibre)})
                  </button>
                )}
              </div>
            )}

            {destinoTipo === "gasto" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <input
                  placeholder="Detalle del refuerzo o gasto (ej. Más cupo en supermercado, regalos navideños…)"
                  value={destinoCustomNombre}
                  onChange={(e) => setDestinoCustomNombre(e.target.value)}
                  style={{ width: "100%", padding: "7px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 12.5, background: "var(--card)", color: "var(--ink)" }}
                />
                {presupuesto && categoriaGastoSel && (
                  <div
                    style={{
                      background: "var(--card)",
                      border: "1px solid var(--line-soft)",
                      borderRadius: 8,
                      padding: "8px 10px",
                      display: "flex",
                      flexDirection: "column",
                      gap: 6,
                      fontSize: 11.5,
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 6 }}>
                      <span style={{ color: "var(--ink-soft)" }}>
                        Celda actual en <strong style={{ color: "var(--ink)" }}>{categoriaGastoSel}</strong> ({eventoActual.quincena}):{" "}
                        <strong className="despensa-mono" style={{ color: "var(--ink)" }}>{formatMoney(celdaActualCategoria)}</strong>
                      </span>
                      {aplicarACeldaPresupuesto && montoDOPEquiv > 0 && (
                        <span style={{ color: "var(--sage)", fontWeight: 700 }} className="despensa-mono">
                          Nuevo total en tabla: {formatMoney(
                            editingId && editingOriginal?.aplicadoAPresupuesto && editingOriginal?.categoriaGasto === categoriaGastoSel
                              ? Math.max(celdaActualCategoria - (Number(editingOriginal.montoAplicadoCelda ?? editingOriginal.montoDOP) || 0) + montoDOPEquiv, 0)
                              : celdaActualCategoria + montoDOPEquiv
                          )}
                        </span>
                      )}
                    </div>
                    <label style={{ display: "flex", alignItems: "center", gap: 7, cursor: "pointer", color: "var(--ink)" }}>
                      <input
                        type="checkbox"
                        checked={aplicarACeldaPresupuesto}
                        onChange={(e) => setAplicarACeldaPresupuesto(e.target.checked)}
                      />
                      <span>
                        Sumar directamente este recurso a la celda de <strong>{categoriaGastoSel}</strong> en el Presupuesto Anual
                      </span>
                    </label>
                  </div>
                )}
              </div>
            )}

            {destinoTipo === "ahorro" && destinoId === "" && (
              <input
                placeholder="Nombre del fondo o reserva (ej. Fondo de emergencia)"
                value={destinoCustomNombre}
                onChange={(e) => setDestinoCustomNombre(e.target.value)}
                style={{ width: "100%", padding: "7px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 12.5, background: "var(--card)", color: "var(--ink)" }}
              />
            )}

            {destinoTipo === "ahorro" && cuentasAhorro.length > 0 && destinoId.startsWith("meta:") && (
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 11.5 }}>
                <span style={{ color: "var(--ink-soft)" }}>Cuenta destino al ejecutar:</span>
                <select
                  value={subdestinoCuentaId}
                  onChange={(e) => setSubdestinoCuentaId(e.target.value)}
                  style={{ padding: "5px 8px", border: "1px solid var(--line)", borderRadius: 7, fontSize: 12, background: "var(--card)", color: "var(--ink)" }}
                >
                  <option value="">Sin cuenta específica</option>
                  {cuentasAhorro.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre} ({c.tipo})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <input
                placeholder="Nota u recordatorio (opcional, ej. Abonar al recibir doble sueldo)"
                value={notasInput}
                onChange={(e) => setNotasInput(e.target.value)}
                style={{ flex: 1, minWidth: 200, padding: "7px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 12.5, background: "var(--card)", color: "var(--ink)" }}
              />
              <button
                type="submit"
                disabled={saving}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                  padding: "8px 14px",
                  fontSize: 12.5,
                  fontWeight: 600,
                  background: "var(--sage)",
                  color: "#fff",
                  border: "none",
                  borderRadius: 8,
                  cursor: saving ? "not-allowed" : "pointer",
                }}
              >
                {editingId ? <Check size={14} /> : <Plus size={14} />}
                {saving ? "Guardando…" : editingId ? "Guardar cambios" : "Agregar al plan"}
              </button>
            </div>

            {formError && <div style={{ fontSize: 11.5, color: "var(--stamp)" }}>{formError}</div>}
          </form>

          {/* Listado de segmentos planificados */}
          <div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8, flexWrap: "wrap", gap: 8 }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: "var(--ink)", textTransform: "uppercase", letterSpacing: "0.03em" }}>
                Apartados programados para {eventoActual.fechaEtiqueta} ({resumen.items.length})
              </span>
              {onOpenChecklist && (
                <button
                  type="button"
                  onClick={() => {
                    const [mStr, q] = (eventoActual.quincena || "12-Q2").split("-");
                    onOpenChecklist({ year: eventoActual.year, month: Number(mStr) || 12, quincena: q || "Q2" });
                  }}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                    fontSize: 11.5,
                    fontWeight: 600,
                    color: "var(--sage)",
                    background: "var(--sage-bg)",
                    border: "1px solid var(--sage)",
                    borderRadius: 7,
                    padding: "4px 10px",
                    cursor: "pointer",
                  }}
                >
                  <span>Ver en Checklist ({eventoActual.quincenaLabel})</span>
                  <ArrowRight size={12} />
                </button>
              )}
            </div>

            {resumen.items.length === 0 ? (
              <div
                style={{
                  padding: "14px 12px",
                  border: "1px dashed var(--line)",
                  borderRadius: 9,
                  fontSize: 12,
                  color: "var(--ink-soft)",
                  textAlign: "center",
                }}
              >
                Aún no has segmentado este ingreso. Agrega arriba tus pagos de tarjeta, abonos a préstamos o ahorro.
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
                {resumen.items.map((asig) => {
                  const dtInfo = DESTINO_TIPOS.find((d) => d.id === asig.destinoTipo) || DESTINO_TIPOS[4];
                  const Icon = dtInfo.icon;
                  const pctItem =
                    resumen.baseTotal > 0
                      ? Math.round(((Number(asig.montoDOP) || 0) / resumen.baseTotal) * 1000) / 10
                      : 0;
                  return (
                    <div
                      key={asig.id}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 10,
                        flexWrap: "wrap",
                        padding: "9px 12px",
                        borderRadius: 9,
                        border: `1px solid ${asig.ejecutada ? "rgba(16, 185, 129, 0.35)" : "var(--line)"}`,
                        background: asig.ejecutada ? "var(--sage-bg)" : "var(--paper)",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 9, minWidth: 180, flex: 1 }}>
                        <div
                          style={{
                            width: 30,
                            height: 30,
                            borderRadius: 8,
                            background: "var(--card)",
                            border: "1px solid var(--line-soft)",
                            color: dtInfo.color,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            flexShrink: 0,
                          }}
                        >
                          <Icon size={15} />
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 13, fontWeight: 600, color: "var(--ink)", display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                            <span>{asig.destinoNombre}</span>
                            {asig.ejecutada && (
                              <span
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: 3,
                                  fontSize: 10,
                                  fontWeight: 700,
                                  color: "var(--sage)",
                                }}
                              >
                                <CheckCircle2 size={11} /> Ejecutado {asig.fechaEjecucion ? formatDateDisplay(asig.fechaEjecucion) : ""}
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: 11, color: "var(--ink-soft)" }}>
                            {dtInfo.label} · {pctItem}% del recurso
                            {asig.moneda === "USD" && ` · US$${Number(asig.montoOriginal).toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                            {asig.notas && ` · ${asig.notas}`}
                          </div>
                        </div>
                      </div>

                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                        <span className="despensa-mono" style={{ fontSize: 14, fontWeight: 700, color: dtInfo.color }}>
                          {formatMoney(asig.montoDOP)}
                        </span>
                        {!asig.ejecutada && (
                          <>
                            <button
                              type="button"
                              onClick={() => iniciarEjecucion(asig)}
                              disabled={ejecutandoSaving}
                              title="Ejecutar este pago o aporte ahora y registrarlo en Movimientos"
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 4,
                                padding: "4px 9px",
                                fontSize: 11,
                                fontWeight: 600,
                                borderRadius: 6,
                                border: "1px solid var(--sage)",
                                background: "var(--sage)",
                                color: "#fff",
                                cursor: "pointer",
                              }}
                            >
                              <Check size={12} /> Ejecutar
                            </button>
                            <button
                              type="button"
                              onClick={() => cargarParaEditar(asig)}
                              title="Editar"
                              style={{
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                width: 26,
                                height: 26,
                                borderRadius: 6,
                                border: "1px solid var(--line)",
                                background: "var(--card)",
                                color: "var(--ink-soft)",
                                cursor: "pointer",
                              }}
                            >
                              <Pencil size={12} />
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={async () => {
                            const msg = asig.aplicadoAPresupuesto
                              ? `¿Eliminar el apartado "${asig.destinoNombre}"? También se restarán ${formatMoney(asig.montoAplicadoCelda ?? asig.montoDOP)} de la celda correspondiente en el Presupuesto Anual.`
                              : `¿Eliminar el apartado "${asig.destinoNombre}"?`;
                            if (await confirm(msg)) {
                              if (asig.aplicadoAPresupuesto) {
                                await ajustarCeldaDeAsignacion(
                                  asig,
                                  -(Number(asig.montoAplicadoCelda ?? asig.montoDOP) || 0)
                                );
                              }
                              await deleteAsignacionExtraordinaria(asig.id);
                            }
                          }}
                          title="Eliminar apartado"
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            width: 26,
                            height: 26,
                            borderRadius: 6,
                            border: "none",
                            background: "transparent",
                            color: "var(--stamp)",
                            cursor: "pointer",
                          }}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}

      {/* Modal rápido para elegir cuenta origen al ejecutar desde el segmentador */}
      {ejecutandoModal &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => {
              if (e.target === e.currentTarget && !ejecutandoSaving) setEjecutandoModal(null);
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
                maxWidth: 440,
                background: "var(--card)",
                border: "1px solid var(--line)",
                borderRadius: 14,
                padding: 18,
                boxShadow: "0 16px 40px rgba(0,0,0,0.4)",
              }}
            >
              <div style={{ fontSize: 15, fontWeight: 700, color: "var(--ink)", marginBottom: 4 }}>
                Ejecutar compromiso planificado
              </div>
              <div style={{ fontSize: 12.5, color: "var(--ink-soft)", marginBottom: 12 }}>
                {ejecutandoModal.asig.destinoNombre} ·{" "}
                <strong className="despensa-mono" style={{ color: "var(--ink)" }}>
                  {ejecutandoModal.asig.moneda === "USD"
                    ? `US$${Number(ejecutandoModal.asig.montoOriginal).toFixed(2)} (${formatMoney(ejecutandoModal.asig.montoDOP)})`
                    : formatMoney(ejecutandoModal.asig.montoDOP)}
                </strong>
              </div>

              <div style={{ marginBottom: 10 }}>
                <label style={{ fontSize: 11, color: "var(--ink-soft)", display: "block", marginBottom: 4 }}>
                  Cuenta de origen de los fondos
                </label>
                <select
                  value={ejecutandoModal.cuentaOrigenId}
                  onChange={(e) => setEjecutandoModal((prev) => ({ ...prev, cuentaOrigenId: e.target.value }))}
                  style={{ width: "100%", padding: "8px 10px", borderRadius: 8, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink)", fontSize: 12.5 }}
                >
                  {evaluarCuentasParaPago(
                    cuentas,
                    movimientos,
                    Number(ejecutandoModal.asig.montoDOP) || 0,
                    {},
                    prestamos
                  ).cuentas.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre} · Disp: {formatMoney(c.saldoDisponible)}
                    </option>
                  ))}
                  <option value="__SIN_CUENTA__">Efectivo / Fuente externa (sin descontar de cuentas)</option>
                </select>
              </div>

              <div style={{ marginBottom: 12 }}>
                <label style={{ fontSize: 11, color: "var(--ink-soft)", display: "block", marginBottom: 4 }}>
                  Fecha de ejecución
                </label>
                <input
                  type="date"
                  value={ejecutandoModal.fecha}
                  onChange={(e) => setEjecutandoModal((prev) => ({ ...prev, fecha: e.target.value }))}
                  style={{ width: "100%", padding: "8px 10px", borderRadius: 8, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink)", fontSize: 12.5 }}
                />
              </div>

              {ejecutandoModal.error && (
                <div style={{ fontSize: 11.5, color: "var(--stamp)", marginBottom: 10 }}>{ejecutandoModal.error}</div>
              )}

              <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
                <button
                  type="button"
                  disabled={ejecutandoSaving}
                  onClick={() => setEjecutandoModal(null)}
                  style={{ padding: "8px 14px", borderRadius: 8, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink-soft)", fontSize: 12.5, cursor: "pointer" }}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={ejecutandoSaving}
                  onClick={() => {
                    const cta =
                      ejecutandoModal.cuentaOrigenId && ejecutandoModal.cuentaOrigenId !== "__SIN_CUENTA__"
                        ? cuentas.find((c) => c.id === ejecutandoModal.cuentaOrigenId) || null
                        : null;
                    ejecutarFinal(ejecutandoModal.asig, cta, ejecutandoModal.fecha || todayStr());
                  }}
                  style={{ padding: "8px 16px", borderRadius: 8, border: "none", background: "var(--sage)", color: "#fff", fontSize: 12.5, fontWeight: 600, cursor: "pointer" }}
                >
                  {ejecutandoSaving ? "Registrando…" : "Confirmar registro"}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}

export function ModalSegmentadorExtraordinario({ isOpen, onClose, ...props }) {
  if (!isOpen || typeof document === "undefined") return null;
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose && onClose();
      }}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 10020,
        background: "rgba(0, 0, 0, 0.72)",
        backdropFilter: "blur(5px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
        overflowY: "auto",
      }}
    >
      <div style={{ width: "100%", maxWidth: 780, maxHeight: "92vh", overflowY: "auto" }}>
        <SegmentadorExtraordinario {...props} onClose={onClose} />
      </div>
    </div>,
    document.body
  );
}
