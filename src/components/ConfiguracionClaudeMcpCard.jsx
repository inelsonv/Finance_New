import React, { useCallback, useEffect, useState } from "react";
import { httpsCallable } from "firebase/functions";
import {
  Check,
  Copy,
  KeyRound,
  ShieldCheck,
  Eye,
  EyeOff,
  RefreshCw,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Unplug,
  Sparkles,
  PencilLine,
} from "lucide-react";
import { functions } from "../firebase";
import { confirm } from "../lib/confirm";

const MCP_ENDPOINT_URL = "https://finance-6e127.web.app/mcp";

const HERRAMIENTAS_LECTURA = [
  { name: "obtener_resumen_financiero", desc: "Resumen en vivo del mes, liquidez total, tarjetas y combustible" },
  { name: "consultar_cuentas_y_saldos", desc: "Saldo exacto de cada cuenta bancaria y efectivo" },
  { name: "consultar_fuentes_ingreso", desc: "Nómina y otras fuentes de ingreso: bruto, deducciones de ley, neto, doble sueldo y bonificación" },
  { name: "consultar_contactos_entidades", desc: "Teléfono, WhatsApp y dirección de tus entidades (sin notas ni tarjetas de afiliado)" },
  { name: "consultar_tarjetas_credito", desc: "Cortes, pagos, límites y consumos del mes por tarjeta" },
  { name: "consultar_plan_combustible", desc: "Presupuesto laboral de combustible, gastado, disponible y viajes extra" },
  { name: "buscar_movimientos", desc: "Búsqueda y suma de movimientos por fecha, categoría, método o texto (con ID)" },
  { name: "consultar_gastos_por_categoria", desc: "Desglose ordenado de gastos por categoría y porcentaje" },
  { name: "consultar_obligaciones_y_pagos", desc: "Préstamos, servicios, membresías, seguros y próximos pagos" },
  { name: "consultar_presupuesto_y_checklist", desc: "Presupuesto y checklist de pagos de cualquier quincena (pendientes y pagados)" },
  { name: "consultar_catalogo_productos", desc: "Catálogo de productos activos (o inactivos), precios, proveedores, imagen y existencias" },
  { name: "consultar_ordenes_compra", desc: "Listado y detalle por ID/folio de órdenes de compra" },
  { name: "consultar_prestamos", desc: "Listado y detalle de préstamos (y microcréditos), saldos, cuotas, tasas, próximas fechas y datos faltantes" },
];

const HERRAMIENTAS_ESCRITURA = [
  { name: "registrar_gasto_rapido", desc: "Registra gastos rápidos con categoría, cuenta bancaria o tarjeta de crédito" },
  { name: "editar_movimiento", desc: "Edita solo la descripción y/o categoría de un movimiento existente (nunca monto, fecha ni cuenta)" },
  { name: "registrar_ingreso", desc: "Registra ingresos y los acredita a la cuenta bancaria elegida" },
  { name: "registrar_carga_combustible", desc: "Registra cargas de combustible (trabajo o viaje extra) en tu plan semanal" },
  { name: "actualizar_presupuesto", desc: "Coloca o ajusta montos en el presupuesto anual (categorías, tarjetas, contratos o préstamos)" },
  { name: "marcar_pago_checklist", desc: "Marca o desmarca pagos en el checklist de la quincena y registra el movimiento" },
  { name: "crear_orden_compra", desc: "Crea una orden de compra en Borrador usando precios del catálogo (sin afectar cuentas ni gastos)" },
  { name: "editar_orden_compra", desc: "Edita órdenes en Borrador o Compra presencial (agregar, cambiar cantidad, quitar o actualizar notas/fecha sin afectar gastos)" },
  { name: "registrar_producto_catalogo", desc: "Registra productos nuevos en el catálogo con validación de duplicados, entidad e imagen propia" },
  { name: "editar_producto_catalogo", desc: "Edita nombre, precio, categoría, unidad, proveedor, código de barras, enlace o imagen de un producto" },
  { name: "cambiar_estado_producto_catalogo", desc: "Desactiva o reactiva un producto del catálogo sin eliminarlo (protege pedidos automáticos)" },
  { name: "editar_prestamo", desc: "Edita datos de un préstamo existente (saldo, tasa+período, cuota, frecuencia, días de pago, sin crear ni saldar)" },
  { name: "mover_cuota_prestamo", desc: "Mueve una sola cuota pendiente a otra fecha sin cambiar las de los demás meses" },
  { name: "editar_tarjeta_credito", desc: "Edita límite, balances, pago mínimo y fechas de una tarjeta, en pesos o dólares (sin registrar pagos)" },
  { name: "crear_recordatorio_calendario", desc: "Agrega recordatorios y fechas de pago al calendario financiero" },
  { name: "consultar_tareas", desc: "Lista las tareas de Mis tareas" },
  { name: "eliminar_tarea", desc: "Elimina una tarea, solo con tu autorización previa" },
];

function generarClaveAleatoria(longitud = 20) {
  const alfabeto = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*-_";
  const bytes = new Uint8Array(longitud);
  window.crypto.getRandomValues(bytes);
  let res = "";
  for (let i = 0; i < longitud; i++) {
    res += alfabeto[bytes[i] % alfabeto.length];
  }
  return res;
}

function formatFechaMcp(val) {
  if (!val) return "Sin consultas todavía";
  try {
    const d = new Date(val);
    if (Number.isNaN(d.getTime())) return String(val);
    return d.toLocaleString("es-DO", {
      timeZone: "America/Santo_Domingo",
      dateStyle: "medium",
      timeStyle: "short",
    });
  } catch {
    return String(val);
  }
}

export default function ConfiguracionClaudeMcpCard({ isOwner }) {
  const [estado, setEstado] = useState(null);
  const [cargando, setCargando] = useState(false);
  const [noDesplegado, setNoDesplegado] = useState(false);
  const [passcode, setPasscode] = useState("");
  const [mostrarPass, setMostrarPass] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [revocando, setRevocando] = useState(false);
  const [copiadoUrl, setCopiadoUrl] = useState(false);
  const [copiadoPass, setCopiadoPass] = useState(false);
  const [mensajeOk, setMensajeOk] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [mostrarGuia, setMostrarGuia] = useState(true);
  const [mostrarTools, setMostrarTools] = useState(false);

  const cargarEstado = useCallback(async () => {
    if (!isOwner) return;
    setCargando(true);
    setErrorMsg("");
    setNoDesplegado(false);
    try {
      const fn = httpsCallable(functions, "obtenerEstadoMcpClaude");
      const res = await fn();
      setEstado(res?.data || null);
    } catch (err) {
      const code = String(err?.code || "");
      if (code.includes("not-found") || code.includes("internal") || code.includes("unavailable")) {
        setNoDesplegado(true);
      } else {
        setErrorMsg(err?.message || "No se pudo consultar el estado del servidor MCP.");
      }
    } finally {
      setCargando(false);
    }
  }, [isOwner]);

  useEffect(() => {
    cargarEstado();
  }, [cargarEstado]);

  if (!isOwner) return null;

  const handleCopiarUrl = async () => {
    try {
      await navigator.clipboard.writeText(MCP_ENDPOINT_URL);
      setCopiadoUrl(true);
      setTimeout(() => setCopiadoUrl(false), 2000);
    } catch {}
  };

  const handleGenerarClave = () => {
    const nueva = generarClaveAleatoria(20);
    setPasscode(nueva);
    setMostrarPass(true);
    setMensajeOk("");
    setErrorMsg("");
  };

  const handleCopiarClave = async () => {
    if (!passcode.trim()) return;
    try {
      await navigator.clipboard.writeText(passcode.trim());
      setCopiadoPass(true);
      setTimeout(() => setCopiadoPass(false), 2000);
    } catch {}
  };

  const handleToggleActivo = async () => {
    const nuevo = !(estado?.activo !== false);
    setGuardando(true);
    setErrorMsg("");
    setMensajeOk("");
    try {
      const fn = httpsCallable(functions, "guardarConfigMcpClaude");
      const res = await fn({ activo: nuevo });
      setEstado(res?.data || null);
      setNoDesplegado(false);
      setMensajeOk(nuevo ? "Conector MCP activado." : "Conector MCP pausado temporalmente.");
    } catch (err) {
      setErrorMsg(err?.message || "Despliega las Cloud Functions primero para activar el conector MCP.");
    } finally {
      setGuardando(false);
    }
  };

  const handleToggleEscritura = async () => {
    const nuevo = !Boolean(estado?.permitirEscritura);
    setGuardando(true);
    setErrorMsg("");
    setMensajeOk("");
    try {
      const fn = httpsCallable(functions, "guardarConfigMcpClaude");
      const res = await fn({ permitirEscritura: nuevo });
      setEstado(res?.data || null);
      setNoDesplegado(false);
      setMensajeOk(
        nuevo
          ? "Escritura controlada activada: Claude ya puede registrar gastos, presupuesto y checklist (sin borrados)."
          : "Escritura pausada: Claude volvió a modo solo lectura."
      );
    } catch (err) {
      setErrorMsg(err?.message || "No se pudo actualizar el permiso de escritura MCP.");
    } finally {
      setGuardando(false);
    }
  };

  const handleGuardarClave = async (e) => {
    e.preventDefault();
    const limpia = passcode.trim();
    if (limpia.length < 8) {
      setErrorMsg("Usa una clave de al menos 8 caracteres.");
      return;
    }
    setGuardando(true);
    setErrorMsg("");
    setMensajeOk("");
    try {
      const fn = httpsCallable(functions, "guardarConfigMcpClaude");
      const res = await fn({ passcode: limpia, activo: true });
      setEstado(res?.data || null);
      setNoDesplegado(false);
      setPasscode("");
      setMostrarPass(false);
      setMensajeOk("Clave MCP guardada de forma segura (cifrada en el servidor). Ya puedes autorizar Claude.");
    } catch (err) {
      setErrorMsg(
        err?.message || "No se pudo guardar la clave. Asegúrate de haber desplegado las Cloud Functions."
      );
    } finally {
      setGuardando(false);
    }
  };

  const handleRevocarSesiones = async () => {
    const ok = await confirm(
      "¿Revocar todas las sesiones activas de Claude? Tendrás que volver a ingresar tu clave MCP la próxima vez que conectes Claude.",
      {
        title: "Revocar acceso de Claude",
        confirmLabel: "Revocar sesiones",
        cancelLabel: "Cancelar",
        danger: true,
      }
    );
    if (!ok) return;

    setRevocando(true);
    setErrorMsg("");
    setMensajeOk("");
    try {
      const fn = httpsCallable(functions, "revocarSesionesMcpClaude");
      const res = await fn();
      const cant = res?.data?.revocadas ?? 0;
      setMensajeOk(
        cant > 0
          ? `Se revocaron ${cant} token(s) de acceso de Claude.`
          : "No había sesiones activas por revocar."
      );
      await cargarEstado();
    } catch (err) {
      setErrorMsg(err?.message || "No se pudieron revocar las sesiones.");
    } finally {
      setRevocando(false);
    }
  };

  const activo = estado ? estado.activo !== false : true;
  const permitirEscritura = Boolean(estado?.permitirEscritura);
  const tieneClave = Boolean(estado?.tieneClave);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ fontSize: 12.5, color: "var(--ink-soft)", lineHeight: 1.5 }}>
        Conecta <strong style={{ color: "var(--ink)" }}>Claude</strong> (web, escritorio o móvil) directo a SmartFinance en{" "}
        <strong style={{ color: "var(--ink)" }}>tiempo real</strong>. Puedes dejarlo en solo lectura o activar la{" "}
        <strong style={{ color: "var(--ink)" }}>escritura controlada</strong> para registrar gastos rápidos, presupuesto,
        combustible y marcar pagos del checklist (sin permisos de borrado).
      </div>

      {/* Estado + interruptor */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
          paddingBottom: 10,
          borderBottom: "1px solid var(--line)",
        }}
      >
        <div>
          <div style={{ fontSize: 13, fontWeight: 600, color: "var(--ink)", display: "flex", alignItems: "center", gap: 6 }}>
            <ShieldCheck size={14} style={{ color: "var(--sage)" }} />
            Permitir consultas en vivo desde Claude
          </div>
          <div style={{ fontSize: 11.5, color: "var(--ink-soft)", marginTop: 2 }}>
            {noDesplegado
              ? "Pendiente de desplegar en Firebase (ver pasos abajo)"
              : cargando
                ? "Consultando estado del servidor MCP…"
                : activo
                  ? tieneClave
                    ? `Activo · ${estado?.sesionesActivas || 0} sesión(es) conectada(s)`
                    : "Activo, pero falta definir tu clave MCP abajo"
                  : "Pausado — Claude no podrá consultar tus datos"}
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={activo}
          disabled={guardando || noDesplegado}
          onClick={handleToggleActivo}
          style={{
            width: 44,
            height: 24,
            borderRadius: 999,
            border: "none",
            background: activo && !noDesplegado ? "var(--sage)" : "var(--line)",
            position: "relative",
            cursor: guardando || noDesplegado ? "not-allowed" : "pointer",
            transition: "background 0.15s ease",
            flexShrink: 0,
            padding: 0,
          }}
        >
          <span
            style={{
              position: "absolute",
              top: 3,
              left: activo && !noDesplegado ? 23 : 3,
              width: 18,
              height: 18,
              borderRadius: "50%",
              background: "#ffffff",
              transition: "left 0.15s ease",
            }}
          />
        </button>
      </div>

      {/* Interruptor independiente de escritura controlada */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
          paddingBottom: 10,
          borderBottom: "1px solid var(--line)",
        }}
      >
        <div>
          <div style={{ fontSize: 13, fontWeight: 600, color: "var(--ink)", display: "flex", alignItems: "center", gap: 6 }}>
            <PencilLine size={14} style={{ color: permitirEscritura ? "var(--amber)" : "var(--ink-soft)" }} />
            Permitir acciones de escritura desde Claude
          </div>
          <div style={{ fontSize: 11.5, color: "var(--ink-soft)", marginTop: 2 }}>
            {permitirEscritura
              ? "Activado · Puede registrar gastos, ingresos, combustible, presupuesto y marcar checklist (sin borrados)"
              : "Desactivado · Modo solo lectura (no puede crear ni modificar registros)"}
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={permitirEscritura}
          disabled={guardando || noDesplegado || !activo}
          onClick={handleToggleEscritura}
          style={{
            width: 44,
            height: 24,
            borderRadius: 999,
            border: "none",
            background: permitirEscritura && activo && !noDesplegado ? "var(--amber)" : "var(--line)",
            position: "relative",
            cursor: guardando || noDesplegado || !activo ? "not-allowed" : "pointer",
            transition: "background 0.15s ease",
            flexShrink: 0,
            padding: 0,
            opacity: !activo ? 0.5 : 1,
          }}
        >
          <span
            style={{
              position: "absolute",
              top: 3,
              left: permitirEscritura && activo && !noDesplegado ? 23 : 3,
              width: 18,
              height: 18,
              borderRadius: "50%",
              background: "#ffffff",
              transition: "left 0.15s ease",
            }}
          />
        </button>
      </div>

      {/* URL del conector remoto */}
      <div>
        <div style={{ fontSize: 11.5, color: "var(--ink-soft)", marginBottom: 4 }}>
          URL del conector MCP remoto (pégala en Claude → Conectores → Agregar conector personalizado)
        </div>
        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <input
            type="text"
            readOnly
            value={MCP_ENDPOINT_URL}
            className="despensa-mono"
            style={{
              flex: 1,
              minWidth: 0,
              padding: "8px 10px",
              borderRadius: 8,
              border: "1px solid var(--line)",
              background: "var(--paper)",
              color: "var(--ink)",
              fontSize: 12,
              fontWeight: 600,
            }}
          />
          <button
            type="button"
            onClick={handleCopiarUrl}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
              padding: "8px 11px",
              borderRadius: 8,
              border: "1px solid var(--line)",
              background: "var(--paper)",
              color: "var(--ink)",
              fontSize: 12,
              fontWeight: 600,
              cursor: "pointer",
              whiteSpace: "nowrap",
            }}
          >
            {copiadoUrl ? <Check size={13} style={{ color: "var(--sage)" }} /> : <Copy size={13} />}
            {copiadoUrl ? "Copiada" : "Copiar"}
          </button>
        </div>
      </div>

      {/* Clave de acceso MCP (OAuth 2.1) */}
      <form onSubmit={handleGuardarClave} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <label
            htmlFor="mcp-claude-passcode"
            style={{ fontSize: 11.5, color: "var(--ink-soft)", display: "inline-flex", alignItems: "center", gap: 5 }}
          >
            <KeyRound size={12} />
            Clave de acceso MCP {tieneClave ? "(ya configurada — escribe una nueva para cambiarla)" : "(obligatoria para autorizar Claude)"}
          </label>
          <button
            type="button"
            onClick={handleGenerarClave}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
              background: "transparent",
              border: "none",
              padding: 0,
              color: "var(--blue)",
              fontSize: 11.5,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            <Sparkles size={12} />
            Generar clave segura
          </button>
        </div>

        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <div style={{ position: "relative", flex: 1, minWidth: 0 }}>
            <input
              id="mcp-claude-passcode"
              type={mostrarPass ? "text" : "password"}
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              placeholder={tieneClave ? "Escribe una nueva clave para rotarla…" : "Mínimo 8 caracteres"}
              autoComplete="new-password"
              className="despensa-mono"
              style={{
                width: "100%",
                boxSizing: "border-box",
                padding: "8px 34px 8px 10px",
                borderRadius: 8,
                border: "1px solid var(--line)",
                background: "var(--paper)",
                color: "var(--ink)",
                fontSize: 12.5,
              }}
            />
            <button
              type="button"
              onClick={() => setMostrarPass((v) => !v)}
              aria-label={mostrarPass ? "Ocultar clave" : "Mostrar clave"}
              style={{
                position: "absolute",
                right: 6,
                top: "50%",
                transform: "translateY(-50%)",
                background: "transparent",
                border: "none",
                color: "var(--ink-soft)",
                cursor: "pointer",
                padding: 4,
                display: "flex",
              }}
            >
              {mostrarPass ? <EyeOff size={14} /> : <Eye size={14} />}
            </button>
          </div>
          {passcode.trim().length > 0 && (
            <button
              type="button"
              onClick={handleCopiarClave}
              title="Copiar clave antes de guardarla"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
                padding: "8px 10px",
                borderRadius: 8,
                border: "1px solid var(--line)",
                background: "var(--paper)",
                color: "var(--ink)",
                fontSize: 12,
                cursor: "pointer",
              }}
            >
              {copiadoPass ? <Check size={13} style={{ color: "var(--sage)" }} /> : <Copy size={13} />}
            </button>
          )}
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <button
            type="submit"
            disabled={guardando || passcode.trim().length < 8}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "8px 14px",
              borderRadius: 8,
              border: "none",
              background: passcode.trim().length >= 8 ? "var(--sage)" : "var(--line)",
              color: passcode.trim().length >= 8 ? "#ffffff" : "var(--ink-soft)",
              fontSize: 12.5,
              fontWeight: 700,
              cursor: guardando || passcode.trim().length < 8 ? "not-allowed" : "pointer",
            }}
          >
            <Check size={14} />
            {guardando ? "Guardando…" : tieneClave ? "Actualizar clave MCP" : "Guardar clave MCP"}
          </button>

          <button
            type="button"
            onClick={cargarEstado}
            disabled={cargando}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
              padding: "8px 11px",
              borderRadius: 8,
              border: "1px solid var(--line)",
              background: "var(--paper)",
              color: "var(--ink)",
              fontSize: 12,
              fontWeight: 600,
              cursor: cargando ? "wait" : "pointer",
            }}
          >
            <RefreshCw size={13} />
            Actualizar estado
          </button>

          {estado && estado.sesionesActivas > 0 && (
            <button
              type="button"
              onClick={handleRevocarSesiones}
              disabled={revocando}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
                padding: "8px 11px",
                borderRadius: 8,
                border: "none",
                background: "var(--stamp-bg)",
                color: "var(--stamp)",
                fontSize: 12,
                fontWeight: 600,
                cursor: revocando ? "wait" : "pointer",
              }}
            >
              <Unplug size={13} />
              {revocando ? "Revocando…" : "Revocar sesiones"}
            </button>
          )}
        </div>
      </form>

      {/* Avisos */}
      {mensajeOk && (
        <div
          style={{
            fontSize: 12,
            color: "var(--sage)",
            background: "var(--sage-bg)",
            padding: "8px 11px",
            borderRadius: 8,
            fontWeight: 600,
          }}
        >
          {mensajeOk}
        </div>
      )}

      {errorMsg && (
        <div
          style={{
            fontSize: 12,
            color: "var(--stamp)",
            background: "var(--stamp-bg)",
            padding: "8px 11px",
            borderRadius: 8,
            display: "flex",
            alignItems: "flex-start",
            gap: 6,
          }}
        >
          <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: 2 }} />
          <span>{errorMsg}</span>
        </div>
      )}

      {noDesplegado && (
        <div
          style={{
            fontSize: 12,
            color: "var(--amber)",
            background: "var(--paper)",
            border: "1px solid var(--line)",
            padding: "9px 11px",
            borderRadius: 8,
            lineHeight: 1.5,
          }}
        >
          El servidor MCP ya está listo en tu proyecto, pero todavía falta publicarlo en Firebase. Ejecuta{" "}
          <code className="despensa-mono">firebase deploy --only functions,hosting,firestore:rules</code> y luego
          pulsa <strong>Actualizar estado</strong> para guardar tu clave MCP.
        </div>
      )}

      {/* Resumen de actividad */}
      {estado && (
        <div
          style={{
            background: "var(--paper)",
            borderRadius: 8,
            padding: "9px 12px",
            fontSize: 12,
            display: "flex",
            flexDirection: "column",
            gap: 5,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 6 }}>
            <span style={{ color: "var(--ink-soft)" }}>
              Última consulta de Claude:{" "}
              <strong style={{ color: "var(--ink)" }}>{formatFechaMcp(estado.ultimoUso)}</strong>
            </span>
            <span style={{ color: "var(--ink-soft)" }}>
              Sesiones activas: <strong style={{ color: "var(--ink)" }}>{estado.sesionesActivas || 0}</strong>
            </span>
          </div>
          {estado.ultimoCambioMcp?.resumen && (
            <div style={{ color: "var(--ink-soft)", fontSize: 11.5, borderTop: "1px solid var(--line)", paddingTop: 5 }}>
              Último registro escrito:{" "}
              <strong style={{ color: "var(--ink)" }}>{estado.ultimoCambioMcp.resumen}</strong>{" "}
              <span>({formatFechaMcp(estado.ultimoCambioMcp.fecha)})</span>
            </div>
          )}
        </div>
      )}

      {/* Herramientas disponibles */}
      <div style={{ borderTop: "1px solid var(--line)", paddingTop: 8 }}>
        <button
          type="button"
          onClick={() => setMostrarTools((v) => !v)}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 5,
            background: "transparent",
            border: "none",
            padding: "2px 0",
            color: "var(--ink-soft)",
            fontSize: 12,
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          {mostrarTools ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          Ver {HERRAMIENTAS_LECTURA.length + HERRAMIENTAS_ESCRITURA.length} herramientas disponibles para Claude ({HERRAMIENTAS_LECTURA.length} lectura · {HERRAMIENTAS_ESCRITURA.length} escritura)
        </button>

        {mostrarTools && (
          <div
            style={{
              marginTop: 8,
              padding: "9px 11px",
              borderRadius: 8,
              background: "var(--paper)",
              display: "flex",
              flexDirection: "column",
              gap: 8,
              fontSize: 11.5,
            }}
          >
            <div>
              <div style={{ fontWeight: 700, color: "var(--sage)", marginBottom: 4, fontSize: 11 }}>
                CONSULTAS EN VIVO (11)
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                {HERRAMIENTAS_LECTURA.map((t) => (
                  <div key={t.name} style={{ lineHeight: 1.4 }}>
                    <code className="despensa-mono" style={{ fontWeight: 700, color: "var(--ink)" }}>
                      {t.name}
                    </code>
                    <span style={{ color: "var(--ink-soft)" }}> — {t.desc}</span>
                  </div>
                ))}
              </div>
            </div>
            <div style={{ borderTop: "1px solid var(--line)", paddingTop: 8 }}>
              <div style={{ fontWeight: 700, color: "var(--amber)", marginBottom: 4, fontSize: 11 }}>
                ESCRITURA CONTROLADA (13 · SIN BORRADOS)
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                {HERRAMIENTAS_ESCRITURA.map((t) => (
                  <div key={t.name} style={{ lineHeight: 1.4 }}>
                    <code className="despensa-mono" style={{ fontWeight: 700, color: "var(--ink)" }}>
                      {t.name}
                    </code>
                    <span style={{ color: "var(--ink-soft)" }}> — {t.desc}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Guía de 3 pasos */}
      <div style={{ borderTop: "1px solid var(--line)", paddingTop: 8 }}>
        <button
          type="button"
          onClick={() => setMostrarGuia((v) => !v)}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 5,
            background: "transparent",
            border: "none",
            padding: "2px 0",
            color: "var(--ink-soft)",
            fontSize: 12,
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          {mostrarGuia ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          Cómo conectarlo en tu cuenta de Claude (3 pasos)
        </button>

        {mostrarGuia && (
          <div
            style={{
              marginTop: 8,
              padding: "10px 12px",
              borderRadius: 8,
              background: "var(--paper)",
              fontSize: 12,
              color: "var(--ink-soft)",
              lineHeight: 1.55,
              display: "flex",
              flexDirection: "column",
              gap: 6,
            }}
          >
            <div>
              <strong style={{ color: "var(--ink)" }}>1. Publica el servidor en Firebase:</strong> desde tu proyecto
              corre <code className="despensa-mono">firebase deploy --only functions,hosting,firestore:rules</code>.
            </div>
            <div>
              <strong style={{ color: "var(--ink)" }}>2. Guarda tu clave MCP arriba:</strong> genera y guarda tu
              clave (guárdala en tu gestor de contraseñas; solo la pedirás al autorizar Claude).
            </div>
            <div>
              <strong style={{ color: "var(--ink)" }}>3. Agrega el conector en Claude:</strong> entra a{" "}
              <strong style={{ color: "var(--ink)" }}>Claude → Configuración → Conectores → Agregar conector personalizado</strong>,
              pega <code className="despensa-mono">{MCP_ENDPOINT_URL}</code> y pulsa <em>Conectar</em>. Ingresa tu
              clave MCP en la pantalla de autorización y ya podrás preguntarle en vivo por voz o chat.
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
