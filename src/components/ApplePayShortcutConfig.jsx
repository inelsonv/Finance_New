import React, { useEffect, useMemo, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  CreditCard,
  Fuel,
  KeyRound,
  Link2,
  Loader2,
  RefreshCw,
  Server,
  ShieldCheck,
  Smartphone,
  Trash2,
} from "lucide-react";
import Switch from "./Switch.jsx";
import { confirm } from "../lib/confirm";
import {
  enviarPruebaApplePayShortcut,
  generarTokenApplePayShortcut,
  guardarBaseApiCustomApplePay,
  guardarPreferenciasApplePay,
  leerBaseApiCustomApplePay,
  leerPreferenciasApplePay,
  obtenerEstadoApplePayShortcut,
  obtenerUrlDirectaApplePayBase,
  obtenerWebhookUrlApplePay,
  revocarTokenApplePayShortcut,
  simularPagoLocalApplePay,
} from "../lib/applePayShortcut";

function formatShortDateTime(iso) {
  if (!iso) return "";
  try {
    return new Intl.DateTimeFormat("es-DO", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 16);
  }
}

export default function ApplePayShortcutConfig({
  tarjetas = [],
  onSyncApplePay,
  onNavigate,
}) {
  const [status, setStatus] = useState(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [backendUnavailable, setBackendUnavailable] = useState(false);
  const [busyToken, setBusyToken] = useState(false);
  const [testing, setTesting] = useState(false);
  const [newlyGeneratedToken, setNewlyGeneratedToken] = useState("");
  const [copiedKey, setCopiedKey] = useState("");
  const [feedback, setFeedback] = useState(null);
  const [showGuide, setShowGuide] = useState(true);
  const [showDirectLink, setShowDirectLink] = useState(false);
  const [showServerOptions, setShowServerOptions] = useState(false);
  const [customServerInput, setCustomServerInput] = useState(() => leerBaseApiCustomApplePay());
  const [serverVersion, setServerVersion] = useState(0);
  const [prefs, setPrefs] = useState(() => leerPreferenciasApplePay());

  const webhookUrl = useMemo(() => obtenerWebhookUrlApplePay(), [serverVersion]);
  const directUrlTemplate = useMemo(() => {
    const base = obtenerUrlDirectaApplePayBase();
    return `${base}?applepay=1&monto=IMPORTE&comercio=COMERCIO&tarjeta=TARJETA`;
  }, []);

  const tarjetasActivas = useMemo(
    () => (Array.isArray(tarjetas) ? tarjetas.filter((t) => t && t.estado !== "Inactiva" && t.estado !== "Cancelada") : []),
    [tarjetas]
  );

  const cargarEstado = async () => {
    setLoadingStatus(true);
    setBackendUnavailable(false);
    try {
      const data = await obtenerEstadoApplePayShortcut();
      setStatus(data);
    } catch (err) {
      if (err?.code === "SHORTCUT_BACKEND_UNAVAILABLE") {
        setBackendUnavailable(true);
        setStatus(null);
      } else {
        setFeedback({ tipo: "error", texto: err?.message || "No se pudo consultar el estado del atajo." });
      }
    } finally {
      setLoadingStatus(false);
    }
  };

  useEffect(() => {
    cargarEstado();
  }, [serverVersion]);

  const copiarTexto = async (key, texto) => {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? "" : prev)), 1800);
    } catch {
      setFeedback({ tipo: "error", texto: "No se pudo copiar automáticamente. Selecciónalo manualmente." });
    }
  };

  const handleActualizarPrefs = (patch) => {
    const next = guardarPreferenciasApplePay({ ...prefs, ...patch });
    setPrefs(next);
  };

  const handleGuardarServidorCustom = async (e) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const saved = guardarBaseApiCustomApplePay(customServerInput);
      setCustomServerInput(saved);
      setServerVersion((v) => v + 1);
      if (!saved) {
        setFeedback({ tipo: "ok", texto: "URL de servidor eliminada. Volviendo al modo automático." });
      }
    } catch (err) {
      setFeedback({ tipo: "error", texto: err?.message || "URL inválida." });
    }
  };

  const handleGenerarToken = async () => {
    if (status?.configured) {
      const ok = await confirm(
        "Si generas una clave nueva, la clave anterior dejará de funcionar y tendrás que pegarla en tu atajo del iPhone. ¿Continuar?",
        { confirmLabel: "Generar nueva clave" }
      );
      if (!ok) return;
    }
    setBusyToken(true);
    setFeedback(null);
    try {
      const res = await generarTokenApplePayShortcut();
      setNewlyGeneratedToken(res.token || "");
      setShowGuide(true);
      await cargarEstado();
      setFeedback({
        tipo: "ok",
        texto: "Clave secreta generada. Cópiala ahora y pégala en el encabezado Authorization de tu Atajo en iPhone.",
      });
    } catch (err) {
      setFeedback({ tipo: "error", texto: err?.message || "No se pudo generar la clave del atajo." });
    } finally {
      setBusyToken(false);
    }
  };

  const handleRevocarToken = async () => {
    const ok = await confirm(
      "¿Revocar la clave actual? Tu atajo de iPhone dejará de poder enviar movimientos hasta que generes una nueva.",
      { confirmLabel: "Revocar clave", danger: true }
    );
    if (!ok) return;
    setBusyToken(true);
    setFeedback(null);
    try {
      await revocarTokenApplePayShortcut();
      setNewlyGeneratedToken("");
      await cargarEstado();
      setFeedback({ tipo: "ok", texto: "Clave revocada correctamente." });
    } catch (err) {
      setFeedback({ tipo: "error", texto: err?.message || "No se pudo revocar la clave." });
    } finally {
      setBusyToken(false);
    }
  };

  const handleProbarFlujo = async () => {
    setTesting(true);
    setFeedback(null);
    try {
      const tarjetaSel = tarjetasActivas.find((t) => t.id === prefs.tarjetaDefaultId);
      const tarjetaTexto = tarjetaSel
        ? `${tarjetaSel.nombre}${tarjetaSel.ultimos4 ? ` ${tarjetaSel.ultimos4}` : ""}`
        : "";

      if (backendUnavailable) {
        simularPagoLocalApplePay({
          monto: 1500,
          comercio: "Texaco (Prueba Apple Pay)",
          tarjeta: tarjetaTexto,
        });
        if (onSyncApplePay) {
          await onSyncApplePay({ force: true });
        }
      } else {
        await enviarPruebaApplePayShortcut({
          monto: 1500,
          comercio: "Texaco (Prueba Apple Pay)",
          tarjeta: tarjetaTexto,
        });
        if (onSyncApplePay) {
          await onSyncApplePay({ force: true });
        }
        await cargarEstado();
      }

      setFeedback({
        tipo: "ok",
        texto: prefs.autoImportar
          ? "Prueba registrada automáticamente en Movimientos (Texaco · RD$ 1,500 · Combustible)."
          : "Prueba enviada a tu bandeja de Movimientos para confirmar con 1 toque.",
      });
    } catch (err) {
      setFeedback({ tipo: "error", texto: err?.message || "No se pudo enviar la prueba." });
    } finally {
      setTesting(false);
    }
  };

  const authHeaderValue = newlyGeneratedToken
    ? `Bearer ${newlyGeneratedToken}`
    : "Bearer TU_CLAVE_AQUI";

  const isDirectMode = !loadingStatus && backendUnavailable;
  const savedCustomBase = leerBaseApiCustomApplePay();

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <p style={{ margin: 0, fontSize: 12.5, color: "var(--ink-soft)", lineHeight: 1.5 }}>
        Conecta la automatización <strong>Transacción (Wallet)</strong> de <strong>Atajos en iPhone</strong> para que cada vez que pagues con Apple Pay en una gasolinera, supermercado o comercio, el gasto se registre automáticamente en <strong>Movimientos</strong>.
      </p>

      {/* Estado de conexión */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
          flexWrap: "wrap",
          padding: "10px 12px",
          borderRadius: 10,
          background: isDirectMode ? "var(--sage-bg)" : "var(--paper)",
          border: `1px solid ${isDirectMode ? "var(--sage)" : "var(--line-soft)"}`,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
          <ShieldCheck
            size={16}
            style={{
              color: isDirectMode || status?.configured ? "var(--sage)" : "var(--ink-soft)",
              flexShrink: 0,
            }}
          />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 12.5, fontWeight: 600, color: "var(--ink)" }}>
              {loadingStatus
                ? "Verificando conexión…"
                : isDirectMode
                  ? "Modo Directo activo (Abrir URL)"
                  : status?.configured
                    ? `Atajo en segundo plano activo · Clave ••••${status.tokenHint || ""}`
                    : "Atajo en segundo plano listo para activar"}
            </div>
            {!loadingStatus && isDirectMode && (
              <div style={{ fontSize: 11, color: "var(--ink-soft)", marginTop: 2 }}>
                Listo para usar desde este enlace sin clave ni servidor externo.
              </div>
            )}
            {!loadingStatus && !backendUnavailable && status?.configured && (
              <div style={{ fontSize: 11, color: "var(--ink-soft)", marginTop: 2 }}>
                {status.totalReceived > 0
                  ? `${status.totalReceived} ${status.totalReceived === 1 ? "pago recibido" : "pagos recibidos"}${status.lastUsedAt ? ` · Último: ${formatShortDateTime(status.lastUsedAt)}` : ""}`
                  : "Listo para recibir tu primer pago de Apple Pay"}
              </div>
            )}
          </div>
        </div>

        {!isDirectMode && (
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={handleGenerarToken}
              disabled={busyToken || loadingStatus}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "7px 12px",
                fontSize: 12,
                fontWeight: 600,
                borderRadius: 8,
                border: "none",
                background: "var(--ink)",
                color: "var(--paper)",
                cursor: busyToken || loadingStatus ? "not-allowed" : "pointer",
                opacity: busyToken || loadingStatus ? 0.6 : 1,
              }}
            >
              {busyToken ? <Loader2 size={13} className="animate-spin" /> : <KeyRound size={13} />}
              {status?.configured ? "Regenerar clave" : "Generar clave"}
            </button>

            {status?.configured && (
              <button
                type="button"
                onClick={handleRevocarToken}
                disabled={busyToken}
                title="Revocar clave actual"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                  padding: "7px 10px",
                  fontSize: 12,
                  fontWeight: 600,
                  borderRadius: 8,
                  border: "1px solid var(--line)",
                  background: "var(--card)",
                  color: "var(--stamp)",
                  cursor: busyToken ? "not-allowed" : "pointer",
                }}
              >
                <Trash2 size={13} />
                Revocar
              </button>
            )}
          </div>
        )}
      </div>

      {/* Clave recién generada (modo servidor) */}
      {!isDirectMode && newlyGeneratedToken && (
        <div
          style={{
            padding: "11px 12px",
            borderRadius: 10,
            background: "var(--sage-bg)",
            border: "1px solid var(--sage)",
            display: "flex",
            flexDirection: "column",
            gap: 8,
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 700, color: "var(--sage)" }}>
            Tu clave secreta (guárdala en tu iPhone; por seguridad no volverá a mostrarse completa)
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <code
              className="despensa-mono"
              style={{
                flex: 1,
                fontSize: 11.5,
                padding: "7px 9px",
                borderRadius: 7,
                background: "var(--card)",
                border: "1px solid var(--line)",
                color: "var(--ink)",
                wordBreak: "break-all",
              }}
            >
              {newlyGeneratedToken}
            </code>
            <button
              type="button"
              onClick={() => copiarTexto("token", newlyGeneratedToken)}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
                padding: "7px 11px",
                fontSize: 11.5,
                fontWeight: 600,
                borderRadius: 7,
                border: "none",
                background: "var(--sage)",
                color: "#fff",
                cursor: "pointer",
                whiteSpace: "nowrap",
              }}
            >
              {copiedKey === "token" ? <Check size={13} /> : <Copy size={13} />}
              {copiedKey === "token" ? "Copiada" : "Copiar"}
            </button>
          </div>
        </div>
      )}

      {/* Preferencias de registro (aplican a ambos modos) */}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 10,
          padding: "10px 12px",
          borderRadius: 10,
          background: "var(--paper)",
          border: "1px solid var(--line-soft)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
          <div>
            <div style={{ fontSize: 12.5, fontWeight: 600, color: "var(--ink)" }}>
              Registrar automáticamente al sincronizar
            </div>
            <div style={{ fontSize: 11, color: "var(--ink-soft)", marginTop: 2 }}>
              {prefs.autoImportar
                ? "Se agrega directo a Movimientos detectando categoría (ej. Combustible) y tarjeta."
                : "Queda en una bandeja rápida dentro de Movimientos para confirmar con 1 toque."}
            </div>
          </div>
          <Switch
            checked={prefs.autoImportar}
            onChange={(val) => handleActualizarPrefs({ autoImportar: val })}
            ariaLabel="Registrar automáticamente pagos de Apple Pay"
          />
        </div>

        {tarjetasActivas.length > 0 && (
          <div style={{ borderTop: "1px solid var(--line-soft)", paddingTop: 10 }}>
            <label
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                fontSize: 11.5,
                fontWeight: 600,
                color: "var(--ink-soft)",
                marginBottom: 5,
              }}
            >
              <CreditCard size={13} />
              Tarjeta predeterminada si Apple Pay no envía los últimos 4 dígitos
            </label>
            <select
              value={prefs.tarjetaDefaultId}
              onChange={(e) => handleActualizarPrefs({ tarjetaDefaultId: e.target.value })}
              style={{
                width: "100%",
                padding: "8px 10px",
                fontSize: 12.5,
                borderRadius: 8,
                border: "1px solid var(--line)",
                background: "var(--card)",
                color: "var(--ink)",
              }}
            >
              <option value="">Detectar automáticamente (o registrar como Débito)</option>
              {tarjetasActivas.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.nombre}
                  {t.ultimos4 ? ` ····${t.ultimos4}` : ""}
                  {t.entidadName ? ` · ${t.entidadName}` : ""}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* MODO DIRECTO (enlaces estáticos como GitHub Pages / Firebase Hosting) */}
      {isDirectMode ? (
        <>
          <div
            style={{
              padding: "11px 12px",
              borderRadius: 10,
              background: "var(--paper)",
              border: "1px solid var(--line-soft)",
              display: "flex",
              flexDirection: "column",
              gap: 9,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 700, color: "var(--ink)" }}>
              <Link2 size={14} style={{ color: "var(--sage)" }} />
              Enlace para tu Atajo en iPhone (acción «Abrir URL»)
            </div>

            <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
              <code
                className="despensa-mono"
                style={{
                  flex: 1,
                  fontSize: 11,
                  padding: "7px 9px",
                  borderRadius: 7,
                  background: "var(--card)",
                  border: "1px solid var(--line)",
                  color: "var(--ink)",
                  overflowX: "auto",
                  whiteSpace: "nowrap",
                }}
              >
                {directUrlTemplate}
              </code>
              <button
                type="button"
                onClick={() => copiarTexto("direct", directUrlTemplate)}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 4,
                  padding: "7px 11px",
                  fontSize: 11.5,
                  fontWeight: 600,
                  borderRadius: 7,
                  border: "none",
                  background: "var(--ink)",
                  color: "var(--paper)",
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                }}
              >
                {copiedKey === "direct" ? <Check size={13} /> : <Copy size={13} />}
                {copiedKey === "direct" ? "Copiado" : "Copiar"}
              </button>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "95px 1fr",
                gap: "5px 10px",
                fontSize: 11.5,
                padding: "8px 10px",
                borderRadius: 7,
                background: "var(--card)",
                border: "1px solid var(--line)",
              }}
            >
              <code className="despensa-mono" style={{ fontWeight: 700, color: "var(--ink)" }}>IMPORTE</code>
              <span style={{ color: "var(--ink-soft)" }}>Reemplázalo por la variable <strong>Importe</strong> de la transacción</span>
              <code className="despensa-mono" style={{ fontWeight: 700, color: "var(--ink)" }}>COMERCIO</code>
              <span style={{ color: "var(--ink-soft)" }}>Reemplázalo por la variable <strong>Comercio</strong> (ej. Texaco, Bravo)</span>
              <code className="despensa-mono" style={{ fontWeight: 700, color: "var(--ink)" }}>TARJETA</code>
              <span style={{ color: "var(--ink-soft)" }}>Reemplázalo por la variable <strong>Tarjeta o pase</strong></span>
            </div>
          </div>

          {/* Guía paso a paso para Modo Directo */}
          <div
            style={{
              borderRadius: 10,
              border: "1px solid var(--line-soft)",
              background: "var(--paper)",
              overflow: "hidden",
            }}
          >
            <button
              type="button"
              onClick={() => setShowGuide((s) => !s)}
              style={{
                width: "100%",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "10px 12px",
                background: "transparent",
                border: "none",
                color: "var(--ink)",
                fontSize: 12.5,
                fontWeight: 600,
                cursor: "pointer",
                textAlign: "left",
              }}
            >
              <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                <Smartphone size={14} style={{ color: "var(--sage)" }} />
                Cómo crear la automatización en tu iPhone (1 minuto)
              </span>
              {showGuide ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
            </button>

            {showGuide && (
              <ol
                style={{
                  margin: 0,
                  padding: "0 14px 12px 28px",
                  fontSize: 12,
                  color: "var(--ink-soft)",
                  lineHeight: 1.55,
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                }}
              >
                <li>
                  Abre la app <strong>Atajos (Shortcuts)</strong> en tu iPhone → toca <strong>Automatización</strong> (abajo) → toca <strong>+</strong>.
                </li>
                <li>
                  Elige <strong>Transacción</strong> (Wallet / Apple Pay), selecciona las tarjetas que usas, marca <strong>Ejecutar de inmediato</strong> y toca <strong>Siguiente</strong> → <strong>Nueva automatización vacía</strong>.
                </li>
                <li>
                  Agrega la acción <strong>URL</strong>, pega el enlace copiado arriba y sustituye <code className="despensa-mono">IMPORTE</code>, <code className="despensa-mono">COMERCIO</code> y <code className="despensa-mono">TARJETA</code> tocando cada palabra y eligiendo la variable correspondiente de <em>Entrada de atajo</em>.
                </li>
                <li>
                  Agrega la acción <strong>Abrir URL</strong> debajo (tomará automáticamente la URL del paso anterior) y guarda. ¡Listo! Cada pago abrirá brevemente Smart Finance y se registrará en <strong>Movimientos</strong>.
                </li>
              </ol>
            )}
          </div>
        </>
      ) : (
        <>
          {/* Datos listos para copiar en Atajos (Modo Webhook POST con servidor) */}
          <div
            style={{
              padding: "11px 12px",
              borderRadius: 10,
              background: "var(--paper)",
              border: "1px solid var(--line-soft)",
              display: "flex",
              flexDirection: "column",
              gap: 9,
            }}
          >
            <div style={{ fontSize: 12, fontWeight: 700, color: "var(--ink)" }}>
              Datos para tu Atajo en iPhone (envío silencioso en segundo plano)
            </div>

            <div>
              <div style={{ fontSize: 11, color: "var(--ink-soft)", marginBottom: 4 }}>
                1. URL del endpoint (Método: <strong>POST</strong>)
              </div>
              <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                <code
                  className="despensa-mono"
                  style={{
                    flex: 1,
                    fontSize: 11,
                    padding: "7px 9px",
                    borderRadius: 7,
                    background: "var(--card)",
                    border: "1px solid var(--line)",
                    color: "var(--ink)",
                    overflowX: "auto",
                    whiteSpace: "nowrap",
                  }}
                >
                  {webhookUrl}
                </code>
                <button
                  type="button"
                  onClick={() => copiarTexto("url", webhookUrl)}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                    padding: "7px 10px",
                    fontSize: 11.5,
                    fontWeight: 600,
                    borderRadius: 7,
                    border: "1px solid var(--line)",
                    background: "var(--card)",
                    color: "var(--ink)",
                    cursor: "pointer",
                    whiteSpace: "nowrap",
                  }}
                >
                  {copiedKey === "url" ? <Check size={13} /> : <Copy size={13} />}
                  {copiedKey === "url" ? "Copiado" : "Copiar"}
                </button>
              </div>
            </div>

            <div>
              <div style={{ fontSize: 11, color: "var(--ink-soft)", marginBottom: 4 }}>
                2. Encabezado (Header): <code className="despensa-mono">Authorization</code>
              </div>
              <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                <code
                  className="despensa-mono"
                  style={{
                    flex: 1,
                    fontSize: 11,
                    padding: "7px 9px",
                    borderRadius: 7,
                    background: "var(--card)",
                    border: "1px solid var(--line)",
                    color: newlyGeneratedToken ? "var(--ink)" : "var(--ink-soft)",
                    overflowX: "auto",
                    whiteSpace: "nowrap",
                  }}
                >
                  {authHeaderValue}
                </code>
                <button
                  type="button"
                  onClick={() => copiarTexto("auth", authHeaderValue)}
                  disabled={!newlyGeneratedToken}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                    padding: "7px 10px",
                    fontSize: 11.5,
                    fontWeight: 600,
                    borderRadius: 7,
                    border: "1px solid var(--line)",
                    background: "var(--card)",
                    color: "var(--ink)",
                    cursor: newlyGeneratedToken ? "pointer" : "not-allowed",
                    opacity: newlyGeneratedToken ? 1 : 0.55,
                    whiteSpace: "nowrap",
                  }}
                >
                  {copiedKey === "auth" ? <Check size={13} /> : <Copy size={13} />}
                  {copiedKey === "auth" ? "Copiado" : "Copiar"}
                </button>
              </div>
            </div>

            <div>
              <div style={{ fontSize: 11, color: "var(--ink-soft)", marginBottom: 5 }}>
                3. Cuerpo de solicitud (<strong>JSON</strong>) — 3 campos de texto:
              </div>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "110px 1fr",
                  gap: "5px 10px",
                  fontSize: 11.5,
                  padding: "8px 10px",
                  borderRadius: 7,
                  background: "var(--card)",
                  border: "1px solid var(--line)",
                }}
              >
                <code className="despensa-mono" style={{ fontWeight: 700, color: "var(--ink)" }}>monto</code>
                <span style={{ color: "var(--ink-soft)" }}>Variable <strong>Importe</strong> de la transacción</span>
                <code className="despensa-mono" style={{ fontWeight: 700, color: "var(--ink)" }}>comercio</code>
                <span style={{ color: "var(--ink-soft)" }}>Variable <strong>Comercio</strong> (ej. Texaco, Shell, Bravo)</span>
                <code className="despensa-mono" style={{ fontWeight: 700, color: "var(--ink)" }}>tarjeta</code>
                <span style={{ color: "var(--ink-soft)" }}>Variable <strong>Tarjeta o pase</strong></span>
              </div>
            </div>
          </div>

          {/* Guía paso a paso (Modo Webhook POST) */}
          <div
            style={{
              borderRadius: 10,
              border: "1px solid var(--line-soft)",
              background: "var(--paper)",
              overflow: "hidden",
            }}
          >
            <button
              type="button"
              onClick={() => setShowGuide((s) => !s)}
              style={{
                width: "100%",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "10px 12px",
                background: "transparent",
                border: "none",
                color: "var(--ink)",
                fontSize: 12.5,
                fontWeight: 600,
                cursor: "pointer",
                textAlign: "left",
              }}
            >
              <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                <Smartphone size={14} style={{ color: "var(--sage)" }} />
                Cómo crear la automatización en tu iPhone (2 minutos)
              </span>
              {showGuide ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
            </button>

            {showGuide && (
              <ol
                style={{
                  margin: 0,
                  padding: "0 14px 12px 28px",
                  fontSize: 12,
                  color: "var(--ink-soft)",
                  lineHeight: 1.55,
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                }}
              >
                <li>
                  Abre la app <strong>Atajos (Shortcuts)</strong> en tu iPhone → toca <strong>Automatización</strong> (abajo) → toca <strong>+</strong>.
                </li>
                <li>
                  Busca y elige <strong>Transacción</strong> (Wallet / Apple Pay). Selecciona las tarjetas que usas, marca <strong>Ejecutar de inmediato</strong> y toca <strong>Siguiente</strong> → <strong>Nueva automatización vacía</strong>.
                </li>
                <li>
                  Agrega la acción <strong>Obtener contenido de URL</strong> y pega la URL de arriba.
                </li>
                <li>
                  Toca la flecha de la acción para desplegar opciones: cambia Método a <strong>POST</strong>, en <strong>Encabezados</strong> agrega <code className="despensa-mono">Authorization</code> con el valor <code className="despensa-mono">Bearer TU_CLAVE</code>, y en <strong>Cuerpo de la solicitud</strong> elige <strong>JSON</strong> con los campos <code className="despensa-mono">monto</code>, <code className="despensa-mono">comercio</code> y <code className="despensa-mono">tarjeta</code> (tocando cada valor para elegir la variable de <em>Entrada de atajo</em>).
                </li>
                <li>
                  Listo: la próxima vez que pagues con Apple Pay en una gasolinera, el gasto se enviará solo y se clasificará automáticamente en <strong>Combustible</strong> dentro de tus Movimientos.
                </li>
              </ol>
            )}
          </div>
        </>
      )}

      {/* Botón de prueba en vivo y sincronización (funciona en ambos modos) */}
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <button
          type="button"
          onClick={handleProbarFlujo}
          disabled={testing || loadingStatus}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            padding: "8px 13px",
            fontSize: 12,
            fontWeight: 600,
            borderRadius: 8,
            border: "1px solid var(--sage)",
            background: "var(--sage-bg)",
            color: "var(--sage)",
            cursor: testing ? "wait" : "pointer",
          }}
        >
          {testing ? <Loader2 size={13} className="animate-spin" /> : <Fuel size={13} />}
          {testing ? "Registrando prueba…" : "Simular pago en gasolinera (RD$ 1,500)"}
        </button>

        {onSyncApplePay && !isDirectMode && (
          <button
            type="button"
            onClick={() => onSyncApplePay({ force: true }).then(() => cargarEstado())}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
              padding: "8px 11px",
              fontSize: 12,
              fontWeight: 600,
              borderRadius: 8,
              border: "1px solid var(--line)",
              background: "var(--card)",
              color: "var(--ink-soft)",
              cursor: "pointer",
            }}
          >
            <RefreshCw size={13} />
            Sincronizar ahora
          </button>
        )}
      </div>

      {/* Opción secundaria: conectar servidor (si está en modo directo) o ver Abrir URL (si está en modo servidor) */}
      {isDirectMode ? (
        <div>
          <button
            type="button"
            onClick={() => setShowServerOptions((v) => !v)}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
              background: "transparent",
              border: "none",
              padding: 0,
              fontSize: 11.5,
              fontWeight: 600,
              color: "var(--ink-soft)",
              cursor: "pointer",
              textDecoration: "underline",
            }}
          >
            <Server size={12} />
            {showServerOptions
              ? "Ocultar opciones de servidor en segundo plano"
              : "¿Prefieres envío silencioso (Webhook POST)? Conectar servidor"}
          </button>

          {showServerOptions && (
            <form
              onSubmit={handleGuardarServidorCustom}
              style={{
                marginTop: 8,
                padding: "10px 12px",
                borderRadius: 9,
                background: "var(--paper)",
                border: "1px solid var(--line-soft)",
                fontSize: 11.5,
                color: "var(--ink-soft)",
                lineHeight: 1.5,
                display: "flex",
                flexDirection: "column",
                gap: 8,
              }}
            >
              <span>
                Este enlace es estático y no incluye el servidor de webhooks. Si tienes un servidor de Smart Finance publicado, pega su URL aquí para activar el envío en segundo plano (sin abrir la app).
              </span>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <input
                  type="url"
                  value={customServerInput}
                  onChange={(e) => setCustomServerInput(e.target.value)}
                  placeholder="https://tu-servidor-smart-finance.run.app"
                  style={{
                    flex: "1 1 200px",
                    padding: "7px 9px",
                    fontSize: 11.5,
                    borderRadius: 7,
                    border: "1px solid var(--line)",
                    background: "var(--card)",
                    color: "var(--ink)",
                  }}
                />
                <button
                  type="submit"
                  style={{
                    padding: "7px 11px",
                    fontSize: 11.5,
                    fontWeight: 600,
                    borderRadius: 7,
                    border: "none",
                    background: "var(--ink)",
                    color: "var(--paper)",
                    cursor: "pointer",
                  }}
                >
                  Conectar
                </button>
                <button
                  type="button"
                  onClick={cargarEstado}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                    padding: "7px 10px",
                    fontSize: 11.5,
                    fontWeight: 600,
                    borderRadius: 7,
                    border: "1px solid var(--line)",
                    background: "var(--card)",
                    color: "var(--ink-soft)",
                    cursor: "pointer",
                  }}
                >
                  <RefreshCw size={12} />
                  Reintentar
                </button>
              </div>
            </form>
          )}
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={() => setShowDirectLink((v) => !v)}
              style={{
                background: "transparent",
                border: "none",
                padding: 0,
                fontSize: 11.5,
                fontWeight: 600,
                color: "var(--ink-soft)",
                cursor: "pointer",
                textDecoration: "underline",
              }}
            >
              {showDirectLink ? "Ocultar modo alternativo (Abrir URL)" : "¿Prefieres no usar clave? Ver modo alternativo (Abrir URL)"}
            </button>

            {savedCustomBase && (
              <button
                type="button"
                onClick={() => {
                  guardarBaseApiCustomApplePay("");
                  setCustomServerInput("");
                  setServerVersion((v) => v + 1);
                }}
                style={{
                  background: "transparent",
                  border: "none",
                  padding: 0,
                  fontSize: 11.5,
                  fontWeight: 600,
                  color: "var(--stamp)",
                  cursor: "pointer",
                  textDecoration: "underline",
                }}
              >
                Desconectar servidor externo
              </button>
            )}
          </div>

          {showDirectLink && (
            <div
              style={{
                marginTop: 4,
                padding: "10px 12px",
                borderRadius: 9,
                background: "var(--paper)",
                border: "1px solid var(--line-soft)",
                fontSize: 11.5,
                color: "var(--ink-soft)",
                lineHeight: 1.5,
                display: "flex",
                flexDirection: "column",
                gap: 6,
              }}
            >
              <span>
                Si prefieres no usar clave ni servidor, en tu Atajo usa la acción <strong>Abrir URL</strong> con este enlace (sustituyendo las palabras en mayúsculas por las variables de Transacción):
              </span>
              <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                <code
                  className="despensa-mono"
                  style={{
                    flex: 1,
                    fontSize: 10.5,
                    padding: "6px 8px",
                    borderRadius: 6,
                    background: "var(--card)",
                    border: "1px solid var(--line)",
                    color: "var(--ink)",
                    overflowX: "auto",
                    whiteSpace: "nowrap",
                  }}
                >
                  {directUrlTemplate}
                </code>
                <button
                  type="button"
                  onClick={() => copiarTexto("direct", directUrlTemplate)}
                  style={{
                    padding: "6px 9px",
                    fontSize: 11,
                    fontWeight: 600,
                    borderRadius: 6,
                    border: "1px solid var(--line)",
                    background: "var(--card)",
                    color: "var(--ink)",
                    cursor: "pointer",
                    whiteSpace: "nowrap",
                  }}
                >
                  {copiedKey === "direct" ? "Copiado" : "Copiar"}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {feedback && (
        <div
          style={{
            padding: "9px 11px",
            borderRadius: 8,
            fontSize: 12,
            lineHeight: 1.45,
            background: feedback.tipo === "error" ? "var(--stamp-bg, rgba(239,68,68,0.1))" : "var(--sage-bg)",
            color: feedback.tipo === "error" ? "var(--stamp)" : "var(--sage)",
            border: `1px solid ${feedback.tipo === "error" ? "var(--stamp)" : "var(--sage)"}`,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
            flexWrap: "wrap",
          }}
        >
          <span>{feedback.texto}</span>
          {feedback.tipo === "ok" && onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate("movimientos")}
              style={{
                background: "transparent",
                border: "none",
                padding: 0,
                fontSize: 12,
                fontWeight: 700,
                color: "inherit",
                textDecoration: "underline",
                cursor: "pointer",
              }}
            >
              Ver en Movimientos
            </button>
          )}
        </div>
      )}
    </div>
  );
}
