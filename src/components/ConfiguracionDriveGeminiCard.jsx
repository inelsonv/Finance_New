import React, { useEffect, useMemo, useState } from "react";
import {
  Check,
  Clock,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  RefreshCw,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  LogOut,
} from "lucide-react";
import {
  watchDriveGeminiSyncConfig,
  saveDriveGeminiSyncConfig,
} from "../lib/db";
import {
  DRIVE_GEMINI_SYNC_DEFAULT,
  normalizarDriveGeminiSyncConfig,
  extraerFileIdDeUrlDrive,
  construirResumenFinancieroParaGemini,
  sincronizarResumenConGoogleDrive,
} from "../lib/driveGeminiSync";
import {
  getCachedDriveAccessToken,
  getOrRequestDriveAccessToken,
  clearCachedDriveAccessToken,
} from "../firebase";
import { confirm } from "../lib/confirm";

const HORAS_OPCIONES = Array.from({ length: 24 }, (_, h) => {
  const hh = String(h).padStart(2, "0");
  const ampm = h === 0 ? "12:00 AM" : h < 12 ? `${h}:00 AM` : h === 12 ? "12:00 PM" : `${h - 12}:00 PM`;
  return { value: `${hh}:00`, label: `${ampm} (${hh}:00)` };
});

const SECCIONES_LABELS = [
  { key: "cuentas", label: "Cuentas y saldos" },
  { key: "tarjetas", label: "Tarjetas, cortes y pagos" },
  { key: "combustible", label: "Plan semanal de combustible" },
  { key: "serviciosYContratos", label: "Servicios, contratos y membresías" },
  { key: "prestamos", label: "Préstamos activos" },
  { key: "segurosYActivos", label: "Seguros y activos" },
  { key: "movimientosRecientes", label: "Últimos 15 movimientos" },
];

function GoogleLogoSvg() {
  return (
    <svg width="16" height="16" viewBox="0 0 48 48" aria-hidden="true" style={{ display: "block", flexShrink: 0 }}>
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

function formatFechaSync(val) {
  if (!val) return "Nunca";
  try {
    const d = typeof val?.toDate === "function" ? val.toDate() : new Date(val);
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

export default function ConfiguracionDriveGeminiCard({
  cuentas = [],
  tarjetas = [],
  movimientos = [],
  prestamos = [],
  contratos = [],
  membresias = [],
  seguros = [],
  activos = [],
  fuentesIngreso = [],
  planCombustible = null,
  diasCobro = [15, 30],
}) {
  const [savedCfg, setSavedCfg] = useState(DRIVE_GEMINI_SYNC_DEFAULT);
  const [draft, setDraft] = useState(DRIVE_GEMINI_SYNC_DEFAULT);
  const [conectadoDrive, setConectadoDrive] = useState(() => Boolean(getCachedDriveAccessToken()));
  const [conectando, setConectando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [guardadoOk, setGuardadoOk] = useState(false);
  const [sincronizando, setSincronizando] = useState(false);
  const [mensajeOk, setMensajeOk] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [errorEnableUrl, setErrorEnableUrl] = useState("");
  const [mostrarPreview, setMostrarPreview] = useState(false);
  const [mostrarGuiaJob, setMostrarGuiaJob] = useState(false);

  useEffect(() => {
    const unsub = watchDriveGeminiSyncConfig(
      (raw) => {
        const norm = normalizarDriveGeminiSyncConfig(raw);
        setSavedCfg(norm);
        setDraft(norm);
      },
      () => {}
    );
    return () => unsub();
  }, []);

  const previewTexto = useMemo(() => {
    if (!mostrarPreview) return "";
    return construirResumenFinancieroParaGemini({
      config: draft,
      cuentas,
      tarjetas,
      movimientos,
      prestamos,
      contratos,
      membresias,
      seguros,
      activos,
      planCombustible,
      diasCobro,
      fuentesIngreso,
    });
  }, [
    mostrarPreview,
    draft,
    cuentas,
    tarjetas,
    movimientos,
    prestamos,
    contratos,
    membresias,
    seguros,
    activos,
    planCombustible,
    diasCobro,
    fuentesIngreso,
  ]);

  const handleToggleActivo = async () => {
    const nuevo = !draft.activo;
    setDraft((prev) => ({ ...prev, activo: nuevo }));
    setGuardando(true);
    setErrorMsg("");
    try {
      await saveDriveGeminiSyncConfig({
        ...draft,
        activo: nuevo,
        fileId: extraerFileIdDeUrlDrive(draft.fileId),
      });
    } catch (err) {
      setErrorMsg(err?.message || "No se pudo actualizar el estado.");
    } finally {
      setGuardando(false);
    }
  };

  const handleGuardarConfig = async () => {
    setGuardando(true);
    setErrorMsg("");
    setMensajeOk("");
    try {
      const fileIdLimpio = extraerFileIdDeUrlDrive(draft.fileId);
      const payload = {
        activo: Boolean(draft.activo),
        hora: draft.hora || "05:00",
        zonaHoraria: "America/Santo_Domingo",
        nombreDocumento: (draft.nombreDocumento || "").trim() || DRIVE_GEMINI_SYNC_DEFAULT.nombreDocumento,
        fileId: fileIdLimpio,
        fileUrl: fileIdLimpio
          ? draft.fileUrl && draft.fileUrl.includes(fileIdLimpio)
            ? draft.fileUrl
            : `https://docs.google.com/document/d/${fileIdLimpio}/edit`
          : "",
        secciones: { ...DRIVE_GEMINI_SYNC_DEFAULT.secciones, ...(draft.secciones || {}) },
      };
      await saveDriveGeminiSyncConfig(payload);
      setGuardadoOk(true);
      setTimeout(() => setGuardadoOk(false), 2200);
    } catch (err) {
      setErrorMsg(err?.message || "No se pudo guardar la configuración.");
    } finally {
      setGuardando(false);
    }
  };

  const handleConectarDrive = async () => {
    setConectando(true);
    setErrorMsg("");
    setErrorEnableUrl("");
    setMensajeOk("");
    try {
      const token = await getOrRequestDriveAccessToken(true);
      if (token) {
        setConectadoDrive(true);
        setMensajeOk("Google Drive conectado. Ya puedes sincronizar tu documento de resumen.");
      }
    } catch (err) {
      const code = err?.code || "";
      if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
        setErrorMsg("Cancelaste la ventana de conexión con Google Drive.");
      } else {
        setErrorMsg(err?.message || "No se pudo conectar Google Drive.");
      }
    } finally {
      setConectando(false);
    }
  };

  const handleDesconectarDrive = () => {
    clearCachedDriveAccessToken();
    setConectadoDrive(false);
    setMensajeOk("");
  };

  const handleSincronizarAhora = async () => {
    setErrorMsg("");
    setErrorEnableUrl("");
    setMensajeOk("");

    const nombreDoc = (draft.nombreDocumento || "").trim() || DRIVE_GEMINI_SYNC_DEFAULT.nombreDocumento;
    const fileIdLimpio = extraerFileIdDeUrlDrive(draft.fileId);

    // Confirmación explícita obligatoria antes de crear o sobrescribir el documento en Google Drive
    const confirmado = await confirm(
      fileIdLimpio
        ? `¿Actualizar el contenido de "${nombreDoc}" en Google Drive? Esto sobrescribirá el resumen anterior con tus datos financieros actuales.`
        : `¿Crear el documento "${nombreDoc}" en tu Google Drive con tu resumen financiero actual?`,
      {
        title: "Confirmar sincronización con Google Drive",
        confirmLabel: fileIdLimpio ? "Sobrescribir documento" : "Crear y sincronizar",
        cancelLabel: "Cancelar",
        danger: false,
      }
    );
    if (!confirmado) return;

    setSincronizando(true);
    try {
      let token = getCachedDriveAccessToken();
      if (!token) {
        token = await getOrRequestDriveAccessToken(false);
        setConectadoDrive(Boolean(token));
      }

      const contenidoTexto = construirResumenFinancieroParaGemini({
        config: draft,
        cuentas,
        tarjetas,
        movimientos,
        prestamos,
        contratos,
        membresias,
        seguros,
        activos,
        planCombustible,
        diasCobro,
        fuentesIngreso,
      });

      const res = await sincronizarResumenConGoogleDrive({
        accessToken: token,
        fileId: fileIdLimpio,
        nombreDocumento: nombreDoc,
        contenidoTexto,
      });

      await saveDriveGeminiSyncConfig({
        activo: Boolean(draft.activo),
        hora: draft.hora || "05:00",
        zonaHoraria: "America/Santo_Domingo",
        nombreDocumento: res.name || nombreDoc,
        fileId: res.id,
        fileUrl: res.webViewLink,
        secciones: { ...DRIVE_GEMINI_SYNC_DEFAULT.secciones, ...(draft.secciones || {}) },
        ultimaSincronizacion: new Date().toISOString(),
        ultimoOrigen: "manual",
        ultimoEstado: "ok",
        ultimoError: null,
      });

      setMensajeOk(
        res.creado
          ? `Documento "${res.name}" creado y sincronizado en Google Drive.`
          : `Documento "${res.name}" actualizado en Google Drive.`
      );
    } catch (err) {
      if (err?.status === 401) {
        setConectadoDrive(false);
      }
      setErrorMsg(err?.message || "No se pudo sincronizar con Google Drive.");
      setErrorEnableUrl(err?.enableUrl || "");
    } finally {
      setSincronizando(false);
    }
  };

  const toggleSeccion = (key) => {
    setDraft((prev) => ({
      ...prev,
      secciones: {
        ...(prev.secciones || {}),
        [key]: !prev.secciones?.[key],
      },
    }));
  };

  const origenLabel =
    savedCfg.ultimoOrigen === "programado_cloud_function"
      ? "Automático (Cloud Function)"
      : savedCfg.ultimoOrigen === "apps_script"
        ? "Automático (Apps Script)"
        : savedCfg.ultimoOrigen === "manual"
          ? "Manual desde la app"
          : "—";

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ fontSize: 12.5, color: "var(--ink-soft)", lineHeight: 1.5 }}>
        Mantiene un documento de resumen financiero actualizado en tu Google Drive (por defecto a las{" "}
        <strong style={{ color: "var(--ink)" }}>5:00 AM hora RD</strong>, editable aquí) para que puedas
        consultarlo por voz o texto directamente desde la app oficial de <strong>Gemini</strong> sin tener
        que abrir SmartFinance.
      </div>

      {/* Interruptor principal */}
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
          <div style={{ fontSize: 13, fontWeight: 600, color: "var(--ink)" }}>
            Activar sincronización diaria programada
          </div>
          <div style={{ fontSize: 11.5, color: "var(--ink-soft)", marginTop: 2 }}>
            {draft.activo
              ? `Programada todos los días a las ${draft.hora} (República Dominicana)`
              : "Pausada — el job automático no sobrescribirá tu documento"}
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={draft.activo}
          disabled={guardando}
          onClick={handleToggleActivo}
          style={{
            width: 44,
            height: 24,
            borderRadius: 999,
            border: "none",
            background: draft.activo ? "var(--sage)" : "var(--line)",
            position: "relative",
            cursor: guardando ? "wait" : "pointer",
            transition: "background 0.15s ease",
            flexShrink: 0,
            padding: 0,
            color: "#ffffff",
          }}
        >
          <span
            style={{
              position: "absolute",
              top: 3,
              left: draft.activo ? 23 : 3,
              width: 18,
              height: 18,
              borderRadius: "50%",
              background: "#ffffff",
              transition: "left 0.15s ease",
            }}
          />
        </button>
      </div>

      {/* Hora editable y nombre del documento */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
          gap: 10,
        }}
      >
        <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 11.5, color: "var(--ink-soft)" }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
            <Clock size={12} /> Hora diaria de sincronización (RD)
          </span>
          <select
            value={draft.hora}
            onChange={(e) => setDraft({ ...draft, hora: e.target.value })}
            style={{
              padding: "8px 10px",
              borderRadius: 8,
              border: "1px solid var(--line)",
              background: "var(--paper)",
              color: "var(--ink)",
              fontSize: 13,
              fontWeight: 600,
            }}
          >
            {HORAS_OPCIONES.map((op) => (
              <option key={op.value} value={op.value}>
                {op.label}
              </option>
            ))}
          </select>
        </label>

        <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 11.5, color: "var(--ink-soft)" }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
            <FileText size={12} /> Nombre del documento en Drive
          </span>
          <input
            type="text"
            value={draft.nombreDocumento}
            onChange={(e) => setDraft({ ...draft, nombreDocumento: e.target.value })}
            placeholder="SmartFinance - Resumen Financiero"
            style={{
              padding: "8px 10px",
              borderRadius: 8,
              border: "1px solid var(--line)",
              background: "var(--paper)",
              color: "var(--ink)",
              fontSize: 13,
            }}
          />
        </label>
      </div>

      {/* ID o enlace opcional del Google Doc */}
      <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 11.5, color: "var(--ink-soft)" }}>
        <span>ID o enlace de Google Doc (opcional — se genera automáticamente al sincronizar la primera vez)</span>
        <input
          type="text"
          value={draft.fileId}
          onChange={(e) => setDraft({ ...draft, fileId: e.target.value })}
          placeholder="Pega el enlace de Google Docs o déjalo vacío para crearlo automáticamente"
          className="despensa-mono"
          style={{
            padding: "8px 10px",
            borderRadius: 8,
            border: "1px solid var(--line)",
            background: "var(--paper)",
            color: "var(--ink)",
            fontSize: 12,
          }}
        />
      </label>

      {/* Secciones incluidas */}
      <div>
        <div style={{ fontSize: 11.5, color: "var(--ink-soft)", marginBottom: 6 }}>
          Información que se incluirá en el resumen para Gemini:
        </div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
            gap: 6,
          }}
        >
          {SECCIONES_LABELS.map((sec) => (
            <label
              key={sec.key}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 7,
                fontSize: 12,
                color: "var(--ink)",
                cursor: "pointer",
                padding: "4px 2px",
              }}
            >
              <input
                type="checkbox"
                checked={Boolean(draft.secciones?.[sec.key])}
                onChange={() => toggleSeccion(sec.key)}
              />
              <span>{sec.label}</span>
            </label>
          ))}
        </div>
      </div>

      {/* Botones de acción: Guardar + Conectar Google Drive / Sincronizar ahora */}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <button
          type="button"
          onClick={handleGuardarConfig}
          disabled={guardando}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            padding: "8px 14px",
            borderRadius: 8,
            border: "none",
            background: "var(--sage)",
            color: "#ffffff",
            fontSize: 12.5,
            fontWeight: 700,
            cursor: guardando ? "wait" : "pointer",
            whiteSpace: "nowrap",
          }}
        >
          <Check size={14} />
          {guardadoOk ? "Guardado" : guardando ? "Guardando…" : "Guardar configuración"}
        </button>

        {!conectadoDrive ? (
          <button
            type="button"
            onClick={handleConectarDrive}
            disabled={conectando}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              padding: "8px 14px",
              borderRadius: 8,
              border: "1px solid #dadce0",
              background: "#ffffff",
              color: "#1f1f1f",
              fontSize: 12.5,
              fontWeight: 600,
              cursor: conectando ? "wait" : "pointer",
              whiteSpace: "nowrap",
            }}
          >
            <GoogleLogoSvg />
            {conectando ? "Conectando…" : "Conectar Google Drive"}
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={handleSincronizarAhora}
              disabled={sincronizando}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "8px 14px",
                borderRadius: 8,
                border: "none",
                background: "var(--blue)",
                color: "#ffffff",
                fontSize: 12.5,
                fontWeight: 600,
                cursor: sincronizando ? "wait" : "pointer",
                whiteSpace: "nowrap",
              }}
            >
              <RefreshCw size={14} />
              {sincronizando ? "Sincronizando…" : "Sincronizar ahora a Drive"}
            </button>
            <button
              type="button"
              onClick={handleDesconectarDrive}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
                padding: "8px 10px",
                borderRadius: 8,
                border: "1px solid var(--line)",
                background: "var(--paper)",
                color: "var(--ink-soft)",
                fontSize: 12,
                fontWeight: 500,
                cursor: "pointer",
                whiteSpace: "nowrap",
              }}
            >
              <LogOut size={13} />
              Desconectar
            </button>
          </>
        )}

        <button
          type="button"
          onClick={() => setMostrarPreview((v) => !v)}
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
          {mostrarPreview ? <EyeOff size={13} /> : <Eye size={13} />}
          {mostrarPreview ? "Ocultar vista previa" : "Ver resumen"}
        </button>
      </div>

      {/* Mensajes de estado */}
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
            padding: "9px 12px",
            borderRadius: 8,
            display: "flex",
            flexDirection: "column",
            gap: 8,
          }}
        >
          <div style={{ display: "flex", alignItems: "flex-start", gap: 6, lineHeight: 1.45 }}>
            <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{errorMsg}</span>
          </div>
          {errorEnableUrl && (
            <div>
              <a
                href={errorEnableUrl}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "6px 11px",
                  borderRadius: 6,
                  background: "var(--paper)",
                  border: "1px solid var(--line)",
                  color: "var(--blue)",
                  fontSize: 12,
                  fontWeight: 700,
                  textDecoration: "none",
                }}
              >
                <ExternalLink size={12} />
                Habilitar Google Drive API en Google Cloud
              </a>
            </div>
          )}
        </div>
      )}

      {/* Estado de la última sincronización */}
      <div
        style={{
          background: "var(--paper)",
          borderRadius: 8,
          padding: "10px 12px",
          fontSize: 12,
          display: "flex",
          flexDirection: "column",
          gap: 4,
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 6 }}>
          <span style={{ color: "var(--ink-soft)" }}>
            Última sincronización:{" "}
            <strong style={{ color: "var(--ink)" }}>{formatFechaSync(savedCfg.ultimaSincronizacion)}</strong>
          </span>
          <span style={{ color: "var(--ink-soft)" }}>
            Origen: <strong style={{ color: "var(--ink)" }}>{origenLabel}</strong>
          </span>
        </div>
        {savedCfg.fileUrl && (
          <div style={{ marginTop: 2 }}>
            <a
              href={savedCfg.fileUrl}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
                fontSize: 12,
                fontWeight: 600,
                color: "var(--blue)",
                textDecoration: "none",
              }}
            >
              <ExternalLink size={12} />
              Abrir "{savedCfg.nombreDocumento}" en Google Drive
            </a>
          </div>
        )}
        {savedCfg.ultimoError && (
          <div style={{ color: "var(--amber)", marginTop: 2 }}>
            Nota del último job: {savedCfg.ultimoError}
          </div>
        )}
      </div>

      {/* Vista previa del texto exacto que leerá Gemini */}
      {mostrarPreview && (
        <pre
          className="despensa-mono"
          style={{
            margin: 0,
            padding: 12,
            borderRadius: 8,
            background: "var(--paper)",
            border: "1px solid var(--line)",
            fontSize: 11,
            lineHeight: 1.5,
            color: "var(--ink)",
            maxHeight: 260,
            overflowY: "auto",
            whiteSpace: "pre-wrap",
          }}
        >
          {previewTexto}
        </pre>
      )}

      {/* Guía colapsable del job automático de las 5:00 AM */}
      <div style={{ borderTop: "1px solid var(--line)", paddingTop: 8 }}>
        <button
          type="button"
          onClick={() => setMostrarGuiaJob((v) => !v)}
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
          {mostrarGuiaJob ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          Cómo activar la ejecución automática diaria en la nube (5:00 AM)
        </button>

        {mostrarGuiaJob && (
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
              <strong style={{ color: "var(--ink)" }}>1. Crea o vincula el documento:</strong> conecta Google
              Drive arriba y pulsa <em>Sincronizar ahora a Drive</em> una primera vez para crear tu documento y
              guardar su ID automáticamente.
            </div>
            <div>
              <strong style={{ color: "var(--ink)" }}>2. Despliega la Cloud Function:</strong> la función{" "}
              <code className="despensa-mono">sincronizarResumenDriveGemini</code> (y el respaldo{" "}
              <code className="despensa-mono">obtenerResumenFinancieroGemini</code>) ya está lista en tu proyecto
              Firebase. Al desplegarla, se ejecuta cada hora y respeta automáticamente la hora que elijas arriba
              sin volver a desplegar.
            </div>
            <div>
              <strong style={{ color: "var(--ink)" }}>3. Permiso de escritura automática:</strong> comparte ese
              único Google Doc como <em>Editor</em> con la cuenta de servicio de tu proyecto Firebase, o pega el
              script <code className="despensa-mono">apps-script/SincronizarResumenGemini.gs</code> en{" "}
              <code className="despensa-mono">script.google.com</code> con un activador cada hora.
            </div>
            <div>
              <strong style={{ color: "var(--ink)" }}>4. Pregunta en Gemini por voz:</strong> activa la extensión
              de Google Workspace en tu app oficial de Gemini y di:{" "}
              <em>"Revisa mi documento {draft.nombreDocumento} en Drive y dime cuánto me queda de combustible y qué pagos vienen."</em>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
