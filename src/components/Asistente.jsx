import React, { useEffect, useRef, useState } from "react";
import {
  Send,
  Bot,
  Loader2,
  Plus,
  X,
  Camera,
  Receipt,
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Fuel,
  CheckCircle2,
  RotateCcw,
  CreditCard,
  Calendar,
  Tag,
  AlertCircle,
  Edit2,
  ArrowRight,
  Landmark,
  ShoppingCart,
  Package,
  Mic,
  MicOff,
  Shield,
  ShieldAlert,
  Scissors,
  Gift,
  TrendingDown,
  Sparkles,
  AlertTriangle,
  Target,
  SlidersHorizontal,
  Power,
  Lock,
} from "lucide-react";
import {
  crearAsistenteChat,
  guardarAsistenteChat,
  preguntarAsistente,
  optimizarIndicadorConGemini,
  generarAlertaEstrategicaConGemini,
  watchAsistenteChat,
  watchAsistenteChats,
  watchPresupuestosHistoricos,
  addMovimiento,
  deleteMovimiento,
  agregarItemABorrador,
  updateOrdenCompra,
} from "../lib/db";
import { construirResumenFinanciero } from "../lib/resumenFinanciero";
import { GASTO_CATS_VARIABLE, GASTO_CATS_FIJO } from "../lib/categorias";
import { calcularFechaPagoTarjeta, categoriaPermitidaEnTarjeta } from "../lib/tarjetaCiclos";
import { analizarIntencionAccion, analizarIntencionGasto } from "../lib/asistenteGastoParser";
import { SkeletonChat } from "./Skeleton";
import AgenteAvatar from "./AgenteAvatar.jsx";
import { ingresoMensualNeto } from "../lib/deduccionesLey";
import { calcularSaldosCuentas, evaluarCuentasParaPago } from "../lib/cuentasSaldo";
import { evaluarCompromisoMensualPrestamo, pagadoDePrestamo } from "../lib/endeudamiento";
import { construirContextoOptimizacion, simularEscenarioEndeudamiento, evaluarAlertasIndicadores } from "../lib/optimizacionIndicadores";
import { esCategoriaNoEsencial, evaluarCoberturaPuntosNoEsencial } from "../lib/noEsenciales";

const SUGERENCIAS = [
  "🎯 Lleva mi nivel de endeudamiento al 30% óptimo con Gemini",
  "🚨 ¿Cuál es mi plan de choque para salir de deudas y sobregiro?",
  "✂️ Ayúdame a recortar gastos innecesarios este mes",
  "🎄 ¿Cómo uso mi Salario de Navidad para liquidar deudas?",
  "🛡️ ¿Puedo permitirme una salida a cenar o compra extra?",
  "💳 PT09 paga el total de este préstamo",
  "📊 ¿Cuánto me falta para saldar mi préstamo PT09?",
  "🛒 Agrega leche a la orden de compra abierta",
  "⛽ Registra 2,000 en gasolina",
  "📷 ¿Cómo escaneo una factura para registrar gastos y catálogo?",
];

function TarjetaFacturaChat({
  data,
  onGuardar,
  onAbrirModulo,
  guardado,
  guardando,
  cuentas = [],
  movimientos = [],
  prestamos = [],
}) {
  const [expandido, setExpandido] = useState(false);
  const [metodoPago, setMetodoPago] = useState("Tarjeta de crédito");
  const [categoriaGasto, setCategoriaGasto] = useState("Alimentos");
  const [agregarNuevos, setAgregarNuevos] = useState(true);
  const [cuentaOrigenId, setCuentaOrigenId] = useState("");
  const [errorFactura, setErrorFactura] = useState(null);

  if (!data) return null;

  const requiereCuentaOrigen = metodoPago !== "Tarjeta de crédito" && metodoPago !== "Tarjeta" && (cuentas || []).length > 0;
  const totalFacturaNum = Number(data.total) || 0;
  const evalCuentasFactura = evaluarCuentasParaPago(cuentas || [], movimientos || [], totalFacturaNum, {}, prestamos || []);
  const cuentaSelFactura =
    cuentaOrigenId && cuentaOrigenId !== "__SIN_CUENTA__"
      ? evalCuentasFactura.cuentas.find((c) => c.id === cuentaOrigenId) || null
      : null;

  const items = data.items || [];
  const itemsAMostrar = expandido ? items : items.slice(0, 5);

  return (
    <div
      style={{
        marginTop: 8,
        padding: "12px 14px",
        borderRadius: 14,
        background: "var(--card)",
        border: "1.5px solid var(--line)",
        boxShadow: "0 4px 16px rgba(0,0,0,0.06)",
        display: "flex",
        flexDirection: "column",
        gap: 10,
        maxWidth: "100%",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: "1px solid var(--line-soft)", paddingBottom: 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <Receipt size={17} style={{ color: "var(--sage)" }} />
          <span style={{ fontWeight: 700, fontSize: 13.5, color: "var(--ink)" }}>{data.tienda || "Supermercado"}</span>
        </div>
        <span style={{ fontWeight: 800, fontSize: 14, color: "var(--sage)", fontFamily: "monospace" }}>
          RD$ {(data.total || 0).toLocaleString("es", { minimumFractionDigits: 2 })}
        </span>
      </div>

      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", fontSize: 11.5 }}>
        <span style={{ padding: "3px 8px", borderRadius: 999, background: "rgba(16, 185, 129, 0.12)", color: "#059669", fontWeight: 600 }}>
          ✓ {data.coincidencias?.length || 0} en catálogo
        </span>
        <span style={{ padding: "3px 8px", borderRadius: 999, background: "rgba(59, 130, 246, 0.12)", color: "#2563eb", fontWeight: 600 }}>
          + {data.nuevos?.length || 0} nuevos
        </span>
        <span style={{ padding: "3px 8px", borderRadius: 999, background: "var(--card-soft, #f3f4f6)", color: "var(--ink-soft)" }}>
          📅 {data.fecha}
        </span>
      </div>

      {/* Lista de artículos */}
      <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: expandido ? 260 : 180, overflowY: "auto", paddingRight: 4 }}>
        {itemsAMostrar.map((it, idx) => {
          const precioActual = it.nuevoPrecio || it.precioUnitario;
          const precioAnt = it.precioAnterior;
          const diferencia = it.diferenciaPrecio;

          return (
            <div
              key={idx}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "6px 8px",
                borderRadius: 8,
                background: it.esNuevo ? "rgba(59, 130, 246, 0.04)" : "rgba(16, 185, 129, 0.04)",
                border: "1px solid var(--line-soft)",
                fontSize: 12,
              }}
            >
              <div style={{ flex: 1, minWidth: 0, paddingRight: 8 }}>
                <div style={{ fontWeight: 600, color: "var(--ink)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {it.nombre}
                </div>
                <div style={{ fontSize: 10.5, color: "var(--ink-soft)" }}>
                  Cant: {it.cantidad} {it.esNuevo ? "• Nuevo producto" : "• En catálogo"}
                </div>
              </div>
              <div style={{ textAlign: "right", flexShrink: 0 }}>
                <div style={{ fontWeight: 700, fontFamily: "monospace", color: "var(--ink)" }}>
                  ${precioActual?.toLocaleString("es", { minimumFractionDigits: 2 })}
                </div>
                {precioAnt !== null && precioAnt !== undefined && (
                  <div style={{ fontSize: 10, color: diferencia > 0 ? "#dc2626" : diferencia < 0 ? "#16a34a" : "var(--ink-soft)" }}>
                    Antes: ${precioAnt.toFixed(0)} {diferencia !== 0 ? `(${diferencia > 0 ? "+" : ""}${diferencia?.toFixed(0)})` : ""}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {items.length > 5 && (
        <button
          type="button"
          onClick={() => setExpandido(!expandido)}
          style={{ background: "none", border: "none", color: "var(--sage)", fontSize: 11.5, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 4, padding: "2px 0" }}
        >
          {expandido ? <>Menos detalles <ChevronUp size={13} /></> : <>Ver todos ({items.length}) <ChevronDown size={13} /></>}
        </button>
      )}

      {/* Opciones y confirmación */}
      {!guardado ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 8, borderTop: "1px solid var(--line-soft)", paddingTop: 8 }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
            <div>
              <label style={{ fontSize: 10.5, color: "var(--ink-soft)", display: "block", marginBottom: 2 }}>Método de pago</label>
              <select
                value={metodoPago}
                onChange={(e) => {
                  setMetodoPago(e.target.value);
                  if (e.target.value === "Tarjeta de crédito" || e.target.value === "Tarjeta") {
                    setCuentaOrigenId("");
                  }
                  setErrorFactura(null);
                }}
                style={{ width: "100%", padding: "5px 6px", fontSize: 11.5, borderRadius: 6, border: "1px solid var(--line)", background: "var(--card)" }}
              >
                <option value="Tarjeta de crédito">Tarjeta de crédito</option>
                <option value="Efectivo">Efectivo</option>
                <option value="Transferencia">Transferencia</option>
              </select>
            </div>
            <div>
              <label style={{ fontSize: 10.5, color: "var(--ink-soft)", display: "block", marginBottom: 2 }}>Categoría</label>
              <select
                value={categoriaGasto}
                onChange={(e) => setCategoriaGasto(e.target.value)}
                style={{ width: "100%", padding: "5px 6px", fontSize: 11.5, borderRadius: 6, border: "1px solid var(--line)", background: "var(--card)" }}
              >
                <option value="Alimentos">Alimentos</option>
                <option value="Supermercado">Supermercado</option>
                <option value="Higiene personal">Higiene</option>
                <option value="Limpieza">Limpieza</option>
                <option value="Otros">Otros</option>
              </select>
            </div>
          </div>

          {requiereCuentaOrigen && (
            <div>
              <label style={{ fontSize: 10.5, color: "var(--ink)", display: "block", marginBottom: 2, fontWeight: 600 }}>
                Cuenta de origen de fondos *
              </label>
              <select
                value={cuentaOrigenId}
                onChange={(e) => {
                  const val = e.target.value;
                  setCuentaOrigenId(val);
                  if (val === "__SIN_CUENTA__") setMetodoPago("Efectivo");
                  else if (val && metodoPago === "Efectivo") setMetodoPago("Transferencia");
                  setErrorFactura(null);
                }}
                style={{
                  width: "100%",
                  padding: "5px 6px",
                  fontSize: 11.5,
                  borderRadius: 6,
                  border: `1px solid ${!cuentaOrigenId ? "var(--amber)" : cuentaSelFactura && !cuentaSelFactura.suficiente ? "var(--stamp)" : "var(--line)"}`,
                  background: "var(--card)",
                }}
              >
                <option value="">— Selecciona la cuenta —</option>
                {evalCuentasFactura.cuentas.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre} (Disp: ${(c.saldoDisponible || 0).toLocaleString("es", { minimumFractionDigits: 2 })}) {c.suficiente ? "✓" : "Insuf."}
                  </option>
                ))}
                <option value="__SIN_CUENTA__">Efectivo / Sin descontar de mis cuentas</option>
              </select>
              {cuentaSelFactura && !cuentaSelFactura.suficiente && (
                <div style={{ fontSize: 10.5, color: "var(--stamp)", marginTop: 2 }}>
                  Fondos insuficientes en {cuentaSelFactura.nombre}.
                </div>
              )}
            </div>
          )}

          <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "var(--ink-soft)", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={agregarNuevos}
              onChange={(e) => setAgregarNuevos(e.target.checked)}
            />
            Añadir artículos no existentes al catálogo
          </label>

          {errorFactura && <div style={{ fontSize: 11, color: "var(--stamp)" }}>{errorFactura}</div>}

          <div style={{ display: "flex", gap: 6, marginTop: 2 }}>
            <button
              type="button"
              disabled={guardando}
              onClick={() => {
                if (requiereCuentaOrigen && !cuentaOrigenId) {
                  setErrorFactura("Selecciona la cuenta desde donde vienen los fondos (o Efectivo).");
                  return;
                }
                const ctaReal =
                  requiereCuentaOrigen && cuentaOrigenId && cuentaOrigenId !== "__SIN_CUENTA__" ? cuentaSelFactura : null;
                if (ctaReal && !ctaReal.suficiente) {
                  setErrorFactura(`Fondos insuficientes en ${ctaReal.nombre}.`);
                  return;
                }
                onGuardar({
                  metodoPago: ctaReal && metodoPago === "Efectivo" ? "Transferencia" : metodoPago,
                  categoriaGasto,
                  agregarNuevos,
                  cuentaOrigenId: ctaReal ? ctaReal.id : null,
                  cuentaOrigenNombre: ctaReal ? ctaReal.nombre : "",
                });
              }}
              style={{
                flex: 1,
                padding: "8px 10px",
                borderRadius: 8,
                background: "var(--sage)",
                color: "#fff",
                border: "none",
                fontWeight: 600,
                fontSize: 12,
                cursor: guardando ? "not-allowed" : "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 5,
              }}
            >
              {guardando ? <Loader2 size={13} className="despensa-spin" /> : <Check size={14} />}
              {guardando ? "Guardando…" : "Registrar Gasto y Precios"}
            </button>

            {onAbrirModulo && (
              <button
                type="button"
                onClick={onAbrirModulo}
                title="Editar en Escanear Factura completo"
                style={{
                  padding: "8px 10px",
                  borderRadius: 8,
                  background: "var(--card)",
                  border: "1px solid var(--line)",
                  color: "var(--ink-soft)",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <ExternalLink size={14} />
              </button>
            )}
          </div>
        </div>
      ) : (
        <div style={{ borderTop: "1px solid var(--line-soft)", paddingTop: 8, display: "flex", alignItems: "center", gap: 6, color: "#16a34a", fontSize: 12, fontWeight: 600 }}>
          <Check size={16} /> Gasto guardado y precios actualizados en el Catálogo
        </div>
      )}
    </div>
  );
}

function TarjetaGastoChat({
  data,
  guardado,
  guardando,
  onGuardar,
  onDeshacer,
  tarjetas = [],
  categoriasGasto = [],
  cuentas = [],
  movimientos = [],
  prestamos = [],
  puntos = 0,
  puntosHistorial = [],
  diasCobro = null,
  onNavigate,
  onClose,
}) {
  const [editando, setEditando] = useState(!guardado);
  const [monto, setMonto] = useState(data.monto || "");
  const [categoria, setCategoria] = useState(data.categoria || "Combustible");
  const [metodoPago, setMetodoPago] = useState(data.metodoPago || "Efectivo");
  const [tarjetaId, setTarjetaId] = useState(data.tarjetaId || "");
  const [cuentaOrigenId, setCuentaOrigenId] = useState(data.cuentaOrigenId || "");
  const [fecha, setFecha] = useState(data.fecha || new Date().toISOString().slice(0, 10));
  const [descripcion, setDescripcion] = useState(
    data.descripcion || (data.categoria === "Combustible" ? "Gasolina" : data.categoria || "Gasto")
  );
  const [errorLocal, setErrorLocal] = useState(null);

  const tarjetasActivas = (tarjetas || []).filter(
    (t) => t.estado === "Activa" && (t.tipoTarjeta || "Crédito") === "Crédito"
  );

  const requiereCuentaOrigen = metodoPago !== "Tarjeta de crédito" && (cuentas || []).length > 0;
  const evalCuentasGasto = evaluarCuentasParaPago(
    cuentas || [],
    movimientos || [],
    parseFloat(monto) || 0,
    {},
    prestamos || []
  );
  const cuentaSelGasto =
    cuentaOrigenId && cuentaOrigenId !== "__SIN_CUENTA__"
      ? evalCuentasGasto.cuentas.find((c) => c.id === cuentaOrigenId) || null
      : null;

  const categoriasPropias = (categoriasGasto || []).map((c) => c.nombre);
  const opcionesCategorias = categoriasPropias.length > 0
    ? [...new Set([...categoriasPropias, ...GASTO_CATS_VARIABLE])]
    : [...GASTO_CATS_VARIABLE, ...GASTO_CATS_FIJO];
  const opcionesCatConActual = opcionesCategorias.includes(categoria)
    ? opcionesCategorias
    : [categoria, ...opcionesCategorias];

  const esNoEsencial = esCategoriaNoEsencial(categoriasGasto, categoria);
  const coberturaPuntos = esNoEsencial
    ? evaluarCoberturaPuntosNoEsencial({
        categoria,
        monto,
        fecha,
        puntosDisponibles: puntos,
        puntosHistorial,
        movimientos,
        diasCobro,
      })
    : null;

  useEffect(() => {
    if (metodoPago === "Tarjeta de crédito" && !tarjetaId && tarjetasActivas.length > 0) {
      setTarjetaId(tarjetasActivas[0].id);
    }
  }, [metodoPago, tarjetaId, tarjetasActivas]);

  const esCombustible =
    categoria.toLowerCase().includes("combustible") ||
    categoria.toLowerCase().includes("gasolina") ||
    (descripcion && descripcion.toLowerCase().includes("gasolina"));

  const handleConfirmar = () => {
    const num = parseFloat(monto);
    if (!Number.isFinite(num) || num <= 0) {
      setErrorLocal("Ingresa un monto válido mayor a 0");
      return;
    }
    if (!categoria) {
      setErrorLocal("Elige una categoría");
      return;
    }
    if (metodoPago === "Tarjeta de crédito" && !tarjetaId && tarjetasActivas.length > 0) {
      setErrorLocal("Selecciona qué tarjeta de crédito utilizaste");
      return;
    }
    if (requiereCuentaOrigen && !cuentaOrigenId) {
      setErrorLocal("Selecciona la cuenta desde donde vienen los fondos (o Efectivo / Sin descontar)");
      return;
    }
    const cuentaOrigenIdReal =
      requiereCuentaOrigen && cuentaOrigenId && cuentaOrigenId !== "__SIN_CUENTA__" ? cuentaOrigenId : "";
    if (cuentaOrigenIdReal) {
      const saldos = calcularSaldosCuentas(cuentas || [], movimientos || [], prestamos || []);
      const ctaObj = (cuentas || []).find((c) => c.id === cuentaOrigenIdReal);
      const disp = ctaObj ? saldos[ctaObj.id]?.saldoDisponible || 0 : 0;
      if (disp + 0.001 < num) {
        setErrorLocal(`Fondos insuficientes en ${ctaObj?.nombre || "la cuenta"} (disponibles: RD$ ${disp.toLocaleString("es", { minimumFractionDigits: 2 })}).`);
        return;
      }
    }

    if (metodoPago === "Tarjeta de crédito" && tarjetaId) {
      const tarjetaElegida = tarjetasActivas.find((t) => t.id === tarjetaId);
      if (tarjetaElegida && !categoriaPermitidaEnTarjeta(tarjetaElegida, categoria)) {
        setErrorLocal(`La categoría "${categoria}" no está habilitada para la tarjeta ${tarjetaElegida.nombre}.`);
        return;
      }
    }

    if (esNoEsencial && coberturaPuntos && !coberturaPuntos.cubre) {
      setErrorLocal(
        `Puntos insuficientes para "${categoria}". Necesitas ${coberturaPuntos.puntosNecesarios.toLocaleString("es")} pts adicionales y tienes ${coberturaPuntos.puntosDisponibles.toLocaleString("es")} pts disponibles.`
      );
      return;
    }

    setErrorLocal(null);
    const tarjeta = tarjetasActivas.find((t) => t.id === tarjetaId);
    const ctaOrigenObj = cuentaOrigenIdReal ? (cuentas || []).find((c) => c.id === cuentaOrigenIdReal) : null;

    onGuardar({
      monto: num,
      categoria,
      clasificacion: GASTO_CATS_FIJO.includes(categoria) ? "Fijo" : "Variable",
      metodoPago: cuentaOrigenIdReal && metodoPago === "Efectivo" ? "Transferencia" : metodoPago,
      cuentaOrigenId: cuentaOrigenIdReal || null,
      cuentaOrigenNombre: ctaOrigenObj ? ctaOrigenObj.nombre : "",
      tarjetaId: metodoPago === "Tarjeta de crédito" ? tarjetaId : null,
      tarjetaNombre: metodoPago === "Tarjeta de crédito" ? tarjeta?.nombre || "" : "",
      fecha,
      descripcion: descripcion.trim() || categoria,
    });
    setEditando(false);
  };

  if (guardado && !editando) {
    return (
      <div
        style={{
          marginTop: 8,
          padding: "12px 14px",
          borderRadius: 14,
          background: "rgba(16, 185, 129, 0.07)",
          border: "1.5px solid rgba(16, 185, 129, 0.35)",
          boxShadow: "0 4px 16px rgba(0,0,0,0.05)",
          display: "flex",
          flexDirection: "column",
          gap: 8,
          maxWidth: "100%",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 7, color: "#059669", fontWeight: 700, fontSize: 13 }}>
            <CheckCircle2 size={18} />
            <span>Gasto registrado en tus finanzas</span>
          </div>
          <span style={{ fontWeight: 800, fontSize: 15, color: "var(--ink)", fontFamily: "monospace" }}>
            RD$ {(Number(data.monto) || 0).toLocaleString("es", { minimumFractionDigits: 2 })}
          </span>
        </div>

        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", fontSize: 11.5 }}>
          <span
            style={{
              padding: "3px 9px",
              borderRadius: 999,
              background: esCombustible ? "rgba(217, 119, 6, 0.12)" : "rgba(16, 185, 129, 0.12)",
              color: esCombustible ? "#b45309" : "#059669",
              fontWeight: 600,
              display: "flex",
              alignItems: "center",
              gap: 4,
            }}
          >
            {esCombustible ? <Fuel size={12} /> : <Tag size={12} />}
            {data.categoria}
          </span>
          <span
            style={{
              padding: "3px 9px",
              borderRadius: 999,
              background: "var(--card-soft, #f3f4f6)",
              color: "var(--ink-soft)",
              fontWeight: 500,
              display: "flex",
              alignItems: "center",
              gap: 4,
            }}
          >
            <CreditCard size={12} />
            {data.metodoPago}
            {data.tarjetaNombre ? ` (${data.tarjetaNombre})` : ""}
          </span>
          <span
            style={{
              padding: "3px 9px",
              borderRadius: 999,
              background: "var(--card-soft, #f3f4f6)",
              color: "var(--ink-soft)",
              display: "flex",
              alignItems: "center",
              gap: 4,
            }}
          >
            <Calendar size={12} /> {data.fecha}
          </span>
          {data.descripcion && (
            <span
              style={{
                padding: "3px 9px",
                borderRadius: 999,
                background: "var(--card-soft, #f3f4f6)",
                color: "var(--ink-soft)",
              }}
            >
              {data.descripcion}
            </span>
          )}
          {data.esNoEsencial && (
            <span
              style={{
                padding: "3px 9px",
                borderRadius: 999,
                background: "rgba(217, 119, 6, 0.12)",
                color: "#b45309",
                fontWeight: 600,
                display: "flex",
                alignItems: "center",
                gap: 4,
              }}
            >
              <Lock size={11} /> No esencial · {data.puntosUsados ? `${data.puntosUsados} pts` : "Cupo de puntos"}
            </span>
          )}
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            marginTop: 4,
            borderTop: "1px solid rgba(16, 185, 129, 0.18)",
            paddingTop: 8,
            flexWrap: "wrap",
          }}
        >
          <button
            type="button"
            onClick={() => setEditando(true)}
            style={{
              padding: "6px 10px",
              borderRadius: 8,
              background: "var(--card)",
              border: "1px solid var(--line)",
              color: "var(--ink)",
              fontSize: 11.5,
              fontWeight: 600,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: 5,
            }}
          >
            <Edit2 size={12} /> Modificar
          </button>

          {data.movimientoId && onDeshacer && (
            <button
              type="button"
              disabled={guardando}
              onClick={() => onDeshacer(data.movimientoId)}
              style={{
                padding: "6px 10px",
                borderRadius: 8,
                background: "rgba(239, 68, 68, 0.08)",
                border: "1px solid rgba(239, 68, 68, 0.2)",
                color: "#dc2626",
                fontSize: 11.5,
                fontWeight: 600,
                cursor: guardando ? "not-allowed" : "pointer",
                display: "flex",
                alignItems: "center",
                gap: 5,
              }}
            >
              <RotateCcw size={12} /> Deshacer / Eliminar
            </button>
          )}

          {onNavigate && (
            <button
              type="button"
              onClick={() => {
                onNavigate("movimientos");
                onClose?.();
              }}
              style={{
                marginLeft: "auto",
                padding: "6px 10px",
                borderRadius: 8,
                background: "none",
                border: "none",
                color: "var(--sage)",
                fontSize: 11.5,
                fontWeight: 600,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: 4,
              }}
            >
              Ver en Movimientos <ArrowRight size={13} />
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      style={{
        marginTop: 8,
        padding: "14px",
        borderRadius: 14,
        background: "var(--card)",
        border: "1.5px solid var(--line)",
        boxShadow: "0 4px 16px rgba(0,0,0,0.06)",
        display: "flex",
        flexDirection: "column",
        gap: 10,
        maxWidth: "100%",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          borderBottom: "1px solid var(--line-soft)",
          paddingBottom: 8,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
          <div
            style={{
              width: 30,
              height: 30,
              borderRadius: 8,
              background: esCombustible ? "rgba(217, 119, 6, 0.15)" : "rgba(46, 125, 50, 0.12)",
              color: esCombustible ? "#d97706" : "var(--sage)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            {esCombustible ? <Fuel size={17} /> : <Tag size={16} />}
          </div>
          <div>
            <div style={{ fontWeight: 700, fontSize: 13, color: "var(--ink)" }}>
              {esCombustible ? "⛽ Gasto de Combustible / Gasolina" : "📝 Registrar Gasto"}
            </div>
            <div style={{ fontSize: 10.5, color: "var(--ink-soft)" }}>
              {guardado ? "Modificando datos del gasto" : "Listo para guardar en tus movimientos"}
            </div>
          </div>
        </div>
        <span
          style={{
            fontWeight: 800,
            fontSize: 15,
            color: esCombustible ? "#d97706" : "var(--sage)",
            fontFamily: "monospace",
          }}
        >
          RD$ {(Number(monto) || 0).toLocaleString("es", { minimumFractionDigits: 2 })}
        </span>
      </div>

      {/* Formulario editable */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <div>
          <label style={{ fontSize: 10.5, color: "var(--ink-soft)", display: "block", marginBottom: 3, fontWeight: 600 }}>
            Monto (RD$)
          </label>
          <input
            type="number"
            step="0.01"
            value={monto}
            onChange={(e) => setMonto(e.target.value)}
            placeholder="Ej: 2000"
            style={{
              width: "100%",
              padding: "6px 8px",
              fontSize: 12.5,
              borderRadius: 8,
              border: "1px solid var(--line)",
              background: "var(--card)",
              fontFamily: "monospace",
              fontWeight: 700,
            }}
          />
        </div>

        <div>
          <label style={{ fontSize: 10.5, color: "var(--ink-soft)", display: "block", marginBottom: 3, fontWeight: 600 }}>
            Categoría
          </label>
          <select
            value={categoria}
            onChange={(e) => setCategoria(e.target.value)}
            style={{
              width: "100%",
              padding: "6px 8px",
              fontSize: 12,
              borderRadius: 8,
              border: "1px solid var(--line)",
              background: "var(--card)",
            }}
          >
            {opcionesCatConActual.map((c) => (
              <option key={c} value={c}>
                {c}{esCategoriaNoEsencial(categoriasGasto, c) ? " (Solo puntos)" : ""}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label style={{ fontSize: 10.5, color: "var(--ink-soft)", display: "block", marginBottom: 3, fontWeight: 600 }}>
            Método de pago
          </label>
          <select
            value={metodoPago}
            onChange={(e) => {
              const val = e.target.value;
              setMetodoPago(val);
              if (val === "Tarjeta de crédito") setCuentaOrigenId("");
              setErrorLocal(null);
            }}
            style={{
              width: "100%",
              padding: "6px 8px",
              fontSize: 12,
              borderRadius: 8,
              border: "1px solid var(--line)",
              background: "var(--card)",
            }}
          >
            <option value="Efectivo">Efectivo</option>
            <option value="Tarjeta de crédito">Tarjeta de crédito</option>
            <option value="Transferencia">Transferencia</option>
            <option value="Débito">Débito</option>
            <option value="Otro">Otro</option>
          </select>
        </div>

        <div>
          <label style={{ fontSize: 10.5, color: "var(--ink-soft)", display: "block", marginBottom: 3, fontWeight: 600 }}>
            Fecha
          </label>
          <input
            type="date"
            value={fecha}
            onChange={(e) => setFecha(e.target.value)}
            style={{
              width: "100%",
              padding: "6px 8px",
              fontSize: 12,
              borderRadius: 8,
              border: "1px solid var(--line)",
              background: "var(--card)",
            }}
          />
        </div>
      </div>

      {requiereCuentaOrigen && (
        <div>
          <label style={{ fontSize: 10.5, color: "var(--ink)", display: "block", marginBottom: 3, fontWeight: 700 }}>
            Cuenta desde donde vienen los fondos *
          </label>
          <select
            value={cuentaOrigenId}
            onChange={(e) => {
              const val = e.target.value;
              setCuentaOrigenId(val);
              if (val === "__SIN_CUENTA__") setMetodoPago("Efectivo");
              else if (val && metodoPago === "Efectivo") setMetodoPago("Transferencia");
              setErrorLocal(null);
            }}
            style={{
              width: "100%",
              padding: "7px 8px",
              fontSize: 12,
              borderRadius: 8,
              border: `1.5px solid ${!cuentaOrigenId ? "var(--amber)" : cuentaSelGasto && !cuentaSelGasto.suficiente ? "var(--stamp)" : "var(--sage)"}`,
              background: "var(--card)",
            }}
          >
            <option value="">— Selecciona la cuenta de origen —</option>
            {evalCuentasGasto.cuentas.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre} ({c.entidadName || "Banco"}) — Disp: RD$ {(c.saldoDisponible || 0).toLocaleString("es", { minimumFractionDigits: 2 })} {c.suficiente ? "✓" : `(Faltan RD$ ${(c.faltante || 0).toLocaleString("es", { minimumFractionDigits: 2 })})`}
              </option>
            ))}
            <option value="__SIN_CUENTA__">Efectivo / Sin descontar de mis cuentas</option>
          </select>
          {cuentaSelGasto && (
            <div style={{ fontSize: 10.5, marginTop: 3, fontWeight: 600, color: cuentaSelGasto.suficiente ? "#059669" : "#dc2626" }}>
              {cuentaSelGasto.suficiente
                ? `Disponible: RD$ ${(cuentaSelGasto.saldoDisponible || 0).toLocaleString("es", { minimumFractionDigits: 2 })}`
                : `Saldo insuficiente en ${cuentaSelGasto.nombre}`}
            </div>
          )}
        </div>
      )}

      {metodoPago === "Tarjeta de crédito" && (
        <div>
          <label style={{ fontSize: 10.5, color: "var(--ink-soft)", display: "block", marginBottom: 3, fontWeight: 600 }}>
            Tarjeta de crédito
          </label>
          {tarjetasActivas.length > 0 ? (
            <select
              value={tarjetaId}
              onChange={(e) => setTarjetaId(e.target.value)}
              style={{
                width: "100%",
                padding: "6px 8px",
                fontSize: 12,
                borderRadius: 8,
                border: "1px solid var(--line)",
                background: "var(--card)",
              }}
            >
              {tarjetasActivas.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.nombre} ({t.banco || "Banco"})
                </option>
              ))}
            </select>
          ) : (
            <div style={{ fontSize: 11, color: "var(--stamp)" }}>No hay tarjetas de crédito activas registradas.</div>
          )}
        </div>
      )}

      <div>
        <label style={{ fontSize: 10.5, color: "var(--ink-soft)", display: "block", marginBottom: 3, fontWeight: 600 }}>
          Nota o concepto
        </label>
        <input
          type="text"
          value={descripcion}
          onChange={(e) => setDescripcion(e.target.value)}
          placeholder="Ej: Gasolina Shell, Almuerzo..."
          style={{
            width: "100%",
            padding: "6px 8px",
            fontSize: 12,
            borderRadius: 8,
            border: "1px solid var(--line)",
            background: "var(--card)",
          }}
        />
      </div>

      {esNoEsencial && coberturaPuntos && (
        <div
          style={{
            padding: "8px 10px",
            borderRadius: 9,
            border: `1px solid ${coberturaPuntos.cubre ? "rgba(217, 119, 6, 0.35)" : "rgba(220, 38, 38, 0.35)"}`,
            background: coberturaPuntos.cubre ? "rgba(217, 119, 6, 0.08)" : "rgba(220, 38, 38, 0.08)",
            color: coberturaPuntos.cubre ? "#92400e" : "#991b1b",
            fontSize: 11.5,
            display: "flex",
            alignItems: "flex-start",
            gap: 6,
            lineHeight: 1.4,
          }}
        >
          <Lock size={14} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <strong>Categoría no esencial (solo puntos):</strong>{" "}
            {!coberturaPuntos.cubre
              ? `Faltan ${coberturaPuntos.deficitPuntos.toLocaleString("es")} pts (necesitas ${coberturaPuntos.puntosNecesarios.toLocaleString("es")} pts y tienes ${coberturaPuntos.puntosDisponibles.toLocaleString("es")} pts disponibles).`
              : coberturaPuntos.puntosNecesarios > 0
              ? `Consumirá ${coberturaPuntos.puntosNecesarios.toLocaleString("es")} pts de tus ${coberturaPuntos.puntosDisponibles.toLocaleString("es")} pts disponibles. No genera puntos.`
              : `Cubierto con tu cupo de puntos canjeado para esta quincena. No genera puntos.`}
          </div>
        </div>
      )}

      {errorLocal && (
        <div style={{ color: "#dc2626", fontSize: 11.5, display: "flex", alignItems: "center", gap: 5 }}>
          <AlertCircle size={14} /> {errorLocal}
        </div>
      )}

      <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
        <button
          type="button"
          disabled={guardando || (esNoEsencial && coberturaPuntos && !coberturaPuntos.cubre)}
          onClick={handleConfirmar}
          style={{
            flex: 1,
            padding: "9px 12px",
            borderRadius: 9,
            background:
              esNoEsencial && coberturaPuntos && !coberturaPuntos.cubre
                ? "#9ca3af"
                : esCombustible
                ? "#d97706"
                : "var(--sage)",
            color: "#fff",
            border: "none",
            fontWeight: 700,
            fontSize: 12.5,
            cursor: guardando || (esNoEsencial && coberturaPuntos && !coberturaPuntos.cubre) ? "not-allowed" : "pointer",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
            boxShadow: "0 2px 8px rgba(0,0,0,0.1)",
          }}
        >
          {guardando ? <Loader2 size={14} className="despensa-spin" /> : <Check size={15} />}
          {guardando ? "Registrando gasto…" : `Confirmar y Registrar (RD$ ${(Number(monto) || 0).toLocaleString()})`}
        </button>

        {guardado && (
          <button
            type="button"
            onClick={() => setEditando(false)}
            style={{
              padding: "9px 12px",
              borderRadius: 9,
              background: "var(--card)",
              border: "1px solid var(--line)",
              color: "var(--ink-soft)",
              fontSize: 12,
              cursor: "pointer",
            }}
          >
            Cancelar
          </button>
        )}
      </div>
    </div>
  );
}

function TarjetaPrestamoChat({
  data,
  guardado,
  guardando,
  onGuardar,
  onDeshacer,
  cuentas = [],
  movimientos = [],
  prestamos = [],
  onNavigate,
  onClose,
}) {
  const [editando, setEditando] = useState(!guardado);
  const [monto, setMonto] = useState(data.monto || "");
  const [metodoPago, setMetodoPago] = useState(data.metodoPago || "Transferencia");
  const [cuentaOrigenId, setCuentaOrigenId] = useState(data.cuentaOrigenId || "");
  const [fecha, setFecha] = useState(data.fecha || new Date().toISOString().slice(0, 10));
  const [descripcion, setDescripcion] = useState(data.descripcion || `Pago préstamo ${data.prestamoNumero || ""}`);
  const [errorLocal, setErrorLocal] = useState(null);

  const requiereCuentaOrigen = (cuentas || []).length > 0;
  const evalCuentasPrestamo = evaluarCuentasParaPago(
    cuentas || [],
    movimientos || [],
    parseFloat(monto) || 0,
    { entidadPreferidaId: data.entidadId || null, cuentaPreferidaId: data.cuentaDestinoId || null },
    prestamos || []
  );
  const cuentaSelPrestamo =
    cuentaOrigenId && cuentaOrigenId !== "__SIN_CUENTA__"
      ? evalCuentasPrestamo.cuentas.find((c) => c.id === cuentaOrigenId) || null
      : null;

  const handleConfirmar = () => {
    const num = parseFloat(monto);
    if (!Number.isFinite(num) || num <= 0) {
      setErrorLocal("Ingresa un monto válido mayor a 0");
      return;
    }
    if (requiereCuentaOrigen && !cuentaOrigenId) {
      setErrorLocal("Selecciona la cuenta desde donde vienen los fondos (o Efectivo / Sin descontar)");
      return;
    }
    const cuentaOrigenIdReal =
      requiereCuentaOrigen && cuentaOrigenId && cuentaOrigenId !== "__SIN_CUENTA__" ? cuentaOrigenId : "";
    if (cuentaOrigenIdReal) {
      const saldos = calcularSaldosCuentas(cuentas || [], movimientos || [], prestamos || []);
      const ctaObj = (cuentas || []).find((c) => c.id === cuentaOrigenIdReal);
      const disp = ctaObj ? saldos[ctaObj.id]?.saldoDisponible || 0 : 0;
      if (disp + 0.001 < num) {
        setErrorLocal(`Fondos insuficientes en ${ctaObj?.nombre || "la cuenta"} (disponibles: RD$ ${disp.toLocaleString("es", { minimumFractionDigits: 2 })}).`);
        return;
      }
    }
    const ctaObj = cuentaOrigenIdReal ? (cuentas || []).find((c) => c.id === cuentaOrigenIdReal) : null;
    setErrorLocal(null);
    onGuardar({
      ...data,
      monto: num,
      metodoPago: cuentaOrigenIdReal && metodoPago === "Efectivo" ? "Transferencia" : metodoPago,
      cuentaOrigenId: cuentaOrigenIdReal || null,
      cuentaOrigenNombre: ctaObj ? ctaObj.nombre : "",
      fecha,
      descripcion: descripcion.trim() || `Pago préstamo ${data.prestamoNumero || ""}`,
    });
    setEditando(false);
  };

  const puntosEstimados = Math.round((Number(data.monto) || 0) * 0.05);

  if (guardado && !editando) {
    return (
      <div
        style={{
          marginTop: 8,
          padding: "12px 14px",
          borderRadius: 14,
          background: "rgba(16, 185, 129, 0.08)",
          border: "1.5px solid rgba(16, 185, 129, 0.38)",
          boxShadow: "0 4px 16px rgba(0,0,0,0.05)",
          display: "flex",
          flexDirection: "column",
          gap: 8,
          maxWidth: "100%",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 6 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 7, color: "#059669", fontWeight: 700, fontSize: 13 }}>
            <Landmark size={18} />
            <span>Pago a préstamo {data.prestamoNumero} registrado</span>
          </div>
          <span style={{ fontWeight: 800, fontSize: 15, color: "var(--ink)", fontFamily: "monospace" }}>
            RD$ {(Number(data.monto) || 0).toLocaleString("es", { minimumFractionDigits: 2 })}
          </span>
        </div>

        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", fontSize: 11.5 }}>
          {data.esTotal && (
            <span
              style={{
                padding: "3px 9px",
                borderRadius: 999,
                background: "rgba(245, 158, 11, 0.15)",
                color: "#b45309",
                fontWeight: 700,
                display: "flex",
                alignItems: "center",
                gap: 4,
              }}
            >
              🎉 Liquidación total de deuda
            </span>
          )}
          {data.entidadName && (
            <span
              style={{
                padding: "3px 9px",
                borderRadius: 999,
                background: "var(--card-soft, #f3f4f6)",
                color: "var(--ink-soft)",
                fontWeight: 600,
              }}
            >
              {data.entidadName}
            </span>
          )}
          <span
            style={{
              padding: "3px 9px",
              borderRadius: 999,
              background: "var(--card-soft, #f3f4f6)",
              color: "var(--ink-soft)",
            }}
          >
            {data.metodoPago}
          </span>
          <span
            style={{
              padding: "3px 9px",
              borderRadius: 999,
              background: "var(--card-soft, #f3f4f6)",
              color: "var(--ink-soft)",
            }}
          >
            <Calendar size={12} style={{ display: "inline", verticalAlign: "middle", marginRight: 3 }} /> {data.fecha}
          </span>
          {puntosEstimados > 0 && (
            <span
              style={{
                padding: "3px 9px",
                borderRadius: 999,
                background: "rgba(16, 185, 129, 0.15)",
                color: "#059669",
                fontWeight: 700,
              }}
            >
              +{puntosEstimados} pts 🚀
            </span>
          )}
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            marginTop: 4,
            borderTop: "1px solid rgba(16, 185, 129, 0.18)",
            paddingTop: 8,
            flexWrap: "wrap",
          }}
        >
          {onNavigate && (
            <button
              type="button"
              onClick={() => {
                onNavigate("prestamos");
                onClose?.();
              }}
              style={{
                padding: "6px 11px",
                borderRadius: 8,
                background: "var(--sage)",
                color: "#fff",
                border: "none",
                fontSize: 11.5,
                fontWeight: 600,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: 5,
              }}
            >
              <Landmark size={12} /> Ver en Préstamos
            </button>
          )}

          {data.movimientoId && onDeshacer && (
            <button
              type="button"
              onClick={() => onDeshacer(data.movimientoId)}
              disabled={guardando}
              style={{
                padding: "6px 10px",
                borderRadius: 8,
                background: "var(--card)",
                border: "1px solid var(--line)",
                color: "var(--stamp, #ef4444)",
                fontSize: 11.5,
                fontWeight: 600,
                cursor: guardando ? "not-allowed" : "pointer",
                display: "flex",
                alignItems: "center",
                gap: 5,
              }}
            >
              <RotateCcw size={12} /> Deshacer pago
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      style={{
        marginTop: 8,
        padding: "12px 14px",
        borderRadius: 14,
        background: "var(--card)",
        border: "1.5px solid var(--sage)",
        boxShadow: "0 6px 20px rgba(0,0,0,0.06)",
        display: "flex",
        flexDirection: "column",
        gap: 10,
        maxWidth: "100%",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 7, color: "var(--sage)", fontWeight: 700, fontSize: 13 }}>
          <Landmark size={17} />
          <span>Confirmar pago de préstamo {data.prestamoNumero}</span>
        </div>
        {data.esTotal && (
          <span style={{ fontSize: 10.5, fontWeight: 700, padding: "2px 7px", borderRadius: 999, background: "rgba(245, 158, 11, 0.15)", color: "#b45309" }}>
            Liquidación total
          </span>
        )}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <div>
          <label style={{ fontSize: 10.5, color: "var(--ink-soft)", display: "block", marginBottom: 3, fontWeight: 600 }}>Monto (RD$)</label>
          <input
            type="number"
            step="any"
            value={monto}
            onChange={(e) => setMonto(e.target.value)}
            style={{ width: "100%", padding: "7px 9px", fontSize: 13, borderRadius: 8, border: "1px solid var(--line)", background: "var(--card)", color: "var(--ink)", fontWeight: 600 }}
          />
        </div>
        <div>
          <label style={{ fontSize: 10.5, color: "var(--ink-soft)", display: "block", marginBottom: 3, fontWeight: 600 }}>Método de pago</label>
          <select
            value={metodoPago}
            onChange={(e) => setMetodoPago(e.target.value)}
            style={{ width: "100%", padding: "7px 9px", fontSize: 12.5, borderRadius: 8, border: "1px solid var(--line)", background: "var(--card)", color: "var(--ink)" }}
          >
            <option value="Transferencia">Transferencia</option>
            <option value="Efectivo">Efectivo</option>
            <option value="Débito">Débito</option>
            <option value="Otro">Otro</option>
          </select>
        </div>
      </div>

      {requiereCuentaOrigen && (
        <div>
          <label style={{ fontSize: 10.5, color: "var(--ink)", display: "block", marginBottom: 3, fontWeight: 700 }}>
            Cuenta desde donde vienen los fondos *
          </label>
          <select
            value={cuentaOrigenId}
            onChange={(e) => {
              const val = e.target.value;
              setCuentaOrigenId(val);
              if (val === "__SIN_CUENTA__") setMetodoPago("Efectivo");
              else if (val && metodoPago === "Efectivo") setMetodoPago("Transferencia");
              setErrorLocal(null);
            }}
            style={{
              width: "100%",
              padding: "7px 9px",
              fontSize: 12.5,
              borderRadius: 8,
              border: `1.5px solid ${!cuentaOrigenId ? "var(--amber)" : cuentaSelPrestamo && !cuentaSelPrestamo.suficiente ? "var(--stamp)" : "var(--sage)"}`,
              background: "var(--card)",
              color: "var(--ink)",
            }}
          >
            <option value="">— Selecciona la cuenta de origen —</option>
            {evalCuentasPrestamo.cuentas.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre} ({c.entidadName || "Banco"}) — Disp: RD$ {(c.saldoDisponible || 0).toLocaleString("es", { minimumFractionDigits: 2 })} {c.suficiente ? "✓" : `(Faltan RD$ ${(c.faltante || 0).toLocaleString("es", { minimumFractionDigits: 2 })})`}
              </option>
            ))}
            <option value="__SIN_CUENTA__">Efectivo / Sin descontar de mis cuentas</option>
          </select>
          {cuentaSelPrestamo && (
            <div style={{ fontSize: 10.5, marginTop: 3, fontWeight: 600, color: cuentaSelPrestamo.suficiente ? "#059669" : "#dc2626" }}>
              {cuentaSelPrestamo.suficiente
                ? `Disponible: RD$ ${(cuentaSelPrestamo.saldoDisponible || 0).toLocaleString("es", { minimumFractionDigits: 2 })}`
                : `Saldo insuficiente en ${cuentaSelPrestamo.nombre}`}
            </div>
          )}
        </div>
      )}

      <div>
        <label style={{ fontSize: 10.5, color: "var(--ink-soft)", display: "block", marginBottom: 3, fontWeight: 600 }}>Descripción / Concepto</label>
        <input
          type="text"
          value={descripcion}
          onChange={(e) => setDescripcion(e.target.value)}
          style={{ width: "100%", padding: "6px 9px", fontSize: 12, borderRadius: 8, border: "1px solid var(--line)", background: "var(--card)", color: "var(--ink)" }}
        />
      </div>

      {errorLocal && <div style={{ fontSize: 11.5, color: "var(--stamp)" }}>{errorLocal}</div>}

      <div style={{ display: "flex", gap: 7, marginTop: 2 }}>
        <button
          type="button"
          disabled={guardando}
          onClick={handleConfirmar}
          style={{
            flex: 1,
            padding: "8px 12px",
            borderRadius: 8,
            background: "var(--sage)",
            color: "#fff",
            border: "none",
            fontWeight: 700,
            fontSize: 12.5,
            cursor: guardando ? "not-allowed" : "pointer",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 5,
          }}
        >
          {guardando ? <Loader2 size={13} className="despensa-spin" /> : <Check size={14} />}
          {guardando ? "Registrando pago…" : "Registrar Pago de Préstamo"}
        </button>
      </div>
    </div>
  );
}

function TarjetaOrdenCompraChat({
  data,
  guardado,
  guardando,
  onDeshacer,
  onNavigate,
  onClose,
}) {
  return (
    <div
      style={{
        marginTop: 8,
        padding: "12px 14px",
        borderRadius: 14,
        background: "rgba(59, 130, 246, 0.08)",
        border: "1.5px solid rgba(59, 130, 246, 0.35)",
        boxShadow: "0 4px 16px rgba(0,0,0,0.05)",
        display: "flex",
        flexDirection: "column",
        gap: 8,
        maxWidth: "100%",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 6 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 7, color: "#2563eb", fontWeight: 700, fontSize: 13 }}>
          <ShoppingCart size={18} />
          <span>Añadido a la Orden de Compra</span>
        </div>
        <span style={{ fontSize: 11.5, fontWeight: 700, padding: "2px 8px", borderRadius: 999, background: "rgba(59, 130, 246, 0.15)", color: "#1d4ed8" }}>
          {data.folio || "Orden Abierta"}
        </span>
      </div>

      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "6px 10px", background: "var(--card)", borderRadius: 8, border: "1px solid var(--line-soft)" }}>
        <div>
          <strong style={{ fontSize: 13, color: "var(--ink)", display: "block" }}>{data.productoNombre}</strong>
          <span style={{ fontSize: 11, color: "var(--ink-soft)" }}>
            Cantidad: {data.cantidad || 1} {Number(data.cantidad) === 1 ? "unidad" : "unidades"}
          </span>
        </div>
        {data.precioUnitario && (
          <span style={{ fontSize: 12.5, fontWeight: 700, color: "var(--ink)", fontFamily: "monospace" }}>
            RD$ {((Number(data.cantidad) || 1) * Number(data.precioUnitario)).toLocaleString("es", { minimumFractionDigits: 2 })}
          </span>
        )}
      </div>

      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          marginTop: 4,
          borderTop: "1px solid rgba(59, 130, 246, 0.18)",
          paddingTop: 8,
          flexWrap: "wrap",
        }}
      >
        {onNavigate && (
          <button
            type="button"
            onClick={() => {
              onNavigate("ordenes-compra");
              onClose?.();
            }}
            style={{
              padding: "6px 11px",
              borderRadius: 8,
              background: "#2563eb",
              color: "#fff",
              border: "none",
              fontSize: 11.5,
              fontWeight: 600,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: 5,
            }}
          >
            <ShoppingCart size={12} /> Ver Órdenes de Compra
          </button>
        )}

        {data.ordenId && onDeshacer && (
          <button
            type="button"
            onClick={() => onDeshacer(data.ordenId, data.productoNombre)}
            disabled={guardando}
            style={{
              padding: "6px 10px",
              borderRadius: 8,
              background: "var(--card)",
              border: "1px solid var(--line)",
              color: "var(--stamp, #ef4444)",
              fontSize: 11.5,
              fontWeight: 600,
              cursor: guardando ? "not-allowed" : "pointer",
              display: "flex",
              alignItems: "center",
              gap: 5,
            }}
          >
            <RotateCcw size={12} /> Deshacer
          </button>
        )}
      </div>
    </div>
  );
}

function BannerGuardianFinanciero({
  tarjetas = [],
  prestamos = [],
  guardianActivo = false,
  onToggleGuardian,
  onAnalizarAhora,
  analizandoGuardian = false,
  evaluacionIndicadores = null,
  onPreguntar,
  onOptimizarIndicador,
  onNavigate,
  onClose,
}) {
  const [colapsado, setColapsado] = useState(() => (typeof window !== "undefined" ? window.innerWidth <= 640 : false));

  if (!guardianActivo) {
    return (
      <div
        style={{
          flexShrink: 0,
          padding: "9px 12px",
          borderRadius: 12,
          background: "var(--paper)",
          border: "1px solid var(--line)",
          marginBottom: 8,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
          flexWrap: "wrap",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0, flex: 1 }}>
          <AgenteAvatar guardianActivo={false} size={28} showBadge={false} />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: "var(--ink)" }}>
              Guardián Financiero en pausa
            </div>
            <div style={{ fontSize: 10.5, color: "var(--ink-soft)", lineHeight: 1.35 }}>
              Actívalo para monitorear indicadores fuera de rango y recibir alertas con estrategias en este chat.
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onToggleGuardian?.(true)}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 5,
            padding: "6px 11px",
            borderRadius: 8,
            border: "none",
            background: "var(--sage)",
            color: "#fff",
            fontSize: 11.5,
            fontWeight: 700,
            cursor: "pointer",
            whiteSpace: "nowrap",
          }}
        >
          <Shield size={13} /> Activar Guardián
        </button>
      </div>
    );
  }

  const tarjetasActivasCredito = (tarjetas || []).filter(
    (t) => t.estado === "Activa" && (t.tipoTarjeta || "Crédito") === "Crédito"
  );
  const tarjetasAlerta = tarjetasActivasCredito.filter((t) => {
    const sRD = Number(t.saldoActual) || 0;
    const lRD = Number(t.limiteCredito ?? t.limite) || 0;
    const sUSD = Number(t.saldoActualUSD) || 0;
    const lUSD = Number(t.limiteCreditoUSD) || 0;
    return (lRD > 0 && sRD > lRD) || (lUSD > 0 && sUSD > lUSD) || Number(t.cuotasVencidasUSD) > 0;
  });

  const alertasLista = evaluacionIndicadores?.alertas || [];
  const haySobregiro = tarjetasAlerta.length > 0;
  const hayFueraRango = alertasLista.length > 0;
  const tarjetaDestacada = tarjetasAlerta[0] || tarjetasActivasCredito[0] || null;

  return (
    <div
      style={{
        flexShrink: 0,
        padding: "10px 12px",
        borderRadius: 14,
        background: haySobregiro || hayFueraRango
          ? "linear-gradient(135deg, rgba(239, 68, 68, 0.12), rgba(245, 158, 11, 0.08))"
          : "linear-gradient(135deg, rgba(16, 185, 129, 0.08), rgba(59, 130, 246, 0.05))",
        border: haySobregiro || hayFueraRango ? "1.5px solid rgba(239, 68, 68, 0.45)" : "1.5px solid rgba(16, 185, 129, 0.3)",
        boxShadow: "0 4px 16px rgba(0,0,0,0.06)",
        marginBottom: 8,
        display: "flex",
        flexDirection: "column",
        gap: 8,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <AgenteAvatar tarjetas={tarjetas} prestamos={prestamos} guardianActivo={true} size={34} showBadge={false} />
          <div>
            <div style={{ fontSize: 12.5, fontWeight: 800, color: "var(--ink)", display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              <span>Guardián Financiero Gemini</span>
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 800,
                  padding: "2px 6px",
                  borderRadius: 999,
                  background: haySobregiro ? "#dc2626" : hayFueraRango ? "#d97706" : "#059669",
                  color: "#fff",
                }}
              >
                {haySobregiro
                  ? "🚨 SOBREGIRO DETECTADO"
                  : hayFueraRango
                  ? `⚠️ ${alertasLista.length} FUERA DE RANGO`
                  : "✨ GUARDIÁN ACTIVO"}
              </span>
            </div>
            <div style={{ fontSize: 11, color: "var(--ink-soft)" }}>
              {haySobregiro
                ? "Sobregiro en tarjeta detectado. Optimiza tu endeudamiento y flujo mensual."
                : hayFueraRango
                ? `${alertasLista[0]?.titulo}: ${alertasLista[0]?.valorActualTexto} (Meta ${alertasLista[0]?.metaTexto}).`
                : "Monitoreando tus indicadores reales para proteger tu salud financiera."}
            </div>
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <button
            type="button"
            onClick={() => onToggleGuardian?.(false)}
            title="Pausar Guardián Financiero"
            style={{
              background: "var(--card)",
              border: "1px solid var(--line)",
              borderRadius: 7,
              cursor: "pointer",
              color: "var(--ink-soft)",
              padding: "3px 7px",
              fontSize: 10.5,
              fontWeight: 600,
              display: "flex",
              alignItems: "center",
              gap: 3,
            }}
          >
            <Power size={11} /> Pausar
          </button>
          <button
            type="button"
            onClick={() => setColapsado(!colapsado)}
            style={{
              background: "none",
              border: "none",
              cursor: "pointer",
              color: "var(--ink-soft)",
              padding: "4px",
              display: "flex",
              alignItems: "center",
            }}
            title={colapsado ? "Expandir guardián" : "Minimizar"}
          >
            {colapsado ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
          </button>
        </div>
      </div>

      {!colapsado && (
        <>
          {tarjetaDestacada && (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: tarjetaDestacada.tieneMonedaSecundaria ? "1fr 1fr" : "1fr",
                gap: 6,
                padding: "8px 10px",
                borderRadius: 10,
                background: "var(--card)",
                border: "1px solid var(--line-soft)",
                fontSize: 11.5,
              }}
            >
              <div>
                <span style={{ color: "var(--ink-soft)", display: "block", fontSize: 10.5 }}>
                  {tarjetaDestacada.nombre || "Tarjeta"} {tarjetaDestacada.ultimos4 ? `••••${tarjetaDestacada.ultimos4}` : ""} (RD$)
                </span>
                <strong style={{ color: Number(tarjetaDestacada.saldoActual) > Number(tarjetaDestacada.limiteCredito ?? tarjetaDestacada.limite) && Number(tarjetaDestacada.limiteCredito ?? tarjetaDestacada.limite) > 0 ? "#dc2626" : "var(--ink)", fontFamily: "monospace", fontSize: 12 }}>
                  RD$ {(Number(tarjetaDestacada.saldoActual) || 0).toLocaleString("es", { minimumFractionDigits: 2 })}
                </strong>
                {(() => {
                  const lim = Number(tarjetaDestacada.limiteCredito ?? tarjetaDestacada.limite) || 0;
                  const sal = Number(tarjetaDestacada.saldoActual) || 0;
                  const sob = lim > 0 && sal > lim ? sal - lim : 0;
                  return (
                    <div style={{ fontSize: 10, color: sob > 0 ? "#dc2626" : "var(--sage)", fontWeight: 700 }}>
                      {sob > 0
                        ? `Límite RD$ ${lim.toLocaleString("es")} (Sobregiro: -RD$ ${sob.toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 })})`
                        : lim > 0
                        ? `Límite RD$ ${lim.toLocaleString("es")} · Mín: RD$ ${(Number(tarjetaDestacada.pagoMinimo) || 0).toLocaleString("es", { minimumFractionDigits: 2 })}`
                        : `Mín: RD$ ${(Number(tarjetaDestacada.pagoMinimo) || 0).toLocaleString("es", { minimumFractionDigits: 2 })}`}
                    </div>
                  );
                })()}
              </div>
              {tarjetaDestacada.tieneMonedaSecundaria && (
                <div style={{ textAlign: "right" }}>
                  <span style={{ color: "var(--ink-soft)", display: "block", fontSize: 10.5 }}>Balance USD</span>
                  <strong style={{ color: Number(tarjetaDestacada.cuotasVencidasUSD) > 0 ? "#dc2626" : "var(--ink)", fontFamily: "monospace", fontSize: 12 }}>
                    US$ {(Number(tarjetaDestacada.saldoActualUSD) || 0).toLocaleString("es", { minimumFractionDigits: 2 })}
                  </strong>
                  <div style={{ fontSize: 10, color: Number(tarjetaDestacada.cuotasVencidasUSD) > 0 ? "#dc2626" : "var(--sage)", fontWeight: 700 }}>
                    {Number(tarjetaDestacada.cuotasVencidasUSD) > 0
                      ? `${Number(tarjetaDestacada.cuotasVencidasUSD)} cuota vencida: US$ ${(Number(tarjetaDestacada.pagoMinimoUSD) || 0).toFixed(2)}`
                      : `Al día · Mín: US$ ${(Number(tarjetaDestacada.pagoMinimoUSD) || 0).toFixed(2)}`}
                  </div>
                </div>
              )}
            </div>
          )}

          <div style={{ display: "flex", gap: 5, flexWrap: "wrap", paddingTop: 2 }}>
            {onAnalizarAhora && (
              <button
                type="button"
                disabled={analizandoGuardian}
                onClick={onAnalizarAhora}
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  padding: "5px 9px",
                  borderRadius: 7,
                  background: hayFueraRango ? "#d97706" : "var(--ink)",
                  color: "#fff",
                  border: "none",
                  cursor: analizandoGuardian ? "not-allowed" : "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: 4,
                }}
              >
                {analizandoGuardian ? <Loader2 size={12} className="despensa-spin" /> : <Sparkles size={12} />}
                {analizandoGuardian ? "Evaluando…" : "Evaluar indicadores en chat"}
              </button>
            )}
            {onOptimizarIndicador && (
              <button
                type="button"
                onClick={() => onOptimizarIndicador("endeudamiento", 30)}
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  padding: "5px 9px",
                  borderRadius: 7,
                  background: "var(--sage)",
                  color: "#fff",
                  border: "none",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: 4,
                }}
              >
                <Target size={12} /> Optimizar al 30% (Gemini)
              </button>
            )}
            <button
              type="button"
              onClick={() => onPreguntar?.("¿Cuál es mi plan de choque para salir de deudas y optimizar mi nivel de endeudamiento?")}
              style={{
                fontSize: 11,
                fontWeight: 700,
                padding: "5px 9px",
                borderRadius: 7,
                background: haySobregiro ? "#dc2626" : "var(--card)",
                color: haySobregiro ? "#fff" : "var(--ink)",
                border: haySobregiro ? "none" : "1px solid var(--line)",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: 4,
              }}
            >
              🚨 Plan de Choque
            </button>
            <button
              type="button"
              onClick={() => onPreguntar?.("Ayúdame a recortar gastos innecesarios este mes para pagar deudas")}
              style={{
                fontSize: 11,
                fontWeight: 700,
                padding: "5px 9px",
                borderRadius: 7,
                background: "var(--card)",
                border: "1px solid var(--line)",
                color: "var(--ink)",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: 4,
              }}
            >
              <Scissors size={12} style={{ color: "#f59e0b" }} /> Recortar Gastos
            </button>
            <button
              type="button"
              onClick={() => onPreguntar?.("¿Cómo uso mi Salario de Navidad (Ley 16-92) para liquidar mis deudas?")}
              style={{
                fontSize: 11,
                fontWeight: 700,
                padding: "5px 9px",
                borderRadius: 7,
                background: "var(--card)",
                border: "1px solid var(--line)",
                color: "var(--ink)",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: 4,
              }}
            >
              <Gift size={12} style={{ color: "#10b981" }} /> Salario Navidad
            </button>
            <button
              type="button"
              onClick={() => onPreguntar?.("¿Puedo gastar en una salida o compra no esencial en este momento?")}
              style={{
                fontSize: 11,
                fontWeight: 700,
                padding: "5px 9px",
                borderRadius: 7,
                background: "var(--card)",
                border: "1px solid var(--line)",
                color: "var(--ink)",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: 4,
              }}
            >
              <Shield size={12} style={{ color: "var(--sage)" }} /> ¿Puedo gastar?
            </button>
            {onNavigate && (
              <button
                type="button"
                onClick={() => {
                  onNavigate("estrategia-deudas");
                  onClose?.();
                }}
                style={{
                  fontSize: 11,
                  fontWeight: 600,
                  padding: "5px 9px",
                  borderRadius: 7,
                  background: "none",
                  border: "none",
                  color: "var(--sage)",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: 3,
                }}
              >
                Estrategia Deudas <ArrowRight size={11} />
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function TarjetaAlertaGuardianChat({
  data,
  onOptimizarIndicador,
  onEnviarMensaje,
  onPausarGuardian,
  onNavigate,
  onClose,
}) {
  if (!data) return null;
  const ind = data.indicadorPrioritario || "endeudamiento";
  const meta = Number(data.metaObjetivo) || (ind === "ahorro" ? 20 : ind === "fondo" ? 3 : 30);
  const unidad = ind === "fondo" ? " meses" : "%";

  return (
    <div
      style={{
        marginTop: 8,
        padding: "12px 14px",
        borderRadius: 14,
        background: "linear-gradient(135deg, rgba(245, 158, 11, 0.1), rgba(239, 68, 68, 0.06))",
        border: "1.5px solid rgba(245, 158, 11, 0.45)",
        boxShadow: "0 4px 16px rgba(0,0,0,0.06)",
        display: "flex",
        flexDirection: "column",
        gap: 9,
        maxWidth: "100%",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, flexWrap: "wrap", borderBottom: "1px solid rgba(245, 158, 11, 0.25)", paddingBottom: 7 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6, color: "#b45309", fontWeight: 800, fontSize: 13 }}>
          <ShieldAlert size={17} />
          <span>{data.tituloAlerta || "Alerta del Guardián Financiero"}</span>
        </div>
        <span style={{ fontSize: 10, fontWeight: 700, padding: "2px 8px", borderRadius: 999, background: "rgba(245, 158, 11, 0.18)", color: "#b45309" }}>
          Estrategia Gemini
        </span>
      </div>

      {Array.isArray(data.alertas) && data.alertas.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
          {data.alertas.map((al, idx) => (
            <div
              key={al.id || idx}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
                padding: "6px 9px",
                borderRadius: 8,
                background: "var(--card)",
                border: al.severidad === "critica" ? "1px solid rgba(239, 68, 68, 0.4)" : "1px solid var(--line-soft)",
                fontSize: 11,
                flexWrap: "wrap",
              }}
            >
              <span style={{ fontWeight: 700, color: al.severidad === "critica" ? "#dc2626" : "var(--ink)" }}>
                {al.titulo}
              </span>
              <span className="despensa-mono" style={{ fontWeight: 700, color: al.severidad === "critica" ? "#dc2626" : "#d97706" }}>
                {al.valorActualTexto} · Meta {al.metaTexto}
              </span>
            </div>
          ))}
        </div>
      )}

      {Array.isArray(data.estrategiaGasto) && data.estrategiaGasto.length > 0 && (
        <div style={{ background: "var(--card)", borderRadius: 10, padding: "9px 11px", border: "1px solid var(--line-soft)" }}>
          <div style={{ fontSize: 11, fontWeight: 800, color: "var(--sage)", textTransform: "uppercase", marginBottom: 5 }}>
            Estrategia recomendada para volver al rango óptimo
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
            {data.estrategiaGasto.map((paso, idx) => (
              <div key={idx} style={{ display: "flex", alignItems: "flex-start", gap: 6, fontSize: 11.5, color: "var(--ink)", lineHeight: 1.4 }}>
                <span style={{ fontWeight: 800, color: "var(--sage)", minWidth: 16 }}>{idx + 1}.</span>
                <span>{paso}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", paddingTop: 2 }}>
        {onOptimizarIndicador && (
          <button
            type="button"
            onClick={() => onOptimizarIndicador(ind, meta)}
            style={{
              padding: "6px 11px",
              borderRadius: 8,
              background: "var(--sage)",
              color: "#fff",
              border: "none",
              fontSize: 11.5,
              fontWeight: 700,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: 5,
            }}
          >
            <Target size={12} /> Plan óptimo ({meta}{unidad}) con Gemini
          </button>
        )}
        <button
          type="button"
          onClick={() => onEnviarMensaje?.("Dame un plan de recorte de gastos para esta quincena según la alerta del Guardián")}
          style={{
            padding: "6px 10px",
            borderRadius: 8,
            background: "var(--card)",
            border: "1px solid var(--line)",
            color: "var(--ink)",
            fontSize: 11.5,
            fontWeight: 600,
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            gap: 4,
          }}
        >
          <Scissors size={12} style={{ color: "#f59e0b" }} /> Recortar gastos
        </button>
        {onNavigate && (
          <button
            type="button"
            onClick={() => {
              onNavigate(ind === "endeudamiento" ? "estrategia-deudas" : "presupuesto-mensual");
              onClose?.();
            }}
            style={{
              padding: "6px 10px",
              borderRadius: 8,
              background: "var(--card)",
              border: "1px solid var(--line)",
              color: "var(--sage)",
              fontSize: 11.5,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Ir al módulo →
          </button>
        )}
        {onPausarGuardian && (
          <button
            type="button"
            onClick={onPausarGuardian}
            style={{
              marginLeft: "auto",
              padding: "6px 9px",
              borderRadius: 8,
              background: "none",
              border: "1px solid var(--line-soft)",
              color: "var(--ink-soft)",
              fontSize: 11,
              cursor: "pointer",
            }}
          >
            Pausar Guardián
          </button>
        )}
      </div>
    </div>
  );
}

function TarjetaPlanDeudasChat({ tarjetas = [], onNavigate, onClose, onEnviarMensaje, onOptimizarIndicador }) {
  const tarjetasActivas = (tarjetas || []).filter(
    (t) => t.estado === "Activa" && (t.tipoTarjeta || "Crédito") === "Crédito"
  );
  const tarjetaPrincipal =
    tarjetasActivas.find((t) => {
      const sRD = Number(t.saldoActual) || 0;
      const lRD = Number(t.limiteCredito ?? t.limite) || 0;
      return (lRD > 0 && sRD > lRD) || Number(t.cuotasVencidasUSD) > 0;
    }) || tarjetasActivas[0] || null;

  const saldoRD = Number(tarjetaPrincipal?.saldoActual) || 0;
  const limiteRD = Number(tarjetaPrincipal?.limiteCredito ?? tarjetaPrincipal?.limite) || 0;
  const sobregiroRD = limiteRD > 0 && saldoRD > limiteRD ? saldoRD - limiteRD : 0;
  const pagoMinRD = Number(tarjetaPrincipal?.pagoMinimo) || 0;
  const saldoUSD = Number(tarjetaPrincipal?.saldoActualUSD) || 0;
  const limiteUSD = Number(tarjetaPrincipal?.limiteCreditoUSD) || 0;
  const pagoMinUSD = Number(tarjetaPrincipal?.pagoMinimoUSD) || 0;
  const cuotasVencUSD = Number(tarjetaPrincipal?.cuotasVencidasUSD) || 0;

  return (
    <div
      style={{
        marginTop: 8,
        padding: "12px 14px",
        borderRadius: 14,
        background: "rgba(239, 68, 68, 0.05)",
        border: "1.5px solid rgba(239, 68, 68, 0.35)",
        boxShadow: "0 4px 16px rgba(0,0,0,0.05)",
        display: "flex",
        flexDirection: "column",
        gap: 10,
        maxWidth: "100%",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: "1px solid rgba(239, 68, 68, 0.2)", paddingBottom: 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 7, color: "#dc2626", fontWeight: 800, fontSize: 13.5 }}>
          <ShieldAlert size={18} />
          <span>Plan de Choque Anti-Deuda</span>
        </div>
        <span style={{ fontSize: 11, fontWeight: 800, padding: "2px 8px", borderRadius: 999, background: "rgba(239, 68, 68, 0.15)", color: "#dc2626" }}>
          {sobregiroRD > 0 || cuotasVencUSD > 0 ? "🚨 Prioridad Alta" : "🛡️ Control Activo"}
        </span>
      </div>

      {tarjetaPrincipal ? (
        <div style={{ background: "var(--card)", borderRadius: 10, padding: "10px 12px", border: "1px solid var(--line-soft)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6, fontWeight: 700, fontSize: 12, flexWrap: "wrap", gap: 4 }}>
            <span style={{ color: "var(--ink)" }}>
              {tarjetaPrincipal.nombre || tarjetaPrincipal.banco || "Tarjeta"} {tarjetaPrincipal.ultimos4 ? `••••${tarjetaPrincipal.ultimos4}` : ""}
            </span>
            <span style={{ color: "#dc2626", fontFamily: "monospace" }}>
              Corte: día {tarjetaPrincipal.fechaCorte ?? "N/D"} | Pago: día {tarjetaPrincipal.fechaPago ?? "N/D"}
            </span>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: tarjetaPrincipal.tieneMonedaSecundaria ? "1fr 1fr" : "1fr", gap: 8, fontSize: 11.5 }}>
            <div style={{ background: "rgba(239, 68, 68, 0.05)", padding: "6px 8px", borderRadius: 7 }}>
              <span style={{ color: "var(--ink-soft)", display: "block" }}>Pesos Dominicanos</span>
              <strong style={{ color: sobregiroRD > 0 ? "#dc2626" : "var(--ink)", fontSize: 12.5 }}>
                RD$ {saldoRD.toLocaleString("es", { minimumFractionDigits: 2 })}
              </strong>
              <div style={{ fontSize: 10.5, color: sobregiroRD > 0 ? "#dc2626" : "var(--ink-soft)" }}>
                {limiteRD > 0 ? `Límite RD$ ${limiteRD.toLocaleString("es")}` : "Sin límite definido"}
                {sobregiroRD > 0 ? ` · Sobregiro RD$ ${sobregiroRD.toLocaleString("es", { minimumFractionDigits: 2 })}` : ""}
              </div>
              <div style={{ fontSize: 10, color: "var(--ink-soft)" }}>
                Pago Mínimo: RD$ {pagoMinRD.toLocaleString("es", { minimumFractionDigits: 2 })}
              </div>
            </div>
            {tarjetaPrincipal.tieneMonedaSecundaria && (
              <div style={{ background: "rgba(16, 185, 129, 0.06)", padding: "6px 8px", borderRadius: 7 }}>
                <span style={{ color: "var(--ink-soft)", display: "block" }}>Dólares Americanos</span>
                <strong style={{ color: cuotasVencUSD > 0 ? "#dc2626" : "var(--ink)", fontSize: 12.5 }}>
                  US$ {saldoUSD.toLocaleString("es", { minimumFractionDigits: 2 })}
                </strong>
                <div style={{ fontSize: 10.5, color: cuotasVencUSD > 0 ? "#dc2626" : "var(--sage)", fontWeight: 700 }}>
                  {cuotasVencUSD > 0 ? `${cuotasVencUSD} cuota(s) vencida(s)` : "Al día (0 vencidas)"}
                </div>
                <div style={{ fontSize: 10, color: "var(--ink-soft)" }}>
                  Pago Mínimo: US$ {pagoMinUSD.toFixed(2)}{limiteUSD > 0 ? ` (Límite: US$ ${limiteUSD.toLocaleString("es")})` : ""}
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div style={{ fontSize: 12, color: "var(--ink-soft)", background: "var(--card)", padding: "8px 10px", borderRadius: 9 }}>
          No tienes tarjetas de crédito activas con deuda registrada; enfoca el plan en tus préstamos vigentes.
        </div>
      )}

      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", borderTop: "1px solid rgba(239, 68, 68, 0.2)", paddingTop: 8 }}>
        {onOptimizarIndicador && (
          <button
            type="button"
            onClick={() => onOptimizarIndicador("endeudamiento", 30)}
            style={{
              padding: "6px 11px",
              borderRadius: 8,
              background: "var(--sage)",
              color: "#fff",
              border: "none",
              fontSize: 11.5,
              fontWeight: 700,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: 5,
            }}
          >
            <Target size={12} /> Llevar Endeudamiento al 30%
          </button>
        )}
        {onNavigate && (
          <button
            type="button"
            onClick={() => {
              onNavigate("estrategia-deudas");
              onClose?.();
            }}
            style={{
              padding: "6px 11px",
              borderRadius: 8,
              background: "#dc2626",
              color: "#fff",
              border: "none",
              fontSize: 11.5,
              fontWeight: 700,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: 5,
            }}
          >
            🎯 Ver Estrategia de Deudas
          </button>
        )}
        <button
          type="button"
          onClick={() => onEnviarMensaje?.("Ayúdame a recortar gastos innecesarios este mes")}
          style={{
            padding: "6px 10px",
            borderRadius: 8,
            background: "var(--card)",
            border: "1px solid var(--line)",
            color: "var(--ink)",
            fontSize: 11.5,
            fontWeight: 600,
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            gap: 4,
          }}
        >
          <Scissors size={12} style={{ color: "#f59e0b" }} /> Recortar Gastos
        </button>
        <button
          type="button"
          onClick={() => onEnviarMensaje?.("¿Cómo uso mi Salario de Navidad (Ley 16-92) para liquidar deudas?")}
          style={{
            padding: "6px 10px",
            borderRadius: 8,
            background: "var(--card)",
            border: "1px solid var(--line)",
            color: "var(--ink)",
            fontSize: 11.5,
            fontWeight: 600,
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            gap: 4,
          }}
        >
          <Gift size={12} style={{ color: "#10b981" }} /> Plan Salario Navidad
        </button>
      </div>
    </div>
  );
}

function construirDetalleEndeudamiento({ prestamos = [], tarjetas = [], fuentesIngreso = [], movimientos = [], tipoCambio = null, enfoque = "nivel" }) {
  const ingresoMensual = ingresoMensualNeto(fuentesIngreso);

  const prestamosDetalle = (prestamos || [])
    .map((p) => {
      const pagado = pagadoDePrestamo(p, movimientos);
      const comp = evaluarCompromisoMensualPrestamo(p, pagado);
      if (!comp.incluido || comp.montoMensual <= 0) return null;
      return {
        id: p.id,
        numero: p.numero || "Préstamo",
        entidadName: p.entidadName || p.tipo || "Entidad",
        tipo: p.tipo || "",
        cuota: comp.montoMensual,
        etiqueta: comp.etiqueta,
        pendiente: comp.pendiente,
        tasaInteres: p.tasaInteres,
      };
    })
    .filter(Boolean);

  const cuotaPrestamos = prestamosDetalle.reduce((s, p) => s + p.cuota, 0);

  const tarjetasActivas = (tarjetas || []).filter((t) => t.estado === "Activa");
  const tarjetasDetalle = tarjetasActivas.map((t) => {
    const saldoRD = Number(t.saldoActual) || 0;
    const limiteRD = Number(t.limiteCredito ?? t.limite) || 0;
    const saldoUSD = t.tieneMonedaSecundaria && t.saldoActualUSD ? Number(t.saldoActualUSD) : 0;
    const pagoMinRD =
      (Number(t.pagoMinimo) || 0) +
      (t.tieneMonedaSecundaria && t.pagoMinimoUSD && tipoCambio ? Number(t.pagoMinimoUSD) * tipoCambio : 0);
    const deudaEqRD = saldoRD + (saldoUSD && tipoCambio ? saldoUSD * tipoCambio : 0);
    return {
      id: t.id,
      nombre: t.nombre || t.banco || "Tarjeta",
      ultimos4: t.ultimos4 || "",
      saldoRD,
      limiteRD,
      saldoUSD,
      pagoMinRD,
      deudaEqRD,
      enSobregiro: limiteRD > 0 && saldoRD > limiteRD,
    };
  });

  const pagoTarjetas = tarjetasDetalle.reduce((s, t) => s + t.pagoMinRD, 0);
  const deudaTotalTarjetas = tarjetasDetalle.reduce((s, t) => s + t.deudaEqRD, 0);
  const compromisoMensual = cuotaPrestamos + pagoTarjetas;
  const pct = ingresoMensual > 0 ? (compromisoMensual / ingresoMensual) * 100 : 0;

  let nivelLabel = "Saludable";
  let nivelColor = "var(--sage)";
  let nivelBg = "var(--sage-bg)";
  let significado =
    "Tus cuotas fijas de deuda representan menos del 20% de tu ingreso neto mensual. Tienes buena holgura para ahorro, imprevistos e inversión.";
  if (pct >= 50) {
    nivelLabel = "Crítico";
    nivelColor = "#dc2626";
    nivelBg = "rgba(239, 68, 68, 0.12)";
    significado =
      "Más de la mitad de tu ingreso mensual está comprometida en cuotas fijas de deuda. Esto reduce tu liquidez disponible y te expone a sobregiros ante cualquier gasto imprevisto; la prioridad es frenar nueva deuda y amortizar las más costosas.";
  } else if (pct >= 35) {
    nivelLabel = "Alto";
    nivelColor = "var(--stamp)";
    nivelBg = "var(--stamp-bg)";
    significado =
      "Entre el 35% y 50% de tu ingreso neto se destina a pagar cuotas de préstamos y mínimos de tarjetas. Es manejable, pero deja poco margen: evita adquirir compromisos nuevos hasta bajar del 35%.";
  } else if (pct >= 20) {
    nivelLabel = "Moderado";
    nivelColor = "#d97706";
    nivelBg = "rgba(245, 158, 11, 0.12)";
    significado =
      "Tus cuotas de deuda consumen entre 20% y 35% de tu ingreso mensual. Estás en un rango controlado, aunque conviene priorizar abonos extra al saldo de mayor interés.";
  }

  return {
    enfoque,
    ingresoMensual,
    cuotaPrestamos,
    pagoTarjetas,
    deudaTotalTarjetas,
    compromisoMensual,
    pct,
    nivelLabel,
    nivelColor,
    nivelBg,
    significado,
    prestamosDetalle,
    tarjetasDetalle,
  };
}

function TarjetaDetalleEndeudamientoChat({ data, onNavigate, onClose }) {
  if (!data) return null;
  const fmt = (n) =>
    `RD$ ${Number(n || 0).toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  return (
    <div
      style={{
        marginTop: 8,
        padding: "12px 13px",
        borderRadius: 14,
        background: "var(--paper)",
        border: "1px solid var(--line)",
        display: "flex",
        flexDirection: "column",
        gap: 10,
        maxWidth: "100%",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap", borderBottom: "1px solid var(--line-soft)", paddingBottom: 8 }}>
        <div>
          <div style={{ fontSize: 12.5, fontWeight: 700, color: "var(--ink)" }}>
            Detalle de tu nivel de endeudamiento
          </div>
          <div style={{ fontSize: 11, color: "var(--ink-soft)", marginTop: 2 }}>
            Compromiso mensual: <strong className="despensa-mono" style={{ color: "var(--ink)" }}>{fmt(data.compromisoMensual)}</strong> de{" "}
            <strong className="despensa-mono">{fmt(data.ingresoMensual)}</strong>
          </div>
        </div>
        <span
          style={{
            fontSize: 11,
            fontWeight: 700,
            padding: "3px 9px",
            borderRadius: 999,
            background: data.nivelBg,
            color: data.nivelColor,
          }}
        >
          {Number(data.pct || 0).toFixed(1)}% · {data.nivelLabel}
        </span>
      </div>

      <div style={{ fontSize: 12, lineHeight: 1.45, color: "var(--ink)", background: "var(--card)", padding: "9px 11px", borderRadius: 10, border: "1px solid var(--line-soft)" }}>
        <strong>¿Qué significan estas deudas?</strong>
        <div style={{ color: "var(--ink-soft)", marginTop: 3 }}>{data.significado}</div>
      </div>

      {/* Desglose de cuotas de préstamos */}
      <div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5, fontWeight: 700, color: "var(--ink)", marginBottom: 5 }}>
          <span>Compromiso en préstamos ({data.prestamosDetalle?.length || 0})</span>
          <span className="despensa-mono" style={{ color: "var(--stamp)" }}>{fmt(data.cuotaPrestamos)}/mes</span>
        </div>
        {data.prestamosDetalle?.length > 0 ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
            {data.prestamosDetalle.map((p) => (
              <div
                key={p.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                  padding: "7px 9px",
                  borderRadius: 8,
                  background: "var(--card)",
                  border: "1px solid var(--line-soft)",
                  fontSize: 11.5,
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600, color: "var(--ink)" }}>
                    <span className="despensa-mono" style={{ color: "var(--stamp)" }}>{p.numero}</span> · {p.entidadName}
                  </div>
                  <div style={{ fontSize: 10.5, color: "var(--ink-soft)" }}>
                    {p.etiqueta ? `${p.etiqueta} · ` : ""}
                    Falta: <span className="despensa-mono">{fmt(p.pendiente)}</span>
                    {p.tasaInteres ? ` · Tasa ${p.tasaInteres}%` : ""}
                  </div>
                </div>
                <div className="despensa-mono" style={{ fontWeight: 700, color: "var(--stamp)", whiteSpace: "nowrap" }}>
                  {fmt(p.cuota)}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div style={{ fontSize: 11.5, color: "var(--ink-soft)" }}>No hay préstamos activos con compromiso mensual.</div>
        )}
      </div>

      {/* Desglose de tarjetas */}
      {data.tarjetasDetalle?.length > 0 && (
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5, fontWeight: 700, color: "var(--ink)", marginBottom: 5 }}>
            <span>Tarjetas activas ({data.tarjetasDetalle.length})</span>
            <span className="despensa-mono" style={{ color: "var(--stamp)" }}>Deuda: {fmt(data.deudaTotalTarjetas)}</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
            {data.tarjetasDetalle.map((t) => (
              <div
                key={t.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                  padding: "7px 9px",
                  borderRadius: 8,
                  background: "var(--card)",
                  border: "1px solid var(--line-soft)",
                  fontSize: 11.5,
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600, color: "var(--ink)" }}>
                    {t.nombre}{t.ultimos4 ? ` ••••${t.ultimos4}` : ""}
                  </div>
                  <div style={{ fontSize: 10.5, color: t.enSobregiro ? "#dc2626" : "var(--ink-soft)" }}>
                    {t.enSobregiro ? "Sobre límite · " : ""}
                    Pago mín.: <span className="despensa-mono">{fmt(t.pagoMinRD)}</span>
                    {t.saldoUSD > 0 ? ` · US$ ${t.saldoUSD.toFixed(2)}` : ""}
                  </div>
                </div>
                <div className="despensa-mono" style={{ fontWeight: 700, color: "var(--ink)", whiteSpace: "nowrap" }}>
                  {fmt(t.saldoRD)}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", paddingTop: 4 }}>
        {data.onOptimizar && (
          <button
            type="button"
            onClick={() => data.onOptimizar("endeudamiento", 30)}
            style={{
              padding: "6px 11px",
              borderRadius: 8,
              background: "var(--sage)",
              border: "none",
              color: "#fff",
              fontSize: 11.5,
              fontWeight: 700,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: 5,
            }}
          >
            <Target size={12} /> Optimizar al 30% con Gemini
          </button>
        )}
        {onNavigate && (
          <>
            <button
              type="button"
              onClick={() => {
                onNavigate("prestamos", { soloCuotasEndeudamiento: true });
                onClose?.();
              }}
              style={{
                padding: "6px 10px",
                borderRadius: 8,
                background: "var(--card)",
                border: "1px solid var(--line)",
                color: "var(--ink)",
                fontSize: 11.5,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Ver préstamos de cuotas
            </button>
            <button
              type="button"
              onClick={() => {
                onNavigate("tarjetas");
                onClose?.();
              }}
              style={{
                padding: "6px 10px",
                borderRadius: 8,
                background: "var(--card)",
                border: "1px solid var(--line)",
                color: "var(--ink)",
                fontSize: 11.5,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Ver tarjetas
            </button>
            <button
              type="button"
              onClick={() => {
                onNavigate("estrategia-deudas");
                onClose?.();
              }}
              style={{
                padding: "6px 10px",
                borderRadius: 8,
                background: "var(--card)",
                border: "1px solid var(--line)",
                color: "var(--ink)",
                fontSize: 11.5,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Estrategia de deudas
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function TarjetaOptimizadorIndicadorChat({
  data,
  prestamos = [],
  tarjetas = [],
  fuentesIngreso = [],
  movimientos = [],
  cuentas = [],
  presupuesto = null,
  tipoCambio = null,
  onNavigate,
  onClose,
  onEnviarMensaje,
}) {
  const [indicador, setIndicador] = useState(data?.indicador || "endeudamiento");
  const [metaObjetivo, setMetaObjetivo] = useState(() => {
    if (Number(data?.metaObjetivo) > 0) return Number(data.metaObjetivo);
    return data?.indicador === "ahorro" ? 20 : data?.indicador === "fondo" ? 3 : 30;
  });
  const [recorteVarPct, setRecorteVarPct] = useState(25);
  const [planGemini, setPlanGemini] = useState(data?.planInicial || null);
  const [cargandoPlan, setCargandoPlan] = useState(false);
  const [errorPlan, setErrorPlan] = useState(null);

  const contexto = construirContextoOptimizacion({
    indicador,
    metaObjetivo,
    prestamos,
    tarjetas,
    fuentesIngreso,
    movimientos,
    cuentas,
    presupuesto,
    tipoCambio,
  });

  const [deudasSeleccionadas, setDeudasSeleccionadas] = useState(() =>
    (contexto.rutaOptimaDeudas || []).map((d) => d.id)
  );

  // Sincronizar deudas sugeridas al cambiar indicador o meta
  useEffect(() => {
    setDeudasSeleccionadas((contexto.rutaOptimaDeudas || []).map((d) => d.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [indicador, metaObjetivo, prestamos?.length, tarjetas?.length]);

  const solicitarPlanGemini = async (indTarget = indicador, metaTarget = metaObjetivo, preguntaExtra = "") => {
    const ctxActual = construirContextoOptimizacion({
      indicador: indTarget,
      metaObjetivo: metaTarget,
      prestamos,
      tarjetas,
      fuentesIngreso,
      movimientos,
      cuentas,
      presupuesto,
      tipoCambio,
    });
    setCargandoPlan(true);
    setErrorPlan(null);
    try {
      const res = await optimizarIndicadorConGemini({
        indicador: indTarget,
        metaObjetivo: metaTarget,
        contextoFinanciero: ctxActual,
        preguntaExtra,
      });
      setPlanGemini(res?.plan || null);
    } catch (err) {
      setErrorPlan(err?.message || "No se pudo generar el plan con Gemini.");
    } finally {
      setCargandoPlan(false);
    }
  };

  useEffect(() => {
    const esReciente = !data?.requestNonce || Date.now() - Number(data.requestNonce) < 30000;
    if (data?.autoGenerarGemini && esReciente && !planGemini && !cargandoPlan && !errorPlan) {
      solicitarPlanGemini(indicador, metaObjetivo, data?.preguntaExtra || "");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.requestNonce]);

  const fmt = (n) =>
    `RD$ ${Number(n || 0).toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const simulacion =
    indicador === "endeudamiento"
      ? simularEscenarioEndeudamiento(contexto, deudasSeleccionadas, recorteVarPct)
      : null;

  const valorActual =
    indicador === "ahorro"
      ? contexto.pctCapacidadAhorro
      : indicador === "fondo"
      ? contexto.mesesCobertura
      : contexto.pctEndeudamiento;

  const valorProyectado =
    indicador === "endeudamiento" && simulacion ? simulacion.pctProyectado : valorActual;

  const yaCumpleActual =
    indicador === "endeudamiento"
      ? valorActual <= metaObjetivo + 0.05
      : valorActual >= metaObjetivo - 0.05;

  const presetsMeta =
    indicador === "endeudamiento"
      ? [
          { val: 20, label: "20% Ideal" },
          { val: 25, label: "25% Seguro" },
          { val: 30, label: "30% Óptimo ⭐" },
          { val: 35, label: "35% Límite" },
        ]
      : indicador === "ahorro"
      ? [
          { val: 15, label: "15% Base" },
          { val: 20, label: "20% Óptimo ⭐" },
          { val: 25, label: "25% Alto" },
          { val: 30, label: "30% Acelerado" },
        ]
      : [
          { val: 3, label: "3 meses ⭐" },
          { val: 6, label: "6 meses Óptimo" },
          { val: 9, label: "9 meses Blindado" },
        ];

  const cambiarIndicador = (nuevoInd) => {
    const nuevaMeta = nuevoInd === "ahorro" ? 20 : nuevoInd === "fondo" ? 3 : 30;
    setIndicador(nuevoInd);
    setMetaObjetivo(nuevaMeta);
    setPlanGemini(null);
    setErrorPlan(null);
    solicitarPlanGemini(nuevoInd, nuevaMeta);
  };

  const toggleDeuda = (id) => {
    setDeudasSeleccionadas((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  return (
    <div
      style={{
        marginTop: 8,
        padding: "12px 14px",
        borderRadius: 14,
        background: "linear-gradient(135deg, rgba(16, 185, 129, 0.07), rgba(59, 130, 246, 0.05))",
        border: "1.5px solid rgba(16, 185, 129, 0.35)",
        boxShadow: "0 4px 18px rgba(0,0,0,0.06)",
        display: "flex",
        flexDirection: "column",
        gap: 10,
        maxWidth: "100%",
      }}
    >
      {/* Cabecera */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap", borderBottom: "1px solid rgba(16, 185, 129, 0.22)", paddingBottom: 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 7, color: "var(--sage)", fontWeight: 800, fontSize: 13.5 }}>
          <Sparkles size={17} />
          <span>Agente Optimizador con Gemini</span>
        </div>
        <span
          style={{
            fontSize: 10.5,
            fontWeight: 800,
            padding: "2px 8px",
            borderRadius: 999,
            background: yaCumpleActual ? "rgba(16, 185, 129, 0.18)" : "rgba(245, 158, 11, 0.18)",
            color: yaCumpleActual ? "#047857" : "#b45309",
          }}
        >
          {yaCumpleActual ? "En rango óptimo" : `Meta: ${metaObjetivo}${indicador === "fondo" ? " meses" : "%"}`}
        </span>
      </div>

      {/* Selector de Indicador */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 5 }}>
        {[
          { id: "endeudamiento", label: "Endeudamiento" },
          { id: "ahorro", label: "Cap. de Ahorro" },
          { id: "fondo", label: "Fondo Emergencia" },
        ].map((tabInd) => (
          <button
            key={tabInd.id}
            type="button"
            onClick={() => cambiarIndicador(tabInd.id)}
            style={{
              padding: "6px 6px",
              borderRadius: 8,
              border: indicador === tabInd.id ? "1.5px solid var(--sage)" : "1px solid var(--line)",
              background: indicador === tabInd.id ? "var(--sage)" : "var(--card)",
              color: indicador === tabInd.id ? "#fff" : "var(--ink)",
              fontSize: 11,
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            {tabInd.label}
          </button>
        ))}
      </div>

      {/* Selector de Meta Óptima */}
      <div style={{ background: "var(--card)", borderRadius: 10, padding: "9px 11px", border: "1px solid var(--line-soft)", display: "flex", flexDirection: "column", gap: 7 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
          <span style={{ fontSize: 11.5, fontWeight: 700, color: "var(--ink)" }}>
            Meta óptima deseada ({indicador === "fondo" ? "meses" : "%"}):
          </span>
          <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
            <input
              type="number"
              min={indicador === "fondo" ? 1 : 5}
              max={indicador === "fondo" ? 24 : 80}
              value={metaObjetivo}
              onChange={(e) => {
                const v = Math.max(1, Math.min(80, Number(e.target.value) || 30));
                setMetaObjetivo(v);
              }}
              style={{
                width: 58,
                padding: "3px 6px",
                borderRadius: 6,
                border: "1px solid var(--line)",
                fontSize: 12,
                fontWeight: 700,
                fontFamily: "monospace",
                textAlign: "center",
              }}
            />
            <span style={{ fontSize: 11.5, color: "var(--ink-soft)" }}>{indicador === "fondo" ? "meses" : "%"}</span>
          </div>
        </div>
        <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
          {presetsMeta.map((p) => (
            <button
              key={p.val}
              type="button"
              onClick={() => {
                setMetaObjetivo(p.val);
                solicitarPlanGemini(indicador, p.val);
              }}
              style={{
                padding: "4px 8px",
                borderRadius: 7,
                border: metaObjetivo === p.val ? "1.5px solid var(--sage)" : "1px solid var(--line)",
                background: metaObjetivo === p.val ? "rgba(16, 185, 129, 0.14)" : "var(--paper)",
                color: metaObjetivo === p.val ? "#047857" : "var(--ink-soft)",
                fontSize: 11,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {/* Resumen numérico real */}
      {indicador === "endeudamiento" && (
        <div style={{ background: "var(--card)", borderRadius: 10, padding: "10px 12px", border: "1px solid var(--line-soft)", display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6, textAlign: "center" }}>
            <div style={{ padding: "6px 4px", borderRadius: 8, background: "var(--paper)" }}>
              <div style={{ fontSize: 10, color: "var(--ink-soft)" }}>Actual</div>
              <div className="despensa-mono" style={{ fontSize: 15, fontWeight: 800, color: yaCumpleActual ? "var(--sage)" : "var(--stamp)" }}>
                {contexto.pctEndeudamiento.toFixed(1)}%
              </div>
              <div style={{ fontSize: 9.5, color: "var(--ink-soft)" }}>{fmt(contexto.compromisoMensual)}/m</div>
            </div>
            <div style={{ padding: "6px 4px", borderRadius: 8, background: "rgba(16, 185, 129, 0.09)" }}>
              <div style={{ fontSize: 10, color: "#047857", fontWeight: 700 }}>Meta Óptima</div>
              <div className="despensa-mono" style={{ fontSize: 15, fontWeight: 800, color: "#047857" }}>
                {metaObjetivo.toFixed(0)}%
              </div>
              <div style={{ fontSize: 9.5, color: "#047857" }}>Máx. {fmt(contexto.compromisoObjetivo)}/m</div>
            </div>
            <div style={{ padding: "6px 4px", borderRadius: 8, background: simulacion?.cumpleMeta ? "rgba(16, 185, 129, 0.14)" : "rgba(245, 158, 11, 0.1)" }}>
              <div style={{ fontSize: 10, color: "var(--ink-soft)", fontWeight: 700 }}>Simulado</div>
              <div className="despensa-mono" style={{ fontSize: 15, fontWeight: 800, color: simulacion?.cumpleMeta ? "#047857" : "#b45309" }}>
                {valorProyectado.toFixed(1)}%
              </div>
              <div style={{ fontSize: 9.5, color: "var(--ink-soft)" }}>
                {contexto.excesoMensual > 0 ? `Exceso: ${fmt(contexto.excesoMensual)}` : "Sin exceso"}
              </div>
            </div>
          </div>

          {contexto.deudasFormales.length > 0 && (
            <div style={{ borderTop: "1px dashed var(--line-soft)", paddingTop: 7 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 5 }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: "var(--ink)", display: "flex", alignItems: "center", gap: 4 }}>
                  <SlidersHorizontal size={12} /> Simulador: deudas a saldar para bajar al {metaObjetivo}%
                </span>
                {simulacion?.capitalParaLiquidar > 0 && (
                  <span className="despensa-mono" style={{ fontSize: 10.5, fontWeight: 700, color: "var(--sage)" }}>
                    Capital: {fmt(simulacion.capitalParaLiquidar)}
                  </span>
                )}
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 4, maxHeight: 165, overflowY: "auto" }}>
                {contexto.deudasFormales.map((d) => {
                  const checked = deudasSeleccionadas.includes(d.id);
                  return (
                    <label
                      key={d.id}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                        padding: "6px 8px",
                        borderRadius: 8,
                        background: checked ? "rgba(16, 185, 129, 0.1)" : "var(--paper)",
                        border: checked ? "1px solid rgba(16, 185, 129, 0.4)" : "1px solid var(--line-soft)",
                        cursor: "pointer",
                        fontSize: 11,
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleDeuda(d.id)}
                          style={{ accentColor: "var(--sage)" }}
                        />
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 700, color: "var(--ink)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                            {d.nombre}
                          </div>
                          <div style={{ fontSize: 10, color: "var(--ink-soft)" }}>
                            Saldo: <span className="despensa-mono">{fmt(d.saldoPendiente)}</span>
                            {d.tasaInteres ? ` · Tasa ${d.tasaInteres}%` : ""}
                            {d.enSobregiro ? " · Sobregiro" : ""}
                          </div>
                        </div>
                      </div>
                      <div style={{ textAlign: "right", flexShrink: 0 }}>
                        <div className="despensa-mono" style={{ fontWeight: 700, color: "var(--stamp)" }}>
                          -{fmt(d.cuotaMensual)}/m
                        </div>
                        <div style={{ fontSize: 9.5, color: "var(--ink-soft)" }}>libera cuota</div>
                      </div>
                    </label>
                  );
                })}
              </div>

              {/* Recorte variable para acelerar */}
              <div style={{ marginTop: 8, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap", fontSize: 11 }}>
                <span style={{ color: "var(--ink-soft)" }}>
                  Recorte en gastos variables (<strong>{recorteVarPct}%</strong> = {fmt(simulacion?.ahorroPorRecorte || 0)}/m):
                </span>
                <input
                  type="range"
                  min={0}
                  max={50}
                  step={5}
                  value={recorteVarPct}
                  onChange={(e) => setRecorteVarPct(Number(e.target.value) || 0)}
                  style={{ width: 110, accentColor: "var(--sage)" }}
                />
              </div>

              {simulacion && (
                <div style={{ marginTop: 6, padding: "6px 8px", borderRadius: 7, background: "var(--paper)", fontSize: 11, color: "var(--ink)" }}>
                  {simulacion.cumpleMeta
                    ? `✅ Con esta selección tu endeudamiento baja de ${contexto.pctEndeudamiento.toFixed(1)}% a ${simulacion.pctProyectado.toFixed(1)}%`
                    : `Falta liberar ${fmt(simulacion.faltaParaMetaMensual)}/mes para alcanzar <= ${metaObjetivo}%`}
                  {simulacion.mesesParaMeta
                    ? ` · Tiempo estimado con tu flujo + recorte: ~${simulacion.mesesParaMeta} mes${simulacion.mesesParaMeta === 1 ? "" : "es"}.`
                    : ""}
                  {contexto.ingresoNecesarioSoloIngresos > 0 && (
                    <div style={{ fontSize: 10, color: "var(--ink-soft)", marginTop: 2 }}>
                      Alternativa por ingresos: generar +{fmt(contexto.ingresoNecesarioSoloIngresos)}/mes también llevaría tu ratio al {metaObjetivo}%.
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {indicador === "ahorro" && (
        <div style={{ background: "var(--card)", borderRadius: 10, padding: "10px 12px", border: "1px solid var(--line-soft)", fontSize: 11.5, display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
          <div>
            <span style={{ color: "var(--ink-soft)", display: "block" }}>Capacidad actual</span>
            <strong className="despensa-mono" style={{ fontSize: 15, color: yaCumpleActual ? "var(--sage)" : "var(--stamp)" }}>
              {contexto.pctCapacidadAhorro.toFixed(1)}% ({fmt(contexto.ahorroPotencialMensual)}/mes)
            </strong>
          </div>
          <div style={{ textAlign: "right" }}>
            <span style={{ color: "var(--ink-soft)", display: "block" }}>Meta {metaObjetivo}%</span>
            <strong className="despensa-mono" style={{ fontSize: 14, color: "#047857" }}>
              {fmt(contexto.ahorroObjetivoMensual)}/mes
            </strong>
            {contexto.brechaAhorroMensual > 0 && (
              <div style={{ fontSize: 10, color: "var(--stamp)" }}>Brecha: {fmt(contexto.brechaAhorroMensual)}/mes</div>
            )}
          </div>
        </div>
      )}

      {indicador === "fondo" && (
        <div style={{ background: "var(--card)", borderRadius: 10, padding: "10px 12px", border: "1px solid var(--line-soft)", fontSize: 11.5, display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
          <div>
            <span style={{ color: "var(--ink-soft)", display: "block" }}>Cobertura actual</span>
            <strong className="despensa-mono" style={{ fontSize: 15, color: yaCumpleActual ? "var(--sage)" : "var(--stamp)" }}>
              {contexto.mesesCobertura.toFixed(1)} meses ({fmt(contexto.ahorroTotal)})
            </strong>
          </div>
          <div style={{ textAlign: "right" }}>
            <span style={{ color: "var(--ink-soft)", display: "block" }}>Meta {metaObjetivo} meses</span>
            <strong className="despensa-mono" style={{ fontSize: 14, color: "#047857" }}>
              {fmt(contexto.fondoObjetivoMonto)}
            </strong>
            {contexto.brechaFondoMonto > 0 && (
              <div style={{ fontSize: 10, color: "var(--stamp)" }}>Faltan: {fmt(contexto.brechaFondoMonto)}</div>
            )}
          </div>
        </div>
      )}

      {/* Sección del Plan Gemini */}
      <div style={{ background: "var(--card)", borderRadius: 10, padding: "10px 12px", border: "1px solid var(--line-soft)", display: "flex", flexDirection: "column", gap: 8 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 800, color: "var(--ink)" }}>
            <Bot size={15} style={{ color: "var(--sage)" }} />
            <span>Plan Estratégico Gemini</span>
          </div>
          <button
            type="button"
            disabled={cargandoPlan}
            onClick={() => solicitarPlanGemini(indicador, metaObjetivo)}
            style={{
              padding: "5px 10px",
              borderRadius: 8,
              border: "none",
              background: "var(--sage)",
              color: "#fff",
              fontSize: 11,
              fontWeight: 700,
              cursor: cargandoPlan ? "not-allowed" : "pointer",
              display: "flex",
              alignItems: "center",
              gap: 5,
            }}
          >
            {cargandoPlan ? <Loader2 size={12} className="despensa-spin" /> : <Sparkles size={12} />}
            {cargandoPlan ? "Analizando con Gemini…" : planGemini ? "Recalcular plan" : "Generar plan con Gemini"}
          </button>
        </div>

        {cargandoPlan && (
          <div style={{ fontSize: 11.5, color: "var(--ink-soft)", padding: "6px 0" }}>
            Gemini está analizando tus préstamos, tarjetas, ingresos y gastos para trazar la ruta más rápida hacia tu meta…
          </div>
        )}

        {errorPlan && !cargandoPlan && (
          <div style={{ fontSize: 11.5, color: "#dc2626", background: "rgba(239, 68, 68, 0.08)", padding: "8px 10px", borderRadius: 8, border: "1px solid rgba(239, 68, 68, 0.25)" }}>
            <strong>No se pudo generar el plan con Gemini:</strong> {errorPlan}
          </div>
        )}

        {planGemini && !cargandoPlan && (
          <div style={{ display: "flex", flexDirection: "column", gap: 8, fontSize: 11.5 }}>
            <div style={{ color: "var(--ink)", lineHeight: 1.45, background: "var(--paper)", padding: "8px 10px", borderRadius: 8 }}>
              {planGemini.resumenEjecutivo}
            </div>

            {Array.isArray(planGemini.pasosEstrategicos) && planGemini.pasosEstrategicos.length > 0 && (
              <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                <div style={{ fontWeight: 700, fontSize: 11, color: "var(--ink-soft)", textTransform: "uppercase" }}>
                  Pasos priorizados
                </div>
                {planGemini.pasosEstrategicos.map((paso, idx) => (
                  <div
                    key={idx}
                    style={{
                      display: "flex",
                      alignItems: "flex-start",
                      gap: 7,
                      padding: "7px 9px",
                      borderRadius: 8,
                      border: "1px solid var(--line-soft)",
                      background: "var(--paper)",
                    }}
                  >
                    <div
                      style={{
                        minWidth: 20,
                        height: 20,
                        borderRadius: "50%",
                        background: idx === 0 ? "var(--sage)" : "var(--ink-soft)",
                        color: "#fff",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: 10.5,
                        fontWeight: 800,
                      }}
                    >
                      {paso.orden || idx + 1}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 700, color: "var(--ink)" }}>{paso.titulo}</div>
                      <div style={{ color: "var(--ink-soft)", marginTop: 2, lineHeight: 1.38 }}>{paso.detalle}</div>
                      {paso.impactoEstimado && (
                        <div style={{ color: "#047857", fontWeight: 700, fontSize: 10.5, marginTop: 3 }}>
                          Impacto: {paso.impactoEstimado}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {Array.isArray(planGemini.escenarios) && planGemini.escenarios.length > 0 && (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 6 }}>
                {planGemini.escenarios.map((esc, idx) => (
                  <div key={idx} style={{ padding: "7px 9px", borderRadius: 8, background: "var(--paper)", border: "1px solid var(--line-soft)" }}>
                    <div style={{ fontWeight: 700, color: "var(--ink)", fontSize: 11 }}>{esc.nombre}</div>
                    <div style={{ fontSize: 10.5, color: "var(--sage)", fontWeight: 700 }}>{esc.tiempoEstimado} · {esc.nuevoIndicadorTexto}</div>
                    <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginTop: 2 }}>{esc.descripcion}</div>
                  </div>
                ))}
              </div>
            )}

            {planGemini.proximoPasoInmediato && (
              <div style={{ padding: "8px 10px", borderRadius: 8, background: "rgba(16, 185, 129, 0.12)", color: "#065f46", fontWeight: 600 }}>
                ⚡ <strong>Acción inmediata:</strong> {planGemini.proximoPasoInmediato}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Acciones */}
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {onNavigate && (
          <>
            <button
              type="button"
              onClick={() => {
                onNavigate("estrategia-deudas");
                onClose?.();
              }}
              style={{
                padding: "6px 10px",
                borderRadius: 8,
                background: "var(--sage)",
                border: "none",
                color: "#fff",
                fontSize: 11.5,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              Estrategia de deudas
            </button>
            <button
              type="button"
              onClick={() => {
                onNavigate("prestamos");
                onClose?.();
              }}
              style={{
                padding: "6px 10px",
                borderRadius: 8,
                background: "var(--card)",
                border: "1px solid var(--line)",
                color: "var(--ink)",
                fontSize: 11.5,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Ir a Préstamos
            </button>
            <button
              type="button"
              onClick={() => {
                onNavigate("tarjetas");
                onClose?.();
              }}
              style={{
                padding: "6px 10px",
                borderRadius: 8,
                background: "var(--card)",
                border: "1px solid var(--line)",
                color: "var(--ink)",
                fontSize: 11.5,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Ir a Tarjetas
            </button>
          </>
        )}
        {onEnviarMensaje && (
          <button
            type="button"
            onClick={() =>
              onEnviarMensaje(
                `Con mi meta de ${metaObjetivo}${indicador === "fondo" ? " meses" : "%"} en ${
                  indicador === "ahorro" ? "capacidad de ahorro" : indicador === "fondo" ? "fondo de emergencia" : "nivel de endeudamiento"
                }, ¿qué pago exacto me recomiendas hacer en mi próxima quincena?`
              )
            }
            style={{
              padding: "6px 10px",
              borderRadius: 8,
              background: "var(--card)",
              border: "1px solid var(--line)",
              color: "var(--sage)",
              fontSize: 11.5,
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            Preguntar siguiente paso
          </button>
        )}
      </div>
    </div>
  );
}

function TarjetaRecorteGastosChat({ data, movimientos = [], onEnviarMensaje, onNavigate, onClose }) {
  const [nivelRecorte, setNivelRecorte] = useState(30);

  // Calcular gastos variables reales
  const hoy = new Date();
  const yAct = hoy.getFullYear();
  const mAct = hoy.getMonth() + 1;
  let totalVar = 0;
  for (const m of movimientos || []) {
    if (!m.date || m.type !== "Gasto" || m.clasificacion === "Fijo") continue;
    const [y, mo] = m.date.split("-").map(Number);
    if (y === yAct && mo === mAct) {
      totalVar += Number(m.amount) || 0;
    }
  }
  const ahorroMensual = Math.round(totalVar * (nivelRecorte / 100));

  return (
    <div
      style={{
        marginTop: 8,
        padding: "12px 14px",
        borderRadius: 14,
        background: "rgba(245, 158, 11, 0.08)",
        border: "1.5px solid rgba(245, 158, 11, 0.4)",
        boxShadow: "0 4px 16px rgba(0,0,0,0.05)",
        display: "flex",
        flexDirection: "column",
        gap: 10,
        maxWidth: "100%",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: "1px solid rgba(245, 158, 11, 0.25)", paddingBottom: 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 7, color: "#d97706", fontWeight: 800, fontSize: 13.5 }}>
          <Scissors size={18} />
          <span>Simulador de Recorte de Gastos Innecesarios</span>
        </div>
        <span style={{ fontSize: 11, fontWeight: 800, padding: "2px 8px", borderRadius: 999, background: "rgba(245, 158, 11, 0.2)", color: "#b45309" }}>
          ✂️ Modo Ahorro
        </span>
      </div>

      <div style={{ fontSize: 12, color: "var(--ink-soft)" }}>
        El Guardián identificó tus gastos variables prescindibles (delivery, salidas no programadas, compras impulsivas). Selecciona un nivel de recorte:
      </div>

      {/* Selectores de nivel */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 6 }}>
        {[
          { pct: 20, label: "20% Moderado" },
          { pct: 30, label: "30% Guardián ⭐" },
          { pct: 50, label: "50% Guerra Anti-Deuda" },
        ].map((item) => (
          <button
            key={item.pct}
            type="button"
            onClick={() => setNivelRecorte(item.pct)}
            style={{
              padding: "7px 6px",
              borderRadius: 8,
              border: nivelRecorte === item.pct ? "2px solid #d97706" : "1px solid var(--line)",
              background: nivelRecorte === item.pct ? "#fef3c7" : "var(--card)",
              color: nivelRecorte === item.pct ? "#b45309" : "var(--ink)",
              fontWeight: nivelRecorte === item.pct ? 800 : 600,
              fontSize: 11,
              cursor: "pointer",
              textAlign: "center",
            }}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Resultado del ahorro */}
      <div style={{ background: "var(--card)", borderRadius: 10, padding: "10px 12px", border: "1px solid var(--line-soft)", display: "flex", flexDirection: "column", gap: 6 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ fontSize: 12, color: "var(--ink-soft)" }}>Ahorro mensual recuperado:</span>
          <strong style={{ fontSize: 15, color: "#059669", fontFamily: "monospace" }}>
            RD$ {ahorroMensual.toLocaleString("es", { minimumFractionDigits: 2 })}
          </strong>
        </div>
        <div style={{ fontSize: 11.5, color: "var(--ink)", borderTop: "1px dashed var(--line-soft)", paddingTop: 6 }}>
          🚀 <strong>Impacto directo en tus deudas:</strong> {totalVar > 0
            ? `Con este recorte de ${nivelRecorte}% sobre tus gastos variables del mes (RD$ ${totalVar.toLocaleString("es", { minimumFractionDigits: 2 })}), liberas RD$ ${ahorroMensual.toLocaleString("es")} mensuales para amortizar deudas.`
            : "Registra tus gastos variables del mes para calcular exactamente cuánto puedes liberar para abonar a capital."}
        </div>
      </div>

      {/* Consejos del Guardián */}
      <div style={{ fontSize: 11.5, color: "var(--ink-soft)", display: "flex", flexDirection: "column", gap: 4 }}>
        <div>🛑 <strong>Regla de las 48 horas:</strong> Si no es comida básica o medicina, espera 48 horas antes de comprar.</div>
        <div>🍲 <strong>Cero delivery esta quincena:</strong> Aprovecha el inventario y catálogo para cocinar en casa.</div>
      </div>

      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", borderTop: "1px solid rgba(245, 158, 11, 0.25)", paddingTop: 8 }}>
        <button
          type="button"
          onClick={() => onEnviarMensaje?.(`Quiero aplicar un recorte de gastos de RD$ ${ahorroMensual.toLocaleString("es")} directo a amortizar mis deudas y acercar mi nivel de endeudamiento al 30%`)}
          style={{
            padding: "6px 11px",
            borderRadius: 8,
            background: "#d97706",
            color: "#fff",
            border: "none",
            fontSize: 11.5,
            fontWeight: 700,
            cursor: "pointer",
          }}
        >
          Aplicar Ahorro a Deuda
        </button>
        <button
          type="button"
          onClick={() => onEnviarMensaje?.("¿Puedo gastar en una salida o capricho hoy?")}
          style={{
            padding: "6px 10px",
            borderRadius: 8,
            background: "var(--card)",
            border: "1px solid var(--line)",
            color: "var(--ink)",
            fontSize: 11.5,
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          🛡️ Consultar al Guardián antes de gastar
        </button>
      </div>
    </div>
  );
}

function TarjetaPlanNavidadChat({ data, fuentesIngreso = [], tarjetas = [], onEnviarMensaje, onNavigate, onClose }) {
  // Salario de Navidad proyectado (Doble Sueldo / Ley 16-92)
  const salarioBase = (fuentesIngreso || [])
    .filter((f) => f.estado === "Activo" || !f.estado)
    .reduce((s, f) => {
      const val = Number(f.salario ?? f.montoNeto ?? f.montoEsperado ?? f.montoMensual ?? (Number(f.montoQuincenal) * 2) ?? f.monto) || 0;
      return s + val;
    }, 0) || 55000; // Valor de referencia si no hay registrado

  const bombaAntiDeuda = Math.round(salarioBase * 0.75);
  const fondoNavidadEfectivo = Math.round(salarioBase * 0.25);

  return (
    <div
      style={{
        marginTop: 8,
        padding: "12px 14px",
        borderRadius: 14,
        background: "rgba(16, 185, 129, 0.08)",
        border: "1.5px solid rgba(16, 185, 129, 0.35)",
        boxShadow: "0 4px 16px rgba(0,0,0,0.05)",
        display: "flex",
        flexDirection: "column",
        gap: 10,
        maxWidth: "100%",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: "1px solid rgba(16, 185, 129, 0.2)", paddingBottom: 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 7, color: "#059669", fontWeight: 800, fontSize: 13.5 }}>
          <Gift size={18} />
          <span>Estrategia Salario de Navidad (Ley 16-92)</span>
        </div>
        <span style={{ fontSize: 11, fontWeight: 800, padding: "2px 8px", borderRadius: 999, background: "rgba(16, 185, 129, 0.2)", color: "#047857" }}>
          🎄 Doble Sueldo
        </span>
      </div>

      <div style={{ fontSize: 12, color: "var(--ink-soft)", lineHeight: 1.4 }}>
        En República Dominicana, el <strong>Salario de Navidad (Sueldo 13)</strong> se paga antes del 20 de diciembre. Es <strong>100% inembargable y libre de retenciones TSS e ISR</strong>.
      </div>

      <div style={{ background: "var(--card)", borderRadius: 10, padding: "10px 12px", border: "1px solid var(--line-soft)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
          <span style={{ fontSize: 12, color: "var(--ink-soft)" }}>Salario de Navidad estimado:</span>
          <strong style={{ fontSize: 15, color: "#059669", fontFamily: "monospace" }}>
            RD$ {salarioBase.toLocaleString("es", { minimumFractionDigits: 2 })}
          </strong>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, fontSize: 11.5 }}>
          <div style={{ background: "rgba(239, 68, 68, 0.08)", padding: "8px 10px", borderRadius: 8, border: "1px solid rgba(239, 68, 68, 0.25)" }}>
            <span style={{ color: "#dc2626", fontWeight: 800, display: "block" }}>💥 75% Bomba Anti-Deuda</span>
            <strong style={{ color: "var(--ink)", fontSize: 13, fontFamily: "monospace" }}>
              RD$ {bombaAntiDeuda.toLocaleString("es")}
            </strong>
            <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginTop: 4 }}>
              Liquida sobregiros o saldos con intereses altos en tarjetas y préstamos prioritarios para bajar tu endeudamiento.
            </div>
          </div>
          <div style={{ background: "rgba(16, 185, 129, 0.08)", padding: "8px 10px", borderRadius: 8, border: "1px solid rgba(16, 185, 129, 0.25)" }}>
            <span style={{ color: "#059669", fontWeight: 800, display: "block" }}>🍗 25% Cena & Fiesta Efectivo</span>
            <strong style={{ color: "var(--ink)", fontSize: 13, fontFamily: "monospace" }}>
              RD$ {fondoNavidadEfectivo.toLocaleString("es")}
            </strong>
            <div style={{ fontSize: 10.5, color: "var(--ink-soft)", marginTop: 4 }}>
              Cena de Nochebuena y regalos familiares pagados 100% en efectivo, sin usar la tarjeta de crédito.
            </div>
          </div>
        </div>
      </div>

      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", borderTop: "1px solid rgba(16, 185, 129, 0.2)", paddingTop: 8 }}>
        <button
          type="button"
          onClick={() => onEnviarMensaje?.(`¿Cómo impacto mi nivel de endeudamiento si aplico RD$ ${bombaAntiDeuda.toLocaleString("es")} de ingresos extraordinarios a mis deudas prioritarias?`)}
          style={{
            padding: "6px 11px",
            borderRadius: 8,
            background: "#059669",
            color: "#fff",
            border: "none",
            fontSize: 11.5,
            fontWeight: 700,
            cursor: "pointer",
          }}
        >
          Calcular impacto anti-intereses
        </button>
        {onNavigate && (
          <button
            type="button"
            onClick={() => {
              onNavigate("estrategia-deudas");
              onClose?.();
            }}
            style={{
              padding: "6px 10px",
              borderRadius: 8,
              background: "var(--card)",
              border: "1px solid var(--line)",
              color: "var(--ink)",
              fontSize: 11.5,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Ver Calendario de Amortización
          </button>
        )}
      </div>
    </div>
  );
}

function TarjetaEvaluadorGastoChat({ data, tarjetas = [], onEnviarMensaje }) {
  const [montoTest, setMontoTest] = useState(data?.monto || 3000);
  const tarjetaPrincipal = (tarjetas || []).find(
    (t) => t.estado === "Activa" && (t.tipoTarjeta || "Crédito") === "Crédito" && ((Number(t.saldoActual) || 0) > 0 || (Number(t.saldoActualUSD) || 0) > 0)
  );
  const nombreTarjeta = tarjetaPrincipal
    ? `${tarjetaPrincipal.nombre || tarjetaPrincipal.banco || "Tarjeta"}${tarjetaPrincipal.ultimos4 ? ` ••••${tarjetaPrincipal.ultimos4}` : ""}`
    : "tus compromisos actuales";

  return (
    <div
      style={{
        marginTop: 8,
        padding: "12px 14px",
        borderRadius: 14,
        background: "rgba(239, 68, 68, 0.06)",
        border: "1.5px solid rgba(239, 68, 68, 0.4)",
        boxShadow: "0 4px 16px rgba(0,0,0,0.05)",
        display: "flex",
        flexDirection: "column",
        gap: 10,
        maxWidth: "100%",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: "1px solid rgba(239, 68, 68, 0.25)", paddingBottom: 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 7, color: "#dc2626", fontWeight: 800, fontSize: 13.5 }}>
          <ShieldAlert size={18} />
          <span>Veredicto del Guardián: ¿Puedo hacer este gasto?</span>
        </div>
        <span style={{ fontSize: 11, fontWeight: 800, padding: "2px 8px", borderRadius: 999, background: "#dc2626", color: "#fff" }}>
          ⚠️ PRECAUCIÓN
        </span>
      </div>

      <div style={{ background: "var(--card)", padding: "10px 12px", borderRadius: 10, border: "1px solid var(--line-soft)" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
          <span style={{ fontSize: 12, color: "var(--ink-soft)" }}>Monto que deseas evaluar:</span>
          <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
            <span style={{ fontSize: 12, fontWeight: 700 }}>RD$</span>
            <input
              type="number"
              value={montoTest}
              onChange={(e) => setMontoTest(Number(e.target.value) || 0)}
              style={{
                width: 90,
                padding: "3px 6px",
                borderRadius: 6,
                border: "1px solid var(--line)",
                fontWeight: 700,
                fontSize: 12,
                fontFamily: "monospace",
              }}
            />
          </div>
        </div>

        <div style={{ fontSize: 12, color: "#dc2626", lineHeight: 1.4, fontWeight: 600 }}>
          ⚠️ <strong>Impacto en tu plan:</strong> Con compromisos pendientes en {nombreTarjeta}, destinar RD$ {Number(montoTest).toLocaleString("es")} a un consumo no esencial reduce tu capacidad de amortización y retrasa tu meta de endeudamiento óptimo.
        </div>
      </div>

      <div style={{ fontSize: 11.5, color: "var(--ink-soft)" }}>
        💡 <strong>Recomendación:</strong> Si aplicas estos RD$ {Number(montoTest).toLocaleString("es")} directamente a reducir saldo de deuda o fortalecer tu ahorro, aceleras tu plan financiero.
      </div>

      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", borderTop: "1px solid rgba(239, 68, 68, 0.2)", paddingTop: 8 }}>
        <button
          type="button"
          onClick={() => onEnviarMensaje?.(`Prefiero destinar RD$ ${Number(montoTest).toLocaleString("es")} a reducir mis deudas y acercar mi nivel de endeudamiento al 30%`)}
          style={{
            padding: "6px 11px",
            borderRadius: 8,
            background: "#059669",
            color: "#fff",
            border: "none",
            fontSize: 11.5,
            fontWeight: 700,
            cursor: "pointer",
          }}
        >
          ✅ Destinar a reducir deuda
        </button>
      </div>
    </div>
  );
}

export default function Asistente({
  movimientos,
  presupuesto,
  presupuestoYear,
  prestamos,
  tarjetas,
  cuentas,
  fuentesIngreso,
  puntos,
  puntosHistorial = [],
  diasCobro,
  categoriasGasto,
  checklistTodos,
  membresias,
  contratos,
  activos,
  metasAhorro,
  seguros,
  ingresosPuntuales,
  eventos,
  onClose,
  onNavigate,
  ultimoPagoDeuda,
  products = [],
  ordenesCompra = [],
  entidades = [],
  estrategiaDeudas,
  tipoCambio,
  consultaEndeudamientoPendiente = null,
  onConsumirConsultaEndeudamiento,
  guardianActivo = false,
  onToggleGuardianActivo,
  alertaGuardianPendiente = null,
  onConsumirAlertaGuardian,
}) {
  const [mensajes, setMensajes] = useState([]);
  const [chats, setChats] = useState([]);
  const [chatId, setChatId] = useState(null);
  const [cargandoChats, setCargandoChats] = useState(true);
  const [cargandoMensajes, setCargandoMensajes] = useState(false);
  const [analizandoGuardian, setAnalizandoGuardian] = useState(false);
  const [input, setInput] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [procesandoFactura, setProcesandoFactura] = useState(false);
  const [guardandoFacturaIndex, setGuardandoFacturaIndex] = useState(null);
  const [guardandoGastoIndex, setGuardandoGastoIndex] = useState(null);
  const [guardandoPrestamoIndex, setGuardandoPrestamoIndex] = useState(null);
  const [guardandoOrdenIndex, setGuardandoOrdenIndex] = useState(null);
  const [error, setError] = useState(null);
  const [presupuestosHistoricos, setPresupuestosHistoricos] = useState({});
  const fileInputRef = useRef(null);

  // Reconocimiento de voz y dictado por comandos
  const [escuchandoVoz, setEscuchandoVoz] = useState(false);
  const [transcripcionParcial, setTranscripcionParcial] = useState("");
  const recognitionRef = useRef(null);
  const vozSoportada = typeof window !== "undefined" && Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);

  const tarjetasActivas = (tarjetas || []).filter(
    (t) => t.estado === "Activa" && (t.tipoTarjeta || "Crédito") === "Crédito"
  );
  const categoriasPropias = (categoriasGasto || []).map((c) => c.nombre);
  const opcionesCategorias = categoriasPropias.length > 0
    ? categoriasPropias
    : [...GASTO_CATS_VARIABLE, ...GASTO_CATS_FIJO];
  const [pagoDeudaDetectado, setPagoDeudaDetectado] = useState(() => {
    if (ultimoPagoDeuda) return ultimoPagoDeuda;
    try {
      const stored = sessionStorage.getItem("ultimoPagoDeudaAgente");
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Date.now() - (parsed.timestamp || 0) < 1000 * 60 * 30) return parsed;
      }
    } catch (_) {}
    return null;
  });
  const scrollRef = useRef(null);
  const chatCreadoPendiente = useRef(null);

  useEffect(() => {
    if (ultimoPagoDeuda) setPagoDeudaDetectado(ultimoPagoDeuda);
  }, [ultimoPagoDeuda]);

  useEffect(() => {
    const handler = (e) => {
      const { puntos, mensaje } = e.detail || {};
      setPagoDeudaDetectado({ puntos, mensaje, timestamp: Date.now() });
    };
    window.addEventListener("agenteCelebrarPagoDeuda", handler);
    return () => window.removeEventListener("agenteCelebrarPagoDeuda", handler);
  }, []);

  useEffect(() => {
    return watchPresupuestosHistoricos(setPresupuestosHistoricos, (err) => {
      console.error("No se pudieron cargar los presupuestos históricos:", err);
    });
  }, []);

  useEffect(() => {
    return watchAsistenteChats((lista) => {
      setChats(lista);
      setCargandoChats(false);
    }, () => {
      setCargandoChats(false);
      setError("No se pudo cargar el historial de conversaciones.");
    });
  }, []);

  useEffect(() => {
    if (cargandoChats) return;
    if (!chats.length) return;
    if (chatId && chatCreadoPendiente.current === chatId) {
      if (chats.some((chat) => chat.id === chatId)) chatCreadoPendiente.current = null;
      else return;
    }
    if (!chatId || !chats.some((chat) => chat.id === chatId)) setChatId(chats[0].id);
  }, [chats, cargandoChats, chatId]);

  useEffect(() => {
    if (!chatId) {
      setMensajes([]);
      setCargandoMensajes(false);
      return;
    }
    setMensajes([]);
    setCargandoMensajes(true);
    return watchAsistenteChat(chatId, (chat) => {
      setMensajes(Array.isArray(chat?.mensajes) ? chat.mensajes : []);
      setCargandoMensajes(false);
    }, () => {
      setCargandoMensajes(false);
      setError("No se pudo abrir esta conversación.");
    });
  }, [chatId]);

  const consultaEndeudamientoProcesadaRef = useRef(null);
  const alertaGuardianProcesadaRef = useRef(null);

  const evaluacionGuardianActual = guardianActivo
    ? evaluarAlertasIndicadores({
        prestamos,
        tarjetas,
        fuentesIngreso,
        movimientos,
        cuentas,
        presupuesto,
        tipoCambio,
      })
    : null;

  const dispararAlertaGuardianEnChat = async (evaluacionObj, { forceEvenIfHealthy = false } = {}) => {
    if (!evaluacionObj || analizandoGuardian) return;
    setAnalizandoGuardian(true);
    setError(null);
    try {
      let msgAlerta = null;
      if (!evaluacionObj.tieneAlertas) {
        if (!forceEvenIfHealthy) return;
        const pctDeuda = Number(evaluacionObj.contexto?.pctEndeudamiento || 0).toFixed(1);
        msgAlerta = {
          role: "assistant",
          content: `✅ **Guardián Financiero activo:** Todos tus indicadores principales están dentro de rango óptimo en este momento (Nivel de endeudamiento: **${pctDeuda}%**). Seguiré vigilando si algún indicador sale de meta.`,
        };
      } else {
        const res = await generarAlertaEstrategicaConGemini({
          alertas: evaluacionObj.alertas,
          contextoFinanciero: evaluacionObj.contexto,
          evaluacion: evaluacionObj,
        });
        const alerta = res?.alerta || {};
        msgAlerta = {
          role: "assistant",
          content: alerta.mensajePrincipal || `⚠️ Detecté ${evaluacionObj.alertas.length} indicador(es) fuera de rango óptimo.`,
          alertaGuardianData: {
            ...alerta,
            alertas: evaluacionObj.alertas,
            modelo: res?.modelo || "gemini-4-hydrogen",
          },
        };
      }

      const nuevosMensajes = [...mensajes, msgAlerta];
      setMensajes(nuevosMensajes);

      if (!chatId) {
        const nuevoId = await crearAsistenteChat("Alerta del Guardián", nuevosMensajes);
        chatCreadoPendiente.current = nuevoId;
        setChatId(nuevoId);
      } else {
        const tituloGuardado = chats.find((chat) => chat.id === chatId)?.titulo || "Alerta del Guardián";
        await guardarAsistenteChat(chatId, tituloGuardado, nuevosMensajes);
      }
    } catch (err) {
      setError(err?.message || "No se pudo evaluar el indicador con el Guardián.");
    } finally {
      setAnalizandoGuardian(false);
    }
  };

  useEffect(() => {
    if (!guardianActivo || !alertaGuardianPendiente || cargandoChats || cargandoMensajes) return;
    if (chats.length > 0 && !chatId) return;
    if (alertaGuardianProcesadaRef.current === alertaGuardianPendiente.id) return;
    alertaGuardianProcesadaRef.current = alertaGuardianPendiente.id;
    onConsumirAlertaGuardian?.(alertaGuardianPendiente.huella);
    if (alertaGuardianPendiente.tieneAlertas) {
      dispararAlertaGuardianEnChat(alertaGuardianPendiente);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guardianActivo, alertaGuardianPendiente, cargandoChats, cargandoMensajes, chatId, chats]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    requestAnimationFrame(() => {
      el.scrollTop = el.scrollHeight;
    });
  }, [mensajes, enviando, analizandoGuardian, transcripcionParcial, cargandoMensajes, chatId]);

  const abrirOptimizadorIndicador = async (indicador = "endeudamiento", metaObjetivo = 30) => {
    const labelInd =
      indicador === "ahorro"
        ? "Capacidad de ahorro"
        : indicador === "fondo"
        ? "Fondo de emergencia"
        : "Nivel de endeudamiento";
    const unidad = indicador === "fondo" ? " meses" : "%";
    const preguntaUsuario = `Quiero optimizar mi ${labelInd} y llevarlo al nivel óptimo de ${metaObjetivo}${unidad} con Gemini.`;
    const optimizadorData = {
      indicador,
      metaObjetivo,
      autoGenerarGemini: true,
      requestNonce: Date.now(),
    };
    const nuevosMensajes = [
      ...mensajes,
      { role: "user", content: preguntaUsuario },
      {
        role: "assistant",
        content: `He preparado el panel interactivo de optimización para llevar tu **${labelInd}** a la meta de **${metaObjetivo}${unidad}** basado en tus datos reales y análisis con Gemini.`,
        optimizadorData,
      },
    ];
    setMensajes(nuevosMensajes);

    try {
      if (!chatId) {
        const nuevoId = await crearAsistenteChat(`Optimizar ${labelInd}`, nuevosMensajes);
        chatCreadoPendiente.current = nuevoId;
        setChatId(nuevoId);
      } else {
        const tituloGuardado = chats.find((chat) => chat.id === chatId)?.titulo || `Optimizar ${labelInd}`;
        await guardarAsistenteChat(chatId, tituloGuardado, nuevosMensajes);
      }
    } catch (err) {
      console.error("No se pudo guardar la optimización en el historial:", err);
    }
  };

  useEffect(() => {
    if (!consultaEndeudamientoPendiente || cargandoChats || cargandoMensajes) return;
    if (chats.length > 0 && !chatId) return;
    if (consultaEndeudamientoProcesadaRef.current === consultaEndeudamientoPendiente.id) return;
    consultaEndeudamientoProcesadaRef.current = consultaEndeudamientoPendiente.id;
    onConsumirConsultaEndeudamiento?.();

    if (consultaEndeudamientoPendiente.enfoque === "optimizar") {
      const ind = consultaEndeudamientoPendiente.indicador || "endeudamiento";
      const meta = Number(consultaEndeudamientoPendiente.metaObjetivo) || (ind === "ahorro" ? 20 : ind === "fondo" ? 3 : 30);
      abrirOptimizadorIndicador(ind, meta);
      return;
    }

    const detalle = construirDetalleEndeudamiento({
      prestamos,
      tarjetas,
      fuentesIngreso,
      movimientos,
      tipoCambio,
      enfoque: consultaEndeudamientoPendiente.enfoque || "nivel",
    });

    const preguntaUsuario =
      consultaEndeudamientoPendiente.enfoque === "cuotas"
        ? "¿Qué deudas conforman el monto de mis cuotas y qué significan?"
        : consultaEndeudamientoPendiente.enfoque === "tarjetas"
        ? "¿Qué significan el pago mínimo y la deuda total de mis tarjetas?"
        : "¿Qué significa mi nivel de endeudamiento actual y qué deudas lo conforman?";

    const fmt = (n) =>
      `RD$ ${Number(n || 0).toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

    const textoExplicacion =
      `Tu nivel de endeudamiento actual es del ${detalle.pct.toFixed(1)}% (${detalle.nivelLabel}). ` +
      `Cada mes destinas ${fmt(detalle.compromisoMensual)} de tu ingreso neto (${fmt(detalle.ingresoMensual)}) entre cuotas de préstamos (${fmt(detalle.cuotaPrestamos)}) y pagos mínimos de tarjetas (${fmt(detalle.pagoTarjetas)}).`;

    const nuevosMensajes = [
      ...mensajes,
      { role: "user", content: preguntaUsuario },
      { role: "assistant", content: textoExplicacion, endeudamientoData: detalle },
    ];
    setMensajes(nuevosMensajes);

    const guardar = async () => {
      try {
        if (!chatId) {
          const nuevoId = await crearAsistenteChat("Detalle de endeudamiento", nuevosMensajes);
          chatCreadoPendiente.current = nuevoId;
          setChatId(nuevoId);
        } else {
          const tituloGuardado = chats.find((chat) => chat.id === chatId)?.titulo || "Detalle de endeudamiento";
          await guardarAsistenteChat(chatId, tituloGuardado, nuevosMensajes);
        }
      } catch (err) {
        console.error("No se pudo guardar la consulta de endeudamiento en el historial:", err);
      }
    };
    guardar();
  }, [
    consultaEndeudamientoPendiente,
    cargandoChats,
    cargandoMensajes,
    prestamos,
    tarjetas,
    fuentesIngreso,
    movimientos,
    tipoCambio,
    mensajes,
    chatId,
    chats,
    onConsumirConsultaEndeudamiento,
  ]);

  // Limpieza al desmontar el reconocimiento de voz
  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch (_) {}
      }
    };
  }, []);

  const iniciarReconocimientoVoz = () => {
    if (!vozSoportada) {
      setError("Tu navegador no soporta reconocimiento de voz nativo.");
      return;
    }

    if (escuchandoVoz) {
      detenerReconocimientoVoz();
      return;
    }

    try {
      const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
      const recognition = new SpeechRecognition();
      recognition.lang = "es-DO"; // Español República Dominicana / Latinoamérica
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;

      recognition.onstart = () => {
        setEscuchandoVoz(true);
        setTranscripcionParcial("");
        setError(null);
      };

      recognition.onresult = (event) => {
        let textoInterino = "";
        let textoFinal = "";

        for (let i = event.resultIndex; i < event.results.length; ++i) {
          const trans = event.results[i][0].transcript;
          if (event.results[i].isFinal) {
            textoFinal += trans;
          } else {
            textoInterino += trans;
          }
        }

        if (textoInterino) {
          setTranscripcionParcial(textoInterino);
        }

        if (textoFinal) {
          const textoCompleto = textoFinal.trim();
          setInput((prev) => (prev ? `${prev} ${textoCompleto}` : textoCompleto));
          setTranscripcionParcial("");
        }
      };

      recognition.onerror = (event) => {
        console.warn("Speech recognition error:", event.error);
        if (event.error !== "no-speech") {
          setError(`Micrófono: ${event.error === "not-allowed" ? "Permiso de micrófono denegado" : event.error}`);
        }
        setEscuchandoVoz(false);
        setTranscripcionParcial("");
      };

      recognition.onend = () => {
        setEscuchandoVoz(false);
        setTranscripcionParcial("");
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch (err) {
      console.error("Error al iniciar reconocimiento de voz:", err);
      setError("No se pudo activar el micrófono.");
      setEscuchandoVoz(false);
      setTranscripcionParcial("");
    }
  };

  const detenerReconocimientoVoz = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch (_) {}
    }
    setEscuchandoVoz(false);
    setTranscripcionParcial("");
  };

  const enviarPregunta = async (texto) => {
    const pregunta = (texto ?? input).trim();
    if (!pregunta || enviando) return;

    const nuevosMensajes = [...mensajes, { role: "user", content: pregunta }];
    setMensajes(nuevosMensajes);
    setInput("");
    setEnviando(true);
    setError(null);

    // Detección local inmediata con analizador universal de intenciones
    const analisisLocal = analizarIntencionAccion(pregunta, {
      prestamos,
      tarjetas,
      ordenesCompra,
      products,
      categoriasGasto,
      movimientos,
    });

    try {
      let idConversacion = chatId;
      const tituloGuardado = chats.find((chat) => chat.id === idConversacion)?.titulo;
      const titulo = tituloGuardado && tituloGuardado !== "Nueva conversación" ? tituloGuardado : pregunta.slice(0, 52);
      if (!idConversacion) {
        try {
          idConversacion = await crearAsistenteChat(titulo, nuevosMensajes);
          chatCreadoPendiente.current = idConversacion;
          setChatId(idConversacion);
        } catch (err) {
          // El asistente sigue respondiendo aunque no se pueda guardar el historial.
          setError("No se pudo guardar el historial; intentaré responder de todos modos.");
        }
      }

      const resumen = construirResumenFinanciero({
        movimientos,
        presupuesto,
        presupuestoYear,
        presupuestosHistoricos,
        prestamos,
        tarjetas,
        cuentas,
        fuentesIngreso,
        puntos,
        diasCobro,
        categoriasGasto,
        checklistTodos,
        membresias,
        contratos,
        activos,
        metasAhorro,
        seguros,
        ingresosPuntuales,
        eventos,
        ordenesCompra,
        products,
      });

      // Limita el historial enviado para no elevar innecesariamente el consumo TPM.
      const historialParaEnviar = mensajes.slice(-4).map((m) => ({ role: m.role, content: m.content.slice(0, 600) }));
      if (historialParaEnviar.at(-1)?.role === "user") historialParaEnviar.pop();
      if (idConversacion) {
        try {
          await guardarAsistenteChat(idConversacion, titulo, nuevosMensajes);
        } catch (err) {
          setError("No se pudo guardar el historial; la respuesta seguirá disponible en esta sesión.");
        }
      }

      let resAsistente = null;
      try {
        resAsistente = await preguntarAsistente(pregunta, resumen, historialParaEnviar, {
          categorias: opcionesCategorias,
          tarjetas: tarjetasActivas,
          prestamos,
          cuentas,
          ordenesCompra,
          products,
        });
      } catch (errApi) {
        console.warn("Consulta asistente error backend:", errApi);
        if (analisisLocal) {
          if (analisisLocal.tipoAccion === "consulta_prestamo") {
            resAsistente = {
              respuesta: analisisLocal.respuestaDirecta,
              tipoAccion: "consulta_prestamo",
              accion: analisisLocal,
            };
          } else if (analisisLocal.tipoAccion === "pago_prestamo") {
            resAsistente = {
              respuesta: `He identificado la orden de pago para el préstamo **${analisisLocal.prestamoNumero}** por **RD$ ${Number(analisisLocal.monto || 0).toLocaleString("es", { minimumFractionDigits: 2 })}**.`,
              tipoAccion: "pago_prestamo",
              accion: analisisLocal,
            };
          } else if (analisisLocal.tipoAccion === "agregar_orden_compra") {
            resAsistente = {
              respuesta: `He identificado tu solicitud de agregar **${analisisLocal.productoNombre}** (${analisisLocal.cantidad} unidad${analisisLocal.cantidad > 1 ? "es" : ""}) a la orden de compra abierta.`,
              tipoAccion: "agregar_orden_compra",
              accion: analisisLocal,
            };
          } else if (analisisLocal.tipoAccion === "registrar_gasto") {
            resAsistente = {
              respuesta: `He detectado tu gasto en **${analisisLocal.categoria}** por **RD$ ${Number(analisisLocal.monto || 0).toLocaleString("es", { minimumFractionDigits: 2 })}**.`,
              tipoAccion: "registrar_gasto",
              intencionGasto: true,
              gasto: analisisLocal,
              accion: analisisLocal,
            };
          }
        } else {
          throw errApi;
        }
      }

      const tipoAccion =
        resAsistente?.tipoAccion ||
        analisisLocal?.tipoAccion ||
        (resAsistente?.intencionGasto ? "registrar_gasto" : "ninguna");

      const accionFinal = resAsistente?.accion || resAsistente?.gasto || analisisLocal;

      let prestamoCardData = null;
      let ordenCompraCardData = null;
      let gastoCardData = null;
      let textoRespuesta = resAsistente?.respuesta;

      // 1. PAGO DE PRÉSTAMO (ej: "PT09 paga el total de este prestamo")
      if (tipoAccion === "pago_prestamo" && accionFinal) {
        const pNumBuscado = (accionFinal.prestamoNumero || "").toUpperCase().replace(/\s+/g, "");
        const matchPNum = pNumBuscado.match(/PT\s*0?(\d+)/i);
        const numInt = matchPNum ? parseInt(matchPNum[1], 10) : null;

        const prestamoObj = (prestamos || []).find((p) => {
          if (accionFinal.prestamoId && p.id === accionFinal.prestamoId) return true;
          const curNum = (p.numero || p.codigo || "").toUpperCase().replace(/\s+/g, "");
          if (curNum === pNumBuscado) return true;
          const curMatch = curNum.match(/PT\s*0?(\d+)/i);
          if (numInt != null && curMatch && parseInt(curMatch[1], 10) === numInt) return true;
          return false;
        });

        // Calcular saldo pendiente real según movimientos
        let saldoPendienteReal = prestamoObj?.saldoPendienteNumero;
        if (saldoPendienteReal == null && prestamoObj) {
          if (prestamoObj.esRevolvente && prestamoObj.saldoActual != null) {
            saldoPendienteReal = Number(prestamoObj.saldoActual) || 0;
          } else {
            const aprobado = Number(prestamoObj.montoAprobado) || 0;
            const pagado = (movimientos || []).reduce((acc, m) => {
              if (m.category === "Pago de préstamo" && (m.prestamoId === prestamoObj.id || m.prestamoNumero === prestamoObj.numero)) {
                return acc + (Number(m.amount) || 0);
              }
              return acc;
            }, 0);
            saldoPendienteReal = Math.max(aprobado - pagado, 0);
          }
        }

        let montoPagar = Number(accionFinal.monto);
        if (!Number.isFinite(montoPagar) || montoPagar <= 0 || accionFinal.esTotal) {
          montoPagar = saldoPendienteReal > 0 ? saldoPendienteReal : (Number(prestamoObj?.cuota) || Number(accionFinal.monto) || 0);
        }

        let guardadoAuto = false;
        let movId = null;
        const tieneCuentasParaElegir = (cuentas || []).length > 0;

        if (montoPagar > 0 && accionFinal.autoRegistrar && !tieneCuentasParaElegir) {
          try {
            const nuevoMov = await addMovimiento({
              type: "Gasto",
              category: "Pago de préstamo",
              amount: montoPagar,
              description: accionFinal.descripcion || `Pago préstamo ${prestamoObj?.numero || accionFinal.prestamoNumero}`,
              date: accionFinal.fecha || new Date().toISOString().slice(0, 10),
              prestamoId: prestamoObj?.id || accionFinal.prestamoId || null,
              prestamoNumero: prestamoObj?.numero || accionFinal.prestamoNumero || "",
              entidadId: prestamoObj?.entidadId || accionFinal.entidadId || null,
              entidadName: prestamoObj?.entidadName || accionFinal.entidadName || "",
              metodoPago: accionFinal.metodoPago || "Transferencia",
              origen: "chat_ia",
            });
            movId = nuevoMov.id;
            guardadoAuto = true;

          } catch (errP) {

            console.warn("Fallo al guardar pago de préstamo:", errP);
          }
        }

        const esLiquidacionTotal = accionFinal.esTotal || (saldoPendienteReal > 0 && montoPagar >= saldoPendienteReal);

        prestamoCardData = {
          ...accionFinal,
          monto: montoPagar,
          saldoPendiente: saldoPendienteReal ?? accionFinal.saldoPendiente,
          prestamoId: prestamoObj?.id || accionFinal.prestamoId,
          prestamoNumero: prestamoObj?.numero || accionFinal.prestamoNumero,
          entidadId: prestamoObj?.entidadId || accionFinal.entidadId,
          entidadName: prestamoObj?.entidadName || accionFinal.entidadName,
          cuentaDestinoId: prestamoObj?.cuentaDestinoId || null,
          esTotal: esLiquidacionTotal,
          guardado: guardadoAuto,
          movimientoId: movId,
        };

        if (guardadoAuto) {
          textoRespuesta = `🎉 ¡Excelente decisión! He registrado el pago de **RD$ ${montoPagar.toLocaleString("es", { minimumFractionDigits: 2 })}** al préstamo **${prestamoObj?.numero || accionFinal.prestamoNumero}** (${prestamoObj?.entidadName || accionFinal.entidadName || "Préstamo"}).\n\n${esLiquidacionTotal ? "¡Has saldado esta deuda por completo! 🏆" : `Saldo pendiente restante: RD$ ${Math.max((saldoPendienteReal || 0) - montoPagar, 0).toLocaleString("es")}.`} Sumaste puntos 🚀 hacia tu libertad financiera.`;
        } else if (tieneCuentasParaElegir) {
          textoRespuesta = `He preparado el pago de **RD$ ${montoPagar.toLocaleString("es", { minimumFractionDigits: 2 })}** al préstamo **${prestamoObj?.numero || accionFinal.prestamoNumero}**. Selecciona desde qué cuenta salen los fondos y confirma abajo:`;
        }
      }

      // 2. AGREGAR A LA ORDEN DE COMPRA
      else if (tipoAccion === "agregar_orden_compra" && accionFinal) {
        const ordenBorrador = (ordenesCompra || []).find((o) => o.estado === "Borrador");
        let ordenId = null;
        let guardadoAuto = false;

        if (accionFinal.autoRegistrar && accionFinal.productoNombre) {
          try {
            ordenId = await agregarItemABorrador(ordenBorrador, {
              productId: accionFinal.productId || null,
              productName: accionFinal.productoNombre,
              precioUnitario: accionFinal.precioUnitario ?? null,
              cantidad: accionFinal.cantidad || 1,
            });
            guardadoAuto = true;
          } catch (errOC) {
            console.warn("Fallo al agregar item a orden de compra:", errOC);
          }
        }

        ordenCompraCardData = {
          ...accionFinal,
          guardado: guardadoAuto,
          ordenId: ordenId || ordenBorrador?.id,
          folio: ordenBorrador?.folio || "Borrador",
        };

        if (guardadoAuto) {
          textoRespuesta = `🛒 ¡Listo! He añadido **${accionFinal.productoNombre}** (${accionFinal.cantidad || 1} ${Number(accionFinal.cantidad) === 1 ? "unidad" : "unidades"}${accionFinal.precioUnitario ? ` a RD$ ${Number(accionFinal.precioUnitario).toLocaleString("es")} c/u` : ""}) a tu orden de compra abierta **${ordenBorrador?.folio || "Borrador"}**.`;
        }
      }

      // 3. GASTO (Combustible, Alimentación, etc.)
      else if (tipoAccion === "registrar_gasto" || resAsistente?.intencionGasto) {
        const gastoDetectado = accionFinal || resAsistente?.gasto;
        let guardadoAutomatico = false;
        let idNuevoMovimiento = null;
        const requiereElegirCuenta = (cuentas || []).length > 0 && gastoDetectado?.metodoPago !== "Tarjeta de crédito";
        const esNoEsencialGasto = esCategoriaNoEsencial(categoriasGasto, gastoDetectado?.categoria);
        const coberturaGastoAuto = esNoEsencialGasto
          ? evaluarCoberturaPuntosNoEsencial({
              categoria: gastoDetectado?.categoria,
              monto: gastoDetectado?.monto,
              fecha: gastoDetectado?.fecha,
              puntosDisponibles: puntos,
              puntosHistorial,
              movimientos,
              diasCobro,
            })
          : null;

        if (gastoDetectado && gastoDetectado.monto > 0 && gastoDetectado.autoRegistrar && !requiereElegirCuenta && !esNoEsencialGasto) {
          try {
            const tarjeta = tarjetasActivas.find((t) => t.id === gastoDetectado.tarjetaId);
            const infoFechaPago =
              gastoDetectado.metodoPago === "Tarjeta de crédito" && tarjeta
                ? calcularFechaPagoTarjeta(tarjeta, gastoDetectado.fecha)?.fechaPagoStr || null
                : null;

            const docRef = await addMovimiento({
              type: "Gasto",
              category: gastoDetectado.categoria || "Otros",
              amount: Number(gastoDetectado.monto),
              description: gastoDetectado.descripcion || gastoDetectado.categoria || "Gasto",
              date: gastoDetectado.fecha || new Date().toISOString().slice(0, 10),
              clasificacion:
                gastoDetectado.clasificacion ||
                (GASTO_CATS_FIJO.includes(gastoDetectado.categoria) ? "Fijo" : "Variable"),
              metodoPago: gastoDetectado.metodoPago || "Efectivo",
              tarjetaId: gastoDetectado.metodoPago === "Tarjeta de crédito" ? gastoDetectado.tarjetaId || null : null,
              tarjetaNombre:
                gastoDetectado.metodoPago === "Tarjeta de crédito"
                  ? gastoDetectado.tarjetaNombre || tarjeta?.nombre || ""
                  : "",
              monedaTarjeta: gastoDetectado.metodoPago === "Tarjeta de crédito" ? "RDS" : null,
              fechaPagoTarjeta: infoFechaPago,
              origen: "chat_ia",
            });

            idNuevoMovimiento = docRef.id;
            guardadoAutomatico = true;

            if (typeof window !== "undefined" && !docRef.esNoEsencial) {
              window.dispatchEvent(
                new CustomEvent("lanzarCoheteDeuda", {
                  detail: {
                    puntos: 10,
                    mensaje: `Gasto de ${gastoDetectado.categoria} registrado`,
                    forzar: true,
                  },
                })
              );
            }
          } catch (errAuto) {
            console.warn("Fallo al registrar automáticamente en Firestore:", errAuto);
          }
        }

        gastoCardData = {
          ...gastoDetectado,
          guardado: guardadoAutomatico,
          movimientoId: idNuevoMovimiento,
        };

        if (guardadoAutomatico && gastoDetectado) {
          textoRespuesta = `✅ ¡Listo! Registré tu gasto de **RD$ ${Number(gastoDetectado.monto).toLocaleString("es", { minimumFractionDigits: 2 })}** en **${gastoDetectado.categoria}** (${gastoDetectado.metodoPago}${gastoDetectado.tarjetaNombre ? ` - ${gastoDetectado.tarjetaNombre}` : ""}) para la fecha ${gastoDetectado.fecha}.\n\nYa está sumado a tus movimientos y balance financiero. Si necesitas ajustar los datos o deshacerlo, puedes hacerlo abajo:`;
        } else if (gastoDetectado && esNoEsencialGasto && coberturaGastoAuto) {
          if (!coberturaGastoAuto.cubre) {
            textoRespuesta = `🔒 **${gastoDetectado.categoria}** es un gasto no esencial y requiere respaldo con tus puntos generados. Para **RD$ ${Number(gastoDetectado.monto || 0).toLocaleString("es", { minimumFractionDigits: 2 })}** te faltan **${coberturaGastoAuto.deficitPuntos.toLocaleString("es")} pts** (disponibles: **${coberturaGastoAuto.puntosDisponibles.toLocaleString("es")} pts**).`;
          } else {
            textoRespuesta = `🔒 **${gastoDetectado.categoria}** es un gasto no esencial y solo puede pagarse usando tus puntos generados (requiere **${coberturaGastoAuto.puntosNecesarios.toLocaleString("es")} pts** de **${coberturaGastoAuto.puntosDisponibles.toLocaleString("es")} pts** disponibles). ${requiereElegirCuenta ? "Selecciona la cuenta si aplica y confirma abajo:" : "Confirma abajo para usar tus puntos y registrar el gasto:"}`;
          }
        } else if (gastoDetectado && (!textoRespuesta || requiereElegirCuenta)) {
          textoRespuesta = requiereElegirCuenta
            ? `He preparado el registro de tu gasto en **${gastoDetectado.categoria}** por **RD$ ${Number(gastoDetectado.monto || 0).toLocaleString("es", { minimumFractionDigits: 2 })}**. Selecciona la cuenta de donde salen los fondos y confirma abajo:`
            : `He preparado el registro de tu gasto en **${gastoDetectado.categoria}** por **RD$ ${Number(gastoDetectado.monto || 0).toLocaleString("es", { minimumFractionDigits: 2 })}**. Puedes confirmar con un clic para guardarlo en tus movimientos:`;
        }
      }

      let planDeudasCardData = null;
      let optimizadorCardData = null;
      let recorteGastosCardData = null;
      let planNavidadCardData = null;
      let evaluadorGastoCardData = null;

      const actResp = resAsistente?.tipoAccion || analisisLocal?.tipoAccion;
      const lowerPreg = pregunta.toLowerCase();
      const quiereOptimizarIndicador =
        actResp === "optimizar_indicador" ||
        lowerPreg.includes("nivel de endeudamiento") ||
        lowerPreg.includes("nivel optimo") ||
        lowerPreg.includes("nivel óptimo") ||
        lowerPreg.includes("optimizar") ||
        lowerPreg.includes("30%") ||
        lowerPreg.includes("30 %") ||
        lowerPreg.includes("capacidad de ahorro") ||
        lowerPreg.includes("fondo de emergencia");

      if (quiereOptimizarIndicador) {
        const indDetectado =
          accionFinal?.indicador ||
          (lowerPreg.includes("ahorro") ? "ahorro" : lowerPreg.includes("fondo") ? "fondo" : "endeudamiento");
        const matchMetaNum = lowerPreg.match(/(\d+(?:[.,]\d+)?)\s*%/);
        const metaDetectada =
          Number(accionFinal?.metaObjetivo) > 0
            ? Number(accionFinal.metaObjetivo)
            : matchMetaNum
            ? Number(matchMetaNum[1].replace(",", "."))
            : indDetectado === "ahorro"
            ? 20
            : indDetectado === "fondo"
            ? 3
            : 30;
        optimizadorCardData = {
          indicador: indDetectado,
          metaObjetivo: metaDetectada,
          autoGenerarGemini: true,
          requestNonce: Date.now(),
          preguntaExtra: pregunta,
        };
      } else if (
        actResp === "plan_deudas" ||
        lowerPreg.includes("plan de choque") ||
        lowerPreg.includes("salir de deudas") ||
        lowerPreg.includes("sobregiro")
      ) {
        planDeudasCardData = {
          resumenGuardian: resumen?.guardianDiagnostico,
          tarjetas,
          prestamos,
        };
      } else if (
        actResp === "recorte_gastos" ||
        lowerPreg.includes("recortar gastos") ||
        lowerPreg.includes("gastos innecesarios") ||
        lowerPreg.includes("recorte") ||
        lowerPreg.includes("fuga")
      ) {
        recorteGastosCardData = {
          resumenGuardian: resumen?.guardianDiagnostico,
          movimientos,
        };
      } else if (
        actResp === "plan_navidad" ||
        lowerPreg.includes("salario de navidad") ||
        lowerPreg.includes("doble sueldo") ||
        lowerPreg.includes("sueldo 13") ||
        lowerPreg.includes("regalia")
      ) {
        planNavidadCardData = {
          resumenGuardian: resumen?.guardianDiagnostico,
          fuentesIngreso,
          tarjetas,
        };
      } else if (
        actResp === "guardian_evaluar_gasto" ||
        lowerPreg.includes("puedo gastar") ||
        lowerPreg.includes("puedo comprar") ||
        lowerPreg.includes("me puedo permitir") ||
        lowerPreg.includes("debo gastar")
      ) {
        evaluadorGastoCardData = {
          resumenGuardian: resumen?.guardianDiagnostico,
          monto: accionFinal?.monto || analisisLocal?.monto || 3000,
        };
      }

      const mensajeAsistente = {
        role: "assistant",
        content: textoRespuesta || resAsistente?.respuesta || "Respuesta procesada.",
        ...(prestamoCardData ? { prestamoData: prestamoCardData } : {}),
        ...(ordenCompraCardData ? { ordenCompraData: ordenCompraCardData } : {}),
        ...(gastoCardData ? { gastoData: gastoCardData } : {}),
        ...(optimizadorCardData ? { optimizadorData: optimizadorCardData } : {}),
        ...(planDeudasCardData ? { planDeudasData: planDeudasCardData } : {}),
        ...(recorteGastosCardData ? { recorteGastosData: recorteGastosCardData } : {}),
        ...(planNavidadCardData ? { planNavidadData: planNavidadCardData } : {}),
        ...(evaluadorGastoCardData ? { evaluadorGastoData: evaluadorGastoCardData } : {}),
      };

      const mensajesCompletos = [...nuevosMensajes, mensajeAsistente];
      setMensajes(mensajesCompletos);
      if (idConversacion) {
        try {
          await guardarAsistenteChat(idConversacion, titulo, mensajesCompletos);
        } catch (err) {
          setError("Recibí la respuesta, pero no se pudo guardar en el historial.");
        }
      }
    } catch (err) {
      setError(err.message || String(err));
      setMensajes(nuevosMensajes);
    } finally {
      setEnviando(false);
    }
  };

  const handleGuardarPrestamo = async (indiceMensaje, datosAjustados) => {
    const msg = mensajes[indiceMensaje];
    if (!msg?.prestamoData) return;
    setGuardandoPrestamoIndex(indiceMensaje);
    setError(null);

    try {
      let docId = msg.prestamoData.movimientoId;
      if (docId) {
        await deleteMovimiento(docId, "Modificado desde chat IA").catch(() => {});
      }

      const nuevoMov = await addMovimiento({
        type: "Gasto",
        category: "Pago de préstamo",
        amount: Number(datosAjustados.monto),
        description: datosAjustados.descripcion || `Pago préstamo ${datosAjustados.prestamoNumero || ""}`,
        date: datosAjustados.fecha || new Date().toISOString().slice(0, 10),
        prestamoId: datosAjustados.prestamoId || null,
        prestamoNumero: datosAjustados.prestamoNumero || "",
        entidadId: datosAjustados.entidadId || null,
        entidadName: datosAjustados.entidadName || "",
        metodoPago: datosAjustados.metodoPago || "Transferencia",
        cuentaOrigenId: datosAjustados.cuentaOrigenId || null,
        cuentaOrigenNombre: datosAjustados.cuentaOrigenNombre || "",
        origen: "chat_ia",
      });

      const puntosG = Math.round(Number(datosAjustados.monto) * 0.05);
      window.dispatchEvent(
        new CustomEvent("agenteCelebrarPagoDeuda", {
          detail: {
            puntos: puntosG,
            mensaje: `¡Pago de préstamo ${datosAjustados.prestamoNumero} registrado!`,
          },
        })
      );

      const copia = [...mensajes];
      copia[indiceMensaje] = {
        ...copia[indiceMensaje],
        prestamoData: {
          ...copia[indiceMensaje].prestamoData,
          ...datosAjustados,
          guardado: true,
          movimientoId: nuevoMov.id,
        },
      };
      setMensajes(copia);

      if (chatId) {
        await guardarAsistenteChat(chatId, `Pago: ${datosAjustados.prestamoNumero || "Préstamo"}`, copia).catch(() => {});
      }
    } catch (err) {
      setError("Error al registrar pago de préstamo: " + (err.message || String(err)));
    } finally {
      setGuardandoPrestamoIndex(null);
    }
  };

  const handleDeshacerPrestamo = async (indiceMensaje, movimientoId) => {
    if (!movimientoId) return;
    setGuardandoPrestamoIndex(indiceMensaje);
    setError(null);

    try {
      await deleteMovimiento(movimientoId, "Eliminado desde chat IA");
      const copia = [...mensajes];
      copia[indiceMensaje] = {
        ...copia[indiceMensaje],
        prestamoData: {
          ...copia[indiceMensaje].prestamoData,
          guardado: false,
          movimientoId: null,
        },
      };
      copia.push({
        role: "assistant",
        content: "↩️ El pago del préstamo fue eliminado de tus movimientos. Tu balance y deuda vuelven a su estado previo.",
      });
      setMensajes(copia);

      if (chatId) {
        await guardarAsistenteChat(chatId, "Deshacer pago", copia).catch(() => {});
      }
    } catch (err) {
      setError("Error al deshacer pago: " + (err.message || String(err)));
    } finally {
      setGuardandoPrestamoIndex(null);
    }
  };

  const handleDeshacerOrdenCompra = async (indiceMensaje, ordenId, productoNombre) => {
    if (!ordenId || !productoNombre) return;
    setGuardandoOrdenIndex(indiceMensaje);
    setError(null);

    try {
      const orden = (ordenesCompra || []).find((o) => o.id === ordenId);
      if (orden) {
        const items = [...(orden.items || [])];
        const idx = items.findIndex((it) => it.productName === productoNombre || it.productId === productoNombre);
        if (idx >= 0) {
          items.splice(idx, 1);
          await updateOrdenCompra(ordenId, { items });
        }
      }
      const copia = [...mensajes];
      copia[indiceMensaje] = {
        ...copia[indiceMensaje],
        ordenCompraData: {
          ...copia[indiceMensaje].ordenCompraData,
          guardado: false,
        },
      };
      copia.push({
        role: "assistant",
        content: `↩️ Se eliminó **${productoNombre}** de la orden de compra abierta.`,
      });
      setMensajes(copia);
    } catch (err) {
      setError("Error al quitar producto de la orden: " + (err.message || String(err)));
    } finally {
      setGuardandoOrdenIndex(null);
    }
  };

  const handleGuardarGasto = async (indiceMensaje, datosAjustados) => {
    const msg = mensajes[indiceMensaje];
    if (!msg?.gastoData) return;
    setGuardandoGastoIndex(indiceMensaje);
    setError(null);

    try {
      const prevMovId = msg.gastoData.movimientoId;
      if (prevMovId) {
        await deleteMovimiento(prevMovId, "Modificado desde chat IA").catch(() => {});
      }

      const tarjeta = tarjetasActivas.find((t) => t.id === datosAjustados.tarjetaId);
      const infoFechaPago =
        datosAjustados.metodoPago === "Tarjeta de crédito" && tarjeta
          ? calcularFechaPagoTarjeta(tarjeta, datosAjustados.fecha)?.fechaPagoStr || null
          : null;

      const nuevoMov = await addMovimiento({
        type: "Gasto",
        category: datosAjustados.categoria || "Otro variable",
        amount: Number(datosAjustados.monto),
        description: datosAjustados.descripcion || datosAjustados.categoria || "Gasto",
        date: datosAjustados.fecha || new Date().toISOString().slice(0, 10),
        clasificacion: datosAjustados.clasificacion || (GASTO_CATS_FIJO.includes(datosAjustados.categoria) ? "Fijo" : "Variable"),
        metodoPago: datosAjustados.metodoPago || "Efectivo",
        cuentaOrigenId: datosAjustados.cuentaOrigenId || null,
        cuentaOrigenNombre: datosAjustados.cuentaOrigenNombre || "",
        tarjetaId: datosAjustados.metodoPago === "Tarjeta de crédito" ? datosAjustados.tarjetaId || null : null,
        tarjetaNombre: datosAjustados.metodoPago === "Tarjeta de crédito" ? datosAjustados.tarjetaNombre || tarjeta?.nombre || "" : "",
        monedaTarjeta: datosAjustados.metodoPago === "Tarjeta de crédito" ? "RDS" : null,
        fechaPagoTarjeta: infoFechaPago,
        origen: "chat_ia",
      });

      if (typeof window !== "undefined" && !nuevoMov?.esNoEsencial) {
        window.dispatchEvent(
          new CustomEvent("lanzarCoheteDeuda", {
            detail: {
              puntos: 10,
              mensaje: `Gasto de ${datosAjustados.categoria} registrado`,
              forzar: true,
            },
          })
        );
      }

      const copia = [...mensajes];
      copia[indiceMensaje] = {
        ...copia[indiceMensaje],
        gastoData: {
          ...copia[indiceMensaje].gastoData,
          ...datosAjustados,
          guardado: true,
          movimientoId: nuevoMov.id,
          esNoEsencial: Boolean(nuevoMov?.esNoEsencial),
          puntosUsados: nuevoMov?.puntosUsados || 0,
        },
      };
      setMensajes(copia);

      if (chatId) {
        await guardarAsistenteChat(chatId, "Chat", copia).catch(() => {});
      }
    } catch (err) {
      setError("No se pudo registrar el gasto: " + (err.message || String(err)));
    } finally {
      setGuardandoGastoIndex(null);
    }
  };

  const handleDeshacerGasto = async (indiceMensaje, movimientoId) => {
    if (!movimientoId) return;
    setGuardandoGastoIndex(indiceMensaje);
    setError(null);

    try {
      await deleteMovimiento(movimientoId, "Eliminado desde chat IA");

      const copia = [...mensajes];
      copia[indiceMensaje] = {
        ...copia[indiceMensaje],
        gastoData: {
          ...copia[indiceMensaje].gastoData,
          guardado: false,
          movimientoId: null,
        },
      };
      copia.push({
        role: "assistant",
        content: "↩️ El gasto fue eliminado de tus movimientos. Puedes volver a registrarlo o corregir los datos cuando gustes.",
      });
      setMensajes(copia);

      if (chatId) {
        try {
          await guardarAsistenteChat(chatId, "Chat", copia);
        } catch (_) {}
      }
    } catch (err) {
      setError("No se pudo deshacer el gasto: " + (err.message || String(err)));
    } finally {
      setGuardandoGastoIndex(null);
    }
  };

  const procesarFacturaSubida = async (file) => {
    if (!file || procesandoFactura) return;
    setProcesandoFactura(true);
    setError(null);

    let previewUrl = null;
    try {
      previewUrl = URL.createObjectURL(file);
    } catch (_) {}

    const mensajeUsuario = {
      role: "user",
      content: "📷 Foto de factura de supermercado adjuntada para registrar gastos y catálogo.",
      imagenPreview: previewUrl,
    };

    const nuevosMensajes = [...mensajes, mensajeUsuario];
    setMensajes(nuevosMensajes);

    try {
      let idConversacion = chatId;
      if (!idConversacion) {
        try {
          idConversacion = await crearAsistenteChat("Factura de supermercado", nuevosMensajes);
          chatCreadoPendiente.current = idConversacion;
          setChatId(idConversacion);
        } catch (_) {}
      }

      const resultado = await procesarFacturaConCatalogo(file, products);

      const mensajeAsistente = {
        role: "assistant",
        content: `🧾 **Factura de ${resultado.tienda} detectada**\nTotal: **RD$ ${resultado.total.toLocaleString("es", { minimumFractionDigits: 2 })}** (${resultado.fecha})\n\nIdentifiqué **${resultado.totalArticulos} artículos**:\n• **${resultado.coincidencias.length} artículos** coinciden con tu Catálogo para actualizar precios.\n• **${resultado.nuevos.length} artículos nuevos** listos para añadir.\n\nPuedes revisar los renglones y confirmar el registro con un clic abajo:`,
        facturaData: resultado,
      };

      const mensajesCompletos = [...nuevosMensajes, mensajeAsistente];
      setMensajes(mensajesCompletos);

      if (idConversacion) {
        try {
          await guardarAsistenteChat(idConversacion, `Factura ${resultado.tienda}`, mensajesCompletos);
        } catch (_) {}
      }
    } catch (err) {
      console.error("Error al procesar factura en el asistente:", err);
      const mensajeFallo = {
        role: "assistant",
        content: `⚠️ No se pudo interpretar la factura automáticamente (${err.message || String(err)}).\n\nAsegúrate de que la foto tenga buena luz y no esté inclinada o cortada. También puedes utilizar el módulo completo **Escanear Factura** en el menú.`,
      };
      setMensajes([...nuevosMensajes, mensajeFallo]);
    } finally {
      setProcesandoFactura(false);
    }
  };

  const handleGuardarFactura = async (indiceMensaje, opciones) => {
    const msg = mensajes[indiceMensaje];
    if (!msg?.facturaData) return;
    setGuardandoFacturaIndex(indiceMensaje);

    try {
      const res = await aplicarFacturaACatalogoYMovimientos({
        facturaData: msg.facturaData,
        metodoPago: opciones.metodoPago,
        categoriaGasto: opciones.categoriaGasto,
        agregarNuevosAlCatalogo: opciones.agregarNuevos,
        cuentaOrigenId: opciones.cuentaOrigenId || null,
        cuentaOrigenNombre: opciones.cuentaOrigenNombre || "",
      });

      // Dispara la animación de cohete hacia los puntos
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("lanzarCoheteDeuda", {
            detail: {
              puntos: 20,
              mensaje: `Factura ${res.tienda} registrada`,
              forzar: true,
            },
          })
        );
      }

      const copia = [...mensajes];
      copia[indiceMensaje] = {
        ...copia[indiceMensaje],
        facturaData: { ...copia[indiceMensaje].facturaData, guardado: true },
      };
      copia.push({
        role: "assistant",
        content: `🎉 ¡Listo! Registré el gasto de **RD$ ${res.total.toLocaleString("es", { minimumFractionDigits: 2 })}** en tus movimientos y actualicé ${res.preciosActualizados} precios en tu Catálogo (${res.productosCreados} productos nuevos incorporados). ¡Puntos ganados! 🚀`,
      });
      setMensajes(copia);

      if (chatId) {
        try {
          await guardarAsistenteChat(chatId, `Factura ${res.tienda}`, copia);
        } catch (_) {}
      }
    } catch (err) {
      setError("No se pudo guardar la factura: " + (err.message || String(err)));
    } finally {
      setGuardandoFacturaIndex(null);
    }
  };

  const handlePaste = (e) => {
    const clipboardItems = e.clipboardData?.items;
    if (!clipboardItems) return;
    for (let i = 0; i < clipboardItems.length; i++) {
      if (clipboardItems[i].type.indexOf("image") !== -1) {
        const file = clipboardItems[i].getAsFile();
        if (file) {
          e.preventDefault();
          procesarFacturaSubida(file);
          break;
        }
      }
    }
  };

  return (
      <div className="despensa-asistente" style={{ display: "flex", flexDirection: "column", height: "calc(100vh - 160px)", maxHeight: 640, minHeight: 0 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10, flexShrink: 0 }}>
        <AgenteAvatar
          tarjetas={tarjetas}
          prestamos={prestamos}
          movimientos={movimientos}
          pagoDeudaDetectado={pagoDeudaDetectado}
          guardianActivo={guardianActivo}
          size={32}
          showBadge={true}
        />
        <div style={{ display: "flex", alignItems: "center", gap: 6, flex: 1, minWidth: 0, flexWrap: "wrap" }}>
          <span className="despensa-tab-font" style={{ fontSize: 14.5, fontWeight: 800, color: "var(--ink)" }}>Guardián & Asesor</span>
          <button
            type="button"
            onClick={() => onToggleGuardianActivo?.(!guardianActivo)}
            title={guardianActivo ? "Clic para pausar el Guardián Financiero" : "Clic para activar el Guardián Financiero"}
            style={{
              fontSize: 9.5,
              padding: "2px 7px",
              borderRadius: 999,
              border: guardianActivo ? "1px solid rgba(16, 185, 129, 0.35)" : "1px solid var(--line)",
              background: guardianActivo ? "rgba(16, 185, 129, 0.18)" : "var(--paper)",
              color: guardianActivo ? "#059669" : "var(--ink-soft)",
              fontWeight: 800,
              cursor: "pointer",
            }}
          >
            {guardianActivo ? "🛡️ Guardián Activo" : "⏸️ Guardián en pausa"}
          </button>
        </div>
        <button
          onClick={async () => {
            if (enviando) return;
            setError(null);
            try {
              const id = await crearAsistenteChat("Nueva conversación");
              chatCreadoPendiente.current = id;
              setChatId(id);
              setMensajes([]);
            } catch (err) {
              setError(err.message || "No se pudo crear una conversación.");
            }
          }}
          disabled={enviando || procesandoFactura}
          style={{ marginLeft: onClose ? 0 : "auto", display: "flex", alignItems: "center", gap: 5, border: "1px solid var(--line)", borderRadius: 9, background: "var(--card)", color: "var(--ink-soft)", padding: "6px 9px", cursor: "pointer", fontSize: 12 }}
        >
          <Plus size={14} /> Nuevo chat
        </button>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar asistente"
            title="Cerrar"
            style={{ marginLeft: "auto", display: "flex", alignItems: "center", justifyContent: "center", width: 30, height: 30, border: "1px solid var(--line)", borderRadius: 8, background: "var(--card)", color: "var(--ink-soft)", cursor: "pointer" }}
          >
            <X size={15} />
          </button>
        )}
      </div>

      <BannerGuardianFinanciero
        tarjetas={tarjetas}
        prestamos={prestamos}
        guardianActivo={guardianActivo}
        onToggleGuardian={onToggleGuardianActivo}
        evaluacionIndicadores={evaluacionGuardianActual}
        analizandoGuardian={analizandoGuardian}
        onAnalizarAhora={() => {
          const evalNow = evaluarAlertasIndicadores({
            prestamos,
            tarjetas,
            fuentesIngreso,
            movimientos,
            cuentas,
            presupuesto,
            tipoCambio,
          });
          dispararAlertaGuardianEnChat(evalNow, { forceEvenIfHealthy: true });
        }}
        onPreguntar={enviarPregunta}
        onOptimizarIndicador={abrirOptimizadorIndicador}
        onNavigate={onNavigate}
        onClose={onClose}
      />

      {chats.length > 0 && (
        <select
          aria-label="Conversaciones guardadas"
          value={chatId || ""}
          onChange={(e) => { setError(null); setChatId(e.target.value); }}
          disabled={enviando || cargandoChats || cargandoMensajes || procesandoFactura}
          style={{ width: "100%", marginBottom: 10, padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 9, background: "var(--card)", color: "var(--ink)", fontSize: 12.5, flexShrink: 0 }}
        >
          {chats.map((chat) => <option key={chat.id} value={chat.id}>{chat.titulo || "Conversación"}</option>)}
        </select>
      )}

      <div
        ref={scrollRef}
        style={{
          flex: 1,
          minHeight: 0,
          overflowY: "auto",
          overscrollBehavior: "contain",
          WebkitOverflowScrolling: "touch",
          display: "flex",
          flexDirection: "column",
          gap: 10,
          paddingRight: 4,
        }}
      >
        {(mensajes.length > 0 || pagoDeudaDetectado) && !cargandoMensajes && (
          <div style={{ marginTop: "auto" }} />
        )}
        {pagoDeudaDetectado && (
          <div
            style={{
              padding: "11px 13px",
              borderRadius: 13,
              background: "linear-gradient(135deg, rgba(245, 158, 11, 0.15), rgba(16, 185, 129, 0.12))",
              border: "1px solid rgba(245, 158, 11, 0.4)",
              display: "flex",
              flexDirection: "column",
              gap: 7,
              boxShadow: "0 4px 14px rgba(245, 158, 11, 0.1)",
              marginBottom: 4,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 700, color: "var(--ink)" }}>
                <span>🚀 Hito Financiero Detectado</span>
                <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 999, background: "#f59e0b", color: "#fff", fontWeight: 800 }}>
                  +{pagoDeudaDetectado.puntos || 0} pts
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPagoDeudaDetectado(null);
                  try { sessionStorage.removeItem("ultimoPagoDeudaAgente"); } catch (_) {}
                }}
                style={{ background: "none", border: "none", color: "var(--ink-soft)", cursor: "pointer", padding: 2 }}
                title="Descartar aviso"
              >
                <X size={13} />
              </button>
            </div>
            <div style={{ fontSize: 12, color: "var(--ink-soft)", lineHeight: 1.4 }}>
              ¡Excelente trabajo amortizando a tu deuda! Como tu agente financiero, puedo ayudarte a analizar tu próximo objetivo y calcular tu ahorro de intereses.
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 2 }}>
              <button
                type="button"
                onClick={() => enviarPregunta("¿Cómo impactó mi último pago en mi deuda y qué me recomiendas hacer ahora según mi estrategia?")}
                style={{ fontSize: 11.5, padding: "5px 10px", borderRadius: 8, background: "var(--card)", border: "1px solid var(--line)", cursor: "pointer", color: "var(--ink)", fontWeight: 600, display: "flex", alignItems: "center", gap: 4 }}
              >
                <Bot size={13} style={{ color: "var(--sage)" }} />
                Analizar impacto con el consultor
              </button>
              {onNavigate && (
                <button
                  type="button"
                  onClick={() => {
                    onNavigate("estrategia-deudas");
                    onClose?.();
                  }}
                  style={{ fontSize: 11.5, padding: "5px 10px", borderRadius: 8, background: "var(--sage)", color: "#fff", border: "none", cursor: "pointer", fontWeight: 600 }}
                >
                  🎯 Ver Estrategia de deudas
                </button>
              )}
            </div>
          </div>
        )}

        {cargandoMensajes && (
          <SkeletonChat bubbles={3} />
        )}

        {mensajes.length === 0 && !cargandoMensajes && (
          <div style={{ textAlign: "center", padding: "1.5rem 1rem" }}>
            <div style={{ fontSize: 13, color: "var(--ink-soft)", marginBottom: 14 }}>
              Pregúntame por tus gastos, la quincena actual, o sube una foto de tu factura de supermercado 📷 para registrar gastos y catálogo.
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 6, alignItems: "center" }}>
              {SUGERENCIAS.map((s) => (
                <button
                  key={s}
                  onClick={() => {
                    if (s.includes("factura")) {
                      fileInputRef.current?.click();
                    } else {
                      enviarPregunta(s);
                    }
                  }}
                  style={{ padding: "7px 14px", fontSize: 12.5, borderRadius: 20, border: "1px solid var(--line)", background: "var(--card)", color: "var(--ink-soft)", cursor: "pointer" }}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {mensajes.map((m, i) => (
          <div
            key={i}
            style={{
              alignSelf: m.role === "user" ? "flex-end" : "flex-start",
              maxWidth: m.facturaData || m.gastoData || m.prestamoData || m.ordenCompraData || m.planDeudasData || m.recorteGastosData || m.planNavidadData || m.evaluadorGastoData || m.endeudamientoData || m.optimizadorData || m.alertaGuardianData ? "96%" : "82%",
              padding: "9px 13px",
              borderRadius: 14,
              fontSize: 13.5,
              lineHeight: 1.5,
              whiteSpace: "pre-wrap",
              background: m.role === "user" ? "var(--sage)" : "var(--card)",
              color: m.role === "user" ? "#fff" : "var(--ink)",
              border: m.role === "user" ? "none" : "1px solid var(--line)",
            }}
          >
            {m.imagenPreview && (
              <img
                src={m.imagenPreview}
                alt="Factura"
                style={{
                  maxWidth: 180,
                  maxHeight: 180,
                  borderRadius: 10,
                  marginBottom: 8,
                  objectFit: "cover",
                  display: "block",
                  border: "1px solid rgba(255,255,255,0.3)",
                }}
              />
            )}
            {m.role === "assistant" && (
              <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6 }}>
                <AgenteAvatar
                  tarjetas={tarjetas}
                  prestamos={prestamos}
                  movimientos={movimientos}
                  pagoDeudaDetectado={pagoDeudaDetectado}
                  guardianActivo={guardianActivo || Boolean(m.alertaGuardianData)}
                  estado={
                    m.prestamoData?.guardado
                      ? "celebrando"
                      : m.planDeudasData || m.alertaGuardianData
                      ? "preocupado"
                      : m.recorteGastosData
                      ? "enfocado"
                      : null
                  }
                  size={20}
                  showBadge={false}
                />
                <span style={{ fontSize: 11, fontWeight: 700, color: "var(--ink-soft)" }}>Guardián Financiero</span>
              </div>
            )}
            <div>{m.content}</div>

            {m.alertaGuardianData && (
              <TarjetaAlertaGuardianChat
                data={m.alertaGuardianData}
                onOptimizarIndicador={abrirOptimizadorIndicador}
                onEnviarMensaje={enviarPregunta}
                onPausarGuardian={onToggleGuardianActivo ? () => onToggleGuardianActivo(false) : undefined}
                onNavigate={onNavigate}
                onClose={onClose}
              />
            )}

            {m.facturaData && (
              <TarjetaFacturaChat
                data={m.facturaData}
                guardado={Boolean(m.facturaData.guardado)}
                guardando={guardandoFacturaIndex === i}
                cuentas={cuentas}
                movimientos={movimientos}
                prestamos={prestamos}
                onGuardar={(opciones) => handleGuardarFactura(i, opciones)}
                onAbrirModulo={() => {
                  onNavigate?.("escanear-factura");
                  onClose?.();
                }}
              />
            )}

            {m.gastoData && (
              <TarjetaGastoChat
                data={m.gastoData}
                guardado={Boolean(m.gastoData.guardado)}
                guardando={guardandoGastoIndex === i}
                onGuardar={(opciones) => handleGuardarGasto(i, opciones)}
                onDeshacer={(movId) => handleDeshacerGasto(i, movId)}
                tarjetas={tarjetas}
                categoriasGasto={categoriasGasto}
                cuentas={cuentas}
                movimientos={movimientos}
                prestamos={prestamos}
                puntos={puntos}
                puntosHistorial={puntosHistorial}
                diasCobro={diasCobro}
                onNavigate={onNavigate}
                onClose={onClose}
              />
            )}

            {m.prestamoData && (
              <TarjetaPrestamoChat
                data={m.prestamoData}
                guardado={Boolean(m.prestamoData.guardado)}
                guardando={guardandoPrestamoIndex === i}
                onGuardar={(opciones) => handleGuardarPrestamo(i, opciones)}
                onDeshacer={(movId) => handleDeshacerPrestamo(i, movId)}
                cuentas={cuentas}
                movimientos={movimientos}
                prestamos={prestamos}
                onNavigate={onNavigate}
                onClose={onClose}
              />
            )}

            {m.ordenCompraData && (
              <TarjetaOrdenCompraChat
                data={m.ordenCompraData}
                guardado={Boolean(m.ordenCompraData.guardado)}
                guardando={guardandoOrdenIndex === i}
                onDeshacer={(ordenId, prodNombre) => handleDeshacerOrdenCompra(i, ordenId, prodNombre)}
                onNavigate={onNavigate}
                onClose={onClose}
              />
            )}

            {m.planDeudasData && (
              <TarjetaPlanDeudasChat
                tarjetas={tarjetas}
                prestamos={prestamos}
                onNavigate={onNavigate}
                onClose={onClose}
                onEnviarMensaje={enviarPregunta}
                onOptimizarIndicador={abrirOptimizadorIndicador}
              />
            )}

            {m.optimizadorData && (
              <TarjetaOptimizadorIndicadorChat
                data={m.optimizadorData}
                prestamos={prestamos}
                tarjetas={tarjetas}
                fuentesIngreso={fuentesIngreso}
                movimientos={movimientos}
                cuentas={cuentas}
                presupuesto={presupuesto}
                tipoCambio={tipoCambio}
                onNavigate={onNavigate}
                onClose={onClose}
                onEnviarMensaje={enviarPregunta}
              />
            )}

            {m.endeudamientoData && (
              <TarjetaDetalleEndeudamientoChat
                data={{ ...m.endeudamientoData, onOptimizar: abrirOptimizadorIndicador }}
                onNavigate={onNavigate}
                onClose={onClose}
              />
            )}

            {m.recorteGastosData && (
              <TarjetaRecorteGastosChat
                data={m.recorteGastosData}
                movimientos={movimientos}
                onNavigate={onNavigate}
                onClose={onClose}
                onEnviarMensaje={enviarPregunta}
              />
            )}

            {m.planNavidadData && (
              <TarjetaPlanNavidadChat
                data={m.planNavidadData}
                fuentesIngreso={fuentesIngreso}
                tarjetas={tarjetas}
                onNavigate={onNavigate}
                onClose={onClose}
                onEnviarMensaje={enviarPregunta}
              />
            )}

            {m.evaluadorGastoData && (
              <TarjetaEvaluadorGastoChat
                data={m.evaluadorGastoData}
                tarjetas={tarjetas}
                onEnviarMensaje={enviarPregunta}
              />
            )}
          </div>
        ))}

        {procesandoFactura && (
          <div style={{ alignSelf: "flex-start", display: "flex", alignItems: "center", gap: 8, padding: "10px 14px", borderRadius: 14, background: "var(--card)", border: "1px solid var(--line)" }}>
            <Loader2 size={16} className="despensa-spin" style={{ color: "var(--sage)" }} />
            <div style={{ fontSize: 12.5, color: "var(--ink)" }}>
              <strong>Analizando factura con IA…</strong> Identificando tienda, artículos y cruzando con tu catálogo.
            </div>
          </div>
        )}

        {escuchandoVoz && (
          <div
            style={{
              alignSelf: "flex-start",
              display: "flex",
              alignItems: "center",
              gap: 8,
              padding: "8px 14px",
              borderRadius: 14,
              background: "rgba(239, 68, 68, 0.08)",
              border: "1px solid rgba(239, 68, 68, 0.25)",
              color: "#dc2626",
              fontSize: 12.5,
              animation: "pulse 1.5s infinite",
            }}
          >
            <div style={{ width: 8, height: 8, borderRadius: "50%", background: "#dc2626" }} />
            <span>Escuchando voz… {transcripcionParcial ? `"${transcripcionParcial}"` : "Habla ahora (ej: 'PT09 paga el total', 'gasto 500 en gasolina'…)"}</span>
          </div>
        )}

        {(enviando || analizandoGuardian) && (
          <div style={{ alignSelf: "flex-start", display: "flex", alignItems: "center", gap: 6, padding: "9px 13px", borderRadius: 14, background: "var(--card)", border: "1px solid var(--line)" }}>
            <Loader2 size={14} className="despensa-spin" style={{ color: "var(--ink-soft)" }} />
            <span style={{ fontSize: 12.5, color: "var(--ink-soft)" }}>
              {analizandoGuardian ? "Guardián analizando indicadores con Gemini…" : "Procesando en Smart Finance…"}
            </span>
          </div>
        )}

        {error && (
          <div style={{ alignSelf: "flex-start", fontSize: 12, color: "var(--stamp)", padding: "6px 10px" }}>
            Aviso: {error}
          </div>
        )}
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 12, paddingTop: 10, borderTop: "1px solid var(--line-soft)", flexShrink: 0 }}>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          style={{ display: "none" }}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) procesarFacturaSubida(f);
            e.target.value = "";
          }}
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={procesandoFactura || enviando || cargandoChats || cargandoMensajes}
          title="Subir o tomar foto de factura de supermercado"
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: 40,
            height: 40,
            borderRadius: 10,
            border: "1px solid var(--line)",
            background: "var(--card)",
            color: "var(--sage)",
            cursor: procesandoFactura || enviando ? "not-allowed" : "pointer",
            flexShrink: 0,
          }}
        >
          <Camera size={18} />
        </button>

        {vozSoportada && (
          <button
            type="button"
            onClick={iniciarReconocimientoVoz}
            disabled={procesandoFactura || enviando || cargandoChats || cargandoMensajes}
            title={escuchandoVoz ? "Detener dictado por voz" : "Dictar movimiento o consulta por voz"}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: 40,
              height: 40,
              borderRadius: 10,
              border: escuchandoVoz ? "1.5px solid #ef4444" : "1px solid var(--line)",
              background: escuchandoVoz ? "rgba(239, 68, 68, 0.12)" : "var(--card)",
              color: escuchandoVoz ? "#dc2626" : "var(--ink)",
              cursor: procesandoFactura || enviando ? "not-allowed" : "pointer",
              flexShrink: 0,
              transition: "all 0.2s ease",
            }}
          >
            {escuchandoVoz ? <MicOff size={18} /> : <Mic size={18} />}
          </button>
        )}

        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && enviarPregunta()}
          onPaste={handlePaste}
          placeholder={
            escuchandoVoz
              ? (transcripcionParcial ? `Escuchando: ${transcripcionParcial}…` : "Escuchando lo que dices…")
              : procesandoFactura
              ? "Escaneando factura con IA…"
              : "Escribe o dicta tu consulta (ej: 'PT09 paga el total', 'gasto 500 en gasolina'…)"
          }
          maxLength={2000}
          disabled={procesandoFactura || enviando || cargandoChats || cargandoMensajes}
          style={{ flex: 1, minWidth: 0, padding: "10px 12px", border: "1px solid var(--line)", borderRadius: 10, fontSize: 13.5 }}
        />
        <button
          onClick={() => enviarPregunta()}
          disabled={enviando || procesandoFactura || cargandoChats || cargandoMensajes || !input.trim()}
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: 40,
            height: 40,
            borderRadius: 10,
            border: "none",
            background: enviando || procesandoFactura || cargandoChats || cargandoMensajes || !input.trim() ? "var(--line)" : "var(--sage)",
            color: "#fff",
            cursor: enviando || procesandoFactura || cargandoChats || cargandoMensajes || !input.trim() ? "not-allowed" : "pointer",
            flexShrink: 0,
          }}
        >
          <Send size={16} />
        </button>
      </div>
    </div>
  );
}
