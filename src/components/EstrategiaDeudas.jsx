import React, { useMemo, useState, useEffect, useRef } from "react";
import {
  Snowflake,
  Mountain,
  Landmark,
  CreditCard,
  Info,
  Check,
  Power,
  Sparkles,
  Rocket,
  CheckCircle2,
  X,
  Calendar,
  Wallet,
  AlertCircle,
  TrendingDown,
  DollarSign,
  ExternalLink,
  Gift,
  ArrowRight,
  Lock,
  Layers,
  RotateCcw,
} from "lucide-react";
import { AppTooltip, InfoTooltip } from "./AppTooltip.jsx";
import {
  activarEstrategiaDeudas,
  desactivarEstrategiaDeudas,
  watchPagoRapido,
  activarPagoRapido,
  desactivarPagoRapido,
  addMovimiento,
  updatePrestamoEstado,
  updateTarjeta,
  marcarConsumosComoPagados,
  setTarjetaPresupuestoCelda,
  quitarTarjetaPresupuestoCelda,
  setPrestamoPresupuestoCelda,
  quitarPrestamoPresupuestoCelda,
  addAsignacionExtraordinaria,
  deleteAsignacionExtraordinaria,
} from "../lib/db";
import { lanzarCoheteHaciaPuntos } from "../lib/coheteVolando";
import { periodoActualConfigurado } from "../lib/quincenaConfig";
import { evaluarCuentasParaPago, calcularSaldosCuentas, calcularSaldoPendientePrestamo } from "../lib/cuentasSaldo";
import { esMicrocreditoPrestamo, tituloPrestamo } from "../lib/endeudamiento";
import { construirEventosExtraordinariosAnual } from "../lib/presupuestoIngreso";
import {
  ordenarDeudasPorMetodo,
  seleccionarQuincenaPorDefecto,
  calcularDistribucionEstrategia,
  etiquetaQuincena,
} from "../lib/estrategiaDistribucion";
import { ModalSegmentadorExtraordinario } from "./SegmentadorExtraordinario";

function formatMoney(n) {
  const v = Number.isFinite(n) ? n : 0;
  return "$" + v.toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatMoneyDeuda(n, esUSD) {
  const v = Number.isFinite(Number(n)) ? Number(n) : 0;
  if (esUSD) {
    return "US$" + v.toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  return formatMoney(v);
}

function formatearFechaCortaStr(dateStr) {
  if (!dateStr || typeof dateStr !== "string") return "";
  const [, mStr, dStr] = dateStr.split("-");
  const meses = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  const m = Number(mStr);
  const d = Number(dStr);
  if (!m || !d) return dateStr;
  return `${d} ${meses[m - 1] || ""}`.trim();
}

export default function EstrategiaDeudas({
  prestamos,
  tarjetas,
  movimientos,
  estrategiaDeudas,
  tipoCambio,
  fuentesIngreso,
  ingresosPuntuales = [],
  vacaciones = [],
  asignacionesExtraordinarias = [],
  categoriasGasto,
  presupuesto,
  presupuestoYear,
  contratos = [],
  eventos = [],
  diasCobro,
  cuentas = [],
  entidades = [],
  onOpenDeuda,
}) {
  const [metodo, setMetodo] = useState(() => (estrategiaDeudas?.activo ? estrategiaDeudas.metodo : "bola"));
  const metodoTocadoRef = useRef(false);
  const periodoTocadoRef = useRef(false);
  const [pagoRapido, setPagoRapido] = useState({});

  const irAModuloDeuda = (deuda) => {
    if (!deuda || !onOpenDeuda) return;
    if (deuda.tipo === "prestamo" && deuda.prestamoId) {
      onOpenDeuda("prestamos", deuda.prestamoId);
    } else if (deuda.tipo === "tarjeta" && deuda.tarjetaId) {
      onOpenDeuda("tarjetas", deuda.tarjetaId);
    }
  };

  useEffect(() => {
    const unsub = watchPagoRapido(setPagoRapido, () => setPagoRapido({}));
    return () => unsub && unsub();
  }, []);

  useEffect(() => {
    if (!metodoTocadoRef.current && estrategiaDeudas?.activo && estrategiaDeudas?.metodo) {
      setMetodo(estrategiaDeudas.metodo);
    }
  }, [estrategiaDeudas?.activo, estrategiaDeudas?.metodo]);

  const [activando, setActivando] = useState(false);
  const [periodoSeleccionado, setPeriodoSeleccionado] = useState(() =>
    seleccionarQuincenaPorDefecto({
      fuentesIngreso,
      ingresosPuntuales,
      vacaciones,
      diasCobro,
      estrategiaDeudas,
    })
  );

  useEffect(() => {
    if (periodoTocadoRef.current) return;
    const sugerido = seleccionarQuincenaPorDefecto({
      fuentesIngreso,
      ingresosPuntuales,
      vacaciones,
      diasCobro,
      estrategiaDeudas,
    });
    if (sugerido) {
      setPeriodoSeleccionado((prev) =>
        prev.year === sugerido.year && prev.month === sugerido.month && prev.quincena === sugerido.quincena
          ? prev
          : sugerido
      );
    }
  }, [fuentesIngreso, ingresosPuntuales, vacaciones, diasCobro, estrategiaDeudas]);

  // Estados para el flujo de pago de deudas desde este módulo
  const [modalPagoAbierto, setModalPagoAbierto] = useState(false);
  const [deudaSeleccionadaId, setDeudaSeleccionadaId] = useState("");
  const [tipoPagoModo, setTipoPagoModo] = useState("completo"); // "completo" | "parcial"
  const [montoPago, setMontoPago] = useState("");
  const [fechaPago, setFechaPago] = useState(() => new Date().toISOString().slice(0, 10));
  const [metodoPago, setMetodoPago] = useState("Transferencia");
  const [cuentaId, setCuentaId] = useState("");
  const [descripcionPago, setDescripcionPago] = useState("");
  const [procesandoPago, setProcesandoPago] = useState(false);
  const [errorPago, setErrorPago] = useState(null);
  const [alertaExito, setAlertaExito] = useState(null);

  // Modal para programar liquidación o abono de una deuda con un ingreso futuro
  const [modalFuturoAbierto, setModalFuturoAbierto] = useState(false);
  const [presetFuturo, setPresetFuturo] = useState(null);
  const [eventoFuturoFocus, setEventoFuturoFocus] = useState(null);

  const estrategiaActivaMetodo = estrategiaDeudas?.activo ? estrategiaDeudas.metodo : null;
  const estaActivaEsteMetodo = Boolean(estrategiaActivaMetodo && estrategiaActivaMetodo === metodo);
  const otraEstrategiaActiva = Boolean(estrategiaActivaMetodo && estrategiaActivaMetodo !== metodo);
  const nombreEstrategia = (m) => (m === "bola" ? "Bola de nieve" : "Avalancha");

  const deudas = useMemo(() => {
    const ordenadas = ordenarDeudasPorMetodo({
      prestamos,
      tarjetas,
      movimientos,
      tipoCambio,
      metodo,
    });
    return ordenadas.map((d) => ({
      ...d,
      icon: d.tipo === "prestamo" ? Landmark : CreditCard,
    }));
  }, [prestamos, tarjetas, movimientos, metodo, tipoCambio]);

  const distribucionPreview = useMemo(
    () =>
      calcularDistribucionEstrategia({
        metodo,
        year: periodoSeleccionado.year,
        month: periodoSeleccionado.month,
        quincena: periodoSeleccionado.quincena,
        prestamos,
        tarjetas,
        movimientos,
        tipoCambio,
        fuentesIngreso,
        ingresosPuntuales,
        vacaciones,
        categoriasGasto,
        presupuesto,
        contratos,
        eventos,
        diasCobro,
        asignacionesExtraordinarias,
        estrategiaDeudas,
      }),
    [
      metodo,
      periodoSeleccionado.year,
      periodoSeleccionado.month,
      periodoSeleccionado.quincena,
      prestamos,
      tarjetas,
      movimientos,
      tipoCambio,
      fuentesIngreso,
      ingresosPuntuales,
      vacaciones,
      categoriasGasto,
      presupuesto,
      contratos,
      eventos,
      diasCobro,
      asignacionesExtraordinarias,
      estrategiaDeudas,
    ]
  );

  const revertirDistribucionActual = async () => {
    const distrib = estrategiaDeudas?.distribucionAplicada;
    if (distrib && Array.isArray(distrib.celdas)) {
      for (const celda of distrib.celdas) {
        if (!celda?.id) continue;
        try {
          if (celda.tipo === "tarjeta") {
            const mon = celda.moneda === "USD" ? "USD" : "RD";
            if (celda.teniaOverridePrevio) {
              await setTarjetaPresupuestoCelda(
                celda.id,
                distrib.year,
                distrib.month,
                distrib.quincena,
                mon,
                celda.valorOverridePrevio
              );
            } else {
              await quitarTarjetaPresupuestoCelda(
                celda.id,
                distrib.year,
                distrib.month,
                distrib.quincena,
                mon
              );
            }
          } else if (celda.tipo === "prestamo") {
            if (celda.teniaOverridePrevio) {
              await setPrestamoPresupuestoCelda(
                celda.id,
                distrib.year,
                distrib.month,
                distrib.quincena,
                celda.valorOverridePrevio
              );
            } else {
              await quitarPrestamoPresupuestoCelda(
                celda.id,
                distrib.year,
                distrib.month,
                distrib.quincena
              );
            }
          }
        } catch (err) {
          console.warn("No se pudo revertir celda de presupuesto:", err);
        }
      }
    }

    const idsAEliminar = new Set([
      ...(Array.isArray(distrib?.asignacionIds) ? distrib.asignacionIds : []),
      ...(asignacionesExtraordinarias || [])
        .filter((a) => a && a.origenEstrategia && !a.ejecutada)
        .map((a) => a.id),
    ]);
    for (const idAsig of idsAEliminar) {
      if (!idAsig) continue;
      await deleteAsignacionExtraordinaria(idAsig).catch(() => {});
    }
  };

  const aplicarDistribucionYActivar = async () => {
    const plan = distribucionPreview;
    const celdasSnapshot = [];
    const asignacionIds = [];
    const ev = plan.eventoQuincena;

    for (const item of plan.modificaciones) {
      const d = item.deuda;
      if (item.tipo === "tarjeta") {
        await setTarjetaPresupuestoCelda(
          item.targetId,
          plan.year,
          plan.month,
          plan.quincena,
          item.monedaCelda || "RD",
          item.montoFinalCelda
        );
      } else if (item.tipo === "prestamo") {
        await setPrestamoPresupuestoCelda(
          item.targetId,
          plan.year,
          plan.month,
          plan.quincena,
          item.montoFinalCelda
        );
      }

      celdasSnapshot.push({
        tipo: item.tipo,
        id: item.targetId,
        moneda: item.monedaCelda || null,
        nombre: d.nombre,
        teniaOverridePrevio: Boolean(item.teniaOverridePrevio),
        valorOverridePrevio: item.teniaOverridePrevio ? Number(item.valorOverridePrevio) || 0 : null,
        montoBase: item.base,
        extraAsignado: item.extra,
        montoFinalCelda: item.montoFinalCelda,
        quedaSaldada: Boolean(item.quedaSaldada),
      });

      if (ev && item.extra > 0.009) {
        const esUSD = Boolean(d.esUSD);
        const factor = plan.factorCambio || 60.3;
        const montoOriginal = esUSD
          ? Math.round((item.extra / factor) * 100) / 100
          : item.extra;
        const asigRef = await addAsignacionExtraordinaria({
          eventoKey: ev.eventoKey,
          eventoTitulo: ev.titulo,
          eventoTipo: ev.tipo,
          year: plan.year,
          fechaEvento: ev.fecha,
          fechaEtiqueta: ev.fechaEtiqueta,
          quincena: plan.qKey,
          periodoKey: ev.periodoKey,
          categoriaSegmento: "deuda",
          destinoTipo: item.tipo,
          destinoId: item.targetId,
          destinoNombre: d.nombre,
          entidadId: d.tarjetaObj?.entidadId || d.prestamoObj?.entidadId || null,
          entidadName: d.subtitulo || "",
          moneda: esUSD ? "USD" : "DOP",
          montoOriginal,
          tasaCambioUsada: esUSD ? factor : null,
          montoDOP: item.extra,
          notas: `Distribución automática (${nombreEstrategia(metodo)})${item.quedaSaldada ? " · Liquidación" : ""}`,
          aplicadoAPresupuesto: true,
          montoAplicadoCelda: item.extra,
          origenEstrategia: true,
          estrategiaMetodo: metodo,
        });
        if (asigRef?.id) asignacionIds.push(asigRef.id);
      }
    }

    const distribucionAplicada = {
      year: plan.year,
      month: plan.month,
      quincena: plan.quincena,
      qKey: plan.qKey,
      quincenaLabel: plan.quincenaLabel,
      ingresoEsperado: plan.ingresoEsperado,
      gastosNoDeuda: plan.gastosNoDeuda,
      excedenteDistribuido: plan.totalExtraAsignado,
      celdas: celdasSnapshot,
      asignacionIds,
      fechaDistribucion: new Date().toISOString(),
    };

    await activarEstrategiaDeudas(metodo, { distribucionAplicada });
    return distribucionAplicada;
  };

  const handleActivar = async () => {
    if (otraEstrategiaActiva || activando) return;
    setActivando(true);
    try {
      const dist = await aplicarDistribucionYActivar();
      const resumenCeldas = dist.celdas
        .map((c) => `${c.nombre}: ${formatMoney(c.montoFinalCelda)}${c.quedaSaldada ? " (saldada)" : ""}`)
        .join(" · ");
      setAlertaExito({
        titulo: `Estrategia ${nombreEstrategia(metodo)} activada`,
        detalle:
          dist.celdas.length > 0
            ? `Se asignó automáticamente al presupuesto de ${dist.quincenaLabel}: ${resumenCeldas}.`
            : `Estrategia activada para ${dist.quincenaLabel}. No había excedente adicional libre para reasignar.`,
      });
    } catch (err) {
      console.error("Error al activar estrategia de deudas:", err);
    } finally {
      setActivando(false);
    }
  };

  const handleReaplicarQuincena = async () => {
    if (!estaActivaEsteMetodo || activando) return;
    setActivando(true);
    try {
      await revertirDistribucionActual();
      const dist = await aplicarDistribucionYActivar();
      const resumenCeldas = dist.celdas
        .map((c) => `${c.nombre}: ${formatMoney(c.montoFinalCelda)}`)
        .join(" · ");
      setAlertaExito({
        titulo: `Distribución actualizada en ${dist.quincenaLabel}`,
        detalle:
          dist.celdas.length > 0
            ? `Se reasignó el presupuesto según ${nombreEstrategia(metodo)}: ${resumenCeldas}.`
            : `No había excedente adicional libre para reasignar en ${dist.quincenaLabel}.`,
      });
    } catch (err) {
      console.error("Error al reaplicar distribución:", err);
    } finally {
      setActivando(false);
    }
  };

  const handleDesactivar = async () => {
    if (activando) return;
    setActivando(true);
    const metodoPrevio = estrategiaActivaMetodo || metodo;
    const quincenaPrevia = estrategiaDeudas?.distribucionAplicada?.quincenaLabel;
    const teniaCeldas = (estrategiaDeudas?.distribucionAplicada?.celdas || []).length > 0;
    try {
      await revertirDistribucionActual();
      await desactivarEstrategiaDeudas();
      setAlertaExito({
        titulo: `Estrategia ${nombreEstrategia(metodoPrevio)} desactivada`,
        detalle: teniaCeldas
          ? `Se revirtió la asignación automática en el presupuesto (${quincenaPrevia || "quincena aplicada"}) y ya puedes activar otra estrategia si deseas.`
          : "Ya puedes activar otra estrategia cuando lo necesites.",
      });
    } catch (err) {
      console.error("Error al desactivar estrategia de deudas:", err);
    } finally {
      setActivando(false);
    }
  };

  // Manejo de apertura y cambio de deuda para pagar
  const abrirModalPago = (d) => {
    const deuda = d || deudas[0];
    if (!deuda) return;
    setDeudaSeleccionadaId(deuda.id);
    setTipoPagoModo("completo");
    const montoTotal = deuda.esUSD ? deuda.saldoOriginalUSD : deuda.saldo;
    setMontoPago(String(montoTotal));
    setFechaPago(new Date().toISOString().slice(0, 10));
    setMetodoPago("Transferencia");
    setCuentaId("");
    setDescripcionPago(
      deuda.tipo === "prestamo"
        ? `Liquidación total ${tituloPrestamo(deuda.prestamoObj)}`
        : `Pago total de saldo ${deuda.nombre}`
    );
    setErrorPago(null);
    setModalPagoAbierto(true);
  };

  const handleSeleccionarDeuda = (id) => {
    setDeudaSeleccionadaId(id);
    const d = deudas.find((item) => item.id === id);
    if (d) {
      const montoTotal = d.esUSD ? d.saldoOriginalUSD : d.saldo;
      if (tipoPagoModo === "completo") {
        setMontoPago(String(montoTotal));
      }
      setDescripcionPago(
        d.tipo === "prestamo"
          ? (tipoPagoModo === "completo"
              ? `Liquidación total ${tituloPrestamo(d.prestamoObj)}`
              : `Abono a ${tituloPrestamo(d.prestamoObj)}`)
          : (tipoPagoModo === "completo"
              ? `Pago total de saldo ${d.nombre}`
              : `Abono a saldo ${d.nombre}`)
      );
    }
  };

  const handleCambiarModoPago = (nuevoModo) => {
    setTipoPagoModo(nuevoModo);
    const d = deudas.find((item) => item.id === deudaSeleccionadaId);
    if (d) {
      const montoTotal = d.esUSD ? d.saldoOriginalUSD : d.saldo;
      if (nuevoModo === "completo") {
        setMontoPago(String(montoTotal));
        setDescripcionPago(
          d.tipo === "prestamo"
            ? `Liquidación total ${tituloPrestamo(d.prestamoObj)}`
            : `Pago total de saldo ${d.nombre}`
        );
      } else {
        setDescripcionPago(
          d.tipo === "prestamo"
            ? `Abono a ${tituloPrestamo(d.prestamoObj)}`
            : `Abono a saldo ${d.nombre}`
        );
      }
    }
  };

  const handleConfirmarPago = async (e) => {
    setErrorPago(null);
    const d = deudas.find((item) => item.id === deudaSeleccionadaId);
    if (!d) {
      setErrorPago("Por favor selecciona una deuda válida.");
      return;
    }

    const montoNum = parseFloat(montoPago);
    if (!montoNum || isNaN(montoNum) || montoNum <= 0) {
      setErrorPago("Por favor ingresa un monto válido mayor a 0.");
      return;
    }

    const saldoMaximo = d.esUSD ? d.saldoOriginalUSD : d.saldo;
    const esCompleto = tipoPagoModo === "completo" || montoNum >= saldoMaximo;

    if ((cuentas || []).length > 0 && !cuentaId) {
      setErrorPago("Selecciona la cuenta desde donde vienen los fondos (o elige Efectivo / Sin descontar de mis cuentas).");
      return;
    }

    const cuentaOrigenIdReal = cuentaId && cuentaId !== "__SIN_CUENTA__" ? cuentaId : "";
    const cuentaObj = cuentaOrigenIdReal ? cuentas?.find((c) => c.id === cuentaOrigenIdReal) : null;
    if (cuentaOrigenIdReal) {
      const saldos = calcularSaldosCuentas(cuentas, movimientos, prestamos);
      const disponible = cuentaObj ? saldos[cuentaObj.id]?.saldoDisponible || 0 : 0;
      if (disponible + 0.001 < montoNum) {
        setErrorPago(
          `Fondos insuficientes en "${cuentaObj?.nombre || "la cuenta"}": tienes ${formatMoney(disponible)} disponibles y el pago es de ${formatMoney(montoNum)}.`
        );
        return;
      }
    }

    // Disparar animación del cohete hacia la sección de puntos generados
    let clickX = window.innerWidth / 2;
    let clickY = window.innerHeight * 0.7;
    if (e?.currentTarget) {
      const rect = e.currentTarget.getBoundingClientRect();
      clickX = rect.left + rect.width / 2;
      clickY = rect.top + rect.height / 2;
    }
    const puntosEstimados = Math.round(montoNum * 0.05) + (esCompleto ? Math.round(montoNum * 0.08) : 0);
    lanzarCoheteHaciaPuntos(clickX, clickY, { puntos: puntosEstimados, forzar: true });

    const metodoFinal =
      cuentaId === "__SIN_CUENTA__"
        ? "Efectivo"
        : cuentaOrigenIdReal && metodoPago === "Efectivo"
        ? "Transferencia"
        : metodoPago;

    setProcesandoPago(true);
    try {
      if (d.tipo === "prestamo") {
        const prestamo = d.prestamoObj;
        const etiquetaPrestamo = tituloPrestamo(prestamo);
        const desc =
          descripcionPago.trim() ||
          (esCompleto
            ? `Liquidación total ${etiquetaPrestamo}`
            : `Pago de ${etiquetaPrestamo}`);

        // 1. Registrar movimiento en la colección de movimientos
        const nuevoMovRef = await addMovimiento({
          type: "Gasto",
          category: "Pago de préstamo",
          amount: montoNum,
          description: desc,
          date: fechaPago,
          metodoPago: metodoFinal,
          entidadId: prestamo.entidadId || null,
          entidadName: prestamo.entidadName || "",
          prestamoId: prestamo.id,
          prestamoNumero: prestamo.numero || "",
          cuentaOrigenId: cuentaOrigenIdReal || null,
          cuentaOrigenNombre: cuentaObj?.nombre || "",
        });

        // 2. Si se paga completo, intentar marcar como 'Pagado' solo si los pagos registrados cubren lo adeudado
        let marcadoPagado = false;
        let avisoCobertura = "";
        if (esCompleto) {
          try {
            await updatePrestamoEstado(prestamo.id, "Pagado");
            marcadoPagado = true;
          } catch (errEstado) {
            avisoCobertura = errEstado?.message || "Los pagos aún no cubren el total adeudado; revisa el estado en Préstamos.";
          }
        }

        setAlertaExito({
          titulo: marcadoPagado
            ? (esMicrocreditoPrestamo(prestamo) ? "¡Microcrédito liquidado por completo!" : "¡Préstamo liquidado por completo!")
            : "Pago de préstamo registrado",
          detalle: marcadoPagado
            ? `Se registró el pago de ${formatMoney(montoNum)} en tus movimientos y ${etiquetaPrestamo} cambió de estado a PAGADO.`
            : avisoCobertura
              ? `Se registró el pago de ${formatMoney(montoNum)} en tus movimientos. ${avisoCobertura}`
              : `Se registró el abono de ${formatMoney(montoNum)} a ${etiquetaPrestamo} en tus movimientos.`,
        });
      } else if (d.tipo === "tarjeta") {
        const tarjeta = d.tarjetaObj;
        const esUSD = !!d.esUSD;
        const desc =
          descripcionPago.trim() ||
          (esCompleto
            ? `Pago total de saldo ${tarjeta.nombre || ""}`
            : `Abono a saldo ${tarjeta.nombre || ""}`);

        // 1. Registrar movimiento en la colección de movimientos
        const nuevoMovRef = await addMovimiento({
          type: "Gasto",
          category: "Pago de tarjeta",
          amount: montoNum,
          description: desc,
          date: fechaPago,
          metodoPago: metodoFinal,
          entidadId: tarjeta.entidadId || null,
          entidadName: tarjeta.entidadName || "",
          tarjetaId: tarjeta.id,
          tarjetaNombre: tarjeta.nombre || "",
          monedaTarjeta: esUSD ? "USD" : "RDS",
          cuentaOrigenId: cuentaOrigenIdReal || null,
          cuentaOrigenNombre: cuentaObj?.nombre || "",
        });

        // 2. Actualizar saldo actual en la tarjeta a 0 (o restar el abono)
        const campo = esUSD ? "saldoActualUSD" : "saldoActual";
        const saldoPrevio = Number(tarjeta[campo]) || 0;
        const nuevoSaldo = esCompleto ? 0 : Math.max(saldoPrevio - montoNum, 0);
        await updateTarjeta(tarjeta.id, { [campo]: nuevoSaldo });

        // 3. Marcar consumos pendientes de tarjeta como pagados si los hay
        const consumosPendientes = (movimientos || [])
          .filter(
            (m) =>
              m.tarjetaId === tarjeta.id &&
              m.type === "Gasto" &&
              m.metodoPago === "Tarjeta de crédito" &&
              !m.pagado
          )
          .map((m) => m.id);
        if (consumosPendientes.length > 0 && nuevoMovRef?.id) {
          await marcarConsumosComoPagados(consumosPendientes, nuevoMovRef.id);
        }

        const montoFormateado = esUSD
          ? `US$${montoNum.toLocaleString("es", { minimumFractionDigits: 2 })}`
          : formatMoney(montoNum);

        setAlertaExito({
          titulo: esCompleto ? "¡Tarjeta saldada por completo!" : "Pago de tarjeta registrado",
          detalle: esCompleto
            ? `Se registró el pago de ${montoFormateado} en tus movimientos y el saldo de la tarjeta ${tarjeta.nombre} se actualizó a $0.00 (deuda saldada).`
            : `Se registró el abono de ${montoFormateado} a la tarjeta ${tarjeta.nombre} en tus movimientos.`,
        });
      }

      setModalPagoAbierto(false);
    } catch (err) {
      console.error("Error al registrar pago de deuda:", err);
      setErrorPago(err?.message || "Ocurrió un error al procesar el pago.");
    } finally {
      setProcesandoPago(false);
    }
  };

  const deudaActivaParaModal = deudas.find((item) => item.id === deudaSeleccionadaId) || deudas[0];

  const evaluacionCuentasModal = useMemo(() => {
    const monto = parseFloat(montoPago) || 0;
    return evaluarCuentasParaPago(
      cuentas,
      movimientos,
      monto,
      {
        entidadPreferidaId:
          deudaActivaParaModal?.prestamoObj?.entidadId ||
          deudaActivaParaModal?.tarjetaObj?.entidadId ||
          null,
        cuentaPreferidaId: deudaActivaParaModal?.prestamoObj?.cuentaDestinoId || null,
      },
      prestamos
    );
  }, [cuentas, movimientos, prestamos, deudaActivaParaModal, montoPago]);

  const cuentaOrigenSeleccionadaModal = useMemo(() => {
    if (!cuentaId || cuentaId === "__SIN_CUENTA__") return null;
    return evaluacionCuentasModal.cuentas.find((c) => c.id === cuentaId) || null;
  }, [evaluacionCuentasModal.cuentas, cuentaId]);

  const totales = useMemo(() => {
    const saldoTotal = deudas.reduce((s, d) => s + d.saldo, 0);
    const cuotaTotal = deudas.reduce((s, d) => {
      const monto = d.cuotaMinima || 0;
      return s + (d.esUSD && tipoCambio ? monto * tipoCambio : d.esUSD ? 0 : monto);
    }, 0);
    return { saldoTotal, cuotaTotal };
  }, [deudas, tipoCambio]);

  // La deuda con la tasa de interés más alta (comparada en base anual equivalente).
  const mayorTasaInteres = useMemo(() => {
    const tasas = deudas
      .map((d) => d.tasaAnualEquivalente ?? d.tasaInteres)
      .filter((t) => t != null && Number.isFinite(Number(t)));
    return tasas.length > 0 ? Math.max(...tasas) : null;
  }, [deudas]);

  const deudasSinPeriodoTasa = useMemo(
    () => deudas.filter((d) => d.faltaConfirmarPeriodoTasa),
    [deudas]
  );

  const disponibleExtra = useMemo(() => {
    if (!distribucionPreview) return null;
    return {
      ingreso: distribucionPreview.ingresoEsperado,
      presupuestado: distribucionPreview.gastosNoDeuda + distribucionPreview.sumaBasesDeudas,
      minimoTarjetas: 0,
      extra: distribucionPreview.excedenteDisponible,
      periodo: {
        year: distribucionPreview.year,
        month: distribucionPreview.month,
        quincena: distribucionPreview.quincena,
      },
    };
  }, [distribucionPreview]);

  // Proyección de "Pago rápido": cuánto se tardaría en saldar la deuda
  // prioritaria a ritmo normal (solo la cuota mínima) vs. destinándole
  // también todo el excedente disponible (que ya excluye gastos fijos y
  // cuotas mínimas) — sin tocar el dinero que necesita para vivir.
  const pagoRapidoInfo = useMemo(() => {
    const dPrioridad = deudas[0];
    if (!dPrioridad || !dPrioridad.cuotaMinima || dPrioridad.cuotaMinima <= 0) return null;
    const extraMensual = disponibleExtra ? Math.max(disponibleExtra.extra, 0) * 2 : 0;
    const mesesActual = Math.ceil(dPrioridad.saldo / dPrioridad.cuotaMinima);
    const mesesRapido = extraMensual > 0 ? Math.ceil(dPrioridad.saldo / (dPrioridad.cuotaMinima + extraMensual)) : mesesActual;
    return { deuda: dPrioridad, extraMensual, mesesActual, mesesRapido, mesesAhorrados: mesesActual - mesesRapido };
  }, [deudas, disponibleExtra]);

  const tarjetasSinSaldo = tarjetas.filter((t) => t.estado === "Activa" && t.saldoActual == null);

  const targetYear = Number(presupuestoYear) || new Date().getFullYear();

  const { eventos: eventosExtraordinarios } = useMemo(
    () =>
      construirEventosExtraordinariosAnual({
        fuentesIngreso: fuentesIngreso || [],
        ingresosPuntuales: ingresosPuntuales || [],
        vacaciones: vacaciones || [],
        year: targetYear,
        diasCobro: diasCobro || [15, 30],
      }),
    [fuentesIngreso, ingresosPuntuales, vacaciones, targetYear, diasCobro]
  );

  const eventosPorKey = useMemo(() => {
    const map = {};
    for (const ev of eventosExtraordinarios) {
      map[ev.eventoKey] = ev;
    }
    return map;
  }, [eventosExtraordinarios]);

  const { planPorDeuda, resumenPlanFuturo } = useMemo(() => {
    const map = {};
    const deudasSaldadas = [];
    const deudasAbonoParcial = [];
    const porEventoMap = {};
    let totalAbonadoFuturoDOP = 0;

    for (const d of deudas) {
      const saldoNative = d.esUSD ? Number(d.saldoOriginalUSD) || 0 : Number(d.saldo) || 0;
      const pendientes = (asignacionesExtraordinarias || [])
        .filter((a) => {
          if (a.ejecutada) return false;
          if (d.tipo === "prestamo") {
            return a.destinoTipo === "prestamo" && a.destinoId === d.prestamoId;
          }
          if (d.tipo === "tarjeta") {
            if (a.destinoTipo !== "tarjeta" || a.destinoId !== d.tarjetaId) return false;
            return d.esUSD ? a.moneda === "USD" : a.moneda !== "USD";
          }
          return false;
        })
        .sort((a, b) => String(a.fechaEvento || "").localeCompare(String(b.fechaEvento || "")));

      let abonoTotalNative = 0;
      let abonoTotalDOP = 0;
      let asigLiquidadora = null;

      for (const a of pendientes) {
        const montoNative = d.esUSD
          ? Number(a.montoOriginal) || 0
          : Number(a.montoDOP ?? a.montoOriginal) || 0;
        const montoDOP = d.esUSD
          ? Number(a.montoDOP) || montoNative * (Number(tipoCambio) || 1)
          : montoNative;
        abonoTotalNative += montoNative;
        abonoTotalDOP += montoDOP;
        if (!asigLiquidadora && saldoNative > 0 && abonoTotalNative >= saldoNative - 0.01) {
          asigLiquidadora = a;
        }
      }

      const saldoProyectadoNative = Math.max(saldoNative - abonoTotalNative, 0);
      const abonoEfectivoDOP = Math.min(abonoTotalDOP, d.saldo);
      const saldoProyectadoDOP = Math.max(d.saldo - abonoEfectivoDOP, 0);
      const tieneAbono = abonoTotalNative > 0;
      const seraSaldada = tieneAbono && saldoProyectadoNative <= 0.01;
      const porcentajeCubierto =
        saldoNative > 0 ? Math.min(Math.round((abonoTotalNative / saldoNative) * 100), 100) : 0;

      const asigRef = asigLiquidadora || pendientes[0] || null;
      const evRef = asigRef ? eventosPorKey[asigRef.eventoKey] || null : null;
      const eventoTitulo =
        evRef?.titulo || asigRef?.eventoTitulo || asigRef?.eventoTipo || "Ingreso futuro";
      const eventoTituloCorto =
        evRef?.tipo === "Doble Sueldo"
          ? "Doble Sueldo"
          : evRef?.tipo === "Bonificación"
          ? "Bonificación"
          : evRef?.tipo || asigRef?.eventoTipo || eventoTitulo;
      const fechaEtiqueta =
        evRef?.fechaEtiqueta || formatearFechaCortaStr(asigRef?.fechaEvento) || "Fecha programada";

      const plan = {
        asignaciones: pendientes,
        saldoNative,
        abonoTotalNative,
        abonoTotalDOP,
        abonoEfectivoDOP,
        saldoProyectadoNative,
        saldoProyectadoDOP,
        tieneAbono,
        seraSaldada,
        porcentajeCubierto,
        eventoKey: asigRef?.eventoKey || null,
        eventoTitulo,
        eventoTituloCorto,
        fechaEtiqueta,
        fechaEvento: evRef?.fecha || asigRef?.fechaEvento || "",
      };

      map[d.id] = plan;

      if (tieneAbono) {
        totalAbonadoFuturoDOP += abonoEfectivoDOP;
        if (seraSaldada) deudasSaldadas.push({ deuda: d, plan });
        else deudasAbonoParcial.push({ deuda: d, plan });

        const evKey = plan.eventoKey || plan.eventoTitulo;
        if (!porEventoMap[evKey]) {
          porEventoMap[evKey] = {
            eventoKey: plan.eventoKey,
            titulo: plan.eventoTituloCorto,
            tituloCompleto: plan.eventoTitulo,
            fechaEtiqueta: plan.fechaEtiqueta,
            fecha: plan.fechaEvento,
            saldadas: [],
            parciales: [],
            totalDOP: 0,
          };
        }
        porEventoMap[evKey].totalDOP += abonoEfectivoDOP;
        if (seraSaldada) porEventoMap[evKey].saldadas.push(d);
        else porEventoMap[evKey].parciales.push(d);
      }
    }

    const siguientePrioridadTrasFuturo = deudas.find((d) => !map[d.id]?.seraSaldada) || null;
    const totalDeudaRestanteTrasFuturos = Math.max(totales.saldoTotal - totalAbonadoFuturoDOP, 0);
    const porEvento = Object.values(porEventoMap).sort((a, b) =>
      String(a.fecha || "").localeCompare(String(b.fecha || ""))
    );

    return {
      planPorDeuda: map,
      resumenPlanFuturo: {
        deudasSaldadas,
        deudasAbonoParcial,
        totalAbonadoFuturoDOP,
        totalDeudaRestanteTrasFuturos,
        siguientePrioridadTrasFuturo,
        porEvento,
      },
    };
  }, [deudas, asignacionesExtraordinarias, eventosPorKey, tipoCambio, totales.saldoTotal]);

  const abrirPlanFuturoDeuda = (d, eventoKeyPreferido = null) => {
    const deuda = d || resumenPlanFuturo.siguientePrioridadTrasFuturo || deudas[0];
    if (!deuda) return;
    const plan = planPorDeuda[deuda.id];
    const restante = plan ? plan.saldoProyectadoNative : deuda.esUSD ? deuda.saldoOriginalUSD : deuda.saldo;
    const montoSugerido = restante > 0.01 ? restante : deuda.esUSD ? deuda.saldoOriginalUSD : deuda.saldo;
    const evFallback =
      eventoKeyPreferido ||
      plan?.eventoKey ||
      eventosExtraordinarios.find((e) => e.tipo === "Doble Sueldo")?.eventoKey ||
      eventosExtraordinarios[0]?.eventoKey ||
      null;

    setEventoFuturoFocus(evFallback);
    setPresetFuturo({
      destinoTipo: deuda.tipo,
      destinoId: deuda.tipo === "prestamo" ? deuda.prestamoId : deuda.tarjetaId,
      moneda: deuda.esUSD ? "USD" : "DOP",
      monto: Math.round(montoSugerido * 100) / 100,
      notas: `Liquidación según ${metodo === "bola" ? "Bola de nieve" : "Avalancha"}`,
    });
    setModalFuturoAbierto(true);
  };

  return (
    <div>
      {/* Alerta de confirmación de pago exitoso */}
      {alertaExito && (
        <div
          style={{
            background: "var(--sage-bg)",
            border: "1px solid var(--sage)",
            borderRadius: 10,
            padding: "12px 16px",
            marginBottom: 16,
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "space-between",
            gap: 12,
            animation: "fadeIn 0.25s ease",
          }}
        >
          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
            <CheckCircle2 size={22} style={{ color: "var(--sage)", flexShrink: 0 }} />
            <div>
              <div style={{ fontSize: 13.5, fontWeight: 700, color: "var(--sage)" }}>
                {alertaExito.titulo}
              </div>
              <div style={{ fontSize: 12, color: "var(--ink)", marginTop: 2 }}>
                {alertaExito.detalle}
              </div>
            </div>
          </div>
          <button
            onClick={() => setAlertaExito(null)}
            style={{
              background: "transparent",
              border: "none",
              color: "var(--ink-soft)",
              cursor: "pointer",
              padding: 4,
              display: "flex",
            }}
            title="Cerrar aviso"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {deudas.length === 0 ? (
        <div style={{ textAlign: "center", padding: "2.5rem 1rem", color: "var(--ink-soft)", fontSize: 13 }}>
          🎉 ¡Felicidades! No tienes deudas activas registradas (todos tus préstamos están pagados y tus tarjetas al día).
        </div>
      ) : (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10, marginBottom: 16 }}>
            <AppTooltip as="div" fullWidth title="Deuda total" content="Suma del saldo pendiente actual de tus préstamos activos y tarjetas de crédito activas." placement="top">
              <div style={{ background: "var(--card)", border: "1px solid var(--line)", borderRadius: 10, padding: "10px 12px", cursor: "help" }}>
                <div className="despensa-concept-hint" style={{ fontSize: 11, color: "var(--ink-soft)", display: "inline-block" }}>Deuda total</div>
                <div className="despensa-mono" style={{ fontSize: 18, fontWeight: 700, color: "var(--stamp)" }}>{formatMoney(totales.saldoTotal)}</div>
              </div>
            </AppTooltip>
            <AppTooltip as="div" fullWidth title="Cuotas mínimas mensuales" content="Suma de las cuotas base de préstamos y los pagos mínimos mensuales exigidos por tus tarjetas." placement="top">
              <div style={{ background: "var(--card)", border: "1px solid var(--line)", borderRadius: 10, padding: "10px 12px", cursor: "help" }}>
                <div className="despensa-concept-hint" style={{ fontSize: 11, color: "var(--ink-soft)", display: "inline-block" }}>Cuotas mínimas mensuales</div>
                <div className="despensa-mono" style={{ fontSize: 18, fontWeight: 700 }}>{formatMoney(totales.cuotaTotal)}</div>
              </div>
            </AppTooltip>
            <AppTooltip as="div" fullWidth title="Deudas activas" content="Cantidad total de compromisos financieros con saldo pendiente incluidos en el plan de pago." placement="top">
              <div style={{ background: "var(--card)", border: "1px solid var(--line)", borderRadius: 10, padding: "10px 12px", cursor: "help" }}>
                <div className="despensa-concept-hint" style={{ fontSize: 11, color: "var(--ink-soft)", display: "inline-block" }}>Deudas activas</div>
                <div className="despensa-mono" style={{ fontSize: 18, fontWeight: 700 }}>{deudas.length}</div>
              </div>
            </AppTooltip>
            {/* Botón rápido para pagar deuda directamente */}
            <div
              style={{
                background: "linear-gradient(135deg, rgba(234, 154, 41, 0.08) 0%, rgba(45, 140, 110, 0.08) 100%)",
                border: "1px solid var(--amber)",
                borderRadius: 10,
                padding: "10px 12px",
                display: "flex",
                flexDirection: "column",
                justifyContent: "center",
              }}
            >
              <button
                onClick={() => abrirModalPago(deudas[0])}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                  padding: "8px 12px",
                  background: "var(--amber)",
                  color: "#18181b",
                  border: "none",
                  borderRadius: 8,
                  fontSize: 12.5,
                  fontWeight: 700,
                  cursor: "pointer",
                  width: "100%",
                  boxShadow: "0 2px 4px rgba(0,0,0,0.1)",
                }}
              >
                <DollarSign size={15} /> Pagar deuda seleccionada
              </button>
            </div>
          </div>

          <div style={{ display: "flex", gap: 6, marginBottom: 6 }}>
            <AppTooltip
              as="div"
              fullWidth
              title="Método Bola de nieve"
              content="Prioriza liquidar primero la deuda con menor saldo pendiente mientras pagas el mínimo en las demás. Te da victorias rápidas y libera flujo de efectivo pronto."
              placement="top"
            >
              <button
                onClick={() => {
                  metodoTocadoRef.current = true;
                  setMetodo("bola");
                }}
                style={{
                  width: "100%",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                  padding: "9px 8px",
                  fontSize: 13,
                  fontWeight: 500,
                  borderRadius: 8,
                  border: metodo === "bola" ? "1.5px solid var(--sage)" : "1px solid var(--line)",
                  background: metodo === "bola" ? "var(--sage-bg)" : "var(--card)",
                  color: metodo === "bola" ? "var(--sage)" : "var(--ink-soft)",
                  cursor: "pointer",
                }}
              >
                <Snowflake size={14} /> Bola de nieve
                {estrategiaActivaMetodo === "bola" && (
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      padding: "1px 6px",
                      borderRadius: 10,
                      background: "var(--sage)",
                      color: "#fff",
                    }}
                  >
                    Activa
                  </span>
                )}
              </button>
            </AppTooltip>
            <AppTooltip
              as="div"
              fullWidth
              title="Método Avalancha"
              content="Ataca primero la deuda con mayor tasa de interés (usualmente tarjetas) para reducir al máximo el costo total en intereses a lo largo del tiempo."
              placement="top"
            >
              <button
                onClick={() => {
                  metodoTocadoRef.current = true;
                  setMetodo("avalancha");
                }}
                style={{
                  width: "100%",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                  padding: "9px 8px",
                  fontSize: 13,
                  fontWeight: 500,
                  borderRadius: 8,
                  border: metodo === "avalancha" ? "1.5px solid var(--sage)" : "1px solid var(--line)",
                  background: metodo === "avalancha" ? "var(--sage-bg)" : "var(--card)",
                  color: metodo === "avalancha" ? "var(--sage)" : "var(--ink-soft)",
                  cursor: "pointer",
                }}
              >
                <Mountain size={14} /> Avalancha
                {estrategiaActivaMetodo === "avalancha" && (
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      padding: "1px 6px",
                      borderRadius: 10,
                      background: "var(--sage)",
                      color: "#fff",
                    }}
                  >
                    Activa
                  </span>
                )}
              </button>
            </AppTooltip>
          </div>

          <div style={{ fontSize: 11.5, color: "var(--ink-soft)", marginBottom: 14, lineHeight: 1.5, display: "flex", gap: 6 }}>
            <Info size={13} style={{ flexShrink: 0, marginTop: 1 }} />
            {metodo === "bola"
              ? "Bola de nieve: ordena tus deudas de menor a mayor saldo. Paga el mínimo en todas, y todo el dinero extra que puedas destínalo a la más pequeña hasta liquidarla; luego sigue con la siguiente. Genera avances rápidos y motivación."
              : "Avalancha: ordena tus deudas de mayor a menor tasa de interés anual equivalente (convierte tasas mensuales × 12 y prioriza tarjetas de crédito). Paga el mínimo en todas, y el dinero extra destínalo a la de tasa más alta primero."}
          </div>

          {metodo === "avalancha" && deudasSinPeriodoTasa.length > 0 && (
            <div
              style={{
                background: "var(--amber-bg)",
                border: "1px solid var(--amber)",
                borderRadius: 9,
                padding: "9px 12px",
                marginBottom: 14,
                fontSize: 12,
                color: "var(--ink)",
                display: "flex",
                alignItems: "center",
                gap: 8,
              }}
            >
              <AlertCircle size={15} style={{ color: "var(--amber)", flexShrink: 0 }} />
              <span>
                Falta confirmar si la tasa es mensual o anual en:{" "}
                <strong>{deudasSinPeriodoTasa.map((d) => d.nombre).join(", ")}</strong>. Se mantiene su orden actual hasta que confirmes el período en Préstamos.
              </span>
            </div>
          )}

          {/* Control de activación única + distribución automática en el presupuesto */}
          <div
            style={{
              background: "var(--card)",
              border: otraEstrategiaActiva
                ? "1px solid var(--amber)"
                : estaActivaEsteMetodo
                ? "1.5px solid var(--sage)"
                : "1px solid var(--line)",
              borderRadius: 12,
              padding: "14px 16px",
              marginBottom: 16,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginBottom: 10 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <Layers size={15} style={{ color: otraEstrategiaActiva ? "var(--amber)" : "var(--sage)" }} />
                <div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: "var(--ink)" }}>
                    Activación y distribución en presupuesto ({nombreEstrategia(metodo)})
                  </div>
                  <div style={{ fontSize: 11, color: "var(--ink-soft)" }}>
                    Solo se permite 1 estrategia activa a la vez. Al activarla, el abono prioritario se asigna a la quincena elegida.
                  </div>
                </div>
              </div>

              {distribucionPreview?.infoQ &&
                ((distribucionPreview.infoQ.regalia || 0) > 0 ||
                  (distribucionPreview.infoQ.bonificacion || 0) > 0) && (
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 5,
                      fontSize: 11,
                      fontWeight: 700,
                      padding: "3px 9px",
                      borderRadius: 8,
                      background: "var(--sage-bg)",
                      color: "var(--sage)",
                      border: "1px solid var(--sage)",
                    }}
                  >
                    <Gift size={12} />
                    {(distribucionPreview.infoQ.regalia || 0) > 0
                      ? "Incluye Doble Sueldo (cobro 15 dic)"
                      : "Incluye Bonificación"}
                  </span>
                )}
            </div>

            {otraEstrategiaActiva && (
              <div
                style={{
                  background: "var(--amber-bg)",
                  border: "1px solid var(--amber)",
                  borderRadius: 9,
                  padding: "10px 12px",
                  marginBottom: 12,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                  flexWrap: "wrap",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: "var(--ink)" }}>
                  <Lock size={15} style={{ color: "var(--amber)", flexShrink: 0 }} />
                  <span>
                    Ya tienes activa la estrategia <strong>{nombreEstrategia(estrategiaActivaMetodo)}</strong>
                    {estrategiaDeudas?.distribucionAplicada?.quincenaLabel
                      ? ` (${estrategiaDeudas.distribucionAplicada.quincenaLabel})`
                      : ""}
                    . Desactívala primero para poder activar <strong>{nombreEstrategia(metodo)}</strong>.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleDesactivar}
                  disabled={activando}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 5,
                    padding: "6px 12px",
                    borderRadius: 7,
                    border: "1px solid var(--amber)",
                    background: "var(--card)",
                    color: "var(--ink)",
                    fontSize: 11.5,
                    fontWeight: 700,
                    cursor: activando ? "not-allowed" : "pointer",
                  }}
                >
                  <RotateCcw size={12} />
                  {activando ? "Revirtiendo…" : `Desactivar ${nombreEstrategia(estrategiaActivaMetodo)}`}
                </button>
              </div>
            )}

            {/* Selector de quincena destino para cálculo y distribución */}
            <div style={{ display: "flex", gap: 8, marginBottom: 10, flexWrap: "wrap", alignItems: "center" }}>
              <span style={{ fontSize: 11.5, fontWeight: 600, color: "var(--ink-soft)" }}>
                Quincena destino en presupuesto:
              </span>
              <select
                value={periodoSeleccionado.month}
                onChange={(e) => {
                  periodoTocadoRef.current = true;
                  setPeriodoSeleccionado({ ...periodoSeleccionado, month: Number(e.target.value) });
                }}
                style={{ padding: "7px 9px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 12, background: "var(--paper)" }}
              >
                {["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"].map(
                  (nombre, i) => (
                    <option key={nombre} value={i + 1}>{nombre}</option>
                  )
                )}
              </select>
              <input
                type="number"
                value={periodoSeleccionado.year}
                onChange={(e) => {
                  periodoTocadoRef.current = true;
                  setPeriodoSeleccionado({ ...periodoSeleccionado, year: Number(e.target.value) || periodoSeleccionado.year });
                }}
                style={{ width: 76, padding: "7px 9px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 12, background: "var(--paper)" }}
              />
              <select
                value={periodoSeleccionado.quincena}
                onChange={(e) => {
                  periodoTocadoRef.current = true;
                  setPeriodoSeleccionado({ ...periodoSeleccionado, quincena: e.target.value });
                }}
                style={{ padding: "7px 9px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 12, background: "var(--paper)" }}
              >
                <option value="Q1">1ra quincena</option>
                <option value="Q2">2da quincena</option>
              </select>
            </div>

            {/* Vista previa de la distribución en el presupuesto */}
            {distribucionPreview && (
              <div
                style={{
                  background: "var(--paper)",
                  border: "1px solid var(--line-soft)",
                  borderRadius: 9,
                  padding: "10px 12px",
                  marginBottom: 12,
                }}
              >
                <div style={{ display: "flex", gap: 14, flexWrap: "wrap", fontSize: 11.5, marginBottom: distribucionPreview.modificaciones.length > 0 ? 8 : 0 }}>
                  <AppTooltip title="Ingreso de la quincena" content="Ingreso neto esperado para la quincena seleccionada (sueldo regular más extraordinarios si aplica)." placement="top">
                    <div style={{ cursor: "help" }}>
                      <span className="despensa-concept-hint" style={{ color: "var(--ink-soft)" }}>Ingreso quincena: </span>
                      <strong className="despensa-mono">{formatMoney(distribucionPreview.ingresoEsperado)}</strong>
                    </div>
                  </AppTooltip>
                  <AppTooltip title="Compromisos base" content="Suma de gastos esenciales/presupuestados fuera de deuda más las cuotas mínimas de tus deudas en esa quincena." placement="top">
                    <div style={{ cursor: "help" }}>
                      <span className="despensa-concept-hint" style={{ color: "var(--ink-soft)" }}>Compromisos base: </span>
                      <strong className="despensa-mono">{formatMoney(distribucionPreview.gastosNoDeuda + distribucionPreview.sumaBasesDeudas)}</strong>
                    </div>
                  </AppTooltip>
                  <AppTooltip
                    title="Excedente para deudas"
                    content="Dinero sobrante tras cubrir los compromisos base que la estrategia asigna como abono acelerado a tu deuda prioritaria."
                    formula="Excedente = Ingreso quincena − Compromisos base"
                    placement="top"
                  >
                    <div style={{ cursor: "help" }}>
                      <span className="despensa-concept-hint" style={{ color: "var(--ink-soft)" }}>Excedente para deudas: </span>
                      <strong className="despensa-mono" style={{ color: distribucionPreview.excedenteDisponible > 0 ? "var(--sage)" : "var(--ink)" }}>
                        {formatMoney(distribucionPreview.excedenteDisponible)}
                      </strong>
                    </div>
                  </AppTooltip>
                </div>

                {distribucionPreview.modificaciones.length > 0 ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: "var(--ink-soft)" }}>
                      {estaActivaEsteMetodo
                        ? `Distribución en ${distribucionPreview.quincenaLabel}:`
                        : `Al activar ${nombreEstrategia(metodo)} se asignará en ${distribucionPreview.quincenaLabel}:`}
                    </div>
                    {distribucionPreview.modificaciones.map((item, idx) => (
                      <div
                        key={item.deuda.id}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 8,
                          flexWrap: "wrap",
                          fontSize: 12,
                          padding: "5px 8px",
                          borderRadius: 6,
                          background: "var(--card)",
                          border: "1px solid var(--line-soft)",
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                          <span style={{ fontWeight: 700, color: idx === 0 ? "var(--amber)" : "var(--ink)" }}>
                            #{idx + 1} {item.deuda.nombre}
                          </span>
                          {item.quedaSaldada ? (
                            <span style={{ fontSize: 10.5, fontWeight: 700, color: "var(--sage)", background: "var(--sage-bg)", padding: "1px 6px", borderRadius: 6 }}>
                              Queda saldada
                            </span>
                          ) : (
                            <span style={{ fontSize: 10.5, color: "var(--blue)" }}>
                              Abona {item.porcentajeSaldo}%
                            </span>
                          )}
                        </div>
                        <div className="despensa-mono" style={{ fontSize: 12 }}>
                          <span style={{ color: "var(--ink-soft)" }}>
                            {item.base > 0 ? `Base ${formatMoney(item.base)} + ` : ""}
                            Extra {formatMoney(item.extra)} →{" "}
                          </span>
                          <strong style={{ color: "var(--sage)" }}>{formatMoney(item.montoFinalCelda)}</strong>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div style={{ fontSize: 11.5, color: "var(--ink-soft)" }}>
                    No hay excedente libre adicional en {distribucionPreview.quincenaLabel} para incrementar celdas de deuda (se mantienen los mínimos configurados).
                  </div>
                )}
              </div>
            )}

            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              {estaActivaEsteMetodo ? (
                <>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "7px 14px", fontSize: 12, fontWeight: 600, background: "var(--sage-bg)", color: "var(--sage)", borderRadius: 8 }}>
                    <Check size={13} /> Estrategia activa
                    {estrategiaDeudas?.distribucionAplicada?.quincenaLabel
                      ? ` · ${estrategiaDeudas.distribucionAplicada.quincenaLabel}`
                      : ""}
                  </div>
                  {(estrategiaDeudas?.distribucionAplicada?.year !== periodoSeleccionado.year ||
                    estrategiaDeudas?.distribucionAplicada?.month !== periodoSeleccionado.month ||
                    estrategiaDeudas?.distribucionAplicada?.quincena !== periodoSeleccionado.quincena) && (
                    <button
                      type="button"
                      onClick={handleReaplicarQuincena}
                      disabled={activando}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 5,
                        padding: "7px 12px",
                        fontSize: 12,
                        fontWeight: 600,
                        background: "var(--amber)",
                        color: "#18181b",
                        border: "none",
                        borderRadius: 8,
                        cursor: activando ? "not-allowed" : "pointer",
                      }}
                    >
                      <Layers size={13} />
                      {activando ? "Aplicando…" : `Mover distribución a ${etiquetaQuincena(periodoSeleccionado.year, periodoSeleccionado.month, periodoSeleccionado.quincena)}`}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleDesactivar}
                    disabled={activando}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 5,
                      padding: "7px 12px",
                      fontSize: 11.5,
                      background: "transparent",
                      border: "1px solid var(--line)",
                      borderRadius: 8,
                      color: "var(--ink-soft)",
                      cursor: activando ? "not-allowed" : "pointer",
                    }}
                  >
                    <Power size={12} />
                    {activando ? "Revirtiendo…" : "Desactivar y revertir"}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={handleActivar}
                  disabled={activando || otraEstrategiaActiva}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    padding: "8px 16px",
                    fontSize: 12.5,
                    fontWeight: 600,
                    background: otraEstrategiaActiva ? "var(--line)" : "var(--sage)",
                    color: otraEstrategiaActiva ? "var(--ink-soft)" : "#fff",
                    border: "none",
                    borderRadius: 8,
                    cursor: activando || otraEstrategiaActiva ? "not-allowed" : "pointer",
                    opacity: otraEstrategiaActiva ? 0.7 : 1,
                  }}
                >
                  {otraEstrategiaActiva && <Lock size={13} />}
                  {activando
                    ? "Activando y distribuyendo…"
                    : otraEstrategiaActiva
                    ? "Desactiva la estrategia actual para activar esta"
                    : "Activar esta estrategia y asignar al presupuesto"}
                </button>
              )}
            </div>
            <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginTop: 6 }}>
              Al activarla, se asigna el excedente en el orden de esta estrategia al presupuesto de la quincena seleccionada y recibirás aviso si tu deuda prioritaria queda atrasada.
            </div>
          </div>

          {disponibleExtra && (
            <div
              style={{
                background: disponibleExtra.extra > 0 ? "var(--sage-bg)" : "var(--stamp-bg)",
                border: `1px solid ${disponibleExtra.extra > 0 ? "var(--sage)" : "var(--stamp)"}`,
                borderRadius: 10,
                padding: "12px 14px",
                marginBottom: 16,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6 }}>
                <Sparkles size={14} style={{ color: disponibleExtra.extra > 0 ? "var(--sage)" : "var(--stamp)" }} />
                <span style={{ fontSize: 12.5, fontWeight: 700, color: disponibleExtra.extra > 0 ? "var(--sage)" : "var(--stamp)" }}>
                  {disponibleExtra.extra > 0 ? "Dinero extra disponible" : "No hay dinero extra"} —{" "}
                  {disponibleExtra.periodo.quincena === "Q1" ? "1ra" : "2da"} quincena de{" "}
                  {["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"][disponibleExtra.periodo.month - 1]}
                </span>
              </div>
              {disponibleExtra.extra > 0 ? (
                <div style={{ fontSize: 12.5, color: "var(--ink)", lineHeight: 1.6 }}>
                  Después de tu ingreso NETO esperado ({formatMoney(disponibleExtra.ingreso)}, ya con AFP/SFS/ISR
                  descontados donde aplica) menos tus gastos presupuestados y cuotas mínimas (
                  {formatMoney(disponibleExtra.presupuestado + disponibleExtra.minimoTarjetas)}), te quedarían{" "}
                  <strong className="despensa-mono">{formatMoney(disponibleExtra.extra)}</strong> libres.
                  {deudas[0] && (
                    <>
                      {" "}Sugerencia: destínalos a{" "}
                      <button
                        type="button"
                        onClick={() => irAModuloDeuda(deudas[0])}
                        style={{
                          background: "none",
                          border: "none",
                          padding: 0,
                          color: "inherit",
                          font: "inherit",
                          fontWeight: 700,
                          textDecoration: onOpenDeuda ? "underline" : "none",
                          textUnderlineOffset: 2,
                          cursor: onOpenDeuda ? "pointer" : "default",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 3,
                        }}
                        title={onOpenDeuda ? `Ver ${deudas[0].nombre} en ${deudas[0].tipo === "prestamo" ? "Préstamos" : "Tarjetas"}` : undefined}
                      >
                        {deudas[0].nombre}
                        {onOpenDeuda && <ExternalLink size={11} />}
                      </button>
                      , tu deuda prioritaria según este plan.
                    </>
                  )}
                </div>
              ) : (
                <div style={{ fontSize: 12.5, color: "var(--ink)", lineHeight: 1.6 }}>
                  Con tu ingreso neto esperado y tus compromisos en esta quincena, no queda margen extra para adelantar
                  deuda — con cumplir los mínimos vas bien.
                </div>
              )}
            </div>
          )}

          {pagoRapidoInfo && (
            <div
              style={{
                background: pagoRapido.activo ? "var(--amber-bg)" : "var(--card)",
                border: `1px solid ${pagoRapido.activo ? "var(--amber)" : "var(--line)"}`,
                borderRadius: 10,
                padding: "12px 14px",
                marginBottom: 16,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 8 }}>
                <Rocket size={14} style={{ color: pagoRapido.activo ? "var(--amber)" : "var(--ink-soft)" }} />
                <span style={{ fontSize: 12.5, fontWeight: 700, color: pagoRapido.activo ? "var(--amber)" : "var(--ink)" }}>
                  {pagoRapido.activo ? "Pago rápido activo" : "Pago rápido"} —{" "}
                  <button
                    type="button"
                    onClick={() => irAModuloDeuda(pagoRapidoInfo.deuda)}
                    style={{
                      background: "none",
                      border: "none",
                      padding: 0,
                      color: "inherit",
                      font: "inherit",
                      fontWeight: 700,
                      textDecoration: onOpenDeuda ? "underline" : "none",
                      textUnderlineOffset: 2,
                      cursor: onOpenDeuda ? "pointer" : "default",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                    }}
                    title={onOpenDeuda ? `Ver ${pagoRapidoInfo.deuda.nombre} en ${pagoRapidoInfo.deuda.tipo === "prestamo" ? "Préstamos" : "Tarjetas"}` : undefined}
                  >
                    {pagoRapidoInfo.deuda.nombre}
                    {onOpenDeuda && <ExternalLink size={12} />}
                  </button>
                </span>
              </div>

              {pagoRapidoInfo.extraMensual > 0 ? (
                <>
                  <div style={{ display: "flex", gap: 16, marginBottom: 10, flexWrap: "wrap" }}>
                    <div>
                      <div style={{ fontSize: 10.5, color: "var(--ink-soft)" }}>A tu ritmo actual</div>
                      <div className="despensa-mono" style={{ fontSize: 15, fontWeight: 700 }}>{pagoRapidoInfo.mesesActual} meses</div>
                    </div>
                    <div>
                      <div style={{ fontSize: 10.5, color: "var(--ink-soft)" }}>Con pago rápido (+{formatMoney(pagoRapidoInfo.extraMensual)}/mes)</div>
                      <div className="despensa-mono" style={{ fontSize: 15, fontWeight: 700, color: "var(--amber)" }}>{pagoRapidoInfo.mesesRapido} meses</div>
                    </div>
                    {pagoRapidoInfo.mesesAhorrados > 0 && (
                      <div>
                        <div style={{ fontSize: 10.5, color: "var(--ink-soft)" }}>Te ahorrarías</div>
                        <div className="despensa-mono" style={{ fontSize: 15, fontWeight: 700, color: "var(--sage)" }}>{pagoRapidoInfo.mesesAhorrados} meses</div>
                      </div>
                    )}
                  </div>
                  <div style={{ fontSize: 11.5, color: "var(--ink-soft)", marginBottom: 10, lineHeight: 1.5 }}>
                    Destina tu excedente disponible (el que ya calculamos arriba, después de tus gastos fijos y
                    cuotas mínimas) directo a esta deuda cada quincena, sin comprometer lo que necesitas para vivir.
                  </div>
                  {pagoRapido.activo && pagoRapido.deudaId === pagoRapidoInfo.deuda.id ? (
                    <button
                      onClick={() => desactivarPagoRapido()}
                      style={{ padding: "7px 14px", fontSize: 12, fontWeight: 600, background: "transparent", color: "var(--ink-soft)", border: "1px solid var(--line)", borderRadius: 8, cursor: "pointer" }}
                    >
                      Desactivar pago rápido
                    </button>
                  ) : (
                    <button
                      onClick={() => activarPagoRapido(pagoRapidoInfo.deuda.id, pagoRapidoInfo.deuda.nombre, pagoRapidoInfo.extraMensual)}
                      style={{ padding: "7px 14px", fontSize: 12, fontWeight: 700, background: "var(--amber)", color: "#18181b", border: "none", borderRadius: 8, cursor: "pointer" }}
                    >
                      🚀 Activar pago rápido
                    </button>
                  )}
                </>
              ) : (
                <div style={{ fontSize: 12.5, color: "var(--ink-soft)", lineHeight: 1.6 }}>
                  Por ahora no tienes excedente disponible para acelerar el pago sin afectar tus gastos fijos — en
                  cuanto quede margen libre, aquí verás cuánto tiempo podrías ahorrarte.
                </div>
              )}
            </div>
          )}

          {/* Proyección de liquidación con ingresos futuros según la estrategia activa */}
          {(eventosExtraordinarios.length > 0 ||
            resumenPlanFuturo.deudasSaldadas.length > 0 ||
            resumenPlanFuturo.deudasAbonoParcial.length > 0) && (
            <div
              style={{
                background:
                  resumenPlanFuturo.deudasSaldadas.length > 0
                    ? "linear-gradient(135deg, rgba(45, 140, 110, 0.08) 0%, rgba(45, 140, 110, 0.02) 100%)"
                    : "var(--card)",
                border:
                  resumenPlanFuturo.deudasSaldadas.length > 0
                    ? "1px solid var(--sage)"
                    : "1px solid var(--line)",
                borderRadius: 12,
                padding: "14px 16px",
                marginBottom: 18,
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                  flexWrap: "wrap",
                  marginBottom: 10,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <div
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 8,
                      background:
                        resumenPlanFuturo.deudasSaldadas.length > 0 ? "var(--sage-bg)" : "var(--amber-bg)",
                      color:
                        resumenPlanFuturo.deudasSaldadas.length > 0 ? "var(--sage)" : "var(--amber)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                    }}
                  >
                    <Gift size={15} />
                  </div>
                  <div>
                    <div style={{ fontSize: 13.5, fontWeight: 700, color: "var(--ink)" }}>
                      Liquidación con ingresos futuros ({metodo === "bola" ? "Bola de nieve" : "Avalancha"})
                    </div>
                    <div style={{ fontSize: 11, color: "var(--ink-soft)" }}>
                      Visualiza qué deudas quedan saldadas con tu Doble Sueldo, Bonificación u otros ingresos programados
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => abrirPlanFuturoDeuda(resumenPlanFuturo.siguientePrioridadTrasFuturo || deudas[0])}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    padding: "7px 12px",
                    borderRadius: 8,
                    border: "1px solid var(--sage)",
                    background: "var(--sage-bg)",
                    color: "var(--sage)",
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  <Gift size={13} />
                  {resumenPlanFuturo.deudasSaldadas.length > 0 || resumenPlanFuturo.deudasAbonoParcial.length > 0
                    ? "Ajustar plan futuro"
                    : "Programar liquidación"}
                </button>
              </div>

              {resumenPlanFuturo.deudasSaldadas.length > 0 || resumenPlanFuturo.deudasAbonoParcial.length > 0 ? (
                <>
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
                      gap: 8,
                      marginBottom: 10,
                    }}
                  >
                    <div
                      style={{
                        background: "var(--paper)",
                        border: "1px solid var(--line)",
                        borderRadius: 8,
                        padding: "8px 10px",
                      }}
                    >
                      <div style={{ fontSize: 10.5, color: "var(--ink-soft)" }}>Deudas que se saldan</div>
                      <div className="despensa-mono" style={{ fontSize: 15, fontWeight: 700, color: "var(--sage)" }}>
                        {resumenPlanFuturo.deudasSaldadas.length} de {deudas.length}
                      </div>
                    </div>
                    <div
                      style={{
                        background: "var(--paper)",
                        border: "1px solid var(--line)",
                        borderRadius: 8,
                        padding: "8px 10px",
                      }}
                    >
                      <div style={{ fontSize: 10.5, color: "var(--ink-soft)" }}>Deuda eliminada con extras</div>
                      <div className="despensa-mono" style={{ fontSize: 15, fontWeight: 700, color: "var(--sage)" }}>
                        {formatMoney(resumenPlanFuturo.totalAbonadoFuturoDOP)}
                      </div>
                    </div>
                    <div
                      style={{
                        background: "var(--paper)",
                        border: "1px solid var(--line)",
                        borderRadius: 8,
                        padding: "8px 10px",
                      }}
                    >
                      <div style={{ fontSize: 10.5, color: "var(--ink-soft)" }}>Deuda total tras ingresos futuros</div>
                      <div className="despensa-mono" style={{ fontSize: 15, fontWeight: 700, color: "var(--ink)" }}>
                        {formatMoney(resumenPlanFuturo.totalDeudaRestanteTrasFuturos)}
                      </div>
                    </div>
                  </div>

                  {/* Detalle por evento de ingreso futuro */}
                  <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 8 }}>
                    {resumenPlanFuturo.porEvento.map((ev) => (
                      <div
                        key={ev.eventoKey || ev.titulo}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 8,
                          flexWrap: "wrap",
                          padding: "7px 10px",
                          borderRadius: 8,
                          background: "var(--paper)",
                          border: "1px solid var(--line-soft)",
                          fontSize: 12,
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                          <span style={{ fontWeight: 700, color: "var(--ink)" }}>
                            {ev.titulo} ({ev.fechaEtiqueta}):
                          </span>
                          {ev.saldadas.length > 0 && (
                            <span style={{ color: "var(--sage)", fontWeight: 600 }}>
                              salda {ev.saldadas.map((item) => item.nombre).join(", ")}
                            </span>
                          )}
                          {ev.parciales.length > 0 && (
                            <span style={{ color: "var(--blue)" }}>
                              {ev.saldadas.length > 0 ? "· abona a " : "abona a "}
                              {ev.parciales.map((item) => item.nombre).join(", ")}
                            </span>
                          )}
                        </div>
                        <span className="despensa-mono" style={{ fontWeight: 700, color: "var(--sage)" }}>
                          -{formatMoney(ev.totalDOP)}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div style={{ fontSize: 12, color: "var(--ink)", lineHeight: 1.55 }}>
                    {resumenPlanFuturo.siguientePrioridadTrasFuturo ? (
                      resumenPlanFuturo.deudasSaldadas.length > 0 ? (
                        <>
                          Siguiendo el método{" "}
                          <strong>{metodo === "bola" ? "Bola de nieve" : "Avalancha"}</strong>, al
                          liquidar{" "}
                          <strong>
                            {resumenPlanFuturo.deudasSaldadas.map((x) => x.deuda.nombre).join(", ")}
                          </strong>{" "}
                          con tus ingresos futuros, tu siguiente prioridad{" "}
                          <ArrowRight size={12} style={{ display: "inline", verticalAlign: "middle" }} />{" "}
                          pasará a ser{" "}
                          <strong>{resumenPlanFuturo.siguientePrioridadTrasFuturo.nombre}</strong> (
                          {formatMoneyDeuda(
                            planPorDeuda[resumenPlanFuturo.siguientePrioridadTrasFuturo.id]
                              ?.saldoProyectadoNative ??
                              (resumenPlanFuturo.siguientePrioridadTrasFuturo.esUSD
                                ? resumenPlanFuturo.siguientePrioridadTrasFuturo.saldoOriginalUSD
                                : resumenPlanFuturo.siguientePrioridadTrasFuturo.saldo),
                            resumenPlanFuturo.siguientePrioridadTrasFuturo.esUSD
                          )}
                          ).
                        </>
                      ) : (
                        <>
                          Tus abonos futuros reducen la deuda en{" "}
                          <strong>{formatMoney(resumenPlanFuturo.totalAbonadoFuturoDOP)}</strong>. Si
                          quieres saldar por completo{" "}
                          <strong>{resumenPlanFuturo.siguientePrioridadTrasFuturo.nombre}</strong>,
                          completa su saldo en el planificador futuro.
                        </>
                      )
                    ) : (
                      <span style={{ color: "var(--sage)", fontWeight: 700 }}>
                        🎉 ¡Excelente! Con tus ingresos futuros programados saldarás el 100% de tus
                        deudas activas.
                      </span>
                    )}
                  </div>
                </>
              ) : (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 10,
                    flexWrap: "wrap",
                    fontSize: 12,
                    color: "var(--ink-soft)",
                    lineHeight: 1.5,
                  }}
                >
                  <div>
                    Tienes{" "}
                    <strong style={{ color: "var(--ink)" }}>
                      {eventosExtraordinarios[0]?.titulo} ({eventosExtraordinarios[0]?.fechaEtiqueta})
                    </strong>{" "}
                    por{" "}
                    <strong className="despensa-mono" style={{ color: "var(--sage)" }}>
                      {formatMoney(eventosExtraordinarios[0]?.montoExtraordinario)}
                    </strong>{" "}
                    disponible. Asigna este ingreso a{" "}
                    <strong style={{ color: "var(--ink)" }}>{deudas[0]?.nombre}</strong> para
                    proyectar aquí su liquidación según tu método.
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Lista de deudas con orden y botón para pagar cada una */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10, flexWrap: "wrap", gap: 8 }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: "var(--ink)" }}>
              Orden de deudas a liquidar ({deudas.length})
            </div>
            <button
              onClick={() => abrirModalPago(deudas[0])}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "6px 12px",
                fontSize: 12,
                fontWeight: 600,
                background: "var(--card)",
                color: "var(--amber)",
                border: "1px solid var(--amber)",
                borderRadius: 7,
                cursor: "pointer",
              }}
            >
              <CreditCard size={13} /> Elegir deuda y pagar
            </button>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {deudas.map((d, i) => {
              const Icon = d.icon;
              const esPrioridad = i === 0;
              const tasaComp = d.tasaAnualEquivalente ?? d.tasaInteres;
              const esMayorInteres = mayorTasaInteres != null && tasaComp === mayorTasaInteres && tasaComp > 0;
              const destinoModuloLabel = d.tipo === "prestamo" ? "Préstamos" : "Tarjetas";
              const plan = planPorDeuda[d.id];
              const celdaDistribuida =
                estrategiaDeudas?.activo && Array.isArray(estrategiaDeudas?.distribucionAplicada?.celdas)
                  ? estrategiaDeudas.distribucionAplicada.celdas.find((c) => {
                      const targetId = d.tipo === "tarjeta" ? d.tarjetaId : d.prestamoId;
                      const moneda = d.tipo === "tarjeta" ? (d.esUSD ? "USD" : "RD") : null;
                      return c.tipo === d.tipo && c.id === targetId && (c.moneda || null) === moneda;
                    })
                  : null;
              const esSiguienteFoco =
                !plan?.seraSaldada &&
                resumenPlanFuturo.deudasSaldadas.length > 0 &&
                resumenPlanFuturo.siguientePrioridadTrasFuturo?.id === d.id;
              return (
                <div
                  key={d.id}
                  role={onOpenDeuda ? "button" : undefined}
                  tabIndex={onOpenDeuda ? 0 : undefined}
                  onClick={() => irAModuloDeuda(d)}
                  onKeyDown={(e) => {
                    if (onOpenDeuda && (e.key === "Enter" || e.key === " ")) {
                      e.preventDefault();
                      irAModuloDeuda(d);
                    }
                  }}
                  title={onOpenDeuda ? `Clic para abrir ${d.nombre} en ${destinoModuloLabel}` : undefined}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 12,
                    background: plan?.seraSaldada
                      ? "linear-gradient(135deg, rgba(45, 140, 110, 0.06) 0%, var(--card) 100%)"
                      : "var(--card)",
                    border: plan?.seraSaldada
                      ? "1.5px solid var(--sage)"
                      : esPrioridad
                      ? "2px solid var(--amber)"
                      : esSiguienteFoco
                      ? "1.5px solid var(--amber)"
                      : "1px solid var(--line)",
                    borderRadius: 10,
                    padding: "12px 14px",
                    flexWrap: "wrap",
                    cursor: onOpenDeuda ? "pointer" : "default",
                    transition: "transform 0.12s ease, box-shadow 0.15s ease, border-color 0.15s ease",
                  }}
                  onMouseEnter={(e) => {
                    if (!onOpenDeuda) return;
                    e.currentTarget.style.boxShadow = "0 4px 12px rgba(0,0,0,0.08)";
                    if (!esPrioridad && !plan?.seraSaldada) e.currentTarget.style.borderColor = "var(--sage)";
                  }}
                  onMouseLeave={(e) => {
                    if (!onOpenDeuda) return;
                    e.currentTarget.style.boxShadow = "none";
                    if (!esPrioridad && !plan?.seraSaldada) {
                      e.currentTarget.style.borderColor = esSiguienteFoco ? "var(--amber)" : "var(--line)";
                    }
                  }}
                >
                  <div
                    className="despensa-mono"
                    style={{
                      width: 26,
                      height: 26,
                      borderRadius: "50%",
                      background: plan?.seraSaldada
                        ? "var(--sage)"
                        : esPrioridad
                        ? "var(--amber)"
                        : "var(--line-soft)",
                      color: plan?.seraSaldada ? "#fff" : esPrioridad ? "#18181b" : "var(--ink-soft)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: 12,
                      fontWeight: 700,
                      flexShrink: 0,
                    }}
                  >
                    {plan?.seraSaldada ? <Check size={13} /> : i + 1}
                  </div>
                  <Icon size={16} style={{ color: "var(--ink-soft)", flexShrink: 0 }} />
                  <div style={{ flex: 1, minWidth: 180 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                      <span style={{ fontSize: 13.5, fontWeight: 500, display: "inline-flex", alignItems: "center", gap: 4 }}>
                        {d.nombre}
                        {onOpenDeuda && (
                          <ExternalLink size={12} style={{ color: "var(--ink-soft)", opacity: 0.75 }} />
                        )}
                      </span>
                      {esPrioridad && (
                        <span
                          className="despensa-tab-font"
                          style={{ fontSize: 10, fontWeight: 600, padding: "1px 8px", borderRadius: 20, background: "var(--amber-bg)", color: "var(--amber)" }}
                        >
                          Prioridad
                        </span>
                      )}
                      {esSiguienteFoco && !esPrioridad && (
                        <span
                          className="despensa-tab-font"
                          style={{ fontSize: 10, fontWeight: 600, padding: "1px 8px", borderRadius: 20, background: "var(--amber-bg)", color: "var(--amber)" }}
                        >
                          Siguiente foco tras liquidaciones
                        </span>
                      )}
                      {celdaDistribuida && (
                        <span
                          className="despensa-tab-font"
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                            fontSize: 10,
                            fontWeight: 700,
                            padding: "2px 8px",
                            borderRadius: 20,
                            background: "var(--sage-bg)",
                            color: "var(--sage)",
                            border: "1px solid var(--sage)",
                          }}
                          title={`Asignado en presupuesto de ${estrategiaDeudas.distribucionAplicada.quincenaLabel}`}
                        >
                          <Layers size={10} /> En presupuesto ({estrategiaDeudas.distribucionAplicada.quincenaLabel}): {formatMoney(celdaDistribuida.montoFinalCelda)}
                        </span>
                      )}
                      {plan?.seraSaldada && (
                        <span
                          className="despensa-tab-font"
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                            fontSize: 10,
                            fontWeight: 700,
                            padding: "2px 8px",
                            borderRadius: 20,
                            background: "var(--sage-bg)",
                            color: "var(--sage)",
                            border: "1px solid var(--sage)",
                          }}
                          title={`Programada para saldarse con ${plan.eventoTitulo} (${plan.fechaEtiqueta})`}
                        >
                          <Gift size={10} /> Se salda con {plan.eventoTituloCorto} · {plan.fechaEtiqueta}
                        </span>
                      )}
                      {plan?.tieneAbono && !plan?.seraSaldada && (
                        <span
                          className="despensa-tab-font"
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                            fontSize: 10,
                            fontWeight: 600,
                            padding: "2px 8px",
                            borderRadius: 20,
                            background: "var(--blue-bg)",
                            color: "var(--blue)",
                          }}
                          title={`Abono futuro programado de ${formatMoneyDeuda(plan.abonoTotalNative, d.esUSD)} (${plan.porcentajeCubierto}%)`}
                        >
                          <Gift size={10} /> Abono {plan.porcentajeCubierto}% · {plan.eventoTituloCorto} ({plan.fechaEtiqueta})
                        </span>
                      )}
                      {d.esUSD && (
                        <AppTooltip title="Deuda en dólares (US$)" content="Esta deuda está denominada en dólares estadounidenses; para cálculos globales se convierte usando la tasa de cambio vigente." placement="top">
                          <span
                            className="despensa-tab-font"
                            style={{ fontSize: 10, fontWeight: 600, padding: "1px 8px", borderRadius: 20, background: "var(--blue-bg)", color: "var(--blue)", cursor: "help" }}
                          >
                            Consumo en USD
                          </span>
                        </AppTooltip>
                      )}
                      {esMayorInteres && (
                        <AppTooltip title="Mayor tasa de interés" content="Tiene la tasa de interés más alta entre todas tus deudas activas; es la que más te cuesta mantener en el tiempo." placement="top">
                          <span
                            className="despensa-tab-font"
                            style={{ fontSize: 10, fontWeight: 600, padding: "1px 8px", borderRadius: 20, background: "var(--stamp-bg)", color: "var(--stamp)", cursor: "help" }}
                          >
                            ⚠ Mayor interés
                          </span>
                        </AppTooltip>
                      )}
                      {d.faltaConfirmarPeriodoTasa && (
                        <span
                          className="despensa-tab-font"
                          style={{ fontSize: 10, fontWeight: 600, padding: "1px 8px", borderRadius: 20, background: "var(--amber-bg)", color: "var(--amber)" }}
                        >
                          Falta confirmar período de tasa
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: 11, color: "var(--ink-soft)", marginTop: 2 }}>
                      {d.subtitulo}
                      {d.tasaInteres != null &&
                        (d.tasaPeriodo === "mensual"
                          ? ` · ${d.tasaInteres}% mensual (${Math.round(d.tasaInteres * 12 * 100) / 100}% anual eq.)`
                          : d.tasaPeriodo === "anual"
                            ? ` · ${d.tasaInteres}% anual`
                            : ` · ${d.tasaInteres}% (período sin confirmar)`)}
                      {d.cuotaMinima != null && ` · mín. ${d.esUSD ? "US$" + d.cuotaMinima.toLocaleString("es", { minimumFractionDigits: 2 }) : formatMoney(d.cuotaMinima)}`}
                      {onOpenDeuda && ` · Ir a ${destinoModuloLabel}`}
                    </div>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: 10, marginLeft: "auto", flexShrink: 0, flexWrap: "wrap", justifyContent: "flex-end" }}>
                    <div style={{ textAlign: "right" }}>
                      <div
                        className="despensa-mono"
                        style={{
                          fontSize: 15,
                          fontWeight: 700,
                          color: plan?.seraSaldada
                            ? "var(--ink-soft)"
                            : esPrioridad
                            ? "var(--amber)"
                            : "var(--ink)",
                          textDecoration: plan?.seraSaldada ? "line-through" : "none",
                        }}
                      >
                        {d.esUSD ? "US$" + d.saldoOriginalUSD.toLocaleString("es", { minimumFractionDigits: 2 }) : formatMoney(d.saldo)}
                      </div>
                      {d.esUSD && !plan?.tieneAbono && (
                        <div className="despensa-mono" style={{ fontSize: 10.5, color: "var(--ink-soft)" }}>
                          ≈ {formatMoney(d.saldo)}
                        </div>
                      )}
                      {plan?.tieneAbono && (
                        <div
                          className="despensa-mono"
                          style={{
                            fontSize: 10.5,
                            fontWeight: 700,
                            color: plan.seraSaldada ? "var(--sage)" : "var(--blue)",
                          }}
                        >
                          {plan.seraSaldada
                            ? `Tras ${plan.eventoTituloCorto}: $0.00 SALDADA`
                            : `Tras abono: ${formatMoneyDeuda(plan.saldoProyectadoNative, d.esUSD)}`}
                        </div>
                      )}
                    </div>

                    {eventosExtraordinarios.length > 0 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          abrirPlanFuturoDeuda(d, plan?.eventoKey || null);
                        }}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 4,
                          padding: "7px 10px",
                          borderRadius: 7,
                          border: "1px solid var(--sage)",
                          background: plan?.tieneAbono ? "var(--sage-bg)" : "var(--paper)",
                          color: "var(--sage)",
                          fontSize: 11.5,
                          fontWeight: 600,
                          cursor: "pointer",
                          whiteSpace: "nowrap",
                        }}
                        title={`Asignar ingreso futuro (ej. Doble Sueldo) a ${d.nombre}`}
                      >
                        <Gift size={12} /> {plan?.tieneAbono ? "Editar plan" : "Plan futuro"}
                      </button>
                    )}

                    {/* Botón directo para pagar esta deuda */}
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        abrirModalPago(d);
                      }}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 5,
                        padding: "7px 12px",
                        borderRadius: 7,
                        border: "1px solid " + (esPrioridad ? "var(--amber)" : "var(--line)"),
                        background: esPrioridad ? "var(--amber)" : "var(--paper)",
                        color: esPrioridad ? "#18181b" : "var(--ink)",
                        fontSize: 12,
                        fontWeight: 700,
                        cursor: "pointer",
                        whiteSpace: "nowrap",
                        boxShadow: esPrioridad ? "0 2px 4px rgba(234, 154, 41, 0.25)" : "none",
                      }}
                      title={`Pagar completa o abonar a ${d.nombre}`}
                    >
                      <CheckCircle2 size={13} /> Pagar completa
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {tarjetasSinSaldo.length > 0 && (
        <div style={{ fontSize: 11.5, color: "var(--ink-soft)", marginTop: 16, lineHeight: 1.5 }}>
          Nota: {tarjetasSinSaldo.map((t) => t.nombre).join(", ")} no {tarjetasSinSaldo.length === 1 ? "tiene" : "tienen"} un
          "Saldo actual" configurado en Tarjetas, así que no {tarjetasSinSaldo.length === 1 ? "aparece" : "aparecen"} aquí.
        </div>
      )}

      <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginTop: 12, lineHeight: 1.5, borderTop: "1px solid var(--line-soft)", paddingTop: 10 }}>
        Esto es información general basada en dos métodos conocidos de pago de deudas, no un consejo financiero
        personalizado. Ajusta según tu propia situación.
      </div>

      {/* MODAL PARA REALIZAR PAGO Y LIQUIDAR DEUDA COMPLETA */}
      {modalPagoAbierto && deudaActivaParaModal && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0, 0, 0, 0.55)",
            backdropFilter: "blur(3px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 9999,
            padding: 16,
          }}
          onClick={() => !procesandoPago && setModalPagoAbierto(false)}
        >
          <div
            style={{
              background: "var(--card)",
              borderRadius: 14,
              width: "100%",
              maxWidth: 520,
              maxHeight: "92vh",
              overflowY: "auto",
              boxShadow: "0 20px 25px -5px rgba(0, 0, 0, 0.3)",
              border: "1px solid var(--line)",
              padding: "20px 24px",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header del modal */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <div
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: 8,
                    background: "var(--amber-bg)",
                    color: "var(--amber)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <DollarSign size={18} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: "var(--ink)" }}>
                    Pagar Deuda
                  </h3>
                  <div style={{ fontSize: 11.5, color: "var(--ink-soft)" }}>
                    Estrategia de Pago y Liquidación
                  </div>
                </div>
              </div>
              <button
                onClick={() => setModalPagoAbierto(false)}
                disabled={procesandoPago}
                style={{
                  background: "transparent",
                  border: "none",
                  color: "var(--ink-soft)",
                  cursor: "pointer",
                  padding: 4,
                }}
              >
                <X size={18} />
              </button>
            </div>

            {errorPago && (
              <div
                style={{
                  background: "var(--stamp-bg)",
                  border: "1px solid var(--stamp)",
                  color: "var(--stamp)",
                  borderRadius: 8,
                  padding: "9px 12px",
                  fontSize: 12,
                  marginBottom: 14,
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <AlertCircle size={15} style={{ flexShrink: 0 }} />
                <span>{errorPago}</span>
              </div>
            )}

            {/* Selector de Deuda */}
            <div style={{ marginBottom: 14 }}>
              <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--ink-soft)", marginBottom: 5 }}>
                Selecciona la deuda a pagar
              </label>
              <select
                value={deudaSeleccionadaId}
                onChange={(e) => handleSeleccionarDeuda(e.target.value)}
                disabled={procesandoPago}
                style={{
                  width: "100%",
                  padding: "9px 12px",
                  border: "1px solid var(--line)",
                  borderRadius: 8,
                  fontSize: 13,
                  background: "var(--paper)",
                  color: "var(--ink)",
                }}
              >
                {deudas.map((d, index) => (
                  <option key={d.id} value={d.id}>
                    {index + 1}. {d.nombre} ({d.subtitulo}) — Saldo:{" "}
                    {d.esUSD
                      ? `US$${d.saldoOriginalUSD.toLocaleString("es", { minimumFractionDigits: 2 })}`
                      : formatMoney(d.saldo)}
                  </option>
                ))}
              </select>
            </div>

            {/* Ficha Resumen de la Deuda Seleccionada */}
            <div
              style={{
                background: "var(--paper)",
                border: "1px solid var(--line)",
                borderRadius: 10,
                padding: "12px 14px",
                marginBottom: 16,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  {deudaActivaParaModal.tipo === "prestamo" ? (
                    <Landmark size={15} style={{ color: "var(--ink-soft)" }} />
                  ) : (
                    <CreditCard size={15} style={{ color: "var(--ink-soft)" }} />
                  )}
                  <span style={{ fontSize: 13, fontWeight: 600, color: "var(--ink)" }}>
                    {deudaActivaParaModal.nombre}
                  </span>
                  <span
                    style={{
                      fontSize: 10.5,
                      fontWeight: 600,
                      padding: "2px 7px",
                      borderRadius: 12,
                      background:
                        deudaActivaParaModal.tipo === "prestamo" ? "var(--sage-bg)" : "var(--blue-bg)",
                      color:
                        deudaActivaParaModal.tipo === "prestamo" ? "var(--sage)" : "var(--blue)",
                    }}
                  >
                    {deudaActivaParaModal.tipo === "prestamo"
                      ? (esMicrocreditoPrestamo(deudaActivaParaModal.prestamoObj) ? "Microcrédito" : "Préstamo")
                      : "Tarjeta de Crédito"}
                  </span>
                </div>
                <div className="despensa-mono" style={{ fontSize: 14, fontWeight: 700, color: "var(--stamp)" }}>
                  {deudaActivaParaModal.esUSD
                    ? `US$${deudaActivaParaModal.saldoOriginalUSD.toLocaleString("es", { minimumFractionDigits: 2 })}`
                    : formatMoney(deudaActivaParaModal.saldo)}
                </div>
              </div>
              <div style={{ fontSize: 11.5, color: "var(--ink-soft)" }}>
                Entidad: <strong>{deudaActivaParaModal.subtitulo}</strong>
                {deudaActivaParaModal.tasaInteres != null && ` · Tasa: ${deudaActivaParaModal.tasaInteres}%`}
                {deudaActivaParaModal.cuotaMinima != null && (
                  <>
                    {" "}· Pago mín:{" "}
                    <strong>
                      {deudaActivaParaModal.esUSD
                        ? `US$${deudaActivaParaModal.cuotaMinima.toLocaleString("es", { minimumFractionDigits: 2 })}`
                        : formatMoney(deudaActivaParaModal.cuotaMinima)}
                    </strong>
                  </>
                )}
              </div>
            </div>

            {/* Selector de Modo de Pago (Completo / Parcial) */}
            <div style={{ marginBottom: 14 }}>
              <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--ink-soft)", marginBottom: 6 }}>
                Modalidad de pago
              </label>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                <button
                  type="button"
                  onClick={() => handleCambiarModoPago("completo")}
                  style={{
                    padding: "9px 10px",
                    borderRadius: 8,
                    border: "1px solid " + (tipoPagoModo === "completo" ? "var(--amber)" : "var(--line)"),
                    background: tipoPagoModo === "completo" ? "var(--amber-bg)" : "var(--paper)",
                    color: tipoPagoModo === "completo" ? "var(--amber)" : "var(--ink)",
                    fontSize: 12.5,
                    fontWeight: 600,
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                  }}
                >
                  <CheckCircle2 size={14} /> Pagar completa (Liquidación)
                </button>
                <button
                  type="button"
                  onClick={() => handleCambiarModoPago("parcial")}
                  style={{
                    padding: "9px 10px",
                    borderRadius: 8,
                    border: "1px solid " + (tipoPagoModo === "parcial" ? "var(--sage)" : "var(--line)"),
                    background: tipoPagoModo === "parcial" ? "var(--sage-bg)" : "var(--paper)",
                    color: tipoPagoModo === "parcial" ? "var(--sage)" : "var(--ink)",
                    fontSize: 12.5,
                    fontWeight: 600,
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                  }}
                >
                  <DollarSign size={14} /> Abono o pago parcial
                </button>
              </div>
            </div>

            {/* Input de Monto */}
            <div style={{ marginBottom: 14 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 5 }}>
                <label style={{ fontSize: 12, fontWeight: 600, color: "var(--ink-soft)" }}>
                  Monto a pagar ({deudaActivaParaModal.esUSD ? "USD" : "RD$"})
                </label>
                <button
                  type="button"
                  onClick={() => {
                    const montoTotal = deudaActivaParaModal.esUSD
                      ? deudaActivaParaModal.saldoOriginalUSD
                      : deudaActivaParaModal.saldo;
                    setMontoPago(String(montoTotal));
                    setTipoPagoModo("completo");
                  }}
                  style={{
                    background: "transparent",
                    border: "none",
                    color: "var(--amber)",
                    fontSize: 11.5,
                    fontWeight: 600,
                    cursor: "pointer",
                    padding: 0,
                  }}
                >
                  Llenar saldo total (
                  {deudaActivaParaModal.esUSD
                    ? `US$${deudaActivaParaModal.saldoOriginalUSD.toLocaleString("es", { minimumFractionDigits: 2 })}`
                    : formatMoney(deudaActivaParaModal.saldo)}
                  )
                </button>
              </div>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={montoPago}
                onChange={(e) => setMontoPago(e.target.value)}
                disabled={procesandoPago}
                placeholder="0.00"
                style={{
                  width: "100%",
                  padding: "9px 12px",
                  border: "1px solid var(--line)",
                  borderRadius: 8,
                  fontSize: 15,
                  fontWeight: 600,
                  background: "var(--paper)",
                  color: "var(--ink)",
                }}
              />
            </div>

            {/* Fecha y Método de Pago */}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 14 }}>
              <div>
                <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--ink-soft)", marginBottom: 5 }}>
                  Fecha de pago
                </label>
                <input
                  type="date"
                  value={fechaPago}
                  onChange={(e) => setFechaPago(e.target.value)}
                  disabled={procesandoPago}
                  style={{
                    width: "100%",
                    padding: "8px 10px",
                    border: "1px solid var(--line)",
                    borderRadius: 8,
                    fontSize: 12.5,
                    background: "var(--paper)",
                    color: "var(--ink)",
                  }}
                />
              </div>
              <div>
                <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--ink-soft)", marginBottom: 5 }}>
                  Método de pago
                </label>
                <select
                  value={metodoPago}
                  onChange={(e) => setMetodoPago(e.target.value)}
                  disabled={procesandoPago}
                  style={{
                    width: "100%",
                    padding: "8px 10px",
                    border: "1px solid var(--line)",
                    borderRadius: 8,
                    fontSize: 12.5,
                    background: "var(--paper)",
                    color: "var(--ink)",
                  }}
                >
                  <option value="Transferencia">Transferencia</option>
                  <option value="Efectivo">Efectivo</option>
                  <option value="Débito">Tarjeta de débito</option>
                  <option value="Otro">Otro</option>
                </select>
              </div>
            </div>

            {/* Cuenta de Origen (obligatorio si hay cuentas registradas) */}
            {cuentas && cuentas.length > 0 && (
              <div style={{ marginBottom: 14 }}>
                <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--ink)", marginBottom: 5 }}>
                  Cuenta desde donde vienen los fondos *
                </label>
                <select
                  value={cuentaId}
                  onChange={(e) => {
                    const val = e.target.value;
                    setCuentaId(val);
                    setErrorPago(null);
                    if (val === "__SIN_CUENTA__") {
                      setMetodoPago("Efectivo");
                    } else if (val && metodoPago === "Efectivo") {
                      setMetodoPago("Transferencia");
                    }
                  }}
                  disabled={procesandoPago}
                  style={{
                    width: "100%",
                    padding: "8px 10px",
                    border: `1px solid ${!cuentaId ? "var(--amber)" : "var(--line)"}`,
                    borderRadius: 8,
                    fontSize: 12.5,
                    background: "var(--paper)",
                    color: "var(--ink)",
                  }}
                >
                  <option value="">— Selecciona la cuenta de origen —</option>
                  {evaluacionCuentasModal.cuentas.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre} ({c.entidadName || "Banco"}) — Disp: {formatMoney(c.saldoDisponible)} {c.suficiente ? "✓ Cubre" : `(Faltan ${formatMoney(c.faltante)})`}
                    </option>
                  ))}
                  <option value="__SIN_CUENTA__">Efectivo / Sin descontar de mis cuentas</option>
                </select>
                {cuentaOrigenSeleccionadaModal && (
                  <div
                    style={{
                      fontSize: 11.5,
                      marginTop: 5,
                      fontWeight: 500,
                      color: cuentaOrigenSeleccionadaModal.suficiente ? "var(--sage)" : "var(--stamp)",
                    }}
                  >
                    {cuentaOrigenSeleccionadaModal.suficiente
                      ? `Disponible: ${formatMoney(cuentaOrigenSeleccionadaModal.saldoDisponible)}${(parseFloat(montoPago) || 0) > 0 ? ` → Quedará en ${formatMoney(cuentaOrigenSeleccionadaModal.saldoDisponible - (parseFloat(montoPago) || 0))}` : ""}`
                      : `Saldo insuficiente en ${cuentaOrigenSeleccionadaModal.nombre}: solo tienes ${formatMoney(cuentaOrigenSeleccionadaModal.saldoDisponible)} disponibles.`}
                  </div>
                )}
              </div>
            )}

            {/* Descripción */}
            <div style={{ marginBottom: 16 }}>
              <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--ink-soft)", marginBottom: 5 }}>
                Descripción del movimiento
              </label>
              <input
                type="text"
                value={descripcionPago}
                onChange={(e) => setDescripcionPago(e.target.value)}
                disabled={procesandoPago}
                placeholder="Descripción para tu historial de movimientos"
                style={{
                  width: "100%",
                  padding: "8px 10px",
                  border: "1px solid var(--line)",
                  borderRadius: 8,
                  fontSize: 12.5,
                  background: "var(--paper)",
                  color: "var(--ink)",
                }}
              />
            </div>

            {/* Mensaje Informativo de Consecuencia del Pago */}
            <div
              style={{
                background: "var(--paper)",
                border: "1px solid var(--line)",
                borderRadius: 8,
                padding: "10px 12px",
                fontSize: 11.5,
                color: "var(--ink-soft)",
                lineHeight: 1.5,
                marginBottom: 18,
              }}
            >
              {deudaActivaParaModal.tipo === "prestamo" ? (
                <>
                  ✅ <strong>Consecuencias:</strong> Se registrará automáticamente en tu historial de{" "}
                  <strong>Movimientos</strong> bajo la categoría <em>"Pago de préstamo"</em>.
                  {tipoPagoModo === "completo" ||
                  parseFloat(montoPago) >= deudaActivaParaModal.saldo ? (
                    <>
                      {" "}Y el estado de <strong>{tituloPrestamo(deudaActivaParaModal.prestamoObj)}</strong> pasará
                      a <strong>PAGADO</strong>, liberándote de esta obligación.
                    </>
                  ) : (
                    <>
                      {" "}Se actualizará el saldo pendiente y el préstamo continuará activo con la deuda reducida.
                    </>
                  )}
                </>
              ) : (
                <>
                  ✅ <strong>Consecuencias:</strong> Se registrará automáticamente en tu historial de{" "}
                  <strong>Movimientos</strong> bajo la categoría <em>"Pago de tarjeta"</em>.
                  {tipoPagoModo === "completo" ||
                  parseFloat(montoPago) >=
                    (deudaActivaParaModal.esUSD
                      ? deudaActivaParaModal.saldoOriginalUSD
                      : deudaActivaParaModal.saldo) ? (
                    <>
                      {" "}El saldo de la <strong>{deudaActivaParaModal.nombre}</strong> se actualizará a{" "}
                      <strong>$0.00</strong> (completamente saldada) y los consumos pendientes quedarán cubiertos.
                    </>
                  ) : (
                    <>
                      {" "}El saldo de la tarjeta se reducirá por el monto pagado.
                    </>
                  )}
                </>
              )}
            </div>

            {/* Botones de Acción */}
            {(() => {
              const sinCuenta = (cuentas || []).length > 0 && !cuentaId;
              const saldoInsuf = !!(
                cuentaOrigenSeleccionadaModal &&
                (parseFloat(montoPago) || 0) > 0 &&
                !cuentaOrigenSeleccionadaModal.suficiente
              );
              const deshabilitado = procesandoPago || sinCuenta || saldoInsuf;
              return (
                <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
                  <button
                    type="button"
                    onClick={() => setModalPagoAbierto(false)}
                    disabled={procesandoPago}
                    style={{
                      padding: "9px 16px",
                      border: "1px solid var(--line)",
                      borderRadius: 8,
                      background: "var(--paper)",
                      color: "var(--ink)",
                      fontSize: 12.5,
                      fontWeight: 500,
                      cursor: "pointer",
                    }}
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmarPago}
                    disabled={deshabilitado}
                    style={{
                      padding: "9px 20px",
                      border: "none",
                      borderRadius: 8,
                      background: deshabilitado ? "var(--line)" : "var(--amber)",
                      color: deshabilitado ? "var(--ink-soft)" : "#18181b",
                      fontSize: 12.5,
                      fontWeight: 700,
                      cursor: deshabilitado ? "not-allowed" : "pointer",
                      display: "flex",
                      alignItems: "center",
                      gap: 6,
                      boxShadow: deshabilitado ? "none" : "0 2px 4px rgba(234, 154, 41, 0.3)",
                      opacity: deshabilitado ? 0.75 : 1,
                    }}
                  >
                    {procesandoPago ? (
                      "Procesando pago…"
                    ) : (
                      <>
                        <CheckCircle2 size={15} /> Confirmar y pagar
                      </>
                    )}
                  </button>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* MODAL PARA PLANIFICAR LIQUIDACIÓN O ABONO DE DEUDA CON INGRESO FUTURO */}
      <ModalSegmentadorExtraordinario
        isOpen={modalFuturoAbierto}
        onClose={() => setModalFuturoAbierto(false)}
        year={targetYear}
        fuentesIngreso={fuentesIngreso}
        ingresosPuntuales={ingresosPuntuales}
        vacaciones={vacaciones}
        diasCobro={diasCobro}
        tarjetas={tarjetas}
        prestamos={prestamos}
        cuentas={cuentas}
        categoriasGasto={categoriasGasto}
        movimientos={movimientos}
        tipoCambio={tipoCambio}
        asignacionesExtraordinarias={asignacionesExtraordinarias}
        presupuesto={presupuesto}
        destinoPreset={presetFuturo}
        eventoKeyInicial={eventoFuturoFocus}
      />
    </div>
  );
}

