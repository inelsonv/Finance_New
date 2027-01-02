import { esPagoDeTarjeta } from "../lib/tarjetaBalance";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Bell, Landmark, CreditCard, Ticket, AlertCircle, CheckCircle2, Clock, Package, MessageCircle, Settings, Mail, Calendar, Wallet, Shield, Gift, Gauge, TrendingUp, TrendingDown as TrendingDownIcon, Flame, ListTodo, Lightbulb, BookOpen, FileText, Pill, Zap, Plus, Receipt, Stethoscope, Scale, Fuel } from "lucide-react";
import ModalPresupuestarServicio from "./ModalPresupuestarServicio.jsx";
import ModalResumenGastosNoPresupuestados from "./ModalResumenGastosNoPresupuestados.jsx";
import ModalAprobarPedidoFarmacia from "./ModalAprobarPedidoFarmacia.jsx";
import ModalReportarIngresoQuincena from "./ModalReportarIngresoQuincena.jsx";
import { obtenerGastosNoPresupuestados } from "../lib/gastosNoPresupuestados";
import { watchNotifConfig, saveNotifConfig } from "../lib/db";
import { periodoDeFecha } from "../lib/rachaHabito";
import { consumoPresupuesto, quincenaDeFecha } from "../lib/presupuestoConsumo";
import { GASTO_CATS_FIJO } from "../lib/categorias";
import { fechaStrEnZona, periodoActualConfigurado, rangoFechasQuincenaConfigurado, sumarDiasAFechaStr } from "../lib/quincenaConfig";
import { calcularPresupuestoIngresosAnual, MESES_NOMBRES_INGRESO } from "../lib/presupuestoIngreso";
import { esCategoriaConsumoGradual } from "../lib/generadorChecklistItems";
import { obtenerConsejoDelDia } from "../lib/consejosFinancieros";
import { obtenerAvisoLegalDelDiaRD } from "../lib/feedAgentesData";
import { ingresoMensualNeto } from "../lib/deduccionesLey";
import { fetchInflacionRD } from "../lib/inflacionRD";
import { diasRestantesProducto, unidadesRestantesProducto, formatWhatsappUrl, construirMensajePedidoFarmacia } from "../lib/inventario";
import { calcularCompromisoPrestamosEndeudamiento, esMicrocreditoPrestamo, pagadoDePrestamo, resolverCuotasPersonalizadasPendientes, tituloPrestamo } from "../lib/endeudamiento";
import { calcularSaldoPendientePrestamo } from "../lib/cuentasSaldo";
import { obtenerAgenteDeNotificacion, obtenerBadgeDeNotificacion } from "../lib/agentesConfig";
import { evaluarResumenLiquidezTarjetasHoy, normalizarConfigLiquidezTarjeta } from "../lib/liquidezTarjetaQuincena";
import { generarNotificacionesCombustible } from "../lib/combustiblePlan";
import { EFECTIVO_PRUEBA_EVENT, evaluarEfectivoQuincena, leerPruebaEfectivo } from "../lib/efectivoQuincena";
import EmpleadoAvatar from "./EmpleadoAvatar.jsx";
import { IconoCampana } from "./NavFlatIcons.jsx";

const UMBRAL_DIAS = 7;

function todayInfo() {
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() };
}

function ymPrefix(year, month) {
  return `${year}-${String(month).padStart(2, "0")}`;
}

// Días restantes hasta una fecha completa "YYYY-MM-DD" (a diferencia de
// diasHasta, que asume un día del mes recurrente).
function diasHastaFecha(fecha) {
  if (!fecha) return null;
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);
  const target = new Date(fecha + "T00:00:00");
  return Math.round((target - hoy) / 86400000);
}

function formatDateDisplay(dateStr) {
  if (!dateStr) return "";
  const [y, m, d] = dateStr.split("-");
  return `${d}/${m}/${y}`;
}

function formatMoneyNotif(n) {
  const v = Number.isFinite(n) ? n : 0;
  return "$" + v.toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const NOTIF_TIEMPOS_KEY = "smart-finance-notif-tiempos-v2";

function extraerMsTimestamp(valor) {
  if (!valor) return null;
  if (typeof valor === "number" && Number.isFinite(valor)) return valor;
  if (typeof valor?.toDate === "function") {
    const ms = valor.toDate().getTime();
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof valor?.seconds === "number") {
    return valor.seconds * 1000;
  }
  if (valor instanceof Date) {
    const ms = valor.getTime();
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof valor === "string") {
    const str = /^\d{4}-\d{2}-\d{2}$/.test(valor) ? `${valor}T00:05:00` : valor;
    const ms = new Date(str).getTime();
    return Number.isFinite(ms) ? ms : null;
  }
  return null;
}

function leerTiemposNotif() {
  try {
    const raw = JSON.parse(localStorage.getItem(NOTIF_TIEMPOS_KEY) || "{}");
    return raw && typeof raw === "object" ? raw : {};
  } catch {
    return {};
  }
}

function guardarTiemposNotif(mapa) {
  try {
    const ahora = Date.now();
    const limite = 45 * 86400000;
    const limpio = {};
    for (const [k, v] of Object.entries(mapa || {})) {
      if (typeof v === "number" && Number.isFinite(v) && ahora - v <= limite) {
        limpio[k] = v;
      }
    }
    localStorage.setItem(NOTIF_TIEMPOS_KEY, JSON.stringify(limpio));
  } catch {
    // localStorage no disponible
  }
}

export function tiempoRelativoNotificacion(timestampMs, ahoraMs = Date.now()) {
  if (!Number.isFinite(timestampMs)) return "Ahora";
  const diffSeg = Math.max(0, Math.floor((ahoraMs - timestampMs) / 1000));
  if (diffSeg < 60) return "Ahora";
  const diffMin = Math.floor(diffSeg / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHoras = Math.floor(diffMin / 60);
  if (diffHoras < 24) return `${diffHoras}h`;
  const diffDias = Math.floor(diffHoras / 24);
  if (diffDias < 7) return `${diffDias}d`;
  const diffSem = Math.floor(diffDias / 7);
  if (diffDias < 30) return `${diffSem} sem`;
  const diffMeses = Math.floor(diffDias / 30);
  return diffMeses === 1 ? "1 mes" : `${diffMeses} meses`;
}

function estimarInicioVentanaMs(dias, umbral, hoyBaseMs, itemCreatedAt = null) {
  if (!Number.isFinite(dias)) return hoyBaseMs;
  const u = Number.isFinite(umbral) && umbral >= 0 ? umbral : UMBRAL_DIAS;
  let ts;
  if (dias < 0) {
    ts = hoyBaseMs + dias * 86400000;
  } else {
    const diasEnVentana = Math.max(0, u - dias);
    ts = hoyBaseMs - diasEnVentana * 86400000;
  }
  const creadoMs = extraerMsTimestamp(itemCreatedAt);
  if (creadoMs != null && creadoMs > ts) {
    ts = creadoMs;
  }
  return ts;
}

function diasHasta(diaPago, today, diasGracia = 0) {
  const diaConGracia = (Number(diaPago) || 0) + (Number(diasGracia) || 0);
  const { year, month, day } = today;
  const daysInThisMonth = new Date(year, month, 0).getDate();
  const targetDay = Math.min(diaConGracia, daysInThisMonth);
  let diff = targetDay - day;
  if (diff < 0 || diaConGracia > daysInThisMonth) {
    const nextMonth = month === 12 ? 1 : month + 1;
    const nextYear = month === 12 ? year + 1 : year;
    const daysInNextMonth = new Date(nextYear, nextMonth, 0).getDate();
    const diaConGraciaAjustado = diaConGracia > daysInThisMonth ? diaConGracia - daysInThisMonth : diaConGracia;
    const nextTargetDay = Math.min(diaConGraciaAjustado, daysInNextMonth);
    const msPerDay = 24 * 60 * 60 * 1000;
    diff = Math.round((new Date(nextYear, nextMonth - 1, nextTargetDay) - new Date(year, month - 1, day)) / msPerDay);
  }
  return diff;
}

// Determina en qué fecha (año/mes/día) cae la próxima ocurrencia de un día de pago,
// sin importar si ya pasó este mes (en cuyo caso proyecta al mes siguiente).
function ocurrenciaDia(diaPago, today) {
  const { year, month, day } = today;
  const daysInThisMonth = new Date(year, month, 0).getDate();
  const targetDay = Math.min(diaPago, daysInThisMonth);
  if (targetDay >= day) return { year, month, day: targetDay };
  const nextMonth = month === 12 ? 1 : month + 1;
  const nextYear = month === 12 ? year + 1 : year;
  const daysInNextMonth = new Date(nextYear, nextMonth, 0).getDate();
  return { year: nextYear, month: nextMonth, day: Math.min(diaPago, daysInNextMonth) };
}

// Un cobro cerca de fin de mes (ej. día 30) es para pagar la primera quincena del
// mes SIGUIENTE. Un cobro a mitad de mes (ej. día 15) es para pagar la segunda
// quincena de ESE MISMO mes.
function periodoObjetivoParaCobro(diaPago, today) {
  const ocurrencia = ocurrenciaDia(diaPago, today);
  if (ocurrencia.day <= 15) {
    return { year: ocurrencia.year, month: ocurrencia.month, quincena: "Q2" };
  }
  let month = ocurrencia.month + 1;
  let year = ocurrencia.year;
  if (month > 12) {
    month = 1;
    year += 1;
  }
  return { year, month, quincena: "Q1" };
}

function yaPagadoEsteMes(movimientos, category, idField, id, today) {
  const prefix = ymPrefix(today.year, today.month);
  return movimientos.some((m) => m.category === category && m[idField] === id && (m.date || "").startsWith(prefix));
}

export function useNotificaciones({ prestamos, tarjetas, membresias, contratos, movimientos, products, entidades, eventos, fuentesIngreso, presupuesto, presupuestoYear, seguros, categoriasGasto, ingresosPuntuales, ingresosReportados = [], ajustesPresupuesto, sugerenciasInversion, diasCobro, habitosPenalizaciones, versiculoHoy, habitos, habitosRegistro, estrategiaDeudas, tipoCambio, isOwner = false, checklistTodos, saludControles = [], renovaciones = [], liquidezTarjetaConfig = null, planCombustible = null }) {
  const [inflacionRD, setInflacionRD] = useState(null);
  const [pruebaEfectivo, setPruebaEfectivo] = useState(leerPruebaEfectivo);
  useEffect(() => {
    const sync = () => setPruebaEfectivo(leerPruebaEfectivo());
    window.addEventListener(EFECTIVO_PRUEBA_EVENT, sync);
    return () => window.removeEventListener(EFECTIVO_PRUEBA_EVENT, sync);
  }, []);
  useEffect(() => {
    let cancelado = false;
    fetchInflacionRD()
      .then((r) => !cancelado && setInflacionRD(r))
      .catch(() => {});
    return () => {
      cancelado = true;
    };
  }, []);

  return useMemo(() => {
    const today = todayInfo();
    const ahoraMs = Date.now();
    const hoyInicioMs = new Date(today.year, today.month - 1, today.day, 0, 5, 0).getTime();
    const hoyBaseMs = Math.min(ahoraMs, hoyInicioMs);
    const inicioMesMs = Math.min(
      ahoraMs,
      new Date(today.year, today.month - 1, 1, 8, 0, 0).getTime()
    );
    const list = [];

    // Nivel de endeudamiento: cuotas mensuales de deuda (préstamos + pago
    // mínimo de tarjetas) ÷ ingreso neto mensual — la métrica estándar en
    // finanzas personales (debt-to-income ratio). Según el nivel, se
    // sugiere una recomendación concreta.
    let nivelEndeudamientoCalculado = null;
    if (fuentesIngreso && (prestamos?.length || tarjetas?.length)) {
      const ingresoNeto = ingresoMensualNeto(fuentesIngreso);
      if (ingresoNeto > 0) {
        let cuotasMensuales = calcularCompromisoPrestamosEndeudamiento(prestamos, movimientos).total;
        for (const t of tarjetas || []) {
          if (t.estado !== "Activa" || (t.tipoTarjeta || "Crédito") !== "Crédito") continue;
          if (t.saldoActual > 0) cuotasMensuales += Number(t.pagoMinimo) || 0;
          if (t.saldoActualUSD > 0) cuotasMensuales += (Number(t.pagoMinimoUSD) || 0) * (tipoCambio || 1);
        }
        const nivelEndeudamiento = cuotasMensuales / ingresoNeto;
        nivelEndeudamientoCalculado = nivelEndeudamiento;
        let nivel = null;
        if (nivelEndeudamiento >= 0.43) {
          nivel = {
            texto: "Nivel crítico",
            recomendacion: "Tus cuotas de deuda superan el 43% de tu ingreso neto — evita adquirir deuda nueva y prioriza reducir la existente cuanto antes.",
          };
        } else if (nivelEndeudamiento >= 0.36) {
          nivel = {
            texto: "Nivel alto",
            recomendacion: "Tus cuotas de deuda están entre 36-43% de tu ingreso neto — antes de un gasto grande nuevo, considera destinar ese dinero a pagar deuda.",
          };
        } else if (nivelEndeudamiento >= 0.2) {
          nivel = {
            texto: "Nivel moderado",
            recomendacion: "Tus cuotas de deuda están entre 20-36% de tu ingreso neto — manejable, pero evita sumar más compromisos fijos por ahora.",
          };
        }
        if (nivel) {
          list.push({
            id: `endeudamiento-${today.year}-${today.month}`,
            icon: Gauge,
            titulo: `Endeudamiento: ${nivel.texto} (${Math.round(nivelEndeudamiento * 100)}%)`,
            subtitulo: nivel.recomendacion,
            dias: 0,
            creadaEnMs: inicioMesMs,
            tab: "estrategia-deudas",
          });
        }
      }
    }

    // Flujo de caja negativo sostenido: revisa los últimos 3 meses
    // COMPLETOS (sin contar el actual, que sigue en curso) y cuenta en
    // cuántos de ellos gastaste más de lo que ingresó. Combinado con un
    // endeudamiento alto, es de las señales más confiables de riesgo real
    // de insolvencia.
    if (movimientos && movimientos.length > 0) {
      const mesesAnalizar = [];
      for (let i = 1; i <= 3; i++) {
        let m = today.month - i;
        let y = today.year;
        if (m <= 0) {
          m += 12;
          y -= 1;
        }
        mesesAnalizar.push(ymPrefix(y, m));
      }
      const mesesNegativos = mesesAnalizar.filter((prefijo) => {
        const delMes = movimientos.filter((mv) => (mv.date || "").startsWith(prefijo));
        if (delMes.length === 0) return false;
        const ingresos = delMes.filter((mv) => mv.type === "Ingreso").reduce((s, mv) => s + (Number(mv.amount) || 0), 0);
        const salidas = delMes.filter((mv) => mv.type !== "Ingreso" && !esPagoDeTarjeta(mv)).reduce((s, mv) => s + (Number(mv.amount) || 0), 0);
        return ingresos > 0 && salidas > ingresos;
      });

      if (mesesNegativos.length >= 2) {
        const esRiesgoAlto = nivelEndeudamientoCalculado != null && nivelEndeudamientoCalculado >= 0.36;
        list.push({
          id: `flujo-negativo-${today.year}-${today.month}`,
          icon: esRiesgoAlto ? AlertCircle : TrendingDownIcon,
          titulo: esRiesgoAlto
            ? `⚠ Riesgo de insolvencia — flujo negativo + endeudamiento alto`
            : `Gastaste más de lo que ganaste ${mesesNegativos.length} de los últimos 3 meses`,
          subtitulo: esRiesgoAlto
            ? "Gastas más de lo que ganas y tu deuda ya es alta — es momento de recortar gastos y buscar ingreso extra antes de que se vuelva insostenible."
            : "Revisa en qué se está yendo el dinero — un mes malo pasa, pero un patrón sostenido es una señal a atender.",
          dias: esRiesgoAlto ? -1 : 0,
          creadaEnMs: inicioMesMs + 300000,
          tab: "movimientos",
        });
      }
    }

    // Si hay una estrategia de pago de deudas activa (avalancha o bola de
    // nieve), calcula cuál es la deuda prioritaria según ese plan, para
    // poder mencionarla si aparece atrasada más abajo.
    let idPrioridad = null;
    if (estrategiaDeudas?.activo) {
      const pagadoPorPrestamoLocal = {};
      for (const m of movimientos) {
        if (m.category !== "Pago de préstamo" || !m.prestamoId) continue;
        pagadoPorPrestamoLocal[m.prestamoId] = (pagadoPorPrestamoLocal[m.prestamoId] || 0) + (Number(m.amount) || 0);
      }
      const candidatas = [];
      for (const p of prestamos) {
        if (p.estado !== "Activo" || esMicrocreditoPrestamo(p)) continue;
        const saldo = calcularSaldoPendientePrestamo(p, pagadoPorPrestamoLocal[p.id] || 0);
        if (saldo <= 0) continue;
        candidatas.push({ id: `p-${p.id}`, saldo, tasaInteres: p.tasaInteres ?? null });
      }
      for (const t of tarjetas) {
        if (t.estado !== "Activa" || (t.tipoTarjeta || "Crédito") !== "Crédito") continue;
        if (t.saldoActual != null && t.saldoActual > 0) {
          candidatas.push({ id: `t-${t.id}`, saldo: t.saldoActual, tasaInteres: t.tasaInteres ?? null });
        }
        if (t.saldoActualUSD != null && t.saldoActualUSD > 0) {
          const saldoEnRDS = tipoCambio ? t.saldoActualUSD * tipoCambio : t.saldoActualUSD;
          candidatas.push({ id: `t-${t.id}-usd`, saldo: saldoEnRDS, tasaInteres: t.tasaInteres ?? null });
        }
      }
      const ordenadas =
        estrategiaDeudas.metodo === "bola"
          ? [...candidatas].sort((a, b) => a.saldo - b.saldo)
          : [...candidatas].sort((a, b) => (b.tasaInteres ?? -1) - (a.tasaInteres ?? -1));
      idPrioridad = ordenadas[0]?.id || null;
    }

    for (const p of prestamos) {
      if (p.estado !== "Activo" && p.estado !== "En mora") continue;
      const esMicro = esMicrocreditoPrestamo(p);
      const etiquetaPrestamo = tituloPrestamo(p, { incluirPrefijo: false });
      if (p.frecuenciaCuota === "Personalizado") {
        const pagado = pagadoDePrestamo(p, movimientos);
        const pendientes = resolverCuotasPersonalizadasPendientes(p, pagado);
        for (const c of pendientes) {
          const dias = diasHastaFecha(c.fecha);
          if (dias != null && dias <= UMBRAL_DIAS) {
            list.push({
              id: `p-${p.id}-${c.fecha}`,
              icon: Landmark,
              titulo: esMicro ? `Microcrédito · ${etiquetaPrestamo}` : `Cuota préstamo ${etiquetaPrestamo}`,
              subtitulo: `Vence ${c.fecha.split("-").reverse().join("/")} · RD$ ${Number(c.monto || 0).toLocaleString("es", { minimumFractionDigits: 2 })}`,
              dias,
              creadaEnMs: estimarInicioVentanaMs(dias, UMBRAL_DIAS, hoyBaseMs, p.createdAt),
              tab: "prestamos",
            });
          }
        }
        continue;
      }
      if (p.frecuenciaCuota === "Fecha límite" || p.fechaLimite || esMicro) {
        const fechaLim = p.fechaLimite;
        if (fechaLim) {
          const dias = diasHastaFecha(fechaLim);
          if (dias != null && dias <= UMBRAL_DIAS) {
            list.push({
              id: `p-${p.id}-lim`,
              icon: Landmark,
              titulo: esMicro ? `Vence microcrédito · ${etiquetaPrestamo}` : `Vence préstamo ${etiquetaPrestamo}`,
              subtitulo: `Fecha límite ${fechaLim.split("-").reverse().join("/")}${p.montoAprobado ? ` · ${formatMoneyNotif(Number(p.montoAprobado))}` : ""}`,
              dias,
              creadaEnMs: estimarInicioVentanaMs(dias, UMBRAL_DIAS, hoyBaseMs, p.createdAt),
              tab: "prestamos",
            });
          }
        }
        if (esMicro || p.frecuenciaCuota === "Fecha límite") continue;
      }
      if (!p.fechaInicio) continue;
      const diaPago = parseInt(p.fechaInicio.split("-")[2], 10);
      if (!diaPago) continue;
      if (yaPagadoEsteMes(movimientos, "Pago de préstamo", "prestamoId", p.id, today)) continue;
      // Antes del primer pago no hay ninguna cuota que avisar
      const hastaPrimerPago = diasHastaFecha(p.fechaPrimerPago);
      const dias = hastaPrimerPago !== null && hastaPrimerPago >= 0 ? hastaPrimerPago : diasHasta(diaPago, today);
      if (dias <= UMBRAL_DIAS) {
        const esPrioridadAtrasada = dias <= 0 && idPrioridad === `p-${p.id}`;
        list.push({
          id: `p-${p.id}`,
          icon: Landmark,
          titulo: `Cuota de préstamo ${p.numero}`,
          subtitulo: esPrioridadAtrasada
            ? `Según tu plan de ${estrategiaDeudas.metodo === "bola" ? "bola de nieve" : "avalancha"}, esta es tu deuda prioritaria y sigue pendiente`
            : p.entidadName || "Sin entidad",
          dias,
          creadaEnMs: estimarInicioVentanaMs(dias, UMBRAL_DIAS, hoyBaseMs, p.createdAt),
          tab: "prestamos",
        });
      }
    }

    for (const t of tarjetas) {
      if (t.estado !== "Activa" || !t.fechaPago) continue;
      if (yaPagadoEsteMes(movimientos, "Pago de tarjeta", "tarjetaId", t.id, today)) continue;
      const dias = diasHasta(t.fechaPago, today);
      if (dias <= UMBRAL_DIAS) {
        const esPrioridadAtrasada = dias <= 0 && (idPrioridad === `t-${t.id}` || idPrioridad === `t-${t.id}-usd`);
        list.push({
          id: `t-${t.id}`,
          icon: CreditCard,
          titulo: `Pago de tarjeta ${t.nombre}`,
          subtitulo: esPrioridadAtrasada
            ? `Según tu plan de ${estrategiaDeudas.metodo === "bola" ? "bola de nieve" : "avalancha"}, esta es tu deuda prioritaria y sigue pendiente`
            : t.entidadName || "Sin entidad",
          dias,
          creadaEnMs: estimarInicioVentanaMs(dias, UMBRAL_DIAS, hoyBaseMs, t.createdAt),
          tab: "tarjetas",
        });
      }
    }

    for (const m of membresias) {
      if (m.estado !== "Activa") continue;

      // 1. Alerta de expiración / fin del plan (ej. Google Gemini activo hasta enero, avisar 5 días antes)
      if (m.fechaExpiracion && m.alertarExpiracion !== false) {
        const diasExp = diasHastaFecha(m.fechaExpiracion);
        const umbralExp = m.diasAvisoExpiracion != null ? Number(m.diasAvisoExpiracion) : 5;
        if (diasExp != null && diasExp <= umbralExp) {
          list.push({
            id: `m-exp-${m.id}`,
            icon: Ticket,
            titulo:
              diasExp < 0
                ? `Plan de ${m.nombre} expirado`
                : diasExp === 0
                ? `Plan de ${m.nombre} expira hoy`
                : `Plan de ${m.nombre} expira en ${diasExp} día${diasExp === 1 ? "" : "s"}`,
            subtitulo:
              diasExp < 0
                ? `Venció el ${formatDateDisplay(m.fechaExpiracion)} (${m.tipo || "Suscripción"})`
                : `Vence el ${formatDateDisplay(m.fechaExpiracion)} · Alerta configurada a ${umbralExp} días`,
            dias: Math.max(0, diasExp),
            creadaEnMs: estimarInicioVentanaMs(diasExp, umbralExp, hoyBaseMs, m.createdAt),
            urgente: diasExp <= 2,
            tab: "membresias",
          });
        }
      }

      // 2. Alerta de día de pago periódico recurrente
      if (m.diaPago && !yaPagadoEsteMes(movimientos, "Pago de membresía", "membresiaId", m.id, today)) {
        const umbralPago = m.diasAvisoPago != null ? Number(m.diasAvisoPago) : UMBRAL_DIAS;
        const dias = diasHasta(m.diaPago, today);
        if (dias <= umbralPago) {
          list.push({
            id: `m-${m.id}`,
            icon: Ticket,
            titulo: `Renovación de ${m.nombre}`,
            subtitulo: m.tipo || "Membresía",
            dias,
            creadaEnMs: estimarInicioVentanaMs(dias, umbralPago, hoyBaseMs, m.createdAt),
            tab: "membresias",
          });
        }
      }
    }

    for (const c of contratos) {
      if (c.estado !== "Activo" || !c.diaPago) continue;
      if (yaPagadoEsteMes(movimientos, "Pago de servicio", "contratoId", c.id, today)) continue;
      const dias = diasHasta(c.diaPago, today, c.diasGracia);
      if (dias <= UMBRAL_DIAS) {
        const tieneMontoEstimado = Number(c.montoEstimado) > 0;
        const mesActual = today.month;
        const qActual = today.day <= 15 ? "Q1" : "Q2";
        const catMatch = [c.nombre, c.tipo, "Servicios", "Agua", "Servicios Básicos", "Electricidad", "Luz", "Internet", "Teléfono", "Gas"].find(
          (k) => k && presupuesto?.[k]
        );
        const enPresupuestoMes = catMatch
          ? (Number(presupuesto?.[catMatch]?.[mesActual]?.[qActual]) || 0) + (Number(presupuesto?.[catMatch]?.[mesActual]?.Q1) || 0) + (Number(presupuesto?.[catMatch]?.[mesActual]?.Q2) || 0)
          : 0;
        const estaPresupuestado = tieneMontoEstimado || enPresupuestoMes > 0;

        list.push({
          id: `c-${c.id}`,
          icon: Zap,
          titulo: `Pago de ${c.nombre}`,
          subtitulo: estaPresupuestado
            ? `${c.tipo || "Servicio"} · Día ${c.diaPago}${tieneMontoEstimado ? ` · $${Number(c.montoEstimado).toLocaleString("es")}` : ""}`
            : `⚠️ ${c.tipo || "Servicio"} · Día ${c.diaPago} (Sin presupuestar)`,
          dias,
          creadaEnMs: estimarInicioVentanaMs(dias, UMBRAL_DIAS, hoyBaseMs, c.createdAt),
          tab: "contratos",
          contrato: c,
          noPresupuestado: !estaPresupuestado,
          tipoServicio: c.tipo || "Servicio",
        });
      }
    }

    if (isOwner) {
      for (const p of products || []) {
        const dias = diasRestantesProducto(p);
        const unidades = unidadesRestantesProducto(p);
        const entidad = p.entidadId ? (entidades || []).find((e) => e.docId === p.entidadId) : null;
        const esFarmacia = entidad?.type === "Farmacia" || /farmacia|hidalgos|medicament|pastilla|medicina|remedio|salud|dosis|tableta/i.test(`${p.name} ${p.category || ""} ${entidad?.name || ""}`);

        // 1. Notificación si se disparó un Pedido Automático a la farmacia (ventana de 5 días para aprobar)
        if (p.ultimoPedidoAutomatico?.fecha) {
          const fechaPedido = new Date(p.ultimoPedidoAutomatico.fecha);
          const diasDesdePedido = Math.floor((Date.now() - fechaPedido.getTime()) / 86400000);
          if (diasDesdePedido <= 5 && p.ultimoPedidoAutomatico.estado === "solicitado") {
            const telefono = p.ultimoPedidoAutomatico.telefono || entidad?.phone || (esFarmacia ? "809-541-4141" : "");
            const entNombre = p.ultimoPedidoAutomatico.entidadName || entidad?.name || "Farmacia Los Hidalgos";
            list.push({
              id: `prod-auto-${p.id}`,
              icon: esFarmacia ? Pill : Package,
              color: "var(--sage)",
              tipoNotif: "exito",
              titulo: `Pedido automático solicitado: ${p.name}`,
              subtitulo: `Solicitado a ${entNombre} (${p.ultimoPedidoAutomatico.cantidad || 1} paquete(s)). Apruébalo en los próximos ${Math.max(0, 5 - diasDesdePedido)} día(s) para generar el prorrateo en 4 quincenas.`,
              dias: 0,
              creadaEnMs: extraerMsTimestamp(p.ultimoPedidoAutomatico.fecha),
              tab: "catalogo",
              productId: p.id,
              aprobarPedido: {
                producto: p,
                entidadNombre: entNombre,
              },
              whatsapp: telefono ? {
                telefono,
                producto: p.name,
                entidadNombre: entNombre,
                cantidad: p.ultimoPedidoAutomatico.cantidad || 1,
                esFarmacia,
                esPedidoAutomatico: true,
              } : null,
            });
          }
        }

        // 2. Alerta de stock bajo / por agotarse
        if (dias != null && dias <= (p.diasAviso ?? 5)) {
          const cantTxt = unidades != null ? ` (quedan ${unidades} unidad${unidades !== 1 ? "es" : ""})` : "";
          const telefono = entidad?.phone || (esFarmacia ? "809-541-4141" : "");
          const entNombre = entidad?.name || (esFarmacia ? "Farmacia Los Hidalgos" : "");
          const subtitulo = entidad
            ? `Pedir a ${entidad.name}${entidad.phone ? " · WhatsApp disponible" : ""}`
            : (esFarmacia ? `Pedir a Farmacia Los Hidalgos (WhatsApp 809-541-4141)` : (p.category || "Producto de inventario"));

          list.push({
            id: `prod-${p.id}`,
            icon: esFarmacia ? Pill : Package,
            titulo: dias <= 0 ? `Se acabó: ${p.name}` : `Se acaba pronto: ${p.name}${cantTxt}`,
            subtitulo,
            dias,
            creadaEnMs: estimarInicioVentanaMs(dias, p.diasAviso ?? 5, hoyBaseMs, p.createdAt),
            tab: "catalogo",
            productId: p.id,
            entidad,
            esFarmacia,
            whatsapp: telefono ? {
              telefono,
              producto: p.name,
              entidadNombre: entNombre || "Farmacia Los Hidalgos",
              cantidad: p.cantidadPedidoAuto || p.unidadesPorPaquete || 1,
              esFarmacia,
            } : null,
          });
        }
      }
    }

    for (const e of eventos || []) {
      if (e.estado !== "Pendiente" || !e.fecha) continue;
      const hoy = new Date();
      hoy.setHours(0, 0, 0, 0);
      const target = new Date(e.fecha + "T00:00:00");
      const dias = Math.round((target - hoy) / 86400000);
      if (dias < 0) continue;
      if (dias <= (e.diasAviso ?? 1)) {
        list.push({
          id: `evt-${e.id}`,
          icon: Calendar,
          titulo: e.titulo,
          subtitulo: e.entidadName ? `${e.tipo} · ${e.entidadName}` : e.tipo,
          dias,
          creadaEnMs: estimarInicioVentanaMs(dias, e.diasAviso ?? 1, hoyBaseMs, e.createdAt),
          tab: "calendario",
        });
      }
    }

    for (const s of seguros || []) {
      if (s.estado !== "Activo" || !s.fechaVencimiento) continue;
      const hoy = new Date();
      hoy.setHours(0, 0, 0, 0);
      const target = new Date(s.fechaVencimiento + "T00:00:00");
      const dias = Math.round((target - hoy) / 86400000);
      if (dias <= (s.diasAviso ?? 15)) {
        list.push({
          id: `seguro-${s.id}`,
          icon: Shield,
          titulo: dias < 0 ? `Vencido: ${s.nombre}` : `Por vencer: ${s.nombre}`,
          subtitulo: s.entidadName ? `${s.tipo} · ${s.entidadName}` : s.tipo,
          dias,
          creadaEnMs: estimarInicioVentanaMs(dias, s.diasAviso ?? 15, hoyBaseMs, s.createdAt),
          tab: "seguros",
        });
      }
    }

    for (const f of fuentesIngreso || []) {
      if (f.estado !== "Activo" || !f.diaPago) continue;
      const diasDelMes = (f.diaPago.match(/\d+/g) || []).map(Number).filter((d) => d >= 1 && d <= 31);
      if (diasDelMes.length === 0) continue;
      let mejorDias = null;
      let mejorDia = null;
      for (const d of diasDelMes) {
        const dd = diasHasta(d, today);
        if (mejorDias == null || dd < mejorDias) {
          mejorDias = dd;
          mejorDia = d;
        }
      }
      if (mejorDias != null && mejorDias <= UMBRAL_DIAS) {
        const periodoObjetivo = periodoObjetivoParaCobro(mejorDia, today);
        list.push({
          id: `cobro-${f.id}`,
          icon: Wallet,
          titulo: `Día de cobro: ${f.nombre}`,
          subtitulo: "Ver checklist de pagos de la quincena",
          dias: mejorDias,
          creadaEnMs: estimarInicioVentanaMs(mejorDias, UMBRAL_DIAS, hoyBaseMs, f.createdAt),
          tab: "checklist-pagos",
          periodoObjetivo,
        });
      }
    }

    // Tarea asignada a Sofía (Asistente Personal): en días de cobro notificar para reportar
    // el ingreso neto real de la quincena correspondiente y fijarlo en el presupuesto (no editable).
    try {
      const periodoCobroAct = periodoActualConfigurado(diasCobro);
      if (periodoCobroAct) {
        const pKey = `${periodoCobroAct.year}-${periodoCobroAct.month}-${periodoCobroAct.quincena}`;
        const yaReportado = (Array.isArray(ingresosReportados) ? ingresosReportados : []).some(
          (r) =>
            r &&
            (r.periodoKey === pKey ||
              (Number(r.year) === periodoCobroAct.year &&
                Number(r.month) === periodoCobroAct.month &&
                String(r.quincena || "").toUpperCase() === periodoCobroAct.quincena))
        );
        if (!yaReportado) {
          const rangoCobro = rangoFechasQuincenaConfigurado(
            periodoCobroAct.year,
            periodoCobroAct.month,
            periodoCobroAct.quincena,
            diasCobro
          );
          const hoyZonaStr = fechaStrEnZona(new Date());
          const fechaCobro = rangoCobro?.fechaInicio || hoyZonaStr;
          const esHoyDiaCobro = fechaCobro === hoyZonaStr;
          const mesNombre = MESES_NOMBRES_INGRESO[(periodoCobroAct.month || 1) - 1] || "";

          let montoEstimado = 0;
          try {
            const resumenIng = calcularPresupuestoIngresosAnual({
              fuentesIngreso: fuentesIngreso || [],
              ingresosPuntuales: ingresosPuntuales || [],
              year: periodoCobroAct.year,
              diasCobro,
              ingresosReportados,
            });
            montoEstimado =
              Number(resumenIng?.ingresosPorQuincena?.[`${periodoCobroAct.month}-${periodoCobroAct.quincena}`]?.total) || 0;
          } catch {}

          const fechaCobroMs = new Date(`${fechaCobro}T08:00:00`).getTime();
          list.push({
            id: `reportar-ingreso-quincena-${pKey}`,
            icon: Wallet,
            tipoNotif: esHoyDiaCobro ? "alerta" : "advertencia",
            titulo: esHoyDiaCobro
              ? `Día de cobro: reporta tu ingreso neto (${mesNombre} ${periodoCobroAct.quincena})`
              : `Reporta tu ingreso neto de ${mesNombre} ${periodoCobroAct.quincena}`,
            subtitulo:
              "Ingresa el monto neto recibido para aplicarlo al presupuesto de esta quincena. Una vez reportado no podrá modificarse.",
            dias: 0,
            creadaEnMs: esHoyDiaCobro
              ? ahoraMs
              : Number.isFinite(fechaCobroMs)
              ? Math.min(ahoraMs, fechaCobroMs)
              : hoyBaseMs,
            tab: "presupuesto-mensual",
            periodoObjetivo: periodoCobroAct,
            esReportarIngresoQuincena: true,
            reporteIngresoData: {
              periodo: periodoCobroAct,
              periodoKey: pKey,
              fechaCobro,
              montoEstimado,
            },
          });
        }
      }
    } catch {}

    for (const sug of sugerenciasInversion || []) {
      if (!sug.superaUmbral) continue;
      // Solo mostrar sugerencias evaluadas en los últimos 5 días.
      const fechaEval = sug.evaluadoEn?.toDate ? sug.evaluadoEn.toDate() : null;
      if (!fechaEval) continue;
      const diasDesde = Math.floor((Date.now() - fechaEval.getTime()) / 86400000);
      if (diasDesde > 5) continue;
      list.push({
        id: `sugerencia-inversion-${sug.id}`,
        icon: TrendingUp,
        titulo: `Te sobraron ${formatMoneyNotif(sug.excedente)} esta quincena`,
        subtitulo: "Ya cumpliste tus obligaciones — considera destinarlo a un fondo de emergencia, ahorro o inversión.",
        dias: 0,
        creadaEnMs: extraerMsTimestamp(sug.evaluadoEn),
        tab: "puntos",
      });
    }

    for (const pen of habitosPenalizaciones || []) {
      const fechaEval = pen.createdAt?.toDate ? pen.createdAt.toDate() : null;
      if (!fechaEval) continue;
      const diasDesde = Math.floor((Date.now() - fechaEval.getTime()) / 86400000);
      if (diasDesde > 5) continue;
      list.push(
        pen.protegida
          ? {
              id: `habito-penalizacion-${pen.id}`,
              icon: Shield,
              titulo: `Tu racha de "${pen.habitoNombre}" quedó protegida`,
              subtitulo: `Usaste un protector de racha (premio de un cofre) — llevabas ${pen.rachaPrevia} seguidos y no se perdió. Márcalo pronto para seguir la racha.`,
              dias: 0,
              creadaEnMs: extraerMsTimestamp(pen.createdAt),
              tab: "habitos",
            }
          : {
              id: `habito-penalizacion-${pen.id}`,
              icon: Flame,
              titulo: `Se rompió tu racha de "${pen.habitoNombre}"`,
              subtitulo: `Llevabas ${pen.rachaPrevia} seguidos — se restaron ${Math.abs(pen.puntos)} puntos. Vuelve a marcarlo para empezar de nuevo.`,
              dias: 0,
              creadaEnMs: extraerMsTimestamp(pen.createdAt),
              tab: "habitos",
            }
      );
    }

    if (versiculoHoy) {
      list.push({
        id: `versiculo-${versiculoHoy.id}`,
        icon: BookOpen,
        titulo: "Tu versículo de hoy",
        subtitulo: `${versiculoHoy.referencia} — toca para leerlo`,
        dias: 0,
        creadaEnMs: hoyBaseMs,
        tab: "versiculo-modal",
      });
    }

    const consejoHoy = obtenerConsejoDelDia(new Date(today.year, today.month - 1, today.day));
    list.push({
      id: `consejo-${today.year}-${today.month}-${today.day}`,
      icon: Lightbulb,
      titulo: "Consejo financiero de hoy",
      subtitulo: `"${consejoHoy.texto}" — ${consejoHoy.autor}`,
      dias: 0,
      creadaEnMs: hoyBaseMs + 60000,
      tab: "consejo-modal",
    });

    // Inflación anual de RD (Banco Mundial): si está en un nivel
    // considerable, recuerda revisar si las categorías de gastos fijos
    // siguen siendo realistas — lo que costaba X hace un año, hoy cuesta
    // más, aunque el usuario no haya cambiado sus hábitos de gasto.
    if (inflacionRD?.valor != null && inflacionRD.valor >= 3) {
      list.push({
        id: `inflacion-${inflacionRD.anio}`,
        icon: TrendingUp,
        titulo: `Inflación anual: ${inflacionRD.valor.toFixed(2)}% (${inflacionRD.anio})`,
        subtitulo: "Lo que presupuestaste hace un año probablemente ya cuesta más — revisa si tus categorías de gastos fijos (comida, transporte, servicios) siguen alcanzando.",
        dias: 0,
        creadaEnMs: inicioMesMs - 86400000,
        tab: "presupuesto-mensual",
      });
    }

    // Recordatorio de hábitos semanales cuyo día fijado es hoy — solo si
    // todavía no se han marcado como cumplidos esta semana.
    if (habitos && habitos.length > 0) {
      const hoy = new Date();
      const diaHoy = hoy.getDay();
      const registrosPorHabito = {};
      for (const r of habitosRegistro || []) {
        if (!registrosPorHabito[r.habitoId]) registrosPorHabito[r.habitoId] = new Set();
        registrosPorHabito[r.habitoId].add(r.fecha);
      }
      for (const h of habitos) {
        if (h.activo === false || h.frecuencia !== "Semanal" || h.diaRecurrencia == null) continue;
        if (h.diaRecurrencia !== diaHoy) continue;
        const periodoActual = periodoDeFecha("Semanal", hoy);
        const yaCumplido = registrosPorHabito[h.id]?.has(periodoActual);
        if (yaCumplido) continue;
        list.push({
          id: `recordatorio-habito-${h.id}`,
          icon: h.categoria === "Tarea" ? ListTodo : Bell,
          titulo: `Hoy toca: "${h.nombre}"`,
          subtitulo:
            h.categoria === "Tarea"
              ? "Es el día que fijaste para esta tarea — márcala desde Calendario."
              : "Es el día que fijaste para este hábito semanal — no olvides marcarlo.",
          dias: 0,
          creadaEnMs: hoyBaseMs + 120000,
          tab: h.categoria === "Tarea" ? "calendario" : "habitos",
        });
      }
    }

    // Mapa de categorías para consulta rápida de clasificación y atributos
    const nombresCategoriasGasto = new Set((categoriasGasto || []).map((c) => c.nombre));
    const categoriasMap = {};
    (categoriasGasto || []).forEach((c) => {
      categoriasMap[c.nombre] = c;
    });

    for (const aj of ajustesPresupuesto || []) {
      // Solo mostrar ajustes de los últimos 3 días, para no acumular ruido.
      const fechaAjuste = aj.createdAt?.toDate ? aj.createdAt.toDate() : null;
      if (!fechaAjuste) continue;
      const diasDesde = Math.floor((Date.now() - fechaAjuste.getTime()) / 86400000);
      if (diasDesde > 3) continue;

      // Los gastos fijos no tienen tope de ajuste ni deben generar alerta de exceso
      const catObj = categoriasMap[aj.categoria];
      const esGastoFijo =
        catObj?.clasificacion === "Fijo" ||
        catObj?.tipoGastoChecklist === "pago_unico" ||
        GASTO_CATS_FIJO.includes(aj.categoria) ||
        /^(estacionamiento|parqueo|alquiler|renta|mantenimiento|colegiatura|universidad|colegio|gym|gimnasio|internet|telefono|celular|seguro|cuota|vivienda|servicios)/i.test(aj.categoria);
      if (esGastoFijo) continue;

      list.push({
        id: `ajuste-presupuesto-${aj.id}`,
        icon: Gauge,
        titulo: `Ajustamos "${aj.categoria}" a ${formatMoneyNotif(aj.montoNuevo)}`,
        subtitulo: `Ajustamos tu presupuesto para reflejar tu consumo real de ${formatMoneyNotif(aj.gastado)} en la quincena pasada.`,
        dias: -1,
        creadaEnMs: extraerMsTimestamp(aj.createdAt),
        tab: "presupuesto-mensual",
      });
    }

    for (const ip of ingresosPuntuales || []) {
      if (ip.recibido || !ip.fecha) continue;
      const dias = diasHastaFecha(ip.fecha);
      if (dias == null || dias > UMBRAL_DIAS) continue;
      list.push({
        id: `ingreso-puntual-${ip.id}`,
        icon: Gift,
        titulo: `${ip.tipo} próximo: ${formatMoneyNotif(ip.monto)}`,
        subtitulo: `${ip.fuenteIngresoNombre || "Sin fuente"} — decide qué harás con ese ingreso`,
        dias,
        creadaEnMs: estimarInicioVentanaMs(dias, UMBRAL_DIAS, hoyBaseMs, ip.createdAt),
        tab: "ingresos",
      });
    }

    if (presupuesto && presupuestoYear) {
      const { year, month, quincena } = periodoActualConfigurado(diasCobro);

      // Obtener el checklist de la quincena actual buscando ambas variantes de key (con o sin padding de mes)
      const pKeySinPad = `${year}-${month}-${quincena}`;
      const pKeyConPad = `${year}-${String(month).padStart(2, "0")}-${quincena}`;
      const checklistActual = {
        ...(checklistTodos?.[pKeySinPad]?.items || {}),
        ...(checklistTodos?.[pKeyConPad]?.items || {}),
      };

      if (year === presupuestoYear) {
        const rangoActual = rangoFechasQuincenaConfigurado(year, month, quincena, diasCobro);
        const inicioQuincenaMs = extraerMsTimestamp(rangoActual?.fechaInicio);
        const pendientesPresupuesto = [];

        for (const categoria of Object.keys(presupuesto)) {
          if (!categoria || categoria.startsWith("_")) continue;
          if (!nombresCategoriasGasto.has(categoria)) continue;
          const catObj = categoriasMap[categoria];

          // Buscar el ítem en el checklist (exacto, trim o case-insensitive)
          let itemCheck = checklistActual[categoria] || checklistActual[categoria.trim()];
          if (!itemCheck) {
            const normCat = categoria.trim().toLowerCase();
            for (const [k, v] of Object.entries(checklistActual)) {
              if (k.trim().toLowerCase() === normCat) {
                itemCheck = v;
                break;
              }
            }
          }
          const pagadoEnCheck = !!itemCheck?.pagado;
          const eliminadoEnCheck = !!itemCheck?.eliminado || !!itemCheck?.omitido;

          // Movimientos de esta categoría en la quincena (para detectar check y fecha real del último movimiento)
          const normCatLower = categoria.trim().toLowerCase();
          let tieneMovimientoChecklist = false;
          let ultimoMovCatMs = null;
          for (const m of movimientos || []) {
            if (m.type !== "Gasto") continue;
            if (m.category !== categoria && m.category?.trim().toLowerCase() !== normCatLower) continue;
            const q = quincenaDeFecha(m.date, diasCobro);
            if (!q || q.year !== year || q.month !== month || q.quincena !== quincena) continue;
            if (m.origenChecklist) tieneMovimientoChecklist = true;
            const mMs = extraerMsTimestamp(m.createdAt) ?? extraerMsTimestamp(m.date);
            if (mMs != null && (ultimoMovCatMs == null || mMs > ultimoMovCatMs)) {
              ultimoMovCatMs = mMs;
            }
          }
          const checkMs = extraerMsTimestamp(itemCheck?.updatedAt || itemCheck?.fechaPago || itemCheck?.fecha);
          const fechaPresupCatMs =
            ultimoMovCatMs != null && checkMs != null
              ? Math.max(ultimoMovCatMs, checkMs)
              : ultimoMovCatMs ?? checkMs ?? inicioQuincenaMs;

          // Determinar si es gasto fijo:
          // 1) clasificacion explícita "Fijo"
          // 2) tipoGastoChecklist "pago_unico"
          // 3) pertenece a las categorías fijas por defecto (GASTO_CATS_FIJO)
          // 4) clasificacion no es "Variable"
          // 5) nombres comunes de gastos fijos (estacionamiento, parqueo, alquiler, servicios, etc.)
          const esFijo =
            catObj?.clasificacion === "Fijo" ||
            catObj?.tipoGastoChecklist === "pago_unico" ||
            GASTO_CATS_FIJO.includes(categoria) ||
            catObj?.clasificacion !== "Variable" ||
            /^(estacionamiento|parqueo|alquiler|renta|mantenimiento|colegiatura|universidad|colegio|gym|gimnasio|internet|telefono|celular|seguro|cuota|vivienda|servicios)/i.test(categoria);

          const resultado = consumoPresupuesto({ presupuesto, movimientos, categoria, year, month, quincena, diasCobro });
          if (!resultado) continue;

          const gastado = Number(resultado.gastado) || 0;
          const presupuestado = Number(resultado.presupuestado) || 0;
          if (presupuestado <= 0 && gastado <= 0) continue;

          // Verificar si esta categoría del presupuesto sigue pendiente de marcar o atender en esta quincena
          const esGradual = esCategoriaConsumoGradual(catObj || categoria);
          const yaCumplida =
            pagadoEnCheck ||
            eliminadoEnCheck ||
            tieneMovimientoChecklist ||
            (esGradual ? gastado >= presupuestado * 0.9 : gastado > 0);

          if (!yaCumplida && presupuestado > 0) {
            pendientesPresupuesto.push({
              categoria,
              presupuestado,
              gastado,
              restante: Math.max(0, presupuestado - gastado),
            });
          }

          // 1. CASO: GASTO FIJO O MARCADO EN EL CHECKLIST
          // Los gastos fijos no tienen un "tope" como los variables; pagar lo presupuestado o marcar el check es cumplir la obligación.
          if (esFijo || pagadoEnCheck || tieneMovimientoChecklist) {
            if (pagadoEnCheck || tieneMovimientoChecklist || (gastado > 0 && gastado <= presupuestado + 1)) {
              list.push({
                id: `presupuesto-${categoria}`,
                icon: CheckCircle2,
                color: "var(--sage)",
                tipoNotif: "exito",
                titulo: `${categoria}: Completaste el pago`,
                subtitulo: `Pagaste lo presupuestado (${formatMoneyNotif(gastado || presupuestado)}) para esta quincena.`,
                dias: 0,
                creadaEnMs: fechaPresupCatMs,
                tab: "checklist-pagos",
              });
            } else if (gastado > presupuestado + 1) {
              list.push({
                id: `presupuesto-${categoria}`,
                icon: CheckCircle2,
                color: "var(--sage)",
                tipoNotif: "exito",
                titulo: `${categoria}: Completaste el pago`,
                subtitulo: `Pagaste ${formatMoneyNotif(gastado)} (presupuestado: ${formatMoneyNotif(presupuestado)}) para esta quincena.`,
                dias: 0,
                creadaEnMs: fechaPresupCatMs,
                tab: "checklist-pagos",
              });
            }
            continue;
          }

          // 2. CASO GASTO VARIABLE (se va consumiendo gradualmente en la quincena)
          if (resultado.pct < 80) continue;

          const excedido = gastado > presupuestado + 1;
          const cumplioExacto = !excedido && gastado >= presupuestado - 1;

          if (cumplioExacto) {
            list.push({
              id: `presupuesto-${categoria}`,
              icon: CheckCircle2,
              color: "var(--sage)",
              tipoNotif: "exito",
              titulo: `${categoria}: Completaste el presupuesto`,
              subtitulo: `Alcanzaste el 100% presupuestado (${formatMoneyNotif(gastado)}) sin excederte.`,
              dias: 0,
              creadaEnMs: fechaPresupCatMs,
              tab: "presupuesto-mensual",
            });
          } else if (excedido) {
            const diferencia = gastado - presupuestado;
            list.push({
              id: `presupuesto-${categoria}`,
              icon: AlertCircle,
              titulo: `${categoria}: Superaste el presupuesto`,
              subtitulo: `Gastaste ${formatMoneyNotif(gastado)} — superó por ${formatMoneyNotif(diferencia)} los ${formatMoneyNotif(presupuestado)} presupuestados.`,
              dias: -1,
              creadaEnMs: fechaPresupCatMs,
              tab: "presupuesto-mensual",
            });
          } else {
            list.push({
              id: `presupuesto-${categoria}`,
              icon: Wallet,
              titulo: `${categoria}: ${Math.round(resultado.pct)}% del presupuesto usado`,
              subtitulo: `Has consumido ${formatMoneyNotif(gastado)} de ${formatMoneyNotif(presupuestado)}. Te quedan ${formatMoneyNotif(presupuestado - gastado)}.`,
              dias: 0,
              creadaEnMs: fechaPresupCatMs,
              tab: "presupuesto-mensual",
            });
          }
        }

        // Notificación cuando quedan categorías del presupuesto pendientes por marcar/atender
        // y faltan pocos días (<= UMBRAL_DIAS) para el próximo pago / corte de quincena.
        if (pendientesPresupuesto.length > 0) {
          const proximoPagoStr = rangoActual?.fechaFin ? sumarDiasAFechaStr(rangoActual.fechaFin, 1) : null;
          const diasParaProximoPago = proximoPagoStr ? diasHastaFecha(proximoPagoStr) : null;

          if (diasParaProximoPago != null && diasParaProximoPago >= 0 && diasParaProximoPago <= UMBRAL_DIAS) {
            const totalPendiente = pendientesPresupuesto.reduce((s, p) => s + p.restante, 0);
            const [, pm, pd] = proximoPagoStr.split("-");
            const fechaPagoCorta = `${pd}/${pm}`;
            const textoDias =
              diasParaProximoPago === 0
                ? "hoy es el próximo pago"
                : diasParaProximoPago === 1
                ? "falta 1 día para el próximo pago"
                : `faltan ${diasParaProximoPago} días para el próximo pago`;

            const esSoloUna = pendientesPresupuesto.length === 1;
            const nombresResumen = pendientesPresupuesto
              .slice(0, 4)
              .map((p) => p.categoria)
              .join(", ");
            const extraTxt = pendientesPresupuesto.length > 4 ? ` (+${pendientesPresupuesto.length - 4} más)` : "";

            list.push({
              id: `presupuesto-pendiente-${year}-${month}-${quincena}`,
              icon: ListTodo,
              color: diasParaProximoPago <= 2 ? "var(--stamp)" : "var(--amber)",
              tipoNotif: diasParaProximoPago <= 2 ? "alerta" : "advertencia",
              titulo: esSoloUna
                ? `Pendiente por marcar: ${pendientesPresupuesto[0].categoria}`
                : `${pendientesPresupuesto.length} categorías del presupuesto pendientes`,
              subtitulo: esSoloUna
                ? `${formatMoneyNotif(totalPendiente)} sin marcar en tu checklist — ${textoDias} (${fechaPagoCorta}). Toca para gestionarlo.`
                : `${nombresResumen}${extraTxt} (${formatMoneyNotif(totalPendiente)}) sin marcar — ${textoDias} (${fechaPagoCorta}). Toca para revisar tu checklist.`,
              dias: diasParaProximoPago,
              tab: "checklist-pagos",
              periodoObjetivo: { year, month, quincena },
            });
          }
        }
      }
    }

    // Alerta de gastos no presupuestados en la quincena actual
    const periodoAct = periodoActualConfigurado(diasCobro);
    const noPresup = obtenerGastosNoPresupuestados({
      presupuesto,
      movimientos,
      categoriasGasto,
      year: periodoAct.year,
      month: periodoAct.month,
      quincena: periodoAct.quincena,
      diasCobro,
    });

    if (noPresup.totalNoPresupuestado > 0 && noPresup.cantidadGastos > 0) {
      const topCats = noPresup.porCategoria.slice(0, 3).map((c) => c.categoria).join(", ");
      const extraCount = noPresup.porCategoria.length > 3 ? ` (+${noPresup.porCategoria.length - 3})` : "";
      const movsById = new Map((movimientos || []).map((m) => [m.id, m]));
      let ultimoNoPresupMs = null;
      for (const g of noPresup.gastos || []) {
        const orig = g.movimientoId ? movsById.get(g.movimientoId) : null;
        const gMs = extraerMsTimestamp(orig?.createdAt) ?? extraerMsTimestamp(g.date);
        if (gMs != null && (ultimoNoPresupMs == null || gMs > ultimoNoPresupMs)) {
          ultimoNoPresupMs = gMs;
        }
      }
      list.push({
        id: `no-presupuestado-${periodoAct.year}-${periodoAct.month}-${periodoAct.quincena}`,
        icon: Receipt,
        color: "var(--amber)",
        tipoNotif: "advertencia",
        titulo: `Gastos no presupuestados: ${formatMoneyNotif(noPresup.totalNoPresupuestado)}`,
        subtitulo: `${noPresup.cantidadGastos} gasto(s) sin presupuestar esta quincena (${topCats}${extraCount}). Toca para ver el resumen.`,
        dias: 0,
        creadaEnMs: ultimoNoPresupMs,
        tab: "gastos-no-presupuestados-modal",
        esGastosNoPresupuestados: true,
      });
    }

    const idsEventosExistentes = new Set((eventos || []).map((ev) => ev.id));
    for (const c of saludControles || []) {
      if (c.estado === "Realizado" || c.estado === "Cancelado") continue;
      if (c.calendarioEventoId && idsEventosExistentes.has(c.calendarioEventoId)) continue;
      const fechaRef = c.fechaProgramada || c.proximaFecha;
      if (!fechaRef) continue;
      const d = diasHastaFecha(fechaRef);
      if (d == null || d > UMBRAL_DIAS) continue;
      list.push({
        id: `salud-control-${c.id}`,
        icon: Stethoscope,
        color: d <= 0 ? "var(--stamp)" : "var(--amber)",
        tipoNotif: d <= 0 ? "alerta" : "advertencia",
        titulo: `Salud: ${c.titulo}`,
        subtitulo: [
          c.area,
          c.especialidad,
          c.medicoNombre,
          d < 0 ? `Atrasado ${Math.abs(d)}d` : d === 0 ? "Hoy" : `En ${d}d`,
        ]
          .filter(Boolean)
          .join(" · "),
        dias: d,
        creadaEnMs: estimarInicioVentanaMs(d, UMBRAL_DIAS, hoyBaseMs, c.createdAt),
        tab: "salud",
        recordId: c.id,
      });
    }

    // ── Notificaciones personales del Abogado IA (Lic. Ricardo · RD) ──────
    // 1) Renovaciones y trámites legales próximos (marbete DGII, licencias, pasaportes, pólizas)
    for (const r of renovaciones || []) {
      if (!r || r.estado === "Completado" || r.estado === "Cancelado") continue;
      const fechaObj = r.fechaVencimiento || r.fechaInicio;
      if (!fechaObj) continue;
      const d = diasHastaFecha(fechaObj);
      if (d === null || d > 30 || d < -15) continue;
      const textoBusqueda = `${r.titulo || ""} ${r.categoria || ""} ${r.entidadNombre || ""} ${r.notas || ""}`.toLowerCase();
      const esTransitoDgii = /marbete|dgii|veh[ií]culo|placa|licencia|tr[aá]nsito|intrant|digesett/.test(textoBusqueda);
      const avisoTiempo =
        d < 0
          ? `Vencido hace ${Math.abs(d)} día${Math.abs(d) === 1 ? "" : "s"}`
          : d === 0
          ? "Vence hoy"
          : d === 1
          ? "Vence mañana"
          : `Vence en ${d} días`;

      list.push({
        id: `renovacion-${r.id}`,
        agenteId: "abogado",
        tipo: d <= 5 ? "alerta" : "info",
        icono: Scale,
        titulo: `Lic. Ricardo: ${r.titulo || "Renovación próxima"}`,
        subtitulo: esTransitoDgii
          ? `${avisoTiempo} (${fechaObj}) · Evita recargos de la DGII y fiscalización bajo la Ley 63-17.`
          : `${avisoTiempo} (${fechaObj}) · Revisa documentos y gestiona tu renovación a tiempo.`,
        dias: d,
        creadaEnMs: estimarInicioVentanaMs(d, 30, hoyBaseMs, r.createdAt),
        tab: "renovaciones",
        recordId: r.id,
      });
    }

    // 2) Contratos activos próximos a vencer (revisión legal de preaviso y renovación)
    for (const c of contratos || []) {
      if (!c || c.estado !== "Activo" || !c.fechaFin) continue;
      const d = diasHastaFecha(c.fechaFin);
      if (d === null || d > 30 || d < -7) continue;
      const avisoTiempo =
        d < 0
          ? `Venció hace ${Math.abs(d)}d`
          : d === 0
          ? "Vence hoy"
          : `Vence en ${d} días`;

      list.push({
        id: `legal-contrato-${c.id}`,
        agenteId: "abogado",
        tipo: d <= 7 ? "alerta" : "info",
        icono: Scale,
        titulo: `Lic. Ricardo: Revisar contrato ${c.nombre || "activo"}`,
        subtitulo: `${avisoTiempo} (${c.fechaFin}) · Verifica cláusulas de preaviso, depósito o renovación automática.`,
        dias: d,
        creadaEnMs: estimarInicioVentanaMs(d, 30, hoyBaseMs, c.createdAt),
        tab: "contratos",
        recordId: c.id,
      });
    }

    // 3) Aviso legal personal diario de República Dominicana enviado por Lic. Ricardo
    const fechaHoyClaveLegal = `${today.year}-${String(today.month).padStart(2, "0")}-${String(today.day).padStart(2, "0")}`;
    const avisoLegalHoy = obtenerAvisoLegalDelDiaRD(fechaHoyClaveLegal);
    if (avisoLegalHoy) {
      const horaAvisoLegalMs = Math.min(
        ahoraMs,
        new Date(today.year, today.month - 1, today.day, 8, 15, 0).getTime()
      );
      list.push({
        id: `legal-tip-${fechaHoyClaveLegal}`,
        agenteId: "abogado",
        tipo: "info",
        icono: Scale,
        titulo: `Lic. Ricardo · ${avisoLegalHoy.tema}`,
        subtitulo: `${avisoLegalHoy.titulo} — Toca para consultarme sobre tu caso.`,
        dias: 0,
        creadaEnMs: horaAvisoLegalMs,
        tab: "agentes",
        periodoObjetivo: { agenteId: "abogado" },
      });
    }

    // ── Control de liquidez para tarjetas de crédito entre quincenas ──────
    const liquidezCfg = normalizarConfigLiquidezTarjeta(liquidezTarjetaConfig);
    if (liquidezCfg.activo && (tarjetas || []).length > 0) {
      const ciclosLiquidez = evaluarResumenLiquidezTarjetasHoy({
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
        checklistTodos,
        diasCobro,
        tipoCambio,
        config: liquidezCfg,
      });

      for (const ciclo of ciclosLiquidez) {
        if (ciclo.sinDatosIngreso) continue;
        if (ciclo.nivel !== "critico" && ciclo.nivel !== "alerta") continue;
        const esCritico = ciclo.nivel === "critico";
        list.push({
          id: `liquidez-tc-${ciclo.periodoKey}`,
          agenteId: "asistente-personal",
          icon: CreditCard,
          icono: CreditCard,
          color: esCritico ? "var(--stamp)" : "var(--amber)",
          tipo: esCritico ? "alerta" : "info",
          tipoNotif: esCritico ? "alerta" : "advertencia",
          titulo: esCritico
            ? `Tarjetas exceden tu techo seguro (${ciclo.periodoLabel})`
            : `Tarjetas al ${Math.round(ciclo.porcentajeUso)}% de tu techo (${ciclo.periodoLabel})`,
          subtitulo: esCritico
            ? `Acumulado ${formatMoneyNotif(ciclo.consumidoTarjetasQuincena)} vs techo ${formatMoneyNotif(ciclo.techoSeguroTarjetas)} (pago ${ciclo.fechaPagoCorta}). Exceso de ${formatMoneyNotif(ciclo.excesoProyectado)} sobre tu reserva en efectivo/transferencia (${formatMoneyNotif(ciclo.reservaEfectivo)}).`
            : `Llevas ${formatMoneyNotif(ciclo.consumidoTarjetasQuincena)} de ${formatMoneyNotif(ciclo.techoSeguroTarjetas)} (pago ${ciclo.fechaPagoCorta}). Margen libre: ${formatMoneyNotif(Math.max(0, ciclo.margenDisponibleActual))} protegiendo ${formatMoneyNotif(ciclo.reservaEfectivo)}.`,
          dias: esCritico ? 0 : 1,
          tab: "tarjetas",
        });
      }
    }

    // ── Plan semanal de combustible (trabajo) con feriados RD y corte TC ───
    if (planCombustible?.activo && planCombustible?.notificarHastaAgotar !== false) {
      const alertasCombustible = generarNotificacionesCombustible({
        config: planCombustible,
        tarjetas,
        movimientos,
        diasCobro,
      });
      for (const alerta of alertasCombustible) {
        list.push({
          ...alerta,
          agenteId: "asistente-personal",
          icon: Fuel,
          icono: Fuel,
          color: alerta.dias <= 0 ? "var(--blue)" : "var(--amber)",
        });
      }
    }

    // ── Efectivo que hay que retirar para los gastos de la quincena ───────
    let efectivo = null;
    try {
      efectivo = evaluarEfectivoQuincena({
        diasCobro,
        presupuesto,
        presupuestoYear,
        checklistTodos,
        categoriasGasto,
        prestamos,
        tarjetas,
        contratos,
        eventos,
        movimientos,
        renovaciones,
        seguros,
        entidades,
        products,
        fuentesIngreso,
        ingresosPuntuales,
        tipoCambio,
      });
    } catch (err) {
      console.error("No se pudo calcular el efectivo de la quincena:", err);
    }
    const avisosEfectivo = [
      efectivo && { efectivo, id: `efectivo-quincena-${efectivo.periodoKey}`, prefijo: "" },
      pruebaEfectivo && {
        efectivo: pruebaEfectivo.efectivo,
        id: `efectivo-prueba-${pruebaEfectivo.creadaEnMs}`,
        prefijo: `Prueba (como si fuera ${formatDateDisplay(pruebaEfectivo.efectivo.fechaCobro)}) · `,
        creadaEnMs: pruebaEfectivo.creadaEnMs,
      },
    ].filter(Boolean);
    for (const { efectivo, id, prefijo, creadaEnMs } of avisosEfectivo) {
      list.push({
        id,
        ...(creadaEnMs ? { creadaEnMs } : {}),
        agenteId: "asistente-personal",
        icon: Wallet,
        icono: Wallet,
        color: "var(--sage)",
        tipo: "alerta",
        tipoNotif: "recordatorio",
        titulo: `${prefijo}${efectivo.esManana ? "Mañana cobras: saca" : "Saca"} ${formatMoneyNotif(efectivo.total)} en efectivo`,
        subtitulo: `${efectivo.partidas.map((p) => `${p.nombre} ${formatMoneyNotif(p.monto)}`).join(" · ")}.`,
        dias: efectivo.esManana ? 1 : 0,
        tab: "checklist-pagos",
        periodoObjetivo: efectivo.periodo,
      });
    }

    const tiemposGuardados = leerTiemposNotif();
    let huboCambioTiempos = false;

    const conTiempo = list.map((n) => {
      const claveTiempo = n.id;
      let ts = extraerMsTimestamp(n.creadaEnMs);
      if (ts != null) {
        ts = Math.min(ts, ahoraMs);
      } else if (typeof tiemposGuardados[claveTiempo] === "number" && Number.isFinite(tiemposGuardados[claveTiempo])) {
        ts = Math.min(tiemposGuardados[claveTiempo], ahoraMs);
      } else {
        // Si es una notificación recién recibida sin fecha histórica previa, registra el instante actual.
        ts = n.dias < 0 ? hoyBaseMs + n.dias * 86400000 : ahoraMs;
        tiemposGuardados[claveTiempo] = ts;
        huboCambioTiempos = true;
      }
      return { ...n, timestampMs: Number.isFinite(ts) ? ts : ahoraMs };
    });

    if (huboCambioTiempos) {
      guardarTiemposNotif(tiemposGuardados);
    }

    // Ordenar estrictamente de la más reciente (arriba) a la más vieja (abajo), igual que Facebook
    return [...conTiempo].sort((a, b) => {
      const diff = (Number(b.timestampMs) || 0) - (Number(a.timestampMs) || 0);
      if (diff !== 0) return diff;
      return String(a.id || "").localeCompare(String(b.id || ""));
    });
  }, [prestamos, tarjetas, membresias, contratos, movimientos, products, entidades, eventos, fuentesIngreso, presupuesto, presupuestoYear, seguros, categoriasGasto, ingresosPuntuales, ingresosReportados, ajustesPresupuesto, sugerenciasInversion, diasCobro, habitosPenalizaciones, versiculoHoy, habitos, habitosRegistro, estrategiaDeudas, tipoCambio, inflacionRD, isOwner, checklistTodos, saludControles, renovaciones, liquidezTarjetaConfig, planCombustible, pruebaEfectivo]);
}

export function etiquetaDias(dias, tipoNotif) {
  if (tipoNotif === "exito") return { label: "Completado", color: "var(--sage)", bg: "var(--sage-bg)" };
  if (dias <= 0) return { label: "Hoy", color: "var(--stamp)", bg: "var(--stamp-bg)" };
  if (dias === 1) return { label: "Mañana", color: "var(--stamp)", bg: "var(--stamp-bg)" };
  if (dias <= 3) return { label: `En ${dias} días`, color: "var(--amber)", bg: "var(--amber-bg)" };
  return { label: `En ${dias} días`, color: "var(--ink-soft)", bg: "var(--line-soft)" };
}

export const NOTIF_LEIDAS_KEY = "smart-finance-notif-leidas";
export const NOTIF_LEIDAS_EVENT = "smart-finance-notif-leidas-changed";
export const NOTIF_ABIERTAS_KEY = "smart-finance-notif-abiertas";
export const NOTIF_ABIERTAS_EVENT = "smart-finance-notif-abiertas-changed";

export function firmaNotificacion(n) {
  return `${n.id}:${n.dias}`;
}

export function leerNotifLeidas() {
  try {
    return new Set(JSON.parse(localStorage.getItem(NOTIF_LEIDAS_KEY) || "[]"));
  } catch {
    return new Set();
  }
}

export function guardarNotifLeidas(setLeidas) {
  try {
    localStorage.setItem(NOTIF_LEIDAS_KEY, JSON.stringify([...setLeidas]));
  } catch {
    // localStorage no disponible
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(NOTIF_LEIDAS_EVENT));
  }
}

export function leerNotifAbiertas() {
  try {
    return new Set(JSON.parse(localStorage.getItem(NOTIF_ABIERTAS_KEY) || "[]"));
  } catch {
    return new Set();
  }
}

export function guardarNotifAbiertas(setAbiertas) {
  try {
    localStorage.setItem(NOTIF_ABIERTAS_KEY, JSON.stringify([...setAbiertas]));
  } catch {
    // localStorage no disponible
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(NOTIF_ABIERTAS_EVENT));
  }
}

export function marcarNotifComoAbierta(n) {
  const f = firmaNotificacion(n);
  const abiertas = leerNotifAbiertas();
  if (!abiertas.has(f)) {
    abiertas.add(f);
    guardarNotifAbiertas(abiertas);
  }
  const leidas = leerNotifLeidas();
  if (!leidas.has(f)) {
    leidas.add(f);
    guardarNotifLeidas(leidas);
  }
  return abiertas;
}

export function alternarNotifAbierta(n) {
  const f = firmaNotificacion(n);
  const abiertas = leerNotifAbiertas();
  if (abiertas.has(f)) {
    abiertas.delete(f);
  } else {
    abiertas.add(f);
  }
  guardarNotifAbiertas(abiertas);
  return abiertas;
}

export function marcarTodasNotifComoLeidas(notificaciones = []) {
  const nuevo = leerNotifLeidas();
  let cambio = false;
  for (const n of notificaciones) {
    const f = firmaNotificacion(n);
    if (!nuevo.has(f)) {
      nuevo.add(f);
      cambio = true;
    }
  }
  if (cambio) {
    guardarNotifLeidas(nuevo);
  }
  return nuevo;
}

export function marcarTodasNotifComoAbiertas(notificaciones = []) {
  const leidas = marcarTodasNotifComoLeidas(notificaciones);
  const abiertas = leerNotifAbiertas();
  let cambio = false;
  for (const n of notificaciones) {
    const f = firmaNotificacion(n);
    if (!abiertas.has(f)) {
      abiertas.add(f);
      cambio = true;
    }
  }
  if (cambio) {
    guardarNotifAbiertas(abiertas);
  }
  return { leidas, abiertas };
}

export default function NotificationBell({ prestamos, tarjetas, membresias, contratos, movimientos, products, entidades, fuentesIngreso, eventos, presupuesto, presupuestoYear, seguros, onNavigate, categoriasGasto, ingresosPuntuales, ingresosReportados = [], ajustesPresupuesto, sugerenciasInversion, diasCobro, habitosPenalizaciones, versiculoHoy, habitos, habitosRegistro, estrategiaDeudas, tipoCambio, isOwner = false, checklistTodos, saludControles = [], comprasProrateadas = [], renovaciones = [], liquidezTarjetaConfig = null, planCombustible = null }) {
  const [open, setOpen] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [emailConfig, setEmailConfig] = useState(undefined);
  const [emailInput, setEmailInput] = useState("");
  const [savingEmail, setSavingEmail] = useState(false);
  const [leidas, setLeidas] = useState(() => leerNotifLeidas());
  const [abiertas, setAbiertas] = useState(() => leerNotifAbiertas());
  const [nowMs, setNowMs] = useState(() => Date.now());
  const ref = useRef(null);
  const [contratoParaPresupuestar, setContratoParaPresupuestar] = useState(null);
  const [showModalNoPresupuestados, setShowModalNoPresupuestados] = useState(false);
  const [pedidoAprobar, setPedidoAprobar] = useState(null);
  const [reporteIngresoModal, setReporteIngresoModal] = useState(null);
  const notificaciones = useNotificaciones({ prestamos, tarjetas, membresias, contratos, movimientos, products, entidades, eventos, fuentesIngreso, presupuesto, presupuestoYear, seguros, categoriasGasto, ingresosPuntuales, ingresosReportados, ajustesPresupuesto, sugerenciasInversion, diasCobro, habitosPenalizaciones, versiculoHoy, habitos, habitosRegistro, estrategiaDeudas, tipoCambio, isOwner, checklistTodos, saludControles, renovaciones, liquidezTarjetaConfig, planCombustible });

  const firma = firmaNotificacion;
  const noLeidas = notificaciones.filter((n) => !leidas.has(firma(n)));
  const cantidadSinAbrir = notificaciones.filter((n) => !abiertas.has(firma(n))).length;

  useEffect(() => {
    const syncLeidas = () => setLeidas(leerNotifLeidas());
    const syncAbiertas = () => setAbiertas(leerNotifAbiertas());
    window.addEventListener(NOTIF_LEIDAS_EVENT, syncLeidas);
    window.addEventListener(NOTIF_ABIERTAS_EVENT, syncAbiertas);
    window.addEventListener("storage", syncLeidas);
    window.addEventListener("storage", syncAbiertas);
    return () => {
      window.removeEventListener(NOTIF_LEIDAS_EVENT, syncLeidas);
      window.removeEventListener(NOTIF_ABIERTAS_EVENT, syncAbiertas);
      window.removeEventListener("storage", syncLeidas);
      window.removeEventListener("storage", syncAbiertas);
    };
  }, []);

  useEffect(() => {
    // La insignia del sistema está disponible principalmente cuando la PWA
    // está instalada (por ejemplo, como app de escritorio en Chrome o Edge).
    if (typeof navigator === "undefined") return;
    try {
      if (noLeidas.length > 0 && typeof navigator.setAppBadge === "function") {
        Promise.resolve(navigator.setAppBadge(noLeidas.length)).catch(() => {});
      } else if (noLeidas.length === 0 && typeof navigator.clearAppBadge === "function") {
        Promise.resolve(navigator.clearAppBadge()).catch(() => {});
      }
    } catch (e) {
      // El navegador puede no tener soporte para insignias de aplicaciones.
    }
  }, [noLeidas.length]);

  const marcarLeida = (n) => {
    const nextAbiertas = marcarNotifComoAbierta(n);
    setAbiertas(nextAbiertas);
    setLeidas(leerNotifLeidas());
  };

  const marcarTodasAlAbrir = () => {
    if (notificaciones.length > 0) {
      const actualizadas = marcarTodasNotifComoLeidas(notificaciones);
      setLeidas(actualizadas);
    }
  };

  const marcarTodasComoAbiertas = () => {
    const { leidas: nextLeidas, abiertas: nextAbiertas } = marcarTodasNotifComoAbiertas(notificaciones);
    setLeidas(nextLeidas);
    setAbiertas(nextAbiertas);
  };

  // Si ya está abierta la bandeja y llega una nueva notificación mientras el usuario la revisa,
  // también se considera revisada para mantener el comportamiento tipo Facebook/Instagram.
  useEffect(() => {
    if (!open) return;
    setNowMs(Date.now());
    const id = setInterval(() => setNowMs(Date.now()), 60000);
    return () => clearInterval(id);
  }, [open]);

  useEffect(() => {
    if (!open || notificaciones.length === 0) return;
    const hayPendientes = notificaciones.some((n) => !leidas.has(firma(n)));
    if (hayPendientes) {
      const actualizadas = marcarTodasNotifComoLeidas(notificaciones);
      setLeidas(actualizadas);
    }
  }, [open, notificaciones, leidas]);

  useEffect(() => {
    const unsub = watchNotifConfig(setEmailConfig, () => {});
    return () => unsub();
  }, []);

  const handleSaveEmail = async () => {
    if (!emailInput.trim()) return;
    setSavingEmail(true);
    try {
      await saveNotifConfig(emailInput.trim());
      setShowSettings(false);
    } finally {
      setSavingEmail(false);
    }
  };

  const codigoEmpleado = (fuentesIngreso || []).find((f) => f.estado === "Activo" && f.codigoEmpleado)?.codigoEmpleado || "";

  const pedirPorWhatsapp = (n, e) => {
    e.stopPropagation();
    if (!n.whatsapp?.telefono) return;
    const msg = n.whatsapp.esFarmacia
      ? construirMensajePedidoFarmacia(
          { name: n.whatsapp.producto, cantidadPedidoAuto: n.whatsapp.cantidad },
          { name: n.whatsapp.entidadNombre },
          { cantidad: n.whatsapp.cantidad, codigoEmpleado }
        )
      : (() => {
          const partes = [`Hola, quisiera pedir: ${n.whatsapp.producto}.`];
          if (codigoEmpleado) partes.push(`Código de empleado: ${codigoEmpleado}.`);
          return partes.join(" ");
        })();

    window.open(formatWhatsappUrl(n.whatsapp.telefono, msg), "_blank");
  };

  useEffect(() => {
    const onClickOutside = (e) => {
      if (ref.current && !ref.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  return (
    <div ref={ref} style={{ position: "relative" }}>
      <button
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) {
            marcarTodasAlAbrir();
          }
        }}
        title="Notificaciones"
        style={{
          position: "relative",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          width: 34,
          height: 34,
          border: "1px solid var(--line)",
          borderRadius: 8,
          background: open ? "var(--sage-bg)" : "var(--card)",
          color: open ? "var(--sage)" : "var(--ink-soft)",
          cursor: "pointer",
        }}
      >
        <div style={{ position: "relative", display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
          <IconoCampana active={open} size={17} />
          {noLeidas.length > 0 && (
            <span
              className="despensa-mono"
              style={{
                position: "absolute",
                top: -5,
                right: -7,
                minWidth: 15,
                height: 15,
                padding: "0 3px",
                borderRadius: 10,
                background: "var(--stamp)",
                color: "#fff",
                fontSize: 9,
                fontWeight: 700,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                border: "1.5px solid var(--card)",
                lineHeight: 1,
                pointerEvents: "none",
              }}
            >
              {noLeidas.length > 99 ? "99+" : noLeidas.length}
            </span>
          )}
        </div>
      </button>

      {open && (
        <div
          style={{
            position: "absolute",
            top: "calc(100% + 8px)",
            right: 0,
            width: "min(395px, calc(100vw - 16px))",
            maxHeight: 420,
            overflowY: "auto",
            background: "var(--card)",
            border: "1px solid var(--line)",
            borderRadius: 10,
            boxShadow: "0 8px 24px rgba(0,0,0,0.16)",
            zIndex: 50,
          }}
        >
          <div style={{ padding: "10px 12px", borderBottom: "1px solid var(--line-soft)", fontSize: 12.5, fontWeight: 600, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <Bell size={13} /> Notificaciones
            </span>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              {cantidadSinAbrir > 0 && (
                <button
                  onClick={marcarTodasComoAbiertas}
                  style={{
                    background: "transparent",
                    border: "none",
                    color: "var(--blue)",
                    fontSize: 11,
                    fontWeight: 600,
                    cursor: "pointer",
                    padding: "2px 4px",
                  }}
                >
                  Marcar leídas
                </button>
              )}
              <button
                onClick={() => {
                  setEmailInput(emailConfig?.email || "");
                  setShowSettings((s) => !s);
                }}
                title="Configurar aviso diario por correo"
                style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 22, height: 22, background: "transparent", color: "var(--ink-soft)", border: "none", cursor: "pointer" }}
              >
                <Settings size={13} />
              </button>
            </div>
          </div>

          {showSettings && (
            <div style={{ padding: 12, borderBottom: "1px solid var(--line-soft)", background: "var(--paper)" }}>
              <div style={{ fontSize: 11.5, color: "var(--ink-soft)", marginBottom: 8, display: "flex", alignItems: "center", gap: 5 }}>
                <Mail size={12} /> Recibe un resumen diario de estas alertas por correo
              </div>
              <div style={{ display: "flex", gap: 6 }}>
                <input
                  type="email"
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  placeholder="tu@correo.com"
                  style={{ flex: 1, padding: "6px 8px", border: "1px solid var(--line)", borderRadius: 6, fontSize: 12 }}
                />
                <button
                  onClick={handleSaveEmail}
                  disabled={savingEmail}
                  style={{ padding: "6px 10px", fontSize: 12, fontWeight: 500, background: "var(--sage)", color: "#fff", border: "none", borderRadius: 6, cursor: "pointer" }}
                >
                  {savingEmail ? "…" : "Guardar"}
                </button>
              </div>
            </div>
          )}

          {notificaciones.length === 0 ? (
            <div style={{ padding: "24px 14px", textAlign: "center", fontSize: 12.5, color: "var(--ink-soft)" }}>
              No tienes alertas próximas en los siguientes {UMBRAL_DIAS} días.
            </div>
          ) : (
            notificaciones.map((n) => {
              const agente = obtenerAgenteDeNotificacion(n);
              const badge = obtenerBadgeDeNotificacion(n);
              const f = firma(n);
              const yaAbierta = abiertas.has(f);
              const rowBg = yaAbierta ? "transparent" : "var(--notif-unread-bg)";
              return (
                <div
                  key={n.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    marcarLeida(n);
                    if (n.esReportarIngresoQuincena && n.reporteIngresoData) {
                      setReporteIngresoModal(n.reporteIngresoData);
                      setOpen(false);
                      return;
                    }
                    if (n.esGastosNoPresupuestados) {
                      setShowModalNoPresupuestados(true);
                      setOpen(false);
                      return;
                    }
                    onNavigate(n.tab, n.periodoObjetivo, n.productId);
                    setOpen(false);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      marcarLeida(n);
                      if (n.esReportarIngresoQuincena && n.reporteIngresoData) {
                        setReporteIngresoModal(n.reporteIngresoData);
                        setOpen(false);
                        return;
                      }
                      if (n.esGastosNoPresupuestados) {
                        setShowModalNoPresupuestados(true);
                        setOpen(false);
                        return;
                      }
                      onNavigate(n.tab, n.periodoObjetivo, n.productId);
                      setOpen(false);
                    }
                  }}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    width: "100%",
                    minHeight: 78,
                    padding: "9px 10px 9px 12px",
                    background: rowBg,
                    border: "none",
                    borderTop: "1px solid var(--line-soft)",
                    cursor: "pointer",
                    textAlign: "left",
                    transition: "background-color 150ms ease",
                  }}
                >
                  <EmpleadoAvatar
                    agente={agente}
                    size={46}
                    interactive
                    badge={{
                      Icon: badge.Icon,
                      bgColor: badge.bgColor,
                      borderColor: yaAbierta ? "var(--card)" : "var(--notif-unread-bg)",
                    }}
                  />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: 12.5,
                        fontWeight: yaAbierta ? 600 : 700,
                        color: "var(--ink)",
                        lineHeight: 1.26,
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                    >
                      {n.titulo}
                    </div>
                    {n.subtitulo && (
                      <div
                        style={{
                          fontSize: 11.2,
                          lineHeight: 1.3,
                          marginTop: 2,
                          color: n.noPresupuestado || n.esGastosNoPresupuestados ? "var(--amber)" : "var(--ink-soft)",
                          fontWeight: n.noPresupuestado || n.esGastosNoPresupuestados ? 600 : 400,
                          display: "-webkit-box",
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: "vertical",
                          overflow: "hidden",
                        }}
                      >
                        {n.subtitulo}
                      </div>
                    )}
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        flexWrap: "wrap",
                        gap: 6,
                        marginTop: 4,
                      }}
                    >
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: yaAbierta ? 400 : 600,
                          color: yaAbierta ? "var(--ink-soft)" : "var(--blue)",
                        }}
                      >
                        {tiempoRelativoNotificacion(n.timestampMs, nowMs)}
                      </span>
                      <span style={{ fontSize: 10.5, color: "var(--ink-soft)" }}>
                        · <span style={{ color: agente.colorAcento, fontWeight: 500 }}>{agente.nombreCorto}</span>
                      </span>
                      {n.esReportarIngresoQuincena && n.reporteIngresoData && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            marcarLeida(n);
                            setReporteIngresoModal(n.reporteIngresoData);
                            setOpen(false);
                          }}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 3,
                            padding: "2px 8px",
                            fontSize: 10,
                            fontWeight: 700,
                            borderRadius: 5,
                            background: "var(--sage)",
                            color: "#fff",
                            border: "none",
                            cursor: "pointer",
                          }}
                          title="Reportar ingreso neto definitivo para el presupuesto"
                        >
                          <Wallet size={10} /> Reportar ingreso
                        </button>
                      )}
                      {n.esGastosNoPresupuestados && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            marcarLeida(n);
                            setShowModalNoPresupuestados(true);
                            setOpen(false);
                          }}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 3,
                            padding: "2px 7px",
                            fontSize: 10,
                            fontWeight: 600,
                            borderRadius: 5,
                            background: "var(--amber-bg)",
                            color: "var(--amber)",
                            border: "1px solid var(--amber)",
                            cursor: "pointer",
                          }}
                          title="Abrir resumen de gastos no presupuestados"
                        >
                          <Receipt size={10} /> Ver resumen
                        </button>
                      )}
                      {n.noPresupuestado && n.contrato && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            marcarLeida(n);
                            setContratoParaPresupuestar(n.contrato);
                          }}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 3,
                            padding: "2px 7px",
                            fontSize: 10,
                            fontWeight: 600,
                            borderRadius: 5,
                            background: "var(--amber-bg)",
                            color: "var(--amber)",
                            border: "1px solid var(--amber)",
                            cursor: "pointer",
                          }}
                          title="Presupuestar monto estimado para este servicio"
                        >
                          <Plus size={10} /> Presupuestar
                        </button>
                      )}
                      {n.aprobarPedido && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            marcarLeida(n);
                            setPedidoAprobar(n.aprobarPedido);
                            setOpen(false);
                          }}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 3,
                            padding: "2px 7px",
                            fontSize: 10,
                            fontWeight: 700,
                            borderRadius: 5,
                            background: "var(--sage)",
                            color: "#fff",
                            border: "none",
                            cursor: "pointer",
                          }}
                          title="Aprobar pedido y generar compra prorateada en 4 quincenas (nómina)"
                        >
                          <CheckCircle2 size={10} /> Aprobar
                        </button>
                      )}
                    </div>
                  </div>
                  {n.whatsapp && (
                    <button
                      onClick={(e) => pedirPorWhatsapp(n, e)}
                      title="Pedir por WhatsApp"
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        width: 26,
                        height: 26,
                        flexShrink: 0,
                        background: "var(--sage-bg)",
                        color: "var(--sage)",
                        border: "none",
                        borderRadius: 6,
                        cursor: "pointer",
                      }}
                    >
                      <MessageCircle size={13} />
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {contratoParaPresupuestar && (
        <ModalPresupuestarServicio
          isOpen={!!contratoParaPresupuestar}
          onClose={() => setContratoParaPresupuestar(null)}
          contrato={contratoParaPresupuestar}
          year={presupuestoYear}
        />
      )}

      {showModalNoPresupuestados && (
        <ModalResumenGastosNoPresupuestados
          isOpen={showModalNoPresupuestados}
          onClose={() => setShowModalNoPresupuestados(false)}
          presupuesto={presupuesto}
          movimientos={movimientos}
          categoriasGasto={categoriasGasto}
          diasCobro={diasCobro}
          presupuestoYear={presupuestoYear}
          onNavigate={onNavigate}
        />
      )}
      {pedidoAprobar && (
        <ModalAprobarPedidoFarmacia
          producto={pedidoAprobar.producto}
          entidadNombre={pedidoAprobar.entidadNombre}
          categoriasGasto={categoriasGasto}
          comprasProrateadas={comprasProrateadas}
          onClose={() => setPedidoAprobar(null)}
        />
      )}
      {reporteIngresoModal && (
        <ModalReportarIngresoQuincena
          isOpen={!!reporteIngresoModal}
          onClose={() => setReporteIngresoModal(null)}
          periodo={reporteIngresoModal.periodo}
          fechaCobro={reporteIngresoModal.fechaCobro}
          montoEstimado={reporteIngresoModal.montoEstimado}
          reporteExistente={(ingresosReportados || []).find(
            (r) => r && r.periodoKey === reporteIngresoModal.periodoKey
          )}
        />
      )}
    </div>
  );
}
