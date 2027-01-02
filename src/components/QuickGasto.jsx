import React, { useState, useRef, useMemo } from "react";
import {
  X,
  Check,
  TrendingDown,
  Fuel,
  SquareParking,
  UtensilsCrossed,
  Coffee,
  Dumbbell,
  Church,
  Wrench,
  Car,
  Landmark,
  Scissors,
  HeartPulse,
  Stethoscope,
  Pill,
  Repeat,
  CreditCard,
  Wifi,
  Home,
  ShoppingBag,
  Shirt,
  GraduationCap,
  Baby,
  Dog,
  Gift,
  Plane,
  Bus,
  Music,
  Film,
  Gamepad2,
  BookOpen,
  Receipt,
  WashingMachine,
  Refrigerator,
  Tv,
  Fan,
  Flame,
  Zap,
  Lock,
  Briefcase,
} from "lucide-react";
import { addMovimiento, addPrestamo } from "../lib/db";
import { GASTO_CATS_VARIABLE, GASTO_CATS_FIJO } from "../lib/categorias";
import { esCategoriaNoEsencial, evaluarCoberturaPuntosNoEsencial } from "../lib/noEsenciales";
import { calcularFechaPagoTarjeta, categoriaPermitidaEnTarjeta } from "../lib/tarjetaCiclos";
import { evaluarConsumoConTarjeta, normalizarConfigLiquidezTarjeta } from "../lib/liquidezTarjetaQuincena";
import { quincenaDeFecha, consumoPresupuestoConTarjeta } from "../lib/presupuestoConsumo";
import { periodoActualConfigurado } from "../lib/quincenaConfig";
import { iconoParaCategoria } from "../lib/categoriaIconos";
import TarjetasApiladas from "./TarjetasApiladas.jsx";
import AvisoCargaCombustible, { confirmarCargaCombustible } from "./AvisoCargaCombustible.jsx";
import { evaluarCargaCombustible } from "../lib/combustiblePlan";
import { calcularSaldosCuentas, evaluarCuentasParaPago } from "../lib/cuentasSaldo";
import { evaluarProgramasParaMovimiento, formatearSaldoLealtad } from "../lib/programasLealtad";

const ICONOS_CATEGORIA = {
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

const METODOS = ["Efectivo", "Transferencia", "Tarjeta de crédito", "Débito", "Otro"];

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function offsetDateStr(dias = 0) {
  const d = new Date();
  d.setDate(d.getDate() + dias);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function lastFridayStr() {
  const d = new Date();
  const dow = d.getDay();
  const diff = dow === 5 ? 7 : ((dow + 2) % 7);
  d.setDate(d.getDate() - diff);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function formatMoney(n) {
  return `$${(Number(n) || 0).toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatDateDisplay(dateStr) {
  if (!dateStr) return "";
  const [y, m, d] = dateStr.split("-");
  return `${d}/${m}/${y}`;
}

export default function QuickGasto({
  categoriasGasto,
  onClose,
  tarjetas,
  entidades = [],
  cuentas = [],
  prestamos = [],
  movimientos,
  presupuesto,
  presupuestoYear,
  diasCobro,
  puntos = 0,
  puntosHistorial = [],
  initialModo = "gasto",
  fuentesIngreso = [],
  ingresosPuntuales = [],
  ingresosReportados = [],
  contratos = [],
  eventos = [],
  renovaciones = [],
  checklistTodos = {},
  tipoCambio,
  liquidezTarjetaConfig = null,
  programasLealtad = [],
  planCombustible = null,
}) {
  const [modo, setModo] = useState(initialModo === "microcredito" ? "microcredito" : "gasto"); // "gasto" | "microcredito"
  const [categoria, setCategoria] = useState("");
  const [monto, setMonto] = useState("");
  const [metodoPago, setMetodoPago] = useState("Efectivo");
  const [tarjetaId, setTarjetaId] = useState("");
  const [entidadId, setEntidadId] = useState("");
  const [cuentaOrigenId, setCuentaOrigenId] = useState("");
  const [nota, setNota] = useState("");
  const [combustibleTipo, setCombustibleTipo] = useState("trabajo");
  const [microConcepto, setMicroConcepto] = useState("");
  const [microAcreedor, setMicroAcreedor] = useState("");
  const [microFechaConsumo, setMicroFechaConsumo] = useState(() => todayStr());
  const [microFechaLimite, setMicroFechaLimite] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [guardado, setGuardado] = useState(false);
  const montoInputRef = useRef(null);

  const handleSelectCategoria = (cat) => {
    setCategoria(cat);
    // Propone el método por defecto de la categoría (se puede cambiar abajo).
    const metodoCat = (categoriasGasto || []).find((c) => c.nombre === cat)?.metodoPagoDefault;
    if (metodoCat && METODOS.includes(metodoCat)) {
      setMetodoPago(metodoCat);
      if (metodoCat === "Tarjeta de crédito") {
        const esFuel = /^(combustible|gasolina|gasoil|di[eé]sel)$/i.test(cat);
        const delPlan = esFuel && tarjetasActivas.find((t) => t.id === planCombustible?.tarjetaId);
        const unica = tarjetasActivas.length === 1 ? tarjetasActivas[0] : null;
        if (!tarjetaId && (delPlan || unica)) setTarjetaId((delPlan || unica).id);
      }
    }
    if (error === "Elige una categoría") {
      setError(null);
    }
    // Una vez elegida la categoría, enfocar el monto y desplegar el teclado en móviles
    setTimeout(() => {
      if (montoInputRef.current) {
        montoInputRef.current.focus();
        try {
          montoInputRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
        } catch (_) {}
      }
    }, 60);
  };

  const esCatCombustible = /^(combustible|gasolina|gasoil|di[eé]sel)$/i.test(String(categoria || "").trim());

  const tarjetasActivas = (tarjetas || []).filter((t) => t.estado === "Activa" && (t.tipoTarjeta || "Crédito") === "Crédito");

  const datosCarga =
    esCatCombustible && combustibleTipo === "trabajo" && planCombustible?.activo
      ? {
          config: planCombustible,
          monto: parseFloat(monto) || 0,
          fecha: todayStr(),
          conTarjeta: metodoPago === "Tarjeta de crédito",
          tarjetas: tarjetas || [],
          movimientos: movimientos || [],
          diasCobro,
        }
      : null;
  const evaluacionCarga = datosCarga ? evaluarCargaCombustible(datosCarga) : null;

  const requiereCuentaOrigen = metodoPago !== "Tarjeta de crédito" && (cuentas || []).length > 0;

  const evaluacionCuentas = useMemo(
    () => evaluarCuentasParaPago(cuentas || [], movimientos || [], parseFloat(monto) || 0, {}, prestamos || []),
    [cuentas, movimientos, prestamos, monto]
  );

  const cuentaOrigenSeleccionada = useMemo(() => {
    if (!cuentaOrigenId || cuentaOrigenId === "__SIN_CUENTA__") return null;
    return evaluacionCuentas.cuentas.find((c) => c.id === cuentaOrigenId) || null;
  }, [evaluacionCuentas.cuentas, cuentaOrigenId]);

  const categoriasPropias = (categoriasGasto || []).map((c) => c.nombre);
  const opciones = useMemo(() => {
    const base = categoriasPropias.length > 0 ? categoriasPropias : [...GASTO_CATS_VARIABLE, ...GASTO_CATS_FIJO];
    return Array.from(new Set([...base, ...(GASTO_CATS_VARIABLE || [])]));
  }, [categoriasPropias]);

  const esNoEsencialSel = useMemo(
    () => (categoria ? esCategoriaNoEsencial(categoriasGasto, categoria) : false),
    [categoriasGasto, categoria]
  );

  const coberturaPuntosSel = useMemo(() => {
    if (!esNoEsencialSel) return null;
    return evaluarCoberturaPuntosNoEsencial({
      categoria,
      monto: parseFloat(monto) || 0,
      fecha: todayStr(),
      puntosDisponibles: puntos,
      puntosHistorial,
      movimientos,
      diasCobro,
    });
  }, [esNoEsencialSel, categoria, monto, puntos, puntosHistorial, movimientos, diasCobro]);

  const liquidezCfg = useMemo(
    () => normalizarConfigLiquidezTarjeta(liquidezTarjetaConfig),
    [liquidezTarjetaConfig]
  );

  const evaluacionLiquidezTC = useMemo(() => {
    if (!liquidezCfg.activo || metodoPago !== "Tarjeta de crédito" || !tarjetaId) return null;
    const tarjetaElegida = tarjetasActivas.find((t) => t.id === tarjetaId);
    if (!tarjetaElegida) return null;
    return evaluarConsumoConTarjeta({
      tarjeta: tarjetaElegida,
      fechaConsumo: todayStr(),
      montoAdicional: parseFloat(monto) || 0,
      tarjetas,
      movimientos: movimientos || [],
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
      config: liquidezCfg,
    });
  }, [
    liquidezCfg,
    metodoPago,
    tarjetaId,
    tarjetasActivas,
    monto,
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
  ]);

  const entidadesConLealtad = useMemo(() => {
    const idsConPrograma = new Set(
      (programasLealtad || [])
        .filter((p) => p?.activo !== false && (p.tipoInstrumento === "membresia" || p.tipoInstrumento === "entidad") && p.entidadId)
        .map((p) => p.entidadId)
    );
    const lista = [...(entidades || [])].sort((a, b) => {
      const aHas = idsConPrograma.has(a.docId || a.id) ? 0 : 1;
      const bHas = idsConPrograma.has(b.docId || b.id) ? 0 : 1;
      if (aHas !== bHas) return aHas - bHas;
      return String(a.name || "").localeCompare(String(b.name || ""));
    });
    return { lista, idsConPrograma };
  }, [entidades, programasLealtad]);

  const puntosLealtadPreview = useMemo(() => {
    const amount = parseFloat(monto) || 0;
    if (modo !== "gasto" || amount <= 0 || !Array.isArray(programasLealtad) || programasLealtad.length === 0) {
      return [];
    }
    const entidadSel = (entidades || []).find((e) => (e.docId || e.id) === entidadId) || null;
    return evaluarProgramasParaMovimiento(
      {
        type: "Gasto",
        category: categoria || "",
        amount,
        description: nota.trim(),
        tarjetaId: metodoPago === "Tarjeta de crédito" ? tarjetaId : null,
        monedaTarjeta: metodoPago === "Tarjeta de crédito" ? "RDS" : null,
        entidadId: entidadId || null,
        entidadName: entidadSel?.name || "",
      },
      programasLealtad,
      Number(tipoCambio) || 60
    );
  }, [modo, monto, categoria, nota, metodoPago, tarjetaId, entidadId, entidades, programasLealtad, tipoCambio]);

  const handleGuardarMicro = async () => {
    const concepto = microConcepto.trim();
    const acreedor = microAcreedor.trim();
    const amount = parseFloat(monto);
    if (!concepto && !acreedor) {
      setError("Indica qué fue (ej. Desayuno) o a quién le debes (ej. Mi madre)");
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      setError("Ingresa un monto válido");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await addPrestamo({
        numero: "",
        esMicrocredito: true,
        concepto: concepto || (acreedor ? `Préstamo de ${acreedor}` : "Microcrédito"),
        acreedor,
        fechaConsumo: microFechaConsumo || todayStr(),
        tipo: "Microcrédito",
        entidadId: null,
        entidadName: acreedor,
        montoAprobado: amount,
        plazo: 1,
        plazoUnidad: "meses",
        tasaInteres: null,
        cuota: null,
        fechaInicio: microFechaConsumo || todayStr(),
        estado: "Activo",
        notas: nota.trim(),
        notificarWhatsapp: false,
        frecuenciaCuota: "Fecha límite",
        fechaLimite: microFechaLimite || null,
        metodoPago: "Efectivo",
        acreditarEnCuenta: false,
      });
      setGuardado(true);
      setTimeout(() => onClose(), 900);
    } catch (err) {
      setError(err.message || String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleGuardar = async () => {
    if (!categoria) {
      setError("Elige una categoría");
      return;
    }
    const amount = parseFloat(monto);
    if (!Number.isFinite(amount) || amount <= 0) {
      setError("Ingresa un monto válido");
      return;
    }
    if (esNoEsencialSel && coberturaPuntosSel && !coberturaPuntosSel.cubre) {
      setError(
        `Categoría no esencial (Deseo): necesitas ${coberturaPuntosSel.puntosNecesarios.toLocaleString("es")} pts generados para cubrir "${categoria}" y tienes ${coberturaPuntosSel.puntosDisponibles.toLocaleString("es")} pts disponibles.`
      );
      return;
    }
    if (metodoPago === "Tarjeta de crédito" && !tarjetaId) {
      setError("Elige con qué tarjeta pagaste");
      return;
    }
    if (requiereCuentaOrigen && !cuentaOrigenId) {
      setError("Selecciona la cuenta desde donde vienen los fondos (o elige Efectivo / Sin descontar de mis cuentas)");
      return;
    }
    const cuentaOrigenIdReal =
      requiereCuentaOrigen && cuentaOrigenId && cuentaOrigenId !== "__SIN_CUENTA__" ? cuentaOrigenId : "";
    if (cuentaOrigenIdReal) {
      const saldos = calcularSaldosCuentas(cuentas, movimientos || [], prestamos || []);
      const ctaOrigen = (cuentas || []).find((c) => c.id === cuentaOrigenIdReal);
      const disponible = ctaOrigen ? saldos[ctaOrigen.id]?.saldoDisponible || 0 : 0;
      if (disponible + 0.001 < amount) {
        setError(
          `Fondos insuficientes en "${ctaOrigen?.nombre || "la cuenta"}": tienes ${formatMoney(disponible)} disponibles y el gasto es de ${formatMoney(amount)}.`
        );
        return;
      }
    }
    if (metodoPago === "Tarjeta de crédito" && tarjetaId) {
      const tarjetaElegida = tarjetasActivas.find((t) => t.id === tarjetaId);
      if (tarjetaElegida && !categoriaPermitidaEnTarjeta(tarjetaElegida, categoria)) {
        setError(`No puedes registrar gastos de "${categoria}" con la tarjeta ${tarjetaElegida.nombre} — esa categoría no está habilitada para ella.`);
        return;
      }
      // No dejar que se acumule más consumo de tarjeta sin pagar en la
      // quincena donde tocará pagarlo, si eso superaría el presupuesto de
      // esa categoría para esa quincena. El combustible de trabajo lo controla
      // su plan mensual: varias cargas caen en un mismo pago de tarjeta.
      if (tarjetaElegida && presupuesto && presupuestoYear && !datosCarga) {
        const info = calcularFechaPagoTarjeta(tarjetaElegida, todayStr());
        if (info) {
          const q = quincenaDeFecha(info.fechaPagoStr, diasCobro);
          if (q && q.year === presupuestoYear) {
            const resultado = consumoPresupuestoConTarjeta({
              presupuesto,
              movimientos: movimientos || [],
              categoria,
              year: q.year,
              month: q.month,
              quincena: q.quincena,
              diasCobro,
            });
            if (resultado && resultado.gastado + amount > resultado.presupuestado) {
              setError(
                `Ya tienes ${formatMoney(resultado.gastado)} de "${categoria}" sin pagar para la quincena donde tocará este pago (${formatDateDisplay(info.fechaPagoStr)}), de un presupuesto de ${formatMoney(resultado.presupuestado)}. Paga lo pendiente de esa tarjeta antes de seguir consumiendo en esta categoría.`
              );
              return;
            }
          }
        }
      }
      if (evaluacionLiquidezTC?.debeBloquear) {
        setError(
          `Este consumo excedería tu techo seguro de tarjetas para ${evaluacionLiquidezTC.periodoLabel} (pago ${evaluacionLiquidezTC.fechaPagoCorta}) por ${formatMoney(evaluacionLiquidezTC.excesoProyectado)}, afectando los ${formatMoney(evaluacionLiquidezTC.reservaEfectivo)} reservados en efectivo/transferencia. Puedes ajustar esta regla en Configuración.`
        );
        return;
      }
    }
    if (datosCarga && !(await confirmarCargaCombustible(datosCarga))) return;
    setSaving(true);
    setError(null);
    try {
      const tarjeta = tarjetasActivas.find((t) => t.id === tarjetaId);
      const entidadSel = entidadId ? (entidades || []).find((e) => (e.docId || e.id) === entidadId) : null;
      const cuentaOrigen = cuentaOrigenIdReal ? (cuentas || []).find((c) => c.id === cuentaOrigenIdReal) : null;
      const fecha = todayStr();
      await addMovimiento({
        type: "Gasto",
        category: categoria,
        amount,
        description: nota.trim(),
        date: fecha,
        clasificacion: GASTO_CATS_FIJO.includes(categoria) ? "Fijo" : "Variable",
        metodoPago: cuentaOrigenIdReal && metodoPago === "Efectivo" ? "Transferencia" : metodoPago,
        entidadId: entidadSel ? (entidadSel.docId || entidadSel.id) : null,
        entidadName: entidadSel ? entidadSel.name || "" : "",
        cuentaOrigenId: cuentaOrigenIdReal || null,
        cuentaOrigenNombre: cuentaOrigen ? cuentaOrigen.nombre : "",
        tarjetaId: metodoPago === "Tarjeta de crédito" ? tarjetaId : null,
        tarjetaNombre: metodoPago === "Tarjeta de crédito" ? tarjeta?.nombre || "" : "",
        monedaTarjeta: metodoPago === "Tarjeta de crédito" ? "RDS" : null,
        fechaPagoTarjeta:
          metodoPago === "Tarjeta de crédito" && tarjeta ? calcularFechaPagoTarjeta(tarjeta, fecha)?.fechaPagoStr || null : null,
        combustibleTipo: esCatCombustible ? combustibleTipo : null,
        origen: "rapido",
      });
      setGuardado(true);
      setTimeout(() => onClose(), 900);
    } catch (err) {
      setError(err.message || String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", zIndex: 300, display: "flex", alignItems: "flex-end" }}>
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%",
          background: "var(--card)",
          borderTop: "1px solid var(--line)",
          borderTopLeftRadius: 18,
          borderTopRightRadius: 18,
          padding: "10px 16px calc(env(safe-area-inset-bottom, 0px) + 20px)",
          maxHeight: "85vh",
          overflowY: "auto",
        }}
      >
        <div style={{ display: "flex", justifyContent: "center", marginBottom: 10 }}>
          <div style={{ width: 36, height: 4, borderRadius: 4, background: "var(--line)" }} />
        </div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
          <span className="despensa-tab-font" style={{ fontSize: 16, fontWeight: 700, display: "flex", alignItems: "center", gap: 7 }}>
            {modo === "microcredito" ? (
              <><Zap size={17} style={{ color: "var(--amber)" }} /> Microcrédito (pago único)</>
            ) : (
              <><TrendingDown size={17} style={{ color: "var(--stamp)" }} /> Registrar gasto</>
            )}
          </span>
          <button
            onClick={onClose}
            style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 28, height: 28, borderRadius: "50%", background: "var(--paper)", border: "none", color: "var(--ink-soft)", cursor: "pointer" }}
          >
            <X size={15} />
          </button>
        </div>

        {!guardado && (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, marginBottom: 14, background: "var(--paper)", padding: 4, borderRadius: 10, border: "1px solid var(--line)" }}>
            <button
              type="button"
              onClick={() => { setModo("gasto"); setError(null); }}
              style={{
                padding: "7px 10px",
                borderRadius: 7,
                border: "none",
                fontSize: 12.5,
                fontWeight: modo === "gasto" ? 700 : 500,
                background: modo === "gasto" ? "var(--card)" : "transparent",
                color: modo === "gasto" ? "var(--ink)" : "var(--ink-soft)",
                cursor: "pointer",
              }}
            >
              Gasto inmediato
            </button>
            <button
              type="button"
              onClick={() => { setModo("microcredito"); setError(null); }}
              style={{
                padding: "7px 10px",
                borderRadius: 7,
                border: "none",
                fontSize: 12.5,
                fontWeight: modo === "microcredito" ? 700 : 500,
                background: modo === "microcredito" ? "rgba(245, 158, 11, 0.16)" : "transparent",
                color: modo === "microcredito" ? "var(--amber)" : "var(--ink-soft)",
                cursor: "pointer",
              }}
            >
              Microcrédito (fiado)
            </button>
          </div>
        )}

        {guardado ? (
          <div style={{ textAlign: "center", padding: "1.5rem 0", color: "var(--sage)" }}>
            <Check size={28} style={{ marginBottom: 8 }} />
            <div style={{ fontSize: 14, fontWeight: 500 }}>
              {modo === "microcredito" ? "Microcrédito registrado (sin código PT)" : "Gasto registrado"}
            </div>
          </div>
        ) : modo === "microcredito" ? (
          <>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 10 }}>
              <div>
                <div className="despensa-tab-font" style={{ fontSize: 11, color: "var(--ink-soft)", textTransform: "uppercase", marginBottom: 4 }}>
                  ¿Qué fue?
                </div>
                <input
                  placeholder="Ej. Desayuno, préstamo"
                  value={microConcepto}
                  onChange={(e) => setMicroConcepto(e.target.value)}
                  style={{ width: "100%", padding: "10px 12px", border: "1px solid var(--line)", borderRadius: 9, fontSize: 13 }}
                />
              </div>
              <div>
                <div className="despensa-tab-font" style={{ fontSize: 11, color: "var(--ink-soft)", textTransform: "uppercase", marginBottom: 4 }}>
                  ¿A quién le debes?
                </div>
                <input
                  placeholder="Ej. Mi madre, colmado"
                  value={microAcreedor}
                  onChange={(e) => setMicroAcreedor(e.target.value)}
                  style={{ width: "100%", padding: "10px 12px", border: "1px solid var(--line)", borderRadius: 9, fontSize: 13 }}
                />
              </div>
            </div>

            <div className="despensa-tab-font" style={{ fontSize: 11, color: "var(--ink-soft)", textTransform: "uppercase", marginBottom: 4 }}>
              Monto (pago único)
            </div>
            <input
              className="despensa-mono"
              type="number"
              step="0.01"
              min="0"
              inputMode="decimal"
              placeholder="0.00"
              value={monto}
              onChange={(e) => setMonto(e.target.value)}
              style={{ width: "100%", padding: "11px 14px", border: "1.5px solid var(--amber)", borderRadius: 10, fontSize: 20, fontWeight: 600, marginBottom: 10, background: "var(--paper)" }}
            />

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 10 }}>
              <div>
                <div style={{ fontSize: 11, color: "var(--ink-soft)", marginBottom: 4 }}>¿Cuándo ocurrió?</div>
                <input
                  type="date"
                  value={microFechaConsumo}
                  onChange={(e) => setMicroFechaConsumo(e.target.value)}
                  style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 12.5, marginBottom: 4 }}
                />
                <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                  {[
                    { label: "Hoy", val: todayStr() },
                    { label: "Ayer", val: offsetDateStr(-1) },
                    { label: "Viernes", val: lastFridayStr() },
                  ].map((op) => (
                    <button
                      key={op.label}
                      type="button"
                      onClick={() => setMicroFechaConsumo(op.val)}
                      style={{ fontSize: 10, padding: "2px 7px", borderRadius: 6, border: "1px solid var(--line)", background: microFechaConsumo === op.val ? "rgba(245, 158, 11, 0.16)" : "var(--paper)", color: microFechaConsumo === op.val ? "var(--amber)" : "var(--ink-soft)", cursor: "pointer", fontWeight: 600 }}
                    >
                      {op.label}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <div style={{ fontSize: 11, color: "var(--ink-soft)", marginBottom: 4 }}>¿Cuándo pagar? (opc.)</div>
                <input
                  type="date"
                  value={microFechaLimite}
                  onChange={(e) => setMicroFechaLimite(e.target.value)}
                  style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 12.5, marginBottom: 4 }}
                />
                <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                  {[
                    { label: "Mañana", val: offsetDateStr(1) },
                    { label: "Hoy", val: todayStr() },
                    { label: "Sin fecha", val: "" },
                  ].map((op) => (
                    <button
                      key={op.label}
                      type="button"
                      onClick={() => setMicroFechaLimite(op.val)}
                      style={{ fontSize: 10, padding: "2px 7px", borderRadius: 6, border: "1px solid var(--line)", background: microFechaLimite === op.val ? "var(--sage-bg)" : "var(--paper)", color: microFechaLimite === op.val ? "var(--sage)" : "var(--ink-soft)", cursor: "pointer", fontWeight: 600 }}
                    >
                      {op.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <input
              placeholder="Nota (opcional)"
              value={nota}
              onChange={(e) => setNota(e.target.value)}
              style={{ width: "100%", padding: "10px 12px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, marginBottom: 12 }}
            />

            <button
              type="button"
              onClick={handleGuardarMicro}
              disabled={saving}
              style={{
                width: "100%",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 7,
                padding: "13px 16px",
                fontSize: 14,
                fontWeight: 600,
                background: "var(--amber)",
                color: "#fff",
                border: "none",
                borderRadius: 10,
                cursor: saving ? "not-allowed" : "pointer",
              }}
            >
              <Check size={16} /> {saving ? "Guardando…" : "Guardar microcrédito"}
            </button>
            {error && <div style={{ marginTop: 10, fontSize: 12, color: "var(--stamp)", textAlign: "center" }}>{error}</div>}
          </>
        ) : (
          <>
            <div className="despensa-tab-font" style={{ fontSize: 11, color: "var(--ink-soft)", textTransform: "uppercase", letterSpacing: "0.03em", marginBottom: 8 }}>
              Categoría
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 16 }}>
              {opciones.map((c) => {
                const Icon = ICONOS_CATEGORIA[iconoParaCategoria(c)] || Receipt;
                const seleccionada = categoria === c;
                const noEsencial = esCategoriaNoEsencial(categoriasGasto, c);
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => handleSelectCategoria(c)}
                    title={noEsencial ? `${c} · No esencial (requiere puntos generados)` : c}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 6,
                      padding: "8px 14px",
                      fontSize: 12.5,
                      fontWeight: seleccionada ? 700 : 500,
                      borderRadius: 20,
                      border: `1.5px solid ${seleccionada ? (noEsencial ? "var(--stamp)" : "var(--sage)") : "var(--line)"}`,
                      background: seleccionada ? (noEsencial ? "var(--stamp-bg)" : "var(--sage-bg)") : "var(--paper)",
                      color: seleccionada ? (noEsencial ? "var(--stamp)" : "var(--sage)") : "var(--ink)",
                      cursor: "pointer",
                      transition: "all 0.15s ease",
                      transform: seleccionada ? "scale(1.04)" : "scale(1)",
                    }}
                  >
                    <Icon size={13} />
                    {c}
                    {noEsencial && <Lock size={11} style={{ color: seleccionada ? "var(--stamp)" : "var(--amber)", flexShrink: 0 }} />}
                  </button>
                );
              })}
            </div>

            {esNoEsencialSel && coberturaPuntosSel && (
              <div
                style={{
                  marginBottom: 12,
                  padding: "9px 12px",
                  borderRadius: 9,
                  background: coberturaPuntosSel.cubre ? "var(--amber-bg)" : "var(--stamp-bg)",
                  border: `1px solid ${coberturaPuntosSel.cubre ? "var(--amber)" : "var(--stamp)"}`,
                  fontSize: 11.5,
                  color: "var(--ink)",
                }}
              >
                <div style={{ fontWeight: 700, display: "flex", alignItems: "center", gap: 6, color: coberturaPuntosSel.cubre ? "var(--amber)" : "var(--stamp)", marginBottom: 3 }}>
                  <Lock size={12} /> Categoría no esencial (Deseo) · Solo con puntos
                </div>
                <div style={{ color: "var(--ink-soft)", lineHeight: 1.45 }}>
                  Puntos disponibles: <strong className="despensa-mono">{coberturaPuntosSel.puntosDisponibles.toLocaleString("es")} pts</strong>
                  {coberturaPuntosSel.cupoCanjeadoDisponible > 0 && (
                    <> · Cupo ya canjeado: <strong className="despensa-mono">{formatMoney(coberturaPuntosSel.cupoCanjeadoDisponible)}</strong></>
                  )}
                  {(parseFloat(monto) || 0) > 0 && (
                    <> · Requiere: <strong className="despensa-mono">{coberturaPuntosSel.puntosNecesarios.toLocaleString("es")} pts</strong></>
                  )}
                </div>
                {!coberturaPuntosSel.cubre && (
                  <div style={{ marginTop: 4, fontWeight: 600, color: "var(--stamp)" }}>
                    Te faltan {coberturaPuntosSel.deficitPuntos.toLocaleString("es")} pts para poder usar "{categoria}".
                  </div>
                )}
              </div>
            )}

            {esCatCombustible && (
              <div
                style={{
                  marginBottom: 14,
                  padding: "10px 12px",
                  borderRadius: 10,
                  background: "var(--paper)",
                  border: "1px solid var(--line)",
                }}
              >
                <div
                  className="despensa-tab-font"
                  style={{
                    fontSize: 11,
                    color: "var(--ink-soft)",
                    textTransform: "uppercase",
                    letterSpacing: "0.03em",
                    marginBottom: 7,
                    display: "flex",
                    alignItems: "center",
                    gap: 5,
                  }}
                >
                  <Fuel size={12} style={{ color: "var(--blue)" }} />
                  Destino del combustible
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                  <button
                    type="button"
                    onClick={() => setCombustibleTipo("trabajo")}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 5,
                      padding: "8px 10px",
                      borderRadius: 8,
                      border: `1.5px solid ${combustibleTipo === "trabajo" ? "var(--blue)" : "var(--line)"}`,
                      background: combustibleTipo === "trabajo" ? "rgba(37, 99, 235, 0.1)" : "var(--card)",
                      color: combustibleTipo === "trabajo" ? "var(--blue)" : "var(--ink-soft)",
                      fontSize: 12,
                      fontWeight: combustibleTipo === "trabajo" ? 700 : 500,
                      cursor: "pointer",
                    }}
                  >
                    <Briefcase size={13} />
                    Trabajo (plan)
                  </button>
                  <button
                    type="button"
                    onClick={() => setCombustibleTipo("extra")}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 5,
                      padding: "8px 10px",
                      borderRadius: 8,
                      border: `1.5px solid ${combustibleTipo === "extra" ? "var(--amber)" : "var(--line)"}`,
                      background: combustibleTipo === "extra" ? "var(--amber-bg)" : "var(--card)",
                      color: combustibleTipo === "extra" ? "var(--amber)" : "var(--ink-soft)",
                      fontSize: 12,
                      fontWeight: combustibleTipo === "extra" ? 700 : 500,
                      cursor: "pointer",
                    }}
                  >
                    <Car size={13} />
                    Viaje extra
                  </button>
                </div>
                <div style={{ fontSize: 11, color: "var(--ink-soft)", marginTop: 6, lineHeight: 1.35 }}>
                  {combustibleTipo === "trabajo"
                    ? "Descuenta de tu presupuesto mensual rutinario de combustible para el trabajo."
                    : "Se registra aparte y no descuenta del presupuesto mensual de rutina laboral."}
                </div>
                <AvisoCargaCombustible evaluacion={evaluacionCarga} />
              </div>
            )}

            <div className="despensa-tab-font" style={{ fontSize: 11, color: "var(--ink-soft)", textTransform: "uppercase", letterSpacing: "0.03em", marginBottom: 8, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <span>Monto</span>
              {!categoria && (
                <span style={{ fontSize: 10, color: "var(--ink-soft)", fontWeight: 400, textTransform: "none" }}>
                  (Elige una categoría primero)
                </span>
              )}
            </div>
            <input
              ref={montoInputRef}
              className="despensa-mono"
              type="number"
              step="0.01"
              min="0"
              inputMode="decimal"
              placeholder="0.00"
              value={monto}
              onChange={(e) => setMonto(e.target.value)}
              style={{
                width: "100%",
                padding: "12px 14px",
                border: `1.5px solid ${categoria ? "var(--sage)" : "var(--line)"}`,
                borderRadius: 10,
                fontSize: 20,
                fontWeight: 600,
                marginBottom: 12,
                background: "var(--paper)",
                transition: "border-color 0.2s ease",
              }}
            />

            <div className="despensa-tab-font" style={{ fontSize: 11, color: "var(--ink-soft)", textTransform: "uppercase", letterSpacing: "0.03em", marginBottom: 8 }}>
              Método de pago
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 12 }}>
              {METODOS.map((m) => (
                <button
                  key={m}
                  onClick={() => {
                    setMetodoPago(m);
                    if (m !== "Tarjeta de crédito") {
                      setTarjetaId("");
                    } else {
                      setCuentaOrigenId("");
                    }
                    if (error && error.includes("cuenta")) setError(null);
                  }}
                  style={{
                    padding: "6px 11px",
                    fontSize: 11.5,
                    fontWeight: 500,
                    borderRadius: 8,
                    border: `1px solid ${metodoPago === m ? "var(--sage)" : "var(--line)"}`,
                    background: metodoPago === m ? "var(--sage-bg)" : "var(--paper)",
                    color: metodoPago === m ? "var(--sage)" : "var(--ink-soft)",
                    cursor: "pointer",
                  }}
                >
                  {m}
                </button>
              ))}
            </div>

            {requiereCuentaOrigen && (
              <div style={{ marginBottom: 12 }}>
                <div className="despensa-tab-font" style={{ fontSize: 11, color: "var(--ink)", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.03em", marginBottom: 6 }}>
                  Cuenta desde donde vienen los fondos *
                </div>
                <select
                  value={cuentaOrigenId}
                  onChange={(e) => {
                    const val = e.target.value;
                    setCuentaOrigenId(val);
                    if (val === "__SIN_CUENTA__") {
                      setMetodoPago("Efectivo");
                    } else if (val && metodoPago === "Efectivo") {
                      setMetodoPago("Transferencia");
                    }
                    if (error) setError(null);
                  }}
                  style={{
                    width: "100%",
                    padding: "10px 12px",
                    border: `1.5px solid ${!cuentaOrigenId ? "var(--amber)" : cuentaOrigenSeleccionada && !cuentaOrigenSeleccionada.suficiente ? "var(--stamp)" : "var(--sage)"}`,
                    borderRadius: 9,
                    fontSize: 13,
                    background: "var(--paper)",
                    color: "var(--ink)",
                  }}
                >
                  <option value="">— Selecciona la cuenta de origen —</option>
                  {evaluacionCuentas.cuentas.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre} ({c.entidadName || "Banco"}) — Disp: {formatMoney(c.saldoDisponible)} {c.suficiente ? "✓ Cubre" : `(Faltan ${formatMoney(c.faltante)})`}
                    </option>
                  ))}
                  <option value="__SIN_CUENTA__">Efectivo / Sin descontar de mis cuentas</option>
                </select>
                {cuentaOrigenSeleccionada && (
                  <div style={{ fontSize: 11.5, marginTop: 5, fontWeight: 600, color: cuentaOrigenSeleccionada.suficiente ? "var(--sage)" : "var(--stamp)" }}>
                    {cuentaOrigenSeleccionada.suficiente
                      ? `Disponible: ${formatMoney(cuentaOrigenSeleccionada.saldoDisponible)}${(parseFloat(monto) || 0) > 0 ? ` → Quedará en ${formatMoney(cuentaOrigenSeleccionada.saldoDisponible - (parseFloat(monto) || 0))}` : ""}`
                      : `Saldo insuficiente en ${cuentaOrigenSeleccionada.nombre}: solo tienes ${formatMoney(cuentaOrigenSeleccionada.saldoDisponible)} disponibles.`}
                  </div>
                )}
              </div>
            )}

            {metodoPago === "Tarjeta de crédito" && (
              <div style={{ marginBottom: 12 }}>
                <div className="despensa-tab-font" style={{ fontSize: 11, color: "var(--ink-soft)", textTransform: "uppercase", letterSpacing: "0.03em", marginBottom: 8 }}>
                  ¿Con qué tarjeta?
                </div>
                {tarjetasActivas.length === 0 ? (
                  <div style={{ fontSize: 12, color: "var(--stamp)" }}>No tienes tarjetas activas registradas.</div>
                ) : (
                  <div style={{ padding: "6px 0 26px" }}>
                    <TarjetasApiladas tarjetas={tarjetasActivas} entidades={entidades} onChangeFrente={(t) => setTarjetaId(t.id)} />
                    {tarjetasActivas.length > 1 && (
                      <div style={{ textAlign: "center", fontSize: 10.5, color: "var(--ink-soft)", marginTop: 14 }}>
                        Arrastra hacia abajo para cambiar de tarjeta
                      </div>
                    )}
                  </div>
                )}

                {evaluacionLiquidezTC && !evaluacionLiquidezTC.sinDatosIngreso && (
                  <div
                    style={{
                      marginTop: 8,
                      padding: "9px 11px",
                      borderRadius: 9,
                      background:
                        evaluacionLiquidezTC.nivel === "critico"
                          ? "var(--stamp-bg)"
                          : evaluacionLiquidezTC.nivel === "alerta"
                            ? "var(--amber-bg)"
                            : "var(--sage-bg)",
                      border: `1px solid ${
                        evaluacionLiquidezTC.nivel === "critico"
                          ? "var(--stamp)"
                          : evaluacionLiquidezTC.nivel === "alerta"
                            ? "var(--amber)"
                            : "var(--sage)"
                      }`,
                      fontSize: 11.5,
                      lineHeight: 1.45,
                    }}
                  >
                    <div
                      style={{
                        fontWeight: 700,
                        color:
                          evaluacionLiquidezTC.nivel === "critico"
                            ? "var(--stamp)"
                            : evaluacionLiquidezTC.nivel === "alerta"
                              ? "var(--amber)"
                              : "var(--sage)",
                      }}
                    >
                      Pago {evaluacionLiquidezTC.fechaPagoCorta} ({evaluacionLiquidezTC.periodoLabel}) ·{" "}
                      {evaluacionLiquidezTC.excedeTecho
                        ? `Excede techo seguro por ${formatMoney(evaluacionLiquidezTC.excesoProyectado)}`
                        : `Margen seguro: ${formatMoney(evaluacionLiquidezTC.margenDisponibleProyectado)}`}
                    </div>
                    <div style={{ color: "var(--ink-soft)", marginTop: 2 }}>
                      Techo TC: <strong className="despensa-mono">{formatMoney(evaluacionLiquidezTC.techoSeguroTarjetas)}</strong> ·
                      Reservado efectivo/transf.: <strong className="despensa-mono">{formatMoney(evaluacionLiquidezTC.reservaEfectivo)}</strong>
                    </div>
                  </div>
                )}
              </div>
            )}

            {entidadesConLealtad.idsConPrograma.size > 0 && (
              <div style={{ marginBottom: 10 }}>
                <div className="despensa-tab-font" style={{ fontSize: 11, color: "var(--ink-soft)", textTransform: "uppercase", letterSpacing: "0.03em", marginBottom: 5 }}>
                  Comercio / Entidad (opcional)
                </div>
                <select
                  value={entidadId}
                  onChange={(e) => setEntidadId(e.target.value)}
                  style={{ width: "100%", padding: "9px 11px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 12.5, background: "var(--paper)", color: "var(--ink)" }}
                >
                  <option value="">— Sin comercio específico —</option>
                  {entidadesConLealtad.lista.map((e) => {
                    const eid = e.docId || e.id;
                    const tienePlan = entidadesConLealtad.idsConPrograma.has(eid);
                    return (
                      <option key={eid} value={eid}>
                        {e.name}{tienePlan ? " · Acumula puntos" : ""}
                      </option>
                    );
                  })}
                </select>
              </div>
            )}

            <input
              placeholder="Nota (opcional)"
              value={nota}
              onChange={(e) => setNota(e.target.value)}
              style={{ width: "100%", padding: "10px 12px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, marginBottom: puntosLealtadPreview.length > 0 ? 10 : 14 }}
            />

            {puntosLealtadPreview.length > 0 && (
              <div
                style={{
                  marginBottom: 12,
                  padding: "8px 11px",
                  borderRadius: 8,
                  border: "1px solid var(--line)",
                  background: "var(--paper)",
                  fontSize: 12,
                  color: "var(--ink)",
                  lineHeight: 1.45,
                }}
              >
                <span style={{ color: "var(--sage)", fontWeight: 600 }}>Acumulará: </span>
                <span className="despensa-mono" style={{ fontWeight: 600 }}>
                  {puntosLealtadPreview
                    .map((r) => `+${formatearSaldoLealtad(r.puntosGanados, r.programa.unidad)} (${r.programa.nombre})`)
                    .join(" · ")}
                </span>
              </div>
            )}

            <button
              onClick={handleGuardar}
              disabled={saving || Boolean(esNoEsencialSel && coberturaPuntosSel && !coberturaPuntosSel.cubre)}
              style={{
                width: "100%",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 7,
                padding: "13px 16px",
                fontSize: 14,
                fontWeight: 600,
                background: "var(--stamp)",
                color: "#fff",
                border: "none",
                borderRadius: 10,
                cursor: saving || (esNoEsencialSel && coberturaPuntosSel && !coberturaPuntosSel.cubre) ? "not-allowed" : "pointer",
                opacity: saving || (esNoEsencialSel && coberturaPuntosSel && !coberturaPuntosSel.cubre) ? 0.55 : 1,
              }}
            >
              <Check size={16} /> {saving ? "Guardando…" : "Guardar gasto"}
            </button>
            {error && <div style={{ marginTop: 10, fontSize: 12, color: "var(--stamp)", textAlign: "center" }}>{error}</div>}
          </>
        )}
      </div>
    </div>
  );
}
